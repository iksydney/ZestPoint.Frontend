import { createHmac } from 'node:crypto';

/**
 * The codes of an authenticator app, made the way the server checks them (RFC 6238 over RFC 4226: HMAC-SHA1, 6 digits, 30-second steps; backend PlatformTotp.cs), so an end-to-end test can play the
 * part of the person's phone. The server accepts the steps T-1, T and T+1 and, for one authenticator, only a step LATER than the last one it accepted: a code cannot be used twice, even inside its window.
 * `TotpPhone` keeps that count for one secret, so a test asks it for "the next code" and never repeats one. It only ever holds the secret of a throw-away test operator.
 */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const PERIOD_SECONDS = 30;
export const WINDOW = 1;

/** The bytes of a Base32 text (no padding), the form the authenticator key is shown in. Spaces and lower case are ignored. */
export function base32Decode(text: string): Buffer {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of text.toUpperCase().replace(/[\s=-]/g, '')) {
    const at = ALPHABET.indexOf(ch);
    if (at < 0) throw new Error(`"${ch}" is not a Base32 character`);
    value = (value << 5) | at;
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  return Buffer.from(out);
}

/** The code for one counter value (a step). */
export function hotp(secret: Buffer, counter: number, digits = 6): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const hash = createHmac('sha1', secret).update(message).digest();
  const offset = hash[hash.length - 1]! & 0x0f;
  const binary = ((hash[offset]! & 0x7f) << 24) | (hash[offset + 1]! << 16) | (hash[offset + 2]! << 8) | hash[offset + 3]!;
  return String(binary % 10 ** digits).padStart(digits, '0');
}

export const stepAt = (epochMs: number): number => Math.floor(epochMs / 1000 / PERIOD_SECONDS);

/** The code at a moment (the app shows this one). */
export const totpAt = (secret: Buffer, epochMs: number): string => hotp(secret, stepAt(epochMs));

/** One authenticator app, as a test plays it. */
export class TotpPhone {
  private readonly key: Buffer;
  private last: number;

  constructor(readonly base32Secret: string, lastStep = 0, private readonly now: () => number = Date.now) {
    this.key = base32Decode(base32Secret);
    this.last = lastStep;
  }

  /** The last step this phone used (kept when a test hands the phone on to another process). */
  get lastStep(): number { return this.last; }

  /** The code the app shows now (not counted as used: for a test that wants a code the server must refuse as wrong, change a digit of it). */
  shown(): string { return totpAt(this.key, this.now()); }

  /**
   * A code the server will accept and has not yet seen from this phone: the first step later than the last one used, inside the window the server allows around its clock. When the window holds
   * none (the codes of this half-minute and the next have been used), it waits for the clock to move on, which is at most 30 seconds.
   */
  async next(): Promise<string> {
    for (;;) {
      const current = stepAt(this.now());
      const step = Math.max(this.last + 1, current - WINDOW);
      if (step <= current + WINDOW) {
        // A step in the future is accepted by the server, but not if the clock of this machine and the server's differ by more than a second or two: prefer the present when it is free.
        this.last = step;
        return hotp(this.key, step);
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  /** Six digits that are NOT the code of any step the server accepts now (the steps around its clock), for a test that must be told "That code is not right". */
  wrong(): string {
    const valid = new Set<string>();
    const current = stepAt(this.now());
    for (let step = current - WINDOW - 1; step <= current + WINDOW + 1; step++) valid.add(hotp(this.key, step));
    for (let n = 123456; ; n = (n * 7 + 13) % 1_000_000) {
      const text = String(n).padStart(6, '0');
      if (!valid.has(text)) return text;
    }
  }

  /** Marks a step as used, for a code that a test typed from `shown()` itself. */
  used(): void { this.last = Math.max(this.last, stepAt(this.now())); }
}
