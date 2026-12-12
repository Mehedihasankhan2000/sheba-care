import { Schema, model, Types } from 'mongoose';

// Minimal Doctor model; merge with the existing one in the main codebase.
const DoctorSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  fullName: { type: String, required: true, trim: true },
  specialty: { type: String, required: true, trim: true, index: true },
  licenseNo: { type: String, select: false }, // never exposed publicly
  verificationStatus: { type: String, enum: ['pending', 'approved', 'rejected', 'suspended'], default: 'pending', index: true },
}, { timestamps: true });
export const Doctor = model('Doctor', DoctorSchema);

const PointSchema = new Schema({
  type: { type: String, enum: ['Point'], required: true },
  coordinates: { type: [Number], required: true }, // [lng, lat]
}, { _id: false });

const PracticeSchema = new Schema({
  doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  addressText: { type: String, required: true, trim: true, maxlength: 300 },
  area: { type: String, trim: true, index: true },
  city: { type: String, trim: true, index: true },
  // Present ONLY after a real Geoapify result was confirmed by the doctor.
  location: { type: PointSchema, required: false },
  geocode: {
    provider: String, placeId: String, formatted: String, confidence: Number, confirmedAt: Date,
  },
  consultationFee: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['pending_location', 'active', 'inactive'], default: 'pending_location', index: true },
}, { timestamps: true });
PracticeSchema.index({ location: '2dsphere' });
export const Practice = model('Practice', PracticeSchema);
export type PracticeId = Types.ObjectId | string;
