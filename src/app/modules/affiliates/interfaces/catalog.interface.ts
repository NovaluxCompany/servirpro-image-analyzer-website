export interface CatalogItem {
  id: string;
  name: string;
}

export interface Plan extends CatalogItem {
  price?: number;
  description?: string;
  affiliateType?: 'DEPENDIENTE' | 'INDEPENDIENTE';
}

export interface Company extends CatalogItem {
  // Agrupadora a la que pertenece la empresa (companies.grouper_id).
  grouperId?: number | string;
}
export interface Grouper extends CatalogItem {}
export interface Advisor extends CatalogItem {}
export interface Fidelizador extends CatalogItem {}
export interface EpsItem extends CatalogItem {}
export interface Pension extends CatalogItem {}
export interface CompensationBox extends CatalogItem {}
export interface Branch extends CatalogItem {}

export interface Department {
  code: string;
  name: string;
}

export interface CityOption {
  id: number;
  departmentCode: string;
  departmentName: string;
  cityCode: string;
  cityName: string;
}

// Novedad / Sub-novedad del afiliado (affiliation-novelties).
export interface NoveltyOption {
  id: number;
  code: string;
  label: string;
}

export interface AffiliateCatalogs {
  plans: Plan[];
  companies: Company[];
  groupers: Grouper[];
  advisors: Advisor[];
  epsList: EpsItem[];
  pensions: Pension[];
  compensationBoxes: CompensationBox[];
  branches: Branch[];
}
