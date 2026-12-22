import {
  Activity,
  GitBranch,
  LayoutDashboard,
  Lightbulb,
  ListOrdered,
  PlayCircle,
  RotateCcw,
  X,
} from 'lucide-react';
import { NavSection } from '../types/routewise';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  criticalCount: number;
  insightCount: number;
  onResetDemo: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'router', label: 'Smart Router', icon: GitBranch },
  { id: 'simulator', label: 'Transaction Simulator', icon: PlayCircle },
  { id: 'banks', label: 'Bank Health', icon: Activity },
  { id: 'insights', label: 'AI Insights', icon: Lightbulb },
  { id: 'transactions', label: 'Transactions', icon: ListOrdered },
];

export function BrandMark() {
  return (
    <div className="flex items-center gap-2.5">
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect width="28" height="28" rx="7" fill="#0B1B34" />
        <path
          d="M6.5 19H11.5L15 9H21.5"
          stroke="#60A5FA"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M18.5 6L22 9L18.5 12"
          stroke="#A78BFA"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="7" cy="19" r="2" fill="#FFFFFF" />
      </svg>
      <span className="font-display text-[17px] font-bold tracking-tight text-navy-900 whitespace-nowrap">
        RouteWise
      </span>
    </div>
  );
}

export function Sidebar({
  activeSection,
  onSelect,
  mobileOpen,
  onCloseMobile,
  criticalCount,
  insightCount,
  onResetDemo,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex h-[60px] items-center justify-between px-5 border-b border-slate-200">
        <BrandMark />
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-navy-900"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const trailingCount =
            item.id === 'banks' && criticalCount > 0
              ? criticalCount
              : item.id === 'insights' && insightCount > 0
                ? insightCount
                : null;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-navy-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-blue-700' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </span>
              {trailingCount !== null && (
                <span
                  className={`text-xs font-mono tabular-nums shrink-0 ${
                    item.id === 'banks' ? 'text-rose-700 font-semibold' : 'text-slate-500'
                  }`}
                >
                  {trailingCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-3">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-navy-900">Simulated demo data</p>
          <p className="text-xs leading-relaxed text-slate-500">
            Bank health, outages, and routing recommendations are simulated locally — not live bank feeds.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetDemo}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-navy-900 transition-colors"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset demo data
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block fixed inset-y-0 left-0 w-[252px] z-30">
        {navContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-navy-950/35 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-[268px] max-w-[82vw] h-full z-10 shadow-xl">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
