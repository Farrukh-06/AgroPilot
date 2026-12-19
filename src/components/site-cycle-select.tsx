"use client";
import { useEffect, useRef, useState } from "react";
import { inputCls } from "./ui";

type Opt = { value: string; label: string };
type CycleOpt = Opt & { siteId: string | null };

/**
 * Place + crop pickers where the crop list only shows crops planted in the chosen place
 * (the database refuses a crop from another place).
 */
export function SiteCycleSelect(props: {
  siteLabel: string; sites: Opt[]; cycles: CycleOpt[]; defaultSite?: string; cycleLabel: string;
}) {
  const [site, setSite] = useState(props.defaultSite ?? "");
  const ref = useRef<HTMLSelectElement>(null);
  // The form clears itself after a save: follow it back to the default place.
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const onReset = () => setSite(props.defaultSite ?? "");
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [props.defaultSite]);
  const cycles = props.cycles.filter((c) => c.siteId === site);
  return (
    <>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-neutral-700">{props.siteLabel}</span>
        <select ref={ref} name="siteId" required value={site} onChange={(e) => setSite(e.target.value)} className={inputCls}>
          <option value="">Seçin…</option>
          {props.sites.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
      {cycles.length > 0 && (
        <div className="sm:col-span-2">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-neutral-700">{props.cycleLabel}</span>
            <select key={site} name="cycleId" defaultValue={cycles.length === 1 ? cycles[0].value : ""} className={inputCls}>
              <option value="">—</option>
              {cycles.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        </div>
      )}
    </>
  );
}
