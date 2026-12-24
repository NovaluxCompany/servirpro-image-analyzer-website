import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, Subject, debounceTime, map, of } from 'rxjs';
import { AffiliationRequestsService } from '../../services/affiliation-requests.service';
import { AffiliateMembersService } from '../../services/affiliate-members.service';
import { Plan } from '../../interfaces/catalog.interface';
import { extractWhatsappNumber } from '../../utils/whatsapp-number.util';
import {
  AffiliationRequestDetail,
  AffiliationRequestFileRead,
  AffiliationRequestListItem,
  AffiliationRequestMessage,
  AffiliationRequestObservation,
  AffiliationRequestPerson,
  AffiliationRequestStage,
  AffiliationRequestStatus,
  AffiliationRequestSummary,
} from '../../interfaces/affiliation-request.interface';
import {
  AffiliateMember,
  CreateAffiliateMemberDto,
  UpdateAffiliateMemberDto,
} from '../../interfaces/affiliate-member.interface';
import {
  AffiliateFormModalComponent,
  AffiliateFormPrefill,
} from '../../components/affiliate-form-modal/affiliate-form-modal';
import { ToastService } from '../../../../core/service/toast.service';
import { ConfigGeneralService } from '../../../../core/service/config-general.service';
import { PermissionService } from '../../../../core/service/permission.service';
import {
  AFFILIATION_REQUESTS_MENU_PATH,
  WHATSAPP_CONNECTION_MENU_PATH,
} from '../../affiliates.routes';
import {
  PageSizeControlComponent,
  REGISTROS_POR_PAGINA_KEY,
  MIN_PAGE_SIZE,
} from '../../../../shared/components/page-size-control/page-size-control';
import { TableScrollComponent } from '../../../../shared/components/table-scroll/table-scroll';
import {
  ReviewRow,
  aiFieldLabel,
  buildReviewSummary,
  isWarning,
  noticeHelp,
  PLAN_CHANGE_ACTIVE_MESSAGE,
  REQUEST_STATUS_CLASSES,
  REQUEST_STATUS_LABELS,
} from '../../utils/affiliation-request-review.util';
import {
  AffiliatePlanChange,
  AffiliateReviewNotes,
} from '../../components/affiliate-form-modal/affiliate-form-modal';
import {
  TimelineTone,
  buildTimeline,
  summarizeTimeline,
} from '../../utils/affiliation-request-timeline.util';

const AUTO_REFRESH_INTERVAL_MS = 20_000;

interface StatusTab {
  key: string;
  label: string;
  /** Color del punto de la pestaña. */
  dot: string;
  /** Vacío = todas. */
  statuses: AffiliationRequestStatus[];
  /** Cambios de plan: van en su propia pestaña. */
  kind?: 'plan-change' | 'no-plan-change';
}

const TABS: StatusTab[] = [
  { key: 'review', label: 'Por revisar', dot: 'bg-amber-500', statuses: ['PENDIENTE_REVISION'], kind: 'no-plan-change' },
  { key: 'plan-change', label: 'Cambios de plan', dot: 'bg-violet-500', statuses: ['PENDIENTE_REVISION'], kind: 'plan-change' },
  { key: 'failed', label: 'Con error', dot: 'bg-red-500', statuses: ['FALLIDA'] },
  { key: 'processing', label: 'En proceso', dot: 'bg-blue-500', statuses: ['RECIBIDA', 'PROCESANDO'] },
  { key: 'created', label: 'Creadas', dot: 'bg-emerald-500', statuses: ['CREADA_AUTO', 'CREADA'] },
  { key: 'rejected', label: 'Rechazadas', dot: 'bg-gray-400', statuses: ['RECHAZADA'] },
  { key: 'all', label: 'Todas', dot: 'bg-gray-300', statuses: [] },
];

const STATUS_LABELS = REQUEST_STATUS_LABELS;
const STATUS_CLASSES = REQUEST_STATUS_CLASSES;

/** Franja de color a la izquierda de cada fila de la bandeja. */
const STATUS_ACCENTS: Record<AffiliationRequestStatus, string> = {
  RECIBIDA: 'border-l-blue-400',
  PROCESANDO: 'border-l-blue-400',
  PENDIENTE_REVISION: 'border-l-amber-400',
  CREADA_AUTO: 'border-l-emerald-400',
  CREADA: 'border-l-emerald-400',
  RECHAZADA: 'border-l-gray-300',
  FALLIDA: 'border-l-red-500',
};

const STATUS_DOTS: Record<AffiliationRequestStatus, string> = {
  RECIBIDA: 'bg-blue-500',
  PROCESANDO: 'bg-blue-500',
  PENDIENTE_REVISION: 'bg-amber-500',
  CREADA_AUTO: 'bg-emerald-500',
  CREADA: 'bg-emerald-500',
  RECHAZADA: 'bg-gray-400',
  FALLIDA: 'bg-red-500',
};

const TONE_CLASSES: Record<TimelineTone, { dot: string; ring: string; text: string }> = {
  neutral: { dot: 'bg-gray-400', ring: 'ring-gray-100', text: 'text-gray-700' },
  success: { dot: 'bg-emerald-500', ring: 'ring-emerald-100', text: 'text-gray-800' },
  warning: { dot: 'bg-amber-500', ring: 'ring-amber-100', text: 'text-gray-800' },
  danger: { dot: 'bg-red-500', ring: 'ring-red-100', text: 'text-red-800' },
  info: { dot: 'bg-blue-500', ring: 'ring-blue-100', text: 'text-gray-800' },
};

const STAGE_LABELS: Record<AffiliationRequestStage, string> = {
  MEDIOS: 'Descarga de archivos',
  LECTURA_MENSAJE: 'Lectura del mensaje',
  LECTURA_DOCUMENTOS: 'Lectura de documentos',
  PDF: 'Armado del PDF',
  VALIDACION_EXTERNA: 'Consulta ADRES / RUAF',
  REGLAS: 'Reglas de agrupadora',
  DECISION: 'Decisión',
};

const SIDE_LABELS: Record<AffiliationRequestFileRead['side'], string> = {
  FRONT: 'Frente',
  BACK: 'Reverso',
  BOTH: 'Ambas caras',
  OTHER: 'Otro',
};

@Component({
  selector: 'app-affiliation-requests-list',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    AffiliateFormModalComponent,
    PageSizeControlComponent,
    TableScrollComponent,
  ],
  templateUrl: './affiliation-requests-list.html',
})
export class AffiliationRequestsListComponent implements OnInit, OnDestroy {
  private _service = inject(AffiliationRequestsService);
  private _toast = inject(ToastService);
  private _members = inject(AffiliateMembersService);
  private _router = inject(Router);
  private _route = inject(ActivatedRoute);
  /** Se llegó desde la Bandeja WhatsApp (número del chat): «volver» regresa allá. */
  fromInboxChat = signal<string | null>(null);
  private _configGeneralService = inject(ConfigGeneralService);
  private _permission = inject(PermissionService);

  readonly tabs = TABS;
  activeTab = signal<StatusTab>(TABS[0]);
  summary = signal<AffiliationRequestSummary>({});

  items = signal<AffiliationRequestListItem[]>([]);
  isLoading = signal(false);
  currentPage = signal(1);
  pageSize = signal(MIN_PAGE_SIZE);
  totalItems = signal(0);
  totalPages = signal(0);
  filterSearch = '';

  // ── Detalle ───────────────────────────────────────────────────────
  detail = signal<AffiliationRequestDetail | null>(null);
  detailLoading = signal(false);
  actionLoading = signal(false);
  showRejectForm = signal(false);
  rejectReason = '';

  // ── Formulario de afiliado (Crear afiliado) ───────────────────────
  showFormModal = signal(false);
  formPrefill = signal<AffiliateFormPrefill | null>(null);

  private autoRefreshHandle?: ReturnType<typeof setInterval>;
  private filterSubject = new Subject<void>();

  /** Archivos (fotos y PDF) de la solicitud abierta. */
  detailFiles = computed(() => (this.detail()?.messages ?? []).filter((m) => m.isMedia));

  /** Qué documentos quedarán adjuntos al afiliado al crearlo. */
  attachmentsNote = computed(() => {
    const stored = this.detailFiles().filter((m) => m.mediaStatus === 'STORED');
    const photos = stored.filter((m) => this.isImage(m)).length;
    const pdfs = stored.filter((m) => m.mimeType === 'application/pdf').length;
    const parts = [
      photos ? `el PDF con ${photos === 1 ? 'la foto' : `las ${photos} fotos`}` : '',
      pdfs ? (pdfs === 1 ? 'el PDF que envió el asesor, tal cual' : `los ${pdfs} PDF que envió el asesor, tal cual`) : '',
    ].filter(Boolean);
    return parts.length ? `Al crear el afiliado se adjuntan ${parts.join(' y ')}.` : '';
  });

  // Con `?? []`: una solicitud que falló antes de leer no trae este bloque.
  detailBeneficiaries = computed(() => this.detail()?.documentsData?.beneficiaries ?? []);

  /** Novedades que hay que resolver antes de crear el afiliado. */
  pendingNotices = computed(() => (this.detail()?.observations ?? []).filter(isWarning));
  /** Novedades que solo informan. */
  infoNotices = computed(() => (this.detail()?.observations ?? []).filter((o) => !isWarning(o)));
  showInfoNotices = signal(false);
  showHistory = signal(false);

  // ---- Reingreso: se reactiva el afiliado que ya existe en vez de crear uno
  reentry = computed(() => this.detail()?.proposedData?.reentry ?? null);
  /** Solo se puede reactivar si se encontró la afiliación y está inactiva. */
  canReactivate = computed(() => {
    const r = this.reentry();
    return !!r?.affiliationId && r.isActive === false;
  });
  /** Planes dependientes, para corregir el plan antes de reactivar. */
  reentryPlans = signal<Plan[]>([]);
  reentryPlanId: number | null = null;
  reentryReference = '';
  reentryProfession = '';
  /** Ingreso a la empresa, YYYY-MM-DD. Por defecto el primero del mes; editable solo si el reingreso es ordinario. */
  reentryCompanyEntryDate = '';
  /** Datos completos del afiliado que reingresa, en dos grupos, para revisarlo sin salir de la solicitud. */
  /** Reingreso: el afiliado tal como está hoy (en vivo); las lecturas guardaban una copia. */
  reentryAffiliate = computed(() => this.detail()?.reentryAffiliate ?? this.reentry()?.current ?? null);
  /** Cambio de plan con el afiliado activo: no se deja cambiar el plan hasta que lo inactiven en Afiliados. */
  planChangeBlocked = computed(() => !!(this.reentryAffiliate()?.isActive ?? this.reentry()?.isActive));
  /** Todos sus datos, con los mismos campos y en el mismo orden del formulario de crear afiliado. */
  reentryDetails = computed(() => {
    const c = this.reentryAffiliate();
    if (!c) return null;
    const day = (value: string | null | undefined) => (value ? this.formatDay(value) : null);
    const gender = c.gender === 'MASCULINO' ? 'Hombre' : c.gender === 'FEMENINO' ? 'Mujer' : c.gender;
    const type =
      c.affiliateType === 'DEPENDIENTE' ? 'Dependiente' : c.affiliateType === 'INDEPENDIENTE' ? 'Independiente' : c.affiliateType;
    const rows = (items: Array<[string, string | number | null | undefined]>) =>
      items.map(([label, value]) => ({ label, value: value === null || value === undefined || value === '' ? '—' : String(value) }));
    return [
      {
        title: 'Datos personales',
        rows: rows([
          ['Tipo de documento', c.documentType],
          ['Número de documento', c.documentNumber],
          ['Nombres', c.firstName ?? c.fullName],
          ['Apellidos', c.lastName],
          ['Referencia', c.reference],
          ['WhatsApp certificados', c.whatsappNumber],
          ['Fecha de nacimiento', day(c.birthDate)],
          ['Género', gender],
          ['Fecha expedición documento', day(c.documentExpDate)],
          ['Teléfono / Celular', c.phone],
          ['Correo electrónico', c.email],
          ['Departamento', c.departmentName],
          ['Ciudad', c.cityName],
          ['Dirección de residencia', c.address],
          ['Fecha de ingreso', day(c.entryDate)],
        ]),
      },
      {
        title: 'Datos de afiliación',
        rows: rows([
          ['Plan', c.planName],
          ['Descuento', c.discount],
          ['Tipo de afiliado', type],
          ['Origen', c.originLabel],
          ['Fecha origen', day(c.originDate)],
          ['Profesión', c.profession],
          ['Empresa', c.companyName],
          ['Agrupadora', c.grouperName],
          ['Sucursal', c.branchName],
          ['Fidelizador', c.fidelizadorName],
          ['Asesor', c.advisorName],
          ['EPS', c.epsName],
          ['Fecha ingreso empresa', day(c.companyEntryDate)],
          ['Nivel ARL', c.arl],
          ['Fondo de pensiones', c.pensionName],
          ['Caja de compensación', c.compensationBoxName],
          ['Categoría', c.category],
          ['Observación', c.observation],
          ['Afiliado desde', day(c.affiliatedSince)],
          ['Motivo de la inactivación', c.deactivationReason],
        ]),
      },
    ];
  });
  /** Solo los reingresos ordinarios permiten otra fecha de ingreso a la empresa. */
  canEditReentryDate = computed(() => this.reentry()?.category === 'ORDINARIO');
  /** Primero del mes del mensaje (lo calcula la API; este respaldo cubre solicitudes leídas antes). */
  reentryFirstOfMonth = computed(() => {
    const r = this.reentry();
    return r ? (r.newCompanyEntryDate ?? `${r.newEntryDate.slice(0, 8)}01`) : '';
  });
  confirmReactivate = signal(false);
  /** Historial como línea de tiempo (más reciente abajo) y su resumen en una línea. */
  timeline = computed(() => buildTimeline(this.detail()?.events ?? []));
  timelineSummary = computed(() => {
    const d = this.detail();
    return d ? summarizeTimeline(d.events, d.status) : null;
  });

  /** Datos del afiliado con su estado (leído, falta, dudoso) y de dónde salieron. */
  reviewSummary = computed(() => {
    const d = this.detail();
    return d
      ? buildReviewSummary(d)
      : { rows: [] as ReviewRow[], missing: [] as string[], doubtful: [] as string[] };
  });

  /** Lo que el formulario muestra arriba al abrirse desde la solicitud. */
  reviewNotes = computed<AffiliateReviewNotes | null>(() => {
    const d = this.detail();
    if (!d) return null;
    const { missing, doubtful } = this.reviewSummary();
    // Las novedades de datos ya quedan dichas en "falta" y "revisar".
    const covered = ['DATOS_FALTANTES', 'DATOS_DUDOSOS_MENSAJE', 'DATOS_FALTANTES_MENSAJE'];
    const notes = this.pendingNotices()
      .filter((o) => !covered.includes(o.code))
      .map((o) => noticeHelp(o).how ?? noticeHelp(o).title);
    const documents = this.hasRequestDocuments()
      ? [{ label: 'Ver documento completo (PDF)', open: () => this.openRequestPdf() }]
      : [];
    return { requestId: d.id, missing, doubtful, notes: [...new Set(notes)], documents };
  });

  /** La solicitud trae algo que ver: el PDF armado con las fotos o algún PDF del asesor. */
  hasRequestDocuments = computed(() => {
    const d = this.detail();
    return !!d && (!!d.pdfPath || (d.messages ?? []).some((m) => m.isMedia && m.mimeType === 'application/pdf'));
  });

  /** El PDF completo de la solicitud (fotos + PDFs recibidos), en otra pestaña. */
  openRequestPdf(): void {
    const d = this.detail();
    if (d) this.openPdfInTab(this._service.getPdf(d.id));
  }

  /** Reingreso: los documentos guardados del afiliado, en un solo PDF. */
  openAffiliatePdf(): void {
    const d = this.detail();
    if (d) this.openPdfInTab(this._service.getAffiliatePdf(d.id));
  }

  /**
   * La pestaña se abre antes de pedir el PDF para que el navegador no la
   * bloquee como ventana emergente; al llegar, se le pone el archivo.
   */
  private openPdfInTab(pdf$: Observable<Blob>): void {
    const tab = this.openBlankTab();
    pdf$.subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
        if (tab) tab.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      error: (err) => {
        tab?.close();
        this._toast.showError(err.message ?? 'No se pudo abrir el documento.');
      },
    });
  }

  private openBlankTab(): Window | null {
    const tab = window.open('', '_blank');
    // La pestaña nueva no puede tocar esta (la URL que se le pone es de afuera).
    if (tab) tab.opener = null;
    return tab;
  }

  /**
   * Con lo que se envía el formulario cuando se abre desde una solicitud: va
   * al endpoint de aprobación y no a POST /affiliates. Se devuelve el id del
   * AFILIADO creado porque el formulario sube ahí los PDF extra que elijan.
   */
  readonly approveFromForm = (dto: CreateAffiliateMemberDto): Observable<AffiliateMember> =>
    this._service
      .approve(this.detail()!.id, dto)
      .pipe(map((result) => ({ id: result.affiliationId }) as unknown as AffiliateMember));

  ngOnInit(): void {
    // Desde la Bandeja WhatsApp: ?solicitud=131&chat=573… abre esa solicitud.
    const query = this._route.snapshot.queryParamMap;
    const requested = Number(query.get('solicitud'));
    this.fromInboxChat.set(query.get('chat'));
    if (Number.isInteger(requested) && requested > 0) {
      this.showHistory.set(false);
      this.loadDetail(requested);
    }
    this.filterSubject.pipe(debounceTime(400)).subscribe(() => {
      this.currentPage.set(1);
      this.loadItems();
    });
    this._configGeneralService.getValue(REGISTROS_POR_PAGINA_KEY).subscribe({
      next: (value) => {
        const parsed = parseInt(value, 10);
        if (!isNaN(parsed) && parsed >= MIN_PAGE_SIZE) this.pageSize.set(parsed);
        this.refresh();
      },
      error: () => this.refresh(),
    });
    // Las solicitudes avanzan solas (cola en el servidor): se refresca sin
    // que la persona tenga que recargar. No se toca el detalle abierto mientras
    // alguien lo revisa, salvo que todavía se esté procesando.
    this.autoRefreshHandle = setInterval(() => {
      this.refresh(true);
      const open = this.detail();
      if (open && !this.showFormModal() && this.isInProgress(open.status)) this.loadDetail(open.id, true);
    }, AUTO_REFRESH_INTERVAL_MS);
  }

  ngOnDestroy(): void {
    if (this.autoRefreshHandle) clearInterval(this.autoRefreshHandle);
  }

  // ── Listado ───────────────────────────────────────────────────────
  refresh(silent = false): void {
    this.loadSummary();
    this.loadItems(silent);
  }

  selectTab(tab: StatusTab): void {
    this.activeTab.set(tab);
    this.currentPage.set(1);
    this.loadItems();
  }

  tabCount(tab: StatusTab): number {
    const summary = this.summary();
    const planChanges = summary.PLAN_CHANGE_PENDING ?? 0;
    if (tab.kind === 'plan-change') return planChanges;
    if (tab.kind === 'no-plan-change') return Math.max(0, (summary.PENDIENTE_REVISION ?? 0) - planChanges);
    const statuses = tab.statuses.length
      ? tab.statuses
      : (Object.keys(summary).filter((key) => key !== 'PLAN_CHANGE_PENDING') as AffiliationRequestStatus[]);
    return statuses.reduce((total, status) => total + (summary[status] ?? 0), 0);
  }

  onFilterChange(): void {
    this.filterSubject.next();
  }

  onPageSizeChange(newSize: number): void {
    this.pageSize.set(newSize);
    this.currentPage.set(1);
    this.loadItems();
  }

  private loadSummary(): void {
    // Los contadores son un apoyo: si fallan, el listado sigue funcionando.
    this._service.summary().subscribe({ next: (summary) => this.summary.set(summary), error: () => {} });
  }

  loadItems(silent = false): void {
    if (!silent) this.isLoading.set(true);
    this._service
      .list({
        page: this.currentPage(),
        pageSize: this.pageSize(),
        statuses: this.activeTab().statuses,
        kind: this.activeTab().kind,
        search: this.filterSearch.trim() || undefined,
      })
      .subscribe({
        next: (response) => {
          this.items.set(response.data);
          this.totalItems.set(response.total);
          this.totalPages.set(Math.ceil(response.total / response.pageSize));
          this.isLoading.set(false);
        },
        error: (err) => {
          // En el refresco automático no se repite el aviso cada 20 segundos.
          if (!silent) this._toast.showError(err.message ?? 'No se pudieron cargar las solicitudes.');
          this.isLoading.set(false);
        },
      });
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages()) return;
    this.currentPage.set(page);
    this.loadItems();
  }
  nextPage(): void { this.goToPage(this.currentPage() + 1); }
  previousPage(): void { this.goToPage(this.currentPage() - 1); }

  get pageNumbers(): number[] {
    const total = this.totalPages();
    const current = this.currentPage();
    const range: number[] = [];
    for (let i = Math.max(1, current - 2); i <= Math.min(total, current + 2); i++) range.push(i);
    return range;
  }

  goBack(): void {
    const chat = this.fromInboxChat();
    if (chat) {
      this._router.navigate(['/bandeja-whatsapp'], { queryParams: { chat } });
      return;
    }
    this._router.navigate(['/afiliados']);
  }

  /** La pantalla de conexión del número solo se ofrece a quien tiene acceso a ese menú. */
  canViewConnection(): boolean {
    return this._permission.can('view', WHATSAPP_CONNECTION_MENU_PATH);
  }

  goToConnection(): void {
    this._router.navigate(['/afiliados/conexion-whatsapp']);
  }

  // ── Detalle ───────────────────────────────────────────────────────
  openDetail(item: AffiliationRequestListItem): void {
    this.showRejectForm.set(false);
    this.rejectReason = '';
    this.detail.set(null);
    // Si falló, lo primero que se quiere ver es dónde: el historial abre solo.
    this.showHistory.set(item.status === 'FALLIDA');
    this.loadDetail(item.id);
  }

  closeDetail(): void {
    this.detail.set(null);
    this.detailLoading.set(false);
    this.showRejectForm.set(false);
    // Se vino desde la Bandeja WhatsApp a validar esta: al terminar, se vuelve al mismo chat.
    if (this.fromInboxChat()) this.goBack();
  }

  private loadDetail(id: number, silent = false): void {
    if (!silent) this.detailLoading.set(true);
    this._service.getById(id).subscribe({
      next: (detail) => {
        // Si cerraron o abrieron otra mientras llegaba la respuesta, se descarta.
        if (silent && this.detail()?.id !== id) return;
        this.detail.set(detail);
        this.detailLoading.set(false);
        if (!silent) this.prepareReentry();
      },
      error: (err) => {
        if (!silent) this._toast.showError(err.message ?? 'No se pudo abrir la solicitud.');
        this.detailLoading.set(false);
      },
    });
  }

  /** Los enlaces a fotos y PDF duran pocos minutos: se pueden volver a pedir. */
  reloadDetail(): void {
    const open = this.detail();
    if (open) this.loadDetail(open.id);
  }

  canManage(): boolean {
    return this._permission.can('create', AFFILIATION_REQUESTS_MENU_PATH);
  }

  // ── Acciones ──────────────────────────────────────────────────────
  openCreateForm(): void {
    const d = this.detail();
    if (!d) return;
    if (!this._permission.check('create', AFFILIATION_REQUESTS_MENU_PATH, 'Tu rol no tiene permiso para crear afiliados desde solicitudes.')) {
      return;
    }
    this.formPrefill.set(this.buildPrefill(d));
    this.showFormModal.set(true);
  }

  onFormSaved(): void {
    this.showFormModal.set(false);
    this.closeDetail();
    this.refresh();
  }

  onFormClosed(): void {
    this.showFormModal.set(false);
  }

  /** Valores iniciales de lo que se puede corregir antes de reactivar. */
  private prepareReentry(): void {
    const p = this.detail()?.proposedData;
    this.confirmReactivate.set(false);
    if (!p?.reentry) return;
    this.reentryPlanId = p.planId ?? p.reentry.currentPlanId ?? null;
    this.reentryReference = p.reference ?? '';
    this.reentryProfession = p.occupation ?? '';
    this.reentryCompanyEntryDate = p.reentry.newCompanyEntryDate ?? `${p.reentry.newEntryDate.slice(0, 8)}01`;
    if (!this.reentryPlans().length) {
      this._members.getPlans().subscribe({
        next: (plans) =>
          this.reentryPlans.set(
            plans.filter((plan) => (plan.affiliateType ?? 'DEPENDIENTE') === 'DEPENDIENTE'),
          ),
        error: () => this.reentryPlans.set([]),
      });
    }
  }

  reentryPlanName(): string {
    const id = this.reentryPlanId;
    return this.reentryPlans().find((plan) => Number(plan.id) === id)?.name ?? this.detail()?.planName ?? '';
  }

  // ── Cambio de plan ────────────────────────────────────────────────
  /** El afiliado tal como lo abre el formulario de edición en Afiliados. */
  planChangeAffiliate = signal<AffiliateMember | null>(null);
  planChangeConfig = signal<AffiliatePlanChange | null>(null);
  showPlanChangeModal = signal(false);
  planChangeLoading = signal(false);

  readonly changePlanFn = (dto: UpdateAffiliateMemberDto): Observable<unknown> => {
    const d = this.detail();
    return d ? this._service.changePlan(d.id, dto) : of(null);
  };

  /** Abre el formulario del afiliado con el plan nuevo para completar lo que falte. */
  openPlanChangeForm(): void {
    const d = this.detail();
    const r = this.reentry();
    if (!d || !r?.affiliationId || !r.documentNumber) return;
    if (this.planChangeBlocked()) {
      this._toast.showError(PLAN_CHANGE_ACTIVE_MESSAGE);
      return;
    }
    if (!this._permission.check('create', AFFILIATION_REQUESTS_MENU_PATH, 'Tu rol no tiene permiso para confirmar solicitudes.')) {
      return;
    }
    this.planChangeLoading.set(true);
    this._members.getAffiliates({ cedula: r.documentNumber, limit: 50 }).subscribe({
      next: (response) => {
        this.planChangeLoading.set(false);
        const affiliate = (response.data ?? []).find((a) => Number(a.id) === Number(r.affiliationId));
        if (!affiliate) {
          this._toast.showError(`No se encontró la afiliación #${r.affiliationId} para abrir su formulario.`);
          return;
        }
        if (affiliate.isActive) {
          this._toast.showError(PLAN_CHANGE_ACTIVE_MESSAGE);
          this.reloadDetail();
          return;
        }
        this.planChangeAffiliate.set(affiliate);
        this.planChangeConfig.set({
          requestId: d.id,
          planId: this.reentryPlanId ?? d.proposedData?.planId ?? null,
          companyEntryDate: this.reentryFirstOfMonth(),
          companyEntryDateEditable: this.canEditReentryDate(),
          documents: this.hasRequestDocuments()
            ? [{ label: 'Ver documento completo (PDF)', open: () => this.openRequestPdf() }]
            : [],
        });
        this.showPlanChangeModal.set(true);
      },
      error: (err) => {
        this.planChangeLoading.set(false);
        this._toast.showError(err.message ?? 'No se pudo abrir el afiliado.');
      },
    });
  }

  onPlanChangeSaved(): void {
    this.showPlanChangeModal.set(false);
    this.planChangeConfig.set(null);
    this.closeDetail();
    this.refresh();
  }

  onPlanChangeClosed(): void {
    this.showPlanChangeModal.set(false);
    this.planChangeConfig.set(null);
  }

  isReentryItem(item: AffiliationRequestListItem): boolean {
    return item.isReentry ?? /\bre[\s-]?ingreso\b/i.test(item.textPreview ?? '');
  }

  reactivate(): void {
    const d = this.detail();
    if (!d || !this.canReactivate()) return;
    this.actionLoading.set(true);
    this._service
      .reactivate(d.id, {
        planId: this.reentryPlanId ?? undefined,
        reference: this.reentryReference.trim() || undefined,
        profession: this.reentryProfession.trim() || undefined,
        companyEntryDate:
          this.canEditReentryDate() &&
          this.reentryCompanyEntryDate &&
          this.reentryCompanyEntryDate !== this.reentryFirstOfMonth()
            ? this.reentryCompanyEntryDate
            : undefined,
      })
      .subscribe({
        next: () => {
          this._toast.showSuccess('Afiliado reactivado.');
          this.actionLoading.set(false);
          this.confirmReactivate.set(false);
          this.refresh();
          this.loadDetail(d.id);
        },
        error: (err) => {
          this._toast.showError(err.message ?? 'No se pudo reactivar el afiliado.');
          this.actionLoading.set(false);
        },
      });
  }

  confirmReject(): void {
    const d = this.detail();
    const reason = this.rejectReason.trim();
    if (!d) return;
    if (!reason) {
      this._toast.showError('Escribe el motivo del rechazo.');
      return;
    }
    this.actionLoading.set(true);
    this._service.reject(d.id, reason).subscribe({
      next: () => {
        this._toast.showSuccess('Solicitud rechazada.');
        this.actionLoading.set(false);
        this.closeDetail();
        this.refresh();
      },
      error: (err) => {
        this._toast.showError(err.message ?? 'No se pudo rechazar la solicitud.');
        this.actionLoading.set(false);
      },
    });
  }

  retry(mode: 'resume' | 'restart'): void {
    const d = this.detail();
    if (!d) return;
    this.actionLoading.set(true);
    this._service.retry(d.id, mode).subscribe({
      next: () => {
        this._toast.showSuccess(
          mode === 'restart'
            ? 'La solicitud se va a leer de nuevo desde el principio.'
            : 'La solicitud vuelve a la cola desde la etapa pendiente.',
        );
        this.actionLoading.set(false);
        this.refresh();
        this.loadDetail(d.id);
      },
      error: (err) => {
        this._toast.showError(err.message ?? 'No se pudo reprocesar la solicitud.');
        this.actionLoading.set(false);
      },
    });
  }

  /**
   * Arma los valores iniciales del formulario. Usa la propuesta del pipeline
   * y, si la solicitud falló antes de llegar a esa etapa, lo que se alcanzó a
   * leer del mensaje y de los documentos.
   */
  private buildPrefill(d: AffiliationRequestDetail): AffiliateFormPrefill {
    const p = d.proposedData;
    const m = d.parsedData;
    const holder = d.documentsData?.holder ?? null;
    const cargo = p?.occupation ?? m?.occupation;
    return {
      documentType: p?.documentType ?? m?.documentType ?? holder?.documentType,
      documentNumber: p?.documentNumber ?? m?.documentNumber ?? holder?.documentNumber,
      firstName: p?.firstName ?? holder?.firstNames,
      lastName: p?.lastName ?? holder?.lastNames,
      birthDate: p?.birthDate ?? holder?.birthDate,
      gender: p?.gender ?? (holder?.sex === 'M' ? 'MASCULINO' : holder?.sex === 'F' ? 'FEMENINO' : null),
      phone: p?.phone ?? m?.phone,
      email: p?.email ?? m?.email,
      address: p?.address ?? m?.address,
      reference: p?.reference ?? m?.reference,
      // Los certificados se envían al celular de la referencia.
      whatsappNumber: p?.whatsappNumber ?? extractWhatsappNumber(p?.reference ?? m?.reference),
      whatsappCountryCode: p?.whatsappCountryCode ?? null,
      documentExpDate: p?.documentExpDate ?? holder?.issueDate,
      observation: `Solicitud por WhatsApp #${d.id}`,
      // El cargo es la profesión del afiliado.
      profession: cargo ?? null,
      departmentCode: p?.departmentCode ?? m?.departmentCode,
      cityCode: p?.cityCode ?? m?.cityCode,
      planId: p?.planId ?? m?.planId,
      epsId: p?.epsId ?? m?.epsId,
      pensionId: p?.pensionId ?? m?.pensionId,
      compensationBoxId: p?.compensationBoxId ?? m?.compensationBoxId,
      arl: p?.arl ?? m?.arlRisk,
      companyId: p?.companyId,
      grouperId: p?.grouperId ?? d.grouperId ?? m?.grouperId,
      originId: p?.originId ?? m?.originId,
      originDate: p?.originDate ?? m?.originDate,
      fidelizadorId: p?.fidelizadorId,
      advisorId: p?.advisorId ?? d.advisorId,
      attachedDocumentName: d.pdfPath ? d.pdfPath.split('/').pop() : null,
    };
  }

  // ── Presentación ──────────────────────────────────────────────────
  statusLabel(status: AffiliationRequestStatus): string {
    return STATUS_LABELS[status] ?? status;
  }

  statusAccent(status: AffiliationRequestStatus): string {
    return STATUS_ACCENTS[status] ?? 'border-l-gray-200';
  }

  statusDot(status: AffiliationRequestStatus): string {
    return STATUS_DOTS[status] ?? 'bg-gray-400';
  }

  toneClass(tone: TimelineTone): { dot: string; ring: string; text: string } {
    return TONE_CLASSES[tone];
  }

  /** Iniciales para el avatar del asesor. */
  initials(name: string | null): string {
    if (!name) return '?';
    const words = name.trim().split(/\s+/).filter(Boolean);
    return ((words[0]?.[0] ?? '') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
  }

  /** "hace 5 min", "hace 3 h", "ayer", "hace 4 días". */
  timeAgo(value: string): string {
    const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
    if (minutes < 1) return 'ahora';
    if (minutes < 60) return `hace ${minutes} min`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `hace ${hours} h`;
    const days = Math.round(hours / 24);
    return days === 1 ? 'ayer' : `hace ${days} días`;
  }

  statusClass(status: AffiliationRequestStatus): string {
    return STATUS_CLASSES[status] ?? 'bg-gray-100 text-gray-700';
  }

  stageLabel(stage: string | null | undefined): string {
    return stage ? (STAGE_LABELS[stage as AffiliationRequestStage] ?? stage) : '';
  }

  isInProgress(status: AffiliationRequestStatus): boolean {
    return status === 'RECIBIDA' || status === 'PROCESANDO';
  }

  noticeTitle(observation: AffiliationRequestObservation): string {
    return noticeHelp(observation).title;
  }

  noticeHow(observation: AffiliationRequestObservation): string | null {
    return noticeHelp(observation).how;
  }

  /**
   * El detalle de la novedad. Para los datos dudosos se arma aquí con los
   * nombres en español: la lectura con IA los entrega como "plan_id".
   */
  noticeDetail(observation: AffiliationRequestObservation): string | null {
    if (observation.code === 'DATOS_DUDOSOS_MENSAJE') {
      const labels = [
        ...new Set((this.detail()?.parsedData?.uncertainFields ?? []).map(aiFieldLabel)),
      ];
      return labels.length ? `Revisar: ${labels.join(', ')}.` : null;
    }
    // Sin ayuda específica el título ya es el mensaje: no se repite.
    return noticeHelp(observation).title === observation.message ? null : observation.message;
  }

  rowStateLabel(row: ReviewRow): string {
    return row.state === 'missing' ? 'Falta' : row.state === 'doubtful' ? 'Revisar' : '';
  }

  isImage(message: AffiliationRequestMessage): boolean {
    return (message.mimeType ?? '').startsWith('image/');
  }

  /** "CC · Frente · 1012345678" o el motivo por el que no se pudo leer. */
  fileCaption(message: AffiliationRequestMessage): string {
    if (message.mediaStatus && message.mediaStatus !== 'STORED') {
      return message.mediaStatus === 'PURGED'
        ? 'Archivo eliminado por antigüedad'
        : message.mediaError || 'No se pudo descargar';
    }
    const read = message.read;
    if (!read) return 'Sin leer';
    if (!read.legible) return 'Ilegible';
    return [read.documentType ?? 'Otro documento', SIDE_LABELS[read.side], read.documentNumber]
      .filter(Boolean)
      .join(' · ');
  }

  personName(person: AffiliationRequestPerson | null): string {
    return [person?.firstNames, person?.lastNames].filter(Boolean).join(' ');
  }

  /** YYYY-MM-DD → DD/MM/YYYY sin pasar por Date (evita el corrimiento por zona horaria). */
  formatDay(value: string | null | undefined): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
    return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
  }
}
