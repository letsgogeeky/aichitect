import { defineConfig } from "drizzle-kit";

// Generates SQL migrations into drizzle/ from lib/db/schema.ts. Applying them
// is wrangler's job (`wrangler d1 migrations apply`), not drizzle-kit's — see
// the db-* targets in the Makefile.
export default defineConfig({
  dialect: "sqlite",
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
});
