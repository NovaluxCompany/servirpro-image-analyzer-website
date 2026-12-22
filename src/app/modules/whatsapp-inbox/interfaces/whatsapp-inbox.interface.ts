import { AffiliationRequestStatus } from '../../affiliates/interfaces/affiliation-request.interface';

/** Un chat de la bandeja: todo lo que ha escrito un número. */
export interface InboxConversation {
  phone: string;
  advisorId: number | null;
  advisorName: string | null;
  /** Nombre del perfil de WhatsApp de quien escribe. */
  contactName: string | null;
  lastAt: string;
  lastType: string;
  lastText: string | null;
  messages: number;
  files: number;
  requests: number;
  toReview: number;
  /** Mensajes que todavía no forman una solicitud (falta cerrar con guiones). */
  open: number;
}

export interface InboxMessage {
  id: number;
  type: string;
  text: string | null;
  sentAt: string;
  receivedAt: string;
  mediaStatus: 'NONE' | 'PENDING' | 'STORED' | 'FAILED' | 'UNSUPPORTED' | 'DELETED' | string;
  mimeType: string | null;
  fileName: string | null;
  sizeBytes: number | null;
  url: string | null;
  isDelimiter: boolean;
  open: boolean;
  requestIds: number[];
}

export interface InboxRequest {
  id: number;
  status: AffiliationRequestStatus;
  createdAt: string;
  name: string | null;
  documentNumber: string | null;
  isReentry: boolean;
  isPlanChange: boolean;
  affiliationId: number | null;
}

export interface InboxMessagesResponse {
  messages: InboxMessage[];
  requests: InboxRequest[];
  hasMore: boolean;
  fileLinksMinutes: number;
}
