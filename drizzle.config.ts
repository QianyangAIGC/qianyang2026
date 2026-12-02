import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/studio/schema.ts",
  out: "./db/studio/migrations",
  schemaFilter: ["studio"],
  strict: true,
});
