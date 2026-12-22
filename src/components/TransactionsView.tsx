import { useMemo, useState } from 'react';
import { ArrowUpDown, Download, Search } from 'lucide-react';
import {
  BankCode,
  PaymentMethod,
  TransactionRecord,
  TransactionStatus,
} from '../types/routewise';
import { BANK_LIST, METHOD_LIST, formatInr } from '../lib/routingEngine';
import { TxStatusLabel } from './StatusText';

interface TransactionsViewProps {
  transactions: TransactionRecord[];
  onSelectTransaction: (tx: TransactionRecord) => void;
}

type SortKey = 'timestamp' | 'amount' | 'latencyMs';

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function TransactionsView({
  transactions,
  onSelectTransaction,
}: TransactionsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<TransactionStatus | 'All'>('All');
  const [methodFilter, setMethodFilter] = useState<PaymentMethod | 'All'>('All');
  const [bankFilter, setBankFilter] = useState<BankCode | 'All'>('All');
  const [sortKey, setSortKey] = useState<SortKey>('timestamp');
  const [sortAsc, setSortAsc] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (statusFilter !== 'All' && tx.status !== statusFilter) return false;
        if (methodFilter !== 'All' && tx.method !== methodFilter) return false;
        if (bankFilter !== 'All' && tx.selectedBank !== bankFilter && tx.issuingBank !== bankFilter) {
          return false;
        }
        if (!q) return true;
        return (
          tx.id.toLowerCase().includes(q) ||
          tx.customerName.toLowerCase().includes(q) ||
          tx.selectedRail.toLowerCase().includes(q) ||
          tx.maskedInstrument.toLowerCase().includes(q) ||
          tx.category.toLowerCase().includes(q) ||
          (tx.errorCode || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        let diff = 0;
        if (sortKey === 'timestamp') {
          diff = a.timestamp.localeCompare(b.timestamp);
        } else if (sortKey === 'amount') {
          diff = a.amount - b.amount;
        } else {
          diff = a.latencyMs - b.latencyMs;
        }
        return sortAsc ? diff : -diff;
      });
  }, [transactions, searchQuery, statusFilter, methodFilter, bankFilter, sortKey, sortAsc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Transaction ID',
      'Timestamp',
      'Customer',
      'Category',
      'Method',
      'Issuing Bank',
      'Conventional Route',
      'Conventional Outcome',
      'Smart Route',
      'Status',
      'Amount (INR)',
      'Revenue Protected (INR)',
      'Latency (ms)',
      'Fee (INR)',
      'Error Code',
    ];
    const rows = filtered.map((t) => [
      t.id,
      t.timestamp,
      `"${t.customerName}"`,
      `"${t.category}"`,
      t.method,
      t.issuingBank,
      t.conventionalBank,
      t.conventionalOutcome,
      `"${t.selectedRail}"`,
      t.status,
      t.amount,
      t.revenueProtected,
      t.latencyMs,
      t.feeInr,
      t.errorCode || '',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `routewise-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const filteredProtected = filtered.reduce((s, t) => s + t.revenueProtected, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-navy-900">
            Transaction History
          </h2>
          <p className="mt-1 text-sm text-slate-600 tabular-nums">
            Showing {filtered.length} of {transactions.length} simulated payments · {formatInr(filteredProtected)} protected in current view
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-navy-900 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          <Download className="h-4 w-4 text-slate-500" aria-hidden="true" />
          Export CSV
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search ID, customer, rail, VPA, or error code..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm text-navy-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 bg-slate-100 rounded-lg">
            {(['All', 'Success', 'Recovered', 'Failed'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === status
                    ? 'bg-white text-navy-900 shadow-sm'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                {status}
              </button>
            ))}
          </div>

          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as PaymentMethod | 'All')}
            aria-label="Filter by payment method"
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-navy-900 focus:outline-none focus:border-blue-600"
          >
            <option value="All">All methods</option>
            {METHOD_LIST.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            value={bankFilter}
            onChange={(e) => setBankFilter(e.target.value as BankCode | 'All')}
            aria-label="Filter by bank"
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-navy-900 focus:outline-none focus:border-blue-600"
          >
            <option value="All">All banks</option>
            {BANK_LIST.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-navy-900">
              No transactions match your filters
            </p>
            <p className="text-xs text-slate-500">
              Clear your search term or choose a broader payment method and status filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('All');
                setMethodFilter('All');
                setBankFilter('All');
              }}
              className="mt-2 px-3 py-1.5 rounded-md border border-slate-200 text-xs font-medium text-navy-900 hover:bg-slate-50"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-5">
                    <button
                      type="button"
                      onClick={() => toggleSort('timestamp')}
                      className="inline-flex items-center gap-1 hover:text-navy-900"
                    >
                      ID & Time
                      <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4">Method</th>
                  <th className="py-2.5 px-4">Routed rail</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('latencyMs')}
                      className="inline-flex items-center gap-1 hover:text-navy-900"
                    >
                      Latency
                      <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('amount')}
                      className="inline-flex items-center gap-1 hover:text-navy-900"
                    >
                      Amount
                      <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="py-2.5 px-5 text-right">Protected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((tx) => (
                  <tr
                    key={tx.id}
                    onClick={() => onSelectTransaction(tx)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-5 whitespace-nowrap">
                      <p className="font-mono text-xs font-medium text-navy-900 tabular-nums">
                        {tx.id}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {formatShortTime(tx.timestamp)}
                      </p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-medium text-navy-900">{tx.customerName}</p>
                      <p className="text-xs text-slate-500 font-mono">
                        {tx.maskedInstrument}
                      </p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="text-navy-900">{tx.method}</p>
                      <p className="text-xs text-slate-500">{tx.category}</p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="text-navy-900">{tx.selectedRail}</p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        Score {tx.routeScore.toFixed(1)}
                        {tx.fallbackUsed ? ' · Fallback' : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <TxStatusLabel status={tx.status} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      {tx.latencyMs} ms
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-navy-900 whitespace-nowrap">
                      {formatInr(tx.amount)}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums whitespace-nowrap">
                      {tx.revenueProtected > 0 ? (
                        <span className="font-medium text-indigo-700">
                          {formatInr(tx.revenueProtected)}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
