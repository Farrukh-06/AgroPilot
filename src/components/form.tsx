"use client";
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useT } from "@/i18n/client";

type State = { error?: string; message?: string } | undefined;

export function FormMessage({ state }: { state: State }) {
  const t = useT();
  if (state?.error)
    return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{t(state.error)}</p>;
  if (state?.message)
    return <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{t(state.message)}</p>;
  return null;
}

/**
 * React 19 clears a form after every action submission, so a validation error wiped what the user typed.
 * Submitting through this handler keeps the values; forms are still reset explicitly after a successful save.
 */
export function keepValues(formAction: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter ?? undefined);
    startTransition(() => formAction(fd));
  };
}

type Variant = "primary" | "danger" | "outline" | "subtle";
const VARIANT: Record<Variant, string> = {
  primary: "min-h-11 bg-primary px-4 py-2.5 font-semibold text-white hover:brightness-95",
  danger: "bg-red-600 text-white hover:bg-red-700 px-3 py-1.5 font-medium",
  subtle: "border border-red-200 bg-white text-red-700 hover:bg-red-50 px-2 py-0.5 !text-xs font-medium whitespace-nowrap",
  outline: "border border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50 px-3 py-1.5 font-medium",
};

export function SubmitButton({ pending, children, variant = "primary" }: { pending: boolean; children: ReactNode; variant?: Variant }) {
  const t = useT();
  return (
    <button type="submit" disabled={pending}
      className={`rounded-lg text-sm transition disabled:opacity-60 ${VARIANT[variant]} ${variant === "primary" ? "w-full sm:w-auto" : ""}`}>
      {pending ? t("common.please_wait") : children}
    </button>
  );
}

/**
 * Generic form wired to a server action.
 * - sends a one-time requestId (blocks double submits server-side)
 * - optional confirmation dialog
 * - resets after a successful save
 */
export function ActionForm({
  action, children, submitLabel, className = "space-y-4", onSuccess, confirm, variant = "primary", bare = false,
}: {
  action: (prev: State, fd: FormData) => Promise<State>;
  children?: ReactNode;
  submitLabel: string;
  className?: string;
  onSuccess?: () => void;
  confirm?: string;
  variant?: Variant;
  /** bare: no message block spacing (for inline buttons) */
  bare?: boolean;
}) {
  const t = useT();
  const [state, formAction, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  const dlg = useRef<HTMLDialogElement>(null);
  const confirmed = useRef(false);
  const [rid, setRid] = useState("");
  useEffect(() => setRid(crypto.randomUUID()), []);
  useEffect(() => {
    if (state?.message) {
      if (variant === "primary") ref.current?.reset();
      onSuccess?.();
    }
    if (state) setRid(crypto.randomUUID());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form
      ref={ref}
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirm && !confirmed.current) {
          e.preventDefault();
          dlg.current?.showModal();
          return;
        }
        confirmed.current = false;
        keepValues(formAction)(e);
      }}
    >
      {rid && <input type="hidden" name="requestId" value={rid} />}
      {children}
      {!bare || state ? <FormMessage state={state} /> : null}
      <SubmitButton pending={pending} variant={variant}>{submitLabel}</SubmitButton>
      {confirm && (
        <dialog ref={dlg} className="m-auto w-[min(92vw,26rem)] rounded-2xl border border-neutral-200 p-6 shadow-xl backdrop:bg-black/40">
          <h3 className="text-base font-semibold text-neutral-900">{t("confirm.title")}</h3>
          <p className="mt-2 text-sm text-neutral-600">{confirm}</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => dlg.current?.close()} className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
              {t("common.cancel")}
            </button>
            <button type="button"
              onClick={() => { confirmed.current = true; dlg.current?.close(); ref.current?.requestSubmit(); }}
              className={`min-h-11 rounded-lg px-3 py-1.5 text-sm font-semibold text-white ${variant === "danger" || variant === "subtle" ? "bg-red-600 hover:bg-red-700" : "bg-primary hover:brightness-95"}`}>
              {t("common.confirm")}
            </button>
          </div>
        </dialog>
      )}
    </form>
  );
}
