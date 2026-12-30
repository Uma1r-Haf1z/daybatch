import { kitchenSchema, operationSchema } from './model.ts';
import type { Day, DayItem, Kitchen, KitchenEvent, Lot, Operation } from './model.ts';

/** A rule of the kitchen was broken. The message is safe to show to the user. */
export class DomainError extends Error {
  override name = 'DomainError';
}

export function emptyKitchen(): Kitchen {
  return {
    schemaVersion: 1, sample: false, name: 'My kitchen', currency: 'INR',
    ingredients: [], recipes: [], lots: [], days: [], events: [], operationIds: [],
  };
}

function assertUnique(values: string[], label: string) {
  if (new Set(values).size !== values.length) throw new DomainError(`Duplicate ${label}.`);
}

const portionsLeft = (item: DayItem) => item.prepared - item.sold - item.wasted;

/** Checks shape, references and that every quantity and cent still adds up. */
export function validateKitchen(input: unknown): Kitchen {
  const kitchen = kitchenSchema.parse(input);
  assertUnique(kitchen.ingredients.map(x => x.id), 'ingredient ID');
  assertUnique(kitchen.recipes.map(x => x.id), 'recipe ID');
  assertUnique(kitchen.lots.map(x => x.id), 'batch ID');
  assertUnique(kitchen.days.map(x => x.date), 'day');
  assertUnique(kitchen.events.map(x => x.id), 'event ID');
  assertUnique(kitchen.operationIds, 'operation ID');

  const ingredientIds = new Set(kitchen.ingredients.map(x => x.id));
  const recipeIds = new Set(kitchen.recipes.map(x => x.id));
  for (const lot of kitchen.lots) {
    if (!ingredientIds.has(lot.ingredientId)) throw new DomainError('Missing ingredient reference in stock.');
    const emptyButCosted = lot.remaining === 0 && lot.remainingCostCents !== 0;
    if (lot.remaining > lot.quantity || lot.useBy < lot.receivedOn || lot.remainingCostCents > lot.totalCostCents || emptyButCosted) {
      throw new DomainError('Invalid batch balance, cost or dates.');
    }
  }
  for (const recipe of kitchen.recipes) {
    assertUnique(recipe.ingredients.map(x => x.ingredientId), 'recipe ingredient');
    if (recipe.ingredients.some(x => !ingredientIds.has(x.ingredientId))) throw new DomainError('Missing ingredient reference in recipe.');
  }
  for (const day of kitchen.days) {
    assertUnique(day.items.map(x => x.recipeId), 'day recipe');
    for (const item of day.items) {
      if (!recipeIds.has(item.recipeId)) throw new DomainError('Missing recipe reference in day.');
      const left = portionsLeft(item);
      if (left < 0 || (day.status === 'closed' && left !== 0)) throw new DomainError('Invalid portion balance.');
      const costed = item.remainingCostCents + item.soldCostCents + item.wasteCostCents;
      if (costed !== item.costCents || (left === 0 && item.remainingCostCents !== 0)) throw new DomainError('Invalid portion cost balance.');
    }
  }
  return kitchen;
}

/** Batches that may be cooked with on `date`, earliest use-by first. */
export function usableLots(kitchen: Kitchen, ingredientId: string, date: string): Lot[] {
  return kitchen.lots
    .filter(l => l.ingredientId === ingredientId && l.remaining > 0 && l.useBy >= date && l.receivedOn <= date)
    .sort((a, b) => a.useBy.localeCompare(b.useBy) || a.receivedOn.localeCompare(b.receivedOn) || a.id.localeCompare(b.id));
}

/** Removes stock and returns its share of the batch cost. The last unit takes whatever cents are left. */
function takeFromLot(lot: Lot, quantity: number): number {
  const cost = Math.round(lot.remainingCostCents * quantity / lot.remaining);
  lot.remaining -= quantity;
  lot.remainingCostCents -= cost;
  return cost;
}

type Payload<T extends Operation['type']> = Extract<Operation, { type: T }>['payload'];
type Context = { kitchen: Kitchen; date: string; event: KitchenEvent };
type Handlers = { [T in Exclude<Operation['type'], 'replace'>]: (context: Context, payload: Payload<T>) => void };

function openDay({ kitchen, date }: Context): Day {
  let day = kitchen.days.find(d => d.date === date);
  if (day?.status === 'closed') throw new DomainError('This day is closed. Its records cannot be changed.');
  if (!day) {
    day = { date, status: 'open', items: [] };
    kitchen.days.push(day);
  }
  return day;
}

function find<T extends { id: string }>(items: T[], id: string, label: string): T {
  const found = items.find(x => x.id === id);
  if (!found) throw new DomainError(`${label} not found.`);
  return found;
}

function assertNameFree(items: { id: string; name: string }[], id: string, name: string, label: string) {
  if (items.some(x => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) throw new DomainError(`This ${label} already exists.`);
}

function assertRecipeLines(kitchen: Kitchen, lines: Payload<'recipe'>['ingredients']) {
  assertUnique(lines.map(x => x.ingredientId), 'recipe ingredient');
  for (const line of lines) find(kitchen.ingredients, line.ingredientId, 'Recipe ingredient');
}

function settlePortions(context: Context, recipeId: string, quantity: number, outcome: 'sold' | 'wasted') {
  const item = openDay(context).items.find(x => x.recipeId === recipeId);
  if (!item) throw new DomainError('Prepare this recipe first.');
  const left = portionsLeft(item);
  if (quantity > left) throw new DomainError('Quantity exceeds remaining prepared portions.');
  const cost = Math.round(item.remainingCostCents * quantity / left);
  item.remainingCostCents -= cost;
  item[outcome] += quantity;
  item[outcome === 'sold' ? 'soldCostCents' : 'wasteCostCents'] += cost;
  Object.assign(context.event, {
    label: item.name, quantity, unit: 'portions', costCents: cost,
    revenueCents: outcome === 'sold' ? item.priceCents * quantity : 0,
  });
}

const handlers: Handlers = {
  ingredient({ kitchen, event }, payload) {
    if (kitchen.ingredients.some(x => x.id === payload.id)) throw new DomainError('This ingredient already exists.');
    assertNameFree(kitchen.ingredients, payload.id, payload.name, 'ingredient');
    kitchen.ingredients.push(payload);
    event.label = payload.name;
  },
  editIngredient({ kitchen, event }, payload) {
    const ingredient = find(kitchen.ingredients, payload.id, 'Ingredient');
    assertNameFree(kitchen.ingredients, payload.id, payload.name, 'ingredient');
    Object.assign(ingredient, payload);
    event.label = payload.name;
  },
  recipe({ kitchen, event }, payload) {
    if (kitchen.recipes.some(x => x.id === payload.id)) throw new DomainError('This recipe already exists.');
    assertNameFree(kitchen.recipes, payload.id, payload.name, 'recipe');
    assertRecipeLines(kitchen, payload.ingredients);
    kitchen.recipes.push({ ...payload, archived: false });
    event.label = payload.name;
  },
  // Days keep their own copy of the name and price, so editing never rewrites history.
  editRecipe({ kitchen, event }, payload) {
    const recipe = find(kitchen.recipes, payload.id, 'Recipe');
    assertNameFree(kitchen.recipes, payload.id, payload.name, 'recipe');
    assertRecipeLines(kitchen, payload.ingredients);
    Object.assign(recipe, payload);
    event.label = payload.name;
  },
  archiveRecipe({ kitchen, event }, payload) {
    const recipe = find(kitchen.recipes, payload.id, 'Recipe');
    recipe.archived = payload.archived;
    event.label = recipe.name;
    event.reason = payload.archived ? 'Taken off the menu' : 'Back on the menu';
  },
  receive(context, payload) {
    const { kitchen, date, event } = context;
    openDay(context);
    const ingredient = find(kitchen.ingredients, payload.ingredientId, 'Ingredient');
    if (kitchen.lots.some(x => x.id === payload.id)) throw new DomainError('This batch already exists.');
    if (payload.useBy < date) throw new DomainError('Use-by date cannot precede receipt date.');
    const { totalCost, ...lot } = payload;
    const costCents = Math.round(totalCost * 100);
    kitchen.lots.push({ ...lot, remaining: lot.quantity, totalCostCents: costCents, remainingCostCents: costCents, receivedOn: date });
    Object.assign(event, { label: ingredient.name, quantity: lot.quantity, unit: ingredient.unit, costCents });
  },
  prepare(context, { recipeId, quantity }) {
    const { kitchen, date, event } = context;
    const day = openDay(context);
    const recipe = find(kitchen.recipes, recipeId, 'Recipe');
    if (recipe.archived) throw new DomainError('This recipe is off the menu. Put it back before preparing it.');

    const picks: { lot: Lot; quantity: number }[] = [];
    for (const line of recipe.ingredients) {
      let needed = line.quantity * quantity;
      for (const lot of usableLots(kitchen, line.ingredientId, date)) {
        if (needed === 0) break;
        const taken = Math.min(needed, lot.remaining);
        picks.push({ lot, quantity: taken });
        needed -= taken;
      }
      if (needed > 0) {
        const ingredient = find(kitchen.ingredients, line.ingredientId, 'Ingredient');
        throw new DomainError(`Stock shortage: need ${needed.toLocaleString('en')} more ${ingredient.unit} of ${ingredient.name}. Expired and future receipts are excluded.`);
      }
    }
    const costCents = picks.reduce((sum, pick) => sum + takeFromLot(pick.lot, pick.quantity), 0);

    let item = day.items.find(x => x.recipeId === recipe.id);
    if (!item) {
      item = {
        recipeId: recipe.id, name: recipe.name, priceCents: Math.round(recipe.price * 100),
        costCents: 0, remainingCostCents: 0, soldCostCents: 0, wasteCostCents: 0, prepared: 0, sold: 0, wasted: 0,
      };
      day.items.push(item);
    }
    item.prepared += quantity;
    item.costCents += costCents;
    item.remainingCostCents += costCents;
    Object.assign(event, { label: recipe.name, quantity, unit: 'portions', costCents });
  },
  sell(context, payload) {
    settlePortions(context, payload.recipeId, payload.quantity, 'sold');
  },
  portionWaste(context, payload) {
    settlePortions(context, payload.recipeId, payload.quantity, 'wasted');
    context.event.reason = payload.reason;
  },
  stockWaste(context, payload) {
    const { kitchen, date, event } = context;
    openDay(context);
    const lot = find(kitchen.lots, payload.lotId, 'Batch');
    if (lot.receivedOn > date) throw new DomainError('Batch was not received on this date.');
    if (payload.quantity > lot.remaining) throw new DomainError('Quantity exceeds remaining batch stock.');
    const ingredient = find(kitchen.ingredients, lot.ingredientId, 'Ingredient');
    const costCents = takeFromLot(lot, payload.quantity);
    Object.assign(event, { label: ingredient.name, quantity: payload.quantity, unit: ingredient.unit, reason: payload.reason, costCents });
  },
  close(context) {
    const day = openDay(context);
    if (day.items.some(portionsLeft)) throw new DomainError('There are unaccounted portions. Record sales or waste before closing.');
    day.status = 'closed';
    context.event.label = 'Day closed';
  },
  settings({ kitchen, event }, payload) {
    const hasMoney = kitchen.events.some(e => e.costCents || e.revenueCents);
    if (kitchen.currency !== payload.currency && hasMoney) {
      throw new DomainError('Currency cannot change after monetary activity. Start a new kitchen for a different currency.');
    }
    kitchen.name = payload.name;
    kitchen.currency = payload.currency;
    event.label = 'Kitchen settings updated';
  },
};

/** Applies one operation and returns a new kitchen. Repeating an operation ID changes nothing. */
export function applyOperation(current: Kitchen, raw: unknown): Kitchen {
  const op = operationSchema.parse(raw);
  if (current.operationIds.includes(op.id)) return current;
  if (op.type === 'replace') {
    const restored = validateKitchen(op.payload);
    return validateKitchen({ ...restored, operationIds: [...restored.operationIds.filter(x => x !== op.id), op.id] });
  }
  const kitchen = structuredClone(current);
  const event: KitchenEvent = { id: op.id, date: op.date, type: op.type, label: '', quantity: 0, unit: '', costCents: 0, revenueCents: 0, reason: '' };
  const handle = handlers[op.type] as (context: Context, payload: Operation['payload']) => void;
  handle({ kitchen, date: op.date, event }, op.payload);
  kitchen.events.push(event);
  kitchen.operationIds.push(op.id);
  return validateKitchen(kitchen);
}
