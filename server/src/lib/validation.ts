import { z } from 'zod';
import { isRealDate, toMin, findOverlap, findRuleOverlap } from '../services/slots.js';

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm (24h)');
export const dateStr = z.string().refine(isRealDate, 'Use a real date, YYYY-MM-DD');
const windowFields = { start: hhmm, end: hhmm, slotMinutes: z.number().int().min(5).max(240), capacity: z.number().int().min(1).max(50) };
const checkWindow = (w: { start: string; end: string; slotMinutes: number }, ctx: z.RefinementCtx) => {
  const s = toMin(w.start), e = toMin(w.end);
  if (s >= e) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'end must be after start', path: ['end'] });
  else if ((e - s) % w.slotMinutes !== 0) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Window length must be a multiple of slotMinutes', path: ['slotMinutes'] });
};
export const windowSchema = z.object(windowFields).superRefine(checkWindow);
export const ruleSchema = z.object({ dayOfWeek: z.number().int().min(0).max(6), ...windowFields }).superRefine(checkWindow);

export const scheduleBody = z.object({
  weeklyRules: z.array(ruleSchema).min(1).max(40),
  effectiveFrom: dateStr,
  effectiveTo: dateStr.nullish(),
  expectedVersion: z.number().int().min(0),
  acknowledgeExistingAppointments: z.boolean().optional(),
}).superRefine((b, ctx) => {
  if (b.effectiveTo && b.effectiveTo < b.effectiveFrom)
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'effectiveTo precedes effectiveFrom', path: ['effectiveTo'] });
  const o = findRuleOverlap(b.weeklyRules as any);
  if (o) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Overlapping consultation hours — ${o}`, path: ['weeklyRules'] });
});

export const exceptionBody = z.object({
  type: z.enum(['closed', 'custom_hours']),
  startDate: dateStr, endDate: dateStr,
  windows: z.array(windowSchema).max(10).default([]),
  reason: z.string().max(200).optional(),
  acknowledgeExistingAppointments: z.boolean().optional(),
}).superRefine((b, ctx) => {
  if (b.endDate < b.startDate) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'endDate precedes startDate', path: ['endDate'] });
  if (b.type === 'custom_hours') {
    if (b.startDate !== b.endDate) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'custom_hours applies to a single date', path: ['endDate'] });
    if (!b.windows.length) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'custom_hours needs at least one window', path: ['windows'] });
    const o = findOverlap(b.windows); if (o) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Overlapping windows — ${o}`, path: ['windows'] });
  } else if (b.windows.length) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'closed exceptions take no windows', path: ['windows'] });
});

export const practiceBody = z.object({
  name: z.string().trim().min(2).max(120),
  addressText: z.string().trim().min(8).max(300),
  consultationFee: z.number().min(0).max(100000),
  confirmationToken: z.string().optional(),
});
export const rangeQuery = z.object({ from: dateStr.optional(), to: dateStr.optional() });
export const discoveryQuery = z.object({
  specialty: z.string().trim().max(80).optional(),
  area: z.string().trim().max(80).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(0.5).max(100).default(10),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
}).refine(q => (q.lat === undefined) === (q.lng === undefined), { message: 'Provide both lat and lng, or neither' });
