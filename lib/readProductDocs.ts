import { readFile } from "node:fs/promises";
import path from "node:path";
import { PRODUCT_DOCS } from "./PRODUCT_DOCS";

/**
 * The product docs as of the deployed commit, each under its file name, for Copy app context.
 * Read from disk on each request rather than bundled, so they can't drift from the .md files
 * and never reach a client bundle a beta user could download. The path is hidden from Turbopack,
 * whose static analysis would otherwise trace the whole project into the route; next.config.ts
 * traces just these four files into /api/product-docs instead.
 */
export async function readProductDocs(): Promise<string> {
  const texts = await Promise.all(PRODUCT_DOCS.map((name) => readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), name), "utf8")));
  return PRODUCT_DOCS.map((name, i) => `# ${name}\n\n${texts[i].trimEnd()}`).join("\n\n---\n\n");
}
