import { AlertTriangle, CheckCircle2, XCircle, RotateCcw } from 'lucide-react';
import { HealthStatus, PredictionLevel, TransactionStatus } from '../types/routewise';

export function HealthLabel({ status }: { status: HealthStatus }) {
  if (status === 'Healthy') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Healthy
      </span>
    );
  }
  if (status === 'Degraded') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Degraded
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 whitespace-nowrap">
      <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Critical
    </span>
  );
}

export function TxStatusLabel({ status }: { status: TransactionStatus }) {
  if (status === 'Success') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Success
      </span>
    );
  }
  if (status === 'Recovered') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 whitespace-nowrap">
        <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Recovered
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 whitespace-nowrap">
      <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Failed
    </span>
  );
}

export function PredictionLabel({ level }: { level: PredictionLevel }) {
  if (level === 'Imminent Outage') {
    return (
      <span className="text-xs font-semibold text-rose-700 whitespace-nowrap">
        Imminent outage
      </span>
    );
  }
  if (level === 'Elevated Risk') {
    return (
      <span className="text-xs font-semibold text-amber-700 whitespace-nowrap">
        Elevated risk
      </span>
    );
  }
  return (
    <span className="text-xs font-medium text-emerald-700 whitespace-nowrap">
      Normal baseline
    </span>
  );
}
