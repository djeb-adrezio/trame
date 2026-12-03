import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@trame/ui", "@trame/core", "@trame/db", "@trame/auth", "@trame/env", "@trame/ai"],
  serverExternalPackages: ["pg"],
  poweredByHeader: false,
};

export default config;
