import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PLATFORM_PERMISSIONS } from '../../../core/models/support.model';
import { PlatformAuthService } from '../../../core/services/subscription.services';
import { ManualBlocksComponent } from '../../help/manual-blocks.component';
import { OPERATOR_GUIDE, OPERATOR_GUIDE_SUBTITLE, OPERATOR_GUIDE_TITLE } from './platform-guide.content';

/**
 * The operator guide (/platform/guide): the words in platform-guide.content.ts, drawn with the same block renderer as the company manual. It is open to every operator who is signed in to the
 * console; it holds no company's data and needs no right. The links to the E-mail screen and the Audit trail are shown only to someone who can open them.
 */
@Component({
  selector: 'zp-platform-guide',
  imports: [RouterLink, ManualBlocksComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4">
      <h1 class="text-2xl font-bold" data-testid="guide-title">{{ title }}</h1>
      <p class="text-sm text-ink/70" data-testid="guide-subtitle">{{ subtitle }}</p>
    </div>

    <nav class="app-card mb-4" aria-label="Contents of the operator guide" data-testid="guide-contents">
      <h2 class="text-lg font-semibold">Contents</h2>
      @for (c of chapters; track c.id) {
        <p class="mt-1 text-sm">{{ c.title }}: {{ c.summary }}</p>
        <ul class="mt-1 list-disc pl-6 text-sm">
          @for (s of c.sections; track s.id) { <li><a class="underline" routerLink="/platform/guide" [fragment]="s.id" [attr.data-testid]="'guide-toc-' + s.id">{{ s.title }}</a></li> }
        </ul>
      }
    </nav>

    @for (c of chapters; track c.id) {
      <article class="space-y-4" [attr.data-testid]="'guide-chapter-' + c.id" [attr.aria-labelledby]="'guide-chapter-title-' + c.id">
        <h2 class="text-xl font-bold" [id]="'guide-chapter-title-' + c.id">{{ c.title }}</h2>
        @if (c.id === 'email' && canOpenEmail()) {
          <p class="text-sm"><a routerLink="/platform/email" class="btn-outline inline-flex min-h-[2.75rem] items-center" data-testid="guide-open-email">Open the E-mail screen</a></p>
        }
        @if (c.id === 'security') {
          <p class="flex flex-wrap gap-2 text-sm">
            <a routerLink="/platform/security" class="btn-outline inline-flex min-h-[2.75rem] items-center" data-testid="guide-open-security">Open the Security screen</a>
            @if (canOpenAudit()) { <a routerLink="/platform/audit" class="btn-outline inline-flex min-h-[2.75rem] items-center" data-testid="guide-open-audit">Open the Audit trail</a> }
          </p>
        }
        @for (s of c.sections; track s.id) {
          <section class="app-card" [id]="s.id" [attr.data-testid]="'guide-section-' + s.id" [attr.aria-labelledby]="'guide-title-' + s.id">
            <h3 class="text-lg font-semibold" [id]="'guide-title-' + s.id">{{ s.title }}</h3>
            <zp-manual-blocks [blocks]="s.blocks" />
          </section>
        }
      </article>
    }
  `
})
export class PlatformGuideComponent {
  private readonly platform = inject(PlatformAuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly fragment = toSignal(this.route.fragment, { initialValue: this.route.snapshot.fragment });

  protected readonly title = OPERATOR_GUIDE_TITLE;
  protected readonly subtitle = OPERATOR_GUIDE_SUBTITLE;
  protected readonly chapters = OPERATOR_GUIDE;
  protected readonly canOpenEmail = computed(() => this.platform.can(PLATFORM_PERMISSIONS.EMAIL_VIEW));
  protected readonly canOpenAudit = computed(() => this.platform.can(PLATFORM_PERMISSIONS.AUDIT_VIEW));

  constructor() {
    // A link to a section (a contents entry, or an address with #section) scrolls to it once the page is drawn.
    effect(() => {
      const id = this.fragment();
      if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }), 50);
    });
  }
}
