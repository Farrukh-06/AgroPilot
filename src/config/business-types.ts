import type { ActivityType } from "./activities";

/**
 * Business types offered during onboarding. Each one maps to an existing `activity_type`
 * value, so organization_activities (and every module filter built on it) keeps working.
 * The app UI is Azerbaijani-only, so the copy lives here next to the behaviour it describes.
 */
export const BUSINESS_TYPES = ["seeds_nursery", "agrochemical", "greenhouse", "farm", "other"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export type DetailField =
  | { key: string; label: string; kind: "text"; required?: boolean; placeholder?: string; max?: number }
  | { key: string; label: string; kind: "number"; required?: boolean; min?: number; max?: number; step?: string; suffix?: string }
  | { key: string; label: string; kind: "select"; required?: boolean; options: { value: string; label: string }[] }
  | { key: string; label: string; kind: "multi"; required?: boolean; options: { value: string; label: string }[] };

export type AttrField =
  | { key: string; label: string; kind: "text"; max?: number }
  | { key: string; label: string; kind: "number"; min?: number; max?: number; suffix?: string }
  | { key: string; label: string; kind: "select"; options: { value: string; label: string }[] };

export type BusinessTypeConfig = {
  value: BusinessType;
  label: string;
  short: string;
  description: string;
  emoji: string;
  /** Questions asked in onboarding step 2 (stored in organization_profiles.details). */
  details: DetailField[];
  /** Inventory categories suggested in step 2; the chosen ones are created. */
  categories: string[];
  /** Extra product fields (stored in products.attributes). */
  productAttributes: AttrField[];
  /** Attribute shown as a column / grouping key in the product list and dashboard. */
  groupBy?: string;
  defaultUnit: string;
  defaultKind: "input" | "produce" | "other";
  /** Modules (by path) this business uses. Anything else is hidden. */
  modules: string[];
  /** Per-module label overrides for the sidebar. */
  labels?: Record<string, string>;
  /** Production sites (greenhouse/farm only). */
  site?: { singular: string; plural: string; unit: "m2" | "ha"; countKey: string; areaKey: string };
  warehouseDefault: string;
};

const yesNo = [{ value: "yes", label: "Bəli" }, { value: "no", label: "Xeyr" }];
const channel = [
  { value: "retail", label: "Pərakəndə" },
  { value: "wholesale", label: "Topdan" },
  { value: "both", label: "Pərakəndə və topdan" },
];
const employees: DetailField = { key: "employees", label: "İşçi sayı", kind: "number", min: 0, max: 100000, step: "1" };

const COMMON_MODULES = ["overview", "inventory", "products", "warehouses", "stock-movements"];

export const BUSINESS: Record<BusinessType, BusinessTypeConfig> = {
  seeds_nursery: {
    value: "seeds_nursery",
    label: "Toxum və ting satışı",
    short: "Toxum və ting",
    description: "Toxum, şitil və meyvə tinglərinin satışı: sortlar, partiyalar, satınalma və satış.",
    emoji: "🌱",
    details: [
      { key: "sales_channel", label: "Satış kanalı", kind: "select", required: true, options: channel },
      { key: "main_crops", label: "Əsas bitkilər (vergüllə)", kind: "text", placeholder: "Pomidor, xiyar, buğda…", max: 200 },
      { key: "own_production", label: "Öz istehsalınız varmı?", kind: "select", options: yesNo },
      { key: "storage_capacity", label: "Anbar tutumu", kind: "number", min: 0, max: 10000000, step: "0.1", suffix: "ton" },
      employees,
    ],
    categories: ["Tərəvəz toxumları", "Dənli bitki toxumları", "Yem bitkiləri toxumları", "Gül və dekorativ bitki toxumları", "Tərəvəz şitilləri", "Meyvə tingləri"],
    productAttributes: [
      { key: "crop", label: "Bitki", kind: "text", max: 60 },
      { key: "variety", label: "Sort / hibrid", kind: "text", max: 60 },
      { key: "seed_type", label: "Növ", kind: "select", options: [
        { value: "hybrid", label: "Hibrid (F1)" }, { value: "open", label: "Açıq tozlanan" }, { value: "seedling", label: "Şitil" }, { value: "sapling", label: "Ting" },
      ] },
      { key: "germination", label: "Cücərmə faizi", kind: "number", min: 0, max: 100, suffix: "%" },
      { key: "producer", label: "İstehsalçı / mənşə", kind: "text", max: 80 },
    ],
    groupBy: "crop",
    defaultUnit: "qr",
    defaultKind: "other",
    modules: [...COMMON_MODULES, "purchases", "suppliers", "sales", "expenses"],
    labels: { products: "Sortlar və məhsullar", inventory: "Toxum ehtiyatı" },
    warehouseDefault: "Əsas anbar",
  },
  agrochemical: {
    value: "agrochemical",
    label: "Aqrokimyəvi məhsulların satışı",
    short: "Aqrokimya",
    description: "Gübrə və bitki mühafizə vasitələrinin satışı: təsiredici maddə, partiya, son istifadə tarixi.",
    emoji: "🧪",
    details: [
      { key: "sales_channel", label: "Satış kanalı", kind: "select", required: true, options: channel },
      { key: "license_no", label: "Lisenziya / icazə nömrəsi", kind: "text", max: 60 },
      { key: "service_area", label: "Xidmət göstərdiyiniz rayonlar", kind: "text", max: 200 },
      { key: "storage_capacity", label: "Anbar tutumu", kind: "number", min: 0, max: 10000000, step: "0.1", suffix: "ton" },
      { key: "agronomist", label: "Aqronom məsləhəti verirsinizmi?", kind: "select", options: yesNo },
      employees,
    ],
    categories: ["Mineral gübrələr", "Üzvi gübrələr", "Funqisidlər", "İnsektisidlər", "Herbisidlər", "Böyümə tənzimləyiciləri"],
    productAttributes: [
      { key: "chem_class", label: "Sinif", kind: "select", options: [
        { value: "fertilizer", label: "Gübrə" }, { value: "fungicide", label: "Funqisid" }, { value: "insecticide", label: "İnsektisid" },
        { value: "herbicide", label: "Herbisid" }, { value: "regulator", label: "Böyümə tənzimləyicisi" }, { value: "other", label: "Digər" },
      ] },
      { key: "active_ingredient", label: "Təsiredici maddə", kind: "text", max: 80 },
      { key: "concentration", label: "Qatılıq / tərkib", kind: "text", max: 40 },
      { key: "hazard_class", label: "Təhlükə sinfi", kind: "select", options: [
        { value: "1", label: "I" }, { value: "2", label: "II" }, { value: "3", label: "III" }, { value: "4", label: "IV" },
      ] },
      { key: "registration_no", label: "Qeydiyyat nömrəsi", kind: "text", max: 40 },
    ],
    groupBy: "chem_class",
    defaultUnit: "l",
    defaultKind: "other",
    modules: [...COMMON_MODULES, "purchases", "suppliers", "sales", "expenses"],
    labels: { products: "Preparatlar və gübrələr" },
    warehouseDefault: "Əsas anbar",
  },
  greenhouse: {
    value: "greenhouse",
    label: "İstixana və bitkiçilik",
    short: "İstixana",
    description: "İstixanalar, əkinlər, resurs alışı və təchizatçı borcları, istifadə olunan resurslar, məhsul yığımı və xərclər.",
    emoji: "🏡",
    details: [
      { key: "greenhouse_count", label: "İstixana sayı", kind: "number", required: true, min: 1, max: 50, step: "1" },
      { key: "total_area", label: "Ümumi sahə", kind: "number", required: true, min: 1, max: 100000000, step: "1", suffix: "m²" },
      { key: "structure", label: "Örtük növü", kind: "select", options: [
        { value: "glass", label: "Şüşə" }, { value: "polycarbonate", label: "Polikarbonat" }, { value: "film", label: "Plyonka" }, { value: "mixed", label: "Qarışıq" },
      ] },
      { key: "heating", label: "İsitmə sistemi", kind: "select", options: yesNo },
      { key: "irrigation", label: "Suvarma", kind: "select", options: [
        { value: "drip", label: "Damcı" }, { value: "hydroponic", label: "Hidroponika" }, { value: "manual", label: "Əl ilə / digər" },
      ] },
      { key: "main_crops", label: "Əsas bitkilər (vergüllə)", kind: "text", placeholder: "Pomidor, xiyar, bibər…", max: 200 },
      employees,
    ],
    categories: ["Toxum və şitillər", "Gübrələr", "Bitki mühafizə vasitələri", "Substrat və qablaşdırma", "Yığılmış məhsul"],
    // Filled in for plant-protection products; the spraying log uses them to suggest the waiting period.
    productAttributes: [
      { key: "active_ingredient", label: "Təsiredici maddə", kind: "text", max: 80 },
      { key: "phi_days", label: "Yığıma qədər gözləmə müddəti", kind: "number", min: 0, max: 365, suffix: "gün" },
    ],
    defaultUnit: "kq",
    defaultKind: "input",
    modules: [...COMMON_MODULES, "production", "crops", "treatments", "irrigation", "crop-costs", "purchases", "suppliers", "sales", "expenses"],
    labels: { production: "İstixanalar", crops: "Əkinlər və yığım", treatments: "Dərmanlama jurnalı", irrigation: "Suvarma", "crop-costs": "Maya dəyəri (1 kq)", inventory: "Resurslar və anbar", purchases: "Resurs alışı" },
    site: { singular: "İstixana", plural: "İstixanalar", unit: "m2", countKey: "greenhouse_count", areaKey: "total_area" },
    warehouseDefault: "Əsas anbar",
  },
  farm: {
    value: "farm",
    label: "Fermer təsərrüfatı",
    short: "Fermer təsərrüfatı",
    description: "Sahələr, mövsümlər, əkinlər, resurs alışı və təchizatçı borcları, məhsul yığımı, resurs sərfi və xərclər.",
    emoji: "🚜",
    details: [
      { key: "field_count", label: "Sahə (tarla) sayı", kind: "number", required: true, min: 1, max: 50, step: "1" },
      { key: "total_land", label: "Ümumi torpaq sahəsi", kind: "number", required: true, min: 0.01, max: 1000000, step: "0.01", suffix: "ha" },
      { key: "farm_type", label: "Təsərrüfat istiqaməti", kind: "select", required: true, options: [
        { value: "crop", label: "Bitkiçilik" }, { value: "livestock", label: "Heyvandarlıq" }, { value: "mixed", label: "Qarışıq" },
      ] },
      { key: "irrigation", label: "Suvarma", kind: "select", options: [
        { value: "full", label: "Tam suvarılan" }, { value: "partial", label: "Qismən" }, { value: "none", label: "Dəmyə" },
      ] },
      { key: "main_crops", label: "Əsas bitkilər (vergüllə)", kind: "text", placeholder: "Buğda, arpa, kartof…", max: 200 },
      { key: "livestock_heads", label: "Heyvan sayı (baş)", kind: "number", min: 0, max: 1000000, step: "1" },
      employees,
    ],
    categories: ["Toxumlar", "Gübrələr", "Bitki mühafizə vasitələri", "Yanacaq və sürtkü", "Yem", "Yığılmış məhsul"],
    productAttributes: [],
    defaultUnit: "kq",
    defaultKind: "input",
    modules: [...COMMON_MODULES, "production", "crops", "irrigation", "purchases", "suppliers", "sales", "expenses"],
    labels: { production: "Sahələr", crops: "Əkinlər və yığım", inventory: "Resurslar və anbar", purchases: "Resurs alışı" },
    site: { singular: "Sahə", plural: "Sahələr", unit: "ha", countKey: "field_count", areaKey: "total_land" },
    warehouseDefault: "Əsas anbar",
  },
  other: {
    value: "other",
    label: "Digər aqrar fəaliyyət",
    short: "Aqrar biznes",
    description: "Başqa aqrar fəaliyyət: ehtiyatlar, anbarlar, alış-satış və maliyyə.",
    emoji: "🌾",
    details: [
      { key: "activity", label: "Fəaliyyətinizi qısaca təsvir edin", kind: "text", required: true, max: 200 },
      { key: "trades_goods", label: "Məhsul alıb-satırsınızmı?", kind: "select", options: yesNo },
      employees,
    ],
    categories: [],
    productAttributes: [],
    defaultUnit: "əd",
    defaultKind: "other",
    modules: [...COMMON_MODULES, "purchases", "suppliers", "sales", "expenses"],
    warehouseDefault: "Əsas anbar",
  },
};

export const isBusinessType = (v: unknown): v is BusinessType => typeof v === "string" && (BUSINESS_TYPES as readonly string[]).includes(v);

/** Config for an organization's stored business type (legacy activity values fall back to "other"). */
export function businessConfig(type: ActivityType | string | null | undefined): BusinessTypeConfig {
  return isBusinessType(type) ? BUSINESS[type] : BUSINESS.other;
}

export const STAGES = [
  { value: "planned", label: "Planlaşdırılıb", tone: "neutral" },
  { value: "sowing", label: "Səpin / əkin", tone: "amber" },
  { value: "seedling", label: "Şitil", tone: "amber" },
  { value: "vegetative", label: "Vegetasiya", tone: "green" },
  { value: "flowering", label: "Çiçəkləmə", tone: "green" },
  { value: "fruiting", label: "Meyvə əmələgəlmə", tone: "green" },
  { value: "harvesting", label: "Yığım", tone: "red" },
  { value: "completed", label: "Tamamlanıb", tone: "neutral" },
] as const;
export type Stage = (typeof STAGES)[number]["value"];
export const STAGE_VALUES = STAGES.map((s) => s.value) as [Stage, ...Stage[]];
export const stageLabel = (s: string) => STAGES.find((x) => x.value === s)?.label ?? s;
export const stageTone = (s: string) => (STAGES.find((x) => x.value === s)?.tone ?? "neutral") as "neutral" | "amber" | "green" | "red";

export const AREA_UNITS = { m2: "m²", ha: "ha", sot: "sot" } as const;

/** Display text for an attribute value (resolves select labels). */
export function attrText(field: AttrField, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (field.kind === "select") return field.options.find((o) => o.value === String(value))?.label ?? String(value);
  if (field.kind === "number") return `${value}${field.suffix ? ` ${field.suffix}` : ""}`;
  return String(value);
}
