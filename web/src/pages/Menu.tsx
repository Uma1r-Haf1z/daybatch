import type { Recipe } from '../../../core/model.ts';
import { planKitchen } from '../../../core/planning.ts';
import { amount, money, plural } from '../format.ts';
import type { PageProps } from '../KitchenApp.tsx';

export function Menu({ state, date, open, busy, save }: PageProps) {
  const { recipes } = planKitchen(state, date);
  const active = recipes.filter(r => !r.archived), archived = recipes.filter(r => r.archived);
  const setArchived = (recipe: Recipe, value: boolean) => void save('archiveRecipe', { id: recipe.id, archived: value });
  return <>
    <section className="panel">
      <header><h2>Dishes</h2><button className="button primary" disabled={busy || !state.ingredients.length} onClick={() => open({ type: 'recipe' })}>Add a dish</button></header>
      {!active.length && <p className="empty">{state.ingredients.length ? 'No dishes yet.' : 'Add your ingredients on the Stock page first.'}</p>}
      <ul className="dish-list">{active.map(dish => <li key={dish.id}>
        <div><h3>{dish.name}</h3><p>{money(Math.round(dish.price * 100), state.currency)} in {dish.category}</p><p className="quiet">Stock for {plural(dish.capacity, 'portion')}</p></div>
        <dl className="amounts">{dish.ingredients.map(line => {
          const ingredient = state.ingredients.find(i => i.id === line.ingredientId)!;
          return <div key={line.ingredientId}><dt>{ingredient.name}</dt><dd>{amount(line.quantity, ingredient.unit)}</dd></div>;
        })}</dl>
        <div className="actions">
          <button className="button" disabled={busy} aria-label={`Edit ${dish.name}`} onClick={() => open({ type: 'recipe', id: dish.id })}>Edit</button>
          <button className="button" disabled={busy} aria-label={`Take ${dish.name} off the menu`} onClick={() => setArchived(dish, true)}>Take off menu</button>
        </div>
      </li>)}</ul>
    </section>
    {archived.length > 0 && <section className="panel">
      <h2>Off the menu</h2>
      <ul className="ingredient-list">{archived.map(dish => <li key={dish.id}><strong>{dish.name}</strong><button className="link" disabled={busy} aria-label={`Put ${dish.name} back on the menu`} onClick={() => setArchived(dish, false)}>Put back</button></li>)}</ul>
    </section>}
  </>;
}
