import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { PLATFORM_PERMISSIONS, ROLE_LABEL } from '../../core/models/support.model';
import { PlatformAuthService } from '../../core/services/subscription.services';
import { TourService } from '../../core/tour/tour.service';
import { ConfirmHostComponent, ToastHostComponent } from '../../shared/ui/feedback';
import { TourHostComponent } from '../../shared/ui/tour-host.component';

/** Frame for the platform interface: companies, plans, support, customers, people and operators. Deliberately plain and unthemed: it is not any company's brand. */
@Component({
    selector: 'zp-platform-shell',
    imports: [RouterOutlet, RouterLink, RouterLinkActive, ToastHostComponent, ConfirmHostComponent, TourHostComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="min-h-screen bg-canvas text-ink">
      <header class="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 bg-panel px-4 py-2">
        <div class="flex flex-wrap items-center gap-4">
          <span class="font-bold" data-testid="platform-title">ZestPoint platform</span>
          <nav class="flex flex-wrap gap-1" aria-label="Platform">
            <a routerLink="/platform/overview" routerLinkActive="bg-primary/10" class="btn-ghost text-sm" data-testid="nav-overview">Overview</a>
            <a routerLink="/platform/tenants" routerLinkActive="bg-primary/10" class="btn-ghost text-sm" data-testid="nav-tenants">Companies</a>
            <a routerLink="/platform/plans" routerLinkActive="bg-primary/10" class="btn-ghost text-sm" data-testid="nav-plans">Plans</a>
            @if (platform.can(perms.TICKETS_VIEW)) { <a routerLink="/platform/support" routerLinkActive="bg-primary/10" class="btn-ghost text-sm" data-testid="nav-support">Support</a> }
            @if (platform.can(perms.TICKETS_VIEW)) { <a routerLink="/platform/status" routerLinkActive="bg-primary/10" class="btn-ghost text-sm" data-testid="nav-status">Status</a> }
            @if (platform.can(perms.CRM_VIEW)) { <a routerLink="/platform/customers" routerLinkActive="bg-primary/10" class="btn-ghost text-sm" data-testid="nav-customers">Customers</a> }
            @if (platform.can(perms.USERS_VIEW)) { <a routerLink="/platform/users" routerLinkActive="bg-primary/10" class="btn-ghost text-sm" data-testid="nav-users">People</a> }
            @if (platform.can(perms.EMAIL_VIEW)) { <a routerLink="/platform/email" routerLinkActive="bg-primary/10" class="btn-ghost text-sm" data-testid="nav-email">E-mail</a> }
            @if (platform.can(perms.OPERATORS_MANAGE)) { <a routerLink="/platform/operators" routerLinkActive="bg-primary/10" class="btn-ghost text-sm" data-testid="nav-operators">Operators</a> }
            <a routerLink="/platform/guide" routerLinkActive="bg-primary/10" class="btn-ghost text-sm" data-testid="nav-guide">Guide</a>
          </nav>
        </div>
        <div class="flex items-center gap-3 text-sm">
          @if (screenTour(); as t) { <button type="button" class="btn-ghost text-sm" data-testid="platform-tour" [attr.aria-label]="'Take the tour: ' + t.title" (click)="startTour(t.key)">Tour of this screen</button> }
          <span><span data-testid="operator-name">{{ platform.session()?.displayName }}</span>
          <span class="ml-1 text-ink/60" data-testid="operator-role">({{ role() }})</span></span>
          <button type="button" class="btn-outline text-sm" data-testid="platform-signout" (click)="signOut()">Sign out</button></div>
      </header>
      <main class="mx-auto max-w-6xl p-4 sm:p-6"><router-outlet /></main>
      <zp-toast-host /><zp-confirm-host /><zp-tour-host />
    </div>
  `
})
export class PlatformShellComponent {
  protected readonly platform = inject(PlatformAuthService);
  protected readonly perms = PLATFORM_PERMISSIONS;
  private readonly router = inject(Router);
  private readonly tour = inject(TourService);
  private readonly url = signal(this.router.url);
  /** The tour of the console screen on show, if it has one (the operator guide says where each is). */
  protected readonly screenTour = computed(() => this.tour.platformScreenTour(this.url()));

  protected role(): string {
    const r = this.platform.session()?.role;
    return r ? ROLE_LABEL[r] : '';
  }

  constructor() {
    // Signed out in another tab: this one has nothing left to show either.
    this.platform.onRemoteSignOut = () => void this.router.navigate(['/platform/login']);
    // A screen's tour starts by itself the first time an operator opens it; what they have seen is kept for their account on the server.
    const arrived = (): void => void this.tour.arrivedPlatform(this.url(), this.platform.session()?.id ?? null);
    const sub = this.router.events.subscribe((e) => { if (e instanceof NavigationEnd) { this.url.set(e.urlAfterRedirects); arrived(); } });
    arrived();
    inject(DestroyRef).onDestroy(() => { this.platform.onRemoteSignOut = null; sub.unsubscribe(); this.tour.leavePlatform(); });
  }

  protected startTour(key: string): void {
    this.tour.startPlatform(key, this.platform.session()?.id ?? null);
  }

  protected async signOut(): Promise<void> {
    await this.platform.logout();
    await this.router.navigate(['/platform/login']);
  }
}
