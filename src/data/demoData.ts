import {
  BankCode,
  PaymentMethod,
  PaymentRoute,
  RouteTrendPoint,
  RoutingAttempt,
  RoutingWeights,
  TransactionRecord,
} from '../types/routewise';
import {
  BANK_FULL_NAMES,
  CONVENTIONAL_DEFAULT_ROUTE,
  ERROR_CATALOG,
  classifyHealth,
  estimateFeeInr,
  scoreRoutes,
} from '../lib/routingEngine';

export const DEFAULT_WEIGHTS: RoutingWeights = {
  successWeight: 60,
  latencyWeight: 25,
  costWeight: 15,
};

function buildTrend(
  baseSuccess: number,
  hourlyFailures: number[],
  baseLatency: number
): RouteTrendPoint[] {
  const labels = ['-5h', '-4h', '-3h', '-2h', '-1h', 'Now'];
  return hourlyFailures.map((failRate, idx) => {
    const sr = Number(Math.max(52, Math.min(99.5, 100 - failRate)).toFixed(1));
    const latMultiplier = failRate > 20 ? 3.2 : failRate > 10 ? 1.85 : 1 + (failRate / 100) * 1.6;
    const lat = Math.round(Math.max(160, baseLatency * latMultiplier + (idx === 5 ? 0 : (idx % 2 === 0 ? -15 : 18))));
    return {
      time: labels[idx],
      successRate: sr,
      latencyMs: lat,
      failureRate: failRate,
    };
  });
}

export function createInitialRoutes(): PaymentRoute[] {
  const now = new Date().toISOString();

  const specs: Array<{
    id: string;
    bankCode: BankCode;
    method: PaymentMethod;
    railName: string;
    processor: string;
    baselineSuccessRate: number;
    currentSuccessRate: number;
    baselineLatencyMs: number;
    latencyMs: number;
    feeBps: number;
    fixedFeeInr: number;
    errorCode: string;
    errorPattern: string;
    trafficShare: number;
    hourlyFailures: number[];
    circuitBreakerTripped?: boolean;
  }> = [
    // UPI rails (SBI intentionally starts in Critical outage to demonstrate live value)
    {
      id: 'sbi-upi',
      bankCode: 'SBI',
      method: 'UPI',
      railName: 'SBI UPI Switch',
      processor: 'NPCI Direct / SBI PSP',
      baselineSuccessRate: 94.6,
      currentSuccessRate: 64.2,
      baselineLatencyMs: 420,
      latencyMs: 2180,
      feeBps: 0,
      fixedFeeInr: 1.5,
      errorCode: 'U30',
      errorPattern: 'Issuer bank CBS timeout during debit confirmation',
      trafficShare: 18,
      hourlyFailures: [5.4, 6.8, 12.1, 19.4, 28.6, 35.8],
      circuitBreakerTripped: true,
    },
    {
      id: 'hdfc-upi',
      bankCode: 'HDFC',
      method: 'UPI',
      railName: 'HDFC UPI Direct',
      processor: 'HDFC SmartHub',
      baselineSuccessRate: 97.4,
      currentSuccessRate: 98.1,
      baselineLatencyMs: 260,
      latencyMs: 275,
      feeBps: 0,
      fixedFeeInr: 2.0,
      errorCode: 'ZM',
      errorPattern: 'Rare transient PSP ping delay',
      trafficShare: 26,
      hourlyFailures: [2.6, 2.4, 2.1, 2.0, 1.9, 1.9],
    },
    {
      id: 'icici-upi',
      bankCode: 'ICICI',
      method: 'UPI',
      railName: 'ICICI UPI Collect',
      processor: 'ICICI Merchant Stack',
      baselineSuccessRate: 96.8,
      currentSuccessRate: 97.2,
      baselineLatencyMs: 310,
      latencyMs: 340,
      feeBps: 0,
      fixedFeeInr: 1.8,
      errorCode: 'U16',
      errorPattern: 'Occasional collect expiry before PIN entry',
      trafficShare: 21,
      hourlyFailures: [3.2, 3.0, 2.9, 2.7, 2.8, 2.8],
    },
    {
      id: 'axis-upi',
      bankCode: 'AXIS',
      method: 'UPI',
      railName: 'Axis UPI Lite',
      processor: 'Axis Neo PSP',
      baselineSuccessRate: 96.1,
      currentSuccessRate: 95.8,
      baselineLatencyMs: 290,
      latencyMs: 390,
      feeBps: 0,
      fixedFeeInr: 1.6,
      errorCode: 'ZM',
      errorPattern: 'Minor peak-hour throttling',
      trafficShare: 17,
      hourlyFailures: [3.9, 3.8, 4.0, 4.1, 4.3, 4.2],
    },
    {
      id: 'kotak-upi',
      bankCode: 'KOTAK',
      method: 'UPI',
      railName: 'Kotak UPI Gateway',
      processor: 'Kotak 811 Bridge',
      baselineSuccessRate: 95.2,
      currentSuccessRate: 93.4,
      baselineLatencyMs: 360,
      latencyMs: 560,
      feeBps: 0,
      fixedFeeInr: 1.7,
      errorCode: 'U30',
      errorPattern: 'Intermittent settlement lag',
      trafficShare: 18,
      hourlyFailures: [4.8, 4.9, 5.1, 5.7, 6.2, 6.6],
    },

    // Card rails
    {
      id: 'hdfc-card',
      bankCode: 'HDFC',
      method: 'Card',
      railName: 'HDFC Card Acquirer',
      processor: 'Visa / Mastercard Direct',
      baselineSuccessRate: 95.5,
      currentSuccessRate: 91.2,
      baselineLatencyMs: 540,
      latencyMs: 980,
      feeBps: 195,
      fixedFeeInr: 0,
      errorCode: 'ACS_TIMEOUT',
      errorPattern: '3DS authentication server latency rising',
      trafficShare: 27,
      hourlyFailures: [4.5, 4.8, 5.6, 6.9, 7.8, 8.8],
    },
    {
      id: 'icici-card',
      bankCode: 'ICICI',
      method: 'Card',
      railName: 'ICICI Card Switch',
      processor: 'RuPay / Visa Acquirer',
      baselineSuccessRate: 96.4,
      currentSuccessRate: 96.9,
      baselineLatencyMs: 440,
      latencyMs: 460,
      feeBps: 175,
      fixedFeeInr: 0,
      errorCode: 'R01',
      errorPattern: 'Routine soft declines on international BINs',
      trafficShare: 25,
      hourlyFailures: [3.6, 3.4, 3.2, 3.3, 3.1, 3.1],
    },
    {
      id: 'axis-card',
      bankCode: 'AXIS',
      method: 'Card',
      railName: 'Axis CyberSource',
      processor: 'Mastercard / Amex Rail',
      baselineSuccessRate: 95.8,
      currentSuccessRate: 95.6,
      baselineLatencyMs: 480,
      latencyMs: 520,
      feeBps: 185,
      fixedFeeInr: 0,
      errorCode: 'GW_504',
      errorPattern: 'Low-rate gateway retry timeouts',
      trafficShare: 18,
      hourlyFailures: [4.2, 4.3, 4.1, 4.4, 4.5, 4.4],
    },
    {
      id: 'kotak-card',
      bankCode: 'KOTAK',
      method: 'Card',
      railName: 'Kotak Card Rail',
      processor: 'Domestic Debit/Credit',
      baselineSuccessRate: 94.7,
      currentSuccessRate: 94.4,
      baselineLatencyMs: 510,
      latencyMs: 590,
      feeBps: 165,
      fixedFeeInr: 0,
      errorCode: 'R01',
      errorPattern: 'Isolated issuer risk blocks',
      trafficShare: 14,
      hourlyFailures: [5.3, 5.1, 5.4, 5.5, 5.7, 5.6],
    },
    {
      id: 'sbi-card',
      bankCode: 'SBI',
      method: 'Card',
      railName: 'SBI ePay Cards',
      processor: 'SBI Card Network',
      baselineSuccessRate: 93.8,
      currentSuccessRate: 93.1,
      baselineLatencyMs: 620,
      latencyMs: 740,
      feeBps: 170,
      fixedFeeInr: 0,
      errorCode: 'ACS_TIMEOUT',
      errorPattern: 'OTP delivery delay on legacy cards',
      trafficShare: 16,
      hourlyFailures: [6.2, 6.0, 6.4, 6.7, 6.8, 6.9],
    },

    // Net Banking rails (Kotak starts Degraded to show predictive early warning)
    {
      id: 'kotak-nb',
      bankCode: 'KOTAK',
      method: 'Net Banking',
      railName: 'Kotak NetBanking',
      processor: 'Retail Portal Bridge',
      baselineSuccessRate: 92.8,
      currentSuccessRate: 81.5,
      baselineLatencyMs: 820,
      latencyMs: 1460,
      feeBps: 140,
      fixedFeeInr: 3.0,
      errorCode: 'CBS_SLOW',
      errorPattern: 'Core banking portal response exceeded SLA',
      trafficShare: 17,
      hourlyFailures: [7.2, 8.5, 10.4, 13.1, 16.0, 18.5],
    },
    {
      id: 'hdfc-nb',
      bankCode: 'HDFC',
      method: 'Net Banking',
      railName: 'HDFC Retail NetBank',
      processor: 'Direct Bank API',
      baselineSuccessRate: 95.1,
      currentSuccessRate: 95.4,
      baselineLatencyMs: 690,
      latencyMs: 710,
      feeBps: 135,
      fixedFeeInr: 3.0,
      errorCode: 'TXN_DROP',
      errorPattern: 'Session expiry on idle tabs',
      trafficShare: 26,
      hourlyFailures: [4.9, 4.7, 4.8, 4.5, 4.6, 4.6],
    },
    {
      id: 'icici-nb',
      bankCode: 'ICICI',
      method: 'Net Banking',
      railName: 'ICICI Corporate NB',
      processor: 'ICICI CIB Connect',
      baselineSuccessRate: 94.9,
      currentSuccessRate: 94.6,
      baselineLatencyMs: 740,
      latencyMs: 760,
      feeBps: 130,
      fixedFeeInr: 2.5,
      errorCode: 'NB_503',
      errorPattern: 'Minor scheduled window drops',
      trafficShare: 23,
      hourlyFailures: [5.1, 5.2, 5.0, 5.3, 5.4, 5.4],
    },
    {
      id: 'axis-nb',
      bankCode: 'AXIS',
      method: 'Net Banking',
      railName: 'Axis Connect NB',
      processor: 'Axis Direct Gateway',
      baselineSuccessRate: 94.1,
      currentSuccessRate: 93.8,
      baselineLatencyMs: 780,
      latencyMs: 820,
      feeBps: 125,
      fixedFeeInr: 2.5,
      errorCode: 'CBS_SLOW',
      errorPattern: 'Slight slowness during NEFT cutoff',
      trafficShare: 18,
      hourlyFailures: [5.9, 6.0, 5.8, 6.1, 6.3, 6.2],
    },
    {
      id: 'sbi-nb',
      bankCode: 'SBI',
      method: 'Net Banking',
      railName: 'SBI OnlineSBI',
      processor: 'INB Direct Switch',
      baselineSuccessRate: 91.8,
      currentSuccessRate: 90.2,
      baselineLatencyMs: 920,
      latencyMs: 1120,
      feeBps: 120,
      fixedFeeInr: 2.0,
      errorCode: 'TXN_DROP',
      errorPattern: 'High login redirect abandonment',
      trafficShare: 16,
      hourlyFailures: [8.2, 8.6, 9.0, 9.3, 9.5, 9.8],
    },
  ];

  return specs.map((s) => ({
    ...s,
    bankName: BANK_FULL_NAMES[s.bankCode],
    status: classifyHealth(s.currentSuccessRate, s.latencyMs),
    trend: buildTrend(s.baselineSuccessRate, s.hourlyFailures, s.baselineLatencyMs),
    lastUpdated: now,
    circuitBreakerTripped: Boolean(s.circuitBreakerTripped),
    manuallyExcluded: false,
  }));
}

const CUSTOMER_NAMES = [
  'Aarav Sharma',
  'Priya Nair',
  'Rohan Kulkarni',
  'Ananya Verma',
  'Vikram Patel',
  'Sneha Iyer',
  'Kabir Malhotra',
  'Meera Deshmukh',
  'Siddharth Joshi',
  'Divya Menon',
  'Arjun Reddy',
  'Neha Gupta',
  'Karan Mehta',
  'Pooja Bhatia',
  'Aditya Rao',
  'Tanvi Kapoor',
  'Harsh Agarwal',
  'Ritu Chatterjee',
  'Nikhil Bansal',
  'Shruti Sinha',
];

const CATEGORIES = [
  'Electronics',
  'SaaS Subscription',
  'Grocery Express',
  'Flight Booking',
  'Apparel Store',
  'Utility Bill Pay',
  'Online Course',
  'Pharmacy Order',
];

const VPA_SUFFIX: Record<BankCode, string> = {
  SBI: '@oksbi',
  HDFC: '@okhdfcbank',
  ICICI: '@okicici',
  AXIS: '@okaxis',
  KOTAK: '@kotak',
};

// Simple deterministic pseudo-random generator so initial demo metrics stay stable & realistic
function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function createInitialTransactions(routes: PaymentRoute[]): TransactionRecord[] {
  const rng = createRng(20260417);
  const now = Date.now();
  const records: TransactionRecord[] = [];
  const bankCodes: BankCode[] = ['SBI', 'HDFC', 'ICICI', 'AXIS', 'KOTAK'];

  const total = 68;
  for (let i = 0; i < total; i++) {
    const minutesAgo = Math.round((total - i) * 21 + rng() * 14);
    const ts = new Date(now - minutesAgo * 60 * 1000).toISOString();

    const methodRoll = rng();
    const method: PaymentMethod =
      methodRoll < 0.56 ? 'UPI' : methodRoll < 0.84 ? 'Card' : 'Net Banking';

    const issuingBank = bankCodes[Math.floor(rng() * bankCodes.length)];
    const customerName = CUSTOMER_NAMES[Math.floor(rng() * CUSTOMER_NAMES.length)];
    const category = CATEGORIES[Math.floor(rng() * CATEGORIES.length)];

    const amountPresets =
      method === 'UPI'
        ? [249, 499, 899, 1299, 1850, 2499, 3290, 4800, 7499, 12500]
        : method === 'Card'
          ? [1499, 2999, 4999, 8999, 14500, 22990, 34999, 54900]
          : [3400, 6200, 11800, 18500, 27400, 42000, 68500];
    const amount = amountPresets[Math.floor(rng() * amountPresets.length)];

    const convRouteId = CONVENTIONAL_DEFAULT_ROUTE[method];
    const convRoute = routes.find((r) => r.id === convRouteId) || routes[0];
    const smartRanked = scoreRoutes(routes, {
      amount,
      method,
      issuingBank,
      weights: DEFAULT_WEIGHTS,
    });
    const best = smartRanked.find((s) => s.selected) || smartRanked[0];

    const convFails =
      method === 'UPI'
        ? rng() < 0.27
        : method === 'Net Banking'
          ? rng() < 0.21
          : rng() < 0.08;

    const smartHardFail = rng() < 0.042;
    const convOutcome: 'Success' | 'Failed' = convFails ? 'Failed' : 'Success';
    const errItem =
      ERROR_CATALOG[method][Math.floor(rng() * ERROR_CATALOG[method].length)];

    const attempts: RoutingAttempt[] = [];
    let status: 'Success' | 'Recovered' | 'Failed' = 'Success';
    let fallbackUsed = false;
    let finalRoute = best.route;
    let errorCode: string | undefined;
    let errorReason: string | undefined;
    let totalLatency = Math.round(best.route.latencyMs * (0.86 + rng() * 0.26));

    if (smartHardFail) {
      status = 'Failed';
      fallbackUsed = true;
      errorCode = errItem.code;
      errorReason = errItem.message;
      const backup = smartRanked.find((s) => s.route.id !== best.route.id)?.route || best.route;
      finalRoute = backup;
      attempts.push(
        {
          step: 1,
          routeId: best.route.id,
          railName: best.route.railName,
          bankCode: best.route.bankCode,
          score: best.compositeScore,
          latencyMs: Math.round(best.route.latencyMs * 1.15),
          feeInr: best.estimatedFeeInr,
          outcome: 'Failed',
          errorCode: errItem.code,
          errorMessage: errItem.message,
        },
        {
          step: 2,
          routeId: backup.id,
          railName: backup.railName,
          bankCode: backup.bankCode,
          score: Math.max(55, best.compositeScore - 7.5),
          latencyMs: Math.round(backup.latencyMs * 1.1),
          feeInr: estimateFeeInr(backup, amount),
          outcome: 'Failed',
          errorCode: 'GW_504',
          errorMessage: 'Fallback switch also timed out',
        }
      );
      totalLatency = attempts[0].latencyMs + attempts[1].latencyMs;
    } else if (convFails) {
      status = 'Recovered';
      fallbackUsed = true;
      errorCode = convRoute.errorCode;
      errorReason = convRoute.errorPattern;
      const simulatedPreAttempt = rng() < 0.55;
      if (simulatedPreAttempt) {
        attempts.push(
          {
            step: 1,
            routeId: convRoute.id,
            railName: convRoute.railName,
            bankCode: convRoute.bankCode,
            score: Math.max(22, Number((best.compositeScore - 34).toFixed(1))),
            latencyMs: Math.round(convRoute.latencyMs * 0.95),
            feeInr: estimateFeeInr(convRoute, amount),
            outcome: 'Failed',
            errorCode: convRoute.errorCode,
            errorMessage: convRoute.errorPattern,
          },
          {
            step: 2,
            routeId: best.route.id,
            railName: best.route.railName,
            bankCode: best.route.bankCode,
            score: best.compositeScore,
            latencyMs: totalLatency,
            feeInr: best.estimatedFeeInr,
            outcome: 'Success',
          }
        );
        totalLatency = attempts[0].latencyMs + attempts[1].latencyMs;
      } else {
        // Proactive prevention: smart router bypassed unhealthy bank before attempt 1
        attempts.push({
          step: 1,
          routeId: best.route.id,
          railName: best.route.railName,
          bankCode: best.route.bankCode,
          score: best.compositeScore,
          latencyMs: totalLatency,
          feeInr: best.estimatedFeeInr,
          outcome: 'Success',
        });
      }
    } else {
      status = 'Success';
      attempts.push({
        step: 1,
        routeId: best.route.id,
        railName: best.route.railName,
        bankCode: best.route.bankCode,
        score: best.compositeScore,
        latencyMs: totalLatency,
        feeInr: best.estimatedFeeInr,
        outcome: 'Success',
      });
    }

    const firstNameHandle = customerName.split(' ')[0].toLowerCase();
    const maskedInstrument =
      method === 'UPI'
        ? `${firstNameHandle}${Math.floor(10 + rng() * 89)}${VPA_SUFFIX[issuingBank]}`
        : method === 'Card'
          ? `•••• ${Math.floor(1000 + rng() * 8999)}`
          : `${issuingBank} Retail NB`;

    records.push({
      id: `RW-${(418200 + i * 37).toString()}`,
      timestamp: ts,
      customerName,
      maskedInstrument,
      category,
      amount,
      method,
      issuingBank,
      conventionalRouteId: convRoute.id,
      conventionalBank: convRoute.bankCode,
      conventionalOutcome: convOutcome,
      selectedRouteId: finalRoute.id,
      selectedBank: finalRoute.bankCode,
      selectedRail: finalRoute.railName,
      status,
      fallbackUsed,
      attempts,
      latencyMs: totalLatency,
      feeInr: estimateFeeInr(finalRoute, amount),
      routeScore: best.compositeScore,
      revenueProtected: convFails && status === 'Recovered' ? amount : 0,
      errorCode,
      errorReason,
    });
  }

  return records.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function buildHourlyComparisonSeries(transactions: TransactionRecord[]) {
  const buckets = Array.from({ length: 8 }, (_, idx) => {
    const label = idx === 7 ? 'Now' : `${(7 - idx) * 3}h ago`;
    return {
      label,
      smartSuccess: 0,
      conventionalSuccess: 0,
      total: 0,
      revenueProtected: 0,
    };
  });

  const sorted = [...transactions].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const chunkSize = Math.max(1, Math.ceil(sorted.length / buckets.length));

  sorted.forEach((tx, index) => {
    const bIdx = Math.min(buckets.length - 1, Math.floor(index / chunkSize));
    buckets[bIdx].total += 1;
    if (tx.status !== 'Failed') buckets[bIdx].smartSuccess += 1;
    if (tx.conventionalOutcome === 'Success') buckets[bIdx].conventionalSuccess += 1;
    buckets[bIdx].revenueProtected += tx.revenueProtected;
  });

  return buckets.map((b) => ({
    label: b.label,
    smartRate: b.total > 0 ? Number(((b.smartSuccess / b.total) * 100).toFixed(1)) : 96,
    conventionalRate:
      b.total > 0 ? Number(((b.conventionalSuccess / b.total) * 100).toFixed(1)) : 82,
    revenueProtected: b.revenueProtected,
    volume: b.total,
  }));
}
