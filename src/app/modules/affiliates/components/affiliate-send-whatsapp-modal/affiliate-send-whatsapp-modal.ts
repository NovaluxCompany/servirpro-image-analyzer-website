import { Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { DocumentUploadsService } from '../../services/document-uploads.service';
import { ToastService } from '../../../../core/service/toast.service';
import { AffiliateMember } from '../../interfaces/affiliate-member.interface';
import { CertField, DocumentType } from '../../interfaces/document-upload.interface';
import { formatCertSentDate } from '../../utils/cert-sent-date.util';

interface CertSlot {
  documentTypeId: number;
  certField: CertField;
  label: string;
  file: File | null;
  /** Motivo del backend si este archivo no pasó la validación. */
  error: string | null;
  /** affiliate.certXxx ya en true: se envió antes (o se marcó manual). Se permite reenviar. */
  alreadySent: boolean;
  /** "02/12/2026": último envío exitoso según Cargue de documentos; null si no hay registro. */
  lastSentDate: string | null;
}

const MAX_FILE_SIZE_MB = 10;

/** Palabra del nombre del plan que indica que el plan trae esa cobertura (igual que en la lista). */
const PLAN_TOKEN_BY_CERT: Record<CertField, string> = {
  certEps: 'EPS',
  certArl: 'ARL',
  certCcf: 'CCF',
  certPension: 'AFP',
};

/**
 * "Enviar a WhatsApp" desde el menú del afiliado. Los PDF no se mandan
 * directo: entran a la misma cola que "Cargue de documentos", que los envía
 * por la API de WhatsApp en el siguiente minuto, desde el número del
 * fidelizador al "WhatsApp certificados" del afiliado. El seguimiento queda
 * en Cargue de documentos.
 */
@Component({
  selector: 'app-affiliate-send-whatsapp-modal',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './affiliate-send-whatsapp-modal.html',
})
export class AffiliateSendWhatsappModalComponent {
  private _service = inject(DocumentUploadsService);
  private _toast = inject(ToastService);
  private _sanitizer = inject(DomSanitizer);

  isVisible = input<boolean>(false);
  affiliate = input<AffiliateMember | null>(null);

  sent = output<void>();
  cancelled = output<void>();

  certSlots = signal<CertSlot[]>([]);
  isLoadingTypes = signal(false);
  isLoading = signal(false);
  fileError = signal<string | null>(null);
  preview = signal<{ name: string; rawUrl: string; url: SafeResourceUrl } | null>(null);

  constructor() {
    effect(() => {
      const visible = this.isVisible();
      const a = this.affiliate();
      untracked(() => {
        this.reset();
        if (visible && a) this.loadSlots(a);
      });
    });
  }

  private loadSlots(a: AffiliateMember): void {
    this.isLoadingTypes.set(true);
    this._service.getTypes().subscribe({
      next: (types) => {
        this.certSlots.set(this.buildSlots(a, types));
        this.isLoadingTypes.set(false);
      },
      error: (err) => {
        this.isLoadingTypes.set(false);
        this._toast.showError(err.message ?? 'No se pudieron cargar los tipos de certificado.');
      },
    });
  }

  private buildSlots(a: AffiliateMember, types: DocumentType[]): CertSlot[] {
    const plan = (a.planName || '').toUpperCase();
    return types
      .filter((t) => plan.includes(PLAN_TOKEN_BY_CERT[t.certField] ?? '\u0000'))
      .map((t) => ({
        documentTypeId: t.id,
        certField: t.certField,
        label: t.name,
        file: null,
        error: null,
        alreadySent: !!a[t.certField],
        lastSentDate: formatCertSentDate(a.whatsappLastSentAt?.[t.certField]),
      }));
  }

  /** "+57 3001234567" para mostrar; el número se guarda con indicativo y sin "+". */
  get destinationLabel(): string | null {
    const a = this.affiliate();
    if (!a?.whatsappNumber) return null;
    const code = a.whatsappCountryCode;
    return code && a.whatsappNumber.startsWith(code)
      ? `+${code} ${a.whatsappNumber.slice(code.length)}`
      : `+${a.whatsappNumber}`;
  }

  /** Lo que impide enviar, o null si se puede. */
  get blockingReason(): string | null {
    const a = this.affiliate();
    if (!a) return null;
    if (!a.whatsappNumber) {
      return 'El afiliado no tiene "WhatsApp certificados". Complétalo en Editar afiliado antes de enviar.';
    }
    if (!a.fidelizadorId) {
      return 'El afiliado no tiene fidelizador asignado, así que no hay número desde el cual enviar. Asígnalo en Editar afiliado.';
    }
    return null;
  }

  get attachedCount(): number {
    return this.certSlots().filter((s) => !!s.file).length;
  }

  onFileSelected(event: Event, documentTypeId: number): void {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0] ?? null;
    inputEl.value = '';
    this.fileError.set(null);
    if (!file) return;

    if (file.type !== 'application/pdf') {
      this.fileError.set('El certificado debe ser un archivo PDF.');
      return;
    }
    if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
      this.fileError.set(`El archivo supera el máximo permitido de ${MAX_FILE_SIZE_MB} MB.`);
      return;
    }
    this.updateSlot(documentTypeId, { file, error: null });
  }

  removeFile(documentTypeId: number): void {
    this.updateSlot(documentTypeId, { file: null, error: null });
  }

  private updateSlot(documentTypeId: number, patch: Partial<CertSlot>): void {
    this.certSlots.update((slots) => slots.map((s) => (s.documentTypeId === documentTypeId ? { ...s, ...patch } : s)));
  }

  openPreview(file: File): void {
    this.closePreview();
    const rawUrl = URL.createObjectURL(file);
    this.preview.set({ name: file.name, rawUrl, url: this._sanitizer.bypassSecurityTrustResourceUrl(rawUrl) });
  }

  closePreview(): void {
    const current = this.preview();
    if (current) URL.revokeObjectURL(current.rawUrl);
    this.preview.set(null);
  }

  onConfirm(): void {
    const a = this.affiliate();
    if (!a?.id) return;

    const blocking = this.blockingReason;
    if (blocking) {
      this._toast.showError(blocking);
      return;
    }
    const files = this.certSlots()
      .filter((s): s is CertSlot & { file: File } => !!s.file)
      .map((s) => ({ file: s.file, documentTypeId: s.documentTypeId }));
    if (files.length === 0) {
      this._toast.showError('Adjunta al menos un certificado en PDF.');
      return;
    }

    this.isLoading.set(true);
    this._service.uploadForAffiliation(Number(a.id), files).subscribe({
      next: (response) => {
        this.isLoading.set(false);
        if (response.errors.length === 0) {
          this._toast.showSuccess(
            'Certificados en cola: salen por WhatsApp en el siguiente minuto. Puedes seguir el estado en Cargue de documentos.',
          );
          this.sent.emit();
          return;
        }

        // Los que sí entraron a la cola se quitan; quedan solo los que fallaron, con su motivo.
        const errorByName = new Map(response.errors.map((e) => [e.fileName, e.reason]));
        this.certSlots.update((slots) =>
          slots.map((s) =>
            s.file
              ? errorByName.has(s.file.name)
                ? { ...s, error: errorByName.get(s.file.name) ?? null }
                : { ...s, file: null, error: null, alreadySent: true }
              : s,
          ),
        );
        if (response.created.length > 0) {
          this._toast.showWarning(
            `${response.created.length} certificado(s) quedaron en cola. Los marcados en rojo no se enviaron: revisa el motivo.`,
            15000,
          );
        } else {
          this._toast.showError('Ningún certificado pasó la validación. Revisa el motivo en cada uno.');
        }
      },
      error: (err) => {
        this.isLoading.set(false);
        this._toast.showError(err.message ?? 'No se pudieron enviar los certificados.');
      },
    });
  }

  onCancel(): void {
    this.reset();
    this.cancelled.emit();
  }

  private reset(): void {
    this.closePreview();
    this.certSlots.set([]);
    this.fileError.set(null);
    this.isLoading.set(false);
  }
}
