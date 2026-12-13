import { AffiliationRequestEvent, AffiliationRequestStatus } from '../interfaces/affiliation-request.interface';
import { noticeTitleByCode } from './affiliation-request-review.util';

/** Color e ícono de cada paso del historial. */
export type TimelineTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

export interface TimelineItem {
  id: number;
  tone: TimelineTone;
  /** Qué pasó, en una frase. */
  title: string;
  /** Detalle opcional (novedades encontradas, error). */
  detail: string | null;
  /** Etiquetas cortas: duración, intento. */
  meta: string[];
  /** Hora del evento (HH:mm:ss). */
  time: string;
  /** Fecha (dd/MM/yyyy) solo en el primer evento de cada día. */
  dayLabel: string | null;
}

export interface TimelineSummary {
  tone: TimelineTone;
  text: string;
}

const STAGE_NAMES: Record<string, string> = {
  MEDIOS: 'Descarga de archivos',
  LECTURA_MENSAJE: 'Lectura del mensaje',
  LECTURA_DOCUMENTOS: 'Lectura de documentos',
  PDF: 'Armado del PDF',
  VALIDACION_EXTERNA: 'Consulta ADRES / RUAF',
  REGLAS: 'Reglas de agrupadora',
  DECISION: 'Decisión',
};

const stageName = (stage: string | null) => (stage ? (STAGE_NAMES[stage] ?? stage) : 'Etapa');
/** Para usar la etapa a mitad de frase: "lectura de documentos", sin tocar siglas (PDF, ADRES). */
const inSentence = (stage: string | null) => {
  const name = stageName(stage);
  return name.charAt(0).toLowerCase() + name.slice(1);
};

/** "25 ms", "1,4 s", "2 min 5 s". */
export function formatDuration(ms: number | null | undefined): string | null {
  if (ms === null || ms === undefined || ms < 0) return null;
  if (ms < 1000) return `${ms} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toLocaleString('es-CO', { maximumFractionDigits: 1 })} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ${Math.round(seconds % 60)} s`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** Las etapas guardan las novedades que encontraron como "CODIGO_A, CODIGO_B". */
function describeCodes(message: string | null): string | null {
  if (!message) return null;
  const parts = message.split(',').map((part) => part.trim()).filter(Boolean);
  const allCodes = parts.every((part) => /^[A-Z0-9_]+$/.test(part));
  return allCodes ? parts.map(noticeTitleByCode).join(' · ') : message;
}

const pad = (n: number) => String(n).padStart(2, '0');

function describe(event: AffiliationRequestEvent): Pick<TimelineItem, 'tone' | 'title' | 'detail'> {
  switch (event.event) {
    case 'CREATED':
      return { tone: 'neutral', title: 'Llegó la solicitud por WhatsApp', detail: event.message };
    case 'STAGE_COMPLETED': {
      const detail = describeCodes(event.message);
      return {
        tone: detail ? 'warning' : 'success',
        // El punto verde ya dice que terminó: el título es solo la etapa.
        title: stageName(event.stage),
        detail: detail ? `Novedades: ${detail}` : null,
      };
    }
    case 'STAGE_FAILED':
      return {
        tone: 'warning',
        title: `Error en ${inSentence(event.stage)}, se reintenta`,
        detail: event.message,
      };
    case 'TO_REVIEW':
      return { tone: 'warning', title: 'Quedó lista para revisión', detail: describeCodes(event.message) };
    case 'FAILED':
      return { tone: 'danger', title: `Se detuvo en ${inSentence(event.stage)}`, detail: event.message };
    case 'AUTO_CREATED':
      return { tone: 'success', title: 'Afiliado creado automáticamente', detail: event.message };
    case 'APPROVED':
      return { tone: 'success', title: 'Afiliado creado por una persona', detail: event.message };
    case 'REJECTED':
      return { tone: 'neutral', title: 'Solicitud rechazada', detail: event.message };
    case 'RETRIED':
      return { tone: 'info', title: 'Se volvió a procesar', detail: event.message };
    default:
      return { tone: 'neutral', title: String(event.event), detail: event.message };
  }
}

/** Historial en orden cronológico, listo para pintar como línea de tiempo. */
export function buildTimeline(events: AffiliationRequestEvent[]): TimelineItem[] {
  const sorted = [...events].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || a.id - b.id,
  );
  let lastDay = '';
  return sorted.map((event) => {
    const date = new Date(event.createdAt);
    const day = `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
    const dayLabel = day === lastDay ? null : day;
    lastDay = day;
    const meta = [
      event.attempt && event.attempt > 1 ? `Intento ${event.attempt}` : null,
      event.event === 'STAGE_COMPLETED' || event.event === 'STAGE_FAILED' ? formatDuration(event.durationMs) : null,
    ].filter((value): value is string => !!value);
    return {
      id: event.id,
      ...describe(event),
      meta,
      time: `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
      dayLabel,
    };
  });
}

/** Una línea que resume el historial: cuánto tardó y cómo terminó. */
export function summarizeTimeline(
  events: AffiliationRequestEvent[],
  status: AffiliationRequestStatus,
): TimelineSummary | null {
  if (!events.length) return null;
  const times = events.map((event) => new Date(event.createdAt).getTime());
  const total = formatDuration(Math.max(...times) - Math.min(...times));
  const retries = events.filter((event) => event.event === 'STAGE_FAILED').length;
  const retryText = retries ? ` · ${retries} ${retries === 1 ? 'reintento' : 'reintentos'}` : '';
  const steps = events.filter((event) => event.event === 'STAGE_COMPLETED').length;
  const failed = [...events].reverse().find((event) => event.event === 'FAILED');

  if (status === 'FALLIDA' && failed) {
    return { tone: 'danger', text: `Se detuvo en ${inSentence(failed.stage)}${retryText}` };
  }
  if (status === 'RECIBIDA' || status === 'PROCESANDO') {
    return { tone: 'info', text: `En proceso · ${steps} de 7 etapas${retryText}` };
  }
  return {
    tone: retries ? 'warning' : 'success',
    text: `${steps} etapas en ${total}${retryText}`,
  };
}
