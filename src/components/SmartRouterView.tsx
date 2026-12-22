import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Ban, Check, PlayCircle, RotateCcw } from 'lucide-react';
import {
  BankCode,
  NavSection,
  PaymentMethod,
  PaymentRoute,
  RoutingWeights,
} from '../types/routewise';
import {
  BANK_LIST,
  METHOD_LIST,
  formatInr,
  normalizeWeights,
  scoreRoutes,
} from '../lib/routingEngine';
import { HealthLabel } from './StatusText';

interface SmartRouterViewProps {
  routes: PaymentRoute[];
  weights: RoutingWeights;
  onChangeWeights: (weights: RoutingWeights) => void;
  onToggleExcludeRoute: (routeId: string) => void;
  onNavigate: (section: NavSection) => void;
}

const PRESETS: Array<{ label: string; weights: RoutingWeights }> = [
  { label: 'Balanced', weights: { successWeight: 60, latencyWeight: 25, costWeight: 15 } },
  { label: 'Max Success', weights: { successWeight: 80, latencyWeight: 15, costWeight: 5 } },
  { label: 'Lowest Fee', weights: { successWeight: 40, latencyWeight: 15, costWeight: 45 } },
  { label: 'Fastest Checkout', weights: { successWeight: 40, latencyWeight: 50, costWeight: 10 } },
];

export function SmartRouterView({
  routes,
  weights,
  onChangeWeights,
  onToggleExcludeRoute,
  onNavigate,
}: SmartRouterViewProps) {
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [sampleAmount, setSampleAmount] = useState<number>(4500);
  const [issuingBank, setIssuingBank] = useState<BankCode | 'ANY'>('SBI');

  const norm = normalizeWeights(weights);

  const scored = useMemo(
    () =>
      scoreRoutes(routes, {
        amount: Math.max(100, sampleAmount || 100),
        method,
        issuingBank,
        weights,
      }),
    [routes, sampleAmount, method, issuingBank, weights]
  );

  const primaryPick = scored.find((s) => s.selected) || scored[0];
  const backupPick = scored.find((s) => s.eligible && s.route.id !== primaryPick?.route.id);
  const conventionalDefault = scored.find((s) => s.isConventionalDefault);

  const chartData = scored.map((s) => ({
    name: s.route.bankCode,
    score: s.compositeScore,
    successRate: s.route.currentSuccessRate,
    selected: s.selected,
    critical: s.route.status === 'Critical',
    excluded: s.route.manuallyExcluded,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-navy-900">
            Smart Routing Engine
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Adjust optimization weights to see how RouteWise scores each Indian banking rail using live simulated health, latency, and fee data.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('simulator')}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          <PlayCircle className="h-4 w-4" aria-hidden="true" />
          Test in simulator
        </button>
      </div>

      {/* Controls: Method + Amount + Weights */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div>
            <p className="text-xs font-medium text-slate-500 mb-2">Payment rail</p>
            <div className="inline-flex p-1 rounded-lg bg-slate-100 w-full">
              {METHOD_LIST.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethod(m)}
                  className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    method === m
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-slate-600 hover:text-navy-900'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="router-amount" className="block text-xs font-medium text-slate-500 mb-1.5">
                Order amount (INR)
              </label>
              <input
                id="router-amount"
                type="number"
                min={10}
                max={500000}
                value={sampleAmount}
                onChange={(e) => setSampleAmount(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums text-navy-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="router-bank" className="block text-xs font-medium text-slate-500 mb-1.5">
                Customer bank
              </label>
              <select
                id="router-bank"
                value={issuingBank}
                onChange={(e) => setIssuingBank(e.target.value as BankCode | 'ANY')}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="ANY">Any issuing bank</option>
                {BANK_LIST.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-navy-900">Scoring weights</p>
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onChangeWeights(preset.weights)}
                    className="text-[11px] font-medium px-2 py-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-navy-900 transition-colors whitespace-nowrap"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-700 font-medium">Success rate priority</span>
                  <span className="font-mono tabular-nums text-navy-900">
                    {Math.round(norm.success * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={weights.successWeight}
                  onChange={(e) =>
                    onChangeWeights({ ...weights, successWeight: Number(e.target.value) })
                  }
                  className="rw-slider w-full"
                  aria-label="Success rate priority"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-700 font-medium">Low latency priority</span>
                  <span className="font-mono tabular-nums text-navy-900">
                    {Math.round(norm.latency * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={weights.latencyWeight}
                  onChange={(e) =>
                    onChangeWeights({ ...weights, latencyWeight: Number(e.target.value) })
                  }
                  className="rw-slider w-full"
                  aria-label="Low latency priority"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-700 font-medium">Transaction cost priority</span>
                  <span className="font-mono tabular-nums text-navy-900">
                    {Math.round(norm.cost * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={weights.costWeight}
                  onChange={(e) =>
                    onChangeWeights({ ...weights, costWeight: Number(e.target.value) })
                  }
                  className="rw-slider w-full"
                  aria-label="Transaction cost priority"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Visual Routing Decision Path + Composite Score Chart */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-5">
          <div>
            <h3 className="text-base font-semibold text-navy-900">
              Live decision path for {formatInr(sampleAmount || 100)} {method} payment
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              RouteWise evaluates every rail before debit, bypassing unhealthy gateways automatically
            </p>

            {/* Clean horizontal flow diagram (single hairline surfaces, no nested shadows) */}
            <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3 items-stretch">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[11px] font-medium text-slate-500">Static gateway default</p>
                <p className="mt-1 text-sm font-semibold text-navy-900">
                  {conventionalDefault?.route.railName || '—'}
                </p>
                <p className="mt-1 text-xs font-mono tabular-nums text-slate-600">
                  {conventionalDefault?.route.currentSuccessRate.toFixed(1)}% success · Score{' '}
                  {conventionalDefault?.compositeScore.toFixed(1)}
                </p>
                {conventionalDefault && conventionalDefault.route.status !== 'Healthy' && (
                  <p className="mt-1.5 text-xs font-medium text-rose-700">
                    Avoided ({conventionalDefault.route.status.toLowerCase()})
                  </p>
                )}
              </div>

              <div className="p-3.5 rounded-lg bg-blue-50/70 border border-blue-200 relative">
                <div className="hidden md:flex absolute -left-2.5 top-1/2 -translate-y-1/2 h-5 w-5 items-center justify-center rounded-full bg-white border border-slate-200 text-slate-500">
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </div>
                <p className="text-[11px] font-medium text-blue-700">Selected primary route</p>
                <p className="mt-1 text-sm font-semibold text-navy-900">
                  {primaryPick?.route.railName || '—'}
                </p>
                <p className="mt-1 text-xs font-mono tabular-nums text-slate-700">
                  {primaryPick?.route.currentSuccessRate.toFixed(1)}% success · Score{' '}
                  {primaryPick?.compositeScore.toFixed(1)}
                </p>
                <p className="mt-1.5 text-xs text-blue-700 font-medium tabular-nums">
                  {primaryPick?.route.latencyMs}ms · Est. fee {formatInr(primaryPick?.estimatedFeeInr || 0, 2)}
                </p>
              </div>

              <div className="p-3.5 rounded-lg bg-indigo-50/60 border border-indigo-200 relative">
                <div className="hidden md:flex absolute -left-2.5 top-1/2 -translate-y-1/2 h-5 w-5 items-center justify-center rounded-full bg-white border border-slate-200 text-slate-500">
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </div>
                <p className="text-[11px] font-medium text-indigo-700">Auto-fallback backup</p>
                <p className="mt-1 text-sm font-semibold text-navy-900">
                  {backupPick?.route.railName || 'None eligible'}
                </p>
                {backupPick ? (
                  <>
                    <p className="mt-1 text-xs font-mono tabular-nums text-slate-700">
                      {backupPick.route.currentSuccessRate.toFixed(1)}% success · Score{' '}
                      {backupPick.compositeScore.toFixed(1)}
                    </p>
                    <p className="mt-1.5 text-xs text-indigo-700 font-medium tabular-nums">
                      Ready if primary fails
                    </p>
                  </>
                ) : (
                  <p className="mt-1 text-xs text-slate-500">Restore an excluded route</p>
                )}
              </div>
            </div>
          </div>

          <div className="h-[210px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#475569', fontSize: 12 }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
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
                  }}
                  formatter={(value: unknown) => [`${Number(value).toFixed(1)} / 100`, 'Composite score']}
                />
                <Bar dataKey="score" radius={[6, 6, 0, 0]} maxBarSize={48}>
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.name}
                      fill={
                        entry.excluded
                          ? '#CBD5E1'
                          : entry.selected
                            ? '#1A56DB'
                            : entry.critical
                              ? '#E11D48'
                              : '#64748B'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Transparent Scoring Matrix Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-navy-900">
              {method} route scoring breakdown
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Composite Score = weighted sum of success, latency, and cost scores, plus issuing-bank affinity (+4) and health penalties (-14 / -42)
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-5">Rank</th>
                <th className="py-2.5 px-4">Route / Bank</th>
                <th className="py-2.5 px-4">Health</th>
                <th className="py-2.5 px-4 text-right">Success</th>
                <th className="py-2.5 px-4 text-right">Latency</th>
                <th className="py-2.5 px-4 text-right">Est. Fee</th>
                <th className="py-2.5 px-4 text-right">Penalty / Bonus</th>
                <th className="py-2.5 px-4 text-right">Score</th>
                <th className="py-2.5 px-5 text-right">Rule</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {scored.map((item) => {
                const netAdj = item.affinityBonus + item.healthPenalty;
                return (
                  <tr
                    key={item.route.id}
                    className={item.selected ? 'bg-blue-50/40' : 'hover:bg-slate-50'}
                  >
                    <td className="py-3 px-5 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      #{item.rank}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-navy-900">{item.route.railName}</span>
                        {item.selected && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Primary
                          </span>
                        )}
                        {item.isConventionalDefault && !item.selected && (
                          <span className="text-xs text-slate-500">· Static default</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">{item.route.processor}</p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <HealthLabel status={item.route.status} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-navy-900 whitespace-nowrap">
                      {item.route.currentSuccessRate.toFixed(1)}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {item.route.latencyMs} ms
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatInr(item.estimatedFeeInr, 2)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      {netAdj === 0 ? (
                        <span className="text-slate-400">0</span>
                      ) : netAdj > 0 ? (
                        <span className="text-emerald-700">+{netAdj}</span>
                      ) : (
                        <span className="text-rose-700">{netAdj}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-navy-900 whitespace-nowrap">
                      {item.route.manuallyExcluded ? 'Paused' : item.compositeScore.toFixed(1)}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onToggleExcludeRoute(item.route.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors ${
                          item.route.manuallyExcluded
                            ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-navy-900'
                        }`}
                      >
                        {item.route.manuallyExcluded ? (
                          <>
                            <RotateCcw className="h-3 w-3" aria-hidden="true" />
                            Restore
                          </>
                        ) : (
                          <>
                            <Ban className="h-3 w-3" aria-hidden="true" />
                            Exclude
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
