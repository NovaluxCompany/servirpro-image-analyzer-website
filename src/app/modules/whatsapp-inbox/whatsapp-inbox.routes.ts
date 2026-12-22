import { Routes } from '@angular/router';
import { LoginGuardian } from '../../core/guard/login-guard';
import { roleGuard } from '../../core/guard/role.guard';
import { WhatsappInboxComponent } from './pages/whatsapp-inbox/whatsapp-inbox';

/**
 * Espeja WHATSAPP_INBOX_MENU_PATH del backend (whatsapp-inbox.controller.ts),
 * usada por @RequirePermission ahí. Menú: 06-migration-whatsapp-inbox-menu.sql.
 */
export const WHATSAPP_INBOX_MENU_PATH = '/bandeja-whatsapp';

export const whatsappInboxRoutes: Routes = [
  {
    path: '',
    component: WhatsappInboxComponent,
    canActivate: [LoginGuardian, roleGuard],
  },
];
