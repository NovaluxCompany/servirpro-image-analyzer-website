import { AffiliationRequestEvent } from '../interfaces/affiliation-request.interface';
import { buildTimeline, formatDuration, summarizeTimeline } from './affiliation-request-timeline.util';

const event = (id: number, partial: Partial<AffiliationRequestEvent>, at: string): AffiliationRequestEvent => ({
  id,
  event: 'STAGE_COMPLETED',
  stage: null,
  attempt: null,
  durationMs: null,
  message: null,
  createdAt: at,
  ...partial,
});

describe('historial de la solicitud', () => {
  const events = [
    event(3, { stage: 'REGLAS', durationMs: 56, message: 'AGRUPADORA_AMBIGUA, DATOS_FALTANTES' }, '2026-12-08T21:16:16'),
    event(1, { event: 'CREATED' }, '2026-12-08T21:16:04'),
    event(2, { stage: 'MEDIOS', durationMs: 1400 }, '2026-12-08T21:16:06'),
    event(4, { event: 'STAGE_FAILED', stage: 'PDF', attempt: 2, durationMs: 4000, message: 'n8n respondió HTTP 500' }, '2026-12-09T08:00:00'),
  ];

  it('ordena, traduce las etapas y las novedades, y marca el cambio de día', () => {
    const items = buildTimeline(events);
    expect(items.map((item) => item.title)).toEqual([
      'Llegó la solicitud por WhatsApp',
      'Descarga de archivos',
      'Reglas de agrupadora',
      'Error en armado del PDF, se reintenta',
    ]);
    expect(items[1]).toMatchObject({ tone: 'success', meta: ['1,4 s'], dayLabel: null });
    expect(items[2]).toMatchObject({ tone: 'warning', detail: 'Novedades: Aplican reglas de varias agrupadoras · Faltan datos para crear el afiliado' });
    expect(items[3]).toMatchObject({ tone: 'warning', meta: ['Intento 2', '4 s'], dayLabel: '09/12/2026' });
    expect(items[0].dayLabel).toBe('08/12/2026');
  });

  it('resume cómo terminó', () => {
    expect(summarizeTimeline(events, 'PENDIENTE_REVISION')).toEqual({
      tone: 'warning',
      text: '2 etapas en 10 h 43 min · 1 reintento',
    });
    const failed = [...events, event(5, { event: 'FAILED', stage: 'PDF' }, '2026-12-09T08:01:00')];
    expect(summarizeTimeline(failed, 'FALLIDA')).toEqual({ tone: 'danger', text: 'Se detuvo en armado del PDF · 1 reintento' });
    expect(summarizeTimeline([], 'PROCESANDO')).toBeNull();
  });

  it('formatea duraciones', () => {
    expect(formatDuration(25)).toBe('25 ms');
    expect(formatDuration(65000)).toBe('1 min 5 s');
    expect(formatDuration(2 * 3600000 + 5 * 60000)).toBe('2 h 5 min');
    expect(formatDuration(null)).toBeNull();
  });
});
