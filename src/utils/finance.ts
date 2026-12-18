import type { CreditEntry, CreditStatus, Repayment, SaleRecord, ExpenseRecord } from '../types';

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(baseDate: string, days: number): string {
  const [y, m, d] = baseDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatDateShort(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '—';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function daysFromToday(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(y, (m || 1) - 1, d || 1);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function daysOverdue(dueDate: string): number {
  const diff = daysFromToday(dueDate);
  return diff < 0 ? Math.abs(diff) : 0;
}

export function isEligibleForLateFee(credit: CreditEntry): boolean {
  if (credit.status === 'paid' || credit.remainingBalance <= 0) return false;
  if (credit.lateFeeApplied || credit.lateFeeAmount <= 0) return false;
  const overdue = daysOverdue(credit.dueDate);
  return overdue > credit.gracePeriodDays;
}

export function computeCreditStatus(
  totalAmount: number,
  initialPayment: number,
  amountRepaid: number,
  lateFeeApplied: boolean,
  lateFeeAmount: number,
  dueDate: string
): { principalBalance: number; remainingBalance: number; status: CreditStatus } {
  const principalBalance = Math.max(0, roundMoney(totalAmount - initialPayment));
  const fee = lateFeeApplied ? lateFeeAmount : 0;
  const remainingBalance = Math.max(0, roundMoney(principalBalance + fee - amountRepaid));

  let status: CreditStatus = 'active';
  if (remainingBalance <= 0.001) {
    status = 'paid';
  } else if (daysOverdue(dueDate) > 0) {
    status = 'overdue';
  } else if (amountRepaid > 0) {
    status = 'partially_paid';
  }
  return { principalBalance, remainingBalance: status === 'paid' ? 0 : remainingBalance, status };
}

export function roundMoney(val: number): number {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

export function safeIdSegment(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

/**
 * Produces a deterministic uniqueness key so duplicate repayment submissions
 * with the same credit, reference number (or amount+date+method) are rejected by Firestore.
 */
export function buildRepaymentDedupeKey(params: {
  creditId: string;
  amount: number;
  paymentDate: string;
  paymentMethod: string;
  referenceNo: string;
}): string {
  const ref = safeIdSegment(params.referenceNo);
  const creditShort = safeIdSegment(params.creditId).slice(0, 24);
  if (ref) {
    return `rk_${creditShort}_${ref}`.slice(0, 120);
  }
  const amtPaise = Math.round(params.amount * 100);
  const dateKey = params.paymentDate.replace(/-/g, '');
  const methodKey = safeIdSegment(params.paymentMethod).slice(0, 12);
  return `rk_${creditShort}_${dateKey}_${amtPaise}_${methodKey}`.slice(0, 120);
}

export function generateReceiptNumber(paymentDate: string, seqHint?: string): string {
  const year = paymentDate.slice(0, 4) || new Date().getFullYear().toString();
  const suffix = (seqHint || Math.random().toString(36).slice(2, 7)).toUpperCase().slice(0, 6);
  return `RCPT-${year}-${suffix}`;
}

export function computeEffectiveCreditTotals(credits: CreditEntry[]) {
  const totalCreditGiven = credits.reduce((s, c) => s + c.principalBalance, 0);
  const totalLateFees = credits.reduce((s, c) => s + (c.lateFeeApplied ? c.lateFeeAmount : 0), 0);
  const totalRepaid = credits.reduce((s, c) => s + c.amountRepaid, 0);
  const outstandingBalance = credits.reduce((s, c) => s + c.remainingBalance, 0);
  const overdueCredits = credits.filter((c) => c.remainingBalance > 0 && daysOverdue(c.dueDate) > 0);
  const upcomingCredits = credits.filter((c) => {
    const d = daysFromToday(c.dueDate);
    return c.remainingBalance > 0 && d >= 0 && d <= 7;
  });

  return {
    totalCreditGiven: roundMoney(totalCreditGiven),
    totalLateFees: roundMoney(totalLateFees),
    totalRepaid: roundMoney(totalRepaid),
    outstandingBalance: roundMoney(outstandingBalance),
    overdueCredits,
    overdueAmount: roundMoney(overdueCredits.reduce((s, c) => s + c.remainingBalance, 0)),
    upcomingCredits,
    upcomingAmount: roundMoney(upcomingCredits.reduce((s, c) => s + c.remainingBalance, 0)),
  };
}

export function filterByPeriod<T>(
  items: T[],
  getDate: (item: T) => string,
  period: 'daily' | 'weekly' | 'monthly',
  referenceDate: string = todayISO()
): T[] {
  const [ry, rm, rd] = referenceDate.split('-').map(Number);
  const ref = new Date(ry, (rm || 1) - 1, rd || 1);
  return items.filter((item) => {
    const dStr = getDate(item);
    if (!dStr || !/^\d{4}-\d{2}-\d{2}$/.test(dStr)) return false;
    if (period === 'daily') {
      return dStr === referenceDate;
    }
    const [iy, im, id] = dStr.split('-').map(Number);
    const dt = new Date(iy, (im || 1) - 1, id || 1);
    const diffDays = Math.floor((ref.getTime() - dt.getTime()) / (1000 * 60 * 60 * 24));
    if (period === 'weekly') {
      return diffDays >= 0 && diffDays <= 6;
    }
    return iy === ry && im === rm;
  });
}

export function computeReportSummary(params: {
  sales: SaleRecord[];
  expenses: ExpenseRecord[];
  repayments: Repayment[];
  credits: CreditEntry[];
  period: 'daily' | 'weekly' | 'monthly';
}) {
  const periodSales = filterByPeriod(params.sales, (s) => s.saleDate, params.period);
  const periodExpenses = filterByPeriod(params.expenses, (e) => e.expenseDate, params.period);
  const verifiedRepayments = params.repayments.filter((r) => r.status === 'verified');
  const periodRepayments = filterByPeriod(verifiedRepayments, (r) => r.paymentDate, params.period);

  const cashSales = roundMoney(
    periodSales.filter((s) => s.saleType === 'cash').reduce((sum, s) => sum + s.amount, 0)
  );
  const creditSales = roundMoney(
    periodSales.filter((s) => s.saleType === 'credit').reduce((sum, s) => sum + s.amount, 0)
  );
  const repaymentsReceived = roundMoney(periodRepayments.reduce((sum, r) => sum + r.amount, 0));
  const totalRevenue = roundMoney(cashSales + creditSales);
  const cashReceived = roundMoney(cashSales + repaymentsReceived);
  const totalExpenses = roundMoney(periodExpenses.reduce((sum, e) => sum + e.amount, 0));
  const profit = roundMoney(totalRevenue - totalExpenses);
  const outstandingCredit = roundMoney(params.credits.reduce((sum, c) => sum + c.remainingBalance, 0));

  return {
    cashSales,
    creditSales,
    totalRevenue,
    repaymentsReceived,
    cashReceived,
    totalExpenses,
    profit,
    outstandingCredit,
    saleCount: periodSales.length,
    expenseCount: periodExpenses.length,
    repaymentCount: periodRepayments.length,
  };
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (value: string | number) => {
    const str = String(value ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadReceiptHTML(repayment: Repayment, credit?: CreditEntry): void {
  const safe = (s: string) =>
    s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch));
  const methodLabels: Record<string, string> = {
    upi: 'UPI',
    cash: 'Cash',
    bank_transfer: 'Bank Transfer',
    card: 'Card',
    other: 'Other',
  };
  const statusLabels: Record<string, string> = {
    verified: 'Verified & Confirmed',
    pending_verification: 'Pending Vendor Verification',
    rejected: 'Rejected',
  };
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Receipt ${safe(repayment.receiptNumber)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; padding: 32px; }
  .sheet { max-width: 560px; margin: 0 auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 28px; }
  h1 { margin: 0 0 4px; font-size: 20px; color: #1d4ed8; }
  .muted { color: #64748b; font-size: 13px; margin: 0; }
  .amount { font-size: 28px; font-weight: 700; margin: 20px 0 4px; font-variant-numeric: tabular-nums; }
  table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 14px; }
  td { padding: 10px 0; border-bottom: 1px solid #e2e8f0; }
  td.label { color: #64748b; }
  td.val { text-align: right; font-weight: 500; }
  .foot { margin-top: 24px; font-size: 12px; color: #64748b; }
</style>
</head>
<body>
  <div class="sheet">
    <h1>Payment Receipt</h1>
    <p class="muted">${safe(repayment.vendorShopName)} · Receipt ${safe(repayment.receiptNumber)}</p>
    <div class="amount">${safe(formatINR(repayment.amount))}</div>
    <p class="muted">Status: ${safe(statusLabels[repayment.status] || repayment.status)}</p>
    <table>
      <tr><td class="label">Customer</td><td class="val">${safe(repayment.customerName)}</td></tr>
      <tr><td class="label">Payment Date</td><td class="val">${safe(formatDateShort(repayment.paymentDate))}</td></tr>
      <tr><td class="label">Method</td><td class="val">${safe(methodLabels[repayment.paymentMethod] || repayment.paymentMethod)}</td></tr>
      <tr><td class="label">Reference No.</td><td class="val">${safe(repayment.referenceNo || '—')}</td></tr>
      <tr><td class="label">Submitted By</td><td class="val">${safe(repayment.submittedBy === 'vendor' ? 'Vendor' : 'Customer')}</td></tr>
      ${credit ? `<tr><td class="label">Credit Purchase</td><td class="val">${safe(credit.items)}</td></tr>` : ''}
      ${credit ? `<tr><td class="label">Remaining Balance</td><td class="val">${safe(formatINR(credit.remainingBalance))}</td></tr>` : ''}
      ${repayment.notes ? `<tr><td class="label">Notes</td><td class="val">${safe(repayment.notes)}</td></tr>` : ''}
    </table>
    <p class="foot">Issued via Microloan and Repayment Tracker for Small Vendors. Keep this receipt for your records.</p>
  </div>
</body>
</html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeIdSegment(repayment.receiptNumber) || 'receipt'}.html`;
  link.click();
  URL.revokeObjectURL(url);
}
