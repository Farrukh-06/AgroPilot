"use client";
import { useMemo, useState } from "react";
import { ActionForm } from "@/components/form";
import { Field, Select, TextArea } from "@/components/ui";
import { useI18n } from "@/i18n/client";
import { INCOME_CATEGORIES } from "@/lib/income";
import {
  openingStock, stockOut, createPurchase, createSale, recordPayment, transferStock, adjustIn, createSupplier, createCustomer, createCostCenter, createExpense, createIncome,
} from "@/app/business-actions";

export type Opt = { value: string; label: string };
type Base = { orgId?: string; slug: string; today: string };
// The organization is resolved server-side from the slug; no organization id is ever sent.
const Hidden = ({ slug }: { orgId?: string; slug: string }) => <input type="hidden" name="slug" value={slug} />;
const cell = "w-full rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-green-600";

export function OpeningStockForm({ orgId, slug, today, products, warehouses }: Base & { products: Opt[]; warehouses: Opt[] }) {
  const { t } = useI18n();
  return (
    <ActionForm action={openingStock} submitLabel={t("common.save")} confirm={t("confirm.stock_op")}>
      <Hidden orgId={orgId} slug={slug} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label={t("common.product")} name="productId" required options={products} placeholder={t("common.select")} />
        <Select label={t("common.warehouse")} name="warehouseId" required options={warehouses} placeholder={t("common.select")} />
        <Field label={t("common.quantity")} name="qty" type="number" step="0.001" min="0" required />
        <Field label={t("inv.unit_cost")} name="unitCost" type="number" step="0.0001" min="0" required />
        <Field label={t("inv.batch_no")} name="batchNo" />
        <Field label={`${t("inv.expiry")} (${t("common.optional")})`} name="expiry" type="date" />
        <Field label={t("common.date")} name="date" type="date" required defaultValue={today} />
      </div>
    </ActionForm>
  );
}

export type BatchOpt = { id: string; productId: string; warehouseId: string; label: string };
export function StockOutForm({
  orgId, slug, today, products, warehouses, batches, costCenters, reasons = ["consumption", "write_off"],
}: Base & { products: Opt[]; warehouses: Opt[]; batches: BatchOpt[]; costCenters: Opt[]; reasons?: ("consumption" | "write_off")[] }) {
  const { t } = useI18n();
  const [product, setProduct] = useState("");
  const [warehouse, setWarehouse] = useState("");
  const batchOptions = useMemo(
    () => batches.filter((b) => b.productId === product && b.warehouseId === warehouse).map((b) => ({ value: b.id, label: b.label })),
    [batches, product, warehouse],
  );
  const sel = "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-green-600";
  return (
    <ActionForm action={stockOut} submitLabel={t("common.save")} confirm={t("confirm.stock_op")}>
      <Hidden orgId={orgId} slug={slug} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-neutral-700">{t("common.product")}</span>
          <select name="productId" required value={product} onChange={(e) => setProduct(e.target.value)} className={sel}>
            <option value="">{t("common.select")}</option>
            {products.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-neutral-700">{t("common.warehouse")}</span>
          <select name="warehouseId" required value={warehouse} onChange={(e) => setWarehouse(e.target.value)} className={sel}>
            <option value="">{t("common.select")}</option>
            {warehouses.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <Select label={t("inv.batch_optional")} name="batchId" options={batchOptions} placeholder="—" />
        <Field label={t("common.quantity")} name="qty" type="number" step="0.001" min="0" required />
        {reasons.length > 1 ? (
          <Select label={t("inv.reason")} name="reason" required options={reasons.map((r) => ({ value: r, label: t(`inv.reason.${r}`) }))} />
        ) : (
          <input type="hidden" name="reason" value={reasons[0]} />
        )}
        {reasons.includes("consumption") && <Select label={t("inv.cost_center")} name="costCenterId" options={costCenters} placeholder="—" />}
        <Field label={t("common.date")} name="date" type="date" required defaultValue={today} />
      </div>
      <TextArea label={t("common.notes")} name="notes" />
    </ActionForm>
  );
}

type Line = { id: number; product_id: string; warehouse_id: string; quantity: string; price: string; batch_no: string; expiry_date: string };
const emptyLine = (id: number): Line => ({ id, product_id: "", warehouse_id: "", quantity: "", price: "", batch_no: "", expiry_date: "" });

function ItemsEditor({
  mode, products, warehouses, lines, setLines, currency,
}: {
  mode: "purchase" | "sale"; products: Opt[]; warehouses: Opt[]; lines: Line[]; setLines: (l: Line[]) => void; currency: string;
}) {
  const { t, money } = useI18n();
  const upd = (id: number, patch: Partial<Line>) => setLines(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const total = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.price) || 0), 0);
  const payload = lines.map((l) =>
    mode === "purchase"
      ? { product_id: l.product_id, warehouse_id: l.warehouse_id, quantity: l.quantity, unit_cost: l.price, batch_no: l.batch_no, expiry_date: l.expiry_date }
      : { product_id: l.product_id, warehouse_id: l.warehouse_id, quantity: l.quantity, unit_price: l.price },
  );
  return (
    <div className="space-y-3">
      <input type="hidden" name="items" value={JSON.stringify(payload)} />
      <p className="text-sm font-medium text-neutral-700">{t("pur.items")}</p>
      {lines.map((l) => (
        <div key={l.id} className="grid gap-2 rounded-lg border border-neutral-200 p-3 sm:grid-cols-6">
          <select aria-label={t("common.product")} value={l.product_id} onChange={(e) => upd(l.id, { product_id: e.target.value })} className={`${cell} sm:col-span-2`} required>
            <option value="">{t("common.product")}…</option>
            {products.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <select aria-label={t("common.warehouse")} value={l.warehouse_id} onChange={(e) => upd(l.id, { warehouse_id: e.target.value })} className={`${cell} sm:col-span-2`} required>
            <option value="">{t("common.warehouse")}…</option>
            {warehouses.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <input aria-label={t("common.quantity")} placeholder={t("common.quantity")} type="number" step="0.001" min="0" value={l.quantity} onChange={(e) => upd(l.id, { quantity: e.target.value })} className={cell} required />
          <input aria-label={mode === "purchase" ? t("inv.unit_cost") : t("sale.unit_price")} placeholder={mode === "purchase" ? t("inv.unit_cost") : t("sale.unit_price")} type="number" step="0.0001" min="0" value={l.price} onChange={(e) => upd(l.id, { price: e.target.value })} className={cell} required />
          {mode === "purchase" && (
            <>
              <input aria-label={t("pur.batch")} placeholder={t("pur.batch")} value={l.batch_no} onChange={(e) => upd(l.id, { batch_no: e.target.value })} className={`${cell} sm:col-span-2`} />
              <input aria-label={t("inv.expiry")} title={t("inv.expiry")} type="date" value={l.expiry_date} onChange={(e) => upd(l.id, { expiry_date: e.target.value })} className={`${cell} sm:col-span-2`} />
            </>
          )}
          {lines.length > 1 && (
            <button type="button" onClick={() => setLines(lines.filter((x) => x.id !== l.id))} className="text-left text-sm text-red-600 hover:underline sm:col-span-2">
              {t("pur.remove_item")}
            </button>
          )}
        </div>
      ))}
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => setLines([...lines, emptyLine(Math.max(0, ...lines.map((x) => x.id)) + 1)])} className="text-sm font-medium text-green-700 hover:underline">
          + {t("pur.add_item")}
        </button>
        <p className="text-sm font-semibold">{t("common.total")}: {money(total, currency)}</p>
      </div>
    </div>
  );
}

export function PurchaseForm({ orgId, slug, today, suppliers, products, warehouses, currency }: Base & { suppliers: Opt[]; products: Opt[]; warehouses: Opt[]; currency: string }) {
  const { t } = useI18n();
  const [lines, setLines] = useState<Line[]>([emptyLine(1)]);
  if (suppliers.length === 0 || products.length === 0 || warehouses.length === 0)
    return <p className="text-sm text-neutral-500">{suppliers.length === 0 ? t("pur.no_suppliers") : products.length === 0 ? t("inv.no_products") : t("inv.no_warehouses")}</p>;
  return (
    <ActionForm action={createPurchase} submitLabel={t("common.save")} onSuccess={() => setLines([emptyLine(1)])}>
      <Hidden orgId={orgId} slug={slug} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label={t("pur.supplier")} name="supplierId" required options={suppliers} placeholder={t("common.select")} />
        <Field label={t("common.date")} name="date" type="date" required defaultValue={today} />
        <Field label={`${t("pur.due")} (${t("common.optional")})`} name="due" type="date" />
        <Field label={t("pur.paid_now")} name="paid" type="number" step="0.01" min="0" defaultValue="0" />
        <Select label={t("common.method")} name="method" options={[{ value: "cash", label: t("method.cash") }, { value: "bank", label: t("method.bank") }, { value: "other", label: t("method.other") }]} />
      </div>
      <ItemsEditor mode="purchase" products={products} warehouses={warehouses} lines={lines} setLines={setLines} currency={currency} />
      <TextArea label={t("common.notes")} name="notes" />
    </ActionForm>
  );
}

export function SaleForm({ orgId, slug, today, customers, products, warehouses, currency }: Base & { customers: Opt[]; products: Opt[]; warehouses: Opt[]; currency: string }) {
  const { t } = useI18n();
  const [lines, setLines] = useState<Line[]>([emptyLine(1)]);
  if (products.length === 0 || warehouses.length === 0)
    return <p className="text-sm text-neutral-500">{products.length === 0 ? t("inv.no_products") : t("inv.no_warehouses")}</p>;
  return (
    <ActionForm action={createSale} submitLabel={t("common.save")} onSuccess={() => setLines([emptyLine(1)])}>
      <Hidden orgId={orgId} slug={slug} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label={t("sale.customer")} name="customerId" options={customers} placeholder={t("sale.walk_in")} />
        <Field label={t("common.date")} name="date" type="date" required defaultValue={today} />
        <Field label={t("sale.received_now")} name="paid" type="number" step="0.01" min="0" defaultValue="0" />
        <Select label={t("common.method")} name="method" options={[{ value: "cash", label: t("method.cash") }, { value: "bank", label: t("method.bank") }, { value: "other", label: t("method.other") }]} />
        <Field label="Borcun son ödəniş tarixi (nisyə satışda)" name="due" type="date" />
      </div>
      <p className="text-xs text-neutral-500">Tam ödənilməyən (nisyə) satışda müştərini seçin — qalan məbləğ onun borcuna yazılır və “Müştərilər və borclar” bölməsində görünür.</p>
      <ItemsEditor mode="sale" products={products} warehouses={warehouses} lines={lines} setLines={setLines} currency={currency} />
      <TextArea label={t("common.notes")} name="notes" />
    </ActionForm>
  );
}

export function PaymentForm({ orgId, slug, today, purchases, sales, only }: Base & { purchases: Opt[]; sales: Opt[]; only?: "supplier_payment" | "customer_receipt" }) {
  const { t } = useI18n();
  const [kind, setKind] = useState<"supplier_payment" | "customer_receipt">(only ?? "supplier_payment");
  const refs = kind === "supplier_payment" ? purchases : sales;
  return (
    <ActionForm action={recordPayment} submitLabel={t("common.save")}>
      <Hidden orgId={orgId} slug={slug} />
      <div className="grid gap-4 sm:grid-cols-2">
        {only ? <input type="hidden" name="kind" value={only} /> : <label className="block">
          <span className="mb-1 block text-sm font-medium text-neutral-700">{t("pay.kind")}</span>
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm">
            <option value="supplier_payment">{t("pay.supplier_payment")}</option>
            <option value="customer_receipt">{t("pay.customer_receipt")}</option>
          </select>
        </label>}
        <Select key={kind} label={t("pay.reference")} name="ref" required options={refs} placeholder={refs.length ? t("common.select") : t("pay.none_outstanding")} />
        <Field label={t("common.amount")} name="amount" type="number" step="0.01" min="0" required />
        <Field label={t("common.date")} name="date" type="date" required defaultValue={today} />
        <Select label={t("common.method")} name="method" options={[{ value: "cash", label: t("method.cash") }, { value: "bank", label: t("method.bank") }, { value: "other", label: t("method.other") }]} />
      </div>
      <TextArea label={t("common.notes")} name="notes" />
    </ActionForm>
  );
}

export function TransferForm({ slug, today, products, warehouses, batches, defaultFrom }: Base & { products: Opt[]; warehouses: Opt[]; batches: BatchOpt[]; defaultFrom?: string }) {
  const { t } = useI18n();
  const [product, setProduct] = useState("");
  const [from, setFrom] = useState(defaultFrom ?? "");
  const batchOptions = useMemo(
    () => batches.filter((b) => b.productId === product && b.warehouseId === from).map((b) => ({ value: b.id, label: b.label })),
    [batches, product, from],
  );
  const sel = "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-green-600";
  if (warehouses.length < 2) return <p className="text-sm text-neutral-500">{t("inv.no_warehouses")}</p>;
  return (
    <ActionForm action={transferStock} submitLabel={t("inv.tab_transfer")} confirm={t("confirm.stock_op")}>
      <Hidden slug={slug} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-neutral-700">{t("common.product")}</span>
          <select name="productId" required value={product} onChange={(e) => setProduct(e.target.value)} className={sel}>
            <option value="">{t("common.select")}</option>
            {products.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-neutral-700">{t("inv.from_warehouse")}</span>
          <select name="fromId" required value={from} onChange={(e) => setFrom(e.target.value)} className={sel}>
            <option value="">{t("common.select")}</option>
            {warehouses.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <Select label={t("inv.to_warehouse")} name="toId" required options={warehouses.filter((w) => w.value !== from)} placeholder={t("common.select")} />
        <Select label={t("inv.batch_optional")} name="batchId" options={batchOptions} placeholder="—" />
        <Field label={t("common.quantity")} name="qty" type="number" step="0.001" min="0" required />
        <Field label={t("common.date")} name="date" type="date" required defaultValue={today} />
      </div>
      <TextArea label={t("common.notes")} name="notes" />
    </ActionForm>
  );
}

export function AdjustInForm({ slug, today, products, warehouses }: Base & { products: Opt[]; warehouses: Opt[] }) {
  const { t } = useI18n();
  return (
    <ActionForm action={adjustIn} submitLabel={t("common.save")} confirm={t("confirm.stock_op")}>
      <Hidden slug={slug} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label={t("common.product")} name="productId" required options={products} placeholder={t("common.select")} />
        <Select label={t("common.warehouse")} name="warehouseId" required options={warehouses} placeholder={t("common.select")} />
        <Field label={t("common.quantity")} name="qty" type="number" step="0.001" min="0" required />
        <Field label={t("inv.cost_optional")} name="unitCost" type="number" step="0.0001" min="0" />
        <Field label={t("inv.batch_no")} name="batchNo" />
        <Field label={`${t("inv.expiry")} (${t("common.optional")})`} name="expiry" type="date" />
        <Field label={t("common.date")} name="date" type="date" required defaultValue={today} />
      </div>
      <TextArea label={t("common.notes")} name="notes" />
    </ActionForm>
  );
}

export function QuickSupplierForm({ slug }: { slug: string }) {
  const { t } = useI18n();
  return (
    <ActionForm action={createSupplier} submitLabel={t("inv.add_supplier")} className="grid gap-3 sm:grid-cols-3 sm:items-end">
      <Hidden slug={slug} />
      <Field label={t("common.name")} name="name" required />
      <Field label={t("common.phone")} name="phone" />
    </ActionForm>
  );
}

export function QuickCostCenterForm({ slug }: { slug: string }) {
  const { t } = useI18n();
  return (
    <ActionForm action={createCostCenter} submitLabel={t("cc.new")} className="grid gap-3 sm:grid-cols-3 sm:items-end">
      <Hidden slug={slug} />
      <Field label={t("common.name")} name="name" required />
      <Select label={t("cc.type")} name="type" options={(["greenhouse", "farm", "production_cycle", "general"] as const).map((v) => ({ value: v, label: t(`cc.${v}`) }))} />
    </ActionForm>
  );
}

export function QuickCustomerForm({ slug }: { slug: string }) {
  const { t } = useI18n();
  return (
    <ActionForm action={createCustomer} submitLabel="Müştəri əlavə et" className="grid gap-3 sm:grid-cols-3 sm:items-end">
      <Hidden slug={slug} />
      <Field label={t("common.name")} name="name" required />
      <Field label={t("common.phone")} name="phone" />
    </ActionForm>
  );
}

export function ExpenseForm({ slug, today, costCenters, costCenterLabel }: { slug: string; today: string; costCenters: Opt[]; costCenterLabel: string }) {
  const { t } = useI18n();
  const cats = ["production_other", "salaries", "utilities", "rent", "transportation", "maintenance", "other"] as const;
  return (
    <ActionForm action={createExpense} submitLabel={t("common.save")}>
      <Hidden slug={slug} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label={t("exp.category")} name="category" required options={cats.map((c) => ({ value: c, label: t(`cat.${c}`) }))} />
        <Field label={t("common.amount")} name="amount" type="number" step="0.01" min="0" required />
        <Field label={t("common.date")} name="date" type="date" required defaultValue={today} />
        {costCenters.length > 0 && <Select label={costCenterLabel} name="costCenterId" options={costCenters} placeholder="—" />}
      </div>
      <TextArea label={t("common.description")} name="description" />
    </ActionForm>
  );
}

export function IncomeForm({ slug, today }: { slug: string; today: string }) {
  const { t } = useI18n();
  return (
    <ActionForm action={createIncome} submitLabel={t("common.save")}>
      <Hidden slug={slug} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label={t("exp.category")} name="category" required options={INCOME_CATEGORIES.map((c) => ({ value: c, label: t(`inccat.${c}`) }))} />
        <Field label={t("common.amount")} name="amount" type="number" step="0.01" min="0" required />
        <Field label={t("common.date")} name="date" type="date" required defaultValue={today} />
      </div>
      <TextArea label={t("common.description")} name="description" />
    </ActionForm>
  );
}
