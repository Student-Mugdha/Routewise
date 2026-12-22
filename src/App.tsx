import { useEffect, useMemo, useState } from 'react';
import { Menu, PlayCircle, RefreshCw } from 'lucide-react';
import {
  AIInsight,
  HealthStatus,
  NavSection,
  PaymentRoute,
  RazorpayEventRecord,
  RazorpayStatus,
  RoutingWeights,
  SimulationResult,
  TransactionRecord,
} from './types/routewise';
import {
  CONVENTIONAL_DEFAULT_ROUTE,
  classifyHealth,
  computeDashboardMetrics,
  estimateFeeInr,
  generateInsights,
  predictFailures,
  scoreRoutes,
} from './lib/routingEngine';
import {
  fetchRazorpayEvents,
  fetchRazorpayStatus,
} from './lib/razorpayClient';
import {
  loadPersistedState,
  resetPersistedState,
  savePersistedState,
} from './lib/storage';
import { Sidebar } from './components/Sidebar';
import { OverviewView } from './components/OverviewView';
import { SmartRouterView } from './components/SmartRouterView';
import { SimulatorView } from './components/SimulatorView';
import { BankHealthView } from './components/BankHealthView';
import { InsightsView } from './components/InsightsView';
import { TransactionsView } from './components/TransactionsView';
import { TransactionDrawer } from './components/TransactionDrawer';

const SECTION_LABELS: Record<NavSection, string> = {
  overview: 'Overview',
  router: 'Smart Router',
  simulator: 'Transaction Simulator',
  banks: 'Bank Health',
  insights: 'AI Insights',
  transactions: 'Transactions',
};

const SIM_NAMES = [
  'Riya Deshpande',
  'Varun Nair',
  'Anjali Iyer',
  'Deepak Kulkarni',
  'Komal Sharma',
  'Pranav Joshi',
];

const SIM_CATEGORIES = [
  'Checkout Demo',
  'Electronics',
  'SaaS Renewal',
  'Travel Booking',
];

function simulationToRecord(sim: SimulationResult): TransactionRecord {
  const name = SIM_NAMES[Math.floor(Math.random() * SIM_NAMES.length)];
  const cat = SIM_CATEGORIES[Math.floor(Math.random() * SIM_CATEGORIES.length)];
  const firstName = name.split(' ')[0].toLowerCase();
  const bankTag = sim.issuingBank === 'ANY' ? sim.finalRoute.bankCode : sim.issuingBank;
  const masked =
    sim.method === 'UPI'
      ? `${firstName}@ok${bankTag.toLowerCase()}`
      : sim.method === 'Card'
        ? `•••• ${Math.floor(1000 + Math.random() * 8999)}`
        : `${bankTag} Retail NB`;

  const selectedScore =
    sim.smartScores.find((s) => s.route.id === sim.finalRoute.id)?.compositeScore ?? 85;
  const failedAttempt = sim.attempts.find((a) => a.outcome === 'Failed');

  return {
    id: sim.transactionId,
    timestamp: sim.timestamp,
    customerName: name,
    maskedInstrument: masked,
    category: cat,
    amount: sim.amount,
    method: sim.method,
    issuingBank: bankTag,
    conventionalRouteId: sim.conventionalRoute.id,
    conventionalBank: sim.conventionalRoute.bankCode,
    conventionalOutcome: sim.conventionalOutcome,
    selectedRouteId: sim.finalRoute.id,
    selectedBank: sim.finalRoute.bankCode,
    selectedRail: sim.finalRoute.railName,
    status: sim.smartOutcome,
    fallbackUsed: sim.attempts.length > 1 || sim.smartOutcome === 'Recovered',
    attempts: sim.attempts,
    latencyMs: sim.totalLatencyMs,
    feeInr: sim.finalFeeInr,
    routeScore: selectedScore,
    revenueProtected: sim.revenueProtected,
    errorCode: failedAttempt?.errorCode,
    errorReason: failedAttempt?.errorMessage,
  };
}

export default function App() {
  const initial = useMemo(() => loadPersistedState(), []);
  const [routes, setRoutes] = useState<PaymentRoute[]>(initial.routes);
  const [transactions, setTransactions] = useState<TransactionRecord[]>(
    initial.transactions
  );
  const [weights, setWeights] = useState<RoutingWeights>(initial.weights);
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedTx, setSelectedTx] = useState<TransactionRecord | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [razorpayStatus, setRazorpayStatus] = useState<RazorpayStatus | null>(null);

  useEffect(() => {
    savePersistedState({ routes, transactions, weights });
  }, [routes, transactions, weights]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const ingestRazorpayEvents = (events: RazorpayEventRecord[], announce: boolean) => {
    if (events.length === 0) return;

    setTransactions((prev) => {
      const existingIds = new Set(prev.map((t) => t.id));
      const additions: TransactionRecord[] = [];

      events.forEach((ev) => {
        if (existingIds.has(ev.paymentId)) return;
        existingIds.add(ev.paymentId);

        const convRouteId = CONVENTIONAL_DEFAULT_ROUTE[ev.method];
        const convRoute = routes.find((r) => r.id === convRouteId) || routes[0];
        const scored = scoreRoutes(routes, {
          amount: ev.amountInr,
          method: ev.method,
          issuingBank: ev.bankCode,
          weights,
        });
        const best = scored.find((s) => s.selected) || scored[0];
        const fee = estimateFeeInr(best.route, ev.amountInr);
        const latency = best.route.latencyMs;

        additions.push({
          id: ev.paymentId,
          timestamp: ev.createdAt,
          customerName: ev.customerName,
          maskedInstrument: ev.maskedInstrument,
          category: 'Razorpay Test',
          amount: ev.amountInr,
          method: ev.method,
          issuingBank: ev.bankCode,
          conventionalRouteId: convRoute.id,
          conventionalBank: convRoute.bankCode,
          conventionalOutcome: ev.outcome,
          selectedRouteId: best.route.id,
          selectedBank: ev.bankCode,
          selectedRail: `${ev.bankCode} ${ev.method} (Razorpay Test)`,
          status: ev.outcome === 'Success' ? 'Success' : 'Failed',
          fallbackUsed: false,
          attempts: [
            {
              step: 1,
              routeId: best.route.id,
              railName: `${ev.bankCode} ${ev.method} (Razorpay Test)`,
              bankCode: ev.bankCode,
              score: best.compositeScore,
              latencyMs: latency,
              feeInr: fee,
              outcome: ev.outcome,
              errorCode: ev.errorCode,
              errorMessage: ev.errorReason,
            },
          ],
          latencyMs: latency,
          feeInr: fee,
          routeScore: best.compositeScore,
          revenueProtected: 0,
          errorCode: ev.errorCode,
          errorReason: ev.errorReason,
          source: ev.source,
        });
      });

      if (additions.length === 0) return prev;
      if (announce) {
        setToast(
          `Synced ${additions.length} verified Razorpay test ${
            additions.length === 1 ? 'payment' : 'payments'
          }.`
        );
      }
      return [...additions, ...prev];
    });
  };

  const handleIngestRazorpayEvent = (ev: RazorpayEventRecord) => {
    ingestRazorpayEvents([ev], false);

    // Gently nudge the matching bank rail's rolling health based on real test outcome
    setRoutes((prev) =>
      prev.map((r) => {
        if (r.bankCode !== ev.bankCode || r.method !== ev.method) return r;
        const delta = ev.outcome === 'Success' ? 0.6 : -4.5;
        const nextSr = Number(
          Math.max(52, Math.min(99.5, r.currentSuccessRate + delta)).toFixed(1)
        );
        const nextFail = Number((100 - nextSr).toFixed(1));
        const nextFailures = [...r.hourlyFailures.slice(1), nextFail];
        const nextLat = ev.outcome === 'Failed' ? r.latencyMs + 180 : Math.max(r.baselineLatencyMs, r.latencyMs - 20);
        const status = classifyHealth(nextSr, nextLat);
        return {
          ...r,
          currentSuccessRate: nextSr,
          latencyMs: nextLat,
          status,
          circuitBreakerTripped: status === 'Critical',
          hourlyFailures: nextFailures,
          trend: nextFailures.map((f, idx) => ({
            time: idx === 5 ? 'Now' : `-${5 - idx}h`,
            successRate: Number((100 - f).toFixed(1)),
            failureRate: f,
            latencyMs: idx === 5 ? nextLat : r.trend[idx]?.latencyMs ?? r.baselineLatencyMs,
          })),
          errorCode: ev.errorCode || r.errorCode,
          errorPattern: ev.errorReason || r.errorPattern,
          lastUpdated: new Date().toISOString(),
        };
      })
    );
  };

  const handleRefreshRazorpayEvents = async () => {
    const [status, events] = await Promise.all([
      fetchRazorpayStatus(),
      fetchRazorpayEvents(),
    ]);
    setRazorpayStatus(status);
    ingestRazorpayEvents(events, true);
  };

  useEffect(() => {
    void fetchRazorpayStatus().then((status) => {
      setRazorpayStatus(status);
      if (status.eventCount > 0) {
        void fetchRazorpayEvents().then((events) => ingestRazorpayEvents(events, false));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const metrics = useMemo(() => computeDashboardMetrics(transactions), [transactions]);

  const avgTicketInr = useMemo(() => {
    if (transactions.length === 0) return 3200;
    return Math.round(metrics.grossVolumeInr / transactions.length);
  }, [metrics.grossVolumeInr, transactions.length]);

  const predictions = useMemo(
    () => predictFailures(routes, avgTicketInr),
    [routes, avgTicketInr]
  );

  const insights = useMemo(
    () => generateInsights(routes, predictions, transactions, weights),
    [routes, predictions, transactions, weights]
  );

  const criticalCount = routes.filter((r) => r.status === 'Critical').length;

  const showToast = (msg: string) => setToast(msg);

  const handleToggleExcludeRoute = (routeId: string) => {
    setRoutes((prev) =>
      prev.map((r) => {
        if (r.id !== routeId) return r;
        const nextExcluded = !r.manuallyExcluded;
        showToast(
          nextExcluded
            ? `Excluded ${r.railName} from active routing.`
            : `Restored ${r.railName} to active routing.`
        );
        return { ...r, manuallyExcluded: nextExcluded };
      })
    );
  };

  const handleSetRouteHealth = (routeId: string, status: HealthStatus) => {
    const now = new Date().toISOString();
    setRoutes((prev) =>
      prev.map((r) => {
        if (r.id !== routeId) return r;
        const nextSr =
          status === 'Critical'
            ? Number((58 + Math.random() * 14).toFixed(1))
            : status === 'Degraded'
              ? Number((81 + Math.random() * 7).toFixed(1))
              : Number((Math.max(r.baselineSuccessRate, 94.5) + Math.random() * 2.5).toFixed(1));
        const cappedSr = Math.min(99.2, nextSr);
        const nextLat =
          status === 'Critical'
            ? Math.round(1900 + Math.random() * 650)
            : status === 'Degraded'
              ? Math.round(1050 + Math.random() * 450)
              : Math.round(r.baselineLatencyMs * (0.94 + Math.random() * 0.14));
        const nextFail = Number((100 - cappedSr).toFixed(1));
        const nextFailures = [...r.hourlyFailures.slice(1), nextFail];
        const nextTrend = nextFailures.map((f, idx) => ({
          time: idx === 5 ? 'Now' : `-${5 - idx}h`,
          successRate: Number((100 - f).toFixed(1)),
          failureRate: f,
          latencyMs: idx === 5 ? nextLat : r.trend[idx]?.latencyMs ?? r.baselineLatencyMs,
        }));

        showToast(
          status === 'Critical'
            ? `Simulated outage on ${r.railName}. Circuit breaker engaged.`
            : status === 'Degraded'
              ? `${r.railName} moved to degraded latency state.`
              : `Restored ${r.railName} to healthy baseline.`
        );

        return {
          ...r,
          currentSuccessRate: cappedSr,
          latencyMs: nextLat,
          status: classifyHealth(cappedSr, nextLat),
          hourlyFailures: nextFailures,
          trend: nextTrend,
          circuitBreakerTripped: status === 'Critical',
          lastUpdated: now,
        };
      })
    );
  };

  const handleSimulatePulse = () => {
    const now = new Date().toISOString();
    setRoutes((prev) =>
      prev.map((r) => {
        const jitterSr = (Math.random() - 0.5) * 1.4;
        const nextSr = Number(
          Math.max(54, Math.min(99.4, r.currentSuccessRate + jitterSr)).toFixed(1)
        );
        const jitterLat = Math.round((Math.random() - 0.5) * 70);
        const nextLat = Math.max(180, r.latencyMs + jitterLat);
        const nextFail = Number((100 - nextSr).toFixed(1));
        const nextFailures = [...r.hourlyFailures.slice(1), nextFail];
        const nextTrend = nextFailures.map((f, idx) => ({
          time: idx === 5 ? 'Now' : `-${5 - idx}h`,
          successRate: Number((100 - f).toFixed(1)),
          failureRate: f,
          latencyMs: idx === 5 ? nextLat : r.trend[idx]?.latencyMs ?? r.baselineLatencyMs,
        }));
        const status = classifyHealth(nextSr, nextLat);
        return {
          ...r,
          currentSuccessRate: nextSr,
          latencyMs: nextLat,
          status,
          circuitBreakerTripped: status === 'Critical',
          hourlyFailures: nextFailures,
          trend: nextTrend,
          lastUpdated: now,
        };
      })
    );
    showToast('Updated simulated bank telemetry across 15 payment rails.');
  };

  const handleRecordSimulation = (result: SimulationResult) => {
    const record = simulationToRecord(result);
    setTransactions((prev) => [record, ...prev]);
    showToast(
      result.revenueProtected > 0
        ? `Recorded ${record.id} — fallback protected checkout revenue.`
        : `Recorded ${record.id} (${result.smartOutcome}).`
    );
  };

  const handleRecordBatch = (results: SimulationResult[]) => {
    const newRecords = results.map(simulationToRecord).reverse();
    setTransactions((prev) => [...newRecords, ...prev]);
    showToast(`Added ${results.length} simulated payments to the ledger.`);
  };

  const handleApplyInsightAction = (insight: AIInsight) => {
    if (insight.actionType === 'exclude_route' && insight.affectedRouteId) {
      setRoutes((prev) =>
        prev.map((r) =>
          r.id === insight.affectedRouteId ? { ...r, manuallyExcluded: true } : r
        )
      );
      showToast('Mitigation applied: unhealthy route excluded from primary scoring.');
    } else if (insight.actionType === 'restore_route' && insight.affectedRouteId) {
      setRoutes((prev) =>
        prev.map((r) =>
          r.id === insight.affectedRouteId ? { ...r, manuallyExcluded: false } : r
        )
      );
      showToast('Route restored to active intelligent routing pool.');
    } else if (insight.actionType === 'optimize_success') {
      setWeights({ successWeight: 70, latencyWeight: 20, costWeight: 10 });
      showToast('Updated routing weights to prioritize Success Rate (70%).');
    } else if (insight.actionType === 'optimize_cost') {
      setWeights({ successWeight: 50, latencyWeight: 20, costWeight: 30 });
      showToast('Updated routing weights to balance Cost optimization (30%).');
    }
  };

  const handleResetDemo = () => {
    const fresh = resetPersistedState();
    setRoutes(fresh.routes);
    setTransactions(fresh.transactions);
    setWeights(fresh.weights);
    setSelectedTx(null);
    showToast('Reset demo environment to initial seeded state.');
  };

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-navy-900">
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        criticalCount={criticalCount}
        insightCount={insights.length}
        onResetDemo={handleResetDemo}
      />

      <div className="lg:pl-[252px] flex flex-col min-h-screen">
        {/* Clean Top Bar Contract: breadcrumb/context left, max 2 concise actions right */}
        <header className="sticky top-0 z-20 h-[60px] bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 rounded-md text-slate-600 hover:bg-slate-100 hover:text-navy-900"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-sm sm:text-base font-semibold text-navy-900 truncate whitespace-nowrap">
              {SECTION_LABELS[activeSection]}
            </h1>
            <span className="hidden sm:inline text-xs text-slate-400" aria-hidden="true">
              /
            </span>
            <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap">
              Demo simulation
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleSimulatePulse}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-navy-900 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              Refresh health
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('simulator')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-navy-900 text-white text-xs font-medium hover:bg-navy-800 transition-colors whitespace-nowrap shrink-0"
            >
              <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Run simulation
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {activeSection === 'overview' && (
            <OverviewView
              metrics={metrics}
              routes={routes}
              transactions={transactions}
              insights={insights}
              onNavigate={setActiveSection}
              onSelectTransaction={setSelectedTx}
            />
          )}

          {activeSection === 'router' && (
            <SmartRouterView
              routes={routes}
              weights={weights}
              onChangeWeights={setWeights}
              onToggleExcludeRoute={handleToggleExcludeRoute}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === 'simulator' && (
            <SimulatorView
              routes={routes}
              weights={weights}
              razorpayStatus={razorpayStatus}
              onRefreshRazorpayEvents={handleRefreshRazorpayEvents}
              onIngestRazorpayEvent={handleIngestRazorpayEvent}
              onRecordSimulation={handleRecordSimulation}
              onRecordBatch={handleRecordBatch}
            />
          )}

          {activeSection === 'banks' && (
            <BankHealthView
              routes={routes}
              predictions={predictions}
              onSetRouteHealth={handleSetRouteHealth}
              onSimulatePulse={handleSimulatePulse}
            />
          )}

          {activeSection === 'insights' && (
            <InsightsView
              insights={insights}
              predictions={predictions}
              onApplyAction={handleApplyInsightAction}
            />
          )}

          {activeSection === 'transactions' && (
            <TransactionsView
              transactions={transactions}
              onSelectTransaction={setSelectedTx}
            />
          )}
        </main>

        <footer className="border-t border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-3.5">
          <div className="max-w-[1320px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs text-slate-500">
            <span>RouteWise · Intelligent Payment Routing &amp; Failure Prevention</span>
            <span>Simulated banking telemetry for demonstration — not connected to live payment rails</span>
          </div>
        </footer>
      </div>

      <TransactionDrawer
        transaction={selectedTx}
        onClose={() => setSelectedTx(null)}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm px-4 py-2.5 rounded-lg bg-navy-900 text-white text-xs font-medium shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
