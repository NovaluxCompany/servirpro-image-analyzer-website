import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AffiliateFormModalComponent, AffiliateFormPrefill } from './affiliate-form-modal';
import { AffiliateMembersService } from '../../services/affiliate-members.service';
import { ToastService } from '../../../../core/service/toast.service';
import { PermissionService } from '../../../../core/service/permission.service';

/**
 * El formulario abierto desde una solicitud de WhatsApp: llega lleno, no
 * pierde lo precargado por las dependencias entre campos (plan → EPS/ARL,
 * departamento → municipio, fidelizador → asesor) y se envía al endpoint de
 * la solicitud en vez de POST /affiliates.
 */
describe('AffiliateFormModalComponent con prefill', () => {
  const service = {
    getPlans: () =>
      of([
        { id: 1, name: 'EPS + ARL', affiliateType: 'DEPENDIENTE' },
        { id: 2, name: 'EPS + ARL + AFP + CCF', affiliateType: 'DEPENDIENTE' },
        { id: 3, name: 'EPS + ARL', affiliateType: 'INDEPENDIENTE' },
      ]),
    getCompanies: () => of([{ id: 1, name: 'EMPRESA GESTION' }]),
    getGroupers: () =>
      of([
        { id: 1, name: 'Gestión' },
        { id: 2, name: 'CYA' },
      ]),
    getFidelizadores: () => of([{ id: 7, name: 'Fidelizadora Uno' }]),
    getEpsList: () => of([{ id: 4, name: 'SURA' }]),
    getReferences: () => of([]),
    getPensions: () => of([{ id: 5, name: 'COLPENSIONES' }]),
    getCompensationBoxes: () => of([{ id: 6, name: 'COMFAMA' }]),
    getDepartments: () => of([{ code: '11', name: 'Bogotá, D.C.' }]),
    getBranchesDropdown: () => of([]),
    getOrigins: () => of([{ id: 9, code: 'WHATSAPP', label: 'WhatsApp' }]),
    getWhatsappCountryCodes: () => of([]),
    getCitiesByDepartment: vi.fn(() =>
      of([{ id: 1, departmentCode: '11', departmentName: 'Bogotá, D.C.', cityCode: '11001', cityName: 'Bogotá' }]),
    ),
    getAdvisors: vi.fn(() => of([{ id: 8, name: 'Asesora Uno' }])),
    checkDocumentExists: vi.fn(() => of({ exists: false, isActive: false })),
    createAffiliate: vi.fn(() => of({ id: 999 })),
    uploadDocuments: vi.fn(() => of({})),
  };

  const prefill: AffiliateFormPrefill = {
    documentType: 'CC',
    documentNumber: '1020304050',
    firstName: 'ANA MARÍA',
    lastName: 'GÓMEZ RUIZ',
    birthDate: '1995-03-10',
    gender: 'FEMENINO',
    phone: '3001234567',
    email: 'ana@correo.co',
    reference: 'Juan Pérez 3001234567',
    whatsappNumber: '573001234567',
    documentExpDate: '2013-08-21',
    departmentCode: '11',
    cityCode: '11001',
    planId: 1,
    epsId: 4,
    arl: 1,
    grouperId: 1,
    originId: 9,
    fidelizadorId: 7,
    advisorId: 8,
    attachedDocumentName: '1020304050.pdf',
  };

  function open(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(AffiliateFormModalComponent);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.componentRef.setInput('isVisible', true);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [AffiliateFormModalComponent],
      providers: [
        { provide: AffiliateMembersService, useValue: service },
        { provide: ToastService, useValue: { showSuccess: vi.fn(), showError: vi.fn(), showInfo: vi.fn(), showWarning: vi.fn() } },
        { provide: PermissionService, useValue: { can: () => true, check: () => true } },
      ],
    });
  });

  it('llena el formulario y conserva los campos dependientes', () => {
    const form = open({ prefill }).componentInstance.form;

    expect(form.get('documentNumber')?.value).toBe('1020304050');
    expect(form.get('firstName')?.value).toBe('ANA MARÍA');
    expect(form.get('gender')?.value).toBe('FEMENINO');
    expect(form.get('affiliateType')?.value).toBe('DEPENDIENTE');
    expect(form.get('planId')?.value).toBe('1');
    // El plan trae EPS y ARL: esos campos quedan habilitados y con su valor.
    expect(form.get('epsId')?.value).toBe('4');
    expect(form.get('arl')?.value).toBe(1);
    // Municipio: se cargan las ciudades del departamento y luego se elige.
    expect(form.get('departmentCode')?.value).toBe('11');
    expect(form.get('cityCode')?.value).toBe('11001');
    expect(form.get('municipality')?.value).toBe('Bogotá');
    // Asesor: se cargan los del fidelizador y luego se elige.
    expect(service.getAdvisors).toHaveBeenCalledWith(7);
    expect(form.get('fidelizadorId')?.value).toBe('7');
    expect(form.get('advisorId')?.value).toBe('8');
    expect(form.get('grouperId')?.value).toBe('1');
    expect(form.get('originId')?.value).toBe(9);
    // Certificados: el celular de la referencia, con el indicativo en su desplegable.
    expect(form.get('whatsappCountryCode')?.value).toBe('57');
    expect(form.get('whatsappNumber')?.value).toBe('3001234567');
    expect(form.get('documentExpDate')?.value).toBe('2013-08-21');
  });

  it('WhatsApp de otro país: con indicativo del desplegable se separa; sin él queda vacío', () => {
    const venezuela = open({ prefill: { ...prefill, whatsappNumber: '584121234567', whatsappCountryCode: '58' } })
      .componentInstance.form;
    expect(venezuela.get('whatsappCountryCode')?.value).toBe('58');
    expect(venezuela.get('whatsappNumber')?.value).toBe('4121234567');

    const spain = open({ prefill: { ...prefill, whatsappNumber: '34234234234', whatsappCountryCode: null } })
      .componentInstance.form;
    expect(spain.get('whatsappNumber')?.value).toBeFalsy();
  });

  it('sin fidelización en la solicitud: al elegirla se marca el asesor que envió', () => {
    const form = open({ prefill: { ...prefill, fidelizadorId: null } }).componentInstance.form;
    expect(form.get('fidelizadorId')?.value).toBeFalsy();
    expect(form.get('advisorId')?.value).toBeFalsy();

    form.get('fidelizadorId')?.setValue('7');

    expect(service.getAdvisors).toHaveBeenCalledWith('7');
    expect(form.get('advisorId')?.value).toBe('8');
  });

  it('no exige subir el PDF cuando la solicitud ya trae el suyo (agrupadora Gestión)', () => {
    const component = open({ prefill }).componentInstance;
    expect(component.isGestionGrouper).toBe(true);
    expect(component.isDocumentRequired).toBe(false);
    expect(component.form.get('documentFile')?.valid).toBe(true);
  });

  it('sin prefill, Gestión sigue exigiendo el PDF (comportamiento de siempre)', () => {
    const component = open({}).componentInstance;
    component.form.get('grouperId')?.setValue('1');
    expect(component.isDocumentRequired).toBe(true);
    expect(component.form.get('documentFile')?.valid).toBe(false);
  });

  it('envía con createFn en vez de POST /affiliates y avisa que guardó', () => {
    const createFn = vi.fn((_dto: any) => of({ id: 555 } as any));
    const fixture = open({ prefill, createFn });
    const component = fixture.componentInstance;
    const saved = vi.fn();
    component.saved.subscribe(saved);

    // Lo único que la solicitud no trae y el formulario exige.
    component.form.patchValue({ address: 'Calle 1 # 2-3' });
    expect(component.isSubmitDisabled).toBe(false);
    component.onSubmit();

    expect(service.createAffiliate).not.toHaveBeenCalled();
    expect(createFn).toHaveBeenCalledTimes(1);
    const dto = createFn.mock.calls[0][0];
    expect(dto.documentNumber).toBe('1020304050');
    expect(dto.cityCode).toBe('11001');
    expect(Number(dto.planId)).toBe(1);
    expect(Number(dto.advisorId)).toBe(8);
    expect(dto.whatsappNumber).toBe('573001234567');
    expect(dto.documentExpDate).toBe('2013-08-21');
    expect(saved).toHaveBeenCalledTimes(1);
  });
});
