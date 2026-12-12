import { Router } from 'express';
import { Types } from 'mongoose';
import { ah, HttpError } from '../lib/http.js';
import { ownedPractice } from '../lib/owned.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { Doctor, Practice } from '../models/practice.js';
import { Schedule, ScheduleChangeLog, ScheduleException } from '../models/scheduling.js';
import { exceptionBody, rangeQuery, scheduleBody } from '../lib/validation.js';
import { findConflicts, getAvailability } from '../services/availability.js';
import { addDays, ExcLike, SchedLike, todayDhaka } from '../services/slots.js';
import { emitScheduleChanged } from '../socket.js';

const r = Router();
const mine = [authenticate, requireRole('doctor')];
const log = (practice: Types.ObjectId, doctor: Types.ObjectId, action: string, version: number, before: unknown, after: unknown, affected: string[] = []) =>
  ScheduleChangeLog.create({ practice, doctor, action, version, before, after, affectedAppointments: affected });
const plain = (d: any) => d ? JSON.parse(JSON.stringify(d.toObject ? d.toObject() : d)) : null;
const conflictError = (conflicts: unknown[]) => new HttpError(409, 'EXISTING_APPOINTMENTS_AFFECTED',
  'Confirmed appointments exist that this change no longer covers. They will NOT be cancelled or moved; resubmit with acknowledgeExistingAppointments=true to apply the change anyway.', { conflicts });

function range(q: unknown) {
  const { from, to } = rangeQuery.parse(q);
  const f = from && from > todayDhaka() ? from : todayDhaka();
  const t = to ?? addDays(f, 13);
  if (t < f) throw new HttpError(400, 'BAD_RANGE', '"to" precedes "from"');
  if (t > addDays(f, 30)) throw new HttpError(400, 'RANGE_TOO_LARGE', 'Maximum range is 31 days');
  return { from: f, to: t };
}

// ---- Doctor ----
r.get('/practices/:id/schedule', ...mine, ah(async (req, res) => {
  const { practice } = await ownedPractice(req);
  const [schedule, exceptions] = await Promise.all([
    Schedule.findOne({ practice: practice._id }).lean(),
    ScheduleException.find({ practice: practice._id, endDate: { $gte: todayDhaka() } }).sort({ startDate: 1 }).lean(),
  ]);
  res.json({ schedule, exceptions });
}));

r.put('/practices/:id/schedule', ...mine, ah(async (req, res) => {
  const b = scheduleBody.parse(req.body);
  const { doctor, practice } = await ownedPractice(req);
  const existing = await Schedule.findOne({ practice: practice._id });
  if ((existing?.version ?? 0) !== b.expectedVersion) throw new HttpError(409, 'SCHEDULE_VERSION_MISMATCH', 'Schedule was changed elsewhere. Reload and retry.');
  const exceptions = (await ScheduleException.find({ practice: practice._id }).lean()) as unknown as ExcLike[];
  const proposed: SchedLike = { weeklyRules: b.weeklyRules, effectiveFrom: b.effectiveFrom, effectiveTo: b.effectiveTo ?? null };
  const conflicts = await findConflicts(practice._id, proposed, exceptions);
  if (conflicts.length && !b.acknowledgeExistingAppointments) throw conflictError(conflicts);

  const before = plain(existing);
  let saved;
  if (existing) {
    saved = await Schedule.findOneAndUpdate({ _id: existing._id, version: existing.version }, { $set: proposed, $inc: { version: 1 } }, { new: true });
    if (!saved) throw new HttpError(409, 'SCHEDULE_VERSION_MISMATCH', 'Schedule was changed elsewhere. Reload and retry.');
  } else saved = await Schedule.create({ practice: practice._id, doctor: doctor._id, ...proposed, version: 1 });
  await log(practice._id, doctor._id, existing ? 'schedule_updated' : 'schedule_created', saved.version, before, plain(saved), conflicts.map(c => c.appointmentId));
  emitScheduleChanged(String(practice._id), saved.version);
  res.json({ schedule: saved, existingAppointmentsLeftUntouched: conflicts });
}));

for (const [path, status] of [['publish', 'published'], ['unpublish', 'draft']] as const)
  r.post(`/practices/:id/schedule/${path}`, ...mine, ah(async (req, res) => {
    const { doctor, practice } = await ownedPractice(req);
    if (status === 'published' && practice.status !== 'active') throw new HttpError(422, 'PRACTICE_INACTIVE', 'Only active practices can publish a schedule');
    const s = await Schedule.findOneAndUpdate({ practice: practice._id }, { $set: { status }, $inc: { version: 1 } }, { new: true });
    if (!s) throw new HttpError(404, 'NO_SCHEDULE', 'Create a schedule first');
    await log(practice._id, doctor._id, status === 'published' ? 'published' : 'unpublished', s.version, null, { status });
    emitScheduleChanged(String(practice._id), s.version);
    res.json({ schedule: s });
  }));

r.post('/practices/:id/exceptions', ...mine, ah(async (req, res) => {
  const b = exceptionBody.parse(req.body);
  const { doctor, practice } = await ownedPractice(req);
  if (b.startDate < todayDhaka()) throw new HttpError(422, 'PAST_DATE', 'Exceptions cannot start in the past');
  const schedule = await Schedule.findOne({ practice: practice._id });
  if (!schedule) throw new HttpError(422, 'NO_SCHEDULE', 'Create a schedule first');
  const existing = await ScheduleException.find({ practice: practice._id }).lean();
  if (existing.some(e => e.startDate <= b.endDate && b.startDate <= e.endDate))
    throw new HttpError(409, 'EXCEPTION_OVERLAP', 'This overlaps an existing exception');
  const proposedEx = [...existing, { type: b.type, startDate: b.startDate, endDate: b.endDate, windows: b.windows }] as unknown as ExcLike[];
  const conflicts = await findConflicts(practice._id, schedule as unknown as SchedLike, proposedEx);
  if (conflicts.length && !b.acknowledgeExistingAppointments) throw conflictError(conflicts);
  const { acknowledgeExistingAppointments, ...data } = b;
  const ex = await ScheduleException.create({ ...data, practice: practice._id, doctor: doctor._id });
  schedule.version += 1; await schedule.save();
  await log(practice._id, doctor._id, 'exception_added', schedule.version, null, plain(ex), conflicts.map(c => c.appointmentId));
  emitScheduleChanged(String(practice._id), schedule.version);
  res.status(201).json({ exception: ex, existingAppointmentsLeftUntouched: conflicts });
}));

r.delete('/practices/:id/exceptions/:eid', ...mine, ah(async (req, res) => {
  const { doctor, practice } = await ownedPractice(req);
  const ex = await ScheduleException.findOneAndDelete({ _id: req.params.eid, practice: practice._id });
  if (!ex) throw new HttpError(404, 'NOT_FOUND', 'Exception not found');
  const s = await Schedule.findOneAndUpdate({ practice: practice._id }, { $inc: { version: 1 } }, { new: true });
  await log(practice._id, doctor._id, 'exception_removed', s?.version ?? 0, plain(ex), null);
  if (s) emitScheduleChanged(String(practice._id), s.version);
  res.json({ ok: true });
}));

r.get('/practices/:id/schedule/history', ...mine, ah(async (req, res) => {
  const { practice } = await ownedPractice(req);
  res.json({ history: await ScheduleChangeLog.find({ practice: practice._id }).sort({ at: -1 }).limit(100).lean() });
}));

// Doctor preview (includes drafts)
r.get('/practices/:id/availability', ...mine, ah(async (req, res) => {
  const { practice } = await ownedPractice(req);
  const { from, to } = range(req.query);
  res.json(await getAvailability(practice._id, from, to, { publishedOnly: false }));
}));

// ---- Patient / public ----
r.get('/public/practices/:id/availability', ah(async (req, res) => {
  if (!Types.ObjectId.isValid(req.params.id)) throw new HttpError(404, 'PRACTICE_NOT_FOUND', 'Practice not found');
  const practice = await Practice.findOne({ _id: req.params.id, status: 'active' }).lean();
  const doctor = practice && await Doctor.findOne({ _id: practice.doctor, verificationStatus: 'approved' }).lean();
  if (!practice || !doctor) throw new HttpError(404, 'PRACTICE_NOT_FOUND', 'Practice not found');
  const { from, to } = range(req.query);
  const availability = await getAvailability(practice._id, from, to, { publishedOnly: true });
  res.json({
    practice: { id: practice._id, name: practice.name, addressText: practice.addressText, area: practice.area, city: practice.city,
      coordinates: practice.location?.coordinates, consultationFee: practice.consultationFee,
      doctor: { id: doctor._id, fullName: doctor.fullName, specialty: doctor.specialty } },
    ...availability, timezone: 'Asia/Dhaka',
  });
}));
export default r;
