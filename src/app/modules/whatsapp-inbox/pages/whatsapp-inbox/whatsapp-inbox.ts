import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, Subscription, debounceTime } from 'rxjs';
import { ToastService } from '../../../../core/service/toast.service';
import { AffiliationRequestStatus } from '../../../affiliates/interfaces/affiliation-request.interface';
import {
  REQUEST_STATUS_CLASSES,
  REQUEST_STATUS_LABELS,
} from '../../../affiliates/utils/affiliation-request-review.util';
import {
  InboxConversation,
  InboxMessage,
  InboxRequest,
} from '../../interfaces/whatsapp-inbox.interface';
import { WhatsappInboxService } from '../../services/whatsapp-inbox.service';

/** Cada cuánto se refresca sola la bandeja. */
const REFRESH_MS = 30_000;
const ZONE = 'America/Bogota';

type ChatFilter = 'all' | 'toReview' | 'open' | 'unknown';

export type TimelineItem =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'message'; key: string; message: InboxMessage; requests: InboxRequest[] }
  | { kind: 'request'; key: string; request: InboxRequest };

/**
 * Bandeja WhatsApp: lo que cada número le escribió al de afiliaciones, como en
 * WhatsApp (texto, fotos, PDF, hora al segundo) y a qué solicitud quedó cada
 * mensaje. Solo lectura: para validar, cada afiliación abre su revisión en
 * Solicitudes WhatsApp.
 */
@Component({
  selector: 'app-whatsapp-inbox',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './whatsapp-inbox.html',
})
export class WhatsappInboxComponent implements OnInit, OnDestroy {
  private _service = inject(WhatsappInboxService);
  private _toast = inject(ToastService);
  private _router = inject(Router);
  private _route = inject(ActivatedRoute);

  @ViewChild('scroller') scroller?: ElementRef<HTMLDivElement>;

  // ── Chats ─────────────────────────────────────────────────────────
  conversations = signal<InboxConversation[]>([]);
  loadingList = signal(false);
  search = '';
  filter = signal<ChatFilter>('all');
  private searchSubject = new Subject<void>();

  visibleConversations = computed(() => {
    const filter = this.filter();
    return this.conversations().filter((c) =>
      filter === 'toReview'
        ? c.toReview > 0
        : filter === 'open'
          ? c.open > 0
          : filter === 'unknown'
            ? !c.advisorId
            : true,
    );
  });
  counts = computed(() => {
    const all = this.conversations();
    return {
      all: all.length,
      toReview: all.filter((c) => c.toReview > 0).length,
      open: all.filter((c) => c.open > 0).length,
      unknown: all.filter((c) => !c.advisorId).length,
    };
  });

  // ── Conversación ──────────────────────────────────────────────────
  selectedPhone = signal<string | null>(null);
  selected = computed(
    () => this.conversations().find((c) => c.phone === this.selectedPhone()) ?? null,
  );
  messages = signal<InboxMessage[]>([]);
  requests = signal<InboxRequest[]>([]);
  hasMore = signal(false);
  loadingChat = signal(false);
  loadingMore = signal(false);
  fileLinksMinutes = signal(60);
  /** Imagen abierta en grande. */
  preview = signal<InboxMessage | null>(null);

  private requestById = computed(() => new Map(this.requests().map((r) => [r.id, r])));
  /** Afiliaciones del chat, la más reciente primero. */
  chatRequests = computed(() => [...this.requests()].sort((a, b) => b.id - a.id));

  /** Días, mensajes y, después del último mensaje de cada afiliación, su tarjeta. */
  timeline = computed<TimelineItem[]>(() => {
    const messages = this.messages();
    const byId = this.requestById();
    const lastIndex = new Map<number, number>();
    messages.forEach((m, index) => m.requestIds.forEach((id) => lastIndex.set(id, index)));
    const items: TimelineItem[] = [];
    let day = '';
    messages.forEach((m, index) => {
      const thisDay = this.dayKey(m.sentAt);
      if (thisDay !== day) {
        day = thisDay;
        items.push({ kind: 'day', key: `d-${thisDay}`, label: this.dayLabel(m.sentAt) });
      }
      items.push({
        kind: 'message',
        key: `m-${m.id}`,
        message: m,
        requests: m.requestIds.map((id) => byId.get(id)).filter((r): r is InboxRequest => !!r),
      });
      for (const id of m.requestIds) {
        const request = byId.get(id);
        if (request && lastIndex.get(id) === index) {
          items.push({ kind: 'request', key: `r-${id}`, request });
        }
      }
    });
    return items;
  });

  private timer?: ReturnType<typeof setInterval>;
  private subs: Subscription[] = [];

  ngOnInit(): void {
    this.subs.push(this.searchSubject.pipe(debounceTime(350)).subscribe(() => this.loadConversations()));
    const chat = this._route.snapshot.queryParamMap.get('chat');
    this.loadConversations(false, chat);
    this.timer = setInterval(() => this.refresh(true), REFRESH_MS);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.subs.forEach((s) => s.unsubscribe());
  }

  onSearch(): void {
    this.searchSubject.next();
  }

  setFilter(filter: ChatFilter): void {
    this.filter.set(filter);
  }

  refresh(silent = false): void {
    this.loadConversations(silent);
    const phone = this.selectedPhone();
    if (phone) this.loadLatest(phone, silent);
  }

  private loadConversations(silent = false, select?: string | null): void {
    if (!silent) this.loadingList.set(true);
    this._service.conversations(this.search).subscribe({
      next: (rows) => {
        this.conversations.set(rows);
        this.loadingList.set(false);
        if (select && rows.some((c) => c.phone === select)) this.selectChat(select);
      },
      error: (err) => {
        this.loadingList.set(false);
        if (!silent) this._toast.showError(err.message);
      },
    });
  }

  selectChat(phone: string): void {
    if (this.selectedPhone() === phone) return;
    this.selectedPhone.set(phone);
    this.messages.set([]);
    this.requests.set([]);
    this.hasMore.set(false);
    this.preview.set(null);
    this._router.navigate([], { queryParams: { chat: phone }, replaceUrl: true });
    this.loadLatest(phone, false);
  }

  backToList(): void {
    this.selectedPhone.set(null);
    this._router.navigate([], { queryParams: {}, replaceUrl: true });
  }

  /** Última página; al refrescar se mezcla con lo que ya está cargado. */
  private loadLatest(phone: string, silent: boolean): void {
    if (!silent) this.loadingChat.set(true);
    const wasAtBottom = this.isAtBottom();
    this._service.messages(phone).subscribe({
      next: (res) => {
        if (this.selectedPhone() !== phone) return;
        const merged = silent ? this.merge(this.messages(), res.messages) : res.messages;
        const changed =
          !silent ||
          merged.length !== this.messages().length ||
          merged[merged.length - 1]?.id !== this.messages()[this.messages().length - 1]?.id;
        this.messages.set(merged);
        this.requests.set(this.mergeRequests(silent ? this.requests() : [], res.requests));
        if (!silent) this.hasMore.set(res.hasMore);
        this.fileLinksMinutes.set(res.fileLinksMinutes);
        this.loadingChat.set(false);
        if (!silent || (changed && wasAtBottom)) this.scrollToBottom();
      },
      error: (err) => {
        this.loadingChat.set(false);
        if (!silent) this._toast.showError(err.message);
      },
    });
  }

  loadOlder(): void {
    const phone = this.selectedPhone();
    const oldest = this.messages()[0];
    if (!phone || !oldest || this.loadingMore()) return;
    this.loadingMore.set(true);
    const el = this.scroller?.nativeElement;
    const fromBottom = el ? el.scrollHeight - el.scrollTop : 0;
    this._service.messages(phone, oldest.id).subscribe({
      next: (res) => {
        this.messages.set(this.merge(res.messages, this.messages()));
        this.requests.set(this.mergeRequests(this.requests(), res.requests));
        this.hasMore.set(res.hasMore);
        this.loadingMore.set(false);
        // Mantener a la vista lo que se estaba leyendo.
        setTimeout(() => {
          if (el) el.scrollTop = el.scrollHeight - fromBottom;
        });
      },
      error: (err) => {
        this.loadingMore.set(false);
        this._toast.showError(err.message);
      },
    });
  }

  private merge(a: InboxMessage[], b: InboxMessage[]): InboxMessage[] {
    const byId = new Map<number, InboxMessage>();
    [...a, ...b].forEach((m) => byId.set(m.id, m));
    return [...byId.values()].sort(
      (x, y) => new Date(x.sentAt).getTime() - new Date(y.sentAt).getTime() || x.id - y.id,
    );
  }

  private mergeRequests(a: InboxRequest[], b: InboxRequest[]): InboxRequest[] {
    const byId = new Map<number, InboxRequest>();
    [...a, ...b].forEach((r) => byId.set(r.id, r));
    return [...byId.values()];
  }

  private isAtBottom(): boolean {
    const el = this.scroller?.nativeElement;
    return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  private scrollToBottom(): void {
    setTimeout(() => {
      const el = this.scroller?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }

  scrollToRequest(id: number): void {
    document.getElementById(`req-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /** Abre la revisión de la solicitud (Solicitudes WhatsApp) para validarla. */
  openRequest(request: InboxRequest): void {
    this._router.navigate(['/afiliados/solicitudes-whatsapp'], {
      queryParams: { solicitud: request.id, chat: this.selectedPhone() },
    });
  }

  openPreview(message: InboxMessage): void {
    if (message.url) this.preview.set(message);
  }

  // ── Formato ───────────────────────────────────────────────────────
  displayName(c: InboxConversation | null): string {
    if (!c) return '';
    return c.advisorName || c.contactName || 'Número no registrado';
  }

  initials(c: InboxConversation): string {
    const name = c.advisorName || c.contactName;
    if (!name) return '#';
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase();
  }

  avatarClass(c: InboxConversation): string {
    if (!c.advisorId) return 'bg-gray-200 text-gray-600';
    const palette = [
      'bg-emerald-100 text-emerald-800',
      'bg-sky-100 text-sky-800',
      'bg-violet-100 text-violet-800',
      'bg-amber-100 text-amber-800',
      'bg-rose-100 text-rose-800',
      'bg-teal-100 text-teal-800',
    ];
    return palette[c.advisorId % palette.length];
  }

  /** 573044493282 → +57 304 449 3282 */
  formatPhone(phone: string): string {
    const m = phone.match(/^57(\d{3})(\d{3})(\d{4})$/);
    return m ? `+57 ${m[1]} ${m[2]} ${m[3]}` : `+${phone}`;
  }

  private dayKey(iso: string): string {
    return new Date(iso).toLocaleDateString('en-CA', { timeZone: ZONE });
  }

  private dayLabel(iso: string): string {
    const key = this.dayKey(iso);
    const today = this.dayKey(new Date().toISOString());
    const yesterday = this.dayKey(new Date(Date.now() - 86_400_000).toISOString());
    if (key === today) return 'Hoy';
    if (key === yesterday) return 'Ayer';
    return new Date(iso).toLocaleDateString('es-CO', {
      timeZone: ZONE,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  /** Hora del chat en la lista: hoy la hora, ayer "Ayer", antes la fecha. */
  listTime(iso: string): string {
    const key = this.dayKey(iso);
    if (key === this.dayKey(new Date().toISOString())) return this.time(iso, false);
    if (key === this.dayKey(new Date(Date.now() - 86_400_000).toISOString())) return 'Ayer';
    return new Date(iso).toLocaleDateString('es-CO', { timeZone: ZONE, day: '2-digit', month: '2-digit', year: '2-digit' });
  }

  /** Hora al segundo: es la que importa para saber en qué orden llegó todo. */
  time(iso: string, seconds = true): string {
    return new Date(iso).toLocaleTimeString('es-CO', {
      timeZone: ZONE,
      hour: '2-digit',
      minute: '2-digit',
      ...(seconds ? { second: '2-digit' } : {}),
      hour12: false,
    });
  }

  fullDate(iso: string): string {
    return new Date(iso).toLocaleString('es-CO', { timeZone: ZONE, hour12: false });
  }

  /** Cuánto tardó en llegar desde que se envió (segundos). */
  delay(m: InboxMessage): number {
    return Math.max(0, Math.round((new Date(m.receivedAt).getTime() - new Date(m.sentAt).getTime()) / 1000));
  }

  /** Lo último que escribió, como en la lista de WhatsApp. */
  lastPreview(c: InboxConversation): string {
    if (c.lastType === 'image') return '📷 Foto';
    if (c.lastType === 'document') return '📄 Documento';
    if (c.lastText && /^[\s\-–—_=~.]+$/.test(c.lastText)) return '— — — (guiones)';
    return c.lastText || `[${c.lastType}]`;
  }

  isImage(m: InboxMessage): boolean {
    return m.type === 'image' || !!m.mimeType?.startsWith('image/');
  }

  isFile(m: InboxMessage): boolean {
    return m.mediaStatus !== 'NONE';
  }

  fileLabel(m: InboxMessage): string {
    if (m.fileName) return m.fileName;
    if (m.mimeType === 'application/pdf') return 'Documento PDF';
    return 'Documento';
  }

  size(bytes: number | null): string {
    if (!bytes) return '';
    return bytes > 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  /** Por qué no se ve un archivo. */
  mediaProblem(m: InboxMessage): string | null {
    switch (m.mediaStatus) {
      case 'PENDING':
        return 'Descargando el archivo…';
      case 'FAILED':
        return 'No se pudo descargar el archivo de WhatsApp.';
      case 'UNSUPPORTED':
        return 'Formato que no se procesa (solo JPG, PNG, WEBP y PDF) o archivo muy grande.';
      case 'DELETED':
        return 'El archivo ya se borró por la política de retención.';
      default:
        return m.url ? null : 'El enlace no está disponible: recarga.';
    }
  }

  statusLabel(status: AffiliationRequestStatus): string {
    return REQUEST_STATUS_LABELS[status] ?? status;
  }

  statusClass(status: AffiliationRequestStatus): string {
    return REQUEST_STATUS_CLASSES[status] ?? 'bg-gray-100 text-gray-700';
  }

  statusBorder(status: AffiliationRequestStatus): string {
    return (
      {
        PENDIENTE_REVISION: 'border-amber-300',
        FALLIDA: 'border-red-300',
        CREADA: 'border-emerald-300',
        CREADA_AUTO: 'border-emerald-300',
        RECHAZADA: 'border-gray-300',
      } as Record<string, string>
    )[status] ?? 'border-blue-300';
  }
}
