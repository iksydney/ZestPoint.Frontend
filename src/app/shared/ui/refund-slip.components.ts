import { ChangeDetectionStrategy, Component, ViewEncapsulation, computed, inject, input, output, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import qrcode from 'qrcode-generator';
import { RefundSlipDto } from '../../core/models/ops.model';
import { RECEIPT_CSS } from '../../core/receipt/receipt-render';
import { printSlip, slipHtml, slipLink, slipMessage, slipPng } from '../../core/receipt/refund-slip-render';

/** The slip of a refund as the customer gets it. Screen, print, picture and message are all made from the same rows (core/receipt/refund-slip-render.ts). */
@Component({
  selector: 'zp-slip-view',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `<div [innerHTML]="html()"></div>`,
  styles: [RECEIPT_CSS]
})
export class SlipViewComponent {
  private readonly sanitizer = inject(DomSanitizer);
  readonly slip = input.required<RefundSlipDto>();
  /** The reason typed at the till is shown only to the person who made the refund, on their screen: it is never printed, shared or on the public page. */
  readonly showReason = input(false);
  // slipHtml escapes every piece of text itself; it is trusted as it stands so the test ids on the rows are kept.
  protected readonly html = computed(() => this.sanitizer.bypassSecurityTrustHtml(slipHtml(this.slip(), this.showReason())));
}

/**
 * Every way a refund slip can reach the customer: print, the device's share sheet (as a picture), a picture to download, and, when the person may hold the slip's link, a WhatsApp, e-mail
 * or SMS message carrying it, the link itself and a QR code to scan. The link opens that one slip without signing in (`/rs/{token}`, see PublicRefundSlipPageComponent) and works for ever until
 * a manager switches it off. A person who may not hold the link (the server sends none) is told so plainly and still has Print, Share as a picture and Download. Nothing is sent to any outside
 * service from here: the QR code is drawn on the device and messages open the person's own apps.
 */
@Component({
    selector: 'zp-slip-share',
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="space-y-3 text-sm" data-testid="slip-share">
      <div class="flex flex-wrap gap-2">
        @if (showPrint()) { <button type="button" class="btn-primary touch-target" data-testid="slip-print" (click)="print()">Print</button> }
        @if (canShare) { <button type="button" class="btn-outline touch-target" data-testid="slip-share-sheet" [disabled]="busy()" (click)="share()">Share</button> }
        <button type="button" class="btn-outline touch-target" data-testid="slip-download" [disabled]="busy()" (click)="download()">Download</button>
      </div>

      @if (link(); as url) {
        <div class="flex flex-wrap gap-2">
          <a class="btn-outline touch-target" target="_blank" rel="noopener noreferrer" data-testid="slip-whatsapp" [href]="whatsapp()">WhatsApp</a>
          <a class="btn-outline touch-target" data-testid="slip-email" [href]="email()">E-mail</a>
          <a class="btn-outline touch-target" data-testid="slip-sms" [href]="sms()">SMS</a>
          <button type="button" class="btn-outline touch-target" data-testid="slip-copy" (click)="copy(url)">Copy link</button>
        </div>
        <div class="flex items-center gap-3 rounded-lg border border-ink/15 p-3">
          <div class="h-32 w-32 shrink-0 rounded bg-white p-1" data-testid="slip-qr" [attr.data-link]="url" [innerHTML]="qr()" role="img" aria-label="QR code of the slip link"></div>
          <p class="text-ink/80">The customer points their phone camera at this code to open the slip and keep it. The link works until a manager switches it off.</p>
        </div>
        @if (canSwitchOff()) {
          @if (confirming()) {
            <div class="rounded-lg border border-ink/15 p-3" role="group" aria-label="Switch the link off" data-testid="slip-switch-off-ask">
              <p>Anyone who holds this link will no longer be able to open the slip, for good. The slip can still be printed from here. Switch the link off?</p>
              <div class="mt-2 flex flex-wrap gap-2">
                <button type="button" class="btn-primary touch-target" data-testid="slip-switch-off-confirm" [disabled]="busy()" (click)="confirmed()">Yes, switch it off</button>
                <button type="button" class="btn-ghost touch-target" data-testid="slip-switch-off-cancel" (click)="confirming.set(false)">No, keep it</button>
              </div>
            </div>
          } @else {
            <button type="button" class="btn-outline touch-target" data-testid="slip-switch-off" (click)="confirming.set(true)">Switch the link off</button>
          }
        }
      } @else if (slip().linkSwitchedOff) {
        <p class="text-ink/80" data-testid="slip-no-link">The link to this slip was switched off by a manager, so nobody can open it online. It can still be printed, shared as a picture or downloaded.</p>
      } @else {
        <p class="text-ink/80" data-testid="slip-no-link">You are not given the web link of this slip: it is held by the person who served the bill, the person who took a payment on it, and supervisors and managers. You can print the slip, share it as a picture or download it.</p>
      }
      @if (note()) { <p role="status" data-testid="slip-share-note">{{ note() }}</p> }
    </div>
  `
})
export class SlipShareComponent {
  private readonly sanitizer = inject(DomSanitizer);

  readonly slip = input.required<RefundSlipDto>();
  readonly showPrint = input(true);
  /** A holder of the refund right (`pos.refund.process`) may switch the link off; the server decides again. */
  readonly canSwitchOff = input(false);
  /** The manager answered yes to switching the link off. */
  readonly switchOff = output<void>();

  protected readonly busy = signal(false);
  protected readonly note = signal<string | null>(null);
  protected readonly confirming = signal(false);
  protected readonly canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  protected readonly link = computed(() => { const t = this.slip().shareToken; return t ? slipLink(t) : null; });
  private readonly message = computed(() => slipMessage(this.slip(), this.link()));

  protected readonly whatsapp = computed(() => `https://wa.me/?text=${encodeURIComponent(this.message())}`);
  protected readonly sms = computed(() => this.sanitizer.bypassSecurityTrustUrl(`sms:?&body=${encodeURIComponent(this.message())}`));
  protected readonly email = computed(() => `mailto:?subject=${encodeURIComponent(`Your refund slip from ${this.slip().companyName}`)}&body=${encodeURIComponent(this.message())}`);

  /** Drawn on this device; the link goes nowhere else. */
  protected readonly qr = computed(() => {
    const url = this.link();
    if (!url) return '';
    const code = qrcode(0, 'M');
    code.addData(url);
    code.make();
    return this.sanitizer.bypassSecurityTrustHtml(code.createSvgTag({ scalable: true, margin: 2 }));
  });

  private fileName(): string { return `refund-slip-${this.slip().number}.png`; }

  protected print(): void { printSlip(this.slip()); }

  protected confirmed(): void {
    this.confirming.set(false);
    this.switchOff.emit();
  }

  protected async share(): Promise<void> {
    this.busy.set(true);
    this.note.set(null);
    try {
      const s = this.slip();
      const file = new File([await slipPng(s)], this.fileName(), { type: 'image/png' });
      const withFile: ShareData = { title: `Refund slip #${s.number}`, text: this.message(), files: [file] };
      if (navigator.canShare?.(withFile)) await navigator.share(withFile);
      else await navigator.share({ title: `Refund slip #${s.number}`, text: this.message(), url: this.link() ?? undefined });
    } catch (err) {
      if ((err as { name?: string }).name !== 'AbortError') this.note.set('This device could not open its share options. Use one of the other ways.');
    } finally { this.busy.set(false); }
  }

  protected async download(): Promise<void> {
    this.busy.set(true);
    this.note.set(null);
    try {
      const url = URL.createObjectURL(await slipPng(this.slip()));
      const a = document.createElement('a');
      a.href = url;
      a.download = this.fileName();
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      this.note.set('Saved as a picture.');
    } catch { this.note.set('The picture could not be made on this device.'); }
    finally { this.busy.set(false); }
  }

  protected async copy(url: string): Promise<void> {
    try { await navigator.clipboard.writeText(url); this.note.set('Link copied.'); }
    catch { this.note.set(`Copy this link: ${url}`); }
  }
}
