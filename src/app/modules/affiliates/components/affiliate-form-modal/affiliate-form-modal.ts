import { Component, inject, input, output, OnInit, signal, effect, untracked, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AffiliateMembersService } from '../../services/affiliate-members.service';
import { ToastService } from '../../../../core/service/toast.service';
import { PermissionService } from '../../../../core/service/permission.service';
import { AffiliateMember, CreateAffiliateMemberDto, UpdateAffiliateMemberDto } from '../../interfaces/affiliate-member.interface';
import { Plan, Company, Grouper, Advisor, Fidelizador, EpsItem, Pension, CompensationBox, Branch, Department, CityOption, NoveltyOption } from '../../interfaces/catalog.interface';
import { SearchableSelectComponent, SelectOption } from '../../../../shared/components/searchable-select/searchable-select';
import {
  composeWhatsappNumber,
  DEFAULT_WHATSAPP_COUNTRY_CODE,
  splitWhatsappNumber,
  toWhatsappCountryOption,
  WHATSAPP_COUNTRY_OPTIONS,
  WhatsappCountryCode,
  WhatsappCountryOption,
} from '../../utils/whatsapp-number.util';
import { Observable, forkJoin, of, switchMap } from 'rxjs';

/**
 * Lo que hay que mirar al crear el afiliado desde una solicitud de WhatsApp:
 * se muestra arriba del formulario.
 */
export interface AffiliateReviewNotes {
  requestId: number;
  /** Campos obligatorios que no se pudieron leer. */
  missing: string[];
  /** Campos que la IA leyó con duda. */
  doubtful: string[];
  /** Otras indicaciones (agrupadora, fondo de pensiones...). */
  notes: string[];
  /** Documentos de la solicitud para revisar contra el formulario (se abren en otra pestaña). */
  documents?: Array<{ label: string; open: () => void }>;
}

/**
 * Cambio de plan desde una solicitud de WhatsApp (modo edición, ver input `planChange`).
 * El afiliado se abre con sus datos, el plan nuevo y la fecha de ingreso a la empresa
 * del reingreso; quien revisa completa lo que pida el plan y guarda.
 */
export interface AffiliatePlanChange {
  requestId: number;
  planId: number | null;
  /** YYYY-MM-DD: el primero del mes del mensaje. */
  companyEntryDate: string;
  /** Solo los ordinarios pueden cambiar la fecha de ingreso a la empresa. */
  companyEntryDateEditable: boolean;
  /** Para comparar con lo que mandó el asesor. */
  documents?: Array<{ label: string; open: () => void }>;
}

/** Datos con los que se puede abrir el formulario ya lleno (ver input `prefill`). */
export interface AffiliateFormPrefill {
  documentType?: string | null;
  documentNumber?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  birthDate?: string | null;
  gender?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  reference?: string | null;
  observation?: string | null;
  /** Cargo u oficio (lo pide la ARL). */
  profession?: string | null;
  /** YYYY-MM-DD */
  documentExpDate?: string | null;
  /** WhatsApp de certificados con indicativo (573001234567). */
  whatsappNumber?: string | null;
  /** Su indicativo, si ya se conoce (si no, se busca en el catálogo). */
  whatsappCountryCode?: string | null;
  departmentCode?: string | null;
  cityCode?: string | null;
  planId?: number | null;
  epsId?: number | null;
  pensionId?: number | null;
  compensationBoxId?: number | null;
  arl?: number | null;
  companyId?: number | null;
  grouperId?: number | null;
  originId?: number | null;
  /** YYYY-MM-DD */
  originDate?: string | null;
  fidelizadorId?: number | null;
  advisorId?: number | null;
  /** Nombre del documento que el servidor adjuntará al crear (el PDF de la solicitud). */
  attachedDocumentName?: string | null;
}

@Component({
  selector: 'app-affiliate-form-modal',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, SearchableSelectComponent],
  templateUrl: './affiliate-form-modal.html',
})
export class AffiliateFormModalComponent implements OnInit {
  private _fb = inject(FormBuilder);
  private _service = inject(AffiliateMembersService);
  private _toast = inject(ToastService);
  private _permission = inject(PermissionService);

  // La fecha de ingreso es automática (se fija al crear y al habilitar al afiliado).
  // Solo los roles con el permiso 'edit_entry_date' sobre /afiliados —Administrador
  // por defecto— pueden corregirla a mano; el backend lo vuelve a validar.
  readonly canEditEntryDate = this._permission.can('edit_entry_date', '/afiliados');

  // El plan solo se puede cambiar con el afiliado desactivado, salvo para los
  // roles con 'edit_plan_active' —Administrador por defecto—. Obligar a
  // desactivar y reactivar solo para corregir un plan mal digitado mueve la
  // fecha de ingreso y ensucia la auditoría. El backend lo vuelve a validar.
  readonly canEditPlanWhileActive = this._permission.can('edit_plan_active', '/afiliados');

  isVisible = input<boolean>(false);
  mode = input<'create' | 'edit'>('create');
  affiliate = input<AffiliateMember | null>(null);
  existingAffiliates = input<AffiliateMember[]>([]);
  /**
   * Valores con los que arranca el formulario en modo creación. Lo usa el tab
   * "Solicitudes WhatsApp" para abrirlo ya lleno con lo que se leyó de la
   * solicitud; la persona revisa, completa y guarda.
   */
  prefill = input<AffiliateFormPrefill | null>(null);
  /** Qué falta o hay que revisar; solo se usa al abrirse desde una solicitud. */
  reviewNotes = input<AffiliateReviewNotes | null>(null);
  /**
   * Reemplaza la llamada de creación (POST /affiliates). Con una solicitud de
   * WhatsApp el formulario se envía a su endpoint de aprobación, que crea el
   * afiliado y le adjunta el PDF de la solicitud.
   */
  createFn = input<((dto: CreateAffiliateMemberDto) => Observable<AffiliateMember>) | null>(null);
  /**
   * Cambio de plan (modo edición): arranca con el plan nuevo aunque el afiliado
   * esté activo (el sistema lo desactiva y lo vuelve a activar) y guarda con
   * `updateFn` en vez de PATCH /affiliates/:id.
   */
  planChange = input<AffiliatePlanChange | null>(null);
  updateFn = input<((dto: UpdateAffiliateMemberDto) => Observable<unknown>) | null>(null);

  saved = output<void>();
  closed = output<void>();

  isLoading = signal(false);
  duplicateDocument = signal(false);
  duplicateDocumentMessage = signal<string | null>(null);
  errorMessage = signal<string | null>(null);
  fileError = signal<string | null>(null);
  catalogsLoading = signal(true);
  // Mientras esto sea true, el select de Municipio se muestra en un placeholder
  // en vez del valor real, para no mostrar el código crudo un instante antes de
  // que lleguen los municipios del departamento (parpadeo código -> nombre).
  citiesLoading = signal(true);
  // En modo edición, controla si ya se cargaron catálogos + ciudades del afiliado
  // y se rellenó el formulario. Mientras sea false, el modal muestra un loader en
  // vez del formulario, para no pintar campos que luego "cambian solos" cuando
  // llegan los catálogos (profesión, ARL, AFP, CCF, EPS, municipio, etc.).
  formReady = signal(true);

  plans = signal<Plan[]>([]);
  companies = signal<Company[]>([]);
  groupers = signal<Grouper[]>([]);
  advisors = signal<Advisor[]>([]);
  fidelizadores = signal<Fidelizador[]>([]);
  epsList = signal<EpsItem[]>([]);
  pensions = signal<Pension[]>([]);
  compensationBoxes = signal<CompensationBox[]>([]);
  branches = signal<Branch[]>([]);
  references = signal<string[]>([]);
  departments = signal<Department[]>([]);
  cities = signal<CityOption[]>([]);
  // Viene de affiliate_origins (ver AffiliateMembersService.getOrigins): agregar
  // un origen nuevo es un INSERT en esa tabla, no un deploy de este archivo.
  origins = signal<{ id: number; code: string; label: string }[]>([]);

  section1Open = true
  section2Open = false


  readonly documentTypeOptions: SelectOption[] = [
    { value: 'CC', label: 'CC' },
    { value: 'CE', label: 'CE' },
    { value: 'TI', label: 'TI' },
    { value: 'NIT', label: 'NIT' },
    { value: 'PPT', label: 'PPT' },
  ];

  toggleSection1() {
    this.section1Open = !this.section1Open;
    if (this.section1Open) this.section2Open = false;
  }

  toggleSection2() {
    this.section2Open = !this.section2Open;
    if (this.section2Open) this.section1Open = false;
  }

  // SelectOption arrays for searchable dropdowns
  // Los planes DEPENDIENTE e INDEPENDIENTE pueden compartir nombre (mismo
  // "EPS", "ARL1", etc. con precio distinto por tipo) — se filtra por el
  // "Tipo de afiliado" ya elegido en el formulario para no mostrar ambos
  // mezclados. El plan ya seleccionado se conserva en la lista aunque no
  // matchee (dato legado o durante el patch inicial en modo edición), para
  // no vaciar el select por debajo del usuario.
  get planOptions(): SelectOption[] {
    const currentType = this.form.get('affiliateType')?.value ?? 'DEPENDIENTE';
    const selectedPlanId = this.form.get('planId')?.value;
    return this.plans()
      .filter((p) => p.affiliateType === currentType || String(p.id) === String(selectedPlanId))
      .map((p) => ({ value: String(p.id), label: p.name }));
  }
  // "Empresa" depende de "Agrupadora": con una agrupadora elegida solo se
  // listan sus empresas, para no tener que buscar entre todo el catálogo.
  // Sin agrupadora se listan todas (y al escoger una empresa se completa la
  // agrupadora sola, ver ngOnInit). La empresa ya seleccionada se conserva
  // aunque sea de otra agrupadora (dato legado en modo edición), igual que en
  // planOptions, para no vaciar el select por debajo del usuario.
  get companyOptions(): SelectOption[] {
    const grouperId = this.form.get('grouperId')?.value;
    const selectedCompanyId = this.form.get('companyId')?.value;
    return this.companies()
      .filter(
        (c) =>
          !grouperId ||
          String(c.grouperId) === String(grouperId) ||
          String(c.id) === String(selectedCompanyId),
      )
      .map((c) => ({ value: String(c.id), label: c.name }));
  }

  get companyPlaceholder(): string {
    const grouperId = this.form.get('grouperId')?.value;
    if (!grouperId) return 'Seleccionar empresa...';
    return this.companyOptions.length ? 'Seleccionar empresa de la agrupadora...' : 'La agrupadora no tiene empresas';
  }
  get grouperOptions(): SelectOption[] {
    return this.groupers().map((g) => ({ value: String(g.id), label: g.name }));
  }
  get noveltyOptions(): SelectOption[] {
    return this.novelties().map((n) => ({ value: String(n.id), label: n.label }));
  }
  // Igual que Asesor/Municipio: sin novedad escogida la lista queda vacía.
  get subNoveltyOptions(): SelectOption[] {
    return this.subNovelties().map((s) => ({ value: String(s.id), label: s.label }));
  }
  get advisorOptions(): SelectOption[] {
    return this.advisors().map((a) => ({ value: String(a.id), label: a.name }));
  }
  get fidelizadorOptions(): SelectOption[] {
    return this.fidelizadores().map((f) => ({ value: String(f.id), label: f.name }));
  }
  get epsOptions(): SelectOption[] {
    return this.epsList().map((e) => ({ value: String(e.id), label: e.name }));
  }
  get referenceOptions(): SelectOption[] {
    return this.references().map((r) => ({ value: r, label: r }));
  }
  get pensionOptions(): SelectOption[] {
    return this.pensions().map((p) => ({
      value: String(p.id),
      label: (p as any).namePensions || p.name
    }));
  }
  get compensationBoxOptions(): SelectOption[] {
    return this.compensationBoxes().map((c) => ({ value: String(c.id), label: (c as any).nameCompensationBox || c.name }));
  }
  get branchOptions(): SelectOption[] {
    return this.branches().map((b) => ({ value: String(b.id), label: b.name }));
  }
  get departmentOptions(): SelectOption[] {
    return this.departments().map((d) => ({ value: d.code, label: d.name }));
  }
  get cityOptions(): SelectOption[] {
    return this.cities().map((c) => ({ value: c.cityCode, label: c.cityName }));
  }
  readonly genderOptions: SelectOption[] = [
    { value: 'MASCULINO', label: 'Hombre' },
    { value: 'FEMENINO', label: 'Mujer' },
  ];

  /** Estado del afiliado en edición, usado para bloquear campos como originId. */
  affiliateIsActive = false;

  form = this._fb.group({
    // Datos personales
    documentType: ['CC', Validators.required],
    documentNumber: ['', [Validators.required, Validators.maxLength(11)]],
    firstName: ['', [Validators.required, Validators.maxLength(255)]],
    lastName: ['', [Validators.required, Validators.maxLength(255)]],
    birthDate: [''],
    documentExpDate: [''],
    gender: [''],
    phone: ['', Validators.maxLength(50)],
    email: ['', [Validators.required, Validators.email]],
    address: ['', Validators.maxLength(500)],
    municipality: ['', [Validators.required, Validators.maxLength(255)]],
    departmentCode: ['', Validators.required],
    cityCode: ['', Validators.required],
    reference: ['', Validators.required],
    // Se auto-llena con el celular que traiga la referencia (ver
    // ngOnInit) y se puede corregir a mano. No es obligatorio: sin él el
    // afiliado simplemente no recibe certificados por WhatsApp (el cargue
    // lo deja en ERROR con el motivo).
    whatsappNumber: ['', [Validators.maxLength(15), Validators.pattern(/^\d*$/)]],
    profession: ['', Validators.maxLength(255)],
    //Fecha whatsapp
    // Indicativo del WhatsApp (desplegable al lado del número): +57 / +58.
    whatsappCountryCode: [<WhatsappCountryCode>DEFAULT_WHATSAPP_COUNTRY_CODE],
    companyEntryDate: [{ value: '', disabled: false }, Validators.required],
    // Datos de afiliación
    planId: ['', Validators.required],
    companyId: [''],
    grouperId: ['', Validators.required],
    advisorId: ['', Validators.required],
    fidelizadorId: ['', Validators.required],
    epsId: [''],
    pensionId: [''],
    compensationBoxId: [''],
    branchId: [''],
    isActive: [true],
    discount: [<number | null>null],
    affiliateType: ['DEPENDIENTE', Validators.required],
    // Oculto en el formulario: todo afiliado creado (incluido Reingreso) nace como nuevo.
    isNew: [true],
    // Obligatorio solo VISUALMENTE (el label mantiene el "*" en el HTML):
    // forzarlo con Validators.required bloqueaba crear/editar afiliados a
    // los que no se les puede asignar un origen. La fecha de origen sigue
    // siendo obligatoria de verdad, pero solo cuando el origen es Meta o
    // Web (ver validateOriginDate()).
    originId: [null as number | null],
    originDate: [''],
    entryDate: [{ value: '', disabled: true }],
    observation: ['', Validators.maxLength(2000)],
    // Novedad / Sub-novedad: solo de apoyo en pantalla, NO se envían al
    // backend. Lo elegido se escribe en Observación ("Novedad, Sub-novedad"),
    // ver applyNoveltyToObservation(). Si se elige novedad, la sub-novedad
    // pasa a ser obligatoria (ver syncSubNoveltyValidator()).
    noveltyId: [''],
    subNoveltyId: [''],
    documentFile: [<File | string | null>null],
    // Seguridad social (sin ADRES, sin price/deposit/charge)
    arl: [<number | null>null],
  });

  constructor() {
    effect(() => {
      if (this.isVisible()) {
        this.section1Open = true;
        this.section2Open = false;
        if (this.mode() === 'edit' && this.affiliate()) {
          this.formReady.set(false);
          this.loadEditData(this.affiliate()!);
        } else {
          // "Asesor" depende de "Fidelización": arranca vacío, igual que Municipio
          // arranca vacío hasta elegir Departamento (ver cities.set([]) más abajo).
          this.advisors.set([]);
          this.formReady.set(true);
          this.citiesLoading.set(false);
          this.lastNoveltyText = '';
          this.form.reset();
          this.form.patchValue({
            documentType: 'CC',
            isActive: true,
            whatsappCountryCode: DEFAULT_WHATSAPP_COUNTRY_CODE,
          });
          this.form.get('entryDate')?.setValue(this.todayDate());
          this.form.get('companyEntryDate')?.setValue(this.todayDate());
          // In create mode: entryDate is automatic (solo editable con permiso), companyEntryDate is freely editable
          this.applyEntryDatePermission();
          this.form.get('companyEntryDate')?.enable({ emitEvent: false });
          // El bloqueo de plan/origen por afiliado activo solo aplica en edición
          this.affiliateIsActive = false;
          this.form.get('planId')?.enable({ emitEvent: false });
          this.form.get('originId')?.enable({ emitEvent: false });
          this.validateOriginDate(null);
          // Asegurar que el campo de archivo esté siempre habilitado en modo creación
          this.form.get('documentFile')?.enable({ emitEvent: false });
          this.form.get('documentFile')?.clearValidators();
          this.form.get('documentFile')?.updateValueAndValidity({ emitEvent: false });
          this.duplicateDocument.set(false);
          this.duplicateDocumentMessage.set(null);
          this.errorMessage.set(null);
          this.selectedFiles = [];
          this.existingDocumentId = null;
          this.keepExistingDocument = true;
          this.fileError.set(null);
          if (this.fileInputRef?.nativeElement) {
            this.fileInputRef.nativeElement.value = '';
          }
          this.validateAffiliateType();

          // Al final, con el formulario ya reiniciado. `untracked`: cambiar
          // `prefill` con el modal abierto no debe reiniciar el formulario.
          const prefill = untracked(() => this.prefill());
          this.loadCatalogs$().subscribe({
            // La precarga espera a los catálogos: los valueChanges de plan,
            // ciudad y fidelizador necesitan sus listas para no borrar lo precargado.
            next: () => {
              if (prefill) this.applyPrefill(prefill);
            },
            error: () => this.catalogsLoading.set(false),
          });
        }
      }
    });
  }

  selectedPlanLabel: string = '';
  selectedGrouperLabel: string = '';

  validateAfp(pensionControl: AbstractControl | null) {
    if (!this.selectedPlanLabel.includes('AFP')) {
      pensionControl?.disable();
      pensionControl?.setValue('');
      pensionControl?.clearValidators();
    } else {
      pensionControl?.setValidators([Validators.required]);
      pensionControl?.enable();
    }
  }

  validateArl(arlControl: AbstractControl | null) {
    if (!this.selectedPlanLabel.includes('ARL')) {
      arlControl?.disable();
      arlControl?.setValue('');
      arlControl?.clearValidators();
    } else {
      arlControl?.setValidators(Validators.required);
      arlControl?.enable();
    }
  }

  validateCcf(ccfControl: AbstractControl | null) {
    if (!this.selectedPlanLabel.includes('CCF')) {
      ccfControl?.disable();
      ccfControl?.setValue('');
      ccfControl?.clearValidators();
    } else {
      ccfControl?.setValidators([Validators.required]);
      ccfControl?.enable();
    }
  }

  /** Busca el code ('META'/'WEB'/...) de un origen por su id, para las reglas
   *  de negocio que dependen del origen elegido (no de cuál id le tocó). */
  private originCodeById(originId: number | string | null | undefined): string | undefined {
    const id = Number(originId);
    if (!id) return undefined;
    return this.origins().find((o) => o.id === id)?.code;
  }

  /**
   * La fecha de origen solo es obligatoria cuando el origen del afiliado es
   * Meta o Web (para los demás orígenes no aplica y se limpia). El campo
   * siempre se muestra, pero queda bloqueado salvo que el origen sea Meta/Web
   * y el afiliado no esté restringido por estar activo (misma regla que
   * originId).
   */
  validateOriginDate(originId: number | string | null | undefined): void {
    const originDateControl = this.form.get('originDate');
    const code = this.originCodeById(originId);
    const isMetaOrWeb = code === 'META' || code === 'WEB';
    if (isMetaOrWeb) {
      originDateControl?.setValidators([Validators.required]);
    } else {
      originDateControl?.setValue('', { emitEvent: false });
      originDateControl?.clearValidators();
    }
    originDateControl?.updateValueAndValidity({ emitEvent: false });
    if (isMetaOrWeb && !this.affiliateIsActive) {
      originDateControl?.enable({ emitEvent: false });
    } else {
      originDateControl?.disable({ emitEvent: false });
    }
  }

  // Novedad / Sub-novedad: catálogo en BD. Las sub-novedades se consultan
  // al backend cada vez que cambia la novedad escogida.
  novelties = signal<NoveltyOption[]>([]);
  subNovelties = signal<NoveltyOption[]>([]);
  subNoveltiesLoading = signal(false);

  // Último texto de novedad que se escribió en Observación: al cambiar la
  // selección se reemplaza ese prefijo y se conserva lo que el usuario escribió.
  private lastNoveltyText = '';

  // Escribe "Novedad, Sub-novedad" al inicio de Observación. Si el usuario ya
  // tenía texto propio, queda después: "Novedad, Sub-novedad. texto".
  private applyNoveltyToObservation(): void {
    const noveltyId = this.form.get('noveltyId')?.value;
    const subNoveltyId = this.form.get('subNoveltyId')?.value;
    const noveltyLabel = this.novelties().find((n) => String(n.id) === String(noveltyId))?.label ?? '';
    const subNoveltyLabel = this.subNovelties().find((s) => String(s.id) === String(subNoveltyId))?.label ?? '';
    const text = [noveltyLabel, subNoveltyLabel].filter(Boolean).join(', ');

    const control = this.form.get('observation');
    const current: string = control?.value ?? '';
    let rest = current;
    if (this.lastNoveltyText && current.startsWith(this.lastNoveltyText)) {
      rest = current.slice(this.lastNoveltyText.length).replace(/^\.?\s*/, '');
    }
    const next = text && rest ? `${text}. ${rest}` : (text || rest);
    this.lastNoveltyText = text;
    if (next !== current) {
      control?.setValue(next.slice(0, 2000));
      control?.markAsDirty();
    }
  }

  // La sub-novedad es obligatoria solo si la novedad escogida tiene opciones.
  private syncSubNoveltyValidator(): void {
    const control = this.form.get('subNoveltyId');
    if (this.form.get('noveltyId')?.value && this.subNovelties().length > 0) {
      control?.setValidators(Validators.required);
    } else {
      control?.clearValidators();
    }
    control?.updateValueAndValidity({ emitEvent: false });
  }

  get isMetaOrWebOrigin(): boolean {
    const code = this.originCodeById(this.form.get('originId')?.value);
    return code === 'META' || code === 'WEB';
  }

  validateProfession(professionControl: AbstractControl | null) {
    if (!this.selectedPlanLabel.includes('ARL')) {
      professionControl?.setValue('', { emitEvent: false });
    }
  }

  validateEps(epsControl: AbstractControl | null) {
    if (!this.selectedPlanLabel.includes('EPS')) {
      epsControl?.disable();
      epsControl?.setValue('');
      epsControl?.clearValidators();
    } else {
      epsControl?.setValidators(Validators.required);
      epsControl?.enable();
    }
  }

  /**
   * Habilita el input de fecha de ingreso solo si el rol tiene el permiso
   * 'edit_entry_date' sobre /afiliados. Para el resto sigue siendo un campo
   * automático de solo lectura, igual que antes.
   */
  private applyEntryDatePermission(): void {
    const entryDateControl = this.form.get('entryDate');
    if (this.canEditEntryDate) {
      entryDateControl?.enable({ emitEvent: false });
    } else {
      entryDateControl?.disable({ emitEvent: false });
    }
  }

  validateDocumentFile() {
    const fileControl = this.form.get('documentFile');
    if (!fileControl) return;

    const existingDoc = this.affiliate()?.documents?.[0];
    const existingDisplayName = existingDoc?.fileName?.split('/').pop() || existingDoc?.fileName || '';

    // El campo de archivo siempre está habilitado sin importar la agrupadora
    fileControl.enable({ emitEvent: false });

    // Obligatorio para afiliados INDEPENDIENTE y para la agrupadora GESTIÓN
    if (this.isDocumentRequired) {
      fileControl.setValidators([Validators.required]);
    } else {
      // Para cualquier otra agrupadora: opcional (sin validadores)
      fileControl.clearValidators();
    }

    // En modo edición, restaurar documento existente si no se ha cambiado
    if (this.isEdit && this.existingDocumentId && this.keepExistingDocument && !fileControl.value) {
      if (existingDisplayName) {
        fileControl.setValue(existingDisplayName, { emitEvent: false });
      }
    }

    fileControl.updateValueAndValidity({ emitEvent: false });
  }

  // Verificar si la agrupación actual es de GESTIÓN
  get isGestionGrouper(): boolean {
    const label = this.selectedGrouperLabel || '';
    return label.includes('GESTIÓN') || label.includes('GESTION');
  }

  // Los afiliados INDEPENDIENTE no pertenecen a ninguna empresa/agrupadora: esos
  // campos quedan bloqueados y vacíos. El documento de soporte, en cambio, es
  // obligatorio para ellos (no tienen empresa que respalde la afiliación).
  get isIndependiente(): boolean {
    return this.form.get('affiliateType')?.value === 'INDEPENDIENTE';
  }

  // El PDF es obligatorio para los afiliados INDEPENDIENTE y para la agrupadora GESTIÓN.
  get isDocumentRequired(): boolean {
    // Una solicitud de WhatsApp ya trae su PDF: lo adjunta el servidor al crear.
    if (this.prefill()?.attachedDocumentName) return false;
    return this.isIndependiente || this.isGestionGrouper;
  }

  // Campos que quedan bloqueados (deshabilitados y sin validadores) cuando el
  // afiliado es INDEPENDIENTE. No deben poder bloquear el botón de guardar.
  private readonly independentBlockedFields = ['companyId', 'grouperId'];

  // No se usa directamente `form.invalid`: aunque los controles bloqueados están
  // deshabilitados (lo que ya debería excluirlos de la validez del FormGroup),
  // se recalcula explícitamente ignorándolos para blindar el botón de guardar
  // ante cualquier caso donde ese control siga marcado como inválido.
  get isSubmitDisabled(): boolean {
    if (this.isLoading()) return true;
    if (!this.isIndependiente) return this.form.invalid;

    return Object.entries(this.form.controls).some(
      ([key, control]) => !this.independentBlockedFields.includes(key) && control.invalid,
    );
  }

  // Cada plan existe duplicado por tipo: hay un "ARL2" DEPENDIENTE y otro
  // INDEPENDIENTE, con ids distintos. Si el usuario elige el plan y despues
  // cambia el tipo, el control sigue guardando el id del tipo anterior (el
  // getter planOptions lo conserva a proposito para no vaciar el select) y el
  // backend rechaza el guardado con "El plan X es para afiliados DEPENDIENTE,
  // pero el afiliado es INDEPENDIENTE". Por eso al cambiar el tipo se remapea
  // el plan a su homonimo del nuevo tipo y, si no existe, se limpia para que
  // el usuario lo vuelva a elegir.
  private remapPlanToAffiliateType(affiliateType: string | null | undefined): void {
    const planControl = this.form.get('planId');
    const selectedId = planControl?.value;
    if (!planControl || !selectedId) return;

    const selected = this.plans().find((p) => String(p.id) === String(selectedId));
    if (!selected || selected.affiliateType === affiliateType) return;

    const normalize = (name: string) => name.trim().toUpperCase();
    const equivalent = this.plans().find(
      (p) => p.affiliateType === affiliateType && normalize(p.name) === normalize(selected.name),
    );
    planControl.setValue(equivalent ? String(equivalent.id) : '');
  }

  private validateAffiliateType(): void {
    const companyControl = this.form.get('companyId');
    const grouperControl = this.form.get('grouperId');

    if (this.isIndependiente) {
      companyControl?.disable({ emitEvent: false });
      companyControl?.setValue('', { emitEvent: false });

      grouperControl?.disable({ emitEvent: false });
      grouperControl?.setValue('', { emitEvent: false });
      grouperControl?.clearValidators();
      grouperControl?.updateValueAndValidity({ emitEvent: false });

      this.selectedGrouperLabel = '';
    } else {
      companyControl?.enable({ emitEvent: false });

      grouperControl?.enable({ emitEvent: false });
      grouperControl?.setValidators([Validators.required]);
      grouperControl?.updateValueAndValidity({ emitEvent: false });
    }

    // El documento se recalcula en ambos casos: para INDEPENDIENTE pasa a ser
    // obligatorio y el archivo ya cargado se conserva (antes se borraba).
    this.validateDocumentFile();
  }

  ngOnInit() {
    // Al cambiar la novedad se limpia la sub-novedad y se consultan las
    // sub-novedades de la nueva (switchMap descarta respuestas viejas).
    this.form.get('noveltyId')?.valueChanges.pipe(
      switchMap((noveltyId) => {
        this.form.get('subNoveltyId')?.setValue('', { emitEvent: false });
        this.subNovelties.set([]);
        this.syncSubNoveltyValidator();
        this.applyNoveltyToObservation();
        if (!noveltyId) return of([]);
        this.subNoveltiesLoading.set(true);
        return this._service.getSubNovelties(noveltyId);
      }),
    ).subscribe((subs) => {
      this.subNovelties.set(subs);
      this.subNoveltiesLoading.set(false);
      this.syncSubNoveltyValidator();
    });
    this.form.get('subNoveltyId')?.valueChanges.subscribe(() => this.applyNoveltyToObservation());

    this.form.get('planId')?.valueChanges.subscribe(value => {
      this.updatePlanLogic(value);
    });

    const initialValue = this.form.get('planId')?.value;
    if (initialValue) {
      this.updatePlanLogic(initialValue);
    }

    this.form.get('grouperId')?.valueChanges.subscribe((value) => {
      if (!value) {
        this.selectedGrouperLabel = '';
        this.validateDocumentFile();
        return;
      }

      const selectedGrouper = this.groupers().find(g => String(g.id) === String(value));
      this.selectedGrouperLabel = selectedGrouper ? selectedGrouper.name.toUpperCase() : '';

      // Si la empresa elegida no es de la nueva agrupadora, se limpia para que
      // no quede guardada una combinación empresa/agrupadora que no existe.
      // (patchForm usa emitEvent: false, así que esto no corre al abrir en
      // modo edición y no borra datos legados.)
      const companyControl = this.form.get('companyId');
      const company = this.companies().find((c) => String(c.id) === String(companyControl?.value));
      if (company && company.grouperId != null && String(company.grouperId) !== String(value)) {
        companyControl?.setValue('', { emitEvent: false });
      }

      this.validateDocumentFile();
    });

    // Al escoger una empresa sin agrupadora elegida, la agrupadora se completa
    // con la de la empresa.
    this.form.get('companyId')?.valueChanges.subscribe((value) => {
      const grouperControl = this.form.get('grouperId');
      if (!value || grouperControl?.value || grouperControl?.disabled) return;
      const company = this.companies().find((c) => String(c.id) === String(value));
      if (company?.grouperId != null) {
        grouperControl?.setValue(String(company.grouperId));
      }
    });

    this.form.get('departmentCode')?.valueChanges.subscribe((code) => {
      const cityControl = this.form.get('cityCode');
      cityControl?.setValue('', { emitEvent: false });
      this.form.get('municipality')?.setValue('', { emitEvent: false });
      if (!code) {
        this.cities.set([]);
        return;
      }
      this.loadCitiesForDepartment(code);
    });

    this.form.get('cityCode')?.valueChanges.subscribe((code) => {
      if (!code) return;
      const city = this.cities().find((c) => c.cityCode === code);
      if (city) {
        this.form.get('municipality')?.setValue(city.cityName, { emitEvent: false });
      }
    });

    this.form.get('fidelizadorId')?.valueChanges.subscribe((fidelizadorId) => {
      this.form.get('advisorId')?.setValue('', { emitEvent: false });
      this.loadAdvisorsForFidelizador(fidelizadorId).subscribe();
    });

    this.form.get('affiliateType')?.valueChanges.subscribe((type) => {
      this.remapPlanToAffiliateType(type);
      this.validateAffiliateType();
    });

    this.form.get('originId')?.valueChanges.subscribe((value) => {
      this.validateOriginDate(value);
    });
    this.validateOriginDate(this.form.get('originId')?.value);

  }

  /**
   * El WhatsApp de certificados es manual: se elige el indicativo en el
   * desplegable y se escribe el número local. Ya no se toma de la referencia.
   * Se dejan solo dígitos mientras escriben.
   */
  onWhatsappNumberInput(): void {
    const control = this.form.get('whatsappNumber');
    const value: string = control?.value ?? '';
    const digits = value.replace(/\D/g, '');
    if (digits !== value) control?.setValue(digits, { emitEvent: false });
  }

  // Indicativos del catálogo whatsapp_country_codes (ver loadCatalogs$):
  // agregar un país es un INSERT en esa tabla. Mientras carga, la lista fija.
  readonly whatsappCountryOptions = signal<WhatsappCountryOption[]>(WHATSAPP_COUNTRY_OPTIONS);

  private get whatsappKnownCodes(): string[] {
    return this.whatsappCountryOptions().map((o) => o.value);
  }

  private loadCitiesForDepartment(departmentCode: string): void {
    this.citiesLoading.set(true);
    this._service.getCitiesByDepartment(departmentCode).subscribe((cities) => {
      this.cities.set(cities);
      this.citiesLoading.set(false);
    });
  }

  private updatePlanLogic(planId: any) {
    const plan = this.planOptions.find(p => p.value === planId);
    this.selectedPlanLabel = plan ? plan.label.toUpperCase() : '';

    this.validateAfp(this.form.get('pensionId'));
    this.validateArl(this.form.get('arl'));
    this.validateProfession(this.form.get('profession'));
    this.validateCcf(this.form.get('compensationBoxId'));
    this.validateEps(this.form.get('epsId'));

  }

  /** Cambio de plan: el plan nuevo (con sus reglas de EPS/AFP/ARL/CCF) y la fecha de empresa del reingreso. */
  private applyPlanChange(): void {
    const change = untracked(() => this.planChange());
    if (!change) return;
    const plan = this.form.get('planId');
    plan?.enable({ emitEvent: false });
    if (change.planId) {
      plan?.setValue(String(change.planId), { emitEvent: false });
      this.updatePlanLogic(String(change.planId));
    }
    const company = this.form.get('companyEntryDate');
    company?.setValue(change.companyEntryDate, { emitEvent: false });
    if (change.companyEntryDateEditable) company?.enable({ emitEvent: false });
    else company?.disable({ emitEvent: false });
    // La fecha de ingreso la pone el sistema (el día del mensaje).
    this.form.get('entryDate')?.disable({ emitEvent: false });
    this.form.markAllAsTouched();
  }

  get isEdit(): boolean {
    return this.mode() === 'edit';
  }

  get title(): string {
    if (this.planChange()) return 'Cambio de plan';
    return this.isEdit ? 'Editar Afiliado' : 'Nuevo Afiliado';
  }

  private todayDate(): string {
    // Get current date in Colombia timezone (UTC-5) to avoid UTC day mismatch
    return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  }

  private toLocalDateStr(value: string | Date | null | undefined): string {
    if (!value) return '';
    const str = typeof value === 'string' ? value : value.toISOString();
    // Handle DD-MM-YYYY or DD/MM/YYYY format
    const ddmmyyyy = str.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
    if (ddmmyyyy) return `${ddmmyyyy[3]}-${ddmmyyyy[2]}-${ddmmyyyy[1]}`;
    // Take the first 10 chars (YYYY-MM-DD). Date fields from the backend come as pure date strings
    // or as UTC-midnight timestamps; both yield the correct Colombia calendar date via substring.
    return str.substring(0, 10);
  }

  private loadCatalogs$() {
    this.catalogsLoading.set(true);
    return forkJoin({
      plans: this._service.getPlans(),
      companies: this._service.getCompanies(),
      groupers: this._service.getGroupers(),
      fidelizadores: this._service.getFidelizadores(),
      epsList: this._service.getEpsList(),
      references: this._service.getReferences(),
      pensions: this._service.getPensions(),
      compensationBoxes: this._service.getCompensationBoxes(),
      departments: this._service.getDepartments(),
      branches: this._service.getBranchesDropdown(),
      origins: this._service.getOrigins(),
      whatsappCountryCodes: this._service.getWhatsappCountryCodes(),
      novelties: this._service.getNovelties(),
    }).pipe(
      switchMap(({ plans, companies, groupers, fidelizadores, epsList, references, pensions, compensationBoxes, departments, branches, origins, whatsappCountryCodes, novelties }) => {
        this.novelties.set(novelties);
        this.plans.set(plans);
        this.companies.set(companies);
        this.groupers.set(groupers);
        this.fidelizadores.set(fidelizadores);
        this.epsList.set(epsList);
        this.references.set(references);
        this.pensions.set(pensions);
        this.compensationBoxes.set(compensationBoxes);
        this.departments.set(departments);
        this.branches.set(branches);
        this.origins.set(origins);
        if (whatsappCountryCodes.length) {
          this.whatsappCountryOptions.set(whatsappCountryCodes.map(toWhatsappCountryOption));
        }
        this.catalogsLoading.set(false);
        return of(null);
      }),
    );
  }

  /**
   * Llena el formulario con los datos de una solicitud. Se llama con los
   * catálogos ya cargados y respeta las dependencias entre campos: primero el
   * tipo y el plan (que habilitan EPS/ARL/pensión/caja), después esos campos;
   * el municipio cuando llegan los del departamento; el asesor cuando llegan
   * los del fidelizador.
   */
  private applyPrefill(p: AffiliateFormPrefill): void {
    const text = (value: string | null | undefined) => value ?? '';
    const id = (value: number | null | undefined) => (value ? String(value) : '');

    // Las dos secciones abiertas: lo que llega de una solicitud se revisa completo.
    this.section2Open = true;

    this.form.patchValue({
      documentType: p.documentType || 'CC',
      documentNumber: text(p.documentNumber),
      firstName: text(p.firstName),
      lastName: text(p.lastName),
      birthDate: text(p.birthDate),
      gender: text(p.gender),
      phone: text(p.phone),
      email: text(p.email),
      address: text(p.address),
      reference: text(p.reference),
      observation: text(p.observation),
      documentExpDate: text(p.documentExpDate),
    });
    if (p.whatsappNumber) {
      // El formulario lleva el indicativo en su desplegable y el número local aparte.
      const digits = p.whatsappNumber.replace(/\D/g, '');
      const code =
        p.whatsappCountryCode ??
        [...this.whatsappKnownCodes]
          .sort((a, b) => b.length - a.length)
          .find((c) => digits.length > 10 && digits.startsWith(c));
      // Con un indicativo que no está en el desplegable no se adivina: se deja vacío.
      if (code && this.whatsappKnownCodes.includes(code)) {
        const whatsapp = splitWhatsappNumber(digits, code, this.whatsappKnownCodes);
        this.form.patchValue({
          whatsappCountryCode: whatsapp.countryCode,
          whatsappNumber: whatsapp.localNumber,
        });
      }
    }

    const plan = this.plans().find((item) => String(item.id) === id(p.planId));
    if (plan) {
      if (plan.affiliateType) this.form.get('affiliateType')?.setValue(plan.affiliateType);
      this.form.get('planId')?.setValue(String(plan.id));
      this.form.patchValue({
        epsId: id(p.epsId),
        pensionId: id(p.pensionId),
        compensationBoxId: id(p.compensationBoxId),
        arl: p.arl ?? null,
      });
      // Después del plan: el formulario borra el cargo si el plan no lleva ARL.
      if (p.profession) this.form.get('profession')?.setValue(p.profession);
    }
    this.form.patchValue({
      companyId: id(p.companyId),
      grouperId: id(p.grouperId),
      originId: p.originId ?? null,
    });
    // Después del origen: al cambiarlo, el formulario limpia la fecha si ese origen no la usa.
    if (p.originDate) this.form.get('originDate')?.setValue(p.originDate);

    if (p.departmentCode) {
      this.form.get('departmentCode')?.setValue(p.departmentCode, { emitEvent: false });
      this.citiesLoading.set(true);
      this._service.getCitiesByDepartment(p.departmentCode).subscribe((cities) => {
        this.cities.set(cities);
        this.citiesLoading.set(false);
        if (p.cityCode) this.form.get('cityCode')?.setValue(p.cityCode);
      });
    }

    if (p.fidelizadorId) {
      this.form.get('fidelizadorId')?.setValue(id(p.fidelizadorId), { emitEvent: false });
      this.loadAdvisorsForFidelizador(p.fidelizadorId).subscribe(() => {
        if (p.advisorId) this.form.get('advisorId')?.setValue(id(p.advisorId));
      });
    }

  }

  // "Asesor" depende de "Fidelización" igual que Municipio depende de
  // Departamento: sin fidelizador elegido, la lista de asesores queda vacía.
  private loadAdvisorsForFidelizador(fidelizadorId: string | number | null | undefined) {
    if (!fidelizadorId) {
      this.advisors.set([]);
      return of([]);
    }
    return this._service.getAdvisors(fidelizadorId).pipe(
      switchMap((advisors) => {
        this.advisors.set(advisors);
        return of(advisors);
      }),
    );
  }

  // Modo edición: primero cargamos catálogos, los asesores del fidelizador del
  // afiliado y las ciudades del departamento del afiliado, y solo cuando todo eso
  // ya está disponible rellenamos el formulario. Así evitamos que patchForm()
  // dispare valueChanges (planId, cityCode, fidelizadorId, etc.) con catálogos
  // todavía vacíos, que borraban campos (profesión, ARL, AFP, CCF, EPS, municipio,
  // asesor) y luego "aparecían solos" al reabrir el modal.
  private loadEditData(a: AffiliateMember): void {
    this.citiesLoading.set(true);
    this.loadCatalogs$().pipe(
      switchMap(() => forkJoin({
        cities: a.departmentCode ? this._service.getCitiesByDepartment(a.departmentCode) : of([]),
        advisors: this.loadAdvisorsForFidelizador(a.fidelizadorId),
      })),
    ).subscribe({
      next: ({ cities }) => {
        this.cities.set(cities);
        this.subNovelties.set([]);
        this.citiesLoading.set(false);

        this.patchForm(a);

        if (a.planId) {
          this.updatePlanLogic(String(a.planId));
        }
        this.affiliateIsActive = !!a.isActive;
        // El plan solo puede cambiarse con el afiliado desactivado, salvo con
        // el permiso 'edit_plan_active'.
        if (a.isActive && !this.canEditPlanWhileActive) {
          this.form.get('planId')?.disable({ emitEvent: false });
        } else {
          this.form.get('planId')?.enable({ emitEvent: false });
        }
        // El origen del afiliado (y su fecha) siguen la regla original: solo
        // se corrigen con el afiliado desactivado.
        if (a.isActive) {
          this.form.get('originId')?.disable({ emitEvent: false });
        } else {
          this.form.get('originId')?.enable({ emitEvent: false });
        }
        // Se llama después de fijar affiliateIsActive para que originDate quede
        // bloqueado/desbloqueado con la regla correcta desde el primer render.
        this.validateOriginDate(a.originId ?? null);
        this.applyPlanChange();
        if (a.grouperId) {
          const selectedGrouper = this.groupers().find(g => String(g.id) === String(a.grouperId));
          this.selectedGrouperLabel = selectedGrouper ? selectedGrouper.name.toUpperCase() : '';
        }
        this.validateAffiliateType();

        this.formReady.set(true);
      },
      error: () => {
        this.catalogsLoading.set(false);
        this.citiesLoading.set(false);
        this.formReady.set(true);
      },
    });
  }

  private patchForm(a: AffiliateMember): void {
    this.selectedFiles = [];
    this.existingDocumentId = a.documents?.[0]?.id ?? null;
    this.keepExistingDocument = true;
    this.fileError.set(null);
    if (this.fileInputRef?.nativeElement) {
      this.fileInputRef.nativeElement.value = '';
    }
    const whatsapp = splitWhatsappNumber(a.whatsappNumber, a.whatsappCountryCode, this.whatsappKnownCodes);
    this.form.patchValue({
      documentType: a.documentType,
      documentNumber: a.documentNumber,
      firstName: a.firstName ?? '',
      lastName: a.lastName ?? '',
      birthDate: this.toLocalDateStr(a.birthDate),
      documentExpDate: this.toLocalDateStr(a.documentExpDate),
      gender: a.gender ?? '',
      phone: a.phone ?? '',
      email: a.email ?? '',
      address: a.address ?? '',
      municipality: a.municipality ?? '',
      departmentCode: a.departmentCode ?? '',
      cityCode: a.cityCode ?? '',
      reference: a.reference ?? '',
      whatsappNumber: whatsapp.localNumber,
      whatsappCountryCode: whatsapp.countryCode,
      profession: a.profession ?? '',

      companyId: a.companyId ? String(a.companyId) : '',
      planId: a.planId ? String(a.planId) : '',
      grouperId: a.grouperId ? String(a.grouperId) : '',
      advisorId: a.advisorId ? String(a.advisorId) : '',
      fidelizadorId: a.fidelizadorId ? String(a.fidelizadorId) : '',
      epsId: a.epsId ? String(a.epsId) : '',
      isActive: a.isActive ?? true,
      discount: a.discount ?? null,
      affiliateType: a.affiliateType ?? 'DEPENDIENTE',
      originId: a.originId ?? null,
      originDate: this.toLocalDateStr(a.originDate),
      companyEntryDate: this.toLocalDateStr(a.companyEntryDate ?? this.todayDate()),
      entryDate: this.toLocalDateStr(a.entryDate),
      arl: a.arl ?? null,
      pensionId: a.pensionId ? String(a.pensionId) : '',
      compensationBoxId: a.compensationBoxId ? String(a.compensationBoxId) : '',
      branchId: a.branchId ? String(a.branchId) : '',
      observation: a.observation ?? '',
      // La novedad no se guarda: ya quedó escrita en la Observación.
      noveltyId: '',
      subNoveltyId: '',
    }, { emitEvent: false });
    this.lastNoveltyText = '';
    this.syncSubNoveltyValidator();

    // In edit mode: entryDate solo se habilita para roles con permiso 'edit_entry_date';
    // companyEntryDate siempre es editable.
    this.applyEntryDatePermission();
    this.form.get('companyEntryDate')?.enable({ emitEvent: false });

    const existingDoc = a.documents?.[0];
    if (existingDoc) {
      const displayName = existingDoc.fileName.split('/').pop() || existingDoc.fileName;
      this.form.get('documentFile')?.setValue(displayName, { emitEvent: false });
    } else {
      this.form.get('documentFile')?.setValue('', { emitEvent: false });
    }

    this.errorMessage.set(null);
  }

  selectedFiles: File[] = [];
  existingDocumentId: number | null = null;
  private keepExistingDocument = true;
  @ViewChild('fileInput') fileInputRef?: ElementRef<HTMLInputElement>;

  downloadingDocId = signal<number | null>(null);

  // Muestra un rótulo compacto y consistente con affiliate-documents-modal
  // en vez del nombre poco legible que Supabase le da al archivo.
  existingDocumentLabel(index: number): string {
    return `Documento ${index + 1}`;
  }

  downloadExistingDocument(docId: number): void {
    const affiliateId = this.affiliate()?.id;
    if (!affiliateId) return;
    this.downloadingDocId.set(docId);
    this._service.downloadBlob(affiliateId, docId).subscribe({
      next: (blob) => {
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = `${this.affiliate()?.documentNumber ?? 'documento'}.pdf`;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        URL.revokeObjectURL(objectUrl);
        this.downloadingDocId.set(null);
      },
      error: () => {
        this._toast.showError('No se pudo descargar el archivo');
        this.downloadingDocId.set(null);
      },
    });
  }

  private static readonly ALLOWED_FILE_TYPES = ['application/pdf'];
  // Espejo de UPLOAD_LIMITS.affiliateDocuments en el backend
  // (common/upload-limits.interceptor.ts): cambiar los dos a la vez.
  private static readonly MAX_FILE_SIZE_MB = 10;
  private static readonly MAX_FILES = 10;
  private static readonly MAX_TOTAL_SIZE_MB = 30;

  private updateDocumentFileControl(): void {
    const value = this.selectedFiles.length > 0 ? this.selectedFiles.map((f) => f.name).join(', ') : null;
    this.form.get('documentFile')?.setValue(value, { emitEvent: false });
  }

  onFileSelected(event: any): void {
    const files: File[] = Array.from(event.target.files ?? []);
    this.fileError.set(null);
    if (files.length === 0) return;

    if (this.selectedFiles.length + files.length > AffiliateFormModalComponent.MAX_FILES) {
      this.fileError.set(`Puedes adjuntar máximo ${AffiliateFormModalComponent.MAX_FILES} archivos.`);
      event.target.value = '';
      return;
    }

    const maxBytes = AffiliateFormModalComponent.MAX_FILE_SIZE_MB * 1024 * 1024;
    for (const file of files) {
      if (!AffiliateFormModalComponent.ALLOWED_FILE_TYPES.includes(file.type)) {
        this.fileError.set('Solo se permiten archivos en formato PDF.');
        event.target.value = '';
        return;
      }
      if (file.size > maxBytes) {
        this.fileError.set(`Cada archivo no puede superar ${AffiliateFormModalComponent.MAX_FILE_SIZE_MB} MB.`);
        event.target.value = '';
        return;
      }
    }

    const totalBytes = [...this.selectedFiles, ...files].reduce((sum, file) => sum + file.size, 0);
    if (totalBytes > AffiliateFormModalComponent.MAX_TOTAL_SIZE_MB * 1024 * 1024) {
      const totalMb = (totalBytes / (1024 * 1024)).toFixed(1);
      this.fileError.set(
        `Los archivos suman ${totalMb} MB y el máximo por envío es ${AffiliateFormModalComponent.MAX_TOTAL_SIZE_MB} MB. Comprime alguno o súbelos en otro momento.`,
      );
      event.target.value = '';
      return;
    }

    this.selectedFiles = [...this.selectedFiles, ...files];
    this.keepExistingDocument = false;
    this.updateDocumentFileControl();
    event.target.value = '';
  }

  removeFile(index: number): void {
    this.selectedFiles = this.selectedFiles.filter((_, i) => i !== index);
    this.keepExistingDocument = false;
    this.fileError.set(null);
    this.updateDocumentFileControl();
  }

  clearFile(): void {
    this.selectedFiles = [];
    this.keepExistingDocument = false;
    this.fileError.set(null);
    this.form.get('documentFile')?.setValue(null, { emitEvent: false });
    if (this.fileInputRef?.nativeElement) {
      this.fileInputRef.nativeElement.value = '';
    }
  }

  onDocumentNumberBlur(): void {
    // Chequeo instantáneo con lo ya cargado en la página actual (feedback inmediato)...
    this.checkDuplicate();
    // ...y chequeo contra el backend (cubre afiliados fuera de la página actual/paginación,
    // y afiliados desactivados) para no descubrir el duplicado recién al enviar el formulario.
    this.checkDuplicateRemote();
  }

  private checkDuplicate(): void {
    const docNumber = this.form.value.documentNumber?.trim();
    if (!docNumber) { this.duplicateDocument.set(false); this.duplicateDocumentMessage.set(null); return; }
    const currentDocNumber = this.affiliate()?.documentNumber?.trim();
    const exists = this.existingAffiliates().some(
      (a) => a.documentNumber?.trim() === docNumber && a.documentNumber?.trim() !== currentDocNumber
    );
    this.duplicateDocument.set(exists);
    if (exists) {
      this.duplicateDocumentMessage.set('Ya existe un afiliado con este número de documento.');
    } else {
      this.duplicateDocumentMessage.set(null);
    }
  }

  private checkDuplicateRemote(): void {
    const docNumber = this.form.value.documentNumber?.trim();
    const currentDocNumber = this.affiliate()?.documentNumber?.trim();
    if (!docNumber || docNumber === currentDocNumber) return;

    this._service.checkDocumentExists(docNumber).subscribe((res) => {
      // Si mientras tanto el usuario ya cambió el campo, ignorar esta respuesta tardía.
      if (this.form.value.documentNumber?.trim() !== docNumber) return;
      if (res?.exists) {
        this.duplicateDocument.set(true);
        this.duplicateDocumentMessage.set(
          res.isActive
            ? 'Ya existe un afiliado activo con este número de documento.'
            : 'Ya existe un afiliado con este número de documento, pero está desactivado. Reactívalo en vez de crear uno nuevo.',
        );
      }
    });
  }

  onClose(): void {
    this.closed.emit();
  }

  onSubmit(): void {
    this.checkDuplicate();
    if (this.duplicateDocument()) {
      // El mensaje ya se muestra debajo del campo de documento (duplicateDocumentMessage);
      // no se repite en el banner de errorMessage para no duplicar el aviso.
      return;
    }
    if (this.isSubmitDisabled) {
      this.form.markAllAsTouched();
      return;
    }

    // Chequeo final y autoritativo contra el backend (cubre afiliados fuera de la
    // página actual y desactivados) antes de construir y enviar el DTO — así el
    // usuario nunca llena todo el formulario para enterarse del duplicado al final.
    const docNumber = this.form.value.documentNumber?.trim();
    const currentDocNumber = this.affiliate()?.documentNumber?.trim();

    if (docNumber && docNumber !== currentDocNumber) {
      this.isLoading.set(true);
      this._service.checkDocumentExists(docNumber).subscribe((res) => {
        if (res?.exists) {
          this.isLoading.set(false);
          this.duplicateDocument.set(true);
          this.duplicateDocumentMessage.set(
            res.isActive
              ? 'Ya existe un afiliado activo con este número de documento.'
              : 'Ya existe un afiliado con este número de documento, pero está desactivado. Reactívalo en vez de crear uno nuevo.',
          );
          return;
        }
        this.proceedWithSubmit();
      });
    } else {
      this.proceedWithSubmit();
    }
  }

  private proceedWithSubmit(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    const raw = this.form.getRawValue();

    const toNumberOrNull = (value: any): number | null => {
      if (value === null || value === undefined || String(value).trim() === '') {
        return null;
      }
      const parsed = Number(value);
      return isNaN(parsed) ? null : parsed;
    };
    const firstName = (raw.firstName ?? '').trim();
    const lastName = (raw.lastName ?? '').trim();
    const dto: CreateAffiliateMemberDto = {
      documentType: raw.documentType!,
      documentNumber: raw.documentNumber!,
      firstName,
      lastName,
      fullName: [firstName, lastName].filter(Boolean).join(' '),
      birthDate: raw.birthDate || undefined,
      documentExpDate: raw.documentExpDate || undefined,
      phone: raw.phone || undefined,
      email: raw.email || undefined,
      address: raw.address || undefined,
      // municipality/departmentCode ya no son columnas de clients ni campos del DTO del
      // backend (forbidNonWhitelisted rechaza campos desconocidos): solo se usan aquí
      // para la cascada departamento -> municipio del formulario. Solo se envía cityCode,
      // que es la única columna real de ubicación (FK hacia cities).
      cityCode: raw.cityCode || undefined,
      reference: raw.reference!,
      // null (no undefined) cuando queda vacío: así el backend sí limpia el
      // número guardado si lo borraron a propósito en la edición.
      // Se envía con el indicativo elegido adelante (ej. 58 + número local).
      whatsappNumber: composeWhatsappNumber(
        raw.whatsappCountryCode || DEFAULT_WHATSAPP_COUNTRY_CODE,
        raw.whatsappNumber,
      ),
      whatsappCountryCode: raw.whatsappCountryCode || DEFAULT_WHATSAPP_COUNTRY_CODE,
      profession: raw.profession || undefined,
      gender: raw.gender || undefined,
      whatsappEntryDate: this.todayDate(),
      planId: toNumberOrNull(raw.planId),
      companyId: toNumberOrNull(raw.companyId),
      grouperId: toNumberOrNull(raw.grouperId),
      advisorId: toNumberOrNull(raw.advisorId),
      fidelizadorId: toNumberOrNull(raw.fidelizadorId),
      epsId: toNumberOrNull(raw.epsId),
      pensionId: toNumberOrNull(raw.pensionId),
      compensationBoxId: toNumberOrNull(raw.compensationBoxId),
      branchId: toNumberOrNull(raw.branchId),
      isActive: raw.isActive ?? true,
      discount: toNumberOrNull(raw.discount) ?? undefined,
      affiliateType: raw.affiliateType as 'INDEPENDIENTE' | 'DEPENDIENTE' | undefined,
      originId: toNumberOrNull(raw.originId) ?? undefined,
      originDate: this.isMetaOrWebOrigin ? (raw.originDate || undefined) : undefined,
      // companyEntryDate comes from its own form control (disabled), NOT from entryDate
      companyEntryDate: raw.companyEntryDate || this.toLocalDateStr(this.todayDate()),
      // Al crear, entryDate siempre viaja (por defecto hoy). En edición solo se envía
      // si el rol tiene permiso para corregirla: si no, el backend rechazaría el cambio.
      entryDate: this.isEdit
        ? (this.canEditEntryDate ? (raw.entryDate || undefined) : undefined)
        : (raw.entryDate || this.toLocalDateStr(this.todayDate())),
      arl: raw.arl ?? undefined,
      observation: raw.observation?.trim() || undefined,
      // Los certificados (certEps/certArl/...) ya no viajan desde este
      // formulario: se marcan desde el flujo de cargue o desde la lista.
      // isNew solo se envía al crear (siempre true); en edición no se envía (el backend tampoco lo acepta)
      ...(this.isEdit ? {} : { isNew: true }),
    };

    const customCreate = this.createFn();
    const customUpdate = this.updateFn();
    const obs =
      this.isEdit && customUpdate
        ? (customUpdate(dto) as Observable<any>)
        : this.isEdit && this.affiliate()?.id
        ? this._service.updateAffiliate(this.affiliate()!.id!, dto)
        : customCreate
          ? customCreate(dto)
          : this._service.createAffiliate(dto);

    obs.subscribe({
      next: (result: any) => {
        const successMsg = this.planChange()
          ? 'Plan cambiado. El afiliado sigue inactivo: actívalo en Afiliados'
          : this.isEdit ? 'Afiliado actualizado exitosamente' : 'Afiliación creada exitosamente';
        // El cambio de plan responde con la solicitud, no con el afiliado.
        const affiliateId = this.planChange() ? this.affiliate()?.id : (result?.id ?? this.affiliate()?.id);

        const finalize = () => {
          this._toast.showSuccess(successMsg);
          if (!this.isEdit) {
            if (result?.siigoSyncStatus === 'SUCCESS') {
              this._toast.showSuccess('Afiliado creado en Siigo correctamente');
            } else if (result?.siigoSyncStatus === 'FAILED') {
              this._toast.showError(result?.siigoSyncError || 'No se pudo crear el afiliado en Siigo');
            }
          }
          this.isLoading.set(false);
          this.saved.emit();
        };

        const uploadNewFile = () => {
          if (this.selectedFiles.length > 0 && affiliateId) {
            this._service.uploadDocuments(affiliateId, this.selectedFiles).subscribe({
              next: () => finalize(),
              error: () => {
                this.fileError.set('El afiliado fue guardado, pero no se pudieron subir los documentos. Inténtalo nuevamente.');
                finalize();
              },
            });
          } else {
            finalize();
          }
        };

        // Delete old document if needed (grouper changed away from GESTIÓN, or user replaced/cleared file)
        const shouldDelete = !this.keepExistingDocument && !!this.existingDocumentId && !!affiliateId;
        if (shouldDelete) {
          this._service.deleteDocument(affiliateId!, this.existingDocumentId!).subscribe({
            next: () => uploadNewFile(),
            error: () => uploadNewFile(), // Continue even if delete fails
          });
        } else {
          uploadNewFile();
        }
      },
      error: (err) => {
        const backend = err?.error;
        if (backend?.message) {
          const msg = Array.isArray(backend.message)
            ? backend.message.join(' • ')
            : String(backend.message);
          this.errorMessage.set(msg);
        } else {
          this.errorMessage.set(err.message ?? 'Ha ocurrido un error inesperado.');
        }
        this.isLoading.set(false);
      },
    });
  }

  isFieldInvalid(field: string): boolean {
    const control = this.form.get(field);
    return !!(control && control.invalid && control.touched);
  }
}

