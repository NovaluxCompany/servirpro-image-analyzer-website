export type DocumentType = 'CC' | 'CE' | 'TI' | 'NIT' | 'PPT';

// ── Nueva Interfaz Relacion al para Documentos ──────────────────────
export interface AffiliateDocument {
  id: number;
  affiliationId: number;
  documentUrl: string; // URL pública entregada por Supabase
  fileName: string;    // Nombre único del archivo en el Bucket
  position: number;    // Índice de ordenamiento del archivo
}

export interface AffiliateMember {
  id?: string;
  // Datos personales
  documentType: DocumentType;
  documentNumber: string;
  firstName?: string;
  lastName?: string;
  fullName: string;
  birthDate?: string;
  documentExpDate?: string;
  phone?: string;
  email?: string;
  address?: string;
  municipality?: string;
  departmentCode?: string;
  cityCode?: string;
  reference?: string;
  // Número al que se le envían los certificados por WhatsApp. Sale de la
  // referencia (que es texto libre: número + nombres) pero se guarda aparte,
  // porque una misma referencia puede tener varios afiliados. Editable a mano.
  whatsappNumber?: string | null;
  // Indicativo del número anterior (catálogo whatsapp_country_codes); null si no hay número.
  whatsappCountryCode?: string | null;
  // Fecha whatsapp
  whatsappEntryDate?: string;
  companyEntryDate?: string;
  profession?: string;
  gender?: string;
  // Datos de afiliación
  planId?: string;
  planName?: string;
  companyId?: string;
  companyName?: string;
  grouperId?: string;
  grouperName?: string;
  advisorId?: string;
  advisorName?: string;
  fidelizadorId?: string;
  fidelizadorName?: string;
  epsId?: string;
  epsName?: string;
  pensionId?: string;
  pensionName?: string;
  compensationBoxId?: string;
  compensationBoxName?: string;
  branchId?: string;
  branchName?: string;
  isActive?: boolean;
  emailSent?: boolean;
  observation?: string;
  emailObservation?: string;
  entryDate?: string;
  discount?: number;
  affiliateType?: 'INDEPENDIENTE' | 'DEPENDIENTE';
  isNew?: boolean;
  // Viene de affiliate_origins (ver AffiliateMembersService.getOrigins): agregar
  // un origen nuevo es un INSERT en esa tabla, no un deploy de este archivo.
  // referralType (code) es solo para mostrar/exportar; originId (FK real) es
  // lo que precarga el select al editar y lo que se vuelve a enviar.
  referralType?: string;
  originId?: number;
  originDate?: string;
  // Datos ADRES
  eps?: string;
  arl?: number;
  pension?: string;
  compensationFund?: string;
  deposit?: string;
  charge?: string;
  price?: number;
  // Campos del sistema
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;

  // Certificados de seguridad social
  certArl?: boolean;
  certEps?: boolean;
  certPension?: boolean;
  certCcf?: boolean;
  // Certificados cuyo último envío por WhatsApp rechazó Meta (punto naranja en la tabla).
  whatsappRejectedCerts?: ('certEps' | 'certArl' | 'certCcf' | 'certPension')[];
  // Fecha (ISO, hora Colombia) del último envío exitoso de cada certificado,
  // sacada del historial de Cargue de documentos. Falta la llave si nunca salió bien.
  whatsappLastSentAt?: Partial<Record<'certEps' | 'certArl' | 'certCcf' | 'certPension', string>>;

  // Estado de sincronización con Siigo
  siigoSyncStatus?: 'PENDING' | 'SUCCESS' | 'FAILED' | null;
  siigoId?: string | null;

  // Modificado: Ahora mapea el array relacional que viene del Backend
  documents?: AffiliateDocument[];

  // Mantenemos la referencia en memoria del archivo físico si la usas en formularios reactivos
  document?: File;
}

export interface CreateAffiliateMemberDto {
  documentType: string;
  documentNumber: string;
  firstName?: string;
  lastName?: string;
  fullName: string;
  birthDate?: string;
  documentExpDate?: string;
  phone?: string;
  email?: string;
  address?: string;
  // municipality/departmentCode ya no son campos del DTO de creación/edición: el
  // backend los rechaza (forbidNonWhitelisted). cityCode es la única columna real
  // de ubicación; municipality/departmentCode solo se leen del backend para mostrar
  // (ver AffiliateMember), no se envían.
  cityCode?: string;
  reference: string;        // required
  // null = limpiar el número guardado; undefined = no tocarlo (edición parcial)
  whatsappNumber?: string | null;
  // Indicativo elegido en el desplegable junto al WhatsApp (catálogo whatsapp_country_codes).
  whatsappCountryCode?: string;
  profession?: string;
  gender?: string;
  whatsappEntryDate?: string;
  companyEntryDate?: string;
  planId: number | null;
  companyId?: number | null;
  grouperId: number | null;
  advisorId: number | null;
  fidelizadorId?: number | null;
  epsId?: number | null;
  pensionId?: number | null;
  compensationBoxId?: number | null;
  branchId?: number | null;
  isActive?: boolean;
  entryDate?: string;
  arl?: number;
  compensationFund?: string;
  observation?: string;
  certArl?: boolean;
  certEps?: boolean;
  certPension?: boolean;
  certCcf?: boolean;
  discount?: number;
  affiliateType?: 'INDEPENDIENTE' | 'DEPENDIENTE';
  // isNew solo se captura al crear el afiliado; no se expone en edición
  isNew?: boolean;
  // Id de affiliate_origins (FK real, no el code de texto) — ver
  // AffiliateMembersService.getOrigins. Agregar un origen nuevo es un INSERT
  // en esa tabla, no un deploy de este archivo.
  originId?: number;
  originDate?: string;
}

export interface UpdateAffiliateMemberDto extends Partial<Omit<CreateAffiliateMemberDto, 'isNew'>> {}
