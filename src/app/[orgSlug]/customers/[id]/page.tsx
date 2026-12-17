import { PartyDetail } from "@/components/debts/party-pages";

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ orgSlug: string; id: string }>; searchParams: Promise<{ debt_error?: string }> }) {
  const { orgSlug, id } = await params;
  const { debt_error } = await searchParams;
  return <PartyDetail kind="customer" slug={orgSlug} id={id} debtError={debt_error === "1"} />;
}
