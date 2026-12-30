import { dateSchema, shiftDate, weekday } from './dates.ts';
import { usableLots } from './engine.ts';
import type { Kitchen, Recipe } from './model.ts';

const HISTORY_DAYS = 4;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return Math.ceil(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2);
}

function usableStock(kitchen: Kitchen, ingredientId: string, date: string): number {
  return usableLots(kitchen, ingredientId, date).reduce((sum, lot) => sum + lot.remaining, 0);
}

function planRecipe(kitchen: Kitchen, recipe: Recipe, date: string) {
  const history = kitchen.days
    .filter(d => d.status === 'closed' && d.date < date && weekday(d.date) === weekday(date) && d.items.some(x => x.recipeId === recipe.id))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, HISTORY_DAYS);
  const suggested = history.length
    ? median(history.map(d => d.items.find(x => x.recipeId === recipe.id)!.sold))
    : recipe.target;
  const item = kitchen.days.find(d => d.date === date)?.items.find(x => x.recipeId === recipe.id);
  const capacity = Math.min(...recipe.ingredients.map(line => Math.floor(usableStock(kitchen, line.ingredientId, date) / line.quantity)));
  return {
    ...recipe, item, suggested, capacity,
    toPrep: recipe.archived ? 0 : Math.max(0, suggested - (item?.prepared ?? 0)),
    left: item ? item.prepared - item.sold - item.wasted : 0,
    historyDates: history.map(d => d.date),
  };
}

/** What to cook on `date`, and what to buy for it. */
export function planKitchen(kitchen: Kitchen, date: string) {
  dateSchema.parse(date);
  const recipes = kitchen.recipes.map(recipe => planRecipe(kitchen, recipe, date));
  const shopping = kitchen.ingredients.map(ingredient => {
    const usable = usableStock(kitchen, ingredient.id, date);
    const required = recipes.reduce((sum, r) => sum + (r.ingredients.find(x => x.ingredientId === ingredient.id)?.quantity ?? 0) * r.toPrep, 0);
    const shortfall = Math.max(0, required - usable);
    // Cook the plan first, then refill the shelf to its minimum.
    const toMinimum = Math.max(0, ingredient.par - Math.max(0, usable - required));
    return { ingredientId: ingredient.id, name: ingredient.name, unit: ingredient.unit, usable, required, shortfall, toMinimum, order: shortfall + toMinimum };
  });
  return { recipes, shopping, day: kitchen.days.find(d => d.date === date) };
}

/** Batches due today or tomorrow, with the dishes on the menu that would use them up. */
export function useFirst(kitchen: Kitchen, date: string) {
  const limit = shiftDate(date, 1);
  const { recipes } = planKitchen(kitchen, date);
  return kitchen.lots
    .filter(lot => lot.remaining > 0 && lot.receivedOn <= date && lot.useBy <= limit)
    .sort((a, b) => a.useBy.localeCompare(b.useBy) || a.id.localeCompare(b.id))
    .map(lot => {
      const expired = lot.useBy < date;
      const ideas = expired ? [] : recipes.flatMap(recipe => {
        const perPortion = recipe.ingredients.find(x => x.ingredientId === lot.ingredientId)?.quantity;
        if (!perPortion || recipe.archived) return [];
        const portions = Math.min(Math.ceil(lot.remaining / perPortion), recipe.capacity);
        return portions > 0 ? [{ recipeId: recipe.id, name: recipe.name, portions }] : [];
      });
      return { lot, expired, ideas };
    });
}
