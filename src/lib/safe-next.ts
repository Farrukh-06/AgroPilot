/** Only invitation links and the admin page may be used as a post-sign-in destination (no open redirects). */
export function safeNext(v: unknown): string | null {
  return typeof v === "string" && (/^\/invite\/[a-f0-9]{64}$/.test(v) || v === "/admin") ? v : null;
}
