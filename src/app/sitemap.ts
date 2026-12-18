import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: "monthly", priority: 1 },
    { url: `${SITE_URL}/mexfilik`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/sertler`, changeFrequency: "yearly", priority: 0.3 },
  ];
}
