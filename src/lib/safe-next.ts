/** Post-sign-in destinations allowed in ?next= (no open redirects): invitation links and the admin pages. */
const ALLOWED = /^(\/invite\/[a-f0-9]{64}|\/admin|\/admin\/invites|\/admin\/billing(\/[0-9a-f-]{36})?)$/;
export const isSafeNext = (v: string) => ALLOWED.test(v);
export function safeNext(v: unknown): string | null {
  return typeof v === "string" && ALLOWED.test(v) ? v : null;
}
