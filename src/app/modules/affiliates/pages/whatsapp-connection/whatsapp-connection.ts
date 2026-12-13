import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { WhatsappConnectionService } from '../../services/whatsapp-connection.service';
import {
  WhatsappConnectResult,
  WhatsappConnectStep,
  WhatsappConnectionStatus,
  WhatsappPhoneNumber,
} from '../../interfaces/whatsapp-connection.interface';
import { ToastService } from '../../../../core/service/toast.service';
import { PermissionService } from '../../../../core/service/permission.service';
import { WHATSAPP_CONNECTION_MENU_PATH } from '../../affiliates.routes';

const STEP_LABELS: Record<WhatsappConnectStep['step'], string> = {
  NUMERO: 'Número',
  CLAVE: 'Clave secreta de la app',
  REGISTRO: 'Registro en la Cloud API',
  CREDENCIALES: 'Credenciales',
  WEBHOOK: 'Webhook',
};

const STEP_CLASSES: Record<WhatsappConnectStep['status'], string> = {
  ok: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  skipped: 'border-gray-200 bg-gray-50 text-gray-600',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  error: 'border-red-200 bg-red-50 text-red-800',
};

const STEP_STATUS_LABELS: Record<WhatsappConnectStep['status'], string> = {
  ok: 'Listo',
  skipped: 'No hacía falta',
  warning: 'Falta un paso a mano',
  error: 'Falló',
};

/**
 * Conecta el número de WhatsApp de afiliaciones con el token de Meta, sin
 * tocar el .env del servidor ni el panel de Meta (salvo para sacar el token).
 *
 * El token y la clave viven solo en esta pantalla mientras dura el asistente:
 * se borran al conectar y al salir.
 */
@Component({
  selector: 'app-whatsapp-connection',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './whatsapp-connection.html',
})
export class WhatsappConnectionComponent implements OnInit {
  private _service = inject(WhatsappConnectionService);
  private _toast = inject(ToastService);
  private _router = inject(Router);
  private _permission = inject(PermissionService);

  status = signal<WhatsappConnectionStatus | null>(null);
  statusLoading = signal(false);
  statusError = signal<string | null>(null);

  // ── Asistente ─────────────────────────────────────────────────────
  accessToken = '';
  appSecret = '';
  wabaId = '';
  /** Opcional: solo hace falta si Meta no lista los números de la cuenta. */
  phoneNumberIdHint = '';
  showSecrets = signal(false);

  numbers = signal<WhatsappPhoneNumber[] | null>(null);
  numbersLoading = signal(false);
  selectedNumberId = signal<string | null>(null);

  showAddNumber = signal(false);
  newCountryCode = '57';
  newPhoneNumber = '';
  newVerifiedName = '';

  verificationCode = '';
  codeSentBy = signal<'SMS' | 'VOICE' | null>(null);

  pin = '';
  busy = signal(false);
  result = signal<WhatsappConnectResult | null>(null);

  confirmDisconnect = signal(false);

  selectedNumber = computed(
    () => this.numbers()?.find((number) => number.id === this.selectedNumberId()) ?? null,
  );

  /** Lo que impide conectar y se arregla en el servidor, no en esta pantalla. */
  blockers = computed<string[]>(() => {
    const status = this.status();
    if (!status) return [];
    const list: string[] = [];
    if (!status.enabled) {
      list.push(
        'La recepción por WhatsApp está apagada en el servidor (WHATSAPP_INTAKE_ENABLED=true y reiniciar). Apagada, Meta no puede verificar el webhook.',
      );
    }
    if (!status.canStoreCredentials) {
      list.push(
        'Falta WHATSAPP_CREDENTIALS_KEY en el servidor (mínimo 32 caracteres): con esa clave se cifra el token antes de guardarlo.',
      );
    }
    if (!status.webhookUrlIsPublic) {
      list.push(
        `Meta no puede llamar a ${status.webhookUrl}: APP_URL debe ser la URL pública con HTTPS de la API.`,
      );
    }
    return list;
  });

  ngOnInit(): void {
    this.loadStatus();
  }

  canEdit(): boolean {
    return this._permission.can('edit', WHATSAPP_CONNECTION_MENU_PATH);
  }

  goBack(): void {
    this._router.navigate(['/afiliados/solicitudes-whatsapp']);
  }

  loadStatus(): void {
    this.statusLoading.set(true);
    this.statusError.set(null);
    this._service.status().subscribe({
      next: (status) => {
        this.status.set(status);
        this.statusLoading.set(false);
      },
      error: (err) => {
        this.statusError.set(err.message ?? 'No se pudo consultar la conexión.');
        this.statusLoading.set(false);
      },
    });
  }

  // ── Paso 1: credenciales → números de la cuenta ───────────────────
  credentialsReady(): boolean {
    return this.accessToken.trim().length >= 20 && /^\d{5,25}$/.test(this.wabaId.trim());
  }

  findNumbers(keepSelection = false): void {
    if (!this.credentialsReady()) {
      this._toast.showError('Escribe el token y el id de la cuenta de WhatsApp Business.');
      return;
    }
    this.numbersLoading.set(true);
    this.result.set(null);
    const hint = this.phoneNumberIdHint.replace(/\D/g, '');
    this._service.listNumbers(this.accessToken.trim(), this.wabaId.trim(), hint || undefined).subscribe({
      next: (numbers) => {
        this.numbers.set(numbers);
        const current = keepSelection ? this.selectedNumberId() : null;
        // Con un solo número no hay nada que elegir.
        this.selectedNumberId.set(
          numbers.some((number) => number.id === current)
            ? current
            : numbers.length === 1
              ? numbers[0].id
              : null,
        );
        this.numbersLoading.set(false);
        if (numbers.length === 0) this.showAddNumber.set(true);
      },
      error: (err) => {
        this.numbers.set(null);
        this.numbersLoading.set(false);
        this._toast.showError(err.message);
      },
    });
  }

  selectNumber(number: WhatsappPhoneNumber): void {
    this.selectedNumberId.set(number.id);
    this.verificationCode = '';
    this.codeSentBy.set(null);
    this.result.set(null);
  }

  // ── Paso 2 (opcional): número nuevo y verificación ────────────────
  addNumber(): void {
    const phoneNumber = this.newPhoneNumber.replace(/\D/g, '');
    if (phoneNumber.length < 6 || this.newVerifiedName.trim().length < 3) {
      this._toast.showError('Escribe el número sin indicativo y el nombre que verán los asesores.');
      return;
    }
    this.busy.set(true);
    this._service
      .addNumber({
        accessToken: this.accessToken.trim(),
        wabaId: this.wabaId.trim(),
        countryCode: this.newCountryCode,
        phoneNumber,
        verifiedName: this.newVerifiedName.trim(),
      })
      .subscribe({
        next: ({ phoneNumberId }) => {
          this.busy.set(false);
          this.showAddNumber.set(false);
          this.newPhoneNumber = '';
          this.newVerifiedName = '';
          this.selectedNumberId.set(phoneNumberId);
          this._toast.showSuccess('Número agregado a la cuenta. Ahora verifícalo con el código.');
          this.findNumbers(true);
        },
        error: (err) => {
          this.busy.set(false);
          this._toast.showError(err.message);
        },
      });
  }

  requestCode(method: 'SMS' | 'VOICE'): void {
    const number = this.selectedNumber();
    if (!number) return;
    this.busy.set(true);
    this._service.requestCode(this.accessToken.trim(), number.id, method).subscribe({
      next: () => {
        this.busy.set(false);
        this.codeSentBy.set(method);
        this._toast.showSuccess(
          method === 'SMS' ? 'Código enviado por SMS al número.' : 'El número va a recibir una llamada con el código.',
        );
      },
      error: (err) => {
        this.busy.set(false);
        this._toast.showError(err.message);
      },
    });
  }

  verifyCode(): void {
    const number = this.selectedNumber();
    const code = this.verificationCode.replace(/\D/g, '');
    if (!number) return;
    if (code.length !== 6) {
      this._toast.showError('El código son 6 dígitos.');
      return;
    }
    this.busy.set(true);
    this._service.verifyCode(this.accessToken.trim(), number.id, code).subscribe({
      next: () => {
        this.busy.set(false);
        this.verificationCode = '';
        this.codeSentBy.set(null);
        this._toast.showSuccess('Número verificado.');
        this.findNumbers(true);
      },
      error: (err) => {
        this.busy.set(false);
        this._toast.showError(err.message);
      },
    });
  }

  // ── Paso 3: conectar ──────────────────────────────────────────────
  /** Un número que ya opera en la Cloud API no se vuelve a registrar: no pide PIN. */
  needsPin(): boolean {
    const number = this.selectedNumber();
    return !!number && !number.registered;
  }

  canConnect(): boolean {
    return (
      !this.busy() &&
      this.blockers().length === 0 &&
      this.credentialsReady() &&
      this.appSecret.trim().length >= 16 &&
      !!this.selectedNumber() &&
      (!this.needsPin() || /^\d{6}$/.test(this.pin))
    );
  }

  connect(): void {
    const number = this.selectedNumber();
    if (!number || !this.canConnect()) return;
    this.busy.set(true);
    this.result.set(null);
    this._service
      .connect({
        accessToken: this.accessToken.trim(),
        appSecret: this.appSecret.trim(),
        wabaId: this.wabaId.trim(),
        phoneNumberId: number.id,
        ...(this.needsPin() ? { pin: this.pin } : {}),
      })
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          this.result.set(result);
          if (result.connected) {
            this._toast.showSuccess(
              result.webhookMode === 'APP'
                ? 'Número conectado. Falta un paso en el panel de Meta: míralo abajo.'
                : 'Número conectado: ya puede recibir afiliaciones.',
            );
            this.forgetSecrets();
            this.loadStatus();
          } else {
            this._toast.showError('No se pudo conectar. Revisa el paso que falló.');
            // Un registro a medias cambia el estado del número: se refresca la lista.
            this.findNumbers(true);
          }
        },
        error: (err) => {
          this.busy.set(false);
          this._toast.showError(err.message);
        },
      });
  }

  /** El token y la clave no se quedan en la pantalla después de conectar. */
  private forgetSecrets(): void {
    this.accessToken = '';
    this.appSecret = '';
    this.pin = '';
    this.verificationCode = '';
    this.numbers.set(null);
    this.selectedNumberId.set(null);
    this.showSecrets.set(false);
  }

  disconnect(): void {
    this.busy.set(true);
    this._service.disconnect().subscribe({
      next: (response) => {
        this.busy.set(false);
        this.confirmDisconnect.set(false);
        this.result.set(null);
        if (response.warning) this._toast.showWarning(response.warning);
        else this._toast.showSuccess('Número desconectado.');
        this.loadStatus();
      },
      error: (err) => {
        this.busy.set(false);
        this._toast.showError(err.message);
      },
    });
  }

  copy(value: string): void {
    navigator.clipboard?.writeText(value).then(
      () => this._toast.showSuccess('Copiado.'),
      () => this._toast.showError('No se pudo copiar: selecciónalo y cópialo a mano.'),
    );
  }

  // ── Presentación ──────────────────────────────────────────────────
  stepLabel(step: WhatsappConnectStep): string {
    return STEP_LABELS[step.step] ?? step.step;
  }
  stepClass(step: WhatsappConnectStep): string {
    return STEP_CLASSES[step.status];
  }
  stepStatusLabel(step: WhatsappConnectStep): string {
    return STEP_STATUS_LABELS[step.status];
  }

  /** Meta califica el número por colores según los reportes y bloqueos que recibe. */
  qualityLabel(rating: string | null | undefined): string {
    if (rating === 'GREEN') return 'Alta';
    if (rating === 'YELLOW') return 'Media';
    if (rating === 'RED') return 'Baja';
    return 'Sin dato todavía';
  }

  /** CONNECTED → "Operando"; lo demás se muestra como lo nombra Meta. */
  liveStatusLabel(status: string | null): string {
    if (status === 'CONNECTED') return 'Operando';
    if (status === 'PENDING') return 'Pendiente de registro';
    if (status === 'BANNED' || status === 'RESTRICTED' || status === 'FLAGGED') return `Con restricción (${status})`;
    return status ?? 'Sin dato';
  }
}
