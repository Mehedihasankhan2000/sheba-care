import { Types } from 'mongoose';
import { Appointment, Schedule, ScheduleException } from '../models/scheduling.js';
import { addDays, atTime, dhakaDate, eachDate, ExcLike, SchedLike, slotsFor, todayDhaka, windowsFor } from './slots.js';

const count = (xs: Date[]) => { const m = new Map<number, number>(); xs.forEach(d => m.set(d.getTime(), (m.get(d.getTime()) ?? 0) + 1)); return m; };

/** Derives slots at read time; nothing is stored, so schedule edits can never orphan or rewrite appointments. */
export async function getAvailability(practiceId: Types.ObjectId | string, from: string, to: string, opts: { publishedOnly: boolean }) {
  const schedule = await Schedule.findOne({ practice: practiceId }).lean();
  if (!schedule || (opts.publishedOnly && schedule.status !== 'published'))
    return { published: false, version: schedule?.version ?? 0, days: [] as any[] };
  const exceptions = (await ScheduleException.find({ practice: practiceId, endDate: { $gte: from }, startDate: { $lte: to } }).lean()) as unknown as ExcLike[];
  const appts = await Appointment.find({
    practice: practiceId, status: { $in: ['confirmed', 'checked_in'] },
    slotStart: { $gte: atTime(from, 0), $lt: atTime(addDays(to, 1), 0) },
  }).select('slotStart').lean();
  const booked = count(appts.map(a => a.slotStart));
  const now = Date.now();
  const days = eachDate(from, to).map(date => ({
    date,
    slots: slotsFor(date, windowsFor(date, schedule as unknown as SchedLike, exceptions))
      .filter(s => s.start.getTime() > now)
      .map(s => {
        const b = booked.get(s.start.getTime()) ?? 0;
        return { start: s.start.toISOString(), end: s.end.toISOString(), capacity: s.capacity, booked: b, available: Math.max(0, s.capacity - b) };
      }),
  }));
  return { published: schedule.status === 'published', version: schedule.version, days };
}

export interface Conflict { appointmentId: string; slotStart: string; reason: 'slot_removed' | 'capacity_reduced' }

/** Confirmed future appointments that a proposed schedule/exception set would no longer cover. */
export async function findConflicts(practiceId: Types.ObjectId | string, sched: SchedLike, exceptions: ExcLike[]): Promise<Conflict[]> {
  const appts = await Appointment.find({ practice: practiceId, status: 'confirmed', slotStart: { $gt: new Date() } }).select('slotStart').lean();
  const perStart = count(appts.map(a => a.slotStart));
  const out: Conflict[] = [];
  const cache = new Map<string, Map<number, number>>();
  for (const a of appts) {
    const date = dhakaDate(a.slotStart);
    if (!cache.has(date)) cache.set(date, new Map(slotsFor(date, windowsFor(date, sched, exceptions)).map(s => [s.start.getTime(), s.capacity])));
    const cap = cache.get(date)!.get(a.slotStart.getTime());
    const reason = cap === undefined ? 'slot_removed' : cap < (perStart.get(a.slotStart.getTime()) ?? 0) ? 'capacity_reduced' : null;
    if (reason) out.push({ appointmentId: String(a._id), slotStart: a.slotStart.toISOString(), reason });
  }
  return out;
}
export { todayDhaka };
