/* Import a tariff CSV from the command line (for very large files).
   Usage: DATABASE_URL=... node scripts/import-tariff.js file.csv "NBR Customs Tariff 2026-27" [--official] [--fy 2026-27] [--source "..."] [--ait 5] [--at 5] [--dry]
   The in-app page (Tariff data, for ADMIN_EMAILS) does the same thing. */
import fs from 'node:fs';
import { sql, migrate, closeDb } from '../lib/db.js';
import { parseCsv, mapTariffRows, importTariff } from '../lib/tariff.js';

const args = process.argv.slice(2);
const flag = n => { const i = args.indexOf(n); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
const bool = n => { const i = args.indexOf(n); if (i < 0) return false; args.splice(i, 1); return true; };
const official = bool('--official'), dry = bool('--dry');
const fiscalYear = flag('--fy') || '', source = flag('--source') || '', ait = flag('--ait'), at = flag('--at');
const [file, label] = args;
if (!file || !label) { console.error('Usage: node scripts/import-tariff.js file.csv "Tariff name" [--official] [--fy 2026-27] [--source "..."] [--ait 5] [--at 5] [--dry]'); process.exit(1); }

const defaults = {};
if (ait !== undefined) defaults.ait = Number(ait);
if (at !== undefined) defaults.at = Number(at);
const mapped = mapTariffRows(parseCsv(fs.readFileSync(file, 'utf8')), defaults);
console.log(`${mapped.lines.length} lines, ${mapped.skipped} rows skipped, ${mapped.errorCount || 0} problems`);
mapped.errors.slice(0, 20).forEach(e => console.log('  - ' + e));
if (dry || !mapped.lines.length) process.exit(mapped.lines.length ? 0 : 1);

try {
  const db = sql();
  await migrate(db);
  const v = await importTariff(db, { label, fiscalYear, official, source, lines: mapped.lines, importedBy: 'command line' });
  console.log('Imported and activated version', v.id || v);
} finally {
  await closeDb();
}
