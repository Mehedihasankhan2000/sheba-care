import { describe, expect, it } from 'vitest';
import { findOverlap, slotsFor, windowsFor } from '../src/services/slots';

describe('slots', () => {
  it('detects overlaps', () => {
    expect(findOverlap([{ start: '09:00', end: '12:00' }, { start: '11:30', end: '13:00' }])).toBeTruthy();
    expect(findOverlap([{ start: '09:00', end: '12:00' }, { start: '12:00', end: '13:00' }])).toBeNull();
  });
  it('derives slots from weekly rule (2026-12-14 is Monday)', () => {
    const s = { weeklyRules: [{ dayOfWeek: 1, start: '09:00', end: '10:00', slotMinutes: 20, capacity: 2 }], effectiveFrom: '2026-12-01' };
    expect(slotsFor('2026-12-14', windowsFor('2026-12-14', s, []))).toHaveLength(3);
  });
  it('closure wins; custom hours replace rules', () => {
    const s = { weeklyRules: [{ dayOfWeek: 1, start: '09:00', end: '10:00', slotMinutes: 30, capacity: 1 }], effectiveFrom: '2026-12-01' };
    expect(windowsFor('2026-12-14', s, [{ type: 'closed', startDate: '2026-12-14', endDate: '2026-12-15', windows: [] }])).toEqual([]);
    const w = [{ start: '15:00', end: '16:00', slotMinutes: 30, capacity: 1 }];
    expect(windowsFor('2026-12-14', s, [{ type: 'custom_hours', startDate: '2026-12-14', endDate: '2026-12-14', windows: w }])).toEqual(w);
  });
});
