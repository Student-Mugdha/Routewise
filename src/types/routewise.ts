export type PaymentMethod = 'UPI' | 'Card' | 'Net Banking';

export type BankCode = 'SBI' | 'HDFC' | 'ICICI' | 'AXIS' | 'KOTAK';

export type HealthStatus = 'Healthy' | 'Degraded' | 'Critical';

export type PredictionLevel = 'Normal' | 'Elevated Risk' | 'Imminent Outage';

export type TransactionStatus = 'Success' | 'Recovered' | 'Failed';

export type NavSection =
  | 'overview'
  | 'router'
  | 'simulator'
  | 'banks'
  | 'insights'
  | 'transactions';

export interface RouteTrendPoint {
  time: string;
  successRate: number;
  latencyMs: number;
  failureRate: number;
}

export interface PaymentRoute {
  id: string;
  bankCode: BankCode;
  bankName: string;
  method: PaymentMethod;
  railName: string;
  processor: string;
  baselineSuccessRate: number; // 24h baseline %
  currentSuccessRate: number; // Rolling 15m %
  latencyMs: number; // p95 latency in ms
  baselineLatencyMs: number;
  feeBps: number; // basis points (100 bps = 1%)
  fixedFeeInr: number;
  status: HealthStatus;
  errorPattern: string;
  errorCode: string;
  trafficShare: number; // simulated share %
  hourlyFailures: number[]; // last 6 intervals failure %
  trend: RouteTrendPoint[];
  lastUpdated: string;
  circuitBreakerTripped: boolean;
  manuallyExcluded: boolean;
}

export interface RoutingWeights {
  successWeight: number; // 0-100
  latencyWeight: number; // 0-100
  costWeight: number; // 0-100
}

export interface ScoreBreakdown {
  route: PaymentRoute;
  effectiveSuccessScore: number;
  latencyScore: number;
  costScore: number;
  affinityBonus: number;
  healthPenalty: number;
  compositeScore: number;
  estimatedFeeInr: number;
  eligible: boolean;
  disqualificationReason?: string;
  rank: number;
  selected: boolean;
  isConventionalDefault: boolean;
}

export interface FailurePrediction {
  routeId: string;
  bankCode: BankCode;
  bankName: string;
  method: PaymentMethod;
  railName: string;
  currentFailureRate: number;
  baselineFailureRate: number;
  failureVelocityRatio: number; // e.g., 2.4x baseline
  anomalyScore: number; // 0-100 statistical spike index
  slopePerInterval: number; // +pp per interval
  level: PredictionLevel;
  estimatedLossPerHourInr: number;
  predictedMinutesToBreach: number | null;
  reason: string;
}

export interface RoutingAttempt {
  step: number;
  routeId: string;
  railName: string;
  bankCode: BankCode;
  score: number;
  latencyMs: number;
  feeInr: number;
  outcome: 'Success' | 'Failed';
  errorCode?: string;
  errorMessage?: string;
}

export interface SimulationResult {
  transactionId: string;
  timestamp: string;
  amount: number;
  method: PaymentMethod;
  issuingBank: BankCode | 'ANY';
  forceFailure: boolean;
  conventionalRoute: PaymentRoute;
  conventionalOutcome: 'Success' | 'Failed';
  conventionalError?: string;
  conventionalLatencyMs: number;
  conventionalFeeInr: number;
  smartScores: ScoreBreakdown[];
  attempts: RoutingAttempt[];
  finalRoute: PaymentRoute;
  smartOutcome: TransactionStatus;
  totalLatencyMs: number;
  finalFeeInr: number;
  revenueProtected: number;
  feeDeltaInr: number;
  summary: string;
}

export interface TransactionRecord {
  id: string;
  timestamp: string;
  customerName: string;
  maskedInstrument: string;
  category: string;
  amount: number;
  method: PaymentMethod;
  issuingBank: BankCode;
  conventionalRouteId: string;
  conventionalBank: BankCode;
  conventionalOutcome: 'Success' | 'Failed';
  selectedRouteId: string;
  selectedBank: BankCode;
  selectedRail: string;
  status: TransactionStatus;
  fallbackUsed: boolean;
  attempts: RoutingAttempt[];
  latencyMs: number;
  feeInr: number;
  routeScore: number;
  revenueProtected: number;
  errorCode?: string;
  errorReason?: string;
  source?: 'simulated' | 'razorpay_checkout' | 'razorpay_webhook';
}

export interface RazorpayStatus {
  configured: boolean;
  hasNonTestKey: boolean;
  keyId: string | null;
  webhookConfigured: boolean;
  eventCount: number;
}

export interface RazorpayEventRecord {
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

export interface AIInsight {
  id: string;
  severity: 'High' | 'Medium' | 'Low';
  category: 'Outage Risk' | 'Cost Opportunity' | 'Recovery Pattern' | 'Latency Spike';
  title: string;
  explanation: string;
  recommendation: string;
  impactLabel: string;
  revenueAtRiskInr: number;
  affectedBank?: BankCode;
  affectedRouteId?: string;
  actionLabel?: string;
  actionType?: 'exclude_route' | 'restore_route' | 'optimize_success' | 'optimize_cost' | 'reset_health';
  alreadyApplied?: boolean;
}

export interface DashboardMetrics {
  totalTransactions: number;
  successfulDirect: number;
  recoveredCount: number;
  failedCount: number;
  totalSuccessful: number;
  overallSuccessRate: number;
  conventionalSuccessRate: number;
  successRateLift: number;
  grossVolumeInr: number;
  revenueSavedInr: number;
  revenueLostInr: number;
  avgLatencyMs: number;
  avgFeeInr: number;
}
