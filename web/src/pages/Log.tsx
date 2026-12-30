import { useState } from 'react';
import { activityCsv } from '../../../core/export.ts';
import type { KitchenEvent } from '../../../core/model.ts';
import { count, download, money, showDate } from '../format.ts';
import type { PageProps } from '../KitchenApp.tsx';

const names: Record<KitchenEvent['type'], string> = {
  ingredient: 'Ingredient added', editIngredient: 'Ingredient edited', recipe: 'Dish added', editRecipe: 'Dish edited', archiveRecipe: 'Menu changed',
  receive: 'Delivery', prepare: 'Prepared', sell: 'Sold', portionWaste: 'Portions binned', stockWaste: 'Stock binned', close: 'Day closed', settings: 'Settings changed',
};
const filters: Record<string, KitchenEvent['type'][] | null> = {
  Everything: null, Deliveries: ['receive'], Prep: ['prepare'], Sales: ['sell'], Waste: ['portionWaste', 'stockWaste'], 'Closed days': ['close'],
};
const PAGE = 50;

export function Log({ state, date }: PageProps) {
  const [filter, setFilter] = useState('Everything');
  const [limit, setLimit] = useState(PAGE);
  const types = filters[filter];
  const events = state.events.filter(e => !types || types.includes(e.type)).reverse();
  return <section className="panel">
    <header><h2>{count(events.length)} entries</h2><div className="actions">
      <label className="inline">Show<select value={filter} onChange={e => { setFilter(e.target.value); setLimit(PAGE); }}>{Object.keys(filters).map(f => <option key={f}>{f}</option>)}</select></label>
      <button className="button" onClick={() => download(activityCsv(state), `daybatch-log-${date}.csv`, 'text/csv;charset=utf-8')}>Export all as CSV</button>
    </div></header>
    {events.length ? <div className="table-scroll"><table>
      <thead><tr><th>Date</th><th>Entry</th><th>Item</th><th className="number">Quantity</th><th className="number">Ingredient cost</th><th className="number">Sales</th><th>Note</th></tr></thead>
      <tbody>{events.slice(0, limit).map(e => <tr key={e.id}>
        <td>{showDate(e.date)}</td><td>{names[e.type]}</td><td><strong>{e.label}</strong></td>
        <td className="number">{e.quantity ? `${count(e.quantity)}${e.unit === 'each' ? '' : ` ${e.unit}`}` : ''}</td>
        <td className="number">{e.costCents ? money(e.costCents, state.currency) : ''}</td>
        <td className="number">{e.revenueCents ? money(e.revenueCents, state.currency) : ''}</td><td>{e.reason}</td>
      </tr>)}</tbody>
    </table></div> : <p className="empty">Nothing here yet.</p>}
    {events.length > limit && <button className="button" onClick={() => setLimit(limit + PAGE)}>Show {PAGE} more</button>}
  </section>;
}
