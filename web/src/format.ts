import type { Ingredient } from '../../core/model.ts';

export const count = (value: number) => value.toLocaleString('en');
export const plural = (value: number, word: string) => `${count(value)} ${word}${value === 1 ? '' : 's'}`;
export const amount = (value: number, unit: Ingredient['unit']) => unit === 'each' ? count(value) : `${count(value)} ${unit}`;

export function money(cents: number, currency: string, digits = 2) {
  return new Intl.NumberFormat('en', { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(cents / 100);
}
export function showDate(date: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
}
export function download(text: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement('a'), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
