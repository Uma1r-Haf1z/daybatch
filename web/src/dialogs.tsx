import { useEffect, useRef, useState } from 'react';
import type { ReactNode, SubmitEvent } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { emptyKitchen } from '../../core/engine.ts';
import type { Kitchen, OperationType } from '../../core/model.ts';
import { planKitchen } from '../../core/planning.ts';
import { sampleKitchen } from '../../core/sample.ts';
import { DayDot } from './DayDot.tsx';
import { amount, plural } from './format.ts';
import type { PageProps } from './KitchenApp.tsx';

export type DialogRequest =
  | { type: 'ingredient' | 'recipe' | 'receive'; id?: string }
  | { type: 'prepare' | 'sell' | 'portionWaste' | 'stockWaste'; id: string; quantity?: number }
  | { type: 'close' | 'reset' | 'sample' }
  | { type: 'restore'; kitchen: Kitchen };

type Props = Omit<PageProps, 'open' | 'locked'> & {
  request: DialogRequest; error: string; unconfirmed: boolean; saving: boolean;
  retry: () => Promise<boolean>; close: () => void; backup: () => void;
};
type Form = { title: string; action: string; danger?: boolean; body: ReactNode; entry: (data: FormData) => [OperationType, unknown] };

const text = (data: FormData, key: string) => String(data.get(key) ?? '');
const number = (data: FormData, key: string) => Number(data.get(key));

function Quantity({ label, value, max }: { label: string; value: number; max: number }) {
  return <label>{label}<input name="quantity" type="number" inputMode="numeric" min={1} max={max} step={1} defaultValue={Math.max(1, Math.min(value, max))} required autoFocus /></label>;
}

function RecipeLines({ state, initial }: { state: Kitchen; initial: { ingredientId: string; quantity: number }[] }) {
  const [lines, setLines] = useState(() => (initial.length ? initial : [{ ingredientId: state.ingredients[0].id, quantity: 0 }])
    .map((line, key) => ({ key, ingredientId: line.ingredientId, quantity: line.quantity ? String(line.quantity) : '' })));
  const update = (key: number, change: Partial<(typeof lines)[number]>) => setLines(lines.map(l => l.key === key ? { ...l, ...change } : l));
  const unused = state.ingredients.filter(i => !lines.some(l => l.ingredientId === i.id));
  return <fieldset className="recipe-lines">
    <legend>Ingredients for one portion</legend>
    {lines.map((line, index) => {
      const unit = state.ingredients.find(i => i.id === line.ingredientId)?.unit;
      return <div key={line.key}>
        <select name="lineIngredient" aria-label={`Ingredient ${index + 1}`} value={line.ingredientId} onChange={e => update(line.key, { ingredientId: e.target.value })}>
          {state.ingredients.map(i => <option key={i.id} value={i.id} disabled={i.id !== line.ingredientId && !unused.includes(i)}>{i.name}</option>)}
        </select>
        <input name="lineQuantity" type="number" inputMode="numeric" min={1} max={10_000_000} step={1} required placeholder={unit} aria-label={`Quantity ${index + 1} in ${unit}`}
          value={line.quantity} onChange={e => update(line.key, { quantity: e.target.value })} />
        <button type="button" className="icon-button" aria-label={`Remove ingredient ${index + 1}`} disabled={lines.length === 1} onClick={() => setLines(lines.filter(l => l !== line))}><Trash2 size={18} /></button>
      </div>;
    })}
    <button type="button" className="link" disabled={!unused.length || lines.length >= 50} onClick={() => setLines([...lines, { key: Math.max(...lines.map(l => l.key)) + 1, ingredientId: unused[0].id, quantity: '' }])}><Plus size={16} /> Add ingredient</button>
  </fieldset>;
}

function useForm({ request, state, date, backup }: Props): Form {
  const [newId] = useState(() => crypto.randomUUID());
  const [ingredientId, setIngredientId] = useState(request.type === 'receive' && request.id ? request.id : state.ingredients[0]?.id ?? '');
  const replaceConfirm = <><button type="button" className="button" onClick={backup}>Download a backup first</button>
    <label className="check"><input type="checkbox" required /> I understand this replaces everything in my kitchen</label></>;

  switch (request.type) {
    case 'ingredient': {
      const existing = state.ingredients.find(i => i.id === request.id);
      return {
        title: existing ? `Edit ${existing.name}` : 'Add an ingredient', action: existing ? 'Save changes' : 'Add ingredient',
        body: <>
          <label>Name<input name="name" defaultValue={existing?.name} required maxLength={100} autoFocus /></label>
          {existing ? <p className="hint">Measured in {existing.unit}. The unit is fixed because batches and recipes already use it.</p>
            : <label>Measured in<select name="unit"><option value="g">Grams (1.5 kg is 1500)</option><option value="ml">Millilitres (2 litres is 2000)</option><option value="each">Single items</option></select></label>}
          <label>Keep at least<input name="par" type="number" inputMode="numeric" min={0} max={10_000_000} step={1} defaultValue={existing?.par ?? 0} required /></label>
          <p className="hint">The order list tops you up to this level.</p>
        </>,
        entry: data => {
          const shared = { id: existing?.id ?? newId, name: text(data, 'name'), par: number(data, 'par') };
          return existing ? ['editIngredient', shared] : ['ingredient', { ...shared, unit: text(data, 'unit') }];
        },
      };
    }
    case 'recipe': {
      const existing = state.recipes.find(r => r.id === request.id);
      return {
        title: existing ? `Edit ${existing.name}` : 'Add a dish', action: existing ? 'Save changes' : 'Add dish',
        body: <>
          <label>Name<input name="name" defaultValue={existing?.name} required maxLength={100} autoFocus /></label>
          <div className="field-row">
            <label>Section<input name="category" defaultValue={existing?.category ?? 'Kitchen'} required maxLength={100} /></label>
            <label>Price ({state.currency})<input name="price" type="number" inputMode="decimal" min={0} max={1_000_000} step="0.01" defaultValue={existing?.price} required /></label>
            <label>Usual daily portions<input name="target" type="number" inputMode="numeric" min={0} max={10_000} step={1} defaultValue={existing?.target ?? 10} required /></label>
          </div>
          <RecipeLines state={state} initial={existing?.ingredients ?? []} />
          {existing && <p className="hint">Portions already prepared keep the name, price and cost they had.</p>}
        </>,
        entry: data => {
          const quantities = data.getAll('lineQuantity').map(Number);
          return [existing ? 'editRecipe' : 'recipe', {
            id: existing?.id ?? newId, name: text(data, 'name'), category: text(data, 'category'), price: number(data, 'price'), target: number(data, 'target'),
            ingredients: data.getAll('lineIngredient').map((id, i) => ({ ingredientId: String(id), quantity: quantities[i] })),
          }];
        },
      };
    }
    case 'receive': {
      const unit = state.ingredients.find(i => i.id === ingredientId)?.unit;
      return {
        title: 'Receive a delivery', action: 'Add to stock',
        body: <>
          <label>Ingredient<select value={ingredientId} onChange={e => setIngredientId(e.target.value)} autoFocus>{state.ingredients.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
          <div className="field-row">
            <label>Quantity{unit === 'each' ? '' : ` (${unit})`}<input name="quantity" type="number" inputMode="numeric" min={1} max={10_000_000} step={1} required /></label>
            <label>Total cost ({state.currency})<input name="totalCost" type="number" inputMode="decimal" min={0} max={1_000_000} step="0.01" required /></label>
          </div>
          <label>Use by<input name="useBy" type="date" min={date} max="2100-12-31" required /></label>
          <p className="hint">Copy the date from the label. Daybatch cannot tell whether food is safe.</p>
          <label>Supplier or batch number (optional)<input name="reference" maxLength={150} /></label>
        </>,
        entry: data => ['receive', { id: newId, ingredientId, quantity: number(data, 'quantity'), totalCost: number(data, 'totalCost'), useBy: text(data, 'useBy'), reference: text(data, 'reference') }],
      };
    }
    case 'prepare': case 'sell': case 'portionWaste': {
      const recipe = planKitchen(state, date).recipes.find(r => r.id === request.id)!;
      const entry: Form['entry'] = data => [request.type, { recipeId: recipe.id, quantity: number(data, 'quantity'), ...(request.type === 'portionWaste' ? { reason: text(data, 'reason') } : {}) }];
      if (request.type === 'prepare') return {
        title: `Prepare ${recipe.name}`, action: 'Record prep', entry,
        body: <>
          <p>You have stock for {plural(recipe.capacity, 'portion')}.</p>
          <Quantity label="Portions" value={request.quantity ?? recipe.toPrep} max={Math.min(recipe.capacity, 10_000)} />
          <dl className="amounts">{recipe.ingredients.map(line => {
            const ingredient = state.ingredients.find(i => i.id === line.ingredientId)!;
            return <div key={line.ingredientId}><dt>{ingredient.name}</dt><dd>{amount(line.quantity, ingredient.unit)} each</dd></div>;
          })}</dl>
          <p className="hint">Stock comes off the batch with the nearest use-by date, so pick that container.</p>
        </>,
      };
      return {
        title: request.type === 'sell' ? `Sell ${recipe.name}` : `Bin ${recipe.name}`, action: request.type === 'sell' ? 'Record sale' : 'Record waste', entry,
        body: <>
          <p>{plural(recipe.left, 'portion')} left to account for.</p>
          <Quantity label="Portions" value={recipe.left} max={Math.min(recipe.left, 10_000)} />
          {request.type === 'portionWaste' && <label>Reason<select name="reason"><option>Unsold</option><option>Quality issue</option><option>Preparation error</option><option>Other</option></select></label>}
        </>,
      };
    }
    case 'stockWaste': {
      const lot = state.lots.find(l => l.id === request.id)!;
      const ingredient = state.ingredients.find(i => i.id === lot.ingredientId)!;
      return {
        title: `Bin ${ingredient.name}`, action: 'Record waste',
        body: <>
          <p className="lot-line"><DayDot date={lot.useBy} /> {amount(lot.remaining, ingredient.unit)} left in this batch</p>
          <Quantity label={`Quantity${ingredient.unit === 'each' ? '' : ` (${ingredient.unit})`}`} value={lot.remaining} max={lot.remaining} />
          <label>Reason<select name="reason" defaultValue={lot.useBy < date ? 'Expired' : 'Spoiled'}><option>Expired</option><option>Spoiled</option><option>Damaged delivery</option><option>Trimmings</option><option>Other</option></select></label>
        </>,
        entry: data => ['stockWaste', { lotId: lot.id, quantity: number(data, 'quantity'), reason: text(data, 'reason') }],
      };
    }
    case 'close': {
      const items = state.days.find(d => d.date === date)?.items ?? [];
      return {
        title: 'Close the day', action: 'Close day',
        body: <>
          {items.length ? <dl className="amounts">{items.map(i => <div key={i.recipeId}><dt>{i.name}</dt><dd>{i.sold} sold, {i.wasted} binned</dd></div>)}</dl> : <p>Nothing was prepared on this day.</p>}
          <p className="hint">A closed day cannot be changed. Unused stock carries over to tomorrow.</p>
        </>,
        entry: () => ['close', {}],
      };
    }
    case 'sample': return {
      title: 'Try the sample kitchen', action: 'Load sample',
      body: <p>A made-up café with seven weeks of history and a day in progress. You can clear it whenever you like.</p>,
      entry: () => ['replace', sampleKitchen(date)],
    };
    case 'reset': return {
      title: 'Start an empty kitchen', action: 'Clear everything', danger: true,
      body: <><p>This removes all stock, dishes and history.</p>{replaceConfirm}</>,
      entry: () => ['replace', emptyKitchen()],
    };
    case 'restore': return {
      title: 'Restore this backup', action: 'Replace my kitchen', danger: true,
      body: <><p>“{request.kitchen.name}” has {plural(request.kitchen.ingredients.length, 'ingredient')}, {plural(request.kitchen.recipes.length, 'dish').replace('dishs', 'dishes')} and {plural(request.kitchen.events.length, 'log entry').replace('entrys', 'entries')}.</p>{replaceConfirm}</>,
      entry: () => ['replace', request.kitchen],
    };
  }
}

export function Dialog(props: Props) {
  const { save, error, unconfirmed, saving, busy, retry, close } = props;
  const form = useForm(props);
  const element = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = element.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(...form.entry(new FormData(event.currentTarget)));
  }
  return <dialog ref={element} aria-labelledby="dialog-title" onCancel={e => { e.preventDefault(); if (!saving) close(); }}>
    <form onSubmit={submit}>
      <header><h2 id="dialog-title">{form.title}</h2><button type="button" className="icon-button" aria-label="Close" disabled={saving} onClick={close}><X size={20} /></button></header>
      {error && <p className="alert" role="alert">{error}</p>}
      <fieldset className="dialog-body" disabled={busy}>{form.body}</fieldset>
      <footer>
        <button type="button" className="button" disabled={saving} onClick={close}>Cancel</button>
        {unconfirmed ? <button type="button" className="button primary" onClick={retry}>Retry save</button>
          : <button className={`button ${form.danger ? 'danger' : 'primary'}`} disabled={busy}>{saving ? 'Saving…' : form.action}</button>}
      </footer>
    </form>
  </dialog>;
}
