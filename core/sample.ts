import { localDate, shiftDate } from './dates.ts';
import { applyOperation, emptyKitchen } from './engine.ts';
import type { Ingredient, Kitchen, OperationType } from './model.ts';

const ingredients: Ingredient[] = [
  { id: 'dough', name: 'Flatbread dough', unit: 'each', par: 30 },
  { id: 'paneer', name: 'Paneer', unit: 'g', par: 1500 },
  { id: 'spinach', name: 'Spinach', unit: 'g', par: 800 },
  { id: 'chickpeas', name: 'Cooked chickpeas', unit: 'g', par: 2000 },
  { id: 'milk', name: 'Whole milk', unit: 'ml', par: 5000 },
  { id: 'tea', name: 'Assam tea', unit: 'g', par: 300 },
];
const recipes = [
  { id: 'wrap', name: 'Paneer wrap', category: 'Kitchen', price: 190, target: 24, ingredients: [{ ingredientId: 'dough', quantity: 1 }, { ingredientId: 'paneer', quantity: 90 }, { ingredientId: 'spinach', quantity: 25 }] },
  { id: 'chaat', name: 'Chickpea chaat', category: 'Kitchen', price: 140, target: 18, ingredients: [{ ingredientId: 'chickpeas', quantity: 160 }, { ingredientId: 'spinach', quantity: 20 }] },
  { id: 'chai', name: 'Masala chai', category: 'Drinks', price: 60, target: 40, ingredients: [{ ingredientId: 'milk', quantity: 150 }, { ingredientId: 'tea', quantity: 4 }] },
];
/** Cost of one unit in rupees. */
const unitCost: Record<string, number> = { dough: 12, paneer: 0.42, spinach: 0.09, chickpeas: 0.11, milk: 0.07, tea: 0.9 };

/** A fictional café: seven past weeks of service, plus a day in progress. */
export function sampleKitchen(today = localDate()): Kitchen {
  let state: Kitchen = { ...emptyKitchen(), name: 'Corner House Café', sample: true };
  let sequence = 0;
  const run = (type: OperationType, date: string, payload: unknown) => {
    state = applyOperation(state, { id: `sample-${++sequence}`, date, type, payload });
  };
  const receive = (id: string, ingredientId: string, quantity: number, date: string, useBy: string, priceFactor = 1) =>
    run('receive', date, { id, ingredientId, quantity, totalCost: Math.round(quantity * unitCost[ingredientId] * priceFactor), useBy, reference: 'Sample supplier' });

  for (const ingredient of ingredients) run('ingredient', shiftDate(today, -49), ingredient);
  for (const recipe of recipes) run('recipe', shiftDate(today, -49), recipe);

  const wastedPortions = [6, 5, 6, 4, 3, 3, 2];
  const spoiledSpinach = [300, 420, 260, 300, 160, 180, 90];
  for (let week = 0; week < 7; week++) {
    const date = shiftDate(today, -7 * (7 - week));
    const made = [22, 16, 36].map((base, i) => base + ((week * (i + 2)) % 5));
    const needs = new Map<string, number>([['spinach', spoiledSpinach[week]]]);
    recipes.forEach((recipe, i) => recipe.ingredients.forEach(line =>
      needs.set(line.ingredientId, (needs.get(line.ingredientId) ?? 0) + line.quantity * made[i])));
    for (const [ingredientId, quantity] of needs) receive(`w${week}-${ingredientId}`, ingredientId, quantity, date, shiftDate(date, 2));
    recipes.forEach((recipe, i) => {
      const wasted = i === 0 ? wastedPortions[week] : 1;
      run('prepare', date, { recipeId: recipe.id, quantity: made[i] });
      run('sell', date, { recipeId: recipe.id, quantity: made[i] - wasted });
      run('portionWaste', date, { recipeId: recipe.id, quantity: wasted, reason: week % 3 === 1 ? 'Preparation error' : 'Unsold' });
    });
    run('stockWaste', date, { lotId: `w${week}-spinach`, quantity: spoiledSpinach[week], reason: 'Spoiled' });
    run('close', date, {});
  }

  const delivery = shiftDate(today, -2);
  receive('dough-new', 'dough', 40, delivery, shiftDate(today, 2));
  receive('paneer-old', 'paneer', 900, delivery, today, 1.12);
  receive('paneer-new', 'paneer', 2400, shiftDate(today, -1), shiftDate(today, 4), 1.12);
  receive('spinach-old', 'spinach', 350, delivery, shiftDate(today, -1));
  receive('spinach-new', 'spinach', 900, shiftDate(today, -1), shiftDate(today, 1), 0.92);
  receive('chickpeas-new', 'chickpeas', 1800, delivery, shiftDate(today, 1));
  receive('milk-new', 'milk', 8000, shiftDate(today, -1), shiftDate(today, 3), 1.05);
  receive('tea-new', 'tea', 500, delivery, shiftDate(today, 120));
  run('prepare', today, { recipeId: 'wrap', quantity: 9 });
  run('sell', today, { recipeId: 'wrap', quantity: 6 });
  run('prepare', today, { recipeId: 'chai', quantity: 20 });
  run('sell', today, { recipeId: 'chai', quantity: 17 });
  run('portionWaste', today, { recipeId: 'chai', quantity: 1, reason: 'Quality issue' });
  return state;
}
