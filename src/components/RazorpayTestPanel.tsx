import { useState } from 'react';
import { CreditCard, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  BankCode,
  PaymentMethod,
  RazorpayEventRecord,
  RazorpayStatus,
} from '../types/routewise';
import {
  createRazorpayTestOrder,
  loadRazorpayCheckoutScript,
  recordRazorpayFailure,
  verifyRazorpayPayment,
  type RazorpayFailureResponse,
  type RazorpaySuccessResponse,
} from '../lib/razorpayClient';
import { formatInr } from '../lib/routingEngine';

interface RazorpayTestPanelProps {
  amount: number;
  method: PaymentMethod;
  issuingBank: BankCode | 'ANY';
  status: RazorpayStatus | null;
  onRefreshEvents: () => Promise<void>;
  onIngestEvent: (event: RazorpayEventRecord) => void;
}

export function RazorpayTestPanel({
  amount,
  method,
  issuingBank,
  status,
  onRefreshEvents,
  onIngestEvent,
}: RazorpayTestPanelProps) {
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const selectedBank: BankCode = issuingBank === 'ANY' ? 'HDFC' : issuingBank;

  const handleCheckout = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const safeAmount = Math.max(1, Math.min(500000, Number(amount) || 499));
      const scriptLoaded = await loadRazorpayCheckoutScript();
      if (!scriptLoaded || !window.Razorpay) {
        throw new Error('Could not load Razorpay Checkout script. Check your network connection.');
      }

      const order = await createRazorpayTestOrder({
        amountInr: safeAmount,
        method,
        bankCode: selectedBank,
        customerName: 'RouteWise Test Customer',
      });

      const checkout = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: 'RouteWise',
        description: `${method} Test Checkout · Routed via ${selectedBank}`,
        order_id: order.orderId,
        prefill: {
          name: 'RouteWise Test Customer',
          email: 'test@routewise.example',
          contact: '9000000000',
        },
        theme: { color: '#1A56DB' },
        handler: async (resp: RazorpaySuccessResponse) => {
          try {
            const event = await verifyRazorpayPayment({
              razorpay_order_id: resp.razorpay_order_id,
              razorpay_payment_id: resp.razorpay_payment_id,
              razorpay_signature: resp.razorpay_signature,
              amountInr: safeAmount,
              method,
              bankCode: selectedBank,
              customerName: 'RouteWise Test Customer',
            });
            onIngestEvent(event);
            setFeedback({
              kind: 'success',
              text: `Verified Razorpay test payment ${event.paymentId} (${formatInr(event.amountInr)}). Added to live ledger.`,
            });
          } catch (err) {
            setFeedback({
              kind: 'error',
              text: err instanceof Error ? err.message : 'Signature verification failed.',
            });
          } finally {
            setBusy(false);
          }
        },
        modal: {
          ondismiss: () => {
            setBusy(false);
            setFeedback({
              kind: 'info',
              text: 'Checkout closed before completion.',
            });
          },
        },
      });

      checkout.on('payment.failed', async (resp: RazorpayFailureResponse) => {
        const paymentId = resp.error?.metadata?.payment_id;
        if (paymentId) {
          const event = await recordRazorpayFailure({
            paymentId,
            method,
            bankCode: selectedBank,
            customerName: 'RouteWise Test Customer',
          });
          if (event) {
            onIngestEvent(event);
          }
        }
        setFeedback({
          kind: 'error',
          text: resp.error?.description || 'Razorpay test payment failed and was recorded.',
        });
        setBusy(false);
      });

      checkout.open();
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to start Razorpay test checkout.',
      });
      setBusy(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      await onRefreshEvents();
      setFeedback({
        kind: 'info',
        text: 'Synced latest verified events from the backend server.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const configured = Boolean(status?.configured);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-navy-900">
              Razorpay Test Mode Checkout
            </h3>
            {configured ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Connected (test key)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Server keys not set
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-600 leading-relaxed max-w-2xl">
            Run a real Razorpay sandbox payment for {formatInr(amount || 499)} using server-side order creation and signature verification. Verified successes and declines feed straight into RouteWise’s transaction ledger.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            Sync events
          </button>
          <button
            type="button"
            onClick={handleCheckout}
            disabled={!configured || busy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-navy-900 text-white text-xs font-medium hover:bg-navy-800 transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
            {busy ? 'Opening...' : 'Pay with Razorpay Test'}
          </button>
        </div>
      </div>

      {!configured ? (
        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed space-y-1">
          <p className="font-medium text-navy-900">
            {status?.hasNonTestKey
              ? 'Live key detected — only Razorpay Test Mode keys (rzp_test_...) are accepted here.'
              : 'Configure your Razorpay Test Mode keys as server environment secrets:'}
          </p>
          <p>
            Set <span className="font-mono text-navy-900">RAZORPAY_KEY_ID</span> and{' '}
            <span className="font-mono text-navy-900">RAZORPAY_KEY_SECRET</span> (plus optional{' '}
            <span className="font-mono text-navy-900">RAZORPAY_WEBHOOK_SECRET</span> for{' '}
            <span className="font-mono text-navy-900">/api/razorpay/webhook</span>) in Secrets, then restart the app. Keys are never stored or exposed in the browser.
          </p>
        </div>
      ) : (
        <p className="text-xs text-slate-500">
          Test UPI handles: <span className="font-mono text-navy-900">success@razorpay</span> (captured) ·{' '}
          <span className="font-mono text-navy-900">failure@razorpay</span> (declined)
          {status?.webhookConfigured ? ' · Webhook signature verification active' : ' · Add RAZORPAY_WEBHOOK_SECRET to enable webhook ingestion'}
        </p>
      )}

      {feedback && (
        <p
          role="status"
          className={`text-xs font-medium ${
            feedback.kind === 'success'
              ? 'text-emerald-700'
              : feedback.kind === 'error'
                ? 'text-rose-700'
                : 'text-slate-600'
          }`}
        >
          {feedback.text}
        </p>
      )}
    </div>
  );
}
