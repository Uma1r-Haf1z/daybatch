import { shiftDate, weekStart } from './dates.ts';
import type { Kitchen, KitchenEvent } from './model.ts';

const isWaste = (event: KitchenEvent) => event.type === 'stockWaste' || event.type === 'portionWaste';
const sumCost = (events: KitchenEvent[]) => events.reduce((sum, e) => sum + e.costCents, 0);

function rank(events: KitchenEvent[], key: (event: KitchenEvent) => string) {
  const totals = new Map<string, number>();
  for (const event of events) totals.set(key(event), (totals.get(key(event)) ?? 0) + event.costCents);
  return [...totals].map(([label, costCents]) => ({ label, costCents }))
    .filter(x => x.costCents > 0)
    .sort((a, b) => b.costCents - a.costCents || a.label.localeCompare(b.label));
}

/** Compares the two latest priced deliveries of each ingredient, by cost per unit. */
export function priceChanges(kitchen: Kitchen, date: string) {
  return kitchen.ingredients.flatMap(ingredient => {
    const priced = kitchen.lots
      .filter(l => l.ingredientId === ingredient.id && l.receivedOn <= date && l.totalCostCents > 0)
      .sort((a, b) => a.receivedOn.localeCompare(b.receivedOn));
    const [previous, latest] = priced.slice(-2);
    if (!previous || !latest) return [];
    const before = previous.totalCostCents / previous.quantity;
    const now = latest.totalCostCents / latest.quantity;
    const percent = Math.round((now / before - 1) * 100);
    return percent === 0 ? [] : [{ ingredientId: ingredient.id, name: ingredient.name, unit: ingredient.unit, beforeCents: before, nowCents: now, percent, receivedOn: latest.receivedOn }];
  }).sort((a, b) => Math.abs(b.percent) - Math.abs(a.percent));
}

/** Waste, sales and price movement over whole weeks (Monday to Sunday) up to `date`. */
export function kitchenInsights(kitchen: Kitchen, date: string, weekCount = 8) {
  const lastWeek = weekStart(date);
  const starts = Array.from({ length: weekCount }, (_, i) => shiftDate(lastWeek, (i - weekCount + 1) * 7));
  const events = kitchen.events.filter(e => e.date >= starts[0] && e.date <= date);
  const waste = events.filter(isWaste);
  const weeks = starts.map(start => {
    const inWeek = events.filter(e => weekStart(e.date) === start);
    return {
      start,
      stockWasteCents: sumCost(inWeek.filter(e => e.type === 'stockWaste')),
      portionWasteCents: sumCost(inWeek.filter(e => e.type === 'portionWaste')),
    };
  });
  const sales = events.filter(e => e.type === 'sell');
  const wasteCents = sumCost(waste);
  const soldCostCents = sumCost(sales);
  const used = wasteCents + soldCostCents;
  return {
    weeks, wasteCents, soldCostCents,
    revenueCents: sales.reduce((sum, e) => sum + e.revenueCents, 0),
    /** Share of all ingredient cost used that ended in the bin; null before anything is used. */
    wasteShare: used ? wasteCents / used : null,
    byReason: rank(waste, e => e.reason),
    byItem: rank(waste, e => e.label),
    prices: priceChanges(kitchen, date),
  };
}
