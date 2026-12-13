import { HttpClient, HttpHeaders } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, catchError, throwError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { TokenService } from '../../../core/service/token.service';
import {
  WhatsappConnectPayload,
  WhatsappConnectResult,
  WhatsappConnectionStatus,
  WhatsappDisconnectResult,
  WhatsappPhoneNumber,
} from '../interfaces/whatsapp-connection.interface';

/**
 * Conexión del número de WhatsApp (pantalla "Conexión WhatsApp").
 *
 * El token de Meta viaja en el cuerpo de cada paso y el servidor solo lo
 * guarda (cifrado) al conectar: aquí no se almacena en ningún lado.
 */
@Injectable({ providedIn: 'root' })
export class WhatsappConnectionService {
  private _http = inject(HttpClient);
  private _tokenService = inject(TokenService);
  private readonly baseUrl = environment.urlBD + '/whatsapp/connection';

  private getHeaders(): HttpHeaders {
    const token = this._tokenService.getToken();
    return new HttpHeaders({ Authorization: `Bearer ${token}` });
  }

  status(): Observable<WhatsappConnectionStatus> {
    return this._http
      .get<WhatsappConnectionStatus>(this.baseUrl, { headers: this.getHeaders() })
      .pipe(catchError(this.handleError));
  }

  /**
   * Números de la cuenta. `phoneNumberId` es opcional: si Meta no lista los
   * números de esa cuenta, el servidor consulta ese número directamente.
   */
  listNumbers(
    accessToken: string,
    wabaId: string,
    phoneNumberId?: string,
  ): Observable<WhatsappPhoneNumber[]> {
    return this.post<WhatsappPhoneNumber[]>('/numbers', {
      accessToken,
      wabaId,
      ...(phoneNumberId ? { phoneNumberId } : {}),
    });
  }

  addNumber(payload: {
    accessToken: string;
    wabaId: string;
    countryCode: string;
    phoneNumber: string;
    verifiedName: string;
  }): Observable<{ phoneNumberId: string }> {
    return this.post('/numbers/add', payload);
  }

  requestCode(
    accessToken: string,
    phoneNumberId: string,
    method: 'SMS' | 'VOICE',
  ): Observable<{ sent: boolean; method: string }> {
    return this.post('/numbers/request-code', { accessToken, phoneNumberId, method });
  }

  verifyCode(accessToken: string, phoneNumberId: string, code: string): Observable<{ verified: boolean }> {
    return this.post('/numbers/verify-code', { accessToken, phoneNumberId, code });
  }

  /** Registra el número, guarda las credenciales cifradas y apunta el webhook. */
  connect(payload: WhatsappConnectPayload): Observable<WhatsappConnectResult> {
    return this.post<WhatsappConnectResult>('/connect', payload);
  }

  disconnect(): Observable<WhatsappDisconnectResult> {
    return this._http
      .delete<WhatsappDisconnectResult>(this.baseUrl, { headers: this.getHeaders() })
      .pipe(catchError(this.handleError));
  }

  private post<T>(path: string, body: unknown): Observable<T> {
    return this._http
      .post<T>(this.baseUrl + path, body, { headers: this.getHeaders() })
      .pipe(catchError(this.handleError));
  }

  private handleError(error: any): Observable<never> {
    const backendMessage = Array.isArray(error?.error?.message)
      ? error.error.message.join(', ')
      : error?.error?.message;

    let msg = 'Ha ocurrido un error inesperado';
    if (error.status === 401) msg = 'Sesión expirada. Inicia sesión nuevamente.';
    else if (error.status === 403)
      msg = backendMessage || 'Tu rol no tiene permiso para realizar esta acción.';
    // 400: casi siempre es lo que respondió Meta (token vencido, código errado...). Se muestra tal cual.
    else if (backendMessage) msg = backendMessage;
    else if (error.status >= 500) msg = 'Error del servidor. Intenta nuevamente.';
    else if (error.status === 0) msg = 'No hay conexión con el servidor.';

    return throwError(() => new Error(msg));
  }
}
