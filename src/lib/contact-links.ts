/** Azerbaijani mobile numbers in any common form (050 123 45 67, +994 50…, 994…) → 994XXXXXXXXX, else null. */
export function normalizeAzPhone(phone: string | null | undefined): string | null {
  const d = String(phone ?? "").replace(/\D/g, "");
  if (/^994\d{9}$/.test(d)) return d;
  if (/^0\d{9}$/.test(d)) return `994${d.slice(1)}`;
  if (/^\d{9}$/.test(d)) return `994${d}`;
  return null;
}

/** wa.me link with a ready-to-send debt reminder (opens WhatsApp on the phone / WhatsApp Web). */
export function whatsappReminder(opts: { phone: string | null | undefined; name: string; amount: string; business: string; dueText?: string }): string | null {
  const num = normalizeAzPhone(opts.phone);
  if (!num) return null;
  const text =
    `Salam, ${opts.name}! ${opts.business} olaraq xatırlatmaq istəyirik ki, sizin ${opts.amount} məbləğində ödənilməmiş borcunuz var` +
    `${opts.dueText ? ` (son ödəniş tarixi: ${opts.dueText})` : ""}. ` +
    `Ödəniş və ya sual üçün bizimlə əlaqə saxlaya bilərsiniz. Təşəkkür edirik!`;
  return `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
}

export function telLink(phone: string | null | undefined): string | null {
  const num = normalizeAzPhone(phone);
  return num ? `tel:+${num}` : phone ? `tel:${String(phone).replace(/[^\d+]/g, "")}` : null;
}
