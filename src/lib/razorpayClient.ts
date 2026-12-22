import {
  BankCode,
  PaymentMethod,
  RazorpayEventRecord,
  RazorpayStatus,
} from '../types/routewise';

export interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: string, handler: (response: RazorpayFailureResponse) => void) => void;
}

export interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayFailureResponse {
  error?: {
    code?: string;
    description?: string;
    metadata?: {
      payment_id?: string;
      order_id?: string;
    };
  };
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayCheckoutInstance;
  }
}

export async function fetchRazorpayStatus(): Promise<RazorpayStatus> {
  try {
    const res = await fetch('/api/razorpay/status');
    if (!res.ok) {
      return {
        configured: false,
        hasNonTestKey: false,
        keyId: null,
        webhookConfigured: false,
        eventCount: 0,
      };
    }
    return (await res.json()) as RazorpayStatus;
  } catch {
    return {
      configured: false,
      hasNonTestKey: false,
      keyId: null,
      webhookConfigured: false,
      eventCount: 0,
    };
  }
}

export async function fetchRazorpayEvents(): Promise<RazorpayEventRecord[]> {
  try {
    const res = await fetch('/api/razorpay/events');
    if (!res.ok) return [];
    const data = (await res.json()) as { events?: RazorpayEventRecord[] };
    return Array.isArray(data.events) ? data.events : [];
  } catch {
    return [];
  }
}

export async function createRazorpayTestOrder(params: {
  amountInr: number;
  method: PaymentMethod;
  bankCode: BankCode;
  customerName: string;
}): Promise<{ orderId: string; amount: number; currency: string; keyId: string }> {
  const res = await fetch('/api/razorpay/order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    orderId?: string;
    amount?: number;
    currency?: string;
    keyId?: string;
    error?: string;
  };
  if (!res.ok || !data.orderId || !data.keyId) {
    throw new Error(data.error || 'Could not create Razorpay test order.');
  }
  return {
    orderId: data.orderId,
    amount: data.amount ?? Math.round(params.amountInr * 100),
    currency: data.currency ?? 'INR',
    keyId: data.keyId,
  };
}

export async function verifyRazorpayPayment(params: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  amountInr: number;
  method: PaymentMethod;
  bankCode: BankCode;
  customerName: string;
}): Promise<RazorpayEventRecord> {
  const res = await fetch('/api/razorpay/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as { event?: RazorpayEventRecord; error?: string };
  if (!res.ok || !data.event) {
    throw new Error(data.error || 'Payment verification failed.');
  }
  return data.event;
}

export async function recordRazorpayFailure(params: {
  paymentId: string;
  method: PaymentMethod;
  bankCode: BankCode;
  customerName: string;
}): Promise<RazorpayEventRecord | null> {
  try {
    const res = await fetch('/api/razorpay/record-failure', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { event?: RazorpayEventRecord };
    return data.event || null;
  } catch {
    return null;
  }
}

export function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}
