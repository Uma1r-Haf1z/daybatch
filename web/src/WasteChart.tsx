import { useState } from 'react';
import { shiftDate } from '../../core/dates.ts';
import type { kitchenInsights } from '../../core/insights.ts';
import { money, showDate } from './format.ts';

type Week = ReturnType<typeof kitchenInsights>['weeks'][number];
const WIDTH = 720, HEIGHT = 240, LEFT = 64, BOTTOM = 28, TOP = 12, BAR = 24, GAP = 2;

/** Rounds the axis up to a clean number with four even steps. */
function axisTop(max: number): number {
  const step = max / 4;
  const power = 10 ** Math.floor(Math.log10(step));
  return [1, 2, 2.5, 5, 10].map(n => n * power).find(n => n >= step)! * 4;
}
/** A bar with rounded top corners and a square foot. */
function topBar(x: number, y: number, height: number) {
  const r = Math.min(4, height);
  return `M${x},${y + height}v${r - height}q0,${-r} ${r},${-r}h${BAR - 2 * r}q${r},0 ${r},${r}v${height - r}z`;
}

export function WasteChart({ weeks, currency }: { weeks: Week[]; currency: string }) {
  const [active, setActive] = useState<number | null>(null);
  const top = axisTop(Math.max(...weeks.map(w => w.stockWasteCents + w.portionWasteCents)));
  const plot = HEIGHT - BOTTOM - TOP, band = (WIDTH - LEFT) / weeks.length;
  const y = (value: number) => TOP + plot * (1 - value / top);
  const label = (w: Week) => `${showDate(w.start)} to ${showDate(shiftDate(w.start, 6))}`;
  const shown = active === null ? null : weeks[active];
  const digits = top >= 400 ? 0 : 2;

  return <figure className="chart">
    <figcaption className="legend"><span><i className="series-stock" />Raw stock</span><span><i className="series-portions" />Prepared portions</span></figcaption>
    <div className="plot" onPointerLeave={() => setActive(null)}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group" aria-label="Waste cost by week">
        {[0, 1, 2, 3, 4].map(i => <g key={i}>
          <line x1={LEFT} x2={WIDTH} y1={y(top * i / 4)} y2={y(top * i / 4)} className="grid" />
          <text x={LEFT - 10} y={y(top * i / 4) + 4} textAnchor="end">{money(top * i / 4, currency, digits)}</text>
        </g>)}
        {weeks.map((week, i) => {
          const x = LEFT + band * i + (band - BAR) / 2, base = y(0);
          const stock = base - y(week.stockWasteCents), portions = base - y(week.portionWasteCents);
          const gap = stock && portions ? GAP : 0;
          return <g key={week.start} opacity={active === null || active === i ? 1 : 0.45}>
            {stock > 0 && (portions > 0 ? <rect x={x} y={base - stock} width={BAR} height={stock} className="series-stock" /> : <path d={topBar(x, base - stock, stock)} className="series-stock" />)}
            {portions > 0 && <path d={topBar(x, base - stock - portions, Math.max(1, portions - gap))} className="series-portions" />}
            <text x={x + BAR / 2} y={HEIGHT - 8} textAnchor="middle">{showDate(week.start)}</text>
            <rect x={LEFT + band * i} y={0} width={band} height={HEIGHT} fill="transparent" tabIndex={0} role="img"
              aria-label={`${label(week)}: raw stock ${money(week.stockWasteCents, currency)}, prepared portions ${money(week.portionWasteCents, currency)}`}
              onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} />
          </g>;
        })}
      </svg>
      {shown && active !== null && <div className="tooltip" style={{ left: `${(LEFT + band * (active + 0.5)) / WIDTH * 100}%`, transform: `translateX(${active < 2 ? '-20%' : active > weeks.length - 3 ? '-80%' : '-50%'})` }}>
        <strong>{label(shown)}</strong>
        <span><i className="series-portions" />Prepared portions <b>{money(shown.portionWasteCents, currency)}</b></span>
        <span><i className="series-stock" />Raw stock <b>{money(shown.stockWasteCents, currency)}</b></span>
      </div>}
    </div>
    <details><summary>Show as a table</summary><div className="table-scroll"><table>
      <thead><tr><th>Week</th><th className="number">Raw stock</th><th className="number">Prepared portions</th><th className="number">Total</th></tr></thead>
      <tbody>{weeks.map(w => <tr key={w.start}><td>{label(w)}</td><td className="number">{money(w.stockWasteCents, currency)}</td><td className="number">{money(w.portionWasteCents, currency)}</td><td className="number">{money(w.stockWasteCents + w.portionWasteCents, currency)}</td></tr>)}</tbody>
    </table></div></details>
  </figure>;
}
