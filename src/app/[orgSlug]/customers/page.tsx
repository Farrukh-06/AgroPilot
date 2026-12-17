import { PartyList } from "@/components/debts/party-pages";

export default async function CustomersPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<{ show?: string; q?: string }> }) {
  const { orgSlug } = await params;
  const { show = "debt", q = "" } = await searchParams;
  return <PartyList kind="customer" slug={orgSlug} show={show} q={q} />;
}
