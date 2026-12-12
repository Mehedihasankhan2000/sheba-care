import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { ah, HttpError } from '../lib/http.js';
import { currentDoctor, ownedPractice } from '../lib/owned.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { Practice } from '../models/practice.js';
import { practiceBody } from '../lib/validation.js';
import { geocode, GeocodeError, normalizeAddress, signConfirmation, verifyConfirmation } from '../services/geoapify.js';
import { emitPracticeChanged } from '../socket.js';

const geoLimit = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: true });
const r = Router();

const asHttp = (e: unknown) => e instanceof GeocodeError ? new HttpError(e.status, e.code, e.message) : e;

// Public place search for patients choosing a search origin (no tokens issued).
r.get('/geo/search', geoLimit, ah(async (req, res) => {
  const { text } = z.object({ text: z.string().trim().min(3).max(200) }).parse(req.query);
  try { res.json({ candidates: await geocode(text) }); } catch (e) { throw asHttp(e); }
}));

// Doctor: geocode an address and receive confirmable candidates.
r.post('/geo/geocode', authenticate, requireRole('doctor'), geoLimit, ah(async (req, res) => {
  const { addressText } = z.object({ addressText: z.string().trim().min(8).max(300) }).parse(req.body);
  const doctor = await currentDoctor(req);
  try {
    const cands = await geocode(addressText);
    res.json({ candidates: cands.map(c => ({ ...c, confirmationToken: signConfirmation(String(doctor._id), addressText, c) })) });
  } catch (e) { throw asHttp(e); }
}));

r.use('/practices', authenticate, requireRole('doctor'));

r.get('/practices/mine', ah(async (req, res) => {
  const doctor = await currentDoctor(req, false);
  res.json({ practices: await Practice.find({ doctor: doctor._id }).sort({ createdAt: -1 }).lean() });
}));

r.post('/practices', ah(async (req, res) => {
  const b = practiceBody.parse(req.body);
  const doctor = await currentDoctor(req);
  const c = b.confirmationToken ? verifyConfirmation(b.confirmationToken, String(doctor._id), b.addressText) : null;
  if (!c) throw new HttpError(422, 'LOCATION_CONFIRMATION_REQUIRED', 'Geocode and confirm the address location before saving');
  const p = await Practice.create({
    doctor: doctor._id, name: b.name, addressText: b.addressText, consultationFee: b.consultationFee,
    area: c.area, city: c.city, status: 'active',
    location: { type: 'Point', coordinates: [c.lon, c.lat] },
    geocode: { provider: 'geoapify', placeId: c.placeId, formatted: c.formatted, confidence: c.confidence, confirmedAt: new Date() },
  });
  res.status(201).json({ practice: p });
}));

r.put('/practices/:id', ah(async (req, res) => {
  const b = practiceBody.parse(req.body);
  const { doctor, practice } = await ownedPractice(req);
  const addressChanged = normalizeAddress(b.addressText) !== normalizeAddress(practice.addressText);
  if (addressChanged) {
    const c = b.confirmationToken ? verifyConfirmation(b.confirmationToken, String(doctor._id), b.addressText) : null;
    if (!c) throw new HttpError(422, 'LOCATION_CONFIRMATION_REQUIRED', 'Address changed: geocode and confirm the new location');
    practice.addressText = b.addressText; practice.area = c.area; practice.city = c.city;
    practice.location = { type: 'Point', coordinates: [c.lon, c.lat] } as any;
    practice.geocode = { provider: 'geoapify', placeId: c.placeId, formatted: c.formatted, confidence: c.confidence, confirmedAt: new Date() } as any;
  }
  practice.name = b.name; practice.consultationFee = b.consultationFee;
  await practice.save();
  emitPracticeChanged(String(practice._id));
  res.json({ practice });
}));

r.patch('/practices/:id/status', ah(async (req, res) => {
  const { status } = z.object({ status: z.enum(['active', 'inactive']) }).parse(req.body);
  const { practice } = await ownedPractice(req);
  if (status === 'active' && !practice.location) throw new HttpError(422, 'NO_CONFIRMED_LOCATION', 'A confirmed location is required to activate');
  practice.status = status; await practice.save();
  emitPracticeChanged(String(practice._id));
  res.json({ practice });
}));
export default r;
