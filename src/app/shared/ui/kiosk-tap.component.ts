import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskService } from '../../core/services/kiosk.service';
import { ZpIconComponent } from './zp-icon.component';

/**
 * The "Tap to start" screen of a Price Checker that hides the other screens (owner's decisions, 2026-12-25). A browser goes full screen only from a touch, so this covers the page until
 * somebody touches it, and covers it again whenever full screen was left (Esc). It asks for nothing else and holds nothing: when the browser has no full screen, or refuses it, it is simply not shown
 * and the page works in its window (KioskService.needsTap).
 *
 * It sits below its host page's title (z-50 against the title's z-[60]) so the press-and-hold that brings the screens back stays reachable on it.
 */
@Component({
  selector: 'zp-kiosk-tap',
  imports: [ZpIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (kiosk.needsTap()) {
      <button type="button" class="app-focus fixed inset-0 z-50 flex min-h-[56px] w-full flex-col items-center justify-center gap-4 bg-canvas p-6 text-center text-ink" data-testid="kiosk-tap" (click)="start()">
        <span class="text-primary" aria-hidden="true"><zp-icon name="scan" [size]="88" /></span>
        <span class="text-5xl font-extrabold sm:text-7xl">Tap to start</span>
        <span class="max-w-xl text-xl text-ink/80 sm:text-2xl">Touch the screen and the Price Checker fills it.</span>
      </button>
    }
  `
})
export class KioskTapComponent {
  protected readonly kiosk = inject(KioskService);

  protected start(): void {
    void this.kiosk.enterFullScreen();
  }
}
