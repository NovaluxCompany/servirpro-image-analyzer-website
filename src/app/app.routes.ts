import { Routes } from '@angular/router';
import { Login } from './auth/login/login';
import { LoginGuardian } from '../app/core/guard/login-guard';
import { roleGuard } from './core/guard/role.guard';
import { redirectBackGuard } from './core/guard/redirect-back.guard';
import { LayoutComponent } from './core/components/layout/layout';

export const routes: Routes = [
    { path: '', pathMatch: 'full', component: Login },
    { path: 'login', component: Login },
    {
        path: '',
        component: LayoutComponent,
        canActivate: [LoginGuardian],
        children: [
            {
                path: 'transacciones',
                canActivate: [roleGuard],
                loadChildren: () => import('./modules/transactions/transactions.routes').then(m => m.routes)
            },
            {
                path: 'afiliados',
                canActivate: [roleGuard],
                loadChildren: () => import('./modules/affiliates/affiliates.routes').then(m => m.affiliatesRoutes)
            },
            {
                path: 'bandeja-whatsapp',
                canActivate: [roleGuard],
                loadChildren: () => import('./modules/whatsapp-inbox/whatsapp-inbox.routes').then(m => m.whatsappInboxRoutes)
            },
            {
                path: 'menu',
                canActivate: [roleGuard],
                loadChildren: () => import('./modules/menu/services/menu.routes').then(m => m.menuRoutes)
            },
            {
                path: 'roles',
                canActivate: [roleGuard],
                loadChildren: () => import('./modules/roles/roles.routes').then(m => m.rolesRoutes)
            },
            {
                path: 'periodos-facturacion',
                canActivate: [roleGuard],
                loadChildren: () => import('./modules/billing-periods/billing-periods.routes').then(m => m.billingPeriodsRoutes)
            },
            {
                path: 'desactivar-afiliados',
                canActivate: [roleGuard],
                loadChildren: () => import('./modules/deactivate-affiliates/deactivate-affiliates.routes').then(m => m.deactivateAffiliatesRoutes)
            },
            {
                path: 'actualizar-compania',
                canActivate: [roleGuard],
                loadChildren: () => import('./modules/update-company/update-company.routes').then(m => m.updateCompanyRoutes)
            },
            {
                path: 'incapacidades',
                canActivate: [roleGuard],
                loadChildren: () => import('./modules/incapacities/incapacities.routes').then(m => m.incapacitiesRoutes)
            },
            {
                path: 'metricas',
                canActivate: [roleGuard],
                loadChildren: () => import('./modules/metrics/metrics.routes').then(m => m.metricsRoutes)
            },
            {
                path: 'precios',
                canActivate: [roleGuard],
                loadChildren: () => import('./modules/prices/prices.routes').then(m => m.pricesRoutes)
            },
            {
                path: 'usuarios',
                canActivate: [roleGuard],
                loadChildren: () => import('./modules/users/users.routes').then(m => m.usersRoutes)
            }
        ]
    },
    { path: '**', canActivate: [redirectBackGuard], component: Login }
];
