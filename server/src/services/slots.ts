// Pure scheduling logic (no DB). Clinic time is Asia/Dhaka, fixed UTC+6 (no DST).
export const TZ = '+06:00';
const OFFSET_MS = 6 * 3600_000;
export interface Win { start: string; end: string; slotMinutes: number; capacity: number }
export interface Rule extends Win { dayOfWeek: number }
export interface SchedLike { weeklyRules: Rule[]; effectiveFrom: string; effectiveTo?: string | null }
export interface ExcLike { type: 'closed' | 'custom_hours'; startDate: string; endDate: string; windows: Win[] }
export interface Slot { start: Date; end: Date; capacity: number }

export const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const pad = (n: number) => String(n).padStart(2, '0');
export const isRealDate = (d: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const [y, m, day] = d.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, day));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === day;
};
export const dayOfWeek = (d: string) => { const [y, m, day] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, day)).getUTCDay(); };
export const dhakaDate = (d: Date) => new Date(d.getTime() + OFFSET_MS).toISOString().slice(0, 10);
export const todayDhaka = () => dhakaDate(new Date());
export const addDays = (d: string, n: number) => { const [y, m, day] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10); };
export const eachDate = (from: string, to: string) => { const out: string[] = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
export const atTime = (date: string, minutes: number) => new Date(`${date}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00${TZ}`);

/** Returns a message if any two windows overlap, else null. */
export function findOverlap(ws: { start: string; end: string }[]): string | null {
  const s = [...ws].sort((a, b) => toMin(a.start) - toMin(b.start));
  for (let i = 1; i < s.length; i++)
    if (toMin(s[i].start) < toMin(s[i - 1].end)) return `${s[i - 1].start}-${s[i - 1].end} overlaps ${s[i].start}-${s[i].end}`;
  return null;
}
export function findRuleOverlap(rules: Rule[]): string | null {
  for (let d = 0; d < 7; d++) {
    const o = findOverlap(rules.filter(r => r.dayOfWeek === d));
    if (o) return `Day ${d}: ${o}`;
  }
  return null;
}

export function windowsFor(date: string, s: SchedLike, exceptions: ExcLike[]): Win[] {
  const ex = exceptions.filter(e => e.startDate <= date && date <= e.endDate);
  if (ex.some(e => e.type === 'closed')) return [];
  const custom = ex.find(e => e.type === 'custom_hours');
  if (custom) return custom.windows;
  if (date < s.effectiveFrom || (s.effectiveTo && date > s.effectiveTo)) return [];
  const dow = dayOfWeek(date);
  return s.weeklyRules.filter(r => r.dayOfWeek === dow);
}
export function slotsFor(date: string, ws: Win[]): Slot[] {
  const out: Slot[] = [];
  for (const w of ws)
    for (let t = toMin(w.start); t + w.slotMinutes <= toMin(w.end); t += w.slotMinutes)
      out.push({ start: atTime(date, t), end: atTime(date, t + w.slotMinutes), capacity: w.capacity });
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}
