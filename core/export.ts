import { validateKitchen } from './engine.ts';
import type { Kitchen } from './model.ts';

export function backupText(state: Kitchen): string {
  return JSON.stringify({ format: 'daybatch-backup', version: 1, exportedAt: new Date().toISOString(), state });
}

export function parseBackup(text: string): Kitchen {
  let value: { format?: unknown; version?: unknown; state?: unknown } | null;
  try { value = JSON.parse(text); } catch { throw new Error('This file is not a Daybatch backup.'); }
  if (value?.format !== 'daybatch-backup' || value.version !== 1) throw new Error('This file is not a Daybatch backup.');
  return validateKitchen(value.state);
}

function csvCell(value: string | number): string {
  const text = String(value);
  // A leading apostrophe stops spreadsheets from running the text as a formula.
  const safe = /^[=+@\-\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function activityCsv(state: Kitchen): string {
  const header = ['Date', 'Action', 'Item', 'Quantity', 'Unit', 'Ingredient cost', 'Sales', 'Currency', 'Reason'];
  const rows = state.events.map(e => [
    e.date, e.type, e.label, e.quantity, e.unit,
    (e.costCents / 100).toFixed(2), (e.revenueCents / 100).toFixed(2), state.currency, e.reason,
  ]);
  return '\uFEFF' + [header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
}
