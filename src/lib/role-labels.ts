import type { MessageKey } from "@/i18n";

/**
 * Dictionary key for a role's display name. Greenhouses use their own names for the same permission levels:
 * admin (full control) is "Sahibkar", manager (daily work, no team/settings) is "Aqronom", and the account
 * creator is "Hesab sahibi" so it doesn't clash with "Sahibkar".
 */
const GREENHOUSE_ROLES = new Set(["owner", "admin", "manager"]);

export function roleLabelKey(roleKey: string, businessType?: string | null): MessageKey {
  if (businessType === "greenhouse" && GREENHOUSE_ROLES.has(roleKey)) return `role.greenhouse.${roleKey}` as MessageKey;
  return `role.${roleKey}` as MessageKey;
}
