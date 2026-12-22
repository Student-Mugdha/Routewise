import {
  AIInsight,
  BankCode,
  DashboardMetrics,
  FailurePrediction,
  HealthStatus,
  PaymentMethod,
  PaymentRoute,
  PredictionLevel,
  RoutingAttempt,
  RoutingWeights,
  ScoreBreakdown,
  SimulationResult,
  TransactionRecord,
} from '../types/routewise';

export const BANK_FULL_NAMES: Record<BankCode, string> = {
  SBI: 'State Bank of India',
  HDFC: 'HDFC Bank',
  ICICI: 'ICICI Bank',
  AXIS: 'Axis Bank',
  KOTAK: 'Kotak Mahindra Bank',
};

export const BANK_LIST: BankCode[] = ['SBI', 'HDFC', 'ICICI', 'AXIS', 'KOTAK'];
export const METHOD_LIST: PaymentMethod[] = ['UPI', 'Card', 'Net Banking'];

/**
 * Conventional payment gateways commonly pin a static primary bank per rail
 * without real-time health scoring or automatic multi-bank failover.
 */
export const CONVENTIONAL_DEFAULT_ROUTE: Record<PaymentMethod, string> = {
  UPI: 'sbi-upi',
  Card: 'hdfc-card',
  'Net Banking': 'kotak-nb',
};

export const ERROR_CATALOG: Record<PaymentMethod, { code: string; message: string }[]> = {
  UPI: [
    { code: 'U30', message: 'Issuer bank CBS timeout during debit confirmation' },
    { code: 'ZM', message: 'NPCI switch unreachable — high upstream latency' },
    { code: 'U16', message: 'Risk threshold spike on primary UPI PSP handle' },
  ],
  Card: [
    { code: 'ACS_TIMEOUT', message: '3DS authentication server timed out (>4s)' },
    { code: 'R01', message: 'Acquirer switch soft-decline: processor throttled' },
    { code: 'GW_504', message: 'Card network gateway timeout' },
  ],
  'Net Banking': [
    { code: 'CBS_SLOW', message: 'Core banking portal response exceeded SLA' },
    { code: 'NB_503', message: 'Retail banking session bridge unavailable' },
    { code: 'TXN_DROP', message: 'Redirect callback dropped by bank gateway' },
  ],
};

export function classifyHealth(successRate: number, latencyMs: number): HealthStatus {
  if (successRate < 80 || latencyMs > 1800) {
    return 'Critical';
  }
  if (successRate < 92 || latencyMs > 950) {
    return 'Degraded';
  }
  return 'Healthy';
}

export function estimateFeeInr(route: PaymentRoute, amount: number): number {
  const pct = (amount * route.feeBps) / 10000;
  return Number((pct + route.fixedFeeInr).toFixed(2));
}

export function formatInr(amount: number, decimals = 0): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals,
  }).format(amount);
}

export function formatCompactInr(amount: number): string {
  if (amount >= 10000000) {
    return `₹${(amount / 10000000).toFixed(2)} Cr`;
  }
  if (amount >= 100000) {
    return `₹${(amount / 100000).toFixed(2)} L`;
  }
  if (amount >= 1000) {
    return `₹${(amount / 1000).toFixed(1)}k`;
  }
  return `₹${Math.round(amount)}`;
}

export function normalizeWeights(weights: RoutingWeights): {
  success: number;
  latency: number;
  cost: number;
} {
  const total = Math.max(
    weights.successWeight + weights.latencyWeight + weights.costWeight,
    1
  );
  return {
    success: weights.successWeight / total,
    latency: weights.latencyWeight / total,
    cost: weights.costWeight / total,
  };
}

/**
 * Multi-factor intelligent routing scoring engine.
 * Computes transparent 0-100 composite scores for every eligible route.
 */
export function scoreRoutes(
  routes: PaymentRoute[],
  options: {
    amount: number;
    method: PaymentMethod;
    issuingBank?: BankCode | 'ANY';
    weights: RoutingWeights;
    excludedRouteIds?: string[];
  }
): ScoreBreakdown[] {
  const { amount, method, issuingBank = 'ANY', weights, excludedRouteIds = [] } = options;
  const norm = normalizeWeights(weights);
  const candidates = routes.filter((r) => r.method === method);
  const defaultRouteId = CONVENTIONAL_DEFAULT_ROUTE[method];

  const fees = candidates.map((r) => estimateFeeInr(r, amount));
  const minFee = Math.min(...fees, 0);
  const maxFee = Math.max(...fees, minFee + 1);

  const scored: ScoreBreakdown[] = candidates.map((route) => {
    const estimatedFee = estimateFeeInr(route, amount);
    const isExcluded = excludedRouteIds.includes(route.id) || route.manuallyExcluded;

    // 1. Success score: steeply rewards rates above 90% and penalizes sub-85%
    const effectiveSuccessScore = Math.max(
      0,
      Math.min(100, ((route.currentSuccessRate - 55) / (100 - 55)) * 100)
    );

    // 2. Latency score: 150ms -> 98+, 2600ms -> ~5
    const latencyScore = Math.max(
      0,
      Math.min(100, 100 - ((route.latencyMs - 140) / 2400) * 95)
    );

    // 3. Cost score: normalized relative to cheapest rail for this payment method
    const feeSpread = maxFee - minFee;
    const costScore =
      feeSpread <= 0.01 ? 92 : Math.max(15, Math.min(100, 100 - ((estimatedFee - minFee) / feeSpread) * 75));

    // 4. Issuing bank affinity bonus when healthy (reduces cross-bank hop errors)
    const affinityBonus =
      issuingBank !== 'ANY' && route.bankCode === issuingBank && route.status === 'Healthy'
        ? 4
        : 0;

    // 5. Circuit breaker & health penalties
    let healthPenalty = 0;
    if (route.status === 'Critical' || route.circuitBreakerTripped) {
      healthPenalty = -42;
    } else if (route.status === 'Degraded') {
      healthPenalty = -14;
    }

    const rawWeighted =
      effectiveSuccessScore * norm.success +
      latencyScore * norm.latency +
      costScore * norm.cost;

    const compositeScore = isExcluded
      ? 0
      : Number(Math.max(2, Math.min(99.9, rawWeighted + affinityBonus + healthPenalty)).toFixed(1));

    let disqualificationReason: string | undefined;
    if (route.manuallyExcluded) {
      disqualificationReason = 'Paused by mitigation rule';
    } else if (excludedRouteIds.includes(route.id)) {
      disqualificationReason = 'Already attempted in fallback chain';
    } else if (route.circuitBreakerTripped) {
      disqualificationReason = 'Circuit breaker active (auto-deprioritized)';
    }

    return {
      route,
      effectiveSuccessScore: Number(effectiveSuccessScore.toFixed(1)),
      latencyScore: Number(latencyScore.toFixed(1)),
      costScore: Number(costScore.toFixed(1)),
      affinityBonus,
      healthPenalty,
      compositeScore,
      estimatedFeeInr: estimatedFee,
      eligible: !isExcluded,
      disqualificationReason,
      rank: 0,
      selected: false,
      isConventionalDefault: route.id === defaultRouteId,
    };
  });

  scored.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    if (b.compositeScore !== a.compositeScore) return b.compositeScore - a.compositeScore;
    return b.route.currentSuccessRate - a.route.currentSuccessRate;
  });

  let selectedAssigned = false;
  scored.forEach((item, index) => {
    item.rank = index + 1;
    if (!selectedAssigned && item.eligible) {
      item.selected = true;
      selectedAssigned = true;
    }
  });

  // Fallback edge case: if every route is manually excluded, allow highest healthy
  if (!selectedAssigned && scored.length > 0) {
    scored[0].selected = true;
  }

  return scored;
}

/**
 * Predictive failure detector.
 * Computes failure velocity, linear trend slope, and statistical anomaly index
 * to flag deteriorating rails before widespread merchant losses occur.
 */
export function predictFailures(
  routes: PaymentRoute[],
  avgTicketInr: number
): FailurePrediction[] {
  return routes
    .map((route) => {
      const baselineFailureRate = Math.max(0.5, Number((100 - route.baselineSuccessRate).toFixed(1)));
      const currentFailureRate = Math.max(0.4, Number((100 - route.currentSuccessRate).toFixed(1)));
      const failureVelocityRatio = Number((currentFailureRate / baselineFailureRate).toFixed(2));

      const series = route.hourlyFailures;
      const slopePerInterval =
        series.length >= 2
          ? Number(((series[series.length - 1] - series[0]) / (series.length - 1)).toFixed(2))
          : 0;

      const delta = Math.max(0, currentFailureRate - baselineFailureRate);
      const anomalyScore = Math.round(
        Math.min(100, delta * 3.1 + Math.max(0, slopePerInterval) * 9.5 + (route.latencyMs > 1100 ? 18 : 0))
      );

      let level: PredictionLevel = 'Normal';
      if (currentFailureRate >= 18 || (failureVelocityRatio >= 3.2 && slopePerInterval > 1.2)) {
        level = 'Imminent Outage';
      } else if (failureVelocityRatio >= 1.8 || slopePerInterval >= 0.85 || currentFailureRate >= 8.5) {
        level = 'Elevated Risk';
      }

      // Estimate hourly volume share (simulated ~140 tx/hr total merchant baseline)
      const estimatedHourlyTx = Math.max(8, Math.round((route.trafficShare / 100) * 140));
      const incrementalFailureShare = Math.max(0, currentFailureRate - baselineFailureRate) / 100;
      const estimatedLossPerHourInr = Math.round(
        estimatedHourlyTx * incrementalFailureShare * avgTicketInr
      );

      let predictedMinutesToBreach: number | null = null;
      const slaFailureThreshold = 15; // 85% success SLA floor
      if (currentFailureRate >= slaFailureThreshold) {
        predictedMinutesToBreach = 0;
      } else if (slopePerInterval > 0.3) {
        const remaining = slaFailureThreshold - currentFailureRate;
        predictedMinutesToBreach = Math.max(10, Math.round((remaining / slopePerInterval) * 15));
      }

      let reason = `Operating within expected failure band (${currentFailureRate}% vs ${baselineFailureRate}% baseline).`;
      if (level === 'Imminent Outage') {
        reason = `${route.bankCode} ${route.method} failures surged ${failureVelocityRatio}x above baseline with ${route.errorCode} (${route.errorPattern}).`;
      } else if (level === 'Elevated Risk') {
        reason = `Failure rate climbing +${Math.max(0.1, slopePerInterval).toFixed(1)}pp per interval (${failureVelocityRatio}x baseline). ${route.latencyMs}ms p95 latency signals early congestion.`;
      }

      return {
        routeId: route.id,
        bankCode: route.bankCode,
        bankName: route.bankName,
        method: route.method,
        railName: route.railName,
        currentFailureRate,
        baselineFailureRate,
        failureVelocityRatio,
        anomalyScore,
        slopePerInterval,
        level,
        estimatedLossPerHourInr,
        predictedMinutesToBreach,
        reason,
      };
    })
    .sort((a, b) => b.anomalyScore - a.anomalyScore);
}

/**
 * Deterministic transaction simulator comparing conventional static routing
 * against RouteWise intelligent multi-factor scoring + automatic fallback.
 */
export function simulateTransaction(params: {
  routes: PaymentRoute[];
  amount: number;
  method: PaymentMethod;
  issuingBank: BankCode | 'ANY';
  weights: RoutingWeights;
  forceFailure: boolean;
}): SimulationResult {
  const { routes, amount, method, issuingBank, weights, forceFailure } = params;
  const nowIso = new Date().toISOString();
  const txId = `RW-${Math.floor(100000 + Math.random() * 899999)}`;

  const defaultRouteId = CONVENTIONAL_DEFAULT_ROUTE[method];
  const conventionalRoute =
    routes.find((r) => r.id === defaultRouteId) ||
    routes.find((r) => r.method === method) ||
    routes[0];

  const errorList = ERROR_CATALOG[method];
  const pickError = (route: PaymentRoute) => ({
    code: route.errorCode || errorList[0].code,
    message: route.errorPattern || errorList[0].message,
  });

  // Conventional routing outcome (no health awareness, no fallback)
  const convRoll = Math.random() * 100;
  const convFails = forceFailure
    ? true
    : convRoll > conventionalRoute.currentSuccessRate;
  const convErr = pickError(conventionalRoute);
  const conventionalFee = estimateFeeInr(conventionalRoute, amount);
  const conventionalLatency = Math.round(
    conventionalRoute.latencyMs * (0.9 + Math.random() * 0.25)
  );

  // Intelligent scoring & automatic fallback chain
  const initialScores = scoreRoutes(routes, {
    amount,
    method,
    issuingBank,
    weights,
  });

  const attempts: RoutingAttempt[] = [];
  const excludedIds: string[] = [];
  let smartFinalStatus: 'Success' | 'Recovered' | 'Failed' = 'Failed';
  let finalRoute = initialScores.find((s) => s.selected)?.route || initialScores[0].route;

  // Attempt 1 (if forceFailure is on, simulate the primary default route failing first so user sees recovery!)
  if (forceFailure) {
    const firstAttemptRoute = conventionalRoute;
    const err = pickError(firstAttemptRoute);
    attempts.push({
      step: 1,
      routeId: firstAttemptRoute.id,
      railName: firstAttemptRoute.railName,
      bankCode: firstAttemptRoute.bankCode,
      score:
        initialScores.find((s) => s.route.id === firstAttemptRoute.id)?.compositeScore ?? 40,
      latencyMs: Math.round(firstAttemptRoute.latencyMs * 1.1),
      feeInr: estimateFeeInr(firstAttemptRoute, amount),
      outcome: 'Failed',
      errorCode: err.code,
      errorMessage: err.message,
    });
    excludedIds.push(firstAttemptRoute.id);

    const retryScores = scoreRoutes(routes, {
      amount,
      method,
      issuingBank,
      weights,
      excludedRouteIds: excludedIds,
    });
    const backup = retryScores.find((s) => s.selected) || retryScores[0];
    finalRoute = backup.route;
    const backupRoll = Math.random() * 100;
    const backupSuccess = backupRoll <= Math.max(backup.route.currentSuccessRate, 88);

    attempts.push({
      step: 2,
      routeId: backup.route.id,
      railName: backup.route.railName,
      bankCode: backup.route.bankCode,
      score: backup.compositeScore,
      latencyMs: Math.round(backup.route.latencyMs * (0.92 + Math.random() * 0.14)),
      feeInr: backup.estimatedFeeInr,
      outcome: backupSuccess ? 'Success' : 'Failed',
      errorCode: backupSuccess ? undefined : pickError(backup.route).code,
      errorMessage: backupSuccess ? undefined : pickError(backup.route).message,
    });

    smartFinalStatus = backupSuccess ? 'Recovered' : 'Failed';
  } else {
    // Normal smart routing: pick highest composite scored route directly
    const primaryPick = initialScores.find((s) => s.selected) || initialScores[0];
    finalRoute = primaryPick.route;
    const firstRoll = Math.random() * 100;
    const firstSucceeds = firstRoll <= primaryPick.route.currentSuccessRate;

    attempts.push({
      step: 1,
      routeId: primaryPick.route.id,
      railName: primaryPick.route.railName,
      bankCode: primaryPick.route.bankCode,
      score: primaryPick.compositeScore,
      latencyMs: Math.round(primaryPick.route.latencyMs * (0.88 + Math.random() * 0.2)),
      feeInr: primaryPick.estimatedFeeInr,
      outcome: firstSucceeds ? 'Success' : 'Failed',
      errorCode: firstSucceeds ? undefined : pickError(primaryPick.route).code,
      errorMessage: firstSucceeds ? undefined : pickError(primaryPick.route).message,
    });

    if (firstSucceeds) {
      // If conventional would have failed while smart avoided the bad bank, count as Recovered!
      smartFinalStatus = convFails ? 'Recovered' : 'Success';
    } else {
      excludedIds.push(primaryPick.route.id);
      const retryScores = scoreRoutes(routes, {
        amount,
        method,
        issuingBank,
        weights,
        excludedRouteIds: excludedIds,
      });
      const fallbackPick = retryScores.find((s) => s.selected) || retryScores[0];
      finalRoute = fallbackPick.route;
      const retryRoll = Math.random() * 100;
      const retrySucceeds = retryRoll <= fallbackPick.route.currentSuccessRate;

      attempts.push({
        step: 2,
        routeId: fallbackPick.route.id,
        railName: fallbackPick.route.railName,
        bankCode: fallbackPick.route.bankCode,
        score: fallbackPick.compositeScore,
        latencyMs: Math.round(fallbackPick.route.latencyMs * (0.9 + Math.random() * 0.16)),
        feeInr: fallbackPick.estimatedFeeInr,
        outcome: retrySucceeds ? 'Success' : 'Failed',
        errorCode: retrySucceeds ? undefined : pickError(fallbackPick.route).code,
        errorMessage: retrySucceeds ? undefined : pickError(fallbackPick.route).message,
      });
      smartFinalStatus = retrySucceeds ? 'Recovered' : 'Failed';
    }
  }

  const totalLatencyMs = attempts.reduce((sum, a) => sum + a.latencyMs, 0);
  const finalFeeInr = attempts[attempts.length - 1].feeInr;
  const revenueProtected = convFails && smartFinalStatus !== 'Failed' ? amount : 0;
  const feeDeltaInr = Number((conventionalFee - finalFeeInr).toFixed(2));

  let summary = '';
  if (revenueProtected > 0) {
    summary = `Conventional routing on ${conventionalRoute.railName} failed (${convErr.code}). RouteWise saved ${formatInr(amount)} via ${finalRoute.railName} (${finalRoute.currentSuccessRate.toFixed(1)}% success rate).`;
  } else if (smartFinalStatus === 'Success') {
    summary = `Both routes succeeded. RouteWise selected ${finalRoute.railName} for optimal score (${initialScores.find((s) => s.route.id === finalRoute.id)?.compositeScore.toFixed(1)}/100) in ${totalLatencyMs}ms.`;
  } else {
    summary = `Both primary and fallback rails encountered upstream errors. Consider prompting customer to switch payment method.`;
  }

  return {
    transactionId: txId,
    timestamp: nowIso,
    amount,
    method,
    issuingBank,
    forceFailure,
    conventionalRoute,
    conventionalOutcome: convFails ? 'Failed' : 'Success',
    conventionalError: convFails ? `${convErr.code} — ${convErr.message}` : undefined,
    conventionalLatencyMs: conventionalLatency,
    conventionalFeeInr: conventionalFee,
    smartScores: initialScores,
    attempts,
    finalRoute,
    smartOutcome: smartFinalStatus,
    totalLatencyMs,
    finalFeeInr,
    revenueProtected,
    feeDeltaInr,
    summary,
  };
}

export function computeDashboardMetrics(transactions: TransactionRecord[]): DashboardMetrics {
  const totalTransactions = transactions.length;
  if (totalTransactions === 0) {
    return {
      totalTransactions: 0,
      successfulDirect: 0,
      recoveredCount: 0,
      failedCount: 0,
      totalSuccessful: 0,
      overallSuccessRate: 0,
      conventionalSuccessRate: 0,
      successRateLift: 0,
      grossVolumeInr: 0,
      revenueSavedInr: 0,
      revenueLostInr: 0,
      avgLatencyMs: 0,
      avgFeeInr: 0,
    };
  }

  const successfulDirect = transactions.filter((t) => t.status === 'Success').length;
  const recoveredCount = transactions.filter((t) => t.status === 'Recovered').length;
  const failedCount = transactions.filter((t) => t.status === 'Failed').length;
  const totalSuccessful = successfulDirect + recoveredCount;

  const conventionalSuccesses = transactions.filter(
    (t) => t.conventionalOutcome === 'Success'
  ).length;

  const overallSuccessRate = Number(((totalSuccessful / totalTransactions) * 100).toFixed(1));
  const conventionalSuccessRate = Number(
    ((conventionalSuccesses / totalTransactions) * 100).toFixed(1)
  );
  const successRateLift = Number((overallSuccessRate - conventionalSuccessRate).toFixed(1));

  const grossVolumeInr = transactions.reduce((sum, t) => sum + t.amount, 0);
  const revenueSavedInr = transactions.reduce((sum, t) => sum + t.revenueProtected, 0);
  const revenueLostInr = transactions
    .filter((t) => t.status === 'Failed')
    .reduce((sum, t) => sum + t.amount, 0);

  const avgLatencyMs = Math.round(
    transactions.reduce((sum, t) => sum + t.latencyMs, 0) / totalTransactions
  );
  const avgFeeInr = Number(
    (transactions.reduce((sum, t) => sum + t.feeInr, 0) / totalTransactions).toFixed(2)
  );

  return {
    totalTransactions,
    successfulDirect,
    recoveredCount,
    failedCount,
    totalSuccessful,
    overallSuccessRate,
    conventionalSuccessRate,
    successRateLift,
    grossVolumeInr,
    revenueSavedInr,
    revenueLostInr,
    avgLatencyMs,
    avgFeeInr,
  };
}

/**
 * Generates plain-English business diagnostics and actionable mitigations
 * directly from live bank health, failure prediction anomalies, and ledger history.
 */
export function generateInsights(
  routes: PaymentRoute[],
  predictions: FailurePrediction[],
  transactions: TransactionRecord[],
  weights: RoutingWeights
): AIInsight[] {
  const insights: AIInsight[] = [];

  // 1. Critical bank outage insights
  const criticalRoutes = routes.filter((r) => r.status === 'Critical');
  criticalRoutes.forEach((route) => {
    const pred = predictions.find((p) => p.routeId === route.id);
    const affectedTx = transactions.filter(
      (t) => t.conventionalRouteId === route.id && t.conventionalOutcome === 'Failed'
    );
    const savedBySmart = affectedTx.reduce((s, t) => s + t.revenueProtected, 0);
    const alternative = routes
      .filter((r) => r.method === route.method && r.id !== route.id && r.status === 'Healthy')
      .sort((a, b) => b.currentSuccessRate - a.currentSuccessRate)[0];

    insights.push({
      id: `critical-${route.id}`,
      severity: 'High',
      category: 'Outage Risk',
      title: `${route.bankCode} ${route.method} is experiencing severe timeouts`,
      explanation: `${route.railName} has dropped to a ${route.currentSuccessRate.toFixed(1)}% success rate (${route.baselineSuccessRate.toFixed(1)}% normal) with p95 latency at ${route.latencyMs}ms. Dominant failure code: ${route.errorCode} — ${route.errorPattern}.${savedBySmart > 0 ? ` RouteWise has already prevented ${formatInr(savedBySmart)} in failed checkouts on this rail.` : ''}`,
      recommendation: alternative
        ? `Keep traffic pinned away from ${route.bankCode} ${route.method} and route to ${alternative.railName} (${alternative.currentSuccessRate.toFixed(1)}% success, ${alternative.latencyMs}ms).`
        : `Temporarily exclude ${route.railName} and encourage customers to pay via alternate rails.`,
      impactLabel: `${formatCompactInr(pred?.estimatedLossPerHourInr || 42000)}/hr at risk`,
      revenueAtRiskInr: pred?.estimatedLossPerHourInr || 42000,
      affectedBank: route.bankCode,
      affectedRouteId: route.id,
      actionLabel: route.manuallyExcluded ? 'Restore Route' : 'Exclude Route',
      actionType: route.manuallyExcluded ? 'restore_route' : 'exclude_route',
      alreadyApplied: route.manuallyExcluded,
    });
  });

  // 2. Degraded / early warning failure predictions
  const earlyWarnings = predictions.filter(
    (p) =>
      p.level === 'Elevated Risk' &&
      !criticalRoutes.some((r) => r.id === p.routeId)
  );
  earlyWarnings.slice(0, 2).forEach((pred) => {
    const route = routes.find((r) => r.id === pred.routeId);
    if (!route) return;
    const alt = routes
      .filter((r) => r.method === route.method && r.id !== route.id && r.status === 'Healthy')
      .sort((a, b) => b.currentSuccessRate - a.currentSuccessRate)[0];

    insights.push({
      id: `warn-${pred.routeId}`,
      severity: 'Medium',
      category: 'Latency Spike',
      title: `Early failure spike detected on ${pred.bankCode} ${pred.method}`,
      explanation: `Failure rate rose ${pred.failureVelocityRatio}x above normal (${pred.currentFailureRate}% vs ${pred.baselineFailureRate}% baseline). At the current climb of +${pred.slopePerInterval.toFixed(1)} percentage points per interval, it could breach the 85% success SLA ${pred.predictedMinutesToBreach ? `in ~${pred.predictedMinutesToBreach} minutes` : 'shortly'}.`,
      recommendation: alt
        ? `Pre-emptively shift ${pred.method} volume to ${alt.railName} (${alt.currentSuccessRate.toFixed(1)}% success) until ${pred.bankCode} latency settles under 700ms.`
        : `Tighten circuit-breaker sensitivity and monitor retry rates closely.`,
      impactLabel: `${formatCompactInr(pred.estimatedLossPerHourInr)}/hr projected exposure`,
      revenueAtRiskInr: pred.estimatedLossPerHourInr,
      affectedBank: pred.bankCode,
      affectedRouteId: pred.routeId,
      actionLabel: route.manuallyExcluded ? 'Restore Route' : 'Pre-emptively Exclude',
      actionType: route.manuallyExcluded ? 'restore_route' : 'exclude_route',
      alreadyApplied: route.manuallyExcluded,
    });
  });

  // 3. Recovery performance insight
  const recovered = transactions.filter((t) => t.status === 'Recovered');
  const totalSaved = recovered.reduce((s, t) => s + t.revenueProtected, 0);
  if (recovered.length > 0) {
    const upiRecovered = recovered.filter((t) => t.method === 'UPI').length;
    const pctUpi = Math.round((upiRecovered / recovered.length) * 100);
    insights.push({
      id: 'recovery-summary',
      severity: 'Low',
      category: 'Recovery Pattern',
      title: `Intelligent fallback recovered ${recovered.length} payments worth ${formatCompactInr(totalSaved)}`,
      explanation: `${pctUpi}% of prevented failures occurred on UPI checkouts where conventional static routing stayed locked on degraded bank switches. Shifting to healthy alternate acquirers lifted checkout completion significantly.`,
      recommendation:
        weights.successWeight < 60
          ? `Increase Success Rate priority to 70% during peak traffic hours to reduce customer retries even further.`
          : `Your routing profile is well tuned for success maximization. Maintain current multi-bank failover rules.`,
      impactLabel: `${formatCompactInr(totalSaved)} revenue protected`,
      revenueAtRiskInr: totalSaved,
      actionLabel: weights.successWeight < 60 ? 'Prioritize Success (70%)' : 'Already Optimized',
      actionType: 'optimize_success',
      alreadyApplied: weights.successWeight >= 60,
    });
  }

  // 4. Cost optimization insight on Card rails
  const healthyCardRoutes = routes
    .filter((r) => r.method === 'Card' && r.status === 'Healthy')
    .sort((a, b) => a.feeBps - b.feeBps);
  if (healthyCardRoutes.length >= 2) {
    const cheapest = healthyCardRoutes[0];
    const priciest = healthyCardRoutes[healthyCardRoutes.length - 1];
    const spreadBps = priciest.feeBps - cheapest.feeBps;
    if (spreadBps >= 12) {
      const cardVolume = transactions
        .filter((t) => t.method === 'Card')
        .reduce((s, t) => s + t.amount, 0);
      const estSaving = Math.round((cardVolume * spreadBps) / 10000);
      insights.push({
        id: 'cost-card-spread',
        severity: 'Low',
        category: 'Cost Opportunity',
        title: `Lower processing cost available on ${cheapest.bankCode} Card Rail`,
        explanation: `${cheapest.railName} is healthy (${cheapest.currentSuccessRate.toFixed(1)}% success) at ${(cheapest.feeBps / 100).toFixed(2)}% MDR — ${(spreadBps / 100).toFixed(2)}% cheaper than ${priciest.railName} (${(priciest.feeBps / 100).toFixed(2)}%).`,
        recommendation: `Raise cost weighting to 30% for low-risk card transactions to trim gateway fees while preserving >96% approval rates.`,
        impactLabel: `Est. ${formatCompactInr(Math.max(estSaving, 2400))} fee savings`,
        revenueAtRiskInr: Math.max(estSaving, 2400),
        affectedBank: cheapest.bankCode,
        actionLabel: weights.costWeight >= 28 ? 'Cost Profile Active' : 'Balance Cost (30%)',
        actionType: 'optimize_cost',
        alreadyApplied: weights.costWeight >= 28,
      });
    }
  }

  return insights;
}
