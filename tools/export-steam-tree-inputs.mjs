import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const bundles = new URL(process.argv[2]);
const { FileLoader, SteamBundleLoader, CachingBundleLoader } = await import(new URL("./cli/bundle-loaders.js", bundles));
const { exportTables } = await import(new URL("./cli/export-tables.js", bundles));
const schemaModule = createRequire(bundles).resolve("pathofexile-dat-schema");
const { SCHEMA_URL, ValidFor } = await import(pathToFileURL(schemaModule));
const config = JSON.parse(await readFile("config.json", "utf8"));

// The generic files exporter loads unrelated sprite indices even for a PSG or CSD.
const loader = await FileLoader.create(new CachingBundleLoader(new SteamBundleLoader(config.steam)));
await mkdir("files", { recursive: true });
for (const file of config.files) {
  await writeFile(join("files", file.replaceAll("/", "@")), await loader.getFileContents(file));
}

// Reminder text is optional in the graph. The PoE2 schema for 1.0 omits this column.
const response = await fetch(SCHEMA_URL);
if (!response.ok) throw new Error(`Failed to read the table schema (HTTP ${response.status}).`);
const schema = await response.json();
const passiveSchema = schema.tables.find(table => table.name === "PassiveSkills" && (table.validFor & ValidFor.PoE2));
if (passiveSchema && !passiveSchema.columns.some(column => column.name === "ReminderStrings")) {
  const passives = config.tables.find(table => table.name === "PassiveSkills");
  passives.columns = passives.columns.filter(column => column !== "ReminderStrings");
}
await exportTables(config, "tables", loader);
