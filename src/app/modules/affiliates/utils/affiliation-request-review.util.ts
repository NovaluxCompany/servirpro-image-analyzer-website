import { extractWhatsappNumber } from './whatsapp-number.util';
import {
  AffiliationRequestDetail,
  AffiliationRequestObservation,
  AffiliationRequestStatus,
} from '../interfaces/affiliation-request.interface';

/**
 * Cómo se presenta una solicitud de WhatsApp para que la persona que la
 * revisa sepa qué falta y qué hacer, sin conocer los códigos internos.
 */

export interface NoticeHelp {
  /** Qué pasó, en una línea. */
  title: string;
  /** Qué hacer. null = no requiere acción. */
  how: string | null;
}

const NOTICE_HELP: Record<string, NoticeHelp> = {
  NUMERO_NO_REGISTRADO: {
    title: 'El número que envió la afiliación no es de un asesor registrado',
    how: 'Registra el WhatsApp del asesor en su ficha para las próximas. En esta, elige el asesor en el formulario.',
  },
  SIN_TEXTO: {
    title: 'Llegaron fotos sin mensaje',
    how: 'Completa el plan y los datos en el formulario o pídeselos al asesor.',
  },
  SIN_DOCUMENTOS: {
    title: 'No llegó ninguna foto del documento',
    how: 'Pide al asesor la foto del documento de identidad.',
  },
  CERRADO_POR_INACTIVIDAD: {
    title: 'El asesor no envió la línea de guiones',
    how: 'La solicitud se cerró sola a los 10 minutos. Revisa que no falten fotos o datos enviados después.',
  },
  DOCUMENTO_NO_DESCARGADO: {
    title: 'Alguna foto no se pudo descargar de WhatsApp',
    how: 'Pide al asesor que la reenvíe.',
  },
  DOCUMENTO_NO_SOPORTADO: {
    title: 'Llegó un archivo que no es foto ni PDF',
    how: 'Pide al asesor la foto o el PDF del documento.',
  },
  ETAPA_NO_DISPONIBLE: { title: 'Un paso automático no está activo', how: 'Revisa la solicitud a mano.' },
  LECTURA_IA_OMITIDA: {
    title: 'Los datos no se leyeron con IA',
    how: 'Llena los datos a mano en el formulario.',
  },
  DATOS_FALTANTES_MENSAJE: {
    title: 'Datos que no venían en el mensaje',
    how: 'Si están en la foto del documento ya se tomaron de ahí; lo que siga faltando se completa en el formulario.',
  },
  DATOS_DUDOSOS_MENSAJE: {
    title: 'La IA no estaba segura de algunos datos',
    how: 'Compáralos con el mensaje del asesor y corrígelos en el formulario si están mal.',
  },
  DOCUMENTO_ILEGIBLE: {
    title: 'Alguna foto no se pudo leer',
    how: 'Mira la foto: si no se lee, pide otra al asesor.',
  },
  DOCUMENTO_NO_COINCIDE: {
    title: 'El número del mensaje no coincide con el del documento',
    how: 'Mira la foto y deja el número correcto en el formulario.',
  },
  COTIZANTE_NO_IDENTIFICADO: {
    title: 'No se supo cuál documento es el del cotizante',
    how: 'Mira las fotos y escribe sus datos en el formulario.',
  },
  PDF_INCOMPLETO: {
    title: 'El PDF unificado quedó incompleto',
    how: 'Adjunta en el formulario las fotos que faltan.',
  },
  VALIDACION_EXTERNA_NO_CONFIGURADA: {
    title: 'No se consultó ADRES ni RUAF',
    how: 'Esa consulta automática aún no está conectada. Si dudas de la EPS o del fondo, confírmalos en ADRES o RUAF.',
  },
  VALIDACION_EXTERNA_SIN_DOCUMENTO: {
    title: 'No se pudo consultar ADRES ni RUAF',
    how: 'Falta el documento del cotizante.',
  },
  RUAF_SIN_FECHA_EXPEDICION: {
    title: 'No se pudo consultar el fondo de pensiones en RUAF',
    how: 'No se leyó la fecha de expedición del documento. Confirma el fondo con el asesor.',
  },
  ADRES_SIN_AFILIACION: {
    title: 'ADRES no muestra una EPS activa',
    how: 'Confirma la EPS con el asesor.',
  },
  EPS_CORREGIDA_POR_ADRES: { title: 'La EPS se cambió por la que reporta ADRES', how: null },
  EPS_ADRES_FUERA_DE_CATALOGO: {
    title: 'ADRES reporta una EPS que no está en el sistema',
    how: 'Elige la EPS en el formulario.',
  },
  FONDO_PENSION_SIN_CONFIRMAR: {
    title: 'Fondo de pensiones sin confirmar: se propuso Colpensiones',
    how: 'Confirma el fondo con el asesor o en RUAF.',
  },
  DATOS_FALTANTES: {
    title: 'Faltan datos para crear el afiliado',
    how: 'Complétalos en el formulario.',
  },
  REINGRESO: {
    title: 'Es un reingreso',
    how: 'No se crea un afiliado: se reactiva el que ya existe con la fecha de ingreso del día del mensaje.',
  },
  DOCUMENTO_SUELTO: {
    title: 'Solo llegaron documentos, sin datos',
    how: 'El asesor mandó un archivo suelto (p. ej. un comprobante de pago) y nada más en un buen rato. Si no es una afiliación, recházala.',
  },
  DOCUMENTO_EN_EL_BORDE: {
    title: 'Un documento llegó entre dos afiliaciones',
    how: 'Se revisó en las dos y se quedó en la de su cédula. Confirma que los documentos sean de esta persona.',
  },
  AFILIACIONES_JUNTAS: {
    title: 'Venía mezclada con otras afiliaciones',
    how: 'El asesor reenvió varias afiliaciones juntas y llegaron mezcladas: se separó una solicitud por cada una. Revisa que el documento sea el de esta persona.',
  },
  DOCUMENTOS_DE_OTRA_AFILIACION: {
    title: 'Se quitaron documentos de otra afiliación',
    how: 'Eran de otra persona del mismo envío y quedaron en su propia solicitud.',
  },
  ASESOR_DEL_MENSAJE: {
    title: 'Asesor o fidelizador del mensaje',
    how: 'El mensaje trae la línea ASESOR: o FIDELIZADOR:, así que se usan esos y no el asesor del número que envió.',
  },
  ASESOR_NO_ENCONTRADO: {
    title: 'No se encontró el asesor del mensaje',
    how: 'Elige el asesor a mano en el formulario (o confirma el nombre con quien envió).',
  },
  FIDELIZADOR_NO_ENCONTRADO: {
    title: 'No se encontró el fidelizador del mensaje',
    how: 'Elige la fidelización y el asesor a mano en el formulario (o confirma el nombre con quien envió).',
  },
  ASESOR_POR_ELEGIR: {
    title: 'Falta elegir el asesor',
    how: 'El fidelizador del mensaje tiene varios asesores (o ninguno): elige el asesor en el formulario.',
  },
  ASESOR_NO_ES_DEL_FIDELIZADOR: {
    title: 'El asesor no es de ese fidelizador',
    how: 'Revisa la fidelización y el asesor en el formulario: el formulario solo deja elegir asesores del fidelizador.',
  },
  CAMBIO_PLAN: {
    title: 'Cambio de plan',
    how: 'Con el afiliado inactivo, «Completar datos y cambiar plan» abre su formulario con el plan nuevo y al guardar se cambia el plan. La activación se hace después en Afiliados.',
  },
  CAMBIO_PLAN_AFILIADO_ACTIVO: {
    title: 'El afiliado está activo',
    how: 'Inactívalo en Afiliados (Deshabilitar, motivo «Cambio de plan») y vuelve aquí: el plan solo se cambia con el afiliado inactivo.',
  },
  CAMBIO_PLAN_SIN_PLAN: {
    title: 'No se entendió el plan nuevo',
    how: 'Elige el plan nuevo en el formulario del cambio de plan (o confírmalo con el asesor).',
  },
  CAMBIO_PLAN_MISMO_PLAN: {
    title: 'El plan nuevo es el mismo que ya tiene',
    how: 'Confirma con el asesor qué plan quiere; si no hay cambio, rechaza la solicitud.',
  },
  CAMBIO_PLAN_COMPLETAR: {
    title: 'El plan nuevo pide datos que no tiene',
    how: 'Complétalos en el formulario del cambio de plan: los campos obligatorios quedan marcados en rojo.',
  },
  PLAN_ARL_8_DIAS: {
    title: 'Plan ARL de 8 días',
    how: 'No hay plan de 10 días: "ARL x 10 días" siempre va como el plan de 8 días del mismo nivel de riesgo.',
  },
  PLAN_ARL_DIAS_SIN_DEFINIR: {
    title: 'Elige el plan ARL de 8 días',
    how: 'El mensaje dice ARL por días pero no se pudo saber cuál: elige en el formulario el plan de 8 días con el nivel de riesgo correcto.',
  },
  REINGRESO_DETECTADO: {
    title: 'La cédula ya está registrada: es un reingreso',
    how: 'Aunque el mensaje no dice REINGRESO, se reactiva el afiliado que ya existe y se actualizan sus datos con lo que llegó. Revisa abajo qué cambia.',
  },
  REINGRESO_DATOS_FALTANTES: {
    title: 'Al plan le faltan datos',
    how: 'El cargo lo puedes escribir aquí abajo. EPS y riesgo ARL se completan después en Afiliados → Editar.',
  },
  REINGRESO_SIN_AFILIADO: {
    title: 'Dice REINGRESO pero no hay ningún afiliado con ese documento',
    how: 'Revisa el número con el asesor. Si es una persona nueva, créala con «Revisar y crear afiliado».',
  },
  REINGRESO_YA_ACTIVO: {
    title: 'Es un reingreso pero el afiliado ya está activo',
    how: 'No hay nada que reactivar: confirma con el asesor y rechaza la solicitud o edita el afiliado.',
  },
  REINGRESO_SIN_DOCUMENTO: {
    title: 'Dice REINGRESO pero no trae el número de documento',
    how: 'Pídele al asesor el documento y que lo reenvíe, o búscalo en Afiliados.',
  },
  AGRUPADORA_SIN_REGLAS: {
    title: 'La agrupadora la eliges tú',
    how: 'Aún no hay reglas automáticas: elige Gestión, CYA o Servirpro en el formulario.',
  },
  AGRUPADORA_SIN_COINCIDENCIA: {
    title: 'Ninguna regla de agrupadora aplica a esta persona',
    how: 'Elige la agrupadora en el formulario.',
  },
  AGRUPADORA_AMBIGUA: {
    title: 'Aplican reglas de varias agrupadoras',
    how: 'Elige la correcta en el formulario.',
  },
  WHATSAPP_INDICATIVO_NO_HABILITADO: {
    title: 'El número de la referencia es de un país no habilitado',
    how: 'Escribe el WhatsApp de certificados a mano, o habilita ese indicativo.',
  },
  CREACION_AUTOMATICA_RECHAZADA: {
    title: 'No se pudo crear el afiliado automáticamente',
    how: 'Lee el motivo y corrige en el formulario.',
  },
  CREACION_AUTOMATICA_INCOMPLETA: {
    title: 'No se creó automáticamente: faltan datos',
    how: 'Complétalos en el formulario.',
  },
};

/** Nombre y color de cada estado de solicitud (bandeja, Solicitudes WhatsApp). */
export const REQUEST_STATUS_LABELS: Record<AffiliationRequestStatus, string> = {
  RECIBIDA: 'Recibida',
  PROCESANDO: 'Procesando',
  PENDIENTE_REVISION: 'Por revisar',
  CREADA_AUTO: 'Creada automáticamente',
  CREADA: 'Creada',
  RECHAZADA: 'Rechazada',
  FALLIDA: 'Con error',
};

export const REQUEST_STATUS_CLASSES: Record<AffiliationRequestStatus, string> = {
  RECIBIDA: 'bg-gray-100 text-gray-700',
  PROCESANDO: 'bg-blue-100 text-blue-800',
  PENDIENTE_REVISION: 'bg-amber-100 text-amber-800',
  CREADA_AUTO: 'bg-emerald-100 text-emerald-800',
  CREADA: 'bg-emerald-100 text-emerald-800',
  RECHAZADA: 'bg-gray-200 text-gray-700',
  FALLIDA: 'bg-red-100 text-red-800',
};

export function noticeHelp(observation: AffiliationRequestObservation): NoticeHelp {
  return NOTICE_HELP[observation.code] ?? { title: observation.message, how: null };
}

/** Título legible de una novedad a partir de su código (para el historial). */
export function noticeTitleByCode(code: string): string {
  return NOTICE_HELP[code]?.title ?? code.replace(/_/g, ' ').toLowerCase();
}

export function isWarning(observation: AffiliationRequestObservation): boolean {
  return observation.severity !== 'info';
}

/** Nombre de cada campo tal como lo devuelve la lectura con IA, en español. */
const AI_FIELD_LABELS: Record<string, string> = {
  document_type: 'Tipo de documento',
  document_number: 'Documento',
  full_name: 'Nombre',
  plan: 'Plan',
  affiliate_type: 'Tipo de afiliado',
  eps: 'EPS',
  pension: 'Fondo de pensiones',
  compensation_box: 'Caja de compensación',
  arl_risk: 'Riesgo ARL',
  arl: 'Riesgo ARL',
  city: 'Ciudad',
  department: 'Ciudad',
  reference: 'Referencia',
  phone: 'Teléfono',
  email: 'Correo',
  address: 'Dirección',
  origin: 'Origen',
  origin_date: 'Fecha de origen',
  grouper: 'Agrupadora',
  occupation: 'Cargo',
};

/** "plan_id" y "plan" son el mismo campo: la IA a veces usa uno u otro. */
export function aiFieldLabel(field: string): string {
  const key = field.trim().toLowerCase().replace(/_id$/, '');
  return AI_FIELD_LABELS[key] ?? key.replace(/_/g, ' ');
}

export type FieldState = 'ok' | 'missing' | 'doubtful' | 'empty';

export interface ReviewRow {
  label: string;
  value: string;
  state: FieldState;
  /** De dónde salió el dato. */
  source: 'Foto' | 'Mensaje' | 'Sistema' | null;
}

export interface ReviewSummary {
  rows: ReviewRow[];
  /** Campos obligatorios vacíos. */
  missing: string[];
  /** Campos que la IA marcó como dudosos y que tienen valor. */
  doubtful: string[];
}

const SEX_LABELS: Record<string, string> = { MASCULINO: 'Hombre', FEMENINO: 'Mujer' };

/**
 * La tabla de datos del detalle: qué se leyó, de dónde salió y qué falta.
 * Los obligatorios son los mismos que exige la etapa de reglas del servidor
 * (rules.stage.ts), más la agrupadora, que pide el formulario.
 */
export function buildReviewSummary(d: AffiliationRequestDetail): ReviewSummary {
  const p = d.proposedData;
  const m = d.parsedData;
  const holder = d.documentsData?.holder ?? null;
  const planName = (d.planName ?? '').toUpperCase();
  const doubtfulLabels = new Set((m?.uncertainFields ?? []).map(aiFieldLabel));

  const fromDocument = (value: unknown, holderValue: unknown) =>
    value != null && value !== '' && holderValue != null && String(holderValue) === String(value);

  const holderSex = holder?.sex === 'M' ? 'MASCULINO' : holder?.sex === 'F' ? 'FEMENINO' : null;
  const documentNumber = p?.documentNumber ?? m?.documentNumber ?? holder?.documentNumber ?? null;
  const firstName = p?.firstName ?? holder?.firstNames ?? null;
  const lastName = p?.lastName ?? holder?.lastNames ?? null;
  const fullName = [firstName, lastName].filter(Boolean).join(' ') || p?.fullName || m?.fullName || null;
  const birthDate = p?.birthDate ?? holder?.birthDate ?? null;
  const gender = p?.gender ?? holderSex;
  const city = d.cityName ?? ([m?.cityText, m?.departmentText].filter(Boolean).join(', ') || null);

  type Spec = {
    label: string;
    value: string | number | null | undefined;
    required: boolean;
    /** Con valor pero sin código del catálogo (ciudad escrita que no se encontró). */
    unresolved?: boolean;
    source: ReviewRow['source'];
  };
  const specs: Spec[] = [
    {
      label: 'Documento',
      value: documentNumber ? [p?.documentType ?? m?.documentType ?? holder?.documentType, documentNumber].filter(Boolean).join(' ') : null,
      required: true,
      source: fromDocument(documentNumber, holder?.documentNumber) ? 'Foto' : 'Mensaje',
    },
    {
      label: 'Nombre',
      value: fullName,
      required: true,
      unresolved: !(firstName && lastName),
      source: holder && fromDocument(firstName, holder.firstNames) ? 'Foto' : 'Mensaje',
    },
    { label: 'Fecha de nacimiento', value: formatDay(birthDate), required: true, source: 'Foto' },
    {
      label: 'Fecha de expedición',
      value: formatDay(p?.documentExpDate ?? holder?.issueDate ?? null),
      required: false,
      source: 'Foto',
    },
    { label: 'Sexo', value: gender ? SEX_LABELS[gender] ?? gender : null, required: true, source: 'Foto' },
    { label: 'Plan', value: d.planName, required: true, source: 'Mensaje' },
    { label: 'Tipo de afiliado', value: capitalize(p?.affiliateType ?? m?.affiliateType), required: false, source: 'Mensaje' },
    { label: 'EPS', value: d.epsName, required: planName.includes('EPS'), source: 'Mensaje' },
    { label: 'Riesgo ARL', value: p?.arl ?? m?.arlRisk, required: planName.includes('ARL'), source: 'Mensaje' },
    { label: 'Fondo de pensiones', value: d.pensionName, required: false, source: 'Mensaje' },
    { label: 'Caja de compensación', value: d.compensationBoxName, required: false, source: 'Mensaje' },
    { label: 'Cargo', value: p?.occupation ?? m?.occupation, required: planName.includes('ARL'), source: 'Mensaje' },
    { label: 'Ciudad', value: city, required: true, unresolved: !p?.cityCode && !m?.cityCode, source: 'Mensaje' },
    { label: 'Referencia', value: p?.reference ?? m?.reference, required: false, source: 'Mensaje' },
    {
      label: 'WhatsApp certificados',
      value: p?.whatsappNumber ?? extractWhatsappNumber(p?.reference ?? m?.reference),
      required: false,
      source: 'Sistema',
    },
    { label: 'Teléfono', value: p?.phone ?? m?.phone, required: false, source: 'Mensaje' },
    { label: 'Correo', value: p?.email ?? m?.email, required: false, source: 'Mensaje' },
    { label: 'Dirección', value: p?.address ?? m?.address, required: false, source: 'Mensaje' },
    { label: 'Origen', value: d.originName, required: true, source: (m?.originId ? 'Mensaje' : 'Sistema') },
    { label: 'Fecha de origen', value: formatDay(p?.originDate ?? m?.originDate ?? null), required: false, source: 'Mensaje' },
    { label: 'Categoría', value: d.category, required: false, source: 'Sistema' },
    { label: 'Agrupadora', value: d.grouperName, required: true, source: (m?.grouperId ? 'Mensaje' : 'Sistema') },
  ];

  const missing: string[] = [];
  const doubtful: string[] = [];
  const rows = specs.map((spec): ReviewRow => {
    const hasValue = spec.value !== null && spec.value !== undefined && spec.value !== '';
    let state: FieldState = hasValue ? 'ok' : 'empty';
    if (spec.required && (!hasValue || spec.unresolved)) {
      state = 'missing';
      missing.push(spec.label);
    } else if (hasValue && doubtfulLabels.has(spec.label)) {
      state = 'doubtful';
      doubtful.push(spec.label);
    }
    return {
      label: spec.label,
      value: hasValue ? String(spec.value) : '—',
      state,
      source: hasValue ? spec.source : null,
    };
  });
  return { rows, missing, doubtful };
}

function formatDay(value: string | null | undefined): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
  return match ? `${match[3]}/${match[2]}/${match[1]}` : null;
}

function capitalize(value: string | null | undefined): string | null {
  return value ? value.charAt(0) + value.slice(1).toLowerCase() : null;
}

/** Por qué no se puede cambiar el plan todavía (afiliado activo). */
export const PLAN_CHANGE_ACTIVE_MESSAGE =
  'El afiliado está activo: primero inactívalo en Afiliados (Deshabilitar, motivo «Cambio de plan») y vuelve a intentar.';
