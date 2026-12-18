import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Store,
  CreditCard,
  CalendarClock,
  Send,
  AlertCircle,
  History,
  Bell,
  LogOut,
  ArrowLeftRight,
  Menu,
  X,
  Download,
  Printer,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';
import { collection, doc, getDoc, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import {
  PAYMENT_METHODS,
  type CreditEntry,
  type NotificationItem,
  type PaymentMethod,
  type Repayment,
  type VendorProfile,
} from '../../types';
import {
  markNotificationRead,
  submitCustomerRepaymentConfirmation,
} from '../../services/dataService';
import {
  computeEffectiveCreditTotals,
  daysFromToday,
  daysOverdue,
  downloadReceiptHTML,
  formatDateShort,
  formatINR,
  todayISO,
} from '../../utils/finance';
import { EmptyState, Field, Modal, StatCard, StatusLabel, ToastBanner } from '../ui/Primitives';

type CustomerTab =
  | 'overview'
  | 'vendors'
  | 'credits'
  | 'schedule'
  | 'pay'
  | 'late-fees'
  | 'history'
  | 'notifications';

const NAV_ITEMS: { id: CustomerTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'vendors', label: 'My Vendors', icon: Store },
  { id: 'credits', label: 'My Credit', icon: CreditCard },
  { id: 'schedule', label: 'Repayment Schedule', icon: CalendarClock },
  { id: 'pay', label: 'Submit Payment', icon: Send },
  { id: 'late-fees', label: 'Late Fee Details', icon: AlertCircle },
  { id: 'history', label: 'Payment History', icon: History },
  { id: 'notifications', label: 'Notifications', icon: Bell },
];

export function CustomerDashboard({
  userUid,
  userEmail,
  userName,
  onSwitchPortal,
  onSignOut,
}: {
  userUid: string;
  userEmail: string;
  userName: string;
  onSwitchPortal: () => void;
  onSignOut: () => void;
}) {
  const emailLower = userEmail.trim().toLowerCase();
  const [tab, setTab] = useState<CustomerTab>('overview');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [credits, setCredits] = useState<CreditEntry[]>([]);
  const [repayments, setRepayments] = useState<Repayment[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [vendorProfiles, setVendorProfiles] = useState<Record<string, VendorProfile>>({});

  // Submit payment form state
  const [selectedCreditId, setSelectedCreditId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('upi');
  const [payRef, setPayRef] = useState('');
  const [payDate, setPayDate] = useState(todayISO());
  const [payNotes, setPayNotes] = useState('');

  // Receipt preview modal
  const [receiptPreview, setReceiptPreview] = useState<Repayment | null>(null);

  useEffect(() => {
    const unsubs = [
      onSnapshot(
        query(collection(db, 'credits'), where('customerEmail', '==', emailLower), limit(100)),
        (snap) =>
          setCredits(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<CreditEntry, 'id'>) }))
              .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
          ),
        (err) => handleFirestoreError(err, OperationType.LIST, 'credits')
      ),
      onSnapshot(
        query(collection(db, 'repayments'), where('customerEmail', '==', emailLower), limit(100)),
        (snap) =>
          setRepayments(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<Repayment, 'id'>) }))
              .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
          ),
        (err) => handleFirestoreError(err, OperationType.LIST, 'repayments')
      ),
      onSnapshot(
        query(
          collection(db, 'notifications'),
          where('recipientRole', '==', 'customer'),
          where('recipientEmail', '==', emailLower),
          limit(50)
        ),
        (snap) =>
          setNotifications(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationItem, 'id'>) }))
              .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
          ),
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      ),
    ];
    return () => unsubs.forEach((u) => u());
  }, [emailLower]);

  // Fetch participating vendor shop info individually by vendorId (respects no-list vendor rule)
  const vendorIdsKey = useMemo(
    () => Array.from(new Set(credits.map((c) => c.vendorId))).sort().join(','),
    [credits]
  );

  useEffect(() => {
    if (!vendorIdsKey) return;
    const ids = vendorIdsKey.split(',').filter(Boolean);
    let cancelled = false;
    (async () => {
      const next: Record<string, VendorProfile> = {};
      await Promise.all(
        ids.map(async (vid) => {
          try {
            const snap = await getDoc(doc(db, 'vendors', vid));
            if (snap.exists()) {
              next[vid] = snap.data() as VendorProfile;
            }
          } catch {
            // Skip unreachable vendor profile safely
          }
        })
      );
      if (!cancelled) setVendorProfiles(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [vendorIdsKey]);

  const openCredits = useMemo(() => credits.filter((c) => c.remainingBalance > 0), [credits]);

  useEffect(() => {
    if (!selectedCreditId && openCredits.length > 0) {
      setSelectedCreditId(openCredits[0].id);
      setPayAmount(String(openCredits[0].remainingBalance));
    }
  }, [openCredits, selectedCreditId]);

  const totals = useMemo(() => computeEffectiveCreditTotals(credits), [credits]);
  const unreadCount = notifications.filter((n) => !n.read).length;
  const pendingSubmissions = repayments.filter((r) => r.status === 'pending_verification');

  const vendorSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        vendorId: string;
        shopName: string;
        totalPurchase: number;
        totalInitial: number;
        totalRepaid: number;
        remaining: number;
        creditCount: number;
      }
    >();
    credits.forEach((c) => {
      const existing = map.get(c.vendorId) || {
        vendorId: c.vendorId,
        shopName: c.vendorShopName,
        totalPurchase: 0,
        totalInitial: 0,
        totalRepaid: 0,
        remaining: 0,
        creditCount: 0,
      };
      existing.totalPurchase += c.totalAmount;
      existing.totalInitial += c.initialPayment;
      existing.totalRepaid += c.amountRepaid;
      existing.remaining += c.remainingBalance;
      existing.creditCount += 1;
      map.set(c.vendorId, existing);
    });
    return Array.from(map.values());
  }, [credits]);

  const lateFeeCredits = useMemo(
    () => credits.filter((c) => c.lateFeeApplied || (c.remainingBalance > 0 && c.lateFeeAmount > 0)),
    [credits]
  );

  const showToast = (type: 'success' | 'error' | 'info', message: string) => {
    setToast({ type, message });
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const credit = openCredits.find((c) => c.id === selectedCreditId);
    if (!credit) {
      showToast('error', 'Please select an active credit balance to pay.');
      return;
    }
    setBusy(true);
    try {
      await submitCustomerRepaymentConfirmation({
        customerUid: userUid,
        customerEmail: emailLower,
        credit,
        amount: Number(payAmount),
        paymentMethod: payMethod,
        referenceNo: payRef,
        paymentDate: payDate,
        notes: payNotes,
        existingRepayments: repayments,
      });
      setPayRef('');
      setPayNotes('');
      showToast('success', 'Payment confirmation submitted! Your balance will update once the vendor verifies it.');
      setTab('history');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not submit payment.');
    } finally {
      setBusy(false);
    }
  };

  const currentLabel = NAV_ITEMS.find((i) => i.id === tab)?.label || 'Overview';
  const selectedCredit = openCredits.find((c) => c.id === selectedCreditId);

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="px-5 py-5 border-b border-slate-100">
        <div className="font-display font-bold text-base text-blue-800 truncate">{userName}</div>
        <div className="text-xs text-slate-500 mt-0.5 truncate">Customer Portal</div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          const badge =
            item.id === 'notifications' && unreadCount > 0
              ? unreadCount
              : item.id === 'late-fees' && totals.overdueCredits.length > 0
              ? totals.overdueCredits.length
              : 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setMobileMenu(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                active ? 'bg-blue-50 text-blue-800' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </span>
              {badge > 0 ? <span className="text-xs font-mono tabular-nums font-semibold text-blue-700">{badge}</span> : null}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-100 space-y-1">
        <button
          type="button"
          onClick={onSwitchPortal}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-emerald-700 hover:bg-emerald-50 transition-colors whitespace-nowrap"
        >
          <ArrowLeftRight className="w-4 h-4 shrink-0" />
          Vendor Dashboard
        </button>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">{SidebarContent}</aside>

      {mobileMenu ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full bg-white shadow-xl">{SidebarContent}</div>
          <button
            type="button"
            aria-label="Close navigation"
            className="flex-1 bg-slate-900/40"
            onClick={() => setMobileMenu(false)}
          />
        </div>
      ) : null}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Toggle menu"
              onClick={() => setMobileMenu((v) => !v)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              {mobileMenu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="text-sm font-medium text-slate-500 truncate">
              <span className="hidden sm:inline">Customer / </span>
              <span className="text-slate-900 font-semibold">{currentLabel}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={openCredits.length === 0}
            onClick={() => setTab('pay')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            Submit Payment
          </button>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

          {tab === 'overview' ? (
            <div className="space-y-6">
              {credits.length === 0 ? (
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-6">
                  <h2 className="text-sm font-semibold text-blue-950">No credit accounts linked to {emailLower} yet</h2>
                  <p className="text-xs text-blue-800 mt-1 max-w-2xl">
                    Ask your participating shop vendor to register your email (<span className="font-mono">{emailLower}</span>) when issuing credit. To preview both portals right away, switch to the Vendor Dashboard and load Sample Data.
                  </p>
                  <button
                    type="button"
                    onClick={onSwitchPortal}
                    className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                  >
                    Open Vendor Dashboard
                  </button>
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                  label="Total Outstanding Credit"
                  value={formatINR(totals.outstandingBalance)}
                  meta={`Across ${vendorSummaries.length} vendor${vendorSummaries.length === 1 ? '' : 's'}`}
                  tone="blue"
                />
                <StatCard
                  label="Total Amount Repaid"
                  value={formatINR(totals.totalRepaid)}
                  meta={pendingSubmissions.length > 0 ? `${pendingSubmissions.length} pending verification` : 'Verified repayments'}
                  tone="green"
                />
                <StatCard
                  label="Upcoming Payments (7d)"
                  value={formatINR(totals.upcomingAmount)}
                  meta={`${totals.upcomingCredits.length} due within 7 days`}
                />
                <StatCard
                  label="Overdue Payments"
                  value={formatINR(totals.overdueAmount)}
                  meta={`${totals.overdueCredits.length} overdue account${totals.overdueCredits.length === 1 ? '' : 's'}`}
                  tone={totals.overdueCredits.length > 0 ? 'red' : 'green'}
                />
              </div>

              {vendorSummaries.length > 0 ? (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
                    <h2 className="text-sm font-semibold text-slate-900">Credit vs Repaid by Vendor</h2>
                    <p className="text-xs text-slate-500 mb-4">Your private balances across participating shops</p>
                    <div className="h-60">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={vendorSummaries}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                          <XAxis dataKey="shopName" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                          <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${v}`} />
                          <Tooltip formatter={(v: unknown) => formatINR(Number(v))} />
                          <Legend wrapperStyle={{ fontSize: 12 }} />
                          <Bar dataKey="remaining" name="Remaining" fill="#1d4ed8" radius={[6, 6, 0, 0]} maxBarSize={44} />
                          <Bar dataKey="totalRepaid" name="Repaid" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={44} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <h2 className="text-sm font-semibold text-slate-900 mb-3">Next Due Payments</h2>
                    <div className="space-y-3">
                      {openCredits.slice(0, 4).map((c) => {
                        const diff = daysFromToday(c.dueDate);
                        return (
                          <div key={c.id} className="pb-3 border-b border-slate-100 last:border-b-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-medium text-slate-900 truncate">{c.vendorShopName}</span>
                              <span className="font-mono tabular-nums text-xs font-semibold text-blue-700 shrink-0">
                                {formatINR(c.remainingBalance)}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              Due {formatDateShort(c.dueDate)} ·{' '}
                              <span className={diff < 0 ? 'text-red-700 font-medium' : 'text-slate-600'}>
                                {diff < 0 ? `${Math.abs(diff)}d overdue` : diff === 0 ? 'Due today' : `In ${diff}d`}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                      {openCredits.length === 0 ? (
                        <p className="text-xs text-slate-500 py-6 text-center">All credit balances are settled.</p>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === 'vendors' ? (
            vendorSummaries.length === 0 ? (
              <EmptyState icon={Store} title="No participating vendors yet" description="Shops that record credit under your verified email will appear here." />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {vendorSummaries.map((v) => {
                  const prof = vendorProfiles[v.vendorId];
                  return (
                    <div key={v.vendorId} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
                      <div>
                        <div className="text-xs font-medium text-blue-700">{prof?.category || 'Participating Shop'}</div>
                        <h3 className="text-base font-semibold text-slate-900 mt-0.5">{v.shopName}</h3>
                        <p className="text-xs text-slate-500 mt-1">
                          {prof?.address || 'Address not provided'} · {prof?.phone || 'No phone listed'}
                        </p>
                        <div className="grid grid-cols-3 gap-3 mt-4 pt-4 border-t border-slate-100 text-xs">
                          <div>
                            <div className="text-slate-500">Purchases</div>
                            <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">{v.creditCount}</div>
                          </div>
                          <div>
                            <div className="text-slate-500">Repaid</div>
                            <div className="font-mono tabular-nums font-semibold text-emerald-700 mt-0.5">{formatINR(v.totalRepaid)}</div>
                          </div>
                          <div>
                            <div className="text-slate-500">Balance Due</div>
                            <div className="font-mono tabular-nums font-semibold text-blue-700 mt-0.5">{formatINR(v.remaining)}</div>
                          </div>
                        </div>
                      </div>
                      {prof ? (
                        <p className="text-xs text-slate-500 mt-4 pt-3 border-t border-slate-100">
                          {prof.lateFeeEnabled
                            ? `Late fee policy: One-time ${formatINR(prof.lateFeeAmount)} after ${prof.gracePeriodDays}-day grace period.`
                            : 'Late fee policy: None charged.'}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )
          ) : null}

          {tab === 'credits' ? (
            credits.length === 0 ? (
              <EmptyState icon={CreditCard} title="No credit purchases found" description="When a shop issues credit using your email, full purchase and balance breakdowns appear here." />
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="text-left px-4 py-3">Vendor / Items</th>
                      <th className="text-right px-4 py-3">Original Bill</th>
                      <th className="text-right px-4 py-3">Initial Paid</th>
                      <th className="text-right px-4 py-3">Late Fee</th>
                      <th className="text-right px-4 py-3">Amount Repaid</th>
                      <th className="text-right px-4 py-3">Remaining</th>
                      <th className="text-left px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {credits.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 max-w-[260px]">
                          <div className="font-medium text-slate-900">{c.vendorShopName}</div>
                          <div className="text-xs text-slate-500 truncate">{c.items}</div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatINR(c.totalAmount)}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">{formatINR(c.initialPayment)}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-red-700">
                          {c.lateFeeApplied ? formatINR(c.lateFeeAmount) : '₹0'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">{formatINR(c.amountRepaid)}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-blue-700">{formatINR(c.remainingBalance)}</td>
                        <td className="px-4 py-3">
                          <StatusLabel status={c.remainingBalance > 0 && daysOverdue(c.dueDate) > 0 ? 'overdue' : c.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : null}

          {tab === 'schedule' ? (
            credits.length === 0 ? (
              <EmptyState icon={CalendarClock} title="No repayment schedule yet" description="Your upcoming due dates and frequencies will show here once credit is issued." />
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="text-left px-4 py-3">Vendor</th>
                      <th className="text-left px-4 py-3">Due Date</th>
                      <th className="text-left px-4 py-3">Frequency</th>
                      <th className="text-right px-4 py-3">Amount Due</th>
                      <th className="text-left px-4 py-3">Timeline</th>
                      <th className="text-right px-4 py-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {credits.map((c) => {
                      const diff = daysFromToday(c.dueDate);
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900">{c.vendorShopName}</div>
                            <div className="text-xs text-slate-500 truncate max-w-[200px]">{c.items}</div>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">{formatDateShort(c.dueDate)}</td>
                          <td className="px-4 py-3 text-xs capitalize text-slate-600">{c.repaymentFrequency}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-blue-700">
                            {formatINR(c.remainingBalance)}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {c.remainingBalance <= 0 ? (
                              <span className="text-emerald-700 font-medium">Completed</span>
                            ) : diff < 0 ? (
                              <span className="text-red-700 font-medium">{Math.abs(diff)} days overdue</span>
                            ) : diff === 0 ? (
                              <span className="text-amber-700 font-medium">Due today</span>
                            ) : (
                              <span className="text-slate-600">Due in {diff} days</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {c.remainingBalance > 0 ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCreditId(c.id);
                                  setPayAmount(String(c.remainingBalance));
                                  setTab('pay');
                                }}
                                className="px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-lg whitespace-nowrap"
                              >
                                Pay Now
                              </button>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : null}

          {tab === 'pay' ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-xl">
              <h2 className="text-base font-semibold text-slate-900">Submit Payment Confirmation</h2>
              <p className="text-xs text-slate-500 mt-1">
                Submit your payment details below. The vendor must verify the payment before your remaining balance updates.
              </p>

              {openCredits.length === 0 ? (
                <p className="text-sm text-slate-600 py-8 text-center">You have no outstanding credit balances to pay.</p>
              ) : (
                <form className="space-y-4 mt-5" onSubmit={handlePaymentSubmit}>
                  <Field label="Select Credit Account" required>
                    <select
                      required
                      value={selectedCreditId}
                      onChange={(e) => {
                        setSelectedCreditId(e.target.value);
                        const found = openCredits.find((c) => c.id === e.target.value);
                        if (found) setPayAmount(String(found.remainingBalance));
                      }}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {openCredits.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.vendorShopName} — {formatINR(c.remainingBalance)} due ({c.items.slice(0, 28)})
                        </option>
                      ))}
                    </select>
                  </Field>

                  {selectedCredit ? (
                    <div className="bg-blue-50/70 border border-blue-200 rounded-lg px-3.5 py-2.5 text-xs flex items-center justify-between">
                      <span className="text-blue-900">Current remaining balance</span>
                      <span className="font-mono tabular-nums font-semibold text-blue-900">
                        {formatINR(selectedCredit.remainingBalance)}
                      </span>
                    </div>
                  ) : null}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Amount Paid (₹)" required>
                      <input
                        required
                        type="number"
                        min="1"
                        max={selectedCredit?.remainingBalance}
                        step="0.01"
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </Field>
                    <Field label="Payment Date" required>
                      <input
                        required
                        type="date"
                        value={payDate}
                        onChange={(e) => setPayDate(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </Field>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Payment Method" required>
                      <select
                        value={payMethod}
                        onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Transaction / Ref No." required={payMethod !== 'cash'} hint="Used to prevent duplicate submissions">
                      <input
                        required={payMethod !== 'cash'}
                        maxLength={80}
                        value={payRef}
                        onChange={(e) => setPayRef(e.target.value)}
                        placeholder="e.g. UPI Ref 412398..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </Field>
                  </div>

                  <Field label="Notes (optional)">
                    <input
                      maxLength={250}
                      value={payNotes}
                      onChange={(e) => setPayNotes(e.target.value)}
                      placeholder="Any helpful note for the shop owner"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </Field>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
                  >
                    {busy ? 'Submitting...' : 'Submit for Vendor Verification'}
                  </button>
                </form>
              )}
            </div>
          ) : null}

          {tab === 'late-fees' ? (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <h2 className="text-base font-semibold text-slate-900">Late Fee Transparency &amp; Breakdown</h2>
                <p className="text-xs text-slate-600 mt-1">
                  Any agreed one-time late fee is shown separately from your purchase amount along with the exact grace period and calculation. Fees apply only where disclosed in advance and permitted by law.
                </p>
              </div>

              {lateFeeCredits.length === 0 ? (
                <EmptyState icon={AlertCircle} title="No late fee policies apply" description="None of your active credits carry a late fee." />
              ) : (
                <div className="space-y-4">
                  {lateFeeCredits.map((c) => {
                    const overdue = daysOverdue(c.dueDate);
                    return (
                      <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="text-sm font-semibold text-slate-900">{c.vendorShopName}</div>
                            <div className="text-xs text-slate-500 mt-0.5">{c.items}</div>
                          </div>
                          <div className="text-right font-mono tabular-nums">
                            <div className={`text-sm font-semibold ${c.lateFeeApplied ? 'text-red-700' : 'text-slate-700'}`}>
                              {c.lateFeeApplied ? `Applied: ${formatINR(c.lateFeeAmount)}` : `Disclosed: ${formatINR(c.lateFeeAmount)}`}
                            </div>
                            <div className="text-xs text-slate-500">Grace period: {c.gracePeriodDays} days</div>
                          </div>
                        </div>
                        <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                          <div>
                            <span className="font-medium text-slate-800">Status: </span>
                            {c.lateFeeApplied
                              ? c.lateFeeReason
                              : overdue === 0
                              ? `Not overdue yet (due ${formatDateShort(c.dueDate)}). No late fee charged.`
                              : overdue <= c.gracePeriodDays
                              ? `${overdue} day(s) past due — still inside the ${c.gracePeriodDays}-day grace period. No fee applied.`
                              : `${overdue} days past due (grace period ended). One-time ${formatINR(c.lateFeeAmount)} fee may be applied by the vendor.`}
                          </div>
                          <div>
                            <span className="font-medium text-slate-800">Policy Disclosure: </span>
                            {c.lateFeePolicySnapshot}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          {tab === 'history' ? (
            repayments.length === 0 ? (
              <EmptyState icon={History} title="No payment history yet" description="Your submitted and verified repayments with downloadable receipts will appear here." />
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="text-left px-4 py-3">Receipt</th>
                      <th className="text-left px-4 py-3">Vendor</th>
                      <th className="text-left px-4 py-3">Date / Method</th>
                      <th className="text-right px-4 py-3">Amount</th>
                      <th className="text-left px-4 py-3">Status</th>
                      <th className="text-right px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {repayments.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 text-xs font-mono text-slate-700">
                          <div>{r.receiptNumber}</div>
                          {r.referenceNo ? <div className="text-slate-400">Ref: {r.referenceNo}</div> : null}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">{r.vendorShopName}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          <div>{formatDateShort(r.paymentDate)}</div>
                          <div className="uppercase">{r.paymentMethod.replace('_', ' ')}</div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-blue-700">
                          {formatINR(r.amount)}
                        </td>
                        <td className="px-4 py-3">
                          <StatusLabel status={r.status} />
                          {r.rejectionReason ? <div className="text-xs text-red-600 mt-0.5 max-w-[180px] truncate">{r.rejectionReason}</div> : null}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => setReceiptPreview(r)}
                            className="text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadReceiptHTML(r, credits.find((c) => c.id === r.creditId))}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Receipt
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : null}

          {tab === 'notifications' ? (
            notifications.length === 0 ? (
              <EmptyState icon={Bell} title="No notifications yet" description="Repayment reminders, late fee notices, and payment confirmation alerts will appear here." />
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`px-5 py-4 flex items-start justify-between gap-4 ${n.read ? 'bg-white' : 'bg-blue-50/40'}`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900">{n.title}</div>
                      <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                    </div>
                    {!n.read ? (
                      <button
                        type="button"
                        onClick={() => markNotificationRead(n.id)}
                        className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0"
                      >
                        Mark read
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400 shrink-0">Read</span>
                    )}
                  </div>
                ))}
              </div>
            )
          ) : null}
        </main>
      </div>

      {/* Receipt Preview Modal */}
      <Modal
        open={Boolean(receiptPreview)}
        onClose={() => setReceiptPreview(null)}
        title="Payment Receipt"
        subtitle={receiptPreview ? `${receiptPreview.vendorShopName} · ${receiptPreview.receiptNumber}` : ''}
      >
        {receiptPreview ? (
          <div className="space-y-4">
            <div className="text-center py-3 border-b border-slate-200">
              <div className="text-3xl font-bold font-mono tabular-nums text-blue-700">
                {formatINR(receiptPreview.amount)}
              </div>
              <div className="mt-1">
                <StatusLabel status={receiptPreview.status} />
              </div>
            </div>
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="flex justify-between py-2">
                <dt className="text-slate-500">Vendor</dt>
                <dd className="font-medium text-slate-900">{receiptPreview.vendorShopName}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-500">Payment Date</dt>
                <dd className="font-medium text-slate-900">{formatDateShort(receiptPreview.paymentDate)}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-500">Method</dt>
                <dd className="font-medium text-slate-900 uppercase">{receiptPreview.paymentMethod.replace('_', ' ')}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-500">Reference No.</dt>
                <dd className="font-mono text-slate-900">{receiptPreview.referenceNo || '—'}</dd>
              </div>
              {receiptPreview.notes ? (
                <div className="flex justify-between py-2 gap-4">
                  <dt className="text-slate-500">Notes</dt>
                  <dd className="text-slate-800 text-right">{receiptPreview.notes}</dd>
                </div>
              ) : null}
            </dl>
            <div className="flex justify-end gap-2 pt-3 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadReceiptHTML(receiptPreview, credits.find((c) => c.id === receiptPreview.creditId))
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
              >
                <Download className="w-3.5 h-3.5" />
                Download Receipt
              </button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
