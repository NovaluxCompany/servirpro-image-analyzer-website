import { Routes } from '@angular/router';
import { LoginGuardian } from '../../core/guard/login-guard';
import { roleGuard } from '../../core/guard/role.guard';
import { AffiliatesListComponent } from './pages/affiliates-list/affiliates-list';
import { DocumentUploadsListComponent } from './pages/document-uploads-list/document-uploads-list';
import { DocumentUploadDetailComponent } from './pages/document-upload-detail/document-upload-detail';
import { AffiliationRequestsListComponent } from './pages/affiliation-requests-list/affiliation-requests-list';
import { WhatsappConnectionComponent } from './pages/whatsapp-connection/whatsapp-connection';

export const affiliatesRoutes: Routes = [
  {
    path: '',
    component: AffiliatesListComponent,
    canActivate: [LoginGuardian, roleGuard]
  },
  {
    path: 'cargue-documentos',
    component: DocumentUploadsListComponent,
    canActivate: [LoginGuardian, roleGuard]
  },
  {
    path: 'cargue-documentos/:id',
    component: DocumentUploadDetailComponent,
    canActivate: [LoginGuardian, roleGuard]
  },
  {
    path: 'solicitudes-whatsapp',
    component: AffiliationRequestsListComponent,
    canActivate: [LoginGuardian, roleGuard]
  },
  {
    path: 'conexion-whatsapp',
    component: WhatsappConnectionComponent,
    canActivate: [LoginGuardian, roleGuard]
  },
];

/**
 * Espeja DOCUMENT_UPLOADS_MENU_PATH del backend
 * (document-uploads.controller.ts), usada por @RequirePermission ahí.
 */
export const DOCUMENT_UPLOADS_MENU_PATH = '/afiliados/cargue-documentos';

/**
 * Espeja AFFILIATION_REQUESTS_MENU_PATH del backend
 * (affiliation-request-review.controller.ts), usada por @RequirePermission ahí.
 */
export const AFFILIATION_REQUESTS_MENU_PATH = '/afiliados/solicitudes-whatsapp';

/**
 * Espeja WHATSAPP_CONNECTION_MENU_PATH del backend
 * (whatsapp-connection.controller.ts), usada por @RequirePermission ahí.
 */
export const WHATSAPP_CONNECTION_MENU_PATH = '/afiliados/conexion-whatsapp';
