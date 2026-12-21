import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async redirects() {
    // Every page lives under /en or /hi. The root goes to English for now.
    return [{ source: "/", destination: "/en", permanent: false }];
  },
};

export default nextConfig;
