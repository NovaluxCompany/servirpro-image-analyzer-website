export type DocumentUploadStatus = 'QUEUED' | 'SENDING' | 'ERROR' | 'SUCCESS';

/**
 * Origen de un ERROR: WHATSAPP = WhatsApp (Meta) rechazó el envío;
 * SYSTEM = problema interno (faltan datos del afiliado/fidelizador, etc.).
 */
export type DocumentUploadErrorSource = 'WHATSAPP' | 'SYSTEM';

export type CertField = 'certEps' | 'certArl' | 'certCcf' | 'certPension';

export interface DocumentType {
  id: number;
  name: string;
  certField: CertField;
  isActive: boolean;
}

export interface DocumentUploadItem {
  id: number;
  documentTypeId: number;
  documentType?: DocumentType;
  affiliationId: number | null;
  affiliation?: {
    id: number;
    client?: { fullName?: string; documentNumber?: string; documentType?: string };
  } | null;
  cedulaDetected: string | null;
  fileName: string;
  fileUrl: string | null;
  status: DocumentUploadStatus;
  errorMessage: string | null;
  errorSource?: DocumentUploadErrorSource | null;
  n8nLastError: string | null;
  n8nRetries: number;
  manuallyMarked: boolean;
  manuallyMarkedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentUploadListResponse {
  data: DocumentUploadItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface DocumentUploadFilters {
  page?: number;
  pageSize?: number;
  status?: DocumentUploadStatus;
  documentTypeId?: number;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface UploadItemError {
  fileName: string;
  reason: string;
}

export interface UploadBatchResponse {
  created: DocumentUploadItem[];
  errors: UploadItemError[];
}
