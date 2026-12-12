import { Request } from 'express';
import { Doctor, Practice } from '../models/practice.js';
import { HttpError } from './http.js';
export async function currentDoctor(req: Request, requireVerified = true) {
  const doctor = await Doctor.findOne({ userId: req.user!.id });
  if (!doctor) throw new HttpError(403, 'NO_DOCTOR_PROFILE', 'Doctor profile not found');
  if (requireVerified && doctor.verificationStatus !== 'approved')
    throw new HttpError(403, 'DOCTOR_NOT_VERIFIED', 'Your profile must be verified before managing practices and schedules');
  return doctor;
}
export async function ownedPractice(req: Request) {
  const doctor = await currentDoctor(req);
  const practice = await Practice.findOne({ _id: req.params.id, doctor: doctor._id });
  if (!practice) throw new HttpError(404, 'PRACTICE_NOT_FOUND', 'Practice not found');
  return { doctor, practice };
}
