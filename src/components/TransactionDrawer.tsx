import { X } from 'lucide-react';
import { TransactionRecord } from '../types/routewise';
import { formatInr } from '../lib/routingEngine';
import { TxStatusLabel } from './StatusText';

interface TransactionDrawerProps {
  transaction: TransactionRecord | null;
  onClose: () => void;
}

export function TransactionDrawer({ transaction, onClose }: TransactionDrawerProps) {
  if (!transaction) return null;

  const formattedDate = new Date(transaction.timestamp).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-navy-950/30 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Transaction ${transaction.id} details`}
        className="relative z-10 w-full max-w-md bg-white h-full border-l border-slate-200 shadow-2xl flex flex-col"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <p className="font-mono text-sm font-semibold text-navy-900 tabular-nums">
              {transaction.id}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{formattedDate}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-navy-900"
            aria-label="Close transaction details"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          <div className="flex items-end justify-between pb-5 border-b border-slate-200">
            <div>
              <p className="text-xs text-slate-500 mb-1">Order amount</p>
              <p className="font-mono text-3xl font-semibold text-navy-900 tabular-nums">
                {formatInr(transaction.amount)}
              </p>
            </div>
            <TxStatusLabel status={transaction.status} />
          </div>

          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Customer</dt>
              <dd className="mt-0.5 font-medium text-navy-900">{transaction.customerName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Instrument</dt>
              <dd className="mt-0.5 font-mono text-xs text-navy-900">{transaction.maskedInstrument}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Payment method</dt>
              <dd className="mt-0.5 text-navy-900">{transaction.method}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Category</dt>
              <dd className="mt-0.5 text-navy-900">{transaction.category}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Total latency</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-navy-900">{transaction.latencyMs} ms</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Processing fee</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-navy-900">
                {formatInr(transaction.feeInr, 2)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Data source</dt>
              <dd className="mt-0.5 text-navy-900">
                {transaction.source === 'razorpay_webhook'
                  ? 'Razorpay Test Webhook'
                  : transaction.source === 'razorpay_checkout'
                    ? 'Razorpay Test Checkout'
                    : 'Simulated demo'}
              </dd>
            </div>
          </dl>

          {/* Static vs Intelligent comparison */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-sm">
            <p className="text-xs font-semibold text-navy-900">
              Conventional vs. RouteWise outcome
            </p>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Static default ({transaction.conventionalBank})</span>
              <span
                className={`text-xs font-semibold ${
                  transaction.conventionalOutcome === 'Success'
                    ? 'text-emerald-700'
                    : 'text-rose-700'
                }`}
              >
                {transaction.conventionalOutcome}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">RouteWise ({transaction.selectedBank})</span>
              <TxStatusLabel status={transaction.status} />
            </div>
            <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
              <span className="text-slate-600">Revenue protected</span>
              <span className="font-mono font-semibold tabular-nums text-indigo-700">
                {formatInr(transaction.revenueProtected)}
              </span>
            </div>
          </div>

          {/* Routing attempt timeline */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-navy-900">
              Routing decision trace ({transaction.attempts.length}{' '}
              {transaction.attempts.length === 1 ? 'attempt' : 'attempts'})
            </h3>
            <div className="space-y-2.5">
              {transaction.attempts.map((attempt) => (
                <div
                  key={attempt.step}
                  className={`p-3.5 rounded-lg border text-sm ${
                    attempt.outcome === 'Success'
                      ? 'border-emerald-200 bg-emerald-50/40'
                      : 'border-rose-200 bg-rose-50/40'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-slate-600">
                      Step {attempt.step}
                    </span>
                    <span
                      className={`font-semibold ${
                        attempt.outcome === 'Success' ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {attempt.outcome}
                    </span>
                  </div>
                  <p className="font-semibold text-navy-900">{attempt.railName}</p>
                  <p className="mt-1 text-xs font-mono tabular-nums text-slate-600">
                    Composite score {attempt.score.toFixed(1)} · {attempt.latencyMs} ms ·{' '}
                    {formatInr(attempt.feeInr, 2)}
                  </p>
                  {attempt.errorCode && (
                    <p className="mt-1.5 text-xs text-rose-700">
                      {attempt.errorCode}: {attempt.errorMessage}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
