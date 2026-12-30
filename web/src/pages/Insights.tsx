import { kitchenInsights } from '../../../core/insights.ts';
import { money, showDate } from '../format.ts';
import type { PageProps } from '../KitchenApp.tsx';
import { WasteChart } from '../WasteChart.tsx';

function Ranking({ title, rows, currency }: { title: string; rows: { label: string; costCents: number }[]; currency: string }) {
  return <section className="panel"><h2>{title}</h2>
    <ol className="ranking">{rows.slice(0, 5).map(row => <li key={row.label}>
      <span>{row.label}</span><span>{money(row.costCents, currency)}</span>
      <div className="bar" style={{ width: `${row.costCents / rows[0].costCents * 100}%` }} />
    </li>)}</ol>
  </section>;
}

export function Insights({ state, date }: PageProps) {
  const report = kitchenInsights(state, date);
  const { currency } = state;
  return <>
    <dl className="figures">
      <div><dt>Waste at cost</dt><dd>{money(report.wasteCents, currency)}</dd></div>
      <div><dt>Share of ingredients wasted</dt><dd>{report.wasteShare === null ? 'Not enough data' : `${(report.wasteShare * 100).toFixed(1)}%`}</dd></div>
      <div><dt>Sales</dt><dd>{money(report.revenueCents, currency)}</dd></div>
      <div><dt>Sales less ingredients and waste</dt><dd>{money(report.revenueCents - report.soldCostCents - report.wasteCents, currency)}</dd></div>
    </dl>
    <p className="quiet period">Eight weeks, from {showDate(report.weeks[0].start)} to {showDate(date)}. Wages, rent and other costs are not included.</p>
    <section className="panel">
      <h2>Waste each week</h2>
      {report.wasteCents ? <WasteChart weeks={report.weeks} currency={currency} /> : <p className="empty">Waste you record will show up here, week by week.</p>}
    </section>
    {report.wasteCents > 0 && <div className="two-columns">
      <Ranking title="What gets binned" rows={report.byItem} currency={currency} />
      <Ranking title="Why" rows={report.byReason} currency={currency} />
    </div>}
    <section className="panel">
      <h2>Supplier price changes</h2>
      {report.prices.length ? <div className="table-scroll"><table>
        <thead><tr><th>Ingredient</th><th className="number">Before</th><th className="number">Latest</th><th className="number">Change</th><th>Delivered</th></tr></thead>
        <tbody>{report.prices.map(p => {
          // Prices per gram are tiny, so show weights and volumes per kilo or litre.
          const [scale, unit] = p.unit === 'each' ? [1, 'each'] : [1000, p.unit === 'g' ? 'per kg' : 'per litre'];
          return <tr key={p.ingredientId}><td><strong>{p.name}</strong><small>{unit}</small></td><td className="number">{money(p.beforeCents * scale, currency)}</td><td className="number">{money(p.nowCents * scale, currency)}</td><td className="number">{p.percent > 0 ? 'Up' : 'Down'} {Math.abs(p.percent)}%</td><td>{showDate(p.receivedOn)}</td></tr>;
        })}</tbody>
      </table></div> : <p className="empty">No change between your two latest deliveries of anything.</p>}
    </section>
  </>;
}
