import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { PLATFORM_PERMISSIONS, ROLE_LABEL } from '../../core/models/support.model';
import { PlatformSecurityState } from '../../core/services/platform-security.services';
import { PlatformAuthService } from '../../core/services/subscription.services';
import { TourService } from '../../core/tour/tour.service';
import { ConfirmHostComponent, ToastHostComponent } from '../../shared/ui/feedback';
import { TourHostComponent } from '../../shared/ui/tour-host.component';
import { PlatformStepUpComponent } from './security/platform-step-up.component';

/** Frame for the platform interface: companies, plans, support, customers, people and operators. Deliberately plain and unthemed: it is not any company's brand. */
@Component({
    selector: 'zp-platform-shell',
    imports: [RouterOutlet, RouterLink, RouterLinkActive, ToastHostComponent, ConfirmHostComponent, TourHostComponent, PlatformStepUpComponent],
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
            @if (platform.can(perms.AUDIT_VIEW)) { <a routerLink="/platform/audit" routerLinkActive="bg-primary/10" class="btn-ghost text-sm" data-testid="nav-audit">Audit</a> }
            <a routerLink="/platform/guide" routerLinkActive="bg-primary/10" class="btn-ghost text-sm" data-testid="nav-guide">Guide</a>
          </nav>
        </div>
        <div class="flex flex-wrap items-center gap-3 text-sm">
          @if (screenTour(); as t) { <button type="button" class="btn-ghost text-sm" data-testid="platform-tour" [attr.aria-label]="'Take the tour: ' + t.title" (click)="startTour(t.key)">Tour of this screen</button> }
          <span><span data-testid="operator-name">{{ platform.session()?.displayName }}</span>
          <span class="ml-1 text-ink/60" data-testid="operator-role">({{ role() }})</span></span>
          <a routerLink="/platform/security" routerLinkActive="bg-primary/10" class="btn-ghost text-sm" data-testid="nav-security">Security</a>
          <button type="button" class="btn-outline text-sm" data-testid="platform-signout" (click)="signOut()">Sign out</button></div>
      </header>
      @if (banners().length > 0) {
        <div class="space-y-1 border-b border-warning/40 bg-warning/10 px-4 py-2 text-sm" role="status" data-testid="platform-banners">
          @for (b of banners(); track b.id) { <p [attr.data-testid]="'banner-' + b.id">{{ b.text }} <a [routerLink]="b.link" class="font-semibold underline" [attr.data-testid]="'banner-link-' + b.id">{{ b.linkText }}</a></p> }
        </div>
      }
      <main class="mx-auto max-w-6xl p-4 sm:p-6"><router-outlet /></main>
      <zp-toast-host /><zp-confirm-host /><zp-tour-host /><zp-platform-step-up />
    </div>
  `
})
export class PlatformShellComponent implements OnInit {
  protected readonly platform = inject(PlatformAuthService);
  protected readonly perms = PLATFORM_PERMISSIONS;
  private readonly security = inject(PlatformSecurityState);

  /**
   * What the operator should know about the server's sign-in as they work (operator security programme, design B14). The facts come from `GET security`: how the server is set, whether the first
   * operator's password is still in the server's settings, whether an operator has no second step yet (those two for an Administrator only: the server leaves them out for anyone else), and whether
   * this operator has none. A banner says what is so and where to put it right; none is shown while everything is in order.
   */
  protected readonly banners = computed<readonly { id: string; text: string; link: string; linkText: string }[]>(() => {
    const s = this.security.snapshot();
    if (!s) return [];
    const out: { id: string; text: string; link: string; linkText: string }[] = [];
    const admin = this.platform.can(PLATFORM_PERMISSIONS.OPERATORS_MANAGE);
    if (s.mode === 'relaxed' && s.factors.length === 0) out.push({ id: 'own-second-step', text: 'You have no second step yet: your password alone signs you in on this server.', link: '/platform/security', linkText: 'Add an authenticator app.' });
    if (admin && s.mode === 'relaxed') out.push({ id: 'relaxed', text: 'This server is set to relaxed: a second step is asked only of operators who have set one up. Strict is the safe setting once everyone has one.', link: '/platform/guide', linkText: 'Read about it in the guide.' });
    if (admin && s.noSecondStepYet && s.factors.length > 0) out.push({ id: 'others-second-step', text: 'At least one active operator has no second step yet.', link: '/platform/operators', linkText: 'See who, on the Operators screen.' });
    if (admin && s.bootstrapPasswordStillSet) out.push({ id: 'bootstrap-password', text: 'The first operator\'s password is still in the server\'s settings. It is not needed any more: ask the person who runs the server to remove the setting Platform__BootstrapPassword.', link: '/platform/guide', linkText: 'Read about it in the guide.' });
    // The two notes about the server's own settings for an Administrator, shown only when they are so: the address list only reports, and e-mail cannot be sent (so no link and no e-mailed code goes out).
    if (admin && s.allowListReportOnly) out.push({ id: 'allow-list-report-only', text: 'The list of addresses operators may sign in from only reports for now: a sign-in from an address that is not on it is written down and still allowed.', link: '/platform/security', linkText: 'See what this server does.' });
    if (admin && s.emailDelivers === false) out.push({ id: 'email-not-delivering', text: 'This server cannot send e-mail now, so reset links, activation links and e-mailed codes are not sent.', link: '/platform/email', linkText: 'See the E-mail screen.' });
    return out;
  });

  ngOnInit(): void { void this.security.load(); }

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
    inject(DestroyRef).onDestroy(() => { this.platform.onRemoteSignOut = null; sub.unsubscribe(); this.tour.leavePlatform(); this.security.clear(); });
  }

  protected startTour(key: string): void {
    this.tour.startPlatform(key, this.platform.session()?.id ?? null);
  }

  protected async signOut(): Promise<void> {
    await this.platform.logout();
    await this.router.navigate(['/platform/login']);
  }
}
