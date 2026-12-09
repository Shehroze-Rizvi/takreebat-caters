import type { NextConfig } from "next";

// Every page in this app shows live, per-user data straight from PostgreSQL,
// so pages render on each request (Cache Components / static prerendering off).
const nextConfig: NextConfig = {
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
