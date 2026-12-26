import { defineConfig } from 'drizzle-kit';

// `npm run db:generate` turns schema changes into SQL that the app applies on
// its next start. No database connection is needed.
export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
});
