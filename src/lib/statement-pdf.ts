import path from "node:path";
import PDFDocument from "pdfkit";
import { formatMoney } from "@/i18n";
import type { LedgerEntry, PartyKind } from "@/lib/debts";
import type { Row } from "@/lib/inventory-data";

/** Fonts with full Azerbaijani coverage (ə, ğ, ı, ş, ₼); shipped with the app (see next.config outputFileTracingIncludes). */
const FONT_DIR = path.join(process.cwd(), "assets", "fonts");
const REGULAR = path.join(FONT_DIR, "NotoSans-Regular.ttf");
const BOLD = path.join(FONT_DIR, "NotoSans-Bold.ttf");

const GREEN = "#166534";
const INK = "#111827";
const MUTED = "#6B7280";
const LINE = "#E5E7EB";
const ZEBRA = "#F9FAFB";
const RED = "#B91C1C";

export type StatementInput = {
  kind: PartyKind;
  org: { name: string; city?: string | null; phone?: string | null; email?: string | null };
  party: { name: string; phone?: string | null; address?: string | null };
  currency: string;
  today: string;
  outstanding: number;
  overdue: number;
  nextDue?: string | null;
  entries: LedgerEntry[];
  openDocs: Row[];
  docDate: string;
  docLabel: string;
};

const fmtDate = (iso?: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join(".") : "—");
const daysLate = (due: string | null | undefined, today: string) => (due && due < today ? Math.round((Date.parse(today) - Date.parse(due)) / 864e5) : 0);

type Col = { label: string; width: number; align?: "left" | "right" };

export function buildStatementPdf(d: StatementInput): Promise<Buffer> {
  const money = (n: number) => formatMoney(n, "az", d.currency);
  const customer = d.kind === "customer";
  const doc = new PDFDocument({
    size: "A4", margins: { top: 40, bottom: 50, left: 40, right: 40 }, bufferPages: true, font: REGULAR,
    info: { Title: `Hesab çıxarışı — ${d.party.name}`, Author: d.org.name, Creator: "AgroPilot" },
  });
  doc.registerFont("r", REGULAR);
  doc.registerFont("b", BOLD);
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const L = doc.page.margins.left;
  const W = doc.page.width - L - doc.page.margins.right;
  const bottom = () => doc.page.height - doc.page.margins.bottom - 10;

  /* ---------- header ---------- */
  const top = doc.y;
  doc.font("b").fontSize(16).fillColor(INK).text(d.org.name, L, top, { width: W * 0.6 });
  const contact = [d.org.city, d.org.phone, d.org.email].filter(Boolean).join("  ·  ");
  if (contact) doc.font("r").fontSize(9).fillColor(MUTED).text(contact, L, doc.y + 2, { width: W * 0.6 });
  const leftBottom = doc.y;
  doc.font("b").fontSize(14).fillColor(GREEN).text("HESAB ÇIXARIŞI", L, top, { width: W, align: "right" });
  doc.font("r").fontSize(9).fillColor(MUTED).text(`Tarix: ${fmtDate(d.today)}`, L, doc.y + 2, { width: W, align: "right" });
  doc.y = Math.max(leftBottom, doc.y) + 10;
  doc.moveTo(L, doc.y).lineTo(L + W, doc.y).lineWidth(1.5).strokeColor(GREEN).stroke();
  doc.y += 14;

  /* ---------- party ---------- */
  doc.font("r").fontSize(9).fillColor(MUTED).text(customer ? "MÜŞTƏRİ" : "TƏCHİZATÇI", L, doc.y);
  doc.font("b").fontSize(13).fillColor(INK).text(d.party.name, L, doc.y + 1, { width: W });
  const partyLine = [d.party.phone, d.party.address].filter(Boolean).join("  ·  ");
  if (partyLine) doc.font("r").fontSize(9).fillColor(MUTED).text(partyLine, L, doc.y + 1, { width: W });
  doc.y += 14;

  /* ---------- summary boxes ---------- */
  const boxes = [
    { label: customer ? "Ödənilməli məbləğ" : "Bizim borcumuz", value: money(d.outstanding), color: d.outstanding > 0 ? INK : GREEN },
    { label: "Vaxtı keçmiş", value: money(d.overdue), color: d.overdue > 0 ? RED : INK },
    { label: "Növbəti ödəniş tarixi", value: d.outstanding > 0 ? fmtDate(d.nextDue) : "—", color: INK },
  ];
  const gap = 10;
  const bw = (W - gap * 2) / 3;
  const by = doc.y;
  boxes.forEach((b, i) => {
    const x = L + i * (bw + gap);
    doc.roundedRect(x, by, bw, 50, 6).lineWidth(1).strokeColor(LINE).fillAndStroke(i === 0 ? "#F0FDF4" : "#FFFFFF", i === 0 ? "#BBF7D0" : LINE);
    doc.font("r").fontSize(8.5).fillColor(MUTED).text(b.label, x + 10, by + 9, { width: bw - 20 });
    doc.font("b").fontSize(14).fillColor(b.color).text(b.value, x + 10, by + 24, { width: bw - 20 });
  });
  doc.y = by + 50 + 20;

  /* ---------- tables ---------- */
  const rowH = 18;
  function header(cols: Col[]) {
    const y = doc.y;
    doc.rect(L, y, W, rowH + 2).fill(GREEN);
    let x = L;
    for (const c of cols) {
      doc.font("b").fontSize(8.5).fillColor("#FFFFFF").text(c.label, x + 5, y + 5, { width: c.width - 10, align: c.align ?? "left", lineBreak: false });
      x += c.width;
    }
    doc.y = y + rowH + 2;
  }
  function section(title: string, note?: string) {
    if (doc.y + 70 > bottom()) doc.addPage();
    doc.font("b").fontSize(11).fillColor(INK).text(title, L, doc.y);
    if (note) doc.font("r").fontSize(8.5).fillColor(MUTED).text(note, L, doc.y + 1, { width: W });
    doc.y += 6;
  }
  function table(cols: Col[], rows: { cells: string[]; color?: (string | undefined)[] }[], total?: string[]) {
    header(cols);
    rows.forEach((r, i) => {
      if (doc.y + rowH > bottom()) { doc.addPage(); header(cols); }
      const y = doc.y;
      if (i % 2 === 1) doc.rect(L, y, W, rowH).fill(ZEBRA);
      let x = L;
      cols.forEach((c, j) => {
        doc.font("r").fontSize(8.5).fillColor(r.color?.[j] ?? INK)
          .text(r.cells[j] ?? "", x + 5, y + 5, { width: c.width - 10, height: rowH - 6, align: c.align ?? "left", lineBreak: false, ellipsis: true });
        x += c.width;
      });
      doc.y = y + rowH;
    });
    if (total) {
      if (doc.y + rowH + 4 > bottom()) { doc.addPage(); header(cols); }
      const y = doc.y;
      doc.moveTo(L, y).lineTo(L + W, y).lineWidth(1).strokeColor(GREEN).stroke();
      let x = L;
      cols.forEach((c, j) => {
        doc.font("b").fontSize(8.5).fillColor(INK).text(total[j] ?? "", x + 5, y + 6, { width: c.width - 10, align: c.align ?? "left", lineBreak: false });
        x += c.width;
      });
      doc.y = y + rowH + 4;
    }
    doc.y += 14;
  }

  // Open debts first: that is what the reader has to pay.
  if (d.openDocs.length) {
    section(customer ? "Ödənilməmiş borclar" : "Ödənilməmiş alışlar", "Ödənişlər ən köhnə borcdan başlayaraq silinir.");
    const oc: Col[] = [
      { label: "Növ", width: 95 }, { label: "Tarix", width: 70 }, { label: "Son ödəniş", width: 70 },
      { label: "Məbləğ", width: 80, align: "right" }, { label: "Ödənilib", width: 70, align: "right" },
      { label: "Qalıq", width: 80, align: "right" }, { label: "Gecikmə", width: W - 465, align: "right" },
    ];
    let sumT = 0, sumP = 0, sumO = 0;
    const rows = d.openDocs.map((x) => {
      const late = daysLate(x.due_date, d.today);
      sumT += Number(x.total_amount) || 0; sumP += Number(x.paid_amount) || 0; sumO += Number(x.outstanding_amount) || 0;
      return {
        cells: [x.is_opening ? "Əvvəlki borc" : d.docLabel, fmtDate(x[d.docDate]), fmtDate(x.due_date), money(Number(x.total_amount)), money(Number(x.paid_amount)), money(Number(x.outstanding_amount)), late ? `${late} gün` : ""],
        color: [undefined, undefined, late ? RED : undefined, undefined, undefined, undefined, late ? RED : undefined],
      };
    });
    table(oc, rows, ["Cəmi", "", "", money(sumT), money(sumP), money(sumO), ""]);
  }

  section("Əməliyyatlar", customer ? "Borc (+) — satış və ya əvvəlki borc; Ödəniş (−) — sizdən alınan ödəniş." : "Borc (+) — alış və ya əvvəlki borc; Ödəniş (−) — bizim etdiyimiz ödəniş.");
  const ec: Col[] = [
    { label: "Tarix", width: 70 }, { label: "Əməliyyat", width: W - 70 - 85 * 3 },
    { label: "Borc (+)", width: 85, align: "right" }, { label: "Ödəniş (−)", width: 85, align: "right" }, { label: "Qalıq", width: 85, align: "right" },
  ];
  const debit = d.entries.reduce((a, x) => a + x.debit, 0);
  const credit = d.entries.reduce((a, x) => a + x.credit, 0);
  if (d.entries.length === 0) {
    doc.font("r").fontSize(9).fillColor(MUTED).text("Hələ əməliyyat yoxdur.", L, doc.y);
    doc.y += 14;
  } else {
    table(
      ec,
      d.entries.map((x) => ({
        cells: [fmtDate(x.date), x.label, x.debit ? money(x.debit) : "", x.credit ? money(x.credit) : "", money(x.balance)],
        color: [undefined, undefined, undefined, x.credit ? GREEN : undefined, undefined],
      })),
      ["Dövriyyə", "", money(debit), money(credit), money(d.outstanding)],
    );
  }

  /* ---------- closing note ---------- */
  if (doc.y + 50 > bottom()) doc.addPage();
  const note = customer
    ? d.outstanding > 0
      ? `Ödənilməli məbləğ: ${money(d.outstanding)}.${d.org.phone ? ` Sual və ya ödəniş üçün: ${d.org.phone}.` : ""} Təşəkkür edirik!`
      : "Borcunuz yoxdur. Təşəkkür edirik!"
    : `${d.party.name} qarşısında qalıq borcumuz: ${money(d.outstanding)}.`;
  doc.font("r").fontSize(9.5).fillColor(INK).text(note, L, doc.y, { width: W });

  /* ---------- footer on every page ---------- */
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const y = doc.page.height - 32;
    doc.page.margins.bottom = 0; // let the footer sit in the margin without adding a page
    doc.moveTo(L, y - 6).lineTo(L + W, y - 6).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.font("r").fontSize(7.5).fillColor(MUTED)
      .text(`${d.org.name} · ${d.party.name} · ${fmtDate(d.today)}`, L, y, { width: W * 0.6, lineBreak: false, height: 10, ellipsis: true })
      .text(`AgroPilot ilə hazırlanıb · Səhifə ${i - range.start + 1}/${range.count}`, L, y, { width: W, align: "right", lineBreak: false });
  }
  doc.end();
  return done;
}
