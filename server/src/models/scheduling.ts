import { Schema, model } from 'mongoose';

const WindowFields = {
  start: { type: String, required: true }, // "HH:mm" Asia/Dhaka
  end: { type: String, required: true },
  slotMinutes: { type: Number, required: true },
  capacity: { type: Number, required: true },
};
const RuleSchema = new Schema({ dayOfWeek: { type: Number, min: 0, max: 6, required: true }, ...WindowFields }, { _id: false });
const WindowSchema = new Schema(WindowFields, { _id: false });

export const Schedule = model('Schedule', new Schema({
  practice: { type: Schema.Types.ObjectId, ref: 'Practice', required: true, unique: true },
  doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
  status: { type: String, enum: ['draft', 'published'], default: 'draft' },
  effectiveFrom: { type: String, required: true }, // YYYY-MM-DD
  effectiveTo: { type: String, default: null },
  weeklyRules: { type: [RuleSchema], default: [] },
  version: { type: Number, default: 1 },
}, { timestamps: true }));

export const ScheduleException = model('ScheduleException', new Schema({
  practice: { type: Schema.Types.ObjectId, ref: 'Practice', required: true, index: true },
  doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
  type: { type: String, enum: ['closed', 'custom_hours'], required: true },
  startDate: { type: String, required: true },
  endDate: { type: String, required: true },
  windows: { type: [WindowSchema], default: [] },
  reason: { type: String, maxlength: 200 },
}, { timestamps: true }));

// Append-only audit trail: no update/delete routes exist for this collection.
export const ScheduleChangeLog = model('ScheduleChangeLog', new Schema({
  practice: { type: Schema.Types.ObjectId, ref: 'Practice', required: true, index: true },
  doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
  action: { type: String, required: true }, // schedule_created|schedule_updated|published|unpublished|exception_added|exception_removed
  version: Number,
  before: Schema.Types.Mixed,
  after: Schema.Types.Mixed,
  affectedAppointments: { type: [Schema.Types.ObjectId], default: [] },
  at: { type: Date, default: Date.now },
}));

// Minimal read-only view of appointments for this feature. The booking feature owns/extends this model.
export const Appointment = model('Appointment', new Schema({
  practice: { type: Schema.Types.ObjectId, ref: 'Practice', required: true, index: true },
  doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
  patient: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  slotStart: { type: Date, required: true, index: true },
  slotEnd: { type: Date, required: true },
  status: { type: String, enum: ['confirmed', 'checked_in', 'completed', 'cancelled'], default: 'confirmed' },
}, { timestamps: true }));
