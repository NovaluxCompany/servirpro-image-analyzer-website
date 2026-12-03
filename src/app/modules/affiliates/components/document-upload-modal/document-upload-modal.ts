import { Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { DocumentUploadsService } from '../../services/document-uploads.service';
import { DocumentType, UploadItemError } from '../../interfaces/document-upload.interface';
import { ToastService } from '../../../../core/service/toast.service';

interface PendingFile {
  file: File;
  error: string | null;
}

@Component({
  selector: 'app-document-upload-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './document-upload-modal.html',
})
export class DocumentUploadModalComponent {
  private _service = inject(DocumentUploadsService);
  private _toast = inject(ToastService);
  private _sanitizer = inject(DomSanitizer);

  isVisible = input<boolean>(false);
  uploaded = output<void>();
  itemsCreated = output<void>();
  cancelled = output<void>();

  documentTypes = signal<DocumentType[]>([]);
  selectedTypeId: number | null = null;
  pendingFiles = signal<PendingFile[]>([]);
  isSubmitting = signal(false);
  /**
   * Máximo de archivos por cargue. Lo define el backend
   * (DOCUMENT_UPLOAD_MAX_FILES); 200 es su valor por defecto, por si la
   * consulta falla.
   */
  maxFiles = signal(200);
  /** PDF abierto en la vista previa; rawUrl se libera al cerrarla. */
  preview = signal<{ name: string; rawUrl: string; url: SafeResourceUrl } | null>(null);

  constructor() {
    effect(() => {
      // untracked: closePreview lee preview(); sin esto el effect dependería
      // de esa señal y abrir la vista previa vaciaría la lista de archivos.
      if (!this.isVisible()) {
        untracked(() => this.closePreview());
      }
      if (this.isVisible()) {
        this.selectedTypeId = null;
        this.pendingFiles.set([]);
        this.isSubmitting.set(false);
        this.loadTypes();
        this.loadLimits();
      }
    });
  }

  private loadLimits(): void {
    this._service.getLimits().subscribe({
      next: (limits) => this.maxFiles.set(limits.maxFilesPerBatch),
      // Sin el dato se queda el valor por defecto; el backend valida igual.
      error: () => undefined,
    });
  }

  private loadTypes(): void {
    this._service.getTypes().subscribe({
      next: (types) => this.documentTypes.set(types),
      error: () => this._toast.showError('No se pudieron cargar los tipos de documento.'),
    });
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;

    const selected = Array.from(input.files);
    const available = Math.max(0, this.maxFiles() - this.pendingFiles().length);
    const accepted = selected.slice(0, available);

    if (accepted.length < selected.length) {
      this._toast.showWarning(
        `Puedes cargar máximo ${this.maxFiles()} archivos por vez. Se agregaron ${accepted.length} de los ${selected.length} seleccionados; carga el resto en otro cargue.`,
        10000,
      );
    }

    const newFiles: PendingFile[] = accepted.map((file) => ({ file, error: null }));
    this.pendingFiles.update((current) => [...current, ...newFiles]);
    input.value = '';
  }

  removeFile(index: number): void {
    this.pendingFiles.update((current) => current.filter((_, i) => i !== index));
  }

  /**
   * Abre el PDF desde el equipo, antes de subirlo: apenas se carga, el
   * archivo queda en cola y sale por WhatsApp en el siguiente minuto, y
   * cuando el envío sale bien se borra del almacenamiento. Esta es la única
   * oportunidad de revisarlo.
   */
  openPreview(file: File): void {
    this.closePreview();
    const rawUrl = URL.createObjectURL(file);
    this.preview.set({
      name: file.name,
      rawUrl,
      url: this._sanitizer.bypassSecurityTrustResourceUrl(rawUrl),
    });
  }

  closePreview(): void {
    const current = this.preview();
    if (current) URL.revokeObjectURL(current.rawUrl);
    this.preview.set(null);
  }

  submit(): void {
    if (!this.selectedTypeId) {
      this._toast.showError('Selecciona el documento a cargar.');
      return;
    }
    if (this.pendingFiles().length === 0) {
      this._toast.showError('Adjunta al menos un archivo PDF.');
      return;
    }

    this.isSubmitting.set(true);
    const files = this.pendingFiles().map((p) => p.file);

    this._service.upload(this.selectedTypeId, files).subscribe({
      next: (response) => {
        this.isSubmitting.set(false);

        // Aunque el lote sea parcial, lo que sí se creó ya quedó en el
        // backend: se avisa para refrescar la tabla de fondo sin cerrar el
        // modal, así el archivo exitoso no "desaparece" de la vista.
        if (response.created.length > 0) {
          this.itemsCreated.emit();
        }

        if (response.errors.length === 0) {
          this._toast.showSuccess('Archivos cargados correctamente, esperando respuesta del flujo de envío a WhatsApp.');
          this.uploaded.emit();
        } else {
          this.applyErrors(response.errors);
          if (response.created.length > 0) {
            // Éxito parcial: no es un error del usuario, es una advertencia
            // informativa. Dura más (25s en vez de los 5s por defecto) para
            // que alcance a leerse en cargues grandes (10-20+ archivos).
            this._toast.showWarning(
              `${response.created.length} archivo(s) se cargaron correctamente y ya van en camino. Los ${response.errors.length} marcados en rojo no se enviaron: revisa el motivo en cada uno.`,
              25000,
            );
          } else {
            this._toast.showError('Ningún archivo pasó la validación. Revisa el detalle en cada uno.');
          }
        }
      },
      error: (err) => {
        this.isSubmitting.set(false);
        this._toast.showError(err.message ?? 'No se pudo procesar el cargue.');
      },
    });
  }

  private applyErrors(errors: UploadItemError[]): void {
    const errorByFileName = new Map(errors.map((e) => [e.fileName, e.reason]));
    this.pendingFiles.update((current) =>
      current
        // Los archivos que sí pasaron ya quedaron creados en el backend; se
        // quitan de la lista pendiente para que solo queden los que fallaron.
        .filter((p) => errorByFileName.has(p.file.name))
        .map((p) => ({ ...p, error: errorByFileName.get(p.file.name) ?? null })),
    );
  }

  close(): void {
    this.cancelled.emit();
  }
}
