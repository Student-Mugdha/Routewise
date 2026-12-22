import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Layers,
  Play,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import {
  BankCode,
  PaymentMethod,
  PaymentRoute,
  RazorpayEventRecord,
  RazorpayStatus,
  RoutingWeights,
  SimulationResult,
} from '../types/routewise';
import {
  BANK_LIST,
  METHOD_LIST,
  formatInr,
  simulateTransaction,
} from '../lib/routingEngine';
import { HealthLabel, TxStatusLabel } from './StatusText';
import { RazorpayTestPanel } from './RazorpayTestPanel';

interface SimulatorViewProps {
  routes: PaymentRoute[];
  weights: RoutingWeights;
  razorpayStatus: RazorpayStatus | null;
  onRefreshRazorpayEvents: () => Promise<void>;
  onIngestRazorpayEvent: (event: RazorpayEventRecord) => void;
  onRecordSimulation: (result: SimulationResult) => void;
  onRecordBatch: (results: SimulationResult[]) => void;
}

const AMOUNT_PRESETS = [499, 1850, 4999, 14500, 42000];

export function SimulatorView({
  routes,
  weights,
  razorpayStatus,
  onRefreshRazorpayEvents,
  onIngestRazorpayEvent,
  onRecordSimulation,
  onRecordBatch,
}: SimulatorViewProps) {
  const [amount, setAmount] = useState<number>(4999);
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [issuingBank, setIssuingBank] = useState<BankCode | 'ANY'>('SBI');
  const [forceFailure, setForceFailure] = useState<boolean>(true);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [batchSummary, setBatchSummary] = useState<{
    count: number;
    convSuccess: number;
    smartSuccess: number;
    recovered: number;
    savedInr: number;
  } | null>(null);

  const handleRun = () => {
    const safeAmount = Math.max(10, Math.min(500000, Number(amount) || 4999));
    const sim = simulateTransaction({
      routes,
      amount: safeAmount,
      method,
      issuingBank,
      weights,
      forceFailure,
    });
    setResult(sim);
    setBatchSummary(null);
    onRecordSimulation(sim);
  };

  const handleRunBatch = () => {
    const results: SimulationResult[] = [];
    for (let i = 0; i < 10; i++) {
      const m = METHOD_LIST[i % 3 === 0 ? 1 : i % 5 === 0 ? 2 : 0];
      const b = BANK_LIST[i % BANK_LIST.length];
      const amt = [799, 1499, 2890, 4500, 6200, 11400, 18900, 3200, 5400, 24999][i];
      results.push(
        simulateTransaction({
          routes,
          amount: amt,
          method: m,
          issuingBank: b,
          weights,
          forceFailure: false,
        })
      );
    }
    const convSuccess = results.filter((r) => r.conventionalOutcome === 'Success').length;
    const smartSuccess = results.filter((r) => r.smartOutcome !== 'Failed').length;
    const recovered = results.filter((r) => r.smartOutcome === 'Recovered').length;
    const savedInr = results.reduce((sum, r) => sum + r.revenueProtected, 0);

    setResult(results[results.length - 1]);
    setBatchSummary({
      count: results.length,
      convSuccess,
      smartSuccess,
      recovered,
      savedInr,
    });
    onRecordBatch(results);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-navy-900">
          Transaction Simulator
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Simulate a checkout to compare conventional static bank routing against RouteWise intelligent routing and automatic failure recovery. Every run updates your live ledger and dashboard metrics.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Input panel */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div>
            <label htmlFor="sim-amount" className="block text-xs font-medium text-slate-600 mb-1.5">
              Transaction amount (INR)
            </label>
            <input
              id="sim-amount"
              type="number"
              min={10}
              max={500000}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 font-mono text-base font-semibold tabular-nums text-navy-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {AMOUNT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(preset)}
                  className={`px-2.5 py-1 rounded border text-xs font-mono tabular-nums transition-colors ${
                    amount === preset
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {formatInr(preset)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-600 mb-1.5">Payment method</p>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {METHOD_LIST.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethod(m)}
                  className={`py-2 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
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

          <div>
            <label htmlFor="sim-bank" className="block text-xs font-medium text-slate-600 mb-1.5">
              Customer issuing bank
            </label>
            <select
              id="sim-bank"
              value={issuingBank}
              onChange={(e) => setIssuingBank(e.target.value as BankCode | 'ANY')}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="ANY">Any bank</option>
              {BANK_LIST.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={forceFailure}
              onChange={(e) => setForceFailure(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span className="text-xs leading-relaxed text-slate-700">
              <strong className="text-navy-900 block">Force primary bank failure</strong>
              Demonstrates how conventional routing loses the sale while RouteWise triggers automatic fallback recovery.
            </span>
          </label>

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={handleRun}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 transition-colors"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Run comparison simulation
            </button>
            <button
              type="button"
              onClick={handleRunBatch}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 hover:text-navy-900 transition-colors"
            >
              <Layers className="h-4 w-4" aria-hidden="true" />
              Simulate batch of 10 payments
            </button>
          </div>
        </div>

        {/* Comparison Output Panel */}
        <div className="xl:col-span-8 space-y-5">
          {batchSummary && (
            <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-navy-900">
                  Batch complete — {batchSummary.count} transactions added to ledger
                </p>
                <p className="text-xs text-slate-700 mt-0.5 tabular-nums">
                  Static gateway: {batchSummary.convSuccess}/{batchSummary.count} succeeded · RouteWise Smart: {batchSummary.smartSuccess}/{batchSummary.count} succeeded ({batchSummary.recovered} recovered)
                </p>
              </div>
              <div className="text-left sm:text-right shrink-0">
                <p className="text-xs text-indigo-700 font-medium">Revenue saved in batch</p>
                <p className="font-mono text-lg font-semibold text-indigo-800 tabular-nums">
                  {formatInr(batchSummary.savedInr)}
                </p>
              </div>
            </div>
          )}

          {!result ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <p className="text-base font-semibold text-navy-900">
                Ready to simulate a payment decision
              </p>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                Enter an order amount, choose UPI, Card, or Net Banking, and run the simulation to inspect conventional routing versus RouteWise intelligent fallback side by side.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleRun}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 transition-colors"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  Run first simulation
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Outcome banner */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono text-navy-900 font-medium">{result.transactionId}</span>
                    <span aria-hidden="true">·</span>
                    <span>{result.method}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatInr(result.amount)}</span>
                  </div>
                  <p className="text-sm font-medium text-navy-900">{result.summary}</p>
                </div>
                <div className="shrink-0 sm:text-right">
                  <p className="text-xs text-slate-500">Revenue protected</p>
                  <p
                    className={`font-mono text-xl font-semibold tabular-nums ${
                      result.revenueProtected > 0 ? 'text-indigo-700' : 'text-navy-900'
                    }`}
                  >
                    {formatInr(result.revenueProtected)}
                  </p>
                </div>
              </div>

              {/* Side-by-side comparison cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
                {/* Conventional */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-navy-900">
                        Conventional Static Routing
                      </h3>
                      {result.conventionalOutcome === 'Success' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Success
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700">
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Failed
                        </span>
                      )}
                    </div>

                    <div className="space-y-1">
                      <p className="text-base font-semibold text-navy-900">
                        {result.conventionalRoute.railName}
                      </p>
                      <HealthLabel status={result.conventionalRoute.status} />
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">
                      {result.conventionalOutcome === 'Failed'
                        ? result.conventionalError
                        : 'Static primary bank processed the payment without consulting backup health.'}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-200 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <p className="text-slate-500">Attempts</p>
                      <p className="mt-0.5 font-mono font-semibold text-navy-900 tabular-nums">1</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Latency</p>
                      <p className="mt-0.5 font-mono font-semibold text-navy-900 tabular-nums">
                        {result.conventionalLatencyMs} ms
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Fee</p>
                      <p className="mt-0.5 font-mono font-semibold text-navy-900 tabular-nums">
                        {formatInr(result.conventionalFeeInr, 2)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* RouteWise Intelligent */}
                <div className="bg-white border border-blue-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-blue-800">
                        RouteWise Intelligent Routing
                      </h3>
                      <TxStatusLabel status={result.smartOutcome} />
                    </div>

                    <div className="space-y-1">
                      <p className="text-base font-semibold text-navy-900">
                        {result.finalRoute.railName}
                      </p>
                      <HealthLabel status={result.finalRoute.status} />
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">
                      {result.attempts.length > 1
                        ? `Automatic fallback triggered after step 1 failed. Re-scored remaining rails and completed on ${result.finalRoute.bankCode}.`
                        : `Scored all ${result.smartScores.length} rails in real time and routed directly to the healthiest option.`}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-200 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <p className="text-slate-500">Attempts</p>
                      <p className="mt-0.5 font-mono font-semibold text-navy-900 tabular-nums">
                        {result.attempts.length}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Total latency</p>
                      <p className="mt-0.5 font-mono font-semibold text-navy-900 tabular-nums">
                        {result.totalLatencyMs} ms
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Final fee</p>
                      <p className="mt-0.5 font-mono font-semibold text-navy-900 tabular-nums">
                        {formatInr(result.finalFeeInr, 2)}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Execution / Fallback Chain Trace */}
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-navy-900 mb-3">
                  Intelligent fallback execution trace
                </h3>
                <div className="flex flex-col md:flex-row md:items-center gap-3">
                  {result.attempts.map((att, idx) => (
                    <div key={att.step} className="flex flex-col md:flex-row md:items-center gap-3 flex-1">
                      <div
                        className={`flex-1 p-3.5 rounded-lg border ${
                          att.outcome === 'Success'
                            ? 'bg-emerald-50/50 border-emerald-200'
                            : 'bg-rose-50/50 border-rose-200'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-medium text-slate-600">
                            Attempt {att.step}
                          </span>
                          <span
                            className={`font-semibold ${
                              att.outcome === 'Success' ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {att.outcome}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-navy-900">{att.railName}</p>
                        <p className="text-xs font-mono tabular-nums text-slate-600 mt-1">
                          Score {att.score.toFixed(1)} · {att.latencyMs} ms · {formatInr(att.feeInr, 2)}
                        </p>
                        {att.errorCode && (
                          <p className="mt-1.5 text-xs text-rose-700">
                            {att.errorCode}: {att.errorMessage}
                          </p>
                        )}
                      </div>
                      {idx < result.attempts.length - 1 && (
                        <div className="flex items-center justify-center text-indigo-600 shrink-0">
                          <RotateCcw className="h-4 w-4 md:hidden" aria-hidden="true" />
                          <ArrowRight className="h-4 w-4 hidden md:block" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <RazorpayTestPanel
        amount={amount}
        method={method}
        issuingBank={issuingBank}
        status={razorpayStatus}
        onRefreshEvents={onRefreshRazorpayEvents}
        onIngestEvent={onIngestRazorpayEvent}
      />
    </div>
  );
}
