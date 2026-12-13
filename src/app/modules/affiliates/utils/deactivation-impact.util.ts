import type { DeactivationCheck } from '../services/affiliate-members.service';

/**
 * Textos de las advertencias "¿Qué pasa si…?" de los modales que desactivan,
 * reactivan o desafilian afiliados. Viven juntos para que todas las pantallas
 * digan lo mismo y, si cambia una regla del backend, se corrija en un solo
 * lugar. Cada texto describe lo que el backend hace HOY:
 *
 * - Desactivar (AffiliatesService.toggleStatus): is_active=false, apaga
 *   email_sent y cert_* (los certificados quedan como no enviados), guarda
 *   motivo y observación en la afiliación y en log_affiliates.
 * - Métricas (metrics-sql.ts, countedAffiliation): una afiliación inactiva
 *   por "Desactivar" deja de contar en los gráficos 1-9 y sale en el gráfico
 *   10 (Inactivaciones); con motivo "No pagó" cuenta como retiro.
 * - Reactivar: fecha de ingreso = hoy, marca NUEVO (su siguiente pago entra
 *   como afiliado nuevo, no como mensualidad) y cuenta como reingreso.
 * - Desafiliar: el paso 1 solo registra la solicitud; al confirmarla
 *   (DisaffiliationsService.confirmRequests) se desactiva como arriba y
 *   cuenta como retiro.
 */

const REACTIVATION_NOTE =
  'Si después se <strong>vuelve a activar</strong>, queda como afiliado <strong>NUEVO</strong>: la fecha de ingreso pasa a ser la del día en que se reactive y su siguiente pago se registra como afiliado nuevo (valor de primer mes), no como mensualidad.';

export const DEACTIVATE_IMPACT: string[] = [
  'El afiliado queda <strong>inactivo</strong> y no podrá ser procesado hasta que se active de nuevo.',
  'Se borran las marcas de <strong>certificados enviados por WhatsApp</strong> y de <strong>correo enviado</strong>: al reactivarlo habrá que enviarlos otra vez.',
  'En <strong>Métricas</strong> deja de contar en los gráficos de afiliados y pasa al gráfico de <strong>Inactivaciones</strong>. Si el motivo es <strong>"No pagó"</strong>, cuenta como <strong>retiro</strong>.',
  REACTIVATION_NOTE,
  'Queda registrado en el historial del afiliado con el motivo y el usuario que lo desactivó.',
];

export const ACTIVATE_IMPACT: string[] = [
  'La <strong>fecha de ingreso</strong> y la de ingreso a WhatsApp se cambian a la <strong>fecha de hoy</strong>.',
  'Queda marcado como afiliado <strong>NUEVO</strong>: su siguiente pago se registra como afiliado nuevo (valor de primer mes), no como mensualidad.',
  'En <strong>Métricas</strong> cuenta como <strong>reingreso</strong> en el mes actual.',
  'Los certificados quedan como <strong>no enviados</strong>: hay que volver a enviarlos por WhatsApp.',
];

export const DISAFFILIATION_REQUEST_IMPACT: string[] = [
  'Por ahora solo se registra la <strong>solicitud</strong>: el afiliado sigue activo hasta que un usuario con permiso la confirme en <strong>Desactivar afiliados &gt; Desafiliar</strong>.',
  'Mientras la solicitud esté pendiente no se puede registrar otra para el mismo afiliado.',
  'Al confirmarse, el afiliado queda <strong>inactivo</strong>, se borran las marcas de certificados y correo enviados, y en <strong>Métricas</strong> cuenta como <strong>retiro</strong>.',
  REACTIVATION_NOTE,
];

export const CONFIRM_DISAFFILIATION_IMPACT: string[] = [
  'Los afiliados quedan <strong>inactivos</strong> y salen de esta lista.',
  'Se borran las marcas de <strong>certificados enviados por WhatsApp</strong> y de <strong>correo enviado</strong>.',
  'En <strong>Métricas</strong> cuentan como <strong>retiro</strong> y la solicitud queda como confirmada en el gráfico de Solicitudes de desafiliación.',
  'Sus pagos del mes <strong>no se anulan</strong>: si alguno pagó, revisa la transacción en Transacciones.',
  REACTIVATION_NOTE,
];

export const REJECT_DISAFFILIATION_IMPACT: string[] = [
  'El afiliado <strong>sigue activo</strong> y no cambia nada en su afiliación.',
  'La solicitud queda registrada como <strong>no desafiliada</strong> (se ve en el historial y en Métricas).',
  'Si más adelante se quiere desafiliar, hay que registrar una solicitud nueva.',
];

export const BULK_DEACTIVATE_IMPACT: string[] = [
  'Todos los afiliados incluidos quedan <strong>inactivos</strong> de una vez.',
  'Se borran sus marcas de <strong>certificados enviados</strong> y <strong>correo enviado</strong>.',
  'En <strong>Métricas</strong> la desactivación masiva cuenta como <strong>retiro</strong> de cada afiliado.',
  REACTIVATION_NOTE,
];

/** Aviso para el administrador que sigue pese a tener transacción activa. */
export function activeTransactionItems(check: DeactivationCheck | null | undefined, verb: string): string[] {
  if (!check?.hasActiveTransaction) return [];
  const money = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
  const date = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric' });
  const list = check.activeTransactions
    .map((t) => `#${t.id} del ${date.format(new Date(t.createdAt))} por ${money.format(t.amountPaid)}`)
    .join('; ');
  return [
    `Tiene <strong>${check.activeTransactions.length === 1 ? 'una transacción activa' : `${check.activeTransactions.length} transacciones activas`}</strong> este mes: ${list}.`,
    `Al ${verb}lo la transacción <strong>no se desactiva sola</strong>: el pago sigue contando en el recaudo y en Métricas. Revísala en Transacciones si corresponde.`,
    'Un asesor no puede hacer esta acción: solo un administrador.',
  ];
}
