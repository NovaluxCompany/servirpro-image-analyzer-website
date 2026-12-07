import { Component, inject, signal, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { interval, Subscription } from 'rxjs';
import { switchMap, takeWhile } from 'rxjs/operators';
import { TransactionsService } from '../../services/transactions.service';
import { DEACTIVATION_REASON_LABELS, DEACTIVATION_REASON_MESSAGES, Transaction } from '../../interfaces/transaction.interface';
import { TransactionStatusBadgeComponent } from '../../components/transaction-status-badge/transaction-status-badge';
import { ReceiptsTableComponent } from '../../components/receipts-table/receipts-table';
import { ToastService } from '../../../../core/service/toast.service';
import { Affiliate } from '../../interfaces/affiliate.interface';

@Component({
  selector: 'app-transaction-detail',
  standalone: true,
  imports: [CommonModule, TransactionStatusBadgeComponent, ReceiptsTableComponent],
  templateUrl: './transaction-detail.html'
})
export class TransactionDetailComponent implements OnDestroy {
  private _transactionsService = inject(TransactionsService);
  private _route = inject(ActivatedRoute);
  private _router = inject(Router);
  private _toastService = inject(ToastService);

  transaction = signal<Transaction | null>(null);
  isLoading = signal(true);
  errorMessage = signal<string | null>(null);
  selectedImageUrl = signal<string | null>(null);
  showImageModal = signal(false);

  // Estado de carga de cada comprobante, por URL: mientras la imagen baja de
  // Supabase se muestra un spinner encima. Va por URL y no por posición porque
  // el polling puede traer URLs firmadas nuevas, que vuelven a descargarse.
  loadedImages = signal<ReadonlySet<string>>(new Set());
  failedImages = signal<ReadonlySet<string>>(new Set());
  modalImageLoaded = signal(false);
  modalImageFailed = signal(false);

  // Recibo que se está descargando: id del afiliado, 'all' para todos, o null.
  downloadingReceipt = signal<number | 'all' | null>(null);

  private pollingSubscription?: Subscription;

  ngOnInit(): void {
    const id = this._route.snapshot.paramMap.get('id');
    if (id) {
      this.loadTransaction(id);
    } else {
      this.errorMessage.set('ID de transacción no válido');
      this.isLoading.set(false);
    }
  }

  ngOnDestroy(): void {
    this.stopPolling();
  }

  loadTransaction(id: string): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    this._transactionsService.getTransactionById(id).subscribe({
      next: (data) => {
        this.transaction.set(data);
        this.isLoading.set(false);

        // Iniciar polling si está pendiente
        if (data.status === 'pending') {
          this.startPolling(id);
        } else {
          this.stopPolling();
        }
      },
      error: (error) => {
        this.errorMessage.set(error.message);
        this.isLoading.set(false);
      }
    });
  }

  private startPolling(id: string): void {
    // Evitar múltiples suscripciones
    this.stopPolling();

    // Polling cada 5 segundos mientras esté pendiente
    this.pollingSubscription = interval(5000)
      .pipe(
        switchMap(() => this._transactionsService.getTransactionById(id)),
        takeWhile(transaction => transaction.status === 'pending', true)
      )
      .subscribe({
        next: (data) => {
          this.transaction.set(data);
          if (data.status === 'processed') {
            this.stopPolling();
          }
        },
        error: (error) => {
          console.error('Error en polling:', error);
          this.stopPolling();
        }
      });
  }

  private stopPolling(): void {
    if (this.pollingSubscription) {
      this.pollingSubscription.unsubscribe();
      this.pollingSubscription = undefined;
    }
  }

  refreshTransaction(): void {
    const id = this._route.snapshot.paramMap.get('id');
    if (id) {
      this.loadTransaction(id);
    }
  }

  goBack(): void {
    this._router.navigate(['/transacciones']);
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
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Bogota',
    });
  }

  isImageLoading(url: string): boolean {
    return !this.loadedImages().has(url) && !this.failedImages().has(url);
  }

  onImageLoaded(url: string): void {
    this.loadedImages.update((set) => new Set(set).add(url));
  }

  onImageFailed(url: string): void {
    this.failedImages.update((set) => new Set(set).add(url));
  }

  openImageModal(imageBase64: string): void {
    this.selectedImageUrl.set(`${imageBase64}`);
    this.modalImageLoaded.set(false);
    this.modalImageFailed.set(false);
    this.showImageModal.set(true);
  }

  closeImageModal(): void {
    this.showImageModal.set(false);
    this.selectedImageUrl.set(null);
  }

  /** Novedad del comprobante para la alerta, o null si no tiene. */
  get deactivationAlert(): { label: string; message: string } | null {
    const reason = this.transaction()?.deactivationReason;
    if (!reason) return null;
    return {
      label: DEACTIVATION_REASON_LABELS[reason] ?? reason,
      message: DEACTIVATION_REASON_MESSAGES[reason] ?? '',
    };
  }

  /** El recibo solo existe cuando el pago quedó correcto: aprobado y activo. */
  get canDownloadReceipt(): boolean {
    const tx = this.transaction();
    return !!tx && tx.isApproved === true && tx.isActive !== false;
  }

  downloadReceipt(affiliate?: Affiliate): void {
    const tx = this.transaction();
    if (!tx || this.downloadingReceipt() !== null) return;
    const affiliateId = affiliate?.affiliationId;
    this.downloadingReceipt.set(affiliateId ?? 'all');

    this._transactionsService.downloadPaymentReceipt(tx.id ?? tx._id, affiliateId).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = affiliate
          ? `recibo-pago-${tx.id ?? tx._id}-${affiliate.idNumber}.pdf`
          : `recibos-pago-${tx.id ?? tx._id}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
        this.downloadingReceipt.set(null);
      },
      error: (error) => {
        this.downloadingReceipt.set(null);
        this._toastService.showError(error?.message ?? 'No se pudo descargar el recibo.');
      },
    });
  }

  getTotalPrice(): number {
    const transaction = this.transaction();
    if (!transaction) return 0;
    return transaction.affiliates.reduce((sum, aff) => sum + aff.price, 0);
  }
}
