import { z } from 'zod';
import { dateSchema } from './dates.ts';

export const CURRENCIES = ['INR', 'USD', 'GBP', 'EUR', 'AUD', 'CAD'] as const;

const id = z.string().min(1).max(100).regex(/^[a-zA-Z0-9_-]+$/);
const name = z.string().trim().min(1).max(100);
const quantity = z.number().int().positive().max(10_000_000);
const portions = z.number().int().positive().max(10_000);
const amount = z.number().int().min(0).max(100_000_000);
const money = z.number().min(0).max(1_000_000)
  .refine(v => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'Use at most two decimal places.');
const recipeLines = z.array(z.strictObject({ ingredientId: id, quantity })).min(1).max(50);

export const ingredientSchema = z.strictObject({ id, name, unit: z.enum(['g', 'ml', 'each']), par: amount });
const recipeFields = { id, name, category: name, price: money, target: z.number().int().min(0).max(10_000), ingredients: recipeLines };
const storedRecipeSchema = z.strictObject({ ...recipeFields, archived: z.boolean() });

const lotSchema = z.strictObject({
  id, ingredientId: id, quantity, remaining: amount,
  totalCostCents: amount, remainingCostCents: amount,
  receivedOn: dateSchema, useBy: dateSchema, reference: z.string().max(150),
});
const dayItemSchema = z.strictObject({
  recipeId: id, name, priceCents: amount,
  costCents: amount, remainingCostCents: amount, soldCostCents: amount, wasteCostCents: amount,
  prepared: amount, sold: amount, wasted: amount,
});
const daySchema = z.strictObject({ date: dateSchema, status: z.enum(['open', 'closed']), items: z.array(dayItemSchema).max(500) });

export const EVENT_TYPES = [
  'ingredient', 'editIngredient', 'recipe', 'editRecipe', 'archiveRecipe',
  'receive', 'prepare', 'sell', 'portionWaste', 'stockWaste', 'close', 'settings',
] as const;
const eventSchema = z.strictObject({
  id, date: dateSchema, type: z.enum(EVENT_TYPES), label: z.string().max(250),
  quantity: amount, unit: z.string().max(20), costCents: amount, revenueCents: amount, reason: z.string().max(150),
});

export const kitchenSchema = z.strictObject({
  schemaVersion: z.literal(1), sample: z.boolean(), name, currency: z.enum(CURRENCIES),
  ingredients: z.array(ingredientSchema).max(500),
  recipes: z.array(storedRecipeSchema).max(500),
  lots: z.array(lotSchema).max(10_000),
  days: z.array(daySchema).max(4000),
  events: z.array(eventSchema).max(15_000),
  operationIds: z.array(id).max(15_000),
});

const operation = <T extends string, P extends z.ZodType>(type: T, payload: P) =>
  z.strictObject({ id, date: dateSchema, type: z.literal(type), payload });

export const operationSchema = z.discriminatedUnion('type', [
  operation('ingredient', ingredientSchema),
  operation('editIngredient', z.strictObject({ id, name, par: amount })),
  operation('recipe', z.strictObject(recipeFields)),
  operation('editRecipe', z.strictObject(recipeFields)),
  operation('archiveRecipe', z.strictObject({ id, archived: z.boolean() })),
  operation('receive', z.strictObject({ id, ingredientId: id, quantity, totalCost: money, useBy: dateSchema, reference: z.string().trim().max(150) })),
  operation('prepare', z.strictObject({ recipeId: id, quantity: portions })),
  operation('sell', z.strictObject({ recipeId: id, quantity: portions })),
  operation('portionWaste', z.strictObject({ recipeId: id, quantity: portions, reason: name })),
  operation('stockWaste', z.strictObject({ lotId: id, quantity, reason: name })),
  operation('close', z.strictObject({})),
  operation('settings', z.strictObject({ name, currency: z.enum(CURRENCIES) })),
  operation('replace', kitchenSchema),
]);

export const snapshotSchema = z.object({ state: kitchenSchema, revision: z.number().int().nonnegative() });

export type Kitchen = z.infer<typeof kitchenSchema>;
export type Ingredient = z.infer<typeof ingredientSchema>;
export type Recipe = z.infer<typeof storedRecipeSchema>;
export type Lot = z.infer<typeof lotSchema>;
export type Day = z.infer<typeof daySchema>;
export type DayItem = z.infer<typeof dayItemSchema>;
export type KitchenEvent = z.infer<typeof eventSchema>;
export type Operation = z.infer<typeof operationSchema>;
export type OperationType = Operation['type'];
export type Snapshot = z.infer<typeof snapshotSchema>;
