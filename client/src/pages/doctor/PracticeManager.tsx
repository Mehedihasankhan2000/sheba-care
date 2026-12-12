import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api';

export interface PracticeDto { _id: string; name: string; addressText: string; consultationFee: number; status: string; geocode?: { formatted: string } }
interface Cand { formatted: string; lat: number; lon: number; confidence: number; placeId: string; confirmationToken: string }

export default function PracticeManager() {
  const [list, setList] = useState<PracticeDto[]>([]);
  const [editing, setEditing] = useState<PracticeDto | null>(null);
  const [name, setName] = useState('');
  const [addressText, setAddress] = useState('');
  const [fee, setFee] = useState(500);
  const [cands, setCands] = useState<Cand[]>([]);
  const [picked, setPicked] = useState<Cand | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);

  const load = useCallback(async () => {
    try { setList((await api<{ practices: PracticeDto[] }>('/practices/mine')).practices); }
    catch (e) { setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'Could not load your practices.' }); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const fail = (e: unknown) => setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'Something went wrong. Please try again.' });

  const geocode = async () => {
    setMsg(null);
    setPicked(null);
    setCands([]);
    setWorking(true);
    try {
      const result = await api<{ candidates: Cand[] }>('/geo/geocode', { method: 'POST', body: { addressText } });
      setCands(result.candidates);
      if (!result.candidates.length) setMsg({ ok: false, text: 'No matching locations were returned. Check the address and try again.' });
    } catch (e) { fail(e); }
    finally { setWorking(false); }
  };
  const save = async () => {
    if (!picked) { setMsg({ ok: false, text: 'Find and confirm the correct location before saving.' }); return; }
    setWorking(true);
    setMsg(null);
    try {
      const body = { name: name.trim(), addressText: addressText.trim(), consultationFee: fee, confirmationToken: picked.confirmationToken };
      await api(editing ? `/practices/${editing._id}` : '/practices', { method: editing ? 'PUT' : 'POST', body });
      setMsg({ ok: true, text: editing ? 'Practice updated successfully.' : 'Practice added successfully.' });
      resetForm();
      await load();
    } catch (e) { fail(e); }
    finally { setWorking(false); }
  };
  const toggle = async (practice: PracticeDto) => {
    setWorking(true);
    try {
      await api(`/practices/${practice._id}/status`, { method: 'PATCH', body: { status: practice.status === 'active' ? 'inactive' : 'active' } });
      await load();
    } catch (e) { fail(e); }
    finally { setWorking(false); }
  };
  const resetForm = () => {
    setEditing(null); setName(''); setAddress(''); setFee(500); setCands([]); setPicked(null);
  };
  const edit = (practice: PracticeDto) => {
    setEditing(practice); setName(practice.name); setAddress(practice.addressText); setFee(practice.consultationFee);
    setCands([]); setPicked(null); setMsg(null);
  };

  return (
    <div className="content-wrap">
      <header className="page-heading">
        <div><span className="eyebrow">DOCTOR WORKSPACE</span><h1>Your practice, made visible.</h1><p>Keep your public practice information accurate so patients can find you with confidence.</p></div>
        <div className="heading-art" aria-hidden="true"><span>⌂</span></div>
      </header>

      <section className="surface-card practice-form-card">
        <div className="section-title-row">
          <div><h2>{editing ? 'Edit practice details' : 'Add a practice'}</h2><p>Confirm the address on the map results before you save.</p></div>
          <span className="verified-badge">⌖ Location required</span>
        </div>
        <div className="form-grid">
          <label>
            <span className="field-label">PRACTICE NAME</span>
            <input className="control" placeholder="e.g. Greenlife Medical Centre" value={name} onChange={e => setName(e.target.value)} />
          </label>
          <label>
            <span className="field-label">CONSULTATION FEE</span>
            <span className="fee-input-row"><span className="fee-prefix">৳</span><input type="number" min={0} className="control" value={fee} onChange={e => setFee(+e.target.value)} /></span>
          </label>
          <label className="form-span">
            <span className="field-label">FULL PRACTICE ADDRESS</span>
            <textarea className="control" placeholder="House, road, area, city — add details to get a precise match" value={addressText} onChange={e => { setAddress(e.target.value); setPicked(null); setCands([]); }} />
            <span className="field-hint">We use Geoapify to find real address matches. Coordinates are saved only after you confirm a result.</span>
          </label>
        </div>
        <div className="form-actions">
          <button className="button button-secondary" onClick={geocode} disabled={addressText.trim().length < 8 || working}>{working ? 'Finding address…' : <>⌖ Find address on map</>}</button>
          <button className="button button-primary" onClick={save} disabled={!name.trim() || !picked || fee < 0 || working}>{working ? 'Saving…' : editing ? 'Save changes' : 'Add practice'} <span aria-hidden="true">→</span></button>
          {editing && <button className="text-button" onClick={() => { resetForm(); setMsg(null); }}>Cancel edit</button>}
        </div>
        {cands.length > 0 && (
          <fieldset className="location-confirm">
            <legend>Confirm the correct location</legend>
            <div className="candidate-list">
              {cands.map(candidate => (
                <label key={candidate.placeId} className={`candidate-option ${picked?.placeId === candidate.placeId ? 'selected' : ''}`}>
                  <input type="radio" name="candidate" checked={picked?.placeId === candidate.placeId} onChange={() => { setPicked(candidate); setMsg(null); }} />
                  <span className="candidate-address">{candidate.formatted}<small className="candidate-meta">Match confidence · {(candidate.confidence * 100).toFixed(0)}%</small></span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {msg && <p role={msg.ok ? 'status' : 'alert'} className={`alert ${msg.ok ? 'alert-success' : ''}`} style={{ marginTop: 13 }}>{msg.text}</p>}
      </section>

      <div className="results-header"><h2>My practices</h2><span className="results-count">{list.length} {list.length === 1 ? 'practice' : 'practices'}</span></div>
      {loading && <div className="search-empty" aria-live="polite"><strong>Loading practices…</strong></div>}
      {!loading && list.length === 0 && (
        <div className="search-empty"><span className="empty-icon">⌂</span><strong>Your practices will show here</strong><p>Add a practice above to make it discoverable to patients.</p></div>
      )}
      {!loading && list.length > 0 && (
        <div className="practice-list">
          {list.map(practice => (
            <article key={practice._id} className="surface-card practice-card">
              <span className="practice-card-mark" aria-hidden="true">⌂</span>
              <div className="practice-main">
                <div className="practice-title-line"><h3>{practice.name}</h3><span className={`status-pill ${practice.status === 'active' ? 'active' : ''}`}>{practice.status}</span></div>
                <p className="practice-address">{practice.geocode?.formatted ?? practice.addressText}</p>
              </div>
              <span className="fee-note">৳{practice.consultationFee} · consultation</span>
              <div className="practice-actions">
                <button className="button button-secondary button-small" onClick={() => edit(practice)}>Edit</button>
                <button className="button button-secondary button-small" onClick={() => toggle(practice)} disabled={working}>{practice.status === 'active' ? 'Deactivate' : 'Activate'}</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
