import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Cell,
} from 'recharts';
import { Download, ArrowRight, Plus, Database } from 'lucide-react';
import type { CreditEntry, ExpenseRecord, Repayment, SaleRecord, VendorProfile } from '../../types';
import { EXPENSE_CATEGORIES } from '../../types';
import {
  computeEffectiveCreditTotals,
  computeReportSummary,
  daysFromToday,
  daysOverdue,
  downloadCSV,
  formatDateShort,
  formatINR,
  todayISO,
} from '../../utils/finance';
import { StatCard, StatusLabel } from '../ui/Primitives';

export function VendorOverviewSection({
  vendor,
  credits,
  repayments,
  sales,
  expenses,
  onNavigate,
  onRecordCredit,
  onSeedSample,
  seeding,
}: {
  vendor: VendorProfile;
  credits: CreditEntry[];
  repayments: Repayment[];
  sales: SaleRecord[];
  expenses: ExpenseRecord[];
  onNavigate: (tab: string) => void;
  onRecordCredit: () => void;
  onSeedSample: () => void;
  seeding: boolean;
}) {
  const creditTotals = useMemo(() => computeEffectiveCreditTotals(credits), [credits]);
  const today = todayISO();
  const dailySummary = useMemo(
    () => computeReportSummary({ sales, expenses, repayments, credits, period: 'daily' }),
    [sales, expenses, repayments, credits]
  );
  const monthlySummary = useMemo(
    () => computeReportSummary({ sales, expenses, repayments, credits, period: 'monthly' }),
    [sales, expenses, repayments, credits]
  );
  const pendingCount = useMemo(
    () => repayments.filter((r) => r.status === 'pending_verification').length,
    [repayments]
  );

  const chartData = useMemo(
    () => [
      { name: 'Cash Sales', amount: monthlySummary.cashSales, fill: '#15803d' },
      { name: 'Credit Sales', amount: monthlySummary.creditSales, fill: '#059669' },
      { name: 'Repayments', amount: monthlySummary.repaymentsReceived, fill: '#10b981' },
      { name: 'Expenses', amount: monthlySummary.totalExpenses, fill: '#d97706' },
      { name: 'Profit', amount: Math.max(0, monthlySummary.profit), fill: monthlySummary.profit >= 0 ? '#166534' : '#dc2626' },
    ],
    [monthlySummary]
  );

  const hasNoData = credits.length === 0 && sales.length === 0 && expenses.length === 0;

  return (
    <div className="space-y-6">
      {hasNoData && !vendor.demoSeeded ? (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-emerald-950">Start with realistic shop records</h2>
            <p className="text-xs text-emerald-800 mt-1">
              Load sample customers, credits (including an overdue ₹10 late-fee example), a verified repayment, daily cash sales, and an expense entry — or add your own right away.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={seeding}
              onClick={onSeedSample}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-emerald-800 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100/60 transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              {seeding ? 'Loading...' : 'Load Sample Data'}
            </button>
            <button
              type="button"
              onClick={onRecordCredit}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Record Credit
            </button>
          </div>
        </div>
      ) : null}

      {/* Top KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Credit Given"
          value={formatINR(creditTotals.totalCreditGiven)}
          meta={`${credits.length} credit record${credits.length === 1 ? '' : 's'}`}
        />
        <StatCard
          label="Repayments Collected"
          value={formatINR(creditTotals.totalRepaid)}
          meta={pendingCount > 0 ? `${pendingCount} awaiting verification` : 'All submissions processed'}
          tone="green"
        />
        <StatCard
          label="Outstanding Balance"
          value={formatINR(creditTotals.outstandingBalance)}
          meta={creditTotals.totalLateFees > 0 ? `Includes ${formatINR(creditTotals.totalLateFees)} late fees` : 'No late fees applied'}
          tone={creditTotals.overdueCredits.length > 0 ? 'amber' : 'neutral'}
        />
        <StatCard
          label="Overdue Payments"
          value={formatINR(creditTotals.overdueAmount)}
          meta={`${creditTotals.overdueCredits.length} overdue · ${creditTotals.upcomingCredits.length} due within 7d`}
          tone={creditTotals.overdueCredits.length > 0 ? 'red' : 'green'}
        />
      </div>

      {/* Second KPI Row: Today & Monthly Snapshot */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label={`Today's Sales (${formatDateShort(today)})`}
          value={formatINR(dailySummary.totalRevenue)}
          meta={`Cash ${formatINR(dailySummary.cashSales)} · Credit ${formatINR(dailySummary.creditSales)}`}
        />
        <StatCard
          label="Monthly Expenses"
          value={formatINR(monthlySummary.totalExpenses)}
          meta={`${monthlySummary.expenseCount} expense entr${monthlySummary.expenseCount === 1 ? 'y' : 'ies'}`}
        />
        <StatCard
          label="Monthly Profit"
          value={formatINR(monthlySummary.profit)}
          meta="Total revenue minus expenses"
          tone={monthlySummary.profit >= 0 ? 'green' : 'red'}
        />
        <StatCard
          label="Upcoming Repayments (7d)"
          value={formatINR(creditTotals.upcomingAmount)}
          meta={`${creditTotals.upcomingCredits.length} installment${creditTotals.upcomingCredits.length === 1 ? '' : 's'} due soon`}
        />
      </div>

      {/* Chart + Action Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">This Month Financial Summary</h2>
              <p className="text-xs text-slate-500">Cash sales, credit sales, repayments, expenses, and net profit</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-900 whitespace-nowrap"
            >
              Full Report
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `₹${v}`}
                />
                <Tooltip
                  formatter={(value: unknown) => [formatINR(Number(value)), 'Amount']}
                  contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                />
                <Bar dataKey="amount" radius={[6, 6, 0, 0]} maxBarSize={52}>
                  {chartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Action Queue</h2>
            <button
              type="button"
              onClick={() => onNavigate('repayments')}
              className="text-xs font-medium text-emerald-700 hover:text-emerald-900 whitespace-nowrap"
            >
              Repayments
            </button>
          </div>
          <div className="space-y-3 flex-1">
            {pendingCount > 0 ? (
              <button
                type="button"
                onClick={() => onNavigate('repayments')}
                className="w-full text-left p-3 rounded-lg border border-amber-200 bg-amber-50/70 hover:bg-amber-50 transition-colors"
              >
                <div className="text-xs font-semibold text-amber-900">{pendingCount} payment(s) need verification</div>
                <div className="text-xs text-amber-800 mt-0.5">Verify customer submissions before updating credit balances.</div>
              </button>
            ) : null}

            {creditTotals.overdueCredits.slice(0, 3).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onNavigate('credits')}
                className="w-full text-left py-2.5 border-b border-slate-100 last:border-b-0 hover:bg-slate-50 rounded-md px-1 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-900 truncate">{c.customerName}</span>
                  <span className="text-xs font-mono tabular-nums font-semibold text-red-700 shrink-0">
                    {formatINR(c.remainingBalance)}
                  </span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Overdue by {daysOverdue(c.dueDate)}d · Due {formatDateShort(c.dueDate)}
                </div>
              </button>
            ))}

            {creditTotals.upcomingCredits.slice(0, 2).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onNavigate('credits')}
                className="w-full text-left py-2.5 border-b border-slate-100 last:border-b-0 hover:bg-slate-50 rounded-md px-1 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-900 truncate">{c.customerName}</span>
                  <span className="text-xs font-mono tabular-nums font-semibold text-emerald-700 shrink-0">
                    {formatINR(c.remainingBalance)}
                  </span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Due in {daysFromToday(c.dueDate)}d · <StatusLabel status={c.status} />
                </div>
              </button>
            ))}

            {pendingCount === 0 && creditTotals.overdueCredits.length === 0 && creditTotals.upcomingCredits.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No urgent dues or pending payment verifications right now.
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export function VendorReportsSection({
  vendor,
  sales,
  expenses,
  repayments,
  credits,
}: {
  vendor: VendorProfile;
  sales: SaleRecord[];
  expenses: ExpenseRecord[];
  repayments: Repayment[];
  credits: CreditEntry[];
}) {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('monthly');

  const summary = useMemo(
    () => computeReportSummary({ sales, expenses, repayments, credits, period }),
    [sales, expenses, repayments, credits, period]
  );

  const expenseByCategory = useMemo(() => {
    const map = new Map<string, number>();
    EXPENSE_CATEGORIES.forEach((c) => map.set(c.value, 0));
    expenses.forEach((e) => {
      map.set(e.category, (map.get(e.category) || 0) + e.amount);
    });
    return EXPENSE_CATEGORIES.map((c) => ({
      name: c.label.replace(' Purchases', ''),
      amount: map.get(c.value) || 0,
    })).filter((r) => r.amount > 0);
  }, [expenses]);

  const compareData = [
    { name: 'Cash Sales', value: summary.cashSales, fill: '#15803d' },
    { name: 'Credit Sales', value: summary.creditSales, fill: '#0d9488' },
    { name: 'Repayments', value: summary.repaymentsReceived, fill: '#10b981' },
    { name: 'Expenses', value: summary.totalExpenses, fill: '#d97706' },
  ];

  const handleExport = () => {
    downloadCSV(
      `${vendor.shopName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${period}-report.csv`,
      ['Metric', 'Period', 'Amount (INR)'],
      [
        ['Total Revenue (Cash + Credit Sales)', period, summary.totalRevenue],
        ['Cash Sales', period, summary.cashSales],
        ['Credit Sales', period, summary.creditSales],
        ['Repayments Collected (Verified)', period, summary.repaymentsReceived],
        ['Total Cash Received (Cash Sales + Repayments)', period, summary.cashReceived],
        ['Total Expenses', period, summary.totalExpenses],
        ['Net Profit (Revenue - Expenses)', period, summary.profit],
        ['Total Outstanding Credit (All Time)', 'current', summary.outstandingCredit],
      ]
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['daily', 'weekly', 'monthly'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors whitespace-nowrap ${
                period === p ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-emerald-800 bg-white border border-emerald-200 rounded-lg hover:bg-emerald-50 transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV Report
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Revenue" value={formatINR(summary.totalRevenue)} meta={`${summary.saleCount} sale entries`} />
        <StatCard label="Cash Received" value={formatINR(summary.cashReceived)} meta={`Cash sales + verified repayments`} tone="green" />
        <StatCard label="Total Expenses" value={formatINR(summary.totalExpenses)} meta={`${summary.expenseCount} expense entries`} tone="amber" />
        <StatCard
          label="Net Profit"
          value={formatINR(summary.profit)}
          meta="Revenue minus expenses"
          tone={summary.profit >= 0 ? 'green' : 'red'}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-1">Breakdown ({period})</h3>
          <p className="text-xs text-slate-500 mb-4">Cash sales, credit sales, repayments collected, and expenses</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={compareData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${v}`} />
                <Tooltip formatter={(v: unknown) => [formatINR(Number(v)), 'Amount']} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={48}>
                  {compareData.map((d, i) => (
                    <Cell key={i} fill={d.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-1">Statement Summary</h3>
          <p className="text-xs text-slate-500 mb-4">Detailed financial lines for {vendor.shopName}</p>
          <dl className="divide-y divide-slate-100 text-sm">
            {[
              ['Cash Sales', formatINR(summary.cashSales)],
              ['Credit Sales', formatINR(summary.creditSales)],
              ['Total Revenue', formatINR(summary.totalRevenue)],
              ['Verified Repayments Collected', formatINR(summary.repaymentsReceived)],
              ['Total Cash Inflow', formatINR(summary.cashReceived)],
              ['Business Expenses', formatINR(summary.totalExpenses)],
              ['Outstanding Credit (Current)', formatINR(summary.outstandingCredit)],
              ['Net Profit (Revenue − Expenses)', formatINR(summary.profit)],
            ].map(([label, val]) => (
              <div key={label} className="flex items-center justify-between py-2.5">
                <dt className="text-slate-600">{label}</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900">{val}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {expenseByCategory.length > 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-1">All-Time Expenses by Category</h3>
          <p className="text-xs text-slate-500 mb-4">See where shop operating costs go</p>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={expenseByCategory} layout="vertical" margin={{ left: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `₹${v}`} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 12, fill: '#334155' }} width={110} axisLine={false} tickLine={false} />
                <Tooltip formatter={(v: unknown) => [formatINR(Number(v)), 'Spent']} />
                <Bar dataKey="amount" fill="#15803d" radius={[0, 6, 6, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : null}
    </div>
  );
}
