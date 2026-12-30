import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekStart } from '../core/dates.ts';
import { applyOperation, emptyKitchen } from '../core/engine.ts';
import { kitchenInsights } from '../core/insights.ts';
import type { Kitchen, OperationType } from '../core/model.ts';
import { sampleKitchen } from '../core/sample.ts';

let sequence = 0;
const run = (state: Kitchen, type: OperationType, payload: unknown, date: string) =>
  applyOperation(state, { id: `ins-${++sequence}`, date, type, payload });
function kitchen() {
  let s = run(emptyKitchen(), 'ingredient', { id: 'egg', name: 'Eggs', unit: 'each', par: 0 }, '2026-11-01');
  s = run(s, 'recipe', { id: 'omelette', name: 'Omelette', category: 'Kitchen', price: 4, target: 1, ingredients: [{ ingredientId: 'egg', quantity: 2 }] }, '2026-11-01');
  return run(s, 'receive', { id: 'a', ingredientId: 'egg', quantity: 100, totalCost: 10, useBy: '2026-12-01', reference: '' }, '2026-11-01');
}

test('weeks run Monday to Sunday', () => {
  assert.equal(weekStart('2026-11-01'), '2026-10-26');
  assert.equal(weekStart('2026-11-02'), '2026-11-02');
  assert.equal(weekStart('2026-11-08'), '2026-11-02');
});

test('a kitchen with no usage has no waste share instead of a misleading zero', () => {
  const report = kitchenInsights(kitchen(), '2026-11-04');
  assert.equal(report.wasteShare, null);
  assert.equal(report.weeks.length, 8);
  assert.deepEqual(report.byReason, []);
});

test('waste lands in its week and is split by kind, reason and share', () => {
  let s = run(kitchen(), 'stockWaste', { lotId: 'a', quantity: 10, reason: 'Spoiled' }, '2026-11-01');
  s = run(s, 'prepare', { recipeId: 'omelette', quantity: 5 }, '2026-11-02');
  s = run(s, 'sell', { recipeId: 'omelette', quantity: 4 }, '2026-11-02');
  s = run(s, 'portionWaste', { recipeId: 'omelette', quantity: 1, reason: 'Unsold' }, '2026-11-02');
  const report = kitchenInsights(s, '2026-11-04');
  assert.deepEqual(report.weeks.slice(-2), [
    { start: '2026-10-26', stockWasteCents: 100, portionWasteCents: 0 },
    { start: '2026-11-02', stockWasteCents: 0, portionWasteCents: 20 },
  ]);
  assert.deepEqual(report.byReason, [{ label: 'Spoiled', costCents: 100 }, { label: 'Unsold', costCents: 20 }]);
  assert.equal(report.revenueCents, 1600);
  assert.equal(report.wasteShare, 120 / 200);
  assert.equal(kitchenInsights(s, '2026-11-01').wasteCents, 100, 'later days are not counted');
});

test('price changes compare the two latest deliveries per unit', () => {
  let s = run(kitchen(), 'receive', { id: 'b', ingredientId: 'egg', quantity: 50, totalCost: 6, useBy: '2026-12-01', reference: '' }, '2026-11-03');
  assert.equal(kitchenInsights(s, '2026-11-03').prices[0].percent, 20);
  assert.deepEqual(kitchenInsights(s, '2026-11-02').prices, []);
  s = run(s, 'receive', { id: 'c', ingredientId: 'egg', quantity: 100, totalCost: 12, useBy: '2026-12-01', reference: '' }, '2026-11-04');
  assert.deepEqual(kitchenInsights(s, '2026-11-04').prices, [], 'an unchanged price is not reported');
});

test('the sample kitchen is valid on every weekday and shows waste falling', () => {
  for (let day = 1; day <= 7; day++) {
    const today = `2026-11-0${day}`;
    const report = kitchenInsights(sampleKitchen(today), today);
    const totals = report.weeks.map(w => w.stockWasteCents + w.portionWasteCents);
    assert.ok(totals[0] > totals[6], `${today}: ${totals}`);
    assert.ok(report.prices.length > 0);
  }
});
