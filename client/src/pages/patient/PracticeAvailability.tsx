import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import { useLiveRefresh } from '../../lib/useLiveRefresh';

interface Slot { start: string; end: string; capacity: number; booked: number; available: number }
interface Resp { practice: { name: string; addressText: string; consultationFee: number; doctor: { fullName: string; specialty: string } }; published: boolean; days: { date: string; slots: Slot[] }[] }
const fmt = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dhaka' });
const displayDate = (date: string, options: Intl.DateTimeFormatOptions) => new Date(`${date}T00:00:00+06:00`).toLocaleDateString('en-GB', { ...options, timeZone: 'Asia/Dhaka' });
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(part => part[0] ?? '').join('').toUpperCase();

export default function PracticeAvailability({ practiceId }: { practiceId: string }) {
  const [data, setData] = useState<Resp | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try { setData(await api<Resp>(`/public/practices/${practiceId}/availability`)); setErr(''); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Failed to load practice availability'); }
  }, [practiceId]);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(practiceId, load);

  if (err) return <div className="empty-card" role="alert"><span className="empty-icon">!</span><h2>Practice information unavailable</h2><p>{err}</p><button className="button button-secondary" onClick={load}>Try again</button></div>;
  if (!data) return <div className="empty-card" aria-live="polite"><span className="empty-icon">…</span><h2>Loading practice details</h2><p>Getting the latest public information.</p></div>;
  const { practice: p } = data;
  const availableDays = data.days.filter(day => day.slots.length > 0);

  return (
    <article className="surface-card availability-card">
      <header className="availability-hero">
        <div className="availability-kicker">Verified doctor practice</div>
        <h1>{p.doctor.fullName}</h1>
        <p className="availability-specialty">{p.doctor.specialty}</p>
        <div className="availability-facts">
          <span className="availability-fact">✓ Verified practice</span>
          <span className="availability-fact">{p.name}</span>
          <span className="availability-fact">{p.addressText}</span>
          <span className="availability-fact">Consultation · ৳{p.consultationFee}</span>
        </div>
      </header>
      <div className="availability-body">
        <div className="availability-title">
          <div><h2>Consultation hours</h2><p>Upcoming published availability · Dhaka time</p></div>
          <span className="results-count">{data.published ? 'Published' : 'Not published'}</span>
        </div>
        {!data.published && <div className="search-empty"><span className="empty-icon">◷</span><strong>Hours are not published yet</strong><p>This practice has not shared public consultation hours at this time.</p></div>}
        {data.published && availableDays.length === 0 && <div className="search-empty"><span className="empty-icon">◷</span><strong>No upcoming hours available</strong><p>There are no consultation slots listed for the upcoming period.</p></div>}
        {data.published && availableDays.length > 0 && (
          <div className="day-list">
            {availableDays.map(day => (
              <section key={day.date} className="day-row" aria-label={`Hours for ${displayDate(day.date, { weekday: 'long', day: 'numeric', month: 'long' })}`}>
                <div className="day-date">{displayDate(day.date, { weekday: 'long', day: 'numeric', month: 'short' })}<small>{day.slots.length} consultation {day.slots.length === 1 ? 'time' : 'times'}</small></div>
                <div className="slot-list">
                  {day.slots.map(slot => <span key={slot.start} className={`slot-chip ${slot.available ? '' : 'unavailable'}`}>{fmt(slot.start)}{slot.available > 0 && <span> · {slot.available} available</span>}{slot.available === 0 && <span> · Full</span>}</span>)}
                </div>
              </section>
            ))}
          </div>
        )}
        <p className="availability-footnote">Availability refreshes when the practice updates its schedule. Appointment booking is not part of this directory.</p>
      </div>
    </article>
  );
}
