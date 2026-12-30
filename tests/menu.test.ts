import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOperation, emptyKitchen } from '../core/engine.ts';
import { planKitchen, useFirst } from '../core/planning.ts';
import type { Kitchen, OperationType } from '../core/model.ts';

const TODAY = '2026-11-06';
let sequence = 0;
const run = (state: Kitchen, type: OperationType, payload: unknown, date = TODAY) =>
  applyOperation(state, { id: `menu-${++sequence}`, date, type, payload });

const soup = { id: 'soup', name: 'Soup', category: 'Kitchen', price: 5, target: 4, ingredients: [{ ingredientId: 'leek', quantity: 100 }] };
function kitchen() {
  let s = run(emptyKitchen(), 'ingredient', { id: 'leek', name: 'Leek', unit: 'g', par: 500 });
  s = run(s, 'ingredient', { id: 'oil', name: 'Oil', unit: 'ml', par: 0 });
  s = run(s, 'recipe', soup);
  return run(s, 'receive', { id: 'lot', ingredientId: 'leek', quantity: 1000, totalCost: 10, useBy: TODAY, reference: '' });
}

test('editing a recipe changes future prep but not portions already recorded', () => {
  let s = run(kitchen(), 'prepare', { recipeId: 'soup', quantity: 2 });
  s = run(s, 'editRecipe', { ...soup, name: 'Leek soup', price: 9, ingredients: [{ ingredientId: 'leek', quantity: 200 }] });
  assert.deepEqual([s.days[0].items[0].name, s.days[0].items[0].priceCents], ['Soup', 500]);
  s = run(s, 'prepare', { recipeId: 'soup', quantity: 1 });
  assert.equal(s.lots[0].remaining, 600);
});

test('edits reject unknown items, missing ingredients and names already in use', () => {
  const s = kitchen();
  assert.throws(() => run(s, 'editRecipe', { ...soup, id: 'ghost' }), /not found/i);
  assert.throws(() => run(s, 'editRecipe', { ...soup, ingredients: [{ ingredientId: 'ghost', quantity: 1 }] }), /not found/i);
  assert.throws(() => run(s, 'editIngredient', { id: 'oil', name: 'LEEK', par: 0 }), /exists/i);
  const renamed = run(s, 'editIngredient', { id: 'leek', name: 'Leeks', par: 900 });
  assert.deepEqual(renamed.ingredients[0], { id: 'leek', name: 'Leeks', unit: 'g', par: 900 });
});

test('a recipe off the menu cannot be prepared or planned until it returns', () => {
  let s = run(kitchen(), 'archiveRecipe', { id: 'soup', archived: true });
  assert.throws(() => run(s, 'prepare', { recipeId: 'soup', quantity: 1 }), /off the menu/i);
  assert.equal(planKitchen(s, TODAY).recipes[0].toPrep, 0);
  assert.deepEqual(useFirst(s, TODAY)[0].ideas, []);
  s = run(s, 'archiveRecipe', { id: 'soup', archived: false });
  assert.equal(run(s, 'prepare', { recipeId: 'soup', quantity: 1 }).days[0].items[0].prepared, 1);
});

test('the order list covers the plan first, then refills to the minimum', () => {
  let s = kitchen();
  assert.deepEqual(pick(s), { shortfall: 0, toMinimum: 0, order: 0 });
  s = run(s, 'editRecipe', { ...soup, target: 8 });
  assert.deepEqual(pick(s), { shortfall: 0, toMinimum: 300, order: 300 });
  s = run(s, 'editRecipe', { ...soup, target: 12 });
  assert.deepEqual(pick(s), { shortfall: 200, toMinimum: 500, order: 700 });

  function pick(state: Kitchen) {
    const { shortfall, toMinimum, order } = planKitchen(state, TODAY).shopping[0];
    return { shortfall, toMinimum, order };
  }
});

test('batches due soon suggest dishes that use them; expired batches never do', () => {
  let s = run(kitchen(), 'receive', { id: 'old', ingredientId: 'leek', quantity: 100, totalCost: 1, useBy: '2026-11-04', reference: '' }, '2026-11-03');
  s = run(s, 'receive', { id: 'later', ingredientId: 'leek', quantity: 100, totalCost: 1, useBy: '2026-11-09', reference: '' });
  const list = useFirst(s, TODAY);
  assert.deepEqual(list.map(x => [x.lot.id, x.expired]), [['old', true], ['lot', false]]);
  assert.deepEqual(list[0].ideas, []);
  assert.deepEqual(list[1].ideas, [{ recipeId: 'soup', name: 'Soup', portions: 10 }]);
});
