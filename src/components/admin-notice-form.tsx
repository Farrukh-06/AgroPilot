"use client";
import { useRef } from "react";
import { ActionForm } from "@/components/form";
import { sendNotice } from "@/app/admin/user-actions";

const input = "app-control w-full rounded-lg border px-3 py-3 text-base outline-none transition focus:ring-2 focus:ring-primary/20";
const PHONE = "077 567 60 70";

/** Ready-made texts; the admin can change anything before sending. */
const TEMPLATES: { key: string; label: string; kind: "payment" | "warning" | "info"; title: string; body: string }[] = [
  { key: "trial", label: "Sınaq bitir", kind: "payment", title: "Pulsuz sınaq müddəti bitir",
    body: `Salam! AgroPilot-da pulsuz sınaq müddətiniz tezliklə bitir. Proqramdan istifadəyə davam etmək üçün abunə haqqını ödəyin. Məlumatlarınız qorunur.\n\nSualınız olsa, WhatsApp: ${PHONE}` },
  { key: "due", label: "Ödəniş vaxtı", kind: "payment", title: "Abunə ödənişinin vaxtı çatıb",
    body: `Salam! AgroPilot abunənizin ödəniş vaxtı çatıb. Zəhmət olmasa, ödənişi edin ki, iş dayanmasın.\n\nÖdəniş üçün WhatsApp: ${PHONE}` },
  { key: "late", label: "Ödəniş gecikib", kind: "warning", title: "Ödəniş gecikib",
    body: `Salam! AgroPilot abunə ödənişiniz gecikib. Xidmətin dayandırılmaması üçün ən qısa zamanda ödəniş edin. Məlumatlarınız silinmir.\n\nƏlaqə: ${PHONE}` },
  { key: "maint", label: "Texniki işlər", kind: "info", title: "Texniki işlər",
    body: "Salam! Bu gün axşam qısa müddətə texniki işlər aparılacaq. Bu vaxt proqram bir neçə dəqiqə açılmaya bilər. Anlayışınız üçün təşəkkür edirik." },
  { key: "new", label: "Yenilik", kind: "info", title: "AgroPilot-da yenilik",
    body: "Salam! AgroPilot-a yeni imkan əlavə olundu: …" },
];

export function NoticeForm({ businesses, preselect }: { businesses: { value: string; label: string }[]; preselect?: string }) {
  const form = useRef<HTMLDivElement>(null);
  const apply = (key: string) => {
    const t = TEMPLATES.find((x) => x.key === key);
    const root = form.current;
    if (!t || !root) return;
    (root.querySelector("[name=kind]") as HTMLSelectElement).value = t.kind;
    (root.querySelector("[name=title]") as HTMLInputElement).value = t.title;
    (root.querySelector("[name=body]") as HTMLTextAreaElement).value = t.body;
  };
  return (
    <div ref={form}>
      <div className="mb-4 flex flex-wrap gap-1.5" data-testid="notice-templates">
        <span className="mr-1 self-center text-xs text-neutral-500">Hazır mətn:</span>
        {TEMPLATES.map((t) => (
          <button key={t.key} type="button" onClick={() => apply(t.key)}
            className="rounded-full border border-neutral-300 px-3 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50">{t.label}</button>
        ))}
      </div>
      <ActionForm action={sendNotice} submitLabel="Göndər">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-sm font-medium text-neutral-700">Kimə</span>
            <select name="org" required defaultValue={preselect ?? ""} className={input}>
              <option value="" disabled>Biznesi seçin…</option>
              <option value="all">Bütün bizneslər</option>
              {businesses.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-neutral-700">Növ</span>
            <select name="kind" defaultValue="payment" className={input}>
              <option value="payment">Ödəniş</option>
              <option value="warning">Xəbərdarlıq</option>
              <option value="info">Məlumat</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-neutral-700">Göstərilsin (tarixə qədər)</span>
            <input name="expires" type="date" className={input} />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-sm font-medium text-neutral-700">Başlıq</span>
            <input name="title" required maxLength={120} className={input} />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-sm font-medium text-neutral-700">Mətn</span>
            <textarea name="body" required maxLength={2000} rows={6} className={input} />
          </label>
        </div>
      </ActionForm>
    </div>
  );
}
