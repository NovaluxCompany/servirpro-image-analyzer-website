/**
 * Solicitudes de afiliación que llegan por WhatsApp. Espeja lo que devuelve
 * /affiliation-requests en el backend (affiliation-request-review.service.ts).
 */

export type AffiliationRequestStatus =
  | 'RECIBIDA'
  | 'PROCESANDO'
  | 'PENDIENTE_REVISION'
  | 'CREADA_AUTO'
  | 'CREADA'
  | 'RECHAZADA'
  | 'FALLIDA';

export type AffiliationRequestStage =
  | 'MEDIOS'
  | 'LECTURA_MENSAJE'
  | 'LECTURA_DOCUMENTOS'
  | 'PDF'
  | 'VALIDACION_EXTERNA'
  | 'REGLAS'
  | 'DECISION';

/** Conteo por estado para las pestañas; un estado sin solicitudes no viene. */
export type AffiliationRequestSummary = Partial<Record<AffiliationRequestStatus, number>> & {
  /** Cambios de plan por revisar (tienen su propia pestaña). */
  PLAN_CHANGE_PENDING?: number;
};

export interface AffiliationRequestListItem {
  id: number;
  status: AffiliationRequestStatus;
  currentStage: AffiliationRequestStage | null;
  failedStage: AffiliationRequestStage | null;
  closedBy: 'DELIMITER' | 'INACTIVITY';
  fromPhone: string | null;
  advisorId: number | null;
  advisorName: string | null;
  grouperId: number | null;
  grouperName: string | null;
  category: string | null;
  documentNumber: string | null;
  fullName: string | null;
  textPreview: string | null;
  /** El mensaje dice REINGRESO. */
  isReentry?: boolean;
  /** "REINGRESO POR CAMBIO DE PLAN": va en la pestaña Cambios de plan. */
  isPlanChange?: boolean;
  /** Novedades que impiden la creación automática (las informativas no cuentan). */
  warningCount: number;
  fileCount: number;
  affiliationId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface AffiliationRequestListResponse {
  data: AffiliationRequestListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AffiliationRequestFilters {
  page?: number;
  pageSize?: number;
  statuses?: AffiliationRequestStatus[];
  search?: string;
  /** Solo cambios de plan, o todo menos ellos. */
  kind?: 'plan-change' | 'no-plan-change';
}

export interface AffiliationRequestObservation {
  code: string;
  message: string;
  stage: AffiliationRequestStage | null;
  at: string;
  /** Sin valor equivale a 'warning'. */
  severity?: 'info' | 'warning';
}

/** Lo que la IA leyó de una foto o PDF. */
export interface AffiliationRequestFileRead {
  messageId: number;
  documentType: string | null;
  side: 'FRONT' | 'BACK' | 'BOTH' | 'OTHER';
  rotation: 0 | 90 | 180 | 270;
  legible: boolean;
  personIndex: number | null;
  documentNumber: string | null;
  firstNames: string | null;
  lastNames: string | null;
  birthDate: string | null;
  sex: 'M' | 'F' | null;
  issueDate: string | null;
}

export interface AffiliationRequestMessage {
  id: number;
  type: string;
  text: string | null;
  sentAt: string;
  isMedia: boolean;
  mediaStatus: string | null;
  mimeType: string | null;
  mediaError: string | null;
  /** Enlace firmado de pocos minutos; null si el archivo no está guardado. */
  url: string | null;
  read: AffiliationRequestFileRead | null;
}

export interface AffiliationRequestPerson {
  documentType: string | null;
  documentNumber: string | null;
  firstNames: string | null;
  lastNames: string | null;
  birthDate: string | null;
  sex: 'M' | 'F' | null;
  issueDate: string | null;
  messageIds: number[];
}

/** Lo que la IA leyó del texto del asesor, ya validado contra los catálogos. */
export interface AffiliationRequestParsedData {
  documentType: string | null;
  documentNumber: string | null;
  fullName: string | null;
  planId: number | null;
  affiliateType: 'DEPENDIENTE' | 'INDEPENDIENTE' | null;
  epsId: number | null;
  pensionId: number | null;
  compensationBoxId: number | null;
  arlRisk: number | null;
  cityText: string | null;
  departmentText: string | null;
  cityCode: string | null;
  departmentCode: string | null;
  reference: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  originId?: number | null;
  /** YYYY-MM-DD */
  originDate?: string | null;
  grouperId?: number | null;
  /** Cargo u oficio (lo pide la ARL). */
  occupation?: string | null;
  /** Campos que la IA marcó como dudosos. */
  uncertainFields: string[];
}

/** Datos consolidados con los nombres de campo del formulario de afiliado. */
export interface AffiliationRequestProposedData {
  documentType: string | null;
  documentNumber: string | null;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  birthDate: string | null;
  gender: 'MASCULINO' | 'FEMENINO' | null;
  planId: number | null;
  affiliateType: 'DEPENDIENTE' | 'INDEPENDIENTE' | null;
  epsId: number | null;
  pensionId: number | null;
  compensationBoxId: number | null;
  arl: number | null;
  cityCode: string | null;
  departmentCode: string | null;
  reference: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  advisorId: number | null;
  fidelizadorId: number | null;
  grouperId: number | null;
  companyId: number | null;
  originId: number | null;
  /** YYYY-MM-DD */
  originDate?: string | null;
  occupation?: string | null;
  /** Fecha de expedición del documento (YYYY-MM-DD), leída de la foto. */
  documentExpDate?: string | null;
  /** WhatsApp de certificados: el número de la referencia, con indicativo. */
  whatsappNumber?: string | null;
  /** Indicativo de ese número (del catálogo). */
  whatsappCountryCode?: string | null;
  /** Solo en reingresos (el mensaje dice REINGRESO). */
  reentry?: AffiliationRequestReentry | null;
}

/** Reingreso: la afiliación inactiva que se reactiva en vez de crear una nueva. */
export interface AffiliationRequestReentry {
  /** null si con ese documento no hay ninguna afiliación. */
  affiliationId: number | null;
  /** true si ya estaba activa: no hay nada que reactivar. */
  isActive: boolean | null;
  documentType: string | null;
  documentNumber: string | null;
  fullName: string | null;
  currentPlanId: number | null;
  currentPlanName: string | null;
  currentReference: string | null;
  /** YYYY-MM-DD */
  currentEntryDate: string | null;
  inactiveSince: string | null;
  /** YYYY-MM-DD: el día en que llegó el mensaje. */
  newEntryDate: string;
  /** YYYY-MM-DD: ingreso a la empresa que tiene hoy. */
  currentCompanyEntryDate?: string | null;
  /** YYYY-MM-DD: el primero del mes del mensaje. */
  newCompanyEntryDate?: string;
  /** Con el plan del mensaje. Solo en los ORDINARIOS se puede cambiar la fecha de ingreso a la empresa. */
  category?: 'ORDINARIO' | 'NO ORDINARIO' | 'RESOLUCION' | null;
  /** YYYY-MM-DD de ingreso a la empresa con que quedó al reactivar. */
  appliedCompanyEntryDate?: string;
  /** Todo lo que hoy tiene el afiliado (antes de reactivar). */
  current?: ReentryAffiliateSnapshot;
  /** El mensaje no decía REINGRESO, pero la cédula ya estaba registrada. */
  detected?: boolean;
  /** Cambio de plan: al confirmarlo se desactiva, se cambia el plan y la fecha de ingreso y se activa. */
  planChange?: boolean;
  /** Datos de la persona que llegaron distintos: se actualizan al reactivar. */
  updates?: Array<{ field: string; label: string; current: string | null; value: string }>;
}

/** Datos del afiliado tal como están antes de reactivar (fechas YYYY-MM-DD). */
export interface ReentryAffiliateSnapshot {
  affiliationId?: number;
  isActive?: boolean;
  documentType: string | null;
  documentNumber: string | null;
  fullName: string | null;
  firstName?: string | null;
  lastName?: string | null;
  reference?: string | null;
  whatsappNumber: string | null;
  birthDate: string | null;
  gender: string | null;
  documentExpDate: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  cityName: string | null;
  departmentName: string | null;
  entryDate?: string | null;
  planName: string | null;
  discount?: number | null;
  affiliateType: string | null;
  originLabel: string | null;
  originDate: string | null;
  profession: string | null;
  companyName: string | null;
  grouperName: string | null;
  branchName: string | null;
  fidelizadorName: string | null;
  advisorName: string | null;
  epsName: string | null;
  companyEntryDate: string | null;
  arl: number | null;
  pensionName: string | null;
  compensationBoxName: string | null;
  observation?: string | null;
  category: string | null;
  affiliatedSince: string | null;
  deactivationReason: string | null;
  /** Documentos guardados en el afiliado. */
  documents?: Array<{ id: number; fileName: string }>;
}

export interface AffiliationRequestEvent {
  id: number;
  event:
    | 'CREATED'
    | 'STAGE_COMPLETED'
    | 'STAGE_FAILED'
    | 'TO_REVIEW'
    | 'FAILED'
    | 'AUTO_CREATED'
    | 'APPROVED'
    | 'REJECTED'
    | 'RETRIED';
  stage: string | null;
  attempt: number | null;
  durationMs: number | null;
  message: string | null;
  createdAt: string;
}

export interface AffiliationRequestDetail {
  id: number;
  source: string;
  status: AffiliationRequestStatus;
  currentStage: AffiliationRequestStage | null;
  failedStage: AffiliationRequestStage | null;
  lastError: string | null;
  closedBy: 'DELIMITER' | 'INACTIVITY';
  fromPhone: string | null;
  advisorId: number | null;
  advisorName: string | null;
  rawText: string;
  observations: AffiliationRequestObservation[];
  /** Lectura del mensaje tal cual (antes de cruzarla con documentos y reglas). */
  parsedData: AffiliationRequestParsedData | null;
  documentsData: {
    files: AffiliationRequestFileRead[];
    holder: AffiliationRequestPerson | null;
    beneficiaries: AffiliationRequestPerson[];
  } | null;
  externalData: Record<string, unknown> | null;
  proposedData: AffiliationRequestProposedData | null;
  pdfPath: string | null;
  pdfUrl: string | null;
  category: string | null;
  grouperId: number | null;
  grouperName: string | null;
  planName: string | null;
  epsName: string | null;
  pensionName: string | null;
  compensationBoxName: string | null;
  cityName: string | null;
  originName?: string | null;
  affiliationId: number | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  messages: AffiliationRequestMessage[];
  events: AffiliationRequestEvent[];
  /** true cuando está en revisión o fallida: se puede crear, rechazar o reprocesar. */
  /** Reingresos: el afiliado tal como está hoy (consulta en vivo). */
  reentryAffiliate?: ReentryAffiliateSnapshot | null;
  /** Minutos que duran los enlaces a fotos y PDF (configurable en la API). */
  fileLinksMinutes?: number;
  canReview: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AffiliationRequestActionResult {
  id: number;
  status: AffiliationRequestStatus;
  affiliationId?: number;
  stage?: AffiliationRequestStage;
}
