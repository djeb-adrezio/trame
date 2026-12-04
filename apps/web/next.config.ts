import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@trame/ui", "@trame/core", "@trame/db", "@trame/auth", "@trame/env", "@trame/ai"],
  serverExternalPackages: ["pg", "sharp"],
  poweredByHeader: false,
  // Images de marque (Paramètres) : fichiers jusqu'à 2 Mo envoyés par Server Action.
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
};

export default config;
