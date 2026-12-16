import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, catchError, throwError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { TokenService } from '../../../core/service/token.service';
import { CreateAffiliateMemberDto, UpdateAffiliateMemberDto } from '../interfaces/affiliate-member.interface';
import {
  AffiliationRequestActionResult,
  AffiliationRequestDetail,
  AffiliationRequestFilters,
  AffiliationRequestListResponse,
  AffiliationRequestSummary,
} from '../interfaces/affiliation-request.interface';

/** Solicitudes de afiliación recibidas por WhatsApp (tab "Solicitudes WhatsApp"). */
@Injectable({ providedIn: 'root' })
export class AffiliationRequestsService {
  private _http = inject(HttpClient);
  private _tokenService = inject(TokenService);
  private readonly baseUrl = environment.urlBD + '/affiliation-requests';

  private getHeaders(): HttpHeaders {
    const token = this._tokenService.getToken();
    return new HttpHeaders({ Authorization: `Bearer ${token}` });
  }

  summary(): Observable<AffiliationRequestSummary> {
    return this._http
      .get<AffiliationRequestSummary>(`${this.baseUrl}/summary`, { headers: this.getHeaders() })
      .pipe(catchError(this.handleError));
  }

  list(filters: AffiliationRequestFilters = {}): Observable<AffiliationRequestListResponse> {
    let params = new HttpParams()
      .set('page', String(filters.page ?? 1))
      .set('pageSize', String(filters.pageSize ?? 20));
    if (filters.statuses?.length) params = params.set('status', filters.statuses.join(','));
    if (filters.search) params = params.set('search', filters.search);
    if (filters.kind) params = params.set('kind', filters.kind);

    return this._http
      .get<AffiliationRequestListResponse>(this.baseUrl, { headers: this.getHeaders(), params })
      .pipe(catchError(this.handleError));
  }

  /** Todo lo que mandó el asesor (fotos y PDFs) en un solo PDF. */
  getPdf(id: number): Observable<Blob> {
    return this._http
      .get(`${this.baseUrl}/${id}/pdf`, { headers: this.getHeaders(), responseType: 'blob' })
      .pipe(catchError(this.handleError));
  }

  /** Reingreso: los documentos guardados del afiliado en un solo PDF. */
  getAffiliatePdf(id: number): Observable<Blob> {
    return this._http
      .get(`${this.baseUrl}/${id}/affiliate-pdf`, { headers: this.getHeaders(), responseType: 'blob' })
      .pipe(catchError(this.handleError));
  }

  getById(id: number): Observable<AffiliationRequestDetail> {
    return this._http
      .get<AffiliationRequestDetail>(`${this.baseUrl}/${id}`, { headers: this.getHeaders() })
      .pipe(catchError(this.handleError));
  }

  /**
   * Crea el afiliado con el formulario ya revisado. El backend le adjunta el
   * PDF de la solicitud y lo marca como creado por WhatsApp.
   */
  approve(id: number, dto: CreateAffiliateMemberDto): Observable<AffiliationRequestActionResult> {
    return this._http
      .post<AffiliationRequestActionResult>(`${this.baseUrl}/${id}/approve`, dto, {
        headers: this.getHeaders(),
      })
      .pipe(catchError(this.handleError));
  }

  /** Reingreso: reactiva la afiliación existente (con lo que se corrija acá). */
  /**
   * Cambio de plan con el formulario de afiliado ya completado: desactiva,
   * actualiza y vuelve a activar con la fecha del mensaje.
   */
  changePlan(id: number, dto: UpdateAffiliateMemberDto): Observable<AffiliationRequestActionResult> {
    return this._http
      .post<AffiliationRequestActionResult>(`${this.baseUrl}/${id}/change-plan`, dto, {
        headers: this.getHeaders(),
      })
      .pipe(catchError(this.handleError));
  }

  reactivate(
    id: number,
    body: { planId?: number; reference?: string; profession?: string; companyEntryDate?: string },
  ): Observable<AffiliationRequestActionResult> {
    return this._http
      .post<AffiliationRequestActionResult>(`${this.baseUrl}/${id}/reactivate`, body, {
        headers: this.getHeaders(),
      })
      .pipe(catchError(this.handleError));
  }

  reject(id: number, reason: string): Observable<AffiliationRequestActionResult> {
    return this._http
      .post<AffiliationRequestActionResult>(
        `${this.baseUrl}/${id}/reject`,
        { reason },
        { headers: this.getHeaders() },
      )
      .pipe(catchError(this.handleError));
  }

  /**
   * resume: repite desde la etapa que falló (o la última). restart: vuelve a
   * leer el mensaje y los documentos desde cero.
   */
  retry(id: number, mode: 'resume' | 'restart'): Observable<AffiliationRequestActionResult> {
    return this._http
      .post<AffiliationRequestActionResult>(
        `${this.baseUrl}/${id}/retry`,
        { mode },
        { headers: this.getHeaders() },
      )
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
    else if (error.status === 400) msg = backendMessage || 'Datos no válidos';
    // 409: otra persona la está procesando, ya cambió de estado o el afiliado
    // ya existe. El backend dice cuál; se muestra tal cual.
    else if (backendMessage) msg = backendMessage;
    else if (error.status >= 500) msg = 'Error del servidor. Intenta nuevamente.';

    return throwError(() => new Error(msg));
  }
}
