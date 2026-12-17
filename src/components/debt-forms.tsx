"use client";
import { ActionForm } from "@/components/form";
import { Field, Select, TextArea } from "@/components/ui";
import { createParty, updateParty, settleDebt, addOpeningDebt } from "@/app/debt-actions";

type Kind = "customer" | "supplier";
const METHODS = [{ value: "cash", label: "Nağd" }, { value: "bank", label: "Bank / kart" }, { value: "other", label: "Digər" }];

function Hidden({ kind, slug, id }: { kind: Kind; slug: string; id?: string }) {
  return (
    <>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="slug" value={slug} />
      {id && <input type="hidden" name="id" value={id} />}
    </>
  );
}

export function PartyCreateForm({ kind, slug, today, currency, canOpening }: { kind: Kind; slug: string; today: string; currency: string; canOpening: boolean }) {
  const c = kind === "customer";
  return (
    <ActionForm action={createParty} submitLabel={c ? "Müştəri əlavə et" : "Təchizatçı əlavə et"}>
      <Hidden kind={kind} slug={slug} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Ad / şirkət" name="name" required maxLength={120} placeholder={c ? "Məs.: Əli Məmmədov (Lənkəran)" : "Məs.: Aqro Təchizat MMC"} />
        <Field label="Telefon" name="phone" type="tel" maxLength={40} placeholder="050 123 45 67" />
        <Field label="Ünvan / kənd" name="address" maxLength={300} />
        <Field label="E-poçt" name="email" type="email" />
      </div>
      {canOpening && (
        <fieldset className="space-y-3 rounded-xl border border-neutral-200 p-4">
          <legend className="px-1 text-sm font-medium text-neutral-800">{c ? "Köhnə borcu varmı? (istəyə bağlı)" : "Ona köhnə borcunuz varmı? (istəyə bağlı)"}</legend>
          <p className="text-xs text-neutral-500">Dəftərdə qalan borcu bura yazın. Bu, satış və ya anbar qalığı kimi sayılmır — yalnız borc balansına əlavə olunur.</p>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={`Məbləğ (${currency})`} name="openingDebt" type="number" step="0.01" min="0" />
            <Field label="Borcun tarixi" name="openingDate" type="date" defaultValue={today} />
            <Field label="Son ödəniş tarixi" name="openingDue" type="date" />
          </div>
        </fieldset>
      )}
      <TextArea label="Qeyd" name="notes" />
    </ActionForm>
  );
}

export function PartyEditForm({ kind, slug, party }: { kind: Kind; slug: string; party: { id: string; name: string; phone: string | null; email: string | null; address: string | null; notes: string | null } }) {
  return (
    <ActionForm key={JSON.stringify(party)} action={updateParty} submitLabel="Yadda saxla" variant="outline">
      <Hidden kind={kind} slug={slug} id={party.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Ad / şirkət" name="name" required maxLength={120} defaultValue={party.name} />
        <Field label="Telefon" name="phone" type="tel" maxLength={40} defaultValue={party.phone ?? ""} />
        <Field label="Ünvan / kənd" name="address" maxLength={300} defaultValue={party.address ?? ""} />
        <Field label="E-poçt" name="email" type="email" defaultValue={party.email ?? ""} />
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-neutral-700">Qeyd</span>
        <textarea name="notes" rows={2} maxLength={1000} defaultValue={party.notes ?? ""} className="app-control w-full rounded-lg border px-3 py-3 text-base outline-none" />
      </label>
    </ActionForm>
  );
}

export function SettleForm({ kind, slug, id, today, outstanding, currency }: { kind: Kind; slug: string; id: string; today: string; outstanding: number; currency: string }) {
  const c = kind === "customer";
  return (
    <ActionForm action={settleDebt} submitLabel={c ? "Ödənişi qəbul et" : "Ödənişi qeyd et"}>
      <Hidden kind={kind} slug={slug} id={id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={`Məbləğ (${currency})`} name="amount" type="number" step="0.01" min="0.01" required defaultValue={outstanding > 0 ? outstanding.toFixed(2) : ""} />
        <Field label="Tarix" name="date" type="date" required defaultValue={today} />
        <Select label="Ödəniş üsulu" name="method" options={METHODS} defaultValue="cash" />
        <Field label="Qeyd" name="notes" maxLength={300} placeholder="Məs.: qəbz №12" />
      </div>
      <p className="text-xs text-neutral-500">Məbləğ avtomatik olaraq ən köhnə borclardan başlayaraq silinir. Qismən ödəniş də qəbul olunur.</p>
    </ActionForm>
  );
}

export function OpeningDebtForm({ kind, slug, id, today, currency }: { kind: Kind; slug: string; id: string; today: string; currency: string }) {
  return (
    <ActionForm action={addOpeningDebt} submitLabel="Borcu əlavə et" variant="outline">
      <Hidden kind={kind} slug={slug} id={id} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={`Məbləğ (${currency})`} name="amount" type="number" step="0.01" min="0.01" required />
        <Field label="Borcun tarixi" name="date" type="date" required defaultValue={today} />
        <Field label="Son ödəniş tarixi" name="due" type="date" />
      </div>
      <Field label="Qeyd" name="notes" maxLength={300} placeholder="Məs.: 2026 yaz mövsümü, toxum" />
    </ActionForm>
  );
}
