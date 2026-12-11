import { describe, expect, it } from 'vitest';
import { AffiliationRequestDetail } from '../interfaces/affiliation-request.interface';
import { aiFieldLabel, buildReviewSummary, isWarning, noticeHelp } from './affiliation-request-review.util';

const base = (overrides: Partial<AffiliationRequestDetail> = {}): AffiliationRequestDetail =>
  ({
    id: 7,
    planName: 'EPS + ARL',
    epsName: null,
    pensionName: null,
    compensationBoxName: null,
    cityName: 'Bogotá',
    grouperName: null,
    category: 'ORDINARIO',
    parsedData: {
      documentType: null,
      documentNumber: null,
      fullName: null,
      planId: 1,
      affiliateType: 'DEPENDIENTE',
      epsId: null,
      pensionId: null,
      compensationBoxId: null,
      arlRisk: 1,
      occupation: 'Mensajero',
      cityText: 'Bogota',
      departmentText: null,
      cityCode: '11001',
      departmentCode: '11',
      reference: 'Juan 3001234567',
      phone: null,
      email: null,
      address: null,
      uncertainFields: ['affiliate_type', 'plan'],
    },
    documentsData: {
      files: [],
      beneficiaries: [],
      holder: {
        documentType: 'CC',
        documentNumber: '1020304050',
        firstNames: 'ANA MARÍA',
        lastNames: 'GÓMEZ RUIZ',
        birthDate: '1995-03-10',
        sex: 'F',
        issueDate: null,
        messageIds: [1, 2],
      },
    },
    proposedData: {
      documentType: 'CC',
      documentNumber: '1020304050',
      firstName: 'ANA MARÍA',
      lastName: 'GÓMEZ RUIZ',
      fullName: 'ANA MARÍA GÓMEZ RUIZ',
      birthDate: '1995-03-10',
      gender: 'FEMENINO',
      planId: 1,
      affiliateType: 'DEPENDIENTE',
      epsId: null,
      pensionId: null,
      compensationBoxId: null,
      arl: 1,
      cityCode: '11001',
      departmentCode: '11',
      reference: 'Juan 3001234567',
      phone: null,
      email: null,
      address: null,
      advisorId: 3,
      fidelizadorId: null,
      grouperId: null,
      companyId: null,
      originId: null,
    },
    ...overrides,
  }) as AffiliationRequestDetail;

describe('buildReviewSummary', () => {
  it('marca lo que falta, lo dudoso y de dónde salió cada dato (el caso de la solicitud real)', () => {
    const { rows, missing, doubtful } = buildReviewSummary(base());
    const row = (label: string) => rows.find((r) => r.label === label)!;

    // El documento no venía en el mensaje, pero se tomó de la cédula: no falta.
    expect(row('Documento')).toMatchObject({ value: 'CC 1020304050', state: 'ok', source: 'Foto' });
    expect(row('Nombre')).toMatchObject({ value: 'ANA MARÍA GÓMEZ RUIZ', state: 'ok', source: 'Foto' });
    expect(row('Fecha de nacimiento').value).toBe('10/03/1995');
    expect(row('Sexo').value).toBe('Mujer');
    // El plan trae EPS y no se identificó cuál: falta.
    expect(row('EPS')).toMatchObject({ value: '—', state: 'missing' });
    // La agrupadora la pide el formulario.
    expect(row('Agrupadora').state).toBe('missing');
    expect(missing).toEqual(['EPS', 'Origen', 'Agrupadora']);
    // La IA dudó del plan y del tipo: con valor, se marcan para revisar.
    expect(row('Plan')).toMatchObject({ value: 'EPS + ARL', state: 'doubtful' });
    expect(row('Tipo de afiliado')).toMatchObject({ value: 'Dependiente', state: 'doubtful' });
    expect(doubtful).toEqual(['Plan', 'Tipo de afiliado']);
    // Lo opcional vacío no es una falta.
    expect(row('Correo')).toMatchObject({ value: '—', state: 'empty', source: null });
  });

  it('el cargo solo es obligatorio si el plan trae ARL', () => {
    const missingFor = (planName: string) => {
      const d = base({ planName, grouperName: 'Gestión', originName: 'Referido' });
      d.parsedData!.occupation = null;
      return buildReviewSummary(d).missing;
    };
    expect(missingFor('ARL')).toContain('Cargo');
    expect(missingFor('EPS')).not.toContain('Cargo');
  });

  it('la EPS y el riesgo ARL solo son obligatorios si el plan los trae', () => {
    const { missing } = buildReviewSummary(base({ planName: 'ARL', grouperName: 'Gestión', originName: 'Referido' }));
    expect(missing).toEqual([]);
  });

  it('una ciudad escrita que no se encontró en el catálogo cuenta como faltante', () => {
    const d = base({ cityName: null });
    d.proposedData!.cityCode = null;
    d.parsedData!.cityCode = null;
    d.parsedData!.cityText = 'Bogta';
    const row = buildReviewSummary(d).rows.find((r) => r.label === 'Ciudad')!;
    expect(row).toMatchObject({ value: 'Bogta', state: 'missing' });
  });

  it('origen, fecha de origen y agrupadora escritos por el asesor salen como "Mensaje"', () => {
    const d = base({ originName: 'Meta', grouperName: 'Gestión' });
    d.parsedData!.originId = 1;
    d.parsedData!.originDate = '2026-12-05';
    d.parsedData!.grouperId = 3;
    const row = (label: string) => buildReviewSummary(d).rows.find((r) => r.label === label)!;
    expect(row('Origen')).toMatchObject({ value: 'Meta', state: 'ok', source: 'Mensaje' });
    expect(row('Fecha de origen')).toMatchObject({ value: '05/12/2026', source: 'Mensaje' });
    expect(row('Agrupadora')).toMatchObject({ value: 'Gestión', source: 'Mensaje' });
  });

  it('muestra la fecha de expedición de la foto y el WhatsApp de certificados sacado de la referencia', () => {
    const d = base();
    d.documentsData!.holder!.issueDate = '2013-08-21';
    const row = (label: string) => buildReviewSummary(d).rows.find((r) => r.label === label)!;
    expect(row('Fecha de expedición')).toMatchObject({ value: '21/08/2013', source: 'Foto', state: 'ok' });
    expect(row('WhatsApp certificados')).toMatchObject({ value: '573001234567', state: 'ok' });
  });

  it('referencia sin celular: el WhatsApp de certificados queda vacío pero no bloquea', () => {
    const d = base();
    d.proposedData!.reference = 'Juan Pérez';
    const { rows, missing } = buildReviewSummary(d);
    expect(rows.find((r) => r.label === 'WhatsApp certificados')!.value).toBe('—');
    expect(missing).not.toContain('WhatsApp certificados');
  });

  it('sin lectura (falló antes) todo lo obligatorio queda como faltante', () => {
    const { missing } = buildReviewSummary(
      base({ parsedData: null, documentsData: null, proposedData: null, planName: null, cityName: null }),
    );
    expect(missing).toEqual(['Documento', 'Nombre', 'Fecha de nacimiento', 'Sexo', 'Plan', 'Ciudad', 'Origen', 'Agrupadora']);
  });
});

describe('novedades', () => {
  it('cada código conocido tiene título y qué hacer; uno desconocido muestra su mensaje', () => {
    expect(noticeHelp({ code: 'AGRUPADORA_SIN_REGLAS', message: 'x', stage: 'REGLAS', at: '' })).toEqual({
      title: 'La agrupadora la eliges tú',
      how: expect.stringContaining('Gestión, CYA o Servirpro'),
    });
    expect(noticeHelp({ code: 'OTRO', message: 'Algo pasó', stage: null, at: '' })).toEqual({
      title: 'Algo pasó',
      how: null,
    });
  });

  it('sin severidad cuenta como pendiente; info no', () => {
    expect(isWarning({ code: 'X', message: '', stage: null, at: '' })).toBe(true);
    expect(isWarning({ code: 'X', message: '', stage: null, at: '', severity: 'info' })).toBe(false);
  });

  it('traduce los nombres de campo de la IA, con o sin _id', () => {
    expect(['affiliate_type', 'plan', 'plan_id', 'eps_id', 'arl_risk'].map(aiFieldLabel)).toEqual([
      'Tipo de afiliado',
      'Plan',
      'Plan',
      'EPS',
      'Riesgo ARL',
    ]);
  });
});
