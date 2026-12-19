import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AuthCard } from "@/components/ui";
import { signOut } from "@/app/actions";
import { AcceptInviteForm } from "./accept-form";
import { makeT } from "@/i18n";
import { roleLabelKey } from "@/lib/role-labels";

type Invite = { organization: string; role: string; role_key?: string; business_type?: string | null; email: string | null; valid: boolean } | null;

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{64}$/.test(token)) redirect("/");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`);

  const { data } = await supabase.rpc("get_invitation", { p_token: token });
  const inv = data as Invite;
  const t = makeT("az"); // the rest of this page is in Azerbaijani too
  const wrongEmail = !!inv?.email && inv.email !== (user.email ?? "").toLowerCase();

  return (
    <AuthCard title="Komandaya dəvət" subtitle={inv?.valid ? `${inv.organization} sizi AgroPilot-da komandaya dəvət edir.` : "Bu dəvət linki artıq etibarlı deyil."}>
      {inv?.valid && !wrongEmail ? (
        <>
          <dl className="grid grid-cols-2 gap-3 rounded-lg bg-neutral-50 p-4 text-sm">
            <div><dt className="text-neutral-500">Təşkilat</dt><dd className="font-medium text-neutral-900">{inv.organization}</dd></div>
            <div><dt className="text-neutral-500">Rol</dt><dd className="font-medium text-neutral-900">{inv.role_key ? t(roleLabelKey(inv.role_key, inv.business_type)) : inv.role}</dd></div>
          </dl>
          <p className="text-sm text-neutral-500">Daxil olduğunuz hesab: <span className="font-medium text-neutral-800">{user.email}</span></p>
          <AcceptInviteForm token={token} />
        </>
      ) : wrongEmail ? (
        <div className="space-y-3 text-sm text-neutral-600">
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-700">Bu dəvət başqa e-poçt ünvanına göndərilib. Həmin ünvanla daxil olun.</p>
          <form action={signOut}><button className="font-medium text-primary hover:underline">Başqa hesabla daxil ol</button></form>
        </div>
      ) : (
        <p className="text-sm text-neutral-600">Linkin vaxtı bitib və ya ləğv olunub. Komanda rəhbərindən yeni link istəyin. <Link href="/" className="font-medium text-primary hover:underline">Ana səhifə</Link></p>
      )}
    </AuthCard>
  );
}
