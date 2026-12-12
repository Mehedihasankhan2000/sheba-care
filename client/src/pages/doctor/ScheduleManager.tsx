import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import { useLiveRefresh } from '../../lib/useLiveRefresh';

interface Rule { dayOfWeek: number; start: string; end: string; slotMinutes: number; capacity: number }
interface Exc { _id: string; type: 'closed' | 'custom_hours'; startDate: string; endDate: string; reason?: string }
interface Sched { status: 'draft' | 'published'; effectiveFrom: string; effectiveTo?: string | null; weeklyRules: Rule[]; version: number }
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const today = () => new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);

export default function ScheduleManager({ practiceId }: { practiceId: string }) {
  const [sched, setSched] = useState<Sched | null>(null); const [exceptions, setExceptions] = useState<Exc[]>([]);
  const [rules, setRules] = useState<Rule[]>([]); const [from, setFrom] = useState(today()); const [to, setTo] = useState('');
  const [history, setHistory] = useState<any[]>([]); const [preview, setPreview] = useState<any>(null);
  const [msg, setMsg] = useState(''); const [conflicts, setConflicts] = useState<any[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [exc, setExc] = useState({ type: 'closed', startDate: today(), endDate: today(), reason: '', start: '09:00', end: '12:00', slotMinutes: 20, capacity: 1 });
  const [pending, setPending] = useState<null | (() => Promise<void>)>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ schedule: Sched | null; exceptions: Exc[] }>(`/practices/${practiceId}/schedule`);
      setSched(r.schedule); setExceptions(r.exceptions);
      if (r.schedule) { setRules(r.schedule.weeklyRules); setFrom(r.schedule.effectiveFrom); setTo(r.schedule.effectiveTo ?? ''); }
      setHistory((await api<{ history: any[] }>(`/practices/${practiceId}/schedule/history`)).history);
      setPreview(await api(`/practices/${practiceId}/availability`));
      setLoadError('');
    } catch (e) {
      setLoadError(e instanceof ApiError ? e.message : 'Could not load schedule details. Please try again.');
    }
  }, [practiceId]);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(practiceId, () => { load(); });

  // Runs a change; on 409 EXISTING_APPOINTMENTS_AFFECTED, asks the doctor before re-sending with acknowledgement.
  const guarded = (send: (ack: boolean) => Promise<unknown>) => async () => {
    setMsg(''); setConflicts(null); setPending(null);
    try { await send(false); setMsg('Saved'); await load(); }
    catch (e) {
      if (e instanceof ApiError && e.code === 'EXISTING_APPOINTMENTS_AFFECTED') {
        setConflicts(e.details?.conflicts ?? []);
        setPending(() => async () => { try { await send(true); setConflicts(null); setPending(null); setMsg('Saved; existing appointments left untouched'); await load(); } catch (e2) { setMsg(e2 instanceof ApiError ? e2.message : 'Failed'); } });
      } else setMsg(e instanceof ApiError ? `${e.message}${e.details ? ': ' + e.details.map?.((d: any) => d.message).join('; ') : ''}` : 'Failed');
    }
  };
  const saveSchedule = guarded(ack => api(`/practices/${practiceId}/schedule`, { method: 'PUT',
    body: { weeklyRules: rules, effectiveFrom: from, effectiveTo: to || null, expectedVersion: sched?.version ?? 0, acknowledgeExistingAppointments: ack } }));
  const addException = guarded(ack => api(`/practices/${practiceId}/exceptions`, { method: 'POST', body: {
    type: exc.type, startDate: exc.startDate, endDate: exc.type === 'closed' ? exc.endDate : exc.startDate, reason: exc.reason || undefined,
    windows: exc.type === 'custom_hours' ? [{ start: exc.start, end: exc.end, slotMinutes: exc.slotMinutes, capacity: exc.capacity }] : [],
    acknowledgeExistingAppointments: ack } }));
  const publish = async (p: 'publish' | 'unpublish') => { try { await api(`/practices/${practiceId}/schedule/${p}`, { method: 'POST' }); await load(); } catch (e) { setMsg(e instanceof ApiError ? e.message : 'Failed'); } };
  const upd = (i: number, k: keyof Rule, v: string | number) => setRules(rs => rs.map((r, j) => j === i ? { ...r, [k]: v } : r));

  return (
    <div className="content-wrap schedule-page">
      <header className="page-heading">
        <div><span className="eyebrow">CONSULTATION AVAILABILITY</span><h1>Set your hours, your way.</h1><p>Create a dependable weekly schedule, add exceptions and publish the hours patients can see.</p></div>
        <div className="heading-art" aria-hidden="true"><span>◷</span></div>
      </header>
      {loadError && <p role="alert" className="alert">{loadError} <button className="text-button" onClick={load}>Try again</button></p>}
      <section className="surface-card">
        <div className="section-title-row">
          <div><h2>Weekly consultation hours</h2><p>Set recurring availability. A draft stays private until you publish it.</p></div>
          {sched && <span className={`status-pill ${sched.status === 'published' ? 'active' : ''}`}>{sched.status} · v{sched.version}</span>}
        </div>
        {rules.map((r, i) => (
          <div key={i} className="rule-row">
            <select aria-label="Day of week" value={r.dayOfWeek} onChange={e => upd(i, 'dayOfWeek', +e.target.value)}>{DAYS.map((d, n) => <option key={d} value={n}>{d}</option>)}</select>
            <input aria-label="Start time" type="time" value={r.start} onChange={e => upd(i, 'start', e.target.value)} />
            <input aria-label="End time" type="time" value={r.end} onChange={e => upd(i, 'end', e.target.value)} />
            <label>Slot <input aria-label="Slot duration in minutes" type="number" min={5} value={r.slotMinutes} onChange={e => upd(i, 'slotMinutes', +e.target.value)} /> min</label>
            <label>Capacity <input aria-label="Capacity per slot" type="number" min={1} value={r.capacity} onChange={e => upd(i, 'capacity', +e.target.value)} /></label>
            <button className="text-button" onClick={() => setRules(rs => rs.filter((_, j) => j !== i))}>Remove</button>
          </div>))}
        <button className="button button-secondary button-small" style={{ marginTop: 10 }} onClick={() => setRules(rs => [...rs, { dayOfWeek: 1, start: '09:00', end: '12:00', slotMinutes: 20, capacity: 1 }])}>＋ Add weekly hours</button>
        <div className="date-range">
          <label>Effective from <input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
          <label>Until (optional) <input type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
        </div>
        <div className="schedule-actions">
          <button className="button button-primary" onClick={saveSchedule} disabled={!rules.length}>Save schedule</button>
          {sched && (sched.status === 'draft'
            ? <button className="button button-secondary" onClick={() => publish('publish')}>Publish hours <span aria-hidden="true">→</span></button>
            : <button className="button button-secondary" onClick={() => publish('unpublish')}>Unpublish</button>)}
        </div>
        {msg && <p role="alert" className="message">{msg}</p>}
        {conflicts && (
          <div role="alertdialog" className="conflict-box">
            <p className="font-medium">{conflicts.length} confirmed appointment(s) fall outside the new availability. They will stay confirmed and will not be moved or cancelled.</p>
            <ul className="list-disc pl-5">{conflicts.slice(0, 8).map(c => <li key={c.appointmentId}>{new Date(c.slotStart).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' })} — {c.reason}</li>)}</ul>
            <div className="schedule-actions"><button className="button button-primary" style={{ background: '#a97820' }} onClick={() => pending?.()}>Apply anyway</button><button className="button button-secondary" onClick={() => setConflicts(null)}>Keep current hours</button></div>
          </div>)}
      </section>

      {sched && (
        <section className="surface-card">
          <div className="section-title-row"><div><h2>Exceptions &amp; temporary closures</h2><p>Adjust a specific date without changing your recurring weekly hours.</p></div></div>
          <div className="schedule-actions">
            <select aria-label="Exception type" value={exc.type} onChange={e => setExc({ ...exc, type: e.target.value })}><option value="closed">Temporary closure</option><option value="custom_hours">Custom hours</option></select>
            <input aria-label="Exception start date" type="date" min={today()} value={exc.startDate} onChange={e => setExc({ ...exc, startDate: e.target.value, endDate: exc.endDate < e.target.value ? e.target.value : exc.endDate })} />
            {exc.type === 'closed'
              ? <input aria-label="Exception end date" type="date" min={exc.startDate} value={exc.endDate} onChange={e => setExc({ ...exc, endDate: e.target.value })} />
              : <><input aria-label="Custom hours start time" type="time" value={exc.start} onChange={e => setExc({ ...exc, start: e.target.value })} /><input aria-label="Custom hours end time" type="time" value={exc.end} onChange={e => setExc({ ...exc, end: e.target.value })} />
                <input aria-label="Slot duration" type="number" min={5} value={exc.slotMinutes} onChange={e => setExc({ ...exc, slotMinutes: +e.target.value })} /><input aria-label="Capacity" type="number" min={1} value={exc.capacity} onChange={e => setExc({ ...exc, capacity: +e.target.value })} /></>}
            <input aria-label="Reason for exception" placeholder="Reason (optional)" value={exc.reason} onChange={e => setExc({ ...exc, reason: e.target.value })} />
            <button className="button button-secondary button-small" onClick={addException}>Add exception</button>
          </div>
          <ul className="schedule-list">{exceptions.map(x => (
            <li key={x._id}><span>{x.type === 'closed' ? 'Closed' : 'Custom hours'} · {x.startDate}{x.endDate !== x.startDate && ` → ${x.endDate}`} {x.reason && `· ${x.reason}`}</span>
              <button onClick={async () => { await api(`/practices/${practiceId}/exceptions/${x._id}`, { method: 'DELETE' }); load(); }}>Remove</button></li>))}</ul>
        </section>)}

      {preview && (
        <section className="surface-card"><h2>Preview · next 14 days</h2>
          <div style={{ marginTop: 10 }}>{preview.days.filter((d: any) => d.slots.length).map((d: any) => <div key={d.date} className="preview-day"><b>{d.date}</b><span>{d.slots.length} slots · {d.slots.reduce((n: number, s: any) => n + s.booked, 0)} booked</span></div>)}</div>
        </section>)}
      <section className="surface-card"><h2>Change history</h2>
        <ul className="history-list">{history.map(h => <li key={h._id}>{new Date(h.at).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' })} — {h.action} (v{h.version}){h.affectedAppointments?.length ? ` · ${h.affectedAppointments.length} existing appointment(s) left untouched` : ''}</li>)}</ul></section>
    </div>
  );
}
