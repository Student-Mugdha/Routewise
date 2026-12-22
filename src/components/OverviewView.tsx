import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, PlayCircle } from 'lucide-react';
import {
  AIInsight,
  DashboardMetrics,
  NavSection,
  PaymentRoute,
  TransactionRecord,
} from '../types/routewise';
import { BANK_LIST, formatCompactInr, formatInr } from '../lib/routingEngine';
import { buildHourlyComparisonSeries } from '../data/demoData';
import { HealthLabel, TxStatusLabel } from './StatusText';

interface OverviewViewProps {
  metrics: DashboardMetrics;
  routes: PaymentRoute[];
  transactions: TransactionRecord[];
  insights: AIInsight[];
  onNavigate: (section: NavSection) => void;
  onSelectTransaction: (tx: TransactionRecord) => void;
}

export function OverviewView({
  metrics,
  routes,
  transactions,
  insights,
  onNavigate,
  onSelectTransaction,
}: OverviewViewProps) {
  const hourlySeries = useMemo(
    () => buildHourlyComparisonSeries(transactions),
    [transactions]
  );

  const bankSnapshot = useMemo(() => {
    return BANK_LIST.map((code) => {
      const bankRoutes = routes.filter((r) => r.bankCode === code);
      const avgSr =
        bankRoutes.reduce((s, r) => s + r.currentSuccessRate, 0) / bankRoutes.length;
      const avgLat = Math.round(
        bankRoutes.reduce((s, r) => s + r.latencyMs, 0) / bankRoutes.length
      );
      const worstStatus = bankRoutes.some((r) => r.status === 'Critical')
        ? 'Critical'
        : bankRoutes.some((r) => r.status === 'Degraded')
          ? 'Degraded'
          : 'Healthy';
      const impactedMethod = bankRoutes.find((r) => r.status !== 'Healthy')?.method;
      return {
        code,
        name: bankRoutes[0]?.bankName || code,
        successRate: Number(avgSr.toFixed(1)),
        latencyMs: avgLat,
        status: worstStatus as 'Healthy' | 'Degraded' | 'Critical',
        impactedMethod,
      };
    });
  }, [routes]);

  const methodRecoveryData = useMemo(() => {
    return (['UPI', 'Card', 'Net Banking'] as const).map((method) => {
      const list = transactions.filter((t) => t.method === method);
      const direct = list.filter((t) => t.status === 'Success').length;
      const recovered = list.filter((t) => t.status === 'Recovered').length;
      const failed = list.filter((t) => t.status === 'Failed').length;
      const savedInr = list.reduce((s, t) => s + t.revenueProtected, 0);
      return {
        method,
        direct,
        recovered,
        failed,
        savedInr,
      };
    });
  }, [transactions]);

  const topInsight = insights[0];
  const recentRecovered = transactions.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Contextual headline + single focused alert strip */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-navy-900">
            Revenue Protection Summary
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Live comparison of RouteWise intelligent multi-bank routing versus conventional static routing across {metrics.totalTransactions} simulated transactions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('simulator')}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          <PlayCircle className="h-4 w-4" aria-hidden="true" />
          Compare routes live
        </button>
      </div>

      {/* Primary KPI Grid — single flat elevation with hairline border */}
      <section
        aria-label="Revenue protection metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden"
      >
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Overall success rate</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-navy-900 tabular-nums">
            {metrics.overallSuccessRate.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-emerald-700 tabular-nums">
            +{metrics.successRateLift.toFixed(1)}pp vs {metrics.conventionalSuccessRate.toFixed(1)}% static
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Revenue protected</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-indigo-700 tabular-nums">
            {formatCompactInr(metrics.revenueSavedInr)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {formatInr(metrics.revenueSavedInr)} saved
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Successful payments</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-navy-900 tabular-nums">
            {metrics.totalSuccessful}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {metrics.successfulDirect} direct · {metrics.recoveredCount} recovered
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Recovered failures</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-navy-900 tabular-nums">
            {metrics.recoveredCount}
          </p>
          <p className="mt-1 text-xs text-indigo-700 tabular-nums">
            {metrics.totalTransactions > 0
              ? `${((metrics.recoveredCount / metrics.totalTransactions) * 100).toFixed(1)}% of total volume`
              : '0% of volume'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Unrecovered failures</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-rose-700 tabular-nums">
            {metrics.failedCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {formatCompactInr(metrics.revenueLostInr)} lost value
          </p>
        </div>
      </section>

      {/* Main Analytics Split: Success Rate Lift Chart + Active Diagnostic Callout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div>
              <h3 className="text-base font-semibold text-navy-900">
                Smart routing vs. conventional static routing
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Rolling approval rate (%) over the last 24 simulated hours
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-blue-600" aria-hidden="true" />
                RouteWise Smart
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-slate-400" aria-hidden="true" />
                Static Gateway
              </span>
            </div>
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={hourlySeries}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="smartFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1A56DB" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#1A56DB" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="convFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#94A3B8" stopOpacity={0.12} />
                    <stop offset="95%" stopColor="#94A3B8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[50, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '8px',
                    fontSize: '12px',
                    boxShadow: '0 4px 12px rgba(11, 27, 52, 0.08)',
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    `${Number(value).toFixed(1)}%`,
                    name === 'smartRate' ? 'RouteWise Smart' : 'Static Gateway',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="smartRate"
                  stroke="#1A56DB"
                  strokeWidth={2.2}
                  fill="url(#smartFill)"
                  activeDot={{ r: 4, fill: '#1A56DB' }}
                />
                <Area
                  type="monotone"
                  dataKey="conventionalRate"
                  stroke="#64748B"
                  strokeWidth={1.8}
                  strokeDasharray="4 4"
                  fill="url(#convFill)"
                  activeDot={{ r: 4, fill: '#64748B' }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-navy-900">
                Top routing recommendation
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('insights')}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                All insights
              </button>
            </div>

            {topInsight ? (
              <div className="space-y-2.5">
                <p className="text-xs text-slate-500">
                  {topInsight.category} · {topInsight.impactLabel}
                </p>
                <p className="text-sm font-semibold text-navy-900 leading-snug">
                  {topInsight.title}
                </p>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {topInsight.explanation}
                </p>
              </div>
            ) : (
              <p className="text-sm text-slate-600">
                All banking rails are currently operating within nominal baseline parameters.
              </p>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              Gross processed: <strong className="font-mono text-navy-900 tabular-nums">{formatCompactInr(metrics.grossVolumeInr)}</strong>
            </span>
            <button
              type="button"
              onClick={() => onNavigate('router')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
            >
              Inspect scoring
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Bank Health Snapshot + Outcomes by Payment Rail */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-semibold text-navy-900">Indian bank health snapshot</h3>
              <p className="text-xs text-slate-500 mt-0.5">Average rolling success rate across UPI, Card, and Net Banking</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('banks')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              Open monitor
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-5">Bank</th>
                  <th className="py-2.5 px-4">Health</th>
                  <th className="py-2.5 px-4 text-right">Success rate</th>
                  <th className="py-2.5 px-5 text-right">Avg latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {bankSnapshot.map((bank) => (
                  <tr
                    key={bank.code}
                    onClick={() => onNavigate('banks')}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-5">
                      <span className="font-medium text-navy-900">{bank.name}</span>
                      {bank.impactedMethod && (
                        <span className="ml-2 text-xs text-slate-500">
                          · {bank.impactedMethod} impacted
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <HealthLabel status={bank.status} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-navy-900">
                      {bank.successRate.toFixed(1)}%
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-600">
                      {bank.latencyMs} ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-navy-900">Outcomes by payment method</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Direct successes, fallback recoveries, and unrecovered declines
            </p>
          </div>
          <div className="h-[220px] w-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={methodRecoveryData}
                margin={{ top: 6, right: 8, left: -18, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="method"
                  tick={{ fill: '#475569', fontSize: 12 }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="direct" stackId="a" name="Direct Success" fill="#1A56DB" radius={[0, 0, 0, 0]} />
                <Bar dataKey="recovered" stackId="a" name="Recovered via Fallback" fill="#5B4CE6" radius={[0, 0, 0, 0]} />
                <Bar dataKey="failed" stackId="a" name="Failed" fill="#E11D48" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Transactions Preview */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-semibold text-navy-900">Recent routing decisions</h3>
            <p className="text-xs text-slate-500 mt-0.5">Select any transaction to inspect its fallback chain and score trace</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('transactions')}
            className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
          >
            View all {transactions.length}
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-5">Transaction</th>
                <th className="py-2.5 px-4">Method & Customer</th>
                <th className="py-2.5 px-4">Routed Rail</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
                <th className="py-2.5 px-5 text-right">Protected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {recentRecovered.map((tx) => (
                <tr
                  key={tx.id}
                  onClick={() => onSelectTransaction(tx)}
                  className="hover:bg-slate-50 cursor-pointer transition-colors"
                >
                  <td className="py-3 px-5 font-mono text-xs font-medium text-navy-900 tabular-nums whitespace-nowrap">
                    {tx.id}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className="font-medium text-navy-900">{tx.customerName}</span>
                    <span className="ml-2 text-xs text-slate-500">
                      {tx.method} · {tx.issuingBank}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                    {tx.selectedRail}
                    {tx.fallbackUsed && (
                      <span className="ml-1.5 text-xs text-indigo-700">· Fallback</span>
                    )}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <TxStatusLabel status={tx.status} />
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-navy-900 whitespace-nowrap">
                    {formatInr(tx.amount)}
                  </td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums whitespace-nowrap">
                    {tx.revenueProtected > 0 ? (
                      <span className="text-indigo-700 font-medium">
                        {formatInr(tx.revenueProtected)}
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
