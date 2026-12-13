import { Component, HostListener, effect, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DEACTIVATION_REASON_LABELS, Transaction } from '../../interfaces/transaction.interface';
import { TransactionStatusBadgeComponent } from '../transaction-status-badge/transaction-status-badge';
import { TableScrollComponent } from '../../../../shared/components/table-scroll/table-scroll';
import { ImpactNoticeComponent } from '../../../../shared/components/impact-notice/impact-notice';

@Component({
  selector: 'app-transaction-table',
  standalone: true,
  imports: [CommonModule, TransactionStatusBadgeComponent, TableScrollComponent, ImpactNoticeComponent],
  templateUrl: './transaction-table.html'
})
export class TransactionTableComponent {
  transactions = input.required<Transaction[]>();
  isLoading = input<boolean>(false);
  isPermissionError = input<boolean>(false);
  canDisable = input<boolean>(false);
  disableInProgress = input<boolean>(false);
  disablingTransactionId = input<string | null>(null);
  disabledTransactionId = input<string | null>(null);
  viewDetail = output<string>();
  disableTransaction = output<string>();

  // ── Dropdown acciones ─────────────────────────────────────────────
  openDropdownId = signal<string | null>(null);
  dropdownPos = signal<{ top: number; left: number }>({ top: 0, left: 0 });

  constructor() {
    effect(() => {
      const disabledId = this.disabledTransactionId();
      const pendingId = this.pendingDisableId();

      if (disabledId && pendingId && disabledId === pendingId) {
        this.showConfirmModal.set(false);
        this.pendingDisableId.set(null);
      }
    });
  }

  toggleDropdown(id: string, buttonEl: HTMLElement): void {
    if (this.openDropdownId() === id) {
      this.openDropdownId.set(null);
      return;
    }
    const rect = buttonEl.getBoundingClientRect();
    this.dropdownPos.set({ top: rect.bottom + 4, left: rect.left });
    this.openDropdownId.set(id);
  }

  closeDropdown(): void {
    this.openDropdownId.set(null);
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.openDropdownId.set(null);
  }

  onViewDetail(id: string): void {
    this.closeDropdown();
    this.viewDetail.emit(id);
  }

  // ── Confirmación inhabilitar ──────────────────────────────────────
  showConfirmModal = signal(false);
  pendingDisableId = signal<string | null>(null);

  get pendingTransaction() {
    const id = this.pendingDisableId();
    if (!id) return null;
    return this.transactions().find(t => t._id === id) ?? null;
  }

  requestDisable(id: string): void {
    this.closeDropdown();
    this.pendingDisableId.set(id);
    this.showConfirmModal.set(true);
  }

  confirmDisable(): void {
    const id = this.pendingDisableId();
    if (!id) return;
    this.disableTransaction.emit(id);
  }

  cancelDisable(): void {
    this.showConfirmModal.set(false);
    this.pendingDisableId.set(null);
  }

  onDisableTransaction(id: string): void {
    this.closeDropdown();
    this.disableTransaction.emit(id);
  }

  get isPendingDisableLoading(): boolean {
    return this.disableInProgress() && this.disablingTransactionId() === this.pendingDisableId();
  }

  get actionLabel(): string {
    return 'deshabilitar';
  }

  get title(): string {
    return 'Desactivar Pago';
  }

  // Lo que hace TransactionsService.setActive(false) en el backend, dicho para
  // el usuario antes de confirmar.
  readonly disableImpact: string[] = [
    'El pago deja de contar: sus afiliados pasan a <strong>No pagado</strong> este mes (salen en Desactivar afiliados &gt; Sin pago si no tienen otro pago).',
    'Deja de sumar al <strong>recaudo</strong> en Métricas y no aparece en la bandeja ni en los reportes Excel.',
    'Si el pago era el de un afiliado <strong>NUEVO</strong> de este mes, el afiliado recupera la marca de nuevo para que el pago que lo reemplace también entre como nuevo.',
    'El afiliado <strong>no se desactiva</strong>: sigue activo en Afiliación.',
  ];

  get confirmMessage(): string {
    const transaction = this.pendingTransaction;
    if (!transaction) return '';
    return `¿Está seguro de ${this.actionLabel} el pago con referencia ${transaction.reference}?`;
  }

  formatCurrency(amount: number): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0
    }).format(amount);
  }

  formatDate(date: string): string {
    return new Date(date).toLocaleString('es-CO', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Bogota',
    });
  }

  getAffiliatesCount(transaction: Transaction): number {
    return transaction.affiliates.length;
  }

  // Asesor y fidelizador son los del AFILIADO y VIGENTES, no los del día del
  // pago ni la cuenta que subió la transacción: el backend los resuelve contra
  // `affiliations` (TransactionsService.resolveCurrentAdvisors) y solo cae al
  // snapshot si el cliente ya no tiene afiliación.
  getAdvisors(transaction: Transaction): string {
    return this.uniqueNames(transaction, 'advisor');
  }

  getFidelizadores(transaction: Transaction): string {
    return this.uniqueNames(transaction, 'fidelizador');
  }

  /**
   * Nombres distintos de los afiliados de la transacción, sin repetir.
   *
   * Una transacción puede pagar varios afiliados y cada uno tener su propio
   * asesor o fidelizador; repetir el mismo nombre tantas veces como afiliados
   * haya no aporta nada en una celda de tabla.
   */
  private uniqueNames(transaction: Transaction, field: 'advisor' | 'fidelizador'): string {
    const names = Array.from(
      new Set(
        (transaction.affiliates || [])
          .map((a) => a[field])
          .filter((name): name is string => !!name),
      ),
    );
    return names.length > 0 ? names.join(', ') : '-';
  }

  getDeactivationReasonLabel(transaction: Transaction): string | null {
    const reason = transaction.deactivationReason;
    return reason ? DEACTIVATION_REASON_LABELS[reason] ?? reason : null;
  }

  getAverageVeracity(transaction: Transaction): number {
    const receiptsWithVeracity = transaction.receipts.filter(r => r.veracityPercentage !== undefined);
    if (receiptsWithVeracity.length === 0) return 0;

    const sum = receiptsWithVeracity.reduce((acc, r) => acc + (r.veracityPercentage || 0), 0);
    return Math.round(sum / receiptsWithVeracity.length);
  }
}
