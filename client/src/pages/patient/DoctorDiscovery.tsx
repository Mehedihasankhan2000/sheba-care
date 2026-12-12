import { useState } from 'react';
import { api, ApiError } from '../../lib/api';

interface Cand { formatted: string; lat: number; lon: number; placeId: string }
interface Item { practiceId: string; practiceName: string; addressText: string; area?: string; consultationFee: number; distanceKm?: number; doctor: { fullName: string; specialty: string } }

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(part => part[0] ?? '').join('').toUpperCase();

export default function DoctorDiscovery({ onSelect }: { onSelect?: (practiceId: string) => void }) {
  const [specialty, setSpecialty] = useState('');
  const [area, setArea] = useState('');
  const [radiusKm, setRadius] = useState(10);
  const [placeText, setPlaceText] = useState('');
  const [cands, setCands] = useState<Cand[]>([]);
  const [origin, setOrigin] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setErr('');
    setBusy(true);
    try { await fn(); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.'); }
    finally { setBusy(false); }
  };
  const findPlace = () => run(async () => {
    const result = await api<{ candidates: Cand[] }>(`/geo/search?text=${encodeURIComponent(placeText)}`);
    setCands(result.candidates);
    if (!result.candidates.length) setErr('We could not find that place. Try a nearby landmark or another spelling.');
  });
  const useMyLocation = () => {
    if (!navigator.geolocation) { setErr('Location is not available in this browser. Search for a place instead.'); return; }
    navigator.geolocation.getCurrentPosition(
      p => { setOrigin({ lat: p.coords.latitude, lng: p.coords.longitude, label: 'My current location' }); setErr(''); },
      () => setErr('Location permission was not granted. Search for a place instead.')
    );
  };
  const search = () => run(async () => {
    const q = new URLSearchParams();
    if (specialty.trim()) q.set('specialty', specialty.trim());
    if (area.trim()) q.set('area', area.trim());
    if (origin) { q.set('lat', String(origin.lat)); q.set('lng', String(origin.lng)); q.set('radiusKm', String(radiusKm)); }
    const result = await api<{ total: number; items: Item[] }>(`/discovery/doctors?${q}`);
    setItems(result.items);
    setTotal(result.total);
  });

  return (
    <div className="content-wrap">
      <header className="page-heading">
        <div>
          <span className="eyebrow">YOUR HEALTH, YOUR CHOICE</span>
          <h1>Find care that feels right.</h1>
          <p>Explore verified doctors and practices near you. Compare specialties, locations and consultation fees in one place.</p>
        </div>
        <div className="heading-art" aria-hidden="true"><span>✚</span></div>
      </header>

      <div className="search-layout">
        <div className="search-main">
          <section className="search-card" aria-label="Search doctor practices">
            <h2 className="search-card-title">What kind of care are you looking for?</h2>
            <div className="search-fields">
              <label>
                <span className="field-label">SPECIALTY</span>
                <input className="control" placeholder="e.g. Cardiology" value={specialty} onChange={e => setSpecialty(e.target.value)} />
              </label>
              <label>
                <span className="field-label">PRACTICE AREA</span>
                <input className="control" placeholder="e.g. Dhanmondi" value={area} onChange={e => setArea(e.target.value)} />
              </label>
              <div className="location-field">
                <label htmlFor="location-search" className="field-label">YOUR LOCATION <span style={{ color: '#99a8a2', fontWeight: 400 }}>· optional</span></label>
                <div className="location-search-row">
                  <input id="location-search" className="control" placeholder="Search an address, area or landmark" value={placeText} onChange={e => setPlaceText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && placeText.trim().length >= 3 && !busy) findPlace(); }} />
                  <div className="location-buttons">
                    <button className="button-location" onClick={findPlace} disabled={placeText.trim().length < 3 || busy}>Find place</button>
                    <button className="button-location" onClick={useMyLocation}>◎ Use my location</button>
                  </div>
                </div>
                <span className="field-hint">Add a location to see how far each verified practice is from you.</span>
                {cands.length > 0 && (
                  <div className="place-options" role="listbox" aria-label="Location suggestions">
                    {cands.map(c => <button key={c.placeId} className="place-option" role="option" aria-selected={origin?.label === c.formatted} onClick={() => { setOrigin({ lat: c.lat, lng: c.lon, label: c.formatted }); setCands([]); setErr(''); }}>{c.formatted}</button>)}
                  </div>
                )}
              </div>
            </div>
            {origin && (
              <div className="location-summary">
                <div><span className="location-summary-label">DISTANCE MEASURED FROM</span><strong>{origin.label}</strong></div>
                <div className="location-actions">
                  <label className="location-summary-label">WITHIN <select className="radius-select" value={radiusKm} onChange={e => setRadius(+e.target.value)}>{[2, 5, 10, 20, 50].map(k => <option key={k} value={k}>{k} km</option>)}</select></label>
                  <button className="text-button" onClick={() => setOrigin(null)}>Remove</button>
                </div>
              </div>
            )}
            <button className="button button-primary search-submit" onClick={search} disabled={busy}>
              {busy ? 'Finding practices…' : <>Search verified practices <span aria-hidden="true">→</span></>}
            </button>
          </section>

          {err && <p role="alert" className="alert" style={{ marginTop: 12 }}>{err}</p>}

          <div className="results-header">
            <h2>{total === null ? 'Practices for you' : 'Search results'}</h2>
            {total !== null && <span className="results-count">{total} {total === 1 ? 'practice' : 'practices'}</span>}
          </div>
          {total === 0 && (
            <div className="search-empty">
              <span className="empty-icon">⌕</span>
              <strong>No matching practices yet</strong>
              <p>Try a broader specialty or area, or increase your search radius.</p>
            </div>
          )}
          {total === null && (
            <div className="search-empty">
              <span className="empty-icon">✚</span>
              <strong>Start with what matters to you</strong>
              <p>Choose a specialty, area or location, then search to see verified practices.</p>
            </div>
          )}
          {items.length > 0 && (
            <div className="doctor-list">
              {items.map(item => (
                <article key={item.practiceId} className="doctor-card">
                  <div className="doctor-avatar" aria-hidden="true">{initials(item.doctor.fullName)}</div>
                  <div className="doctor-info">
                    <h3 className="doctor-name">{item.doctor.fullName}<span className="verified-badge"><span aria-hidden="true">✓</span> Verified</span></h3>
                    <p className="doctor-specialty">{item.doctor.specialty}</p>
                    <div className="doctor-practice"><span aria-hidden="true">⌖</span><span>{item.practiceName} · {item.addressText}</span></div>
                  </div>
                  <div className="doctor-meta">
                    <div className="fee-value">৳{item.consultationFee}</div>
                    <div className="fee-label">consultation fee</div>
                    {item.distanceKm !== undefined && <div className="distance-label">{item.distanceKm} km away</div>}
                    {onSelect && <button className="doctor-card-action" onClick={() => onSelect(item.practiceId)}>View practice <span aria-hidden="true">→</span></button>}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        <aside className="search-aside">
          <section className="aside-card tint">
            <span className="aside-icon" aria-hidden="true">✓</span>
            <h3>Verified, not just listed</h3>
            <p>Search results include only active practices belonging to verified doctors.</p>
            <div className="aside-steps">
              <div className="aside-step"><span className="step-number">1</span><span>Choose a specialty or area</span></div>
              <div className="aside-step"><span className="step-number">2</span><span>Compare nearby practice fees</span></div>
              <div className="aside-step"><span className="step-number">3</span><span>View published consultation hours</span></div>
            </div>
          </section>
          <section className="aside-card">
            <span className="aside-icon" aria-hidden="true">◎</span>
            <h3>Distance that makes sense</h3>
            <p>Use your current location or choose a place. Your location is only used to sort and filter nearby practices.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
