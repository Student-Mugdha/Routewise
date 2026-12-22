import { PaymentRoute, RoutingWeights, TransactionRecord } from '../types/routewise';
import {
  DEFAULT_WEIGHTS,
  createInitialRoutes,
  createInitialTransactions,
} from '../data/demoData';

const STORAGE_KEY = 'routewise_mvp_state_v1';

export interface PersistedState {
  routes: PaymentRoute[];
  transactions: TransactionRecord[];
  weights: RoutingWeights;
  savedAt: string;
}

export function loadPersistedState(): PersistedState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (
        Array.isArray(parsed.routes) &&
        parsed.routes.length > 0 &&
        Array.isArray(parsed.transactions) &&
        parsed.weights
      ) {
        return {
          routes: parsed.routes,
          transactions: parsed.transactions,
          weights: parsed.weights,
          savedAt: parsed.savedAt || new Date().toISOString(),
        };
      }
    }
  } catch {
    // Fallback cleanly to fresh seeded demo state
  }

  const routes = createInitialRoutes();
  const transactions = createInitialTransactions(routes);
  return {
    routes,
    transactions,
    weights: DEFAULT_WEIGHTS,
    savedAt: new Date().toISOString(),
  };
}

export function savePersistedState(state: Omit<PersistedState, 'savedAt'>): void {
  try {
    const payload: PersistedState = {
      ...state,
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota issues
  }
}

export function resetPersistedState(): PersistedState {
  const routes = createInitialRoutes();
  const transactions = createInitialTransactions(routes);
  const fresh: PersistedState = {
    routes,
    transactions,
    weights: DEFAULT_WEIGHTS,
    savedAt: new Date().toISOString(),
  };
  savePersistedState(fresh);
  return fresh;
}
