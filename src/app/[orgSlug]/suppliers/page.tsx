import { PartyList } from "@/components/debts/party-pages";

export default async function SuppliersPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<{ show?: string; q?: string }> }) {
  const { orgSlug } = await params;
  const { show = "debt", q = "" } = await searchParams;
  return <PartyList kind="supplier" slug={orgSlug} show={show} q={q} />;
}
