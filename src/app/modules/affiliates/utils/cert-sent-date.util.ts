/**
 * "02/12/2026" para mostrar "Enviado - fecha" de un certificado. La fecha
 * llega del backend (último envío exitoso en Cargue de documentos) con
 * offset de Colombia; se formatea en hora de Bogotá para que no cambie de
 * día según el equipo.
 */
export function formatCertSentDate(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (isNaN(date.getTime())) return null;
  return date.toLocaleDateString('es-CO', {
    timeZone: 'America/Bogota',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}
