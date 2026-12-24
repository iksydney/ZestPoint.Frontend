import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

/**
 * The ten recovery codes, shown ONCE (operator security programme, design B5). They are the way in when the phone with the authenticator app is lost, each works once, and the server keeps
 * only a keyed hash of them, so they cannot be shown again: the screen offers to copy them, save them as a file and print them, and the person must say they have stored them before going on.
 * The same screen serves the sign-in's own step and the Security screen's "Make new recovery codes".
 */
@Component({
  selector: 'zp-platform-recovery-codes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-3 text-sm" data-testid="recovery-codes">
      <p class="sys-alert sys-alert-warning" role="alert">Keep these ten recovery codes somewhere safe, away from your phone. They are shown <strong>only now</strong>. Each one works <strong>once</strong>, in place of the code from your authenticator app, if you ever lose your phone.</p>
      <ul class="grid grid-cols-2 gap-x-6 gap-y-1 rounded border border-ink/15 bg-panel p-3 font-mono text-base tracking-wider" aria-label="Your recovery codes">
        @for (c of codes(); track c) { <li data-testid="recovery-code">{{ c }}</li> }
      </ul>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn-outline text-sm" data-testid="recovery-copy" (click)="copy()">{{ copied() ? 'Copied' : 'Copy them' }}</button>
        <button type="button" class="btn-outline text-sm" data-testid="recovery-download" (click)="download()">Save as a file</button>
        <button type="button" class="btn-outline text-sm" data-testid="recovery-print" (click)="print()">Print them</button>
      </div>
      <label class="flex items-start gap-2"><input type="checkbox" class="mt-1" data-testid="recovery-stored" [checked]="stored()" (change)="stored.set($any($event.target).checked)" /> I have stored these codes somewhere safe.</label>
      <div class="flex justify-end">
        <button type="button" class="btn-primary" data-testid="recovery-continue" [disabled]="!stored() || busy()" (click)="acknowledged.emit()">{{ busy() ? 'Working...' : continueLabel() }}</button>
      </div>
    </div>
  `
})
export class PlatformRecoveryCodesComponent {
  readonly codes = input.required<readonly string[]>();
  readonly continueLabel = input('Continue');
  readonly busy = input(false);
  /** The person has said the codes are stored. */
  readonly acknowledged = output<void>();

  protected readonly stored = signal(false);
  protected readonly copied = signal(false);

  private text(): string {
    return ['ZestPoint platform: recovery codes', 'Each code works once. Keep this somewhere safe, away from your phone.', '', ...this.codes()].join('\n');
  }

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.codes().join('\n'));
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch { /* the clipboard may be closed to the page: the codes are still on screen to copy by hand */ }
  }

  protected download(): void {
    const url = URL.createObjectURL(new Blob([this.text()], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'zestpoint-platform-recovery-codes.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Printed from a hidden frame, so nothing of the screen reaches the paper but the codes. */
  protected print(): void {
    const esc = (t: string): string => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    frame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Recovery codes</title><style>body{font-family:system-ui,sans-serif;margin:16mm}h1{font-size:16pt}li{font:14pt monospace;letter-spacing:.1em;margin:2mm 0}</style></head><body><h1>ZestPoint platform: recovery codes</h1><p>Each code works once. Keep this paper somewhere safe, away from your phone.</p><ul>${this.codes().map((c) => `<li>${esc(c)}</li>`).join('')}</ul></body></html>`;
    frame.onload = () => {
      const win = frame.contentWindow;
      if (!win) { frame.remove(); return; }
      win.addEventListener('afterprint', () => setTimeout(() => frame.remove(), 500), { once: true });
      win.focus();
      win.print();
      setTimeout(() => frame.remove(), 120_000);
    };
    document.body.appendChild(frame);
  }
}
