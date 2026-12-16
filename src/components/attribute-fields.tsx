import type { AttrField } from "@/config/business-types";
import { Field, Select } from "@/components/ui";

/** Inputs for a business type's product attributes (`a_<key>`); rendered inside an ActionForm. */
export function AttributeFields({ fields, values = {} }: { fields: AttrField[]; values?: Record<string, unknown> }) {
  if (fields.length === 0) return null;
  const v = (k: string) => (values[k] === undefined || values[k] === null ? "" : String(values[k]));
  return (
    <>
      <input type="hidden" name="attrs" value="1" />
      {fields.map((f) =>
        f.kind === "select" ? (
          <Select key={f.key} label={f.label} name={`a_${f.key}`} options={f.options} placeholder="—" defaultValue={v(f.key)} />
        ) : f.kind === "number" ? (
          <Field key={f.key} label={f.suffix ? `${f.label} (${f.suffix})` : f.label} name={`a_${f.key}`} type="number" step="any"
            min={f.min !== undefined ? String(f.min) : undefined} defaultValue={v(f.key)} />
        ) : (
          <Field key={f.key} label={f.label} name={`a_${f.key}`} maxLength={f.max} defaultValue={v(f.key)} />
        ),
      )}
    </>
  );
}
