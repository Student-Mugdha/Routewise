import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type PaymentMethod = 'UPI' | 'Card' | 'Net Banking';
type BankCode = 'SBI' | 'HDFC' | 'ICICI' | 'AXIS' | 'KOTAK';

interface RazorpayEventRecord {
  paymentId: string;
  orderId: string;
  amountInr: number;
  method: PaymentMethod;
  bankCode: BankCode;
  customerName: string;
  maskedInstrument: string;
  outcome: 'Success' | 'Failed';
  errorCode?: string;
  errorReason?: string;
  source: 'razorpay_checkout' | 'razorpay_webhook';
  createdAt: string;
}

const PORT = Number(process.env.PORT) || 3000;
const MAX_EVENTS = 100;
const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';

// Bounded in-memory event log deduplicated by Razorpay payment ID.
// Production deployments should back this with a persistent database.
const razorpayEvents: RazorpayEventRecord[] = [];
const seenPaymentIds = new Set<string>();

function getRazorpayConfig() {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  const configured = Boolean(keyId && keySecret);
  const isTestKey = keyId.startsWith('rzp_test_');
  return {
    keyId,
    keySecret,
    webhookSecret,
    configured,
    isTestKey,
    webhookConfigured: Boolean(webhookSecret),
  };
}

function getAuthHeader(keyId: string, keySecret: string): string {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
}

function safeCompareHex(expectedHex: string, receivedHex: string): boolean {
  if (!expectedHex || !receivedHex) return false;
  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(receivedHex, 'hex');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function mapRazorpayMethod(rawMethod: unknown): PaymentMethod {
  const val = String(rawMethod || '').toLowerCase();
  if (val === 'upi') return 'UPI';
  if (val === 'card') return 'Card';
  if (val === 'netbanking') return 'Net Banking';
  return 'UPI';
}

function mapRazorpayBank(rawBank: unknown, fallback: BankCode = 'HDFC'): BankCode {
  const val = String(rawBank || '').toUpperCase();
  if (val.includes('SBIN') || val.includes('SBI')) return 'SBI';
  if (val.includes('HDFC')) return 'HDFC';
  if (val.includes('ICIC')) return 'ICICI';
  if (val.includes('UTIB') || val.includes('AXIS')) return 'AXIS';
  if (val.includes('KKBK') || val.includes('KOTAK')) return 'KOTAK';
  return fallback;
}

function sanitizeText(input: unknown, maxLen: number, fallback: string): string {
  if (typeof input !== 'string') return fallback;
  const cleaned = input.replace(/[\r\n\t]/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function recordEvent(event: RazorpayEventRecord): boolean {
  if (!event.paymentId || seenPaymentIds.has(event.paymentId)) {
    return false;
  }
  seenPaymentIds.add(event.paymentId);
  razorpayEvents.unshift(event);
  if (razorpayEvents.length > MAX_EVENTS) {
    const removed = razorpayEvents.pop();
    if (removed) {
      seenPaymentIds.delete(removed.paymentId);
    }
  }
  return true;
}

function isValidRazorpayId(id: unknown, prefix: string): id is string {
  return (
    typeof id === 'string' &&
    id.startsWith(prefix) &&
    /^[a-zA-Z0-9_]{8,40}$/.test(id)
  );
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Webhook MUST use raw bytes so HMAC-SHA256 signature verification matches Razorpay exactly
  app.post(
    '/api/razorpay/webhook',
    express.raw({ type: 'application/json', limit: '256kb' }),
    (req: Request, res: Response) => {
      const cfg = getRazorpayConfig();
      if (!cfg.webhookConfigured) {
        res.status(503).json({ error: 'Razorpay webhook secret is not configured on the server.' });
        return;
      }

      const signature = req.header('x-razorpay-signature') || '';
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
      if (rawBody.length === 0) {
        res.status(400).json({ error: 'Empty webhook payload.' });
        return;
      }

      const expected = crypto
        .createHmac('sha256', cfg.webhookSecret)
        .update(rawBody)
        .digest('hex');

      if (!safeCompareHex(expected, signature)) {
        res.status(400).json({ error: 'Invalid webhook signature.' });
        return;
      }

      try {
        const payload = JSON.parse(rawBody.toString('utf8')) as {
          event?: string;
          payload?: {
            payment?: {
              entity?: Record<string, unknown>;
            };
          };
        };
        const eventType = String(payload.event || '');
        const entity = payload.payload?.payment?.entity;

        if (!entity || (eventType !== 'payment.captured' && eventType !== 'payment.failed')) {
          res.status(200).json({ ok: true, ignored: true });
          return;
        }

        const paymentId = String(entity.id || '');
        const orderId = String(entity.order_id || '');
        const amountPaise = Number(entity.amount || 0);
        const amountInr = Number((amountPaise / 100).toFixed(2));
        const method = mapRazorpayMethod(entity.method);
        const notes = (entity.notes as Record<string, unknown> | undefined) || {};
        const bankCode = mapRazorpayBank(entity.bank || entity.vpa || notes.bankCode, 'HDFC');
        const outcome: 'Success' | 'Failed' = eventType === 'payment.captured' ? 'Success' : 'Failed';
        const customerName = sanitizeText(notes.customerName || entity.email, 60, 'Razorpay Test User');
        const maskedInstrument =
          method === 'UPI'
            ? sanitizeText(entity.vpa, 60, 'test@razorpay')
            : method === 'Card'
              ? `•••• ${sanitizeText((entity.card as Record<string, unknown> | undefined)?.last4, 4, '1111')}`
              : `${bankCode} Retail NB`;

        recordEvent({
          paymentId,
          orderId,
          amountInr: amountInr > 0 ? amountInr : 100,
          method,
          bankCode,
          customerName,
          maskedInstrument,
          outcome,
          errorCode: outcome === 'Failed' ? sanitizeText(entity.error_code, 32, 'BAD_REQUEST_ERROR') : undefined,
          errorReason:
            outcome === 'Failed'
              ? sanitizeText(entity.error_description, 160, 'Test payment declined by Razorpay')
              : undefined,
          source: 'razorpay_webhook',
          createdAt: new Date().toISOString(),
        });

        res.status(200).json({ ok: true });
      } catch {
        res.status(400).json({ error: 'Malformed webhook JSON.' });
      }
    }
  );

  app.use(express.json({ limit: '128kb' }));

  app.get('/api/razorpay/status', (_req: Request, res: Response) => {
    const cfg = getRazorpayConfig();
    res.json({
      configured: cfg.configured && cfg.isTestKey,
      hasNonTestKey: cfg.configured && !cfg.isTestKey,
      keyId: cfg.configured && cfg.isTestKey ? cfg.keyId : null,
      webhookConfigured: cfg.webhookConfigured,
      eventCount: razorpayEvents.length,
    });
  });

  app.get('/api/razorpay/events', (_req: Request, res: Response) => {
    res.json({ events: razorpayEvents });
  });

  app.post('/api/razorpay/order', async (req: Request, res: Response) => {
    const cfg = getRazorpayConfig();
    if (!cfg.configured) {
      res.status(503).json({
        error: 'Razorpay Test Mode keys are not configured on the server.',
      });
      return;
    }
    if (!cfg.isTestKey) {
      res.status(400).json({
        error: 'Only Razorpay Test Mode keys (rzp_test_...) are permitted in RouteWise.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const amountInr = Number(body.amountInr);
    if (!Number.isFinite(amountInr) || amountInr < 1 || amountInr > 500000) {
      res.status(400).json({ error: 'Amount must be between ₹1 and ₹5,00,000.' });
      return;
    }

    const method = mapRazorpayMethod(body.method);
    const bankCode = mapRazorpayBank(body.bankCode, 'HDFC');
    const customerName = sanitizeText(body.customerName, 60, 'RouteWise Test Customer');
    const amountPaise = Math.round(amountInr * 100);
    const receipt = `rw_${Date.now()}_${crypto.randomInt(100, 999)}`;

    try {
      const response = await fetch(`${RAZORPAY_API_BASE}/orders`, {
        method: 'POST',
        headers: {
          Authorization: getAuthHeader(cfg.keyId, cfg.keySecret),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt,
          notes: {
            source: 'RouteWise Test Mode',
            method,
            bankCode,
            customerName,
          },
        }),
      });

      const data = (await response.json()) as {
        id?: string;
        amount?: number;
        currency?: string;
        error?: { description?: string };
      };

      if (!response.ok || !data.id) {
        res.status(502).json({
          error: data.error?.description || 'Failed to create Razorpay test order.',
        });
        return;
      }

      res.json({
        orderId: data.id,
        amount: data.amount ?? amountPaise,
        currency: data.currency ?? 'INR',
        keyId: cfg.keyId,
      });
    } catch {
      res.status(502).json({ error: 'Unable to reach Razorpay API.' });
    }
  });

  app.post('/api/razorpay/verify', async (req: Request, res: Response) => {
    const cfg = getRazorpayConfig();
    if (!cfg.configured || !cfg.isTestKey) {
      res.status(503).json({ error: 'Razorpay Test Mode keys are not configured.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const orderId = body.razorpay_order_id;
    const paymentId = body.razorpay_payment_id;
    const signature = body.razorpay_signature;

    if (
      !isValidRazorpayId(orderId, 'order_') ||
      !isValidRazorpayId(paymentId, 'pay_') ||
      typeof signature !== 'string'
    ) {
      res.status(400).json({ error: 'Invalid Razorpay verification parameters.' });
      return;
    }

    const expected = crypto
      .createHmac('sha256', cfg.keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    if (!safeCompareHex(expected, signature)) {
      res.status(400).json({ error: 'Payment signature verification failed.' });
      return;
    }

    // Fetch authoritative payment metadata from Razorpay API
    let amountInr = Number(body.amountInr) || 100;
    let method = mapRazorpayMethod(body.method);
    let bankCode = mapRazorpayBank(body.bankCode, 'HDFC');
    let maskedInstrument = method === 'UPI' ? 'success@razorpay' : '•••• 1111';
    const customerName = sanitizeText(body.customerName, 60, 'Razorpay Test User');

    try {
      const paymentRes = await fetch(`${RAZORPAY_API_BASE}/payments/${encodeURIComponent(paymentId)}`, {
        headers: { Authorization: getAuthHeader(cfg.keyId, cfg.keySecret) },
      });
      if (paymentRes.ok) {
        const payData = (await paymentRes.json()) as Record<string, unknown>;
        const paise = Number(payData.amount || 0);
        if (paise > 0) amountInr = Number((paise / 100).toFixed(2));
        method = mapRazorpayMethod(payData.method || method);
        bankCode = mapRazorpayBank(payData.bank || payData.vpa || bankCode, bankCode);
        if (method === 'UPI' && typeof payData.vpa === 'string') {
          maskedInstrument = sanitizeText(payData.vpa, 60, maskedInstrument);
        } else if (method === 'Card') {
          const cardObj = payData.card as Record<string, unknown> | undefined;
          maskedInstrument = `•••• ${sanitizeText(cardObj?.last4, 4, '1111')}`;
        } else if (method === 'Net Banking') {
          maskedInstrument = `${bankCode} Retail NB`;
        }
      }
    } catch {
      // Keep verified order details if secondary metadata lookup transiently fails
    }

    const event: RazorpayEventRecord = {
      paymentId,
      orderId,
      amountInr,
      method,
      bankCode,
      customerName,
      maskedInstrument,
      outcome: 'Success',
      source: 'razorpay_checkout',
      createdAt: new Date().toISOString(),
    };

    recordEvent(event);
    res.json({ verified: true, event });
  });

  // Authoritatively verify failed test payment against Razorpay API before recording
  app.post('/api/razorpay/record-failure', async (req: Request, res: Response) => {
    const cfg = getRazorpayConfig();
    if (!cfg.configured || !cfg.isTestKey) {
      res.status(503).json({ error: 'Razorpay Test Mode keys are not configured.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const paymentId = body.paymentId;
    if (!isValidRazorpayId(paymentId, 'pay_')) {
      res.status(400).json({ error: 'Valid Razorpay payment ID is required.' });
      return;
    }

    try {
      const paymentRes = await fetch(`${RAZORPAY_API_BASE}/payments/${encodeURIComponent(paymentId)}`, {
        headers: { Authorization: getAuthHeader(cfg.keyId, cfg.keySecret) },
      });

      if (!paymentRes.ok) {
        res.status(404).json({ error: 'Could not verify payment status with Razorpay.' });
        return;
      }

      const payData = (await paymentRes.json()) as Record<string, unknown>;
      if (String(payData.status || '').toLowerCase() !== 'failed') {
        res.status(400).json({ error: 'Reported payment is not in failed state.' });
        return;
      }

      const paise = Number(payData.amount || 0);
      const method = mapRazorpayMethod(payData.method || body.method);
      const bankCode = mapRazorpayBank(payData.bank || payData.vpa || body.bankCode, 'HDFC');
      const maskedInstrument =
        method === 'UPI'
          ? sanitizeText(payData.vpa, 60, 'failure@razorpay')
          : method === 'Card'
            ? `•••• ${sanitizeText((payData.card as Record<string, unknown> | undefined)?.last4, 4, '1111')}`
            : `${bankCode} Retail NB`;

      const event: RazorpayEventRecord = {
        paymentId,
        orderId: sanitizeText(payData.order_id, 40, ''),
        amountInr: paise > 0 ? Number((paise / 100).toFixed(2)) : 100,
        method,
        bankCode,
        customerName: sanitizeText(body.customerName, 60, 'Razorpay Test User'),
        maskedInstrument,
        outcome: 'Failed',
        errorCode: sanitizeText(payData.error_code, 32, 'PAYMENT_FAILED'),
        errorReason: sanitizeText(payData.error_description, 160, 'Test payment declined'),
        source: 'razorpay_checkout',
        createdAt: new Date().toISOString(),
      };

      recordEvent(event);
      res.json({ recorded: true, event });
    } catch {
      res.status(502).json({ error: 'Unable to verify payment with Razorpay API.' });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RouteWise server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RouteWise server:', err);
  process.exit(1);
});
