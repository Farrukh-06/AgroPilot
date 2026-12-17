import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdfkit reads its font data from disk at runtime: load it from node_modules, not the bundle.
  serverExternalPackages: ["pdfkit"],
  // Fonts embedded in PDF statements (Azerbaijani letters need a real TTF).
  outputFileTracingIncludes: {
    "/\\[orgSlug\\]/export/statement-pdf": ["./assets/fonts/**/*"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
