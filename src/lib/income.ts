/** Categories a person can give manual ("other") income. Sale income is always "sales" and is created by sales. */
export const INCOME_CATEGORIES = ["subsidy", "service", "rent", "other"] as const;
export type IncomeCategory = (typeof INCOME_CATEGORIES)[number] | "sales";
