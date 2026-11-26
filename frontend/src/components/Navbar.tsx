import React from 'react';
import {
  Activity,
  Layers,
  ListOrdered,
  Cpu,
  History,
  AlertTriangle,
  FileSpreadsheet,
  Search,
  Wifi,
  WifiOff,
  Zap,
  Route,
  Sparkles
} from 'lucide-react';

interface NavbarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isConnected: boolean;
}

const NAV_ITEMS = [
  { id: 'creator',      label: 'Factory Designer', icon: Sparkles },
  { id: 'dashboard',    label: 'Dashboard',        icon: Activity },
  { id: 'cells',        label: 'Cell Mgmt',        icon: Layers },
  { id: 'routing',      label: 'Routing',          icon: Route },
  { id: 'queue',        label: 'Prod Queue',       icon: ListOrdered },
  { id: 'equipment',    label: 'Equipment',        icon: Cpu },
  { id: 'traceability', label: 'Traceability',     icon: Search },
  { id: 'history',      label: 'History',          icon: History },
  { id: 'faults',       label: 'Faults',           icon: AlertTriangle },
  { id: 'csv',          label: 'CSV Logs',         icon: FileSpreadsheet },
];

export const Navbar: React.FC<NavbarProps> = ({ activeTab, setActiveTab, isConnected }) => {
  return (
    <aside className="sidebar-nav">
      {/* ── Brand / Logo ── */}
      <div className="sidebar-brand">
        <div className="sidebar-logo">
          <Zap size={16} color="#ffffff" strokeWidth={2.2} />
        </div>
        <div className="sidebar-brand-text flex items-center">
          <span className="sidebar-brand-name">WeldingSim</span>
          <span className="sidebar-version">v2.4</span>
        </div>
      </div>

      <div className="sidebar-subtitle">
        Production Execution
      </div>

      {/* ── Navigation Items ── */}
      <nav className="sidebar-links">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`sidebar-link ${active ? 'sidebar-link-active' : ''}`}
            >
              <Icon
                size={16}
                strokeWidth={active ? 2.2 : 1.7}
                className={`sidebar-link-icon ${active ? 'text-slate-900' : 'text-slate-400'}`}
              />
              <span className="sidebar-link-label">{label}</span>
              {active && <div className="sidebar-link-indicator" />}
            </button>
          );
        })}
      </nav>

      {/* ── Footer Status ── */}
      <div className="sidebar-footer">
        <LiveClock />
        <ConnectionPill connected={isConnected} />
      </div>
    </aside>
  );
};

/* ── Live clock ── */
const LiveClock: React.FC = () => {
  const [time, setTime] = React.useState(() => new Date());
  React.useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="sidebar-clock">
      {time.toLocaleTimeString('en-GB', { hour12: false })}
    </span>
  );
};

/* ── Connection pill ── */
const ConnectionPill: React.FC<{ connected: boolean }> = ({ connected }) => (
  <div className={`sidebar-conn ${connected ? 'sidebar-conn-live' : 'sidebar-conn-off'}`}>
    {connected ? (
      <>
        <Wifi size={11} className="text-emerald-600" />
        <span>LIVE</span>
      </>
    ) : (
      <>
        <WifiOff size={11} className="text-rose-600" />
        <span>OFFLINE</span>
      </>
    )}
  </div>
);
