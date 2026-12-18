"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

/** The user closed an AgroPilot notice: don't pop it up again for them. */
export async function markNoticeRead(id: string): Promise<boolean> {
  const p = z.uuid().safeParse(id);
  if (!p.success) return false;
  const s = await createClient();
  const { error } = await s.rpc("mark_notice_read", { p_id: p.data });
  return !error;
}
