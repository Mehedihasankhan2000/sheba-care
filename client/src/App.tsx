import { useEffect, useState } from 'react';
import { api } from './lib/api';
import DoctorDiscovery from './pages/patient/DoctorDiscovery';
import PracticeAvailability from './pages/patient/PracticeAvailability';
import PracticeManager, { PracticeDto } from './pages/doctor/PracticeManager';
import ScheduleManager from './pages/doctor/ScheduleManager';

type Tab = 'discover' | 'practices' | 'schedule';

const navigation: { id: Tab; label: string; caption: string; icon: string }[] = [
  { id: 'discover', label: 'Find care', caption: 'Patient discovery', icon: '⌕' },
  { id: 'practices', label: 'My practices', caption: 'Doctor workspace', icon: '⌂' },
  { id: 'schedule', label: 'My schedule', caption: 'Doctor workspace', icon: '▦' },
];

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('token') ?? '');
  const [tab, setTab] = useState<Tab>('discover');
  const [viewing, setViewing] = useState<string | null>(null);
  const [mine, setMine] = useState<PracticeDto[]>([]);
  const [selected, setSelected] = useState('');
  const [tokenOpen, setTokenOpen] = useState(false);
  const [mineStatus, setMineStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [practiceRequest, setPracticeRequest] = useState(0);

  useEffect(() => {
    if (tab !== 'schedule') return;
    setMineStatus('loading');
    api<{ practices: PracticeDto[] }>('/practices/mine')
      .then(r => {
        setMine(r.practices);
        setSelected(current => r.practices.some(p => p._id === current) ? current : r.practices[0]?._id ?? '');
        setMineStatus('ready');
      })
      .catch(() => { setMine([]); setMineStatus('error'); });
  }, [tab, practiceRequest]);

  const saveToken = () => {
    localStorage.setItem('token', token.trim());
    location.reload();
  };
  const goToTab = (next: Tab) => {
    setTab(next);
    setViewing(null);
  };

  return (
    <div className="app-shell">
      <aside className="side-rail">
        <a className="brand-lockup" href="#" onClick={e => { e.preventDefault(); goToTab('discover'); }}>
          <span className="brand-mark" aria-hidden="true">+</span>
          <span><strong>sheba</strong><small>CARE, CLOSER.</small></span>
        </a>
        <div className="nav-section-label">WORKSPACE</div>
        <nav className="main-nav" aria-label="Main navigation">
          {navigation.map(item => (
            <button key={item.id} className={`nav-item ${tab === item.id ? 'active' : ''}`} onClick={() => goToTab(item.id)}>
              <span className="nav-icon" aria-hidden="true">{item.icon}</span>
              <span><strong>{item.label}</strong><small>{item.caption}</small></span>
              {tab === item.id && <span className="nav-current" aria-hidden="true" />}
            </button>
          ))}
        </nav>
        <div className="rail-note">
          <span className="rail-note-icon">✳</span>
          <strong>Care you can trust</strong>
          <p>Discover verified practices and clear consultation information.</p>
        </div>
        <div className="rail-footer"><span className="status-dot" /> Secure care directory</div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="topbar-context">
            <span className="mobile-brand"><span className="brand-mark">+</span> sheba</span>
            <span className="breadcrumb">Sheba Care <span>/</span> {viewing ? 'Practice details' : navigation.find(n => n.id === tab)?.label}</span>
          </div>
          <div className="topbar-actions">
            <span className="topbar-status"><span className="status-dot" /> Care directory</span>
            <button className={`token-toggle ${tokenOpen ? 'selected' : ''}`} onClick={() => setTokenOpen(open => !open)} title="Configure development access">
              <span aria-hidden="true">⚙</span><span>API access</span>
            </button>
          </div>
          {tokenOpen && (
            <div className="token-popover">
              <label htmlFor="api-token">Development JWT</label>
              <p>Paste a doctor token to manage practices and schedules.</p>
              <div className="token-row">
                <input id="api-token" type="password" placeholder="Paste JWT" value={token} onChange={e => setToken(e.target.value)} />
                <button className="button button-primary button-small" onClick={saveToken}>Save</button>
              </div>
            </div>
          )}
        </header>
        <main className="main-content">
          {tab === 'discover' && (viewing
            ? <div className="content-wrap">
              <button className="back-link" onClick={() => setViewing(null)}><span aria-hidden="true">←</span> Back to results</button>
              <PracticeAvailability practiceId={viewing} />
            </div>
            : <DoctorDiscovery onSelect={setViewing} />)}
          {tab === 'practices' && <PracticeManager />}
          {tab === 'schedule' && (
            <div className="content-wrap">
              <div className="practice-switcher">
                <div><span className="eyebrow">CURRENT PRACTICE</span>
                  <select value={selected} onChange={e => setSelected(e.target.value)} aria-label="Select a practice">
                    {mine.length === 0 && <option value="">No practices yet</option>}
                    {mine.map(p => <option key={p._id} value={p._id}>{p.name} · {p.status}</option>)}
                  </select>
                </div>
                <span className="switcher-icon" aria-hidden="true">⌄</span>
              </div>
              {mineStatus === 'loading'
                ? <div className="empty-card" aria-live="polite"><span className="empty-icon">…</span><h2>Loading your practices</h2><p>Getting your schedule workspace ready.</p></div>
                : mineStatus === 'error'
                  ? <div className="empty-card" role="alert"><span className="empty-icon">!</span><h2>Could not load your practices</h2><p>Check your API access and connection, then try again.</p><button className="button button-secondary" onClick={() => setPracticeRequest(n => n + 1)}>Try again</button></div>
                  : selected
                ? <ScheduleManager key={selected} practiceId={selected} />
                : <div className="empty-card"><span className="empty-icon">▦</span><h2>No practice to schedule yet</h2><p>Create a practice and confirm its location before setting consultation hours.</p><button className="button button-primary" onClick={() => goToTab('practices')}>Set up a practice <span>→</span></button></div>}
            </div>)}
        </main>
      </div>
    </div>
  );
}
