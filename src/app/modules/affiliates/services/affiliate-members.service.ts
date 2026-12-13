import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, catchError, from, of, switchMap, throwError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { TokenService } from '../../../core/service/token.service';
import { AffiliateMember,CreateAffiliateMemberDto,UpdateAffiliateMemberDto,} from '../interfaces/affiliate-member.interface';
import { Plan, Company, Grouper, Advisor, Fidelizador, EpsItem, Pension, CompensationBox, Branch, Department, CityOption, NoveltyOption } from '../interfaces/catalog.interface';
import { PaginatedAffiliatesResponse } from '../interfaces/paginated-affiliates.interface';
import { DisaffiliationHistoryRow, DisaffiliationReason } from '../../deactivate-affiliates/interfaces/disaffiliation.interface';

export interface AffiliateFilters {
  page?: number;
  limit?: number;
  name?: string;
  cedula?: string;
  reference?: string;
  advisor?: string;
  fidelizador?: string;
  affiliateType?: 'INDEPENDIENTE' | 'DEPENDIENTE';
  // Empresa y EPS viajan por id (no por nombre como asesor o fidelizador):
  // sus desplegables ya salen de /companies/dropdown y /eps-providers/dropdown,
  // que devuelven id + nombre.
  companyId?: number;
  epsId?: number;
  grouperId?: number;
  isActive?: boolean;
  grupo?: string;
  entryDateFrom?: string;
  entryDateTo?: string;
  paymentStatus?: 'paid' | 'unpaid';
}

/** Respuesta de GET /affiliates/:id/deactivation-check. */
export interface DeactivationCheck {
  hasActiveTransaction: boolean;
  activeTransactions: { id: number; createdAt: string; amountPaid: number; isApproved: boolean | null; amountsMatch: boolean | null }[];
  /** El usuario tiene el permiso 'deactivate_with_transaction' (Administrador). */
  canOverride: boolean;
  /** Tiene transacción activa y el usuario no puede seguir (Asesor). */
  blocked: boolean;
  message: string | null;
}

/** Filtro guardado por el usuario en una pantalla (puede tener varios con nombre). */
export interface UserFilterProfile {
  id: number;
  name: string;
  /** Se aplica al entrar a la pantalla. */
  isDefault: boolean;
  filters: Record<string, unknown>;
  updatedAt: string;
}

@Injectable({ providedIn: 'root' })
export class AffiliateMembersService {
  private _http = inject(HttpClient);
  private _tokenService = inject(TokenService);
  private readonly baseUrl = environment.urlBD + '/affiliates';

  private getHeaders(): HttpHeaders {
    const token = this._tokenService.getToken();
    return new HttpHeaders({ Authorization: `Bearer ${token}` });
  }

  // ── Listado paginado con filtros ───────────────────────────────────
  getAffiliates(filters: AffiliateFilters = {}): Observable<PaginatedAffiliatesResponse> {
    let params = new HttpParams()
      .set('page', String(filters.page ?? 1))
      .set('limit', String(filters.limit ?? 10));
    if (filters.name) params = params.set('name', filters.name);
    if (filters.cedula) params = params.set('cedula', filters.cedula);
    if (filters.reference) params = params.set('reference', filters.reference);
    if (filters.advisor) params = params.set('advisor', filters.advisor);
    if (filters.fidelizador) params = params.set('fidelizador', filters.fidelizador);
    if (filters.affiliateType) params = params.set('affiliateType', filters.affiliateType);
    if (filters.companyId) params = params.set('companyId', String(filters.companyId));
    if (filters.epsId) params = params.set('epsId', String(filters.epsId));
    if (filters.grouperId) params = params.set('grouperId', String(filters.grouperId));
    if (filters.isActive !== undefined) params = params.set('isActive', String(filters.isActive));
    if (filters.grupo) params = params.set('grupo', filters.grupo);
    if (filters.entryDateFrom) params = params.set('entryDateFrom', filters.entryDateFrom);
    if (filters.entryDateTo) params = params.set('entryDateTo', filters.entryDateTo);
    if (filters.paymentStatus) params = params.set('paymentStatus', filters.paymentStatus);

    return this._http
      .get<PaginatedAffiliatesResponse>(`${this.baseUrl}`, {
        headers: this.getHeaders(),
        params,
      })
      .pipe(catchError(this.handleError));
  }

  // ── Verificar si un número de documento ya tiene una afiliación (activa o no) ──
  // Reutiliza el endpoint existente email-status/:cedula, que ya busca por
  // documento sin filtrar por estado. 404 significa "no existe" (no es un error real).
  checkDocumentExists(documentNumber: string): Observable<{ exists: boolean; isActive: boolean } | null> {
    return this._http
      .get<{ affiliationId: number; isActive: boolean }>(`${this.baseUrl}/email-status/${documentNumber}`, {
        headers: this.getHeaders(),
      })
      .pipe(
        switchMap((res) => of({ exists: true, isActive: res.isActive })),
        catchError(() => of({ exists: false, isActive: false })),
      );
  }

  // ── Referencias disponibles ───────────────────────────────────────
  getReferences(): Observable<string[]> {
    return this._http
      .get<string[]>(`${this.baseUrl}/references`, { headers: this.getHeaders() })
      .pipe(catchError(() => of([])));
  }

  // ── Crear afiliado ────────────────────────────────────────────────
  createAffiliate(dto: CreateAffiliateMemberDto): Observable<AffiliateMember> {
    return this._http
      .post<AffiliateMember>(this.baseUrl, dto, { headers: this.getHeaders() })
      .pipe(catchError(this.handleError));
  }

  // ── Subir documento a afiliado existente ───────────────────────────────────
  uploadDocuments(affiliateId: string | number, files: File[]): Observable<any> {
    const formData = new FormData();
    files.forEach((file) => formData.append('files', file));
    const token = this._tokenService.getToken();
    const headers = new HttpHeaders({ Authorization: `Bearer ${token}` });
    return this._http
      .post<any>(`${this.baseUrl}/${affiliateId}/documents`, formData, { headers })
      .pipe(catchError(this.handleError));
  }

  // ── Eliminar documento de afiliado ────────────────────────────────
  deleteDocument(affiliateId: string | number, documentId: number): Observable<void> {
    return this._http
      .delete<void>(`${this.baseUrl}/${affiliateId}/documents/${documentId}`, {
        headers: this.getHeaders(),
      })
      .pipe(catchError(this.handleError));
  }

  // ── Editar afiliado ───────────────────────────────────────────────
  updateAffiliate(
    id: string,
    dto: UpdateAffiliateMemberDto
  ): Observable<AffiliateMember> {
    return this._http
      .patch<AffiliateMember>(`${this.baseUrl}/${id}`, dto, {
        headers: this.getHeaders(),
      })
      .pipe(catchError(this.handleError));
  }

  // ── Descargar documento como blob ────────────────────────────────
  downloadBlob(id: string, documentId: number): Observable<Blob> {
    // Paso 1: pedir la URL firmada (o pública) al backend
    return this._http
      .get<{ url: string }>(`${this.baseUrl}/${id}/documents/${documentId}/download`, {
        headers: this.getHeaders(),
      })
      .pipe(
        // Paso 2: descargar el archivo real con esa URL
        switchMap(({ url }) => this._http.get(url, { responseType: 'blob' })),
        catchError(this.handleError),
      );
  }

  // ── Activar / Desactivar ──────────────────────────────────────────
  // `reason`/`reasonTypeId` solo aplican al deshabilitar (se ignoran al habilitar).
  // reasonTypeId es el id de deactivation_reasons (FK real); queda guardado en
  // affiliations.deactivation_reason_type_id (+ el code en deactivation_reason_type).
  toggleStatus(
    id: string,
    reason?: string,
    reasonTypeId?: number,
  ): Observable<AffiliateMember> {
    return this._http
      .patch<AffiliateMember>(
        `${this.baseUrl}/${id}/toggle`,
        { reason, reasonTypeId },
        { headers: this.getHeaders() }
      )
      .pipe(catchError(this.handleError));
  }

  // ── Enviar / sincronizar afiliado con Siigo ─────────────────────────
  syncToSiigo(id: number): Observable<{ siigoSyncStatus: string; siigoId: string | null; siigoSyncError: string | null }> {
    return this._http
      .post<{ siigoSyncStatus: string; siigoId: string | null; siigoSyncError: string | null }>(
        `${this.baseUrl}/${id}/sync-siigo`,
        {},
        { headers: this.getHeaders() }
      )
      .pipe(catchError(this.handleError));
  }

  // ── Exportar afiliados a Excel ────────────────────────────────────
  exportToExcel(filters: AffiliateFilters = {}): Observable<Blob> {
    let params = new HttpParams();
    if (filters.name) params = params.set('name', filters.name);
    if (filters.cedula) params = params.set('cedula', filters.cedula);
    if (filters.reference) params = params.set('reference', filters.reference);
    if (filters.advisor) params = params.set('advisor', filters.advisor);
    if (filters.fidelizador) params = params.set('fidelizador', filters.fidelizador);
    if (filters.affiliateType) params = params.set('affiliateType', filters.affiliateType);
    if (filters.companyId) params = params.set('companyId', String(filters.companyId));
    if (filters.epsId) params = params.set('epsId', String(filters.epsId));
    if (filters.grouperId) params = params.set('grouperId', String(filters.grouperId));
    if (filters.isActive !== undefined) {
      params = params.set('isActive', String(filters.isActive));
    }
    if (filters.grupo) params = params.set('grupo', filters.grupo);
    if (filters.entryDateFrom) params = params.set('entryDateFrom', filters.entryDateFrom);
    if (filters.entryDateTo) params = params.set('entryDateTo', filters.entryDateTo);
    if (filters.paymentStatus) params = params.set('paymentStatus', filters.paymentStatus);

    return this._http
      .get(`${this.baseUrl}/export/excel`, {
        headers: this.getHeaders(),
        params,
        responseType: 'blob',
      })
      .pipe(catchError((error) => this.handleBlobError(error)));
  }

  // Con responseType 'blob', un error 400 con cuerpo JSON (ej. "no hay resultados
  // para esos filtros") llega como Blob en error.error, no como objeto parseado —
  // hay que leerlo como texto y parsearlo antes de poder mostrar el mensaje real.
  private handleBlobError = (error: any): Observable<never> => {
    const blob: Blob | undefined = error?.error;
    if (blob instanceof Blob && blob.type?.includes('json')) {
      return from(blob.text()).pipe(
        switchMap((text: string) => {
          try {
            error.error = JSON.parse(text);
          } catch {
            // deja error.error como venía si no es JSON parseable
          }
          return this.handleError(error);
        }),
      );
    }
    return this.handleError(error);
  };

  // ── Enviar correo vía n8n ──────────────────────────────────────────
  // emails=undefined (Dependiente/Gestión): el backend usa el correo registrado
  // del afiliado por defecto. emails=[...] (Independiente): se envía solo a esos.
  // `salary` solo viaja en el flujo Independiente, que es el único donde el
  // modal ofrece cambiarlo; el backend rechaza el campo para los demás.
  sendEmail(
    affiliationId: number,
    emails: string[] | undefined,
    observation?: string,
    salary?: number,
  ): Observable<{ success: boolean; message: string }> {
    return this._http
      .post<{ success: boolean; message: string }>(
        `${environment.urlBD}/affiliates/${affiliationId}/send-email`,
        { emails, observation, ...(salary !== undefined ? { salary } : {}) },
        { headers: this.getHeaders() }
      )
      .pipe(catchError(this.handleError));
  }

  /** Salario que llevaría el correo si se enviara ahora, para precargar el campo. */
  getEmailSalary(affiliationId: number): Observable<{ salary: number }> {
    return this._http
      .get<{ salary: number }>(
        `${environment.urlBD}/affiliates/${affiliationId}/email-salary`,
        { headers: this.getHeaders() }
      )
      .pipe(catchError(this.handleError));
  }

  // ── Catálogos ─────────────────────────────────────────────────────
  getPlans(): Observable<Plan[]> {
    return this._http
      .get<Plan[]>(`${environment.urlBD}/plans/dropdown`, { headers: this.getHeaders() })
      .pipe(catchError(() => of([])));
  }

  getCompanies(): Observable<Company[]> {
    return this._http
      .get<Company[]>(`${environment.urlBD}/companies/dropdown`, {
        headers: this.getHeaders(),
      })
      .pipe(catchError(() => of([])));
  }

  getGroupers(): Observable<Grouper[]> {
    return this._http
      .get<Grouper[]>(`${environment.urlBD}/groupers/dropdown`, {
        headers: this.getHeaders(),
      })
      .pipe(catchError(() => of([])));
  }

  // fidelizadorId filtra los asesores de ese fidelizador (formulario de
  // afiliado, donde Asesor depende de Fidelización); sin él trae todos los
  // asesores activos (filtros de listas que no dependen de un fidelizador).
  getAdvisors(fidelizadorId?: string | number): Observable<Advisor[]> {
    let params = new HttpParams();
    if (fidelizadorId) {
      params = params.set('fidelizadorId', String(fidelizadorId));
    }
    return this._http
      .get<Advisor[]>(`${environment.urlBD}/advisors/dropdown`, {
        headers: this.getHeaders(),
        params,
      })
      .pipe(catchError(() => of([])));
  }

  getFidelizadores(): Observable<Fidelizador[]> {
    return this._http
      .get<Fidelizador[]>(`${environment.urlBD}/fidelizadores/dropdown`, {
        headers: this.getHeaders(),
      })
      .pipe(catchError(() => of([])));
  }

  getEpsList(): Observable<EpsItem[]> {
    return this._http
      .get<EpsItem[]>(`${environment.urlBD}/eps-providers/dropdown`, {
        headers: this.getHeaders(),
      })
      .pipe(catchError(() => of([])));
  }

  getPensions(): Observable<Pension[]> {
    return this._http
      .get<Pension[]>(`${environment.urlBD}/pensions/dropdown`, { headers: this.getHeaders() })
      .pipe(catchError(() => of([])));
  }

  getCompensationBoxes(): Observable<CompensationBox[]> {
    return this._http
      .get<CompensationBox[]>(`${environment.urlBD}/compensation_box/dropdown`, { headers: this.getHeaders() })
      .pipe(catchError(() => of([])));
  }

  getDepartments(): Observable<Department[]> {
    return this._http
      .get<Department[]>(`${environment.urlBD}/cities/departments`, { headers: this.getHeaders() })
      .pipe(catchError(() => of([])));
  }

  getCitiesByDepartment(departmentCode: string): Observable<CityOption[]> {
    const params = new HttpParams().set('departmentCode', departmentCode);
    return this._http
      .get<CityOption[]>(`${environment.urlBD}/cities/dropdown`, { headers: this.getHeaders(), params })
      .pipe(catchError(() => of([])));
  }

  getBranchesDropdown(): Observable<Branch[]> {
    return this._http
      .get<Branch[]>(`${environment.urlBD}/branches/dropdown`, { headers: this.getHeaders() })
      .pipe(catchError(() => of([])));
  }

  // Reemplazan las listas hardcodeadas de origen del afiliado y motivo de
  // deshabilitación: ahora salen de affiliate_origins / deactivation_reasons.
  // El `id` es lo que se manda al crear/editar/deshabilitar (originId /
  // reasonTypeId); `code`/`label` son solo para mostrar y para formatear
  // valores ya guardados que llegan del backend.
  getOrigins(): Observable<{ id: number; code: string; label: string }[]> {
    return this._http
      .get<{ id: number; code: string; label: string }[]>(`${environment.urlBD}/affiliate-origins/dropdown`, {
        headers: this.getHeaders(),
      })
      .pipe(catchError(() => of([])));
  }

  // Indicativos del WhatsApp de certificados (tabla whatsapp_country_codes).
  // Si falla se devuelve vacío y el formulario se queda con la lista fija.
  getWhatsappCountryCodes(): Observable<{ code: string; country: string }[]> {
    return this._http
      .get<{ code: string; country: string }[]>(`${environment.urlBD}/whatsapp-country-codes/dropdown`, {
        headers: this.getHeaders(),
      })
      .pipe(catchError(() => of([])));
  }

  getDeactivationReasons(): Observable<{ id: number; code: string; label: string }[]> {
    return this._http
      .get<{ id: number; code: string; label: string }[]>(`${environment.urlBD}/deactivation-reasons/dropdown`, {
        headers: this.getHeaders(),
      })
      .pipe(catchError(() => of([])));
  }

  // ── Novedad / Sub-novedad del afiliado (catálogo en BD) ─────────────────
  getNovelties(): Observable<NoveltyOption[]> {
    return this._http
      .get<NoveltyOption[]>(`${environment.urlBD}/affiliation-novelties`, { headers: this.getHeaders() })
      .pipe(catchError(() => of([])));
  }

  /** Sub-novedades de la novedad escogida (el segundo desplegable cambia con ella). */
  getSubNovelties(noveltyId: string | number): Observable<NoveltyOption[]> {
    return this._http
      .get<NoveltyOption[]>(`${environment.urlBD}/affiliation-novelties/${noveltyId}/sub-novelties`, {
        headers: this.getHeaders(),
      })
      .pipe(catchError(() => of([])));
  }

  // ── Desafiliación (paso 1: registrar la solicitud, "enviado a validar") ──
  getDisaffiliationReasons(): Observable<DisaffiliationReason[]> {
    return this._http
      .get<DisaffiliationReason[]>(`${environment.urlBD}/disaffiliations/reasons/dropdown`, {
        headers: this.getHeaders(),
      })
      .pipe(catchError(() => of([])));
  }

  /**
   * ¿El afiliado tiene transacciones activas este mes y puede este usuario
   * desactivarlo/desafiliarlo igual? (Asesor: bloqueado; Administrador: aviso).
   */
  getDeactivationCheck(
    affiliationId: number | string,
    action: 'deactivate' | 'disaffiliate',
  ): Observable<DeactivationCheck> {
    return this._http
      .get<DeactivationCheck>(`${this.baseUrl}/${affiliationId}/deactivation-check`, {
        headers: this.getHeaders(),
        params: new HttpParams().set('action', action),
      })
      .pipe(catchError(this.handleError));
  }

  // ── Filtros guardados del usuario (solo los suyos) ─────────────────
  getFilterProfiles(screen: string): Observable<UserFilterProfile[]> {
    return this._http
      .get<{ profiles: UserFilterProfile[] }>(`${environment.urlBD}/user-filter-profiles/${screen}`, {
        headers: this.getHeaders(),
      })
      .pipe(
        switchMap((res) => of(res?.profiles ?? [])),
        catchError(this.handleFilterProfileError),
      );
  }

  createFilterProfile(
    screen: string,
    body: { name: string; filters: Record<string, unknown>; isDefault?: boolean },
  ): Observable<UserFilterProfile> {
    return this._http
      .post<{ profile: UserFilterProfile }>(`${environment.urlBD}/user-filter-profiles/${screen}`, body, {
        headers: this.getHeaders(),
      })
      .pipe(
        switchMap((res) => of(res.profile)),
        catchError(this.handleFilterProfileError),
      );
  }

  updateFilterProfile(
    screen: string,
    id: number,
    body: { name?: string; filters?: Record<string, unknown>; isDefault?: boolean },
  ): Observable<UserFilterProfile> {
    return this._http
      .patch<{ profile: UserFilterProfile }>(`${environment.urlBD}/user-filter-profiles/${screen}/${id}`, body, {
        headers: this.getHeaders(),
      })
      .pipe(
        switchMap((res) => of(res.profile)),
        catchError(this.handleFilterProfileError),
      );
  }

  deleteFilterProfile(screen: string, id: number): Observable<void> {
    return this._http
      .delete<void>(`${environment.urlBD}/user-filter-profiles/${screen}/${id}`, { headers: this.getHeaders() })
      .pipe(catchError(this.handleFilterProfileError));
  }

  getDisaffiliationEligibility(affiliationId: number): Observable<{ canDisaffiliate: boolean; message: string | null }> {
    return this._http
      .get<{ canDisaffiliate: boolean; message: string | null }>(
        `${environment.urlBD}/disaffiliations/eligibility/${affiliationId}`,
        { headers: this.getHeaders() },
      )
      .pipe(catchError(this.handleError));
  }

  /** Empresas del afiliado desde su última activación (la vigente viene con current: true). */
  getDisaffiliationCompanies(
    affiliationId: number,
  ): Observable<Array<{ id: number; name: string; from: string; to: string | null; current: boolean }>> {
    return this._http
      .get<Array<{ id: number; name: string; from: string; to: string | null; current: boolean }>>(
        `${environment.urlBD}/disaffiliations/companies/${affiliationId}`,
        { headers: this.getHeaders() },
      )
      .pipe(catchError(this.handleError));
  }

  createDisaffiliationRequest(
    affiliationId: number,
    companyId: number | undefined,
    reasonId: number,
    subReasonId: number | undefined,
    observation?: string,
  ): Observable<any> {
    return this._http
      .post(
        `${environment.urlBD}/disaffiliations`,
        { affiliationId, companyId, reasonId, subReasonId, observation },
        { headers: this.getHeaders() },
      )
      .pipe(catchError(this.handleError));
  }

  // ── Desafiliación (historial completo para el tab de la ficha del afiliado) ──
  getDisaffiliationHistory(affiliationId: number): Observable<DisaffiliationHistoryRow[]> {
    return this._http
      .get<DisaffiliationHistoryRow[]>(`${environment.urlBD}/disaffiliations/history/${affiliationId}`, {
        headers: this.getHeaders(),
      })
      .pipe(catchError(() => of([])));
  }

  // ── Manejo de errores ─────────────────────────────────────────────
  /**
   * Para los filtros guardados el 409 es "ya tienes un filtro con ese nombre" y
   * el 404 "ese filtro ya no existe": se muestra el mensaje del backend en vez
   * del genérico de afiliaciones.
   */
  private handleFilterProfileError = (error: any): Observable<never> => {
    if ((error?.status === 409 || error?.status === 404) && typeof error?.error?.message === 'string') {
      return throwError(() => new Error(error.error.message));
    }
    return this.handleError(error);
  };

  private handleError(error: any): Observable<never> {
    const backendMessage = Array.isArray(error?.error?.message)
      ? error.error.message.join(', ')
      : error?.error?.message;

    let msg = 'Ha ocurrido un error inesperado';
    if (error.status === 401) msg = 'Sesión expirada. Inicia sesión nuevamente.';
    else if (error.status === 403)
      msg = backendMessage || 'Tu rol no tiene permiso para realizar esta acción.';
    else if (error.status === 409)
      msg = 'Ya existe una afiliación con ese número de documento.';
    else if (error.status === 400) {
      msg = Array.isArray(error.error?.message)
        ? error.error.message.join(', ')
        : error.error?.message || 'Datos no válidos';
    } else if (error.status >= 500)
      msg = 'Error del servidor. Intenta más tarde.';
    return throwError(() => new Error(msg));
  }
}
