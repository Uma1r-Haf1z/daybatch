import { Printer } from 'lucide-react';
import { planKitchen, useFirst } from '../../../core/planning.ts';
import { DayDot } from '../DayDot.tsx';
import { amount, count, money, plural } from '../format.ts';
import type { PageProps } from '../KitchenApp.tsx';

function Welcome({ open, busy }: PageProps) {
  return <section className="panel welcome">
    <h2>Set up your kitchen</h2>
    <ol><li>Add the ingredients you keep in stock.</li><li>Receive a delivery with its cost and use-by date.</li><li>Add a dish, and Daybatch works out what to prep and order.</li></ol>
    <div className="actions"><button className="button primary" disabled={busy} onClick={() => open({ type: 'ingredient' })}>Add first ingredient</button><button className="button" disabled={busy} onClick={() => open({ type: 'sample' })}>Try the sample kitchen</button></div>
  </section>;
}

export function Today(props: PageProps) {
  const { state, date, open, locked } = props;
  if (!state.ingredients.length) return <Welcome {...props} />;

  const plan = planKitchen(state, date);
  const closed = plan.day?.status === 'closed';
  const items = plan.day?.items ?? [];
  const total = (key: 'prepared' | 'sold' | 'wasted') => items.reduce((sum, i) => sum + i[key], 0);
  const left = total('prepared') - total('sold') - total('wasted');
  const sales = items.reduce((sum, i) => sum + i.sold * i.priceCents, 0);
  const waste = state.events.filter(e => e.date === date && (e.type === 'portionWaste' || e.type === 'stockWaste')).reduce((sum, e) => sum + e.costCents, 0);
  const dishes = plan.recipes.filter(r => !r.archived || r.item);
  const due = useFirst(state, date);
  const order = plan.shopping.filter(i => i.order > 0);

  return <>
    <dl className="figures">
      <div><dt>Prepared</dt><dd>{count(total('prepared'))}</dd></div>
      <div><dt>Sold</dt><dd>{count(total('sold'))}</dd></div>
      <div className={left ? 'pending' : ''}><dt>Left to account for</dt><dd>{count(left)}</dd></div>
      <div><dt>Sales</dt><dd>{money(sales, state.currency)}</dd></div>
      <div><dt>Waste at cost</dt><dd>{money(waste, state.currency)}</dd></div>
    </dl>
    <div className="today-grid">
      <section className="panel prep">
        <header><h2>Prep list</h2><button className="icon-button no-print" aria-label="Print prep list" title="Print prep list" onClick={() => window.print()}><Printer size={18} /></button></header>
        {!dishes.length && <div className="empty"><p>Add a dish to see how much to prep.</p><button className="button" disabled={locked} onClick={() => open({ type: 'recipe' })}>Add a dish</button></div>}
        <ul>{dishes.map(dish => {
          const prepared = dish.item?.prepared ?? 0;
          return <li key={dish.id}>
            <div className="dish"><h3>{dish.name}</h3>
              <p>{dish.archived ? 'Off the menu' : dish.historyDates.length ? `Plan ${dish.suggested}, from your last ${plural(dish.historyDates.length, 'matching weekday')}` : `Plan ${dish.suggested}, your usual amount`}</p>
            </div>
            <div className="progress">
              <progress max={Math.max(1, dish.suggested)} value={Math.min(prepared, Math.max(1, dish.suggested))} aria-label={`${dish.name} prepared`} />
              <p><strong>{prepared} of {dish.suggested}</strong> prepared, {dish.left} left to sell</p>
            </div>
            <div className="actions no-print">
              <button className="button" disabled={locked || dish.archived || dish.capacity < 1} onClick={() => open({ type: 'prepare', id: dish.id })} aria-label={`Prep ${dish.name}`}>{dish.capacity < 1 && !dish.archived ? 'No stock' : 'Prep'}</button>
              <button className="button" disabled={locked || !dish.left} onClick={() => open({ type: 'sell', id: dish.id })} aria-label={`Sell ${dish.name}`}>Sell</button>
              <button className="button" disabled={locked || !dish.left} onClick={() => open({ type: 'portionWaste', id: dish.id })} aria-label={`Bin ${dish.name}`}>Bin</button>
            </div>
          </li>;
        })}</ul>
      </section>
      <div className="side">
        <section className="panel use-first">
          <h2>Use first</h2>
          {!due.length && <p className="quiet">Nothing is due today or tomorrow.</p>}
          <ul>{due.map(({ lot, expired, ideas }) => {
            const ingredient = state.ingredients.find(i => i.id === lot.ingredientId)!;
            return <li key={lot.id}>
              <DayDot date={lot.useBy} />
              <div><h3>{ingredient.name}, {amount(lot.remaining, ingredient.unit)}</h3>
                {expired ? <p className="expired">Expired, so prep skips it</p>
                  : ideas.length ? ideas.slice(0, 2).map(idea => <button key={idea.recipeId} className="link no-print" disabled={locked} onClick={() => open({ type: 'prepare', id: idea.recipeId, quantity: idea.portions })}>Prep {idea.portions} {idea.name}</button>)
                    : <p className="quiet">No dish on the menu can use it now</p>}
              </div>
              {expired && <button className="button no-print" disabled={locked} onClick={() => open({ type: 'stockWaste', id: lot.id })} aria-label={`Bin ${ingredient.name}`}>Bin</button>}
            </li>;
          })}</ul>
        </section>
        <section className="panel">
          <h2>Order list</h2>
          {order.length ? <dl className="amounts">{order.map(i => <div key={i.ingredientId}><dt>{i.name}{i.shortfall > 0 && <span className="needed">Needed today</span>}</dt><dd>{amount(i.order, i.unit)}</dd></div>)}</dl>
            : <p className="quiet">You have enough for the plan and your minimum levels.</p>}
          <button className="button no-print" disabled={locked} onClick={() => open({ type: 'receive' })}>Receive a delivery</button>
        </section>
      </div>
    </div>
    <section className="close-day no-print">
      <p>{closed ? 'This day is closed and its records are locked.' : left ? `Record ${plural(left, 'remaining portion')} as sold or binned, then close the day.` : 'Every portion is accounted for.'}</p>
      {!closed && <button className="button primary" disabled={locked || left > 0} onClick={() => open({ type: 'close' })}>Close the day</button>}
    </section>
  </>;
}
