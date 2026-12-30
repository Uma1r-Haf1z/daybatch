import { weekday } from '../../core/dates.ts';
import { showDate } from './format.ts';

const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The coloured weekday sticker kitchens put on containers. The name is always printed, so colour is never the only cue. */
export function DayDot({ date }: { date: string }) {
  const day = weekday(date);
  return <span className={`day-dot day-${day}`} title={`Use by ${showDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`}>
    <span className="sr-only">Use by </span><b>{names[day]}</b><span>{showDate(date)}</span>
  </span>;
}
