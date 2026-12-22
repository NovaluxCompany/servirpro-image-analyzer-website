import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, catchError, throwError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { TokenService } from '../../../core/service/token.service';
import { InboxConversation, InboxMessagesResponse } from '../interfaces/whatsapp-inbox.interface';

/** Bandeja WhatsApp (solo lectura): GET /whatsapp/inbox/... */
@Injectable({ providedIn: 'root' })
export class WhatsappInboxService {
  private _http = inject(HttpClient);
  private _tokenService = inject(TokenService);
  private readonly baseUrl = environment.urlBD + '/whatsapp/inbox';

  private getHeaders(): HttpHeaders {
    return new HttpHeaders({ Authorization: `Bearer ${this._tokenService.getToken()}` });
  }

  conversations(search?: string): Observable<InboxConversation[]> {
    let params = new HttpParams();
    if (search?.trim()) params = params.set('search', search.trim());
    return this._http
      .get<InboxConversation[]>(`${this.baseUrl}/conversations`, { headers: this.getHeaders(), params })
      .pipe(catchError(this.handleError));
  }

  /** Última página del chat; con `before` (id del mensaje más viejo cargado), la anterior. */
  messages(phone: string, before?: number): Observable<InboxMessagesResponse> {
    let params = new HttpParams();
    if (before) params = params.set('before', String(before));
    return this._http
      .get<InboxMessagesResponse>(`${this.baseUrl}/conversations/${encodeURIComponent(phone)}/messages`, {
        headers: this.getHeaders(),
        params,
      })
      .pipe(catchError(this.handleError));
  }

  private handleError(error: any): Observable<never> {
    const backendMessage = Array.isArray(error?.error?.message)
      ? error.error.message.join(', ')
      : error?.error?.message;
    let msg = 'Ha ocurrido un error inesperado';
    if (error.status === 401) msg = 'Sesión expirada. Inicia sesión nuevamente.';
    else if (error.status === 403) msg = backendMessage || 'Tu rol no tiene permiso para ver la bandeja.';
    else if (backendMessage) msg = backendMessage;
    else if (error.status >= 500) msg = 'Error del servidor. Intenta nuevamente.';
    return throwError(() => new Error(msg));
  }
}
