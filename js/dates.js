// Datum, Uhrzeit, ISO-Kalenderwochen und Formatierung. Rein funktional, ohne DOM.

export const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const MINUTE = 60_000;
export const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export const pad = n => String(n).padStart(2, '0');

export const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Immer lokal bauen – Safari liest "JJJJ-MM-TT" sonst als UTC.
export function dateOf(key, hhmm = '00:00', dayOffset = 0) {
  const [y, m, d] = key.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d + dayOffset, h, mi);
}

export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const weekdayIndex = d => (d.getDay() + 6) % 7;                    // Mo = 0 … So = 6
export const monday = d => addDays(d, -weekdayIndex(d));
export const weekKeys = start => WEEKDAYS.map((_, i) => keyOf(addDays(start, i)));
export const hhmmOf = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// ISO-8601: Woche und Jahr richten sich nach dem Donnerstag der Woche
const thursday = d => addDays(d, 3 - weekdayIndex(d));
export const isoYear = d => thursday(d).getFullYear();
export function isoWeek(d) {
  const th = thursday(d);
  return 1 + Math.round((th - monday(new Date(th.getFullYear(), 0, 4))) / (7 * 864e5));
}
export const weekLabel = d => `KW ${isoWeek(d)}/${isoYear(d)}`;

// Dauer in Minuten → "7:05 h" (erst runden, dann teilen – sonst entsteht "1:60")
export function fmtDuration(min) {
  const m = Math.round(min);
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)} h`;
}

export const dateFmt = {
  long: new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }),
  today: new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }),
  short: new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' }),
  full: new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }),
  date: new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }),
  month: new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' }),
};
