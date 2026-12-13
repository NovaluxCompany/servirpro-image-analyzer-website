import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, catchError, from, map, of, switchMap, throwError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { TokenService } from '../../../core/service/token.service';
import {
  ActiveAffiliateRow,
  ActiveDeactivationResponse,
  AffiliateTransactionRow,
  DeactivateAffiliateFilters,
  DeactivateAffiliatesResponse,
  DeactivationContext,
  InactivationAffiliateRow,
} from '../interfaces/deactivate-affiliates.interface';
import { RawActiveDeactivationResponse, RawAffiliateTransactionRow, RawDeactivateAffiliateRow, RawInactivationAffiliateRow } from '../interfaces/raw-affiliate-row.interface';
import {
  ConfirmDisaffiliationsResponse,
  DisaffiliationFilters,
  PendingDisaffiliationsResponse,
} from '../interfaces/disaffiliation.interface';


@Injectable({
  providedIn: 'root',
})
export class DeactivateAffiliatesService {
  private _http = inject(HttpClient);
  private _tokenService = inject(TokenService);
  private baseUrl = environment.urlBD + '/affiliates';
  private transactionsBaseUrl = environment.urlBD + '/transactions';

  private getHeaders(): HttpHeaders {
    const token = this._tokenService.getToken();
    return new HttpHeaders({
      Authorization: `Bearer ${token}`,
    });
  }

  getContext(): Observable<DeactivationContext> {
    return this._http
      .get<DeactivationContext>(`${this.baseUrl}/deactivation/context`, {
        headers: this.getHeaders(),
      })
      .pipe(catchError((error) => this.handleError(error, 'Error al obtener contexto de desactivación')));
  }

  getActiveAffiliates(page: number): Observable<ActiveDeactivationResponse> {
    const params = new HttpParams().set('page', page);

    return this._http
      .get<RawActiveDeactivationResponse>(`${this.baseUrl}/deactivation/active`, {
        headers: this.getHeaders(),
        params,
      })
      .pipe(
        map((response) => ({
          ...response,
          data: response.data.map((row) => this.normalizeRow(row)),
        })),
      )
      .pipe(catchError((error) => this.handleError(error, 'Error al cargar afiliados activos')));
  }

  private normalizeRow(row: RawDeactivateAffiliateRow): ActiveAffiliateRow {
    return {
      id: row.id,
      fullName: row.fullName ?? '',
      idNumber: row.documentNumber ?? '',
      reference: row.reference ?? '',
      planName: row.planName ?? '',
      createdAt: row.createdAt ?? '',
      entryDate: row.entryDate ?? null,
      advisor: row.advisorName ?? '',
      company: row.companyName ?? '',
      grouper: row.grouperName ?? '',
      profession: row.profession ?? '',
    };
  }

  deactivateAffiliates(
    affiliateIds: number[],
    reason?: string,
    reasonTypeId?: number,
  ): Observable<DeactivateAffiliatesResponse> {
    return this._http
      .post<DeactivateAffiliatesResponse>(
        `${this.baseUrl}/deactivation`,
        { affiliateIds, reason: reason || undefined, reasonTypeId },
        { headers: this.getHeaders() },
      )
      .pipe(catchError((error) => this.handleError(error, 'Error al desactivar afiliados')));
  }

  deactivateAllAffiliates(filters: DeactivateAffiliateFilters = {}): Observable<DeactivateAffiliatesResponse> {
    return this._http
      .post<DeactivateAffiliatesResponse>(
        `${this.baseUrl}/inactivation/deactivate-all`,
        {
          name: filters.name || undefined,
          document: filters.document || undefined,
          reference: filters.reference || undefined,
          advisor: filters.advisor || undefined,
          fidelizador: filters.fidelizador || undefined,
          company: filters.company || undefined,
          grouper: filters.grouper || undefined,
          reason: filters.reason || undefined,
          reasonTypeId: filters.reasonTypeId,
        },
        { headers: this.getHeaders() },
      )
      .pipe(catchError((error) => this.handleError(error, 'Error al inhabilitar todos los afiliados')));
  }

  getUnpaidAffiliates(): Observable<InactivationAffiliateRow[]> {
    return this._http
      .get<RawInactivationAffiliateRow[]>(`${this.baseUrl}/inactivation/unpaid`, {
        headers: this.getHeaders(),
      })
      .pipe(map((rows) => rows.map((row) => this.normalizeInactivationRow(row, false))))
      .pipe(catchError((error) => this.handleError(error, 'Error al cargar afiliados sin pago')));
  }

  getUnderpaidAffiliates(): Observable<InactivationAffiliateRow[]> {
    return this._http
      .get<RawInactivationAffiliateRow[]>(`${this.baseUrl}/inactivation/underpaid`, {
        headers: this.getHeaders(),
      })
      .pipe(
        map((rows) => {
          const normalizedRows = rows.map((row) => this.normalizeInactivationRow(row, true));
          const filteredRows = normalizedRows.filter((row) => this.isUnderpaid(row));

          // Fallback: if backend already filtered underpaid rows but flags are absent,
          // do not hide all results in UI.
          return filteredRows.length > 0 ? filteredRows : normalizedRows;
        }),
      )
      .pipe(catchError((error) => this.handleError(error, 'Error al cargar afiliados con pago incompleto')));
  }

  // ── Aceptar / rechazar pago (afiliación) ─────────────────────────
  approvePayment(affiliateId: number, accepted: boolean): Observable<{ success: boolean }> {
    return this._http
      .patch<{ success: boolean }>(
        `${this.baseUrl}/${affiliateId}/approve-payment`,
        { accepted },
        { headers: this.getHeaders() },
      )
      .pipe(catchError((error) => this.handleError(error, 'Error al actualizar el estado de pago')));
  }

  // ── Aprobar transacción individual ────────────────────────────────
  approveTransaction(transactionId: string, approved: boolean): Observable<{ id: number; isApproved: boolean }> {
    return this._http
      .patch<{ id: number; isApproved: boolean }>(
        `${this.transactionsBaseUrl}/${transactionId}/approve`,
        { approved },
        { headers: this.getHeaders() },
      )
      .pipe(catchError((error) => this.handleError(error, 'Error al aprobar la transacción')));
  }

  // ── Exportar a Excel ──────────────────────────────────────────────
  exportToExcel(tab: 'unpaid' | 'underpaid', filters: DeactivateAffiliateFilters = {}): Observable<Blob> {
    let params = new HttpParams().set('type', tab);
    if (filters.name) params = params.set('name', filters.name);
    if (filters.document) params = params.set('document', filters.document);
    if (filters.reference) params = params.set('reference', filters.reference);
    if (filters.advisor) params = params.set('adviser', filters.advisor);
    if (filters.fidelizador) params = params.set('fidelizador', filters.fidelizador);
    if (filters.company) params = params.set('company', filters.company);
    if (filters.grouper) params = params.set('grouper', filters.grouper);

    return this._http
      .get(`${this.baseUrl}/inactivation/export/excel`, {
        headers: this.getHeaders(),
        params,
        responseType: 'blob',
      })
      .pipe(catchError((error) => this.handleError(error, 'Error al exportar Excel')));
  }

  // ── Desafiliación (paso 2: ver/confirmar solicitudes pendientes) ─────
  private readonly disaffiliationsBaseUrl = environment.urlBD + '/disaffiliations';

  getPendingDisaffiliations(filters: DisaffiliationFilters = {}): Observable<PendingDisaffiliationsResponse> {
    // Igual que unpaid/underpaid: se trae todo (limit alto) y se pagina/filtra
    // en el cliente, para reusar el mismo patrón de tabla que los otros tabs.
    let params = new HttpParams().set('page', '1').set('limit', '10000');
    if (filters.name) params = params.set('name', filters.name);
    if (filters.document) params = params.set('document', filters.document);
    if (filters.company) params = params.set('company', filters.company);
    if (filters.plan) params = params.set('plan', filters.plan);
    if (filters.affiliateType) params = params.set('affiliateType', filters.affiliateType);
    if (filters.reason) params = params.set('reason', filters.reason);

    return this._http
      .get<PendingDisaffiliationsResponse>(`${this.disaffiliationsBaseUrl}/pending`, {
        headers: this.getHeaders(),
        params,
      })
      .pipe(catchError((error) => this.handleError(error, 'Error al cargar las solicitudes de desafiliación')));
  }

  confirmDisaffiliations(requestIds: number[]): Observable<ConfirmDisaffiliationsResponse> {
    return this._http
      .post<ConfirmDisaffiliationsResponse>(
        `${this.disaffiliationsBaseUrl}/confirm`,
        { requestIds },
        { headers: this.getHeaders() },
      )
      .pipe(catchError((error) => this.handleError(error, 'Error al desafiliar los afiliados seleccionados')));
  }

  rejectDisaffiliation(requestId: number): Observable<{ requestId: number; status: string }> {
    return this._http
      .patch<{ requestId: number; status: string }>(
        `${this.disaffiliationsBaseUrl}/${requestId}/reject`,
        {},
        { headers: this.getHeaders() },
      )
      .pipe(catchError((error) => this.handleError(error, 'Error al rechazar la solicitud de desafiliación')));
  }

  confirmAllDisaffiliations(filters: DisaffiliationFilters = {}): Observable<ConfirmDisaffiliationsResponse> {
    return this._http
      .post<ConfirmDisaffiliationsResponse>(
        `${this.disaffiliationsBaseUrl}/confirm-all`,
        {
          name: filters.name || undefined,
          document: filters.document || undefined,
          company: filters.company || undefined,
          plan: filters.plan || undefined,
          affiliateType: filters.affiliateType || undefined,
          reason: filters.reason || undefined,
        },
        { headers: this.getHeaders() },
      )
      .pipe(catchError((error) => this.handleError(error, 'Error al desafiliar todos los afiliados')));
  }

  exportDisaffiliationsToExcel(filters: DisaffiliationFilters = {}): Observable<Blob> {
    let params = new HttpParams();
    if (filters.name) params = params.set('name', filters.name);
    if (filters.document) params = params.set('document', filters.document);
    if (filters.company) params = params.set('company', filters.company);
    if (filters.plan) params = params.set('plan', filters.plan);
    if (filters.affiliateType) params = params.set('affiliateType', filters.affiliateType);
    if (filters.reason) params = params.set('reason', filters.reason);

    return this._http
      .get(`${this.disaffiliationsBaseUrl}/export/excel`, {
        headers: this.getHeaders(),
        params,
        responseType: 'blob',
      })
      .pipe(catchError((error) => this.handleError(error, 'Error al exportar Excel')));
  }

  /** Historial: desafiliaciones confirmadas en el mes indicado (AAAA-MM, hora Colombia). */
  exportDisaffiliationHistoryToExcel(month: string): Observable<Blob> {
    return this._http
      .get(`${this.disaffiliationsBaseUrl}/export/history/excel`, {
        headers: this.getHeaders(),
        params: new HttpParams().set('month', month),
        responseType: 'blob',
      })
      .pipe(catchError((error) => this.handleBlobError(error, 'Error al descargar el historial de desafiliaciones')));
  }

  getAffiliateTransactions(documentId: string): Observable<AffiliateTransactionRow[]> {
    const rawDocument = (documentId ?? '').trim();
    const normalizedDocument = rawDocument.replace(/\D/g, '');

    if (!rawDocument) {
      return of<AffiliateTransactionRow[]>([]);
    }

    const loadByDocument = (queryKey: string, doc: string) =>
      this._http
        .get<unknown>(this.transactionsBaseUrl, {
          headers: this.getHeaders(),
          params: new HttpParams().set(queryKey, doc),
        })
        .pipe(
          map((payload): AffiliateTransactionRow[] => this.extractTransactionRows(payload).map((row) => this.normalizeTransactionRow(row))),
        );

    // `idNumber` es el único filtro por documento que acepta GET /transactions:
    // cualquier otro nombre de parámetro el backend lo rechaza con 400
    // (ValidationPipe con forbidNonWhitelisted), y ese 400 se mostraba como
    // error cuando el afiliado simplemente no tenía pagos.
    const attempts: Array<{ key: string; value: string }> = [{ key: 'idNumber', value: rawDocument }];

    if (normalizedDocument && normalizedDocument !== rawDocument) {
      attempts.push({ key: 'idNumber', value: normalizedDocument });
    }

    const uniqueAttempts = attempts.filter(
      (attempt, index, all) => all.findIndex((item) => item.key === attempt.key && item.value === attempt.value) === index,
    );

    let chain = loadByDocument(uniqueAttempts[0].key, uniqueAttempts[0].value);

    for (let i = 1; i < uniqueAttempts.length; i++) {
      chain = chain.pipe(
        switchMap((rows) => {
          if (rows.length > 0) {
            return of(rows);
          }

          return loadByDocument(uniqueAttempts[i].key, uniqueAttempts[i].value);
        }),
      );
    }

    return chain.pipe(
      catchError((error) => this.handleError(error, 'Error al cargar el detalle de transacciones')),
    );
  }

  private normalizeInactivationRow(
    row: RawInactivationAffiliateRow,
    includePaymentFields: boolean,
  ): InactivationAffiliateRow {
    const expectedAmount = this.toNumber(row.expected_amount ?? row.expectedAmount);
    const paidAmount = this.toNumber(row.paid_amount ?? row.paidAmount);
    const amountGeneratedAI = this.toNumber(row.amount_generated_ai ?? row.amountGeneratedAI);
    const planValue = this.toNumber(row.plan_value ?? row.planValue);
    const totalTransactions = this.toNumber(row.total_transactions ?? row.totalTransactions);
    const difference = this.toNumber(row.difference ?? expectedAmount - paidAmount);
    const fullName =
      row.full_name ??
      row.fullName ??
      [row.first_name ?? row.firstName, row.last_name ?? row.lastName]
        .filter(Boolean)
        .join(' ')
        .trim();

    return {
      affiliateId: Number(row.affiliate_id ?? row.affiliateId ?? row.id ?? 0),
      name: fullName,
      document: row.document_number ?? row.document ?? '',
      reference: row.reference ?? '',
      plan: row.plan ?? '',
      planValue: includePaymentFields ? planValue : undefined,
      totalTransactions: includePaymentFields ? totalTransactions : undefined,
      entryDate: row.entry_date ?? row.entryDate ?? null,
      advisor: row.advisor ?? '',
      fidelizador: row.fidelizador ?? '',
      company: row.company ?? '',
      grouper: row.grouper ?? '',
      expectedAmount: expectedAmount || undefined,
      paidAmount: includePaymentFields ? paidAmount : undefined,
      amountGeneratedAI: includePaymentFields ? amountGeneratedAI : undefined,
      difference: includePaymentFields ? difference : undefined,
      lastPayment: row.last_payment ?? row.lastPayment ?? null,
      amountsMatch: this.toBoolean(row.amountsMatch ?? row.amount_match ?? row.amounts_match),
      pension: row.pension ?? undefined,
      isNewTransaction: includePaymentFields
        ? this.toBoolean(row.is_new_transaction ?? row.isNewTransaction)
        : undefined,
    };
  }

  private toNumber(value: number | string | undefined | null): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private toBoolean(value: boolean | string | number | null | undefined): boolean | undefined {
    if (typeof value === 'boolean') {
      return value;
    }

    if (typeof value === 'number') {
      if (value === 1) {
        return true;
      }
      if (value === 0) {
        return false;
      }
      return undefined;
    }

    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') {
        return true;
      }
      if (normalized === 'false' || normalized === '0') {
        return false;
      }
    }

    return undefined;
  }

  private isUnderpaid(row: InactivationAffiliateRow): boolean {
    const matchFromAmounts = row.amountsMatch;
    if (matchFromAmounts !== undefined) {
      return matchFromAmounts === false;
    }

    return (row.difference ?? 0) > 0;
  }

  private normalizeTransactionRow(row: RawAffiliateTransactionRow): AffiliateTransactionRow {
    const rawMatch = row.amounts_match ?? row.amountsMatch ?? row.amount_match;
    const amountsMatch = this.toBoolean(rawMatch);
    const transactionId = String(
      row.transaction_id ??
        row.transactionId ??
        row.id ??
        row._id ??
        `${row.reference ?? 'tx'}-${row.created_at ?? row.createdAt ?? ''}`,
    );

    // Extraer nombre del asesor del objeto createdBy
    let advisorName: string | null = null;
    const createdByUser = row.created_by_user ?? row.createdByUser ?? row.createdBy;
    if (createdByUser && typeof createdByUser === 'object' && createdByUser.name) {
      advisorName = createdByUser.name;
    } else if (row.advisor || row.advisorName) {
      advisorName = (row.advisor ?? row.advisorName) as string;
    }

    const rawIsApproved = row.is_approved ?? row.isApproved;
    const isApproved = this.toBoolean(rawIsApproved);

    return {
      transactionId,
      reference: row.reference ?? '',
      createdAt: row.created_at ?? row.createdAt ?? '',
      totalValue: this.toNumber(row.total_value ?? row.totalValue),
      amountPaid: this.toNumber(row.amountGeneratedAI ?? row.amount_paid ?? row.amountPaid),
      discountedValue:
        row.discounted_value != null
          ? this.toNumber(row.discounted_value)
          : row.discountedValue != null
            ? this.toNumber(row.discountedValue)
            : null,
      amountsMatch: amountsMatch !== undefined ? amountsMatch : null,
      isApproved: isApproved !== undefined ? isApproved : null,
      status: row.status ?? '',
      observation: row.observation ?? null,
      errorReason: row.n8n_last_error ?? row.n8nLastError ?? null,
      advisorName: advisorName,
    };
  }

  private extractTransactionRows(payload: unknown): RawAffiliateTransactionRow[] {
    if (Array.isArray(payload)) {
      return payload as RawAffiliateTransactionRow[];
    }

    if (!payload || typeof payload !== 'object') {
      return [];
    }

    const source = payload as Record<string, unknown>;
    const directCollections = [
      source['data'],
      source['transactions'],
      source['results'],
      source['items'],
      source['rows'],
    ];

    for (const collection of directCollections) {
      if (Array.isArray(collection)) {
        return collection as RawAffiliateTransactionRow[];
      }
    }

    const nestedData = source['data'];
    if (nestedData && typeof nestedData === 'object') {
      const nested = nestedData as Record<string, unknown>;
      const nestedCollections = [nested['transactions'], nested['results'], nested['items'], nested['rows']];

      for (const collection of nestedCollections) {
        if (Array.isArray(collection)) {
          return collection as RawAffiliateTransactionRow[];
        }
      }
    }

    return [];
  }

  // Con responseType 'blob' el cuerpo del error también llega como Blob: se
  // lee como JSON para mostrar el mensaje del backend y no solo el genérico.
  private handleBlobError(error: any, fallbackMessage: string): Observable<never> {
    if (!(error?.error instanceof Blob)) {
      return this.handleError(error, fallbackMessage);
    }
    return from(error.error.text() as Promise<string>).pipe(
      switchMap((text) => {
        let body: unknown = null;
        try {
          body = JSON.parse(text);
        } catch {
          // No era JSON: queda el mensaje genérico.
        }
        return this.handleError({ status: error.status, error: body }, fallbackMessage);
      }),
    );
  }

  private handleError(error: any, fallbackMessage: string): Observable<never> {
    const backendMessage = error?.error?.message;
    const message = Array.isArray(backendMessage) ? backendMessage.join(' ') : backendMessage || fallbackMessage;

    const wrapped = new Error(message) as Error & { status?: number };
    wrapped.status = error?.status;

    return throwError(() => wrapped);
  }
}
