export const ACTIVITIES = [
  { value: "greenhouse", label: "Greenhouse", description: "Protected cultivation, crop cycles, climate." },
  { value: "farm", label: "Farm / crop production", description: "Fields, seasons and crop production." },
  { value: "agrochemical", label: "Agrochemicals & fertilizers", description: "Retail and distribution of inputs." },
  { value: "seeds_nursery", label: "Seeds & seedlings", description: "Seed and seedling production and sales." },
  { value: "agricultural_services", label: "Agricultural services", description: "Supply, distribution and field services." },
  { value: "other", label: "Other agricultural business", description: "Anything else in agriculture." },
] as const;

export type ActivityType = (typeof ACTIVITIES)[number]["value"];
export const ACTIVITY_VALUES = ACTIVITIES.map((a) => a.value) as [ActivityType, ...ActivityType[]];
