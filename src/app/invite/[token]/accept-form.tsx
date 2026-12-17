"use client";
import { useActionState } from "react";
import { acceptInvite } from "@/app/settings-actions";
import { FormMessage, SubmitButton, keepValues } from "@/components/form";

export function AcceptInviteForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(acceptInvite, undefined);
  return (
    <form action={action} onSubmit={keepValues(action)} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <FormMessage state={state} />
      <SubmitButton pending={pending}>Dəvəti qəbul et</SubmitButton>
    </form>
  );
}
