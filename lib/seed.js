import { importTariff } from './tariff.js';
import { SAMPLE_LINES } from './sample-tariff.js';

export const SAMPLE_LABEL = 'Sample rates (not the official NBR tariff)';

export async function seedSampleTariff(db) {
  return importTariff(db, { label: SAMPLE_LABEL, fiscalYear: '2026-27', official: false, source: 'DutyDeck sample data', lines: SAMPLE_LINES, activate: true, importedBy: 'system' });
}
