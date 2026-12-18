/**
 * ISO weeks, the history's unit: `2026-W51` runs Monday to Sunday. Dates are
 * `YYYY-MM-DD` strings in UTC.
 */
const DAY = 86400000;

export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
export const isWeek = (s) => typeof s === 'string' && /^\d{4}-W\d{2}$/.test(s);

const toDate = (s) => new Date(`${s}T00:00:00Z`);
const fmt = (d) => d.toISOString().slice(0, 10);

export function addDays(date, n) {
  return fmt(new Date(toDate(date).getTime() + n * DAY));
}

/** The date of a moment (default now), in UTC. */
export function today(now = new Date()) {
  return fmt(now);
}

/** The ISO week a date falls in. */
export function weekOf(date) {
  const d = toDate(date);
  const dow = (d.getUTCDay() + 6) % 7; // Monday 0
  const thursday = new Date(d.getTime() + (3 - dow) * DAY);
  const year = thursday.getUTCFullYear();
  const firstThursday = new Date(Date.UTC(year, 0, 4));
  const firstMonday = new Date(firstThursday.getTime() - ((firstThursday.getUTCDay() + 6) % 7) * DAY);
  const n = Math.floor((thursday.getTime() - firstMonday.getTime()) / (7 * DAY)) + 1;
  return `${year}-W${String(n).padStart(2, '0')}`;
}

/** A week's Monday and Sunday. */
export function weekRange(week) {
  const [y, w] = week.split('-W').map(Number);
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const monday = new Date(jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * DAY + (w - 1) * 7 * DAY);
  return { start: fmt(monday), end: fmt(new Date(monday.getTime() + 6 * DAY)) };
}

export function shiftWeek(week, n) {
  return weekOf(addDays(weekRange(week).start, n * 7));
}

/** The weeks from `from` to `to`, both included, oldest first. */
export function weeksBetween(from, to) {
  const out = [];
  for (let w = from; w <= to; w = shiftWeek(w, 1)) out.push(w);
  return out;
}

/** The newest week whose search data is final on `date`: it ended at least `lagDays` days before. */
export function lastFinalSearchWeek(date, lagDays) {
  const cutoff = addDays(date, -lagDays);
  const week = weekOf(cutoff);
  return weekRange(week).end <= cutoff ? week : shiftWeek(week, -1);
}
