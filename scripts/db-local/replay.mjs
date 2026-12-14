// Replays every migration, in order, into a fresh PGlite: catches one that doesn't apply on
// top of the others before db push does. No Supabase access.
//
//   PGLITE_DIR=/path/outside/repo npm run db:replay

import { readdirSync } from "node:fs";
import { localDb } from "./localDb.mjs";

const started = Date.now();
await localDb();
const n = readdirSync(new URL("../../supabase/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).length;
console.log(`${n} migrations replayed in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
