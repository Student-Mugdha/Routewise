import { Check, ArrowRight } from 'lucide-react';
import { AIInsight, FailurePrediction } from '../types/routewise';
import { formatCompactInr } from '../lib/routingEngine';
import { PredictionLabel } from './StatusText';

interface InsightsViewProps {
  insights: AIInsight[];
  predictions: FailurePrediction[];
  onApplyAction: (insight: AIInsight) => void;
}

export function InsightsView({
  insights,
  predictions,
  onApplyAction,
}: InsightsViewProps) {
  const highCount = insights.filter((i) => i.severity === 'High').length;
  const totalExposure = insights
    .filter((i) => i.category === 'Outage Risk' || i.category === 'Latency Spike')
    .reduce((s, i) => s + i.revenueAtRiskInr, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-navy-900">
            AI Routing Insights
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Plain-language explanations of why transactions are failing and actionable recommendations derived directly from simulated bank health, latency trends, and fee spreads.
          </p>
        </div>
        <div className="text-xs text-slate-500 shrink-0 tabular-nums">
          {highCount > 0 ? `${highCount} high-priority` : 'No critical alerts'} ·{' '}
          {formatCompactInr(totalExposure)}/hr monitored exposure
        </div>
      </div>

      {/* Actionable Insights List */}
      <div className="space-y-4">
        {insights.map((insight) => (
          <article
            key={insight.id}
            className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-5"
          >
            <div className="space-y-2.5 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={`font-semibold ${
                    insight.severity === 'High'
                      ? 'text-rose-700'
                      : insight.severity === 'Medium'
                        ? 'text-amber-700'
                        : 'text-blue-700'
                  }`}
                >
                  {insight.severity} priority
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="text-slate-600">{insight.category}</span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-mono tabular-nums text-navy-900">
                  {insight.impactLabel}
                </span>
              </div>

              <h3 className="text-base font-semibold text-navy-900 leading-snug">
                {insight.title}
              </h3>

              <p className="text-sm text-slate-600 leading-relaxed">
                {insight.explanation}
              </p>

              <p className="text-sm text-navy-900 leading-relaxed">
                <span className="font-semibold">Recommendation: </span>
                {insight.recommendation}
              </p>
            </div>

            {insight.actionLabel && (
              <div className="shrink-0 flex items-center lg:pt-1">
                <button
                  type="button"
                  onClick={() => onApplyAction(insight)}
                  disabled={
                    insight.alreadyApplied &&
                    (insight.actionType === 'optimize_success' ||
                      insight.actionType === 'optimize_cost')
                  }
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    insight.alreadyApplied
                      ? 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      : insight.severity === 'High'
                        ? 'bg-blue-700 text-white hover:bg-blue-800'
                        : 'border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                  } disabled:opacity-70 disabled:cursor-default`}
                >
                  {insight.alreadyApplied ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                      {insight.actionLabel}
                    </>
                  ) : (
                    <>
                      {insight.actionLabel}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </button>
              </div>
            )}
          </article>
        ))}
      </div>

      {/* Diagnostic Matrix across top risk rails */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-navy-900">
            Underlying failure prediction signals
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Top 6 banking rails ranked by statistical failure velocity deviation from baseline
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-5">Rail</th>
                <th className="py-2.5 px-4">Risk level</th>
                <th className="py-2.5 px-4 text-right">Current fail %</th>
                <th className="py-2.5 px-4 text-right">Baseline fail %</th>
                <th className="py-2.5 px-4 text-right">Velocity</th>
                <th className="py-2.5 px-5 text-right">Est. hourly risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {predictions.slice(0, 6).map((p) => (
                <tr key={p.routeId} className="hover:bg-slate-50">
                  <td className="py-3 px-5 whitespace-nowrap">
                    <span className="font-medium text-navy-900">{p.railName}</span>
                    <span className="ml-2 text-xs text-slate-500">{p.method}</span>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <PredictionLabel level={p.level} />
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-navy-900">
                    {p.currentFailureRate.toFixed(1)}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                    {p.baselineFailureRate.toFixed(1)}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-navy-900">
                    {p.failureVelocityRatio.toFixed(2)}x
                  </td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-700">
                    {p.estimatedLossPerHourInr > 0
                      ? formatCompactInr(p.estimatedLossPerHourInr)
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-slate-500">
        Note: Insights are computed deterministically inside the browser from simulated gateway metrics so every recommendation works instantaneously with no external AI API key required.
      </p>
    </div>
  );
}
