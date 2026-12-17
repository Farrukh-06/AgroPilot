import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Only the landing page may appear in search results; every app page needs a login and stays out.
// "Allow: /$" is the exact home page (Google and Bing honour "$"); everything else is disallowed.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/$", "/google3b8a0f2285fc255c.html"], disallow: "/" },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
