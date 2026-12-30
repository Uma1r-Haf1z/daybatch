import { useState } from 'react';
import { DayDot } from '../DayDot.tsx';
import { amount, money, showDate } from '../format.ts';
import type { PageProps } from '../KitchenApp.tsx';

export function Stock({ state, date, open, locked, busy }: PageProps) {
  const [search, setSearch] = useState('');
  const [showUsed, setShowUsed] = useState(false);
  const ingredient = (id: string) => state.ingredients.find(i => i.id === id)!;
  const lots = state.lots
    .filter(l => (showUsed || l.remaining > 0) && `${ingredient(l.ingredientId).name} ${l.reference}`.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => a.useBy.localeCompare(b.useBy));
  return <>
    <section className="panel">
      <header><h2>Batches</h2><div className="actions">
        <button className="button primary" disabled={locked || !state.ingredients.length} onClick={() => open({ type: 'receive' })}>Receive a delivery</button>
      </div></header>
      <div className="filters">
        <label>Search<input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Ingredient or supplier" /></label>
        <label className="check"><input type="checkbox" checked={showUsed} onChange={e => setShowUsed(e.target.checked)} /> Show used-up batches</label>
      </div>
      {lots.length ? <div className="table-scroll"><table>
        <thead><tr><th>Use by</th><th>Ingredient</th><th className="number">Left</th><th className="number">Cost left</th><th>Received</th><th><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{lots.map(lot => {
          const { name, unit } = ingredient(lot.ingredientId);
          return <tr key={lot.id}>
            <td><DayDot date={lot.useBy} />{lot.useBy < date && lot.remaining > 0 && <span className="expired">Expired</span>}</td>
            <td><strong>{name}</strong>{lot.reference && <small>{lot.reference}</small>}</td>
            <td className="number">{amount(lot.remaining, unit)}</td>
            <td className="number">{money(lot.remainingCostCents, state.currency)}</td>
            <td>{showDate(lot.receivedOn)}</td>
            <td><button className="button" disabled={locked || !lot.remaining || lot.receivedOn > date} aria-label={`Bin ${name}`} onClick={() => open({ type: 'stockWaste', id: lot.id })}>Bin</button></td>
          </tr>;
        })}</tbody>
      </table></div> : <p className="empty">{search ? 'No batch matches your search.' : 'No stock yet. Receive a delivery to add a batch.'}</p>}
    </section>
    <section className="panel">
      <header><h2>Ingredients</h2><button className="button" disabled={busy} onClick={() => open({ type: 'ingredient' })}>Add an ingredient</button></header>
      <ul className="ingredient-list">{state.ingredients.map(i => <li key={i.id}>
        <div><strong>{i.name}</strong><p className="quiet">{i.par ? `Keep at least ${amount(i.par, i.unit)}` : 'No minimum set'}</p></div>
        <button className="link" disabled={busy} aria-label={`Edit ${i.name}`} onClick={() => open({ type: 'ingredient', id: i.id })}>Edit</button>
      </li>)}</ul>
    </section>
  </>;
}
