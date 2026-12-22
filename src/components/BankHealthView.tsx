import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, RefreshCw, ZapOff } from 'lucide-react';
import {
  BankCode,
  FailurePrediction,
  HealthStatus,
  PaymentMethod,
  PaymentRoute,
} from '../types/routewise';
import {
  BANK_LIST,
  METHOD_LIST,
  formatCompactInr,
} from '../lib/routingEngine';
import { HealthLabel, PredictionLabel } from './StatusText';

interface BankHealthViewProps {
  routes: PaymentRoute[];
  predictions: FailurePrediction[];
  onSetRouteHealth: (routeId: string, status: HealthStatus) => void;
  onSimulatePulse: () => void;
}

export function BankHealthView({
  routes,
  predictions,
  onSetRouteHealth,
  onSimulatePulse,
}: BankHealthViewProps) {
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | 'All'>('All');
  const [focusedRouteId, setFocusedRouteId] = useState<string>('sbi-upi');

  const filteredRoutes = useMemo(() => {
    if (selectedMethod === 'All') return routes;
    return routes.filter((r) => r.method === selectedMethod);
  }, [routes, selectedMethod]);

  const focusedRoute =
    routes.find((r) => r.id === focusedRouteId) || filteredRoutes[0] || routes[0];

  const flaggedPredictions = predictions.filter((p) => p.level !== 'Normal');

  const bankCards = useMemo(() => {
    return BANK_LIST.map((code: BankCode) => {
      const bankRoutes = routes.filter((r) => r.bankCode === code);
      const avgSr =
        bankRoutes.reduce((s, r) => s + r.currentSuccessRate, 0) / bankRoutes.length;
      const avgLat = Math.round(
        bankRoutes.reduce((s, r) => s + r.latencyMs, 0) / bankRoutes.length
      );
      const status: HealthStatus = bankRoutes.some((r) => r.status === 'Critical')
        ? 'Critical'
        : bankRoutes.some((r) => r.status === 'Degraded')
          ? 'Degraded'
          : 'Healthy';
      return {
        code,
        name: bankRoutes[0]?.bankName || code,
        avgSr: Number(avgSr.toFixed(1)),
        avgLat,
        status,
        routes: bankRoutes,
      };
    });
  }, [routes]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-navy-900">
            Bank Health & Failure Prediction
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Simulated real-time health for SBI, HDFC, ICICI, Axis, and Kotak. Inject an outage below to watch RouteWise automatically reroute traffic and raise early warnings.
          </p>
        </div>
        <button
          type="button"
          onClick={onSimulatePulse}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-navy-900 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          <RefreshCw className="h-4 w-4 text-slate-500" aria-hidden="true" />
          Simulate telemetry tick
        </button>
      </div>

      {/* 5 Major Indian Banks Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {bankCards.map((bank) => (
          <button
            key={bank.code}
            type="button"
            onClick={() => {
              const worst =
                bank.routes.find((r) => r.status === 'Critical') ||
                bank.routes.find((r) => r.status === 'Degraded') ||
                bank.routes[0];
              if (worst) setFocusedRouteId(worst.id);
            }}
            className={`text-left p-4 rounded-xl bg-white border transition-colors ${
              focusedRoute.bankCode === bank.code
                ? 'border-blue-600 ring-1 ring-blue-600/20'
                : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-sm font-bold text-navy-900">
                {bank.code}
              </span>
              <HealthLabel status={bank.status} />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-navy-900 tabular-nums">
              {bank.avgSr.toFixed(1)}%
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              Avg latency {bank.avgLat} ms
            </p>
          </button>
        ))}
      </div>

      {/* Focused Rail Trendline + Failure Prediction Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-navy-900">
                  {focusedRoute.railName}
                </h3>
                <HealthLabel status={focusedRoute.status} />
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {focusedRoute.bankName} · {focusedRoute.method} · Baseline {focusedRoute.baselineSuccessRate.toFixed(1)}% success
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onSetRouteHealth(focusedRoute.id, 'Critical')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-rose-200 bg-rose-50 text-xs font-medium text-rose-700 hover:bg-rose-100 transition-colors"
              >
                <ZapOff className="h-3.5 w-3.5" aria-hidden="true" />
                Inject outage
              </button>
              <button
                type="button"
                onClick={() => onSetRouteHealth(focusedRoute.id, 'Healthy')}
                className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Restore
              </button>
            </div>
          </div>

          <div className="h-[240px] w-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={focusedRoute.trend}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="time"
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[45, 100]}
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
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    name === 'successRate' ? `${Number(value).toFixed(1)}%` : `${value}%`,
                    name === 'successRate' ? 'Success Rate' : 'Failure Rate',
                  ]}
                />
                <Line
                  type="monotone"
                  dataKey="successRate"
                  stroke={
                    focusedRoute.status === 'Critical'
                      ? '#DC2626'
                      : focusedRoute.status === 'Degraded'
                        ? '#D97706'
                        : '#1A56DB'
                  }
                  strokeWidth={2.4}
                  dot={{ r: 3.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 text-xs text-slate-600">
            Dominant error pattern: <span className="font-mono text-navy-900">{focusedRoute.errorCode}</span> — {focusedRoute.errorPattern}
          </p>
        </div>

        {/* Failure Prediction Early Warnings */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-semibold text-navy-900">
                Failure prediction alerts
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Anomaly flags based on failure velocity vs. 24h baseline
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {flaggedPredictions.length} flagged
            </span>
          </div>

          {flaggedPredictions.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <p className="text-sm font-medium text-navy-900">No active failure spikes</p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs">
                Every banking rail is within its normal failure rate band. Try injecting an outage on any rail to test prediction alerts.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 flex-1 overflow-y-auto">
              {flaggedPredictions.slice(0, 4).map((pred) => (
                <div
                  key={pred.routeId}
                  onClick={() => setFocusedRouteId(pred.routeId)}
                  className="py-3 first:pt-0 last:pb-0 cursor-pointer hover:bg-slate-50/70 -mx-2 px-2 rounded-lg transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-navy-900 inline-flex items-center gap-1.5">
                      <AlertTriangle
                        className={`h-3.5 w-3.5 shrink-0 ${
                          pred.level === 'Imminent Outage' ? 'text-rose-600' : 'text-amber-600'
                        }`}
                        aria-hidden="true"
                      />
                      {pred.railName}
                    </span>
                    <PredictionLabel level={pred.level} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    {pred.reason}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                    <span>{pred.failureVelocityRatio}x baseline</span>
                    <span aria-hidden="true">·</span>
                    <span>Exposure {formatCompactInr(pred.estimatedLossPerHourInr)}/hr</span>
                    {pred.predictedMinutesToBreach !== null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {pred.predictedMinutesToBreach === 0
                            ? 'SLA breached'
                            : `SLA risk in ~${pred.predictedMinutesToBreach}m`}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* All Bank Rails Matrix with interactive health simulation */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-navy-900">All monitored payment rails</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Trigger simulated degradation or outages to see the router react immediately
            </p>
          </div>
          <div className="inline-flex p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
            {(['All', ...METHOD_LIST] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setSelectedMethod(m)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  selectedMethod === m
                    ? 'bg-white text-navy-900 shadow-sm'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-5">Rail</th>
                <th className="py-2.5 px-4">Method</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Success rate</th>
                <th className="py-2.5 px-4 text-right">p95 Latency</th>
                <th className="py-2.5 px-5 text-right">Simulate state</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredRoutes.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => setFocusedRouteId(r.id)}
                  className={`cursor-pointer transition-colors ${
                    focusedRoute.id === r.id ? 'bg-blue-50/35' : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="py-3 px-5 whitespace-nowrap">
                    <span className="font-medium text-navy-900">{r.railName}</span>
                    <span className="ml-2 text-xs text-slate-500">{r.bankCode}</span>
                  </td>
                  <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{r.method}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <HealthLabel status={r.status} />
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-navy-900 whitespace-nowrap">
                    {r.currentSuccessRate.toFixed(1)}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {r.latencyMs} ms
                  </td>
                  <td
                    className="py-3 px-5 text-right whitespace-nowrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onSetRouteHealth(r.id, 'Healthy')}
                        className={`px-2 py-1 rounded text-xs font-medium border transition-colors ${
                          r.status === 'Healthy'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        Healthy
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetRouteHealth(r.id, 'Degraded')}
                        className={`px-2 py-1 rounded text-xs font-medium border transition-colors ${
                          r.status === 'Degraded'
                            ? 'bg-amber-50 border-amber-200 text-amber-700'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        Degrade
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetRouteHealth(r.id, 'Critical')}
                        className={`px-2 py-1 rounded text-xs font-medium border transition-colors ${
                          r.status === 'Critical'
                            ? 'bg-rose-50 border-rose-200 text-rose-700'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        Outage
                      </button>
                    </div>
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
