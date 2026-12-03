import "@trame/env";
import { env } from "@trame/env";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./migrations",
  dbCredentials: { url: env.DATABASE_URL_UNPOOLED },
  strict: false,
  verbose: false,
});
