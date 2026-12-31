/* The Bangladesh tariff that ships with the app (data/bd-tariff-2026-27.csv).
   It is loaded once, on the first request after a deploy, unless an admin has
   already activated a tariff. To ship a corrected file, change it and raise
   the revision: that replaces an older bundled one, never an admin's import. */
import fs from 'node:fs';
import { parseCsv, mapTariffRows, importTariff } from './tariff.js';

export const BUNDLED = {
  key: 'bundled_tariff',
  revision: '2026-27.2',
  label: 'Bangladesh Customs Tariff 2026-27',
  fiscalYear: '2026-27',
  importedBy: 'bundled',
  source: 'NBR First Schedule 2026-27 (codes, CD); customs.gov.bd online tariff, 23 Dec 2026 (CD, RD, SD, VAT, AIT); Finance Ordinance 2025 and SRO 181/2025, 139/2026 (AT)'
};

export function bundledLines() {
  const csv = fs.readFileSync(new URL('../data/bd-tariff-2026-27.csv', import.meta.url), 'utf8');
  const m = mapTariffRows(parseCsv(csv));
  if (m.errors.length || !m.lines.length) throw new Error('bundled tariff: ' + (m.errors[0] || 'no lines'));
  return m.lines;
}

const loaded = async db => {
  const r = await db`select value from dd_meta where key = ${BUNDLED.key}`;
  return r.length > 0 && r[0].value === BUNDLED.revision;
};

export async function loadBundledTariff(db) {
  if (await loaded(db)) return false;
  return db.begin(async tx => {
    // one instance at a time, so parallel cold starts don't load it twice
    await tx`select pg_advisory_xact_lock(726202602)`;
    if (await loaded(tx)) return false;
    const act = await tx`select imported_by from tariff_versions where active limit 1`;
    // a preview site may share the live database: never swap the live tariff from there
    if (process.env.VERCEL_ENV === 'preview' && act.length) return false;
    const free = !act.length || act[0].imported_by === BUNDLED.importedBy;
    if (free) await importTariff(tx, { ...BUNDLED, official: true, lines: bundledLines(), activate: true });
    await tx`insert into dd_meta (key, value) values (${BUNDLED.key}, ${BUNDLED.revision})
             on conflict (key) do update set value = excluded.value`;
    return free;
  });
}
