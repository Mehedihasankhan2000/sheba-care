import { Router } from 'express';
import { PipelineStage } from 'mongoose';
import { ah } from '../lib/http.js';
import { discoveryQuery } from '../lib/validation.js';
import { Practice } from '../models/practice.js';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const r = Router();

// Public discovery: only active practices whose doctor is verified; only public fields are projected.
r.get('/discovery/doctors', ah(async (req, res) => {
  const q = discoveryQuery.parse(req.query);
  const geo = q.lat !== undefined && q.lng !== undefined;
  const pipeline: PipelineStage[] = [];
  if (geo) pipeline.push({ $geoNear: {
    near: { type: 'Point', coordinates: [q.lng!, q.lat!] }, distanceField: 'distanceM',
    maxDistance: q.radiusKm * 1000, spherical: true, query: { status: 'active' },
  } });
  else pipeline.push({ $match: { status: 'active', location: { $exists: true } } });
  if (q.area) { const rx = new RegExp(esc(q.area), 'i'); pipeline.push({ $match: { $or: [{ area: rx }, { city: rx }] } }); }
  pipeline.push(
    { $lookup: { from: 'doctors', localField: 'doctor', foreignField: '_id', as: 'doc' } },
    { $unwind: '$doc' },
    { $match: { 'doc.verificationStatus': 'approved', ...(q.specialty ? { 'doc.specialty': new RegExp(`^${esc(q.specialty)}$`, 'i') } : {}) } },
    { $sort: geo ? { distanceM: 1 } : { 'doc.fullName': 1 } },
    { $facet: {
      total: [{ $count: 'n' }],
      items: [
        { $skip: (q.page - 1) * q.limit }, { $limit: q.limit },
        { $project: {
          _id: 0, practiceId: '$_id', practiceName: '$name', addressText: 1, area: 1, city: 1,
          coordinates: '$location.coordinates', consultationFee: 1,
          distanceKm: geo ? { $round: [{ $divide: ['$distanceM', 1000] }, 2] } : '$$REMOVE',
          doctor: { id: '$doc._id', fullName: '$doc.fullName', specialty: '$doc.specialty' },
        } },
      ],
    } },
  );
  const [out] = await Practice.aggregate(pipeline);
  res.json({ total: out.total[0]?.n ?? 0, page: q.page, limit: q.limit, items: out.items });
}));
export default r;
