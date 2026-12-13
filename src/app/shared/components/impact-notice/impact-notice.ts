import { Component, input } from '@angular/core';

/**
 * Recuadro de advertencia "¿Qué pasa si…?" para los modales que desactivan,
 * desafilian o anulan algo: lista en lenguaje simple lo que la acción cambia
 * en el sistema (estado, marca de nuevo, métricas, certificados…), para que el
 * usuario lo sepa ANTES de confirmar.
 *
 * Mismo estilo que el aviso de "Aceptar pago" en Pagos incompletos.
 * Los ítems admiten HTML simple (<strong>), escrito por el sistema, nunca por
 * el usuario.
 */
@Component({
  selector: 'app-impact-notice',
  standalone: true,
  template: `
    <div class="p-3 border rounded-lg text-xs text-left"
      [class]="tone() === 'danger' ? 'bg-red-50 border-red-200 text-red-900' : 'bg-amber-50 border-amber-200 text-amber-900'">
      <p class="font-semibold mb-1.5 flex items-center gap-1.5">
        <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
            d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.07 16.5c-.77.833.192 2.5 1.732 2.5z" />
        </svg>
        {{ title() }}
      </p>
      <ul class="list-disc pl-5 space-y-1">
        @for (item of items(); track $index) {
          <li [innerHTML]="item"></li>
        }
      </ul>
    </div>
  `,
})
export class ImpactNoticeComponent {
  title = input<string>('¿Qué pasa al confirmar?');
  items = input<string[]>([]);
  tone = input<'warning' | 'danger'>('warning');
}
