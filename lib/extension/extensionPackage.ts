import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { zipStored } from "./zipStored";

/**
 * The Chrome add-on as a zip a beta user can unzip and load unpacked: every file in `extension/`,
 * in a talos-chrome-add-on folder, with its manifest version for the file name. Built from the
 * folder on each request, so it's always the deployed version.
 */
export function extensionPackage(dir = join(process.cwd(), "extension")): { name: string; zip: Buffer } {
  const names = readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && !e.name.startsWith(".")).map((e) => e.name).sort();
  const version = (JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as { version: string }).version;
  const zip = zipStored(names.map((n) => ({ name: `talos-chrome-add-on/${n}`, data: readFileSync(join(dir, n)) })));
  return { name: `talos-chrome-add-on-${version}.zip`, zip };
}
