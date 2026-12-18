import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  CreditCard,
  HandCoins,
  ClockAlert,
  TrendingUp,
  Wallet,
  BarChart3,
  Bell,
  Plus,
  Search,
  LogOut,
  ArrowLeftRight,
  Menu,
  X,
  Trash2,
  Pencil,
  Check,
  Ban,
  Download,
  RefreshCw,
} from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import {
  EXPENSE_CATEGORIES,
  type CreditEntry,
  type CustomerRecord,
  type ExpenseRecord,
  type NotificationItem,
  type Repayment,
  type SaleRecord,
  type VendorProfile,
} from '../../types';
import {
  addCustomer,
  addExpense,
  addSale,
  applyLateFeeToCredit,
  deleteCustomer,
  deleteExpense,
  deleteSale,
  generateDueReminders,
  markNotificationRead,
  recordCreditPurchase,
  recordVendorRepayment,
  rejectPendingRepayment,
  seedVendorSampleData,
  updateCustomer,
  updateVendorLateFeePolicy,
  verifyPendingRepayment,
} from '../../services/dataService';
import {
  daysOverdue,
  downloadReceiptHTML,
  formatDateShort,
  formatINR,
  isEligibleForLateFee,
} from '../../utils/finance';
import { EmptyState, Field, Modal, StatCard, StatusLabel, ToastBanner } from '../ui/Primitives';
import { VendorOverviewSection, VendorReportsSection } from './VendorOverviewReports';
import {
  CreditFormModal,
  CustomerFormModal,
  CustomerHistoryModal,
  ExpenseFormModal,
  SaleFormModal,
  VendorRepaymentModal,
} from './VendorModals';

type VendorTab =
  | 'overview'
  | 'customers'
  | 'credits'
  | 'repayments'
  | 'late-fees'
  | 'sales'
  | 'expenses'
  | 'reports'
  | 'notifications';

const NAV_ITEMS: { id: VendorTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'credits', label: 'Credit Ledger', icon: CreditCard },
  { id: 'repayments', label: 'Repayments', icon: HandCoins },
  { id: 'late-fees', label: 'Late Fees', icon: ClockAlert },
  { id: 'sales', label: 'Sales', icon: TrendingUp },
  { id: 'expenses', label: 'Expenses', icon: Wallet },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'notifications', label: 'Notifications', icon: Bell },
];

export function VendorDashboard({
  vendor,
  userEmail,
  onVendorUpdated,
  onSwitchPortal,
  onSignOut,
}: {
  vendor: VendorProfile;
  userEmail: string;
  onVendorUpdated: (updated: VendorProfile) => void;
  onSwitchPortal: () => void;
  onSignOut: () => void;
}) {
  const [tab, setTab] = useState<VendorTab>('overview');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [creditFilter, setCreditFilter] = useState<'all' | 'active' | 'overdue' | 'paid'>('all');
  const [saleFilter, setSaleFilter] = useState<'all' | 'cash' | 'credit'>('all');

  // Firestore live data
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [credits, setCredits] = useState<CreditEntry[]>([]);
  const [repayments, setRepayments] = useState<Repayment[]>([]);
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Modal state
  const [customerModal, setCustomerModal] = useState<{ open: boolean; editing: CustomerRecord | null }>({ open: false, editing: null });
  const [historyCustomer, setHistoryCustomer] = useState<CustomerRecord | null>(null);
  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [repaymentModal, setRepaymentModal] = useState<{ open: boolean; creditId?: string }>({ open: false });
  const [rejectTarget, setRejectTarget] = useState<Repayment | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);

  // Late fee settings form
  const [lfEnabled, setLfEnabled] = useState(vendor.lateFeeEnabled);
  const [lfAmount, setLfAmount] = useState(String(vendor.lateFeeAmount));
  const [lfGrace, setLfGrace] = useState(String(vendor.gracePeriodDays));
  const [lfNote, setLfNote] = useState(vendor.lateFeePolicyNote);

  useEffect(() => {
    setLfEnabled(vendor.lateFeeEnabled);
    setLfAmount(String(vendor.lateFeeAmount));
    setLfGrace(String(vendor.gracePeriodDays));
    setLfNote(vendor.lateFeePolicyNote);
  }, [vendor]);

  const vid = vendor.vendorId;

  useEffect(() => {
    const unsubs = [
      onSnapshot(
        query(collection(db, 'customers'), where('vendorId', '==', vid), limit(100)),
        (snap) => setCustomers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomerRecord, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
      ),
      onSnapshot(
        query(collection(db, 'credits'), where('vendorId', '==', vid), limit(100)),
        (snap) =>
          setCredits(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<CreditEntry, 'id'>) }))
              .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate))
          ),
        (err) => handleFirestoreError(err, OperationType.LIST, 'credits')
      ),
      onSnapshot(
        query(collection(db, 'repayments'), where('vendorId', '==', vid), limit(100)),
        (snap) =>
          setRepayments(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<Repayment, 'id'>) }))
              .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
          ),
        (err) => handleFirestoreError(err, OperationType.LIST, 'repayments')
      ),
      onSnapshot(
        query(collection(db, 'sales'), where('vendorId', '==', vid), limit(100)),
        (snap) =>
          setSales(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<SaleRecord, 'id'>) }))
              .sort((a, b) => b.saleDate.localeCompare(a.saleDate))
          ),
        (err) => handleFirestoreError(err, OperationType.LIST, 'sales')
      ),
      onSnapshot(
        query(collection(db, 'expenses'), where('vendorId', '==', vid), limit(100)),
        (snap) =>
          setExpenses(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseRecord, 'id'>) }))
              .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate))
          ),
        (err) => handleFirestoreError(err, OperationType.LIST, 'expenses')
      ),
      onSnapshot(
        query(
          collection(db, 'notifications'),
          where('vendorId', '==', vid),
          where('recipientRole', '==', 'vendor'),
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
  }, [vid]);

  const showToast = (type: 'success' | 'error' | 'info', message: string) => {
    setToast({ type, message });
  };

  const unreadCount = notifications.filter((n) => !n.read).length;
  const pendingRepayments = repayments.filter((r) => r.status === 'pending_verification');
  const eligibleLateFees = credits.filter(isEligibleForLateFee);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.customerEmail.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const filteredCredits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return credits.filter((c) => {
      if (creditFilter === 'active' && c.remainingBalance <= 0) return false;
      if (creditFilter === 'overdue' && !(c.remainingBalance > 0 && daysOverdue(c.dueDate) > 0)) return false;
      if (creditFilter === 'paid' && c.remainingBalance > 0) return false;
      if (!q) return true;
      return c.customerName.toLowerCase().includes(q) || c.items.toLowerCase().includes(q);
    });
  }, [credits, creditFilter, search]);

  const filteredSales = useMemo(() => {
    return sales.filter((s) => (saleFilter === 'all' ? true : s.saleType === saleFilter));
  }, [sales, saleFilter]);

  const handleRunAction = async (fn: () => Promise<void>, successMsg: string) => {
    setBusy(true);
    try {
      await fn();
      showToast('success', successMsg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Action failed. Please try again.';
      showToast('error', msg);
    } finally {
      setBusy(false);
    }
  };

  const currentLabel = NAV_ITEMS.find((i) => i.id === tab)?.label || 'Overview';

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="px-5 py-5 border-b border-slate-100">
        <div className="font-display font-bold text-base text-emerald-800 truncate">{vendor.shopName}</div>
        <div className="text-xs text-slate-500 mt-0.5 truncate">Vendor Portal · {vendor.category}</div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          const badge =
            item.id === 'repayments' && pendingRepayments.length > 0
              ? pendingRepayments.length
              : item.id === 'notifications' && unreadCount > 0
              ? unreadCount
              : item.id === 'late-fees' && eligibleLateFees.length > 0
              ? eligibleLateFees.length
              : 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setMobileMenu(false);
                setSearch('');
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                active ? 'bg-emerald-50 text-emerald-800' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </span>
              {badge > 0 ? <span className="text-xs font-mono tabular-nums font-semibold text-amber-700">{badge}</span> : null}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-100 space-y-1">
        <button
          type="button"
          onClick={onSwitchPortal}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-blue-700 hover:bg-blue-50 transition-colors whitespace-nowrap"
        >
          <ArrowLeftRight className="w-4 h-4 shrink-0" />
          Customer Dashboard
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
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">{SidebarContent}</aside>

      {/* Mobile Drawer */}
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

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb left | 1 primary action right */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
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
              <span className="hidden sm:inline">Vendor / </span>
              <span className="text-slate-900 font-semibold">{currentLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (customers.length === 0) {
                  setTab('customers');
                  setCustomerModal({ open: true, editing: null });
                } else {
                  setCreditModalOpen(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {customers.length === 0 ? 'Add Customer' : 'Record Credit'}
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

          {tab === 'overview' ? (
            <VendorOverviewSection
              vendor={vendor}
              credits={credits}
              repayments={repayments}
              sales={sales}
              expenses={expenses}
              onNavigate={(t) => setTab(t as VendorTab)}
              onRecordCredit={() =>
                customers.length === 0 ? setCustomerModal({ open: true, editing: null }) : setCreditModalOpen(true)
              }
              onSeedSample={() =>
                handleRunAction(async () => {
                  await seedVendorSampleData({ vendor, vendorEmail: userEmail });
                  onVendorUpdated({ ...vendor, demoSeeded: true });
                }, 'Sample shop records added! Tip: switch to the Customer Dashboard to see Priya Sharma’s linked credits.')
              }
              seeding={busy}
            />
          ) : null}

          {tab === 'customers' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search customers..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setCustomerModal({ open: true, editing: null })}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Register Customer
                </button>
              </div>

              {filteredCustomers.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title="No customers yet"
                  description="Register your regular credit customers with their phone and email to track purchases and repayments."
                  action={
                    <button
                      type="button"
                      onClick={() => setCustomerModal({ open: true, editing: null })}
                      className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                    >
                      Register First Customer
                    </button>
                  }
                />
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                      <tr>
                        <th className="text-left px-4 py-3">Customer</th>
                        <th className="text-left px-4 py-3">Contact</th>
                        <th className="text-right px-4 py-3">Credit Given</th>
                        <th className="text-right px-4 py-3">Repaid</th>
                        <th className="text-right px-4 py-3">Outstanding</th>
                        <th className="text-right px-4 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredCustomers.map((c) => {
                        const hasCredits = credits.some((cr) => cr.customerId === c.id);
                        return (
                          <tr key={c.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => setHistoryCustomer(c)}
                                className="font-medium text-slate-900 hover:text-emerald-700 text-left"
                              >
                                {c.name}
                              </button>
                              {c.address ? <div className="text-xs text-slate-500 truncate max-w-[200px]">{c.address}</div> : null}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600">
                              <div>{c.phone || '—'}</div>
                              <div className="text-slate-500 truncate max-w-[200px]">{c.customerEmail || 'No email'}</div>
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums">{formatINR(c.totalCreditGiven)}</td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">{formatINR(c.totalRepaid)}</td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">{formatINR(c.outstandingBalance)}</td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setHistoryCustomer(c)}
                                  className="px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 rounded"
                                >
                                  History
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Edit ${c.name}`}
                                  onClick={() => setCustomerModal({ open: true, editing: c })}
                                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete ${c.name}`}
                                  disabled={hasCredits || busy}
                                  onClick={() =>
                                    handleRunAction(() => deleteCustomer(c.id, hasCredits), `Removed ${c.name}.`)
                                  }
                                  className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded disabled:opacity-30"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}

          {tab === 'credits' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['all', 'active', 'overdue', 'paid'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setCreditFilter(f)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors ${
                        creditFilter === f ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <div className="relative min-w-[200px] flex-1 max-w-xs">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search items or customer..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              {filteredCredits.length === 0 ? (
                <EmptyState
                  icon={CreditCard}
                  title="No credit records found"
                  description="Record a credit purchase to track the bill, initial payment, due date, and remaining balance."
                  action={
                    <button
                      type="button"
                      onClick={() =>
                        customers.length === 0 ? setCustomerModal({ open: true, editing: null }) : setCreditModalOpen(true)
                      }
                      className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                    >
                      {customers.length === 0 ? 'Add Customer First' : 'Record First Credit'}
                    </button>
                  }
                />
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                      <tr>
                        <th className="text-left px-4 py-3">Customer / Items</th>
                        <th className="text-right px-4 py-3">Total Bill</th>
                        <th className="text-right px-4 py-3">Initial</th>
                        <th className="text-right px-4 py-3">Repaid</th>
                        <th className="text-right px-4 py-3">Balance</th>
                        <th className="text-left px-4 py-3">Due / Status</th>
                        <th className="text-right px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredCredits.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 max-w-[260px]">
                            <div className="font-medium text-slate-900">{c.customerName}</div>
                            <div className="text-xs text-slate-500 truncate">{c.items}</div>
                            {c.lateFeeApplied ? (
                              <div className="text-xs text-red-700 mt-0.5">Includes {formatINR(c.lateFeeAmount)} late fee</div>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">{formatINR(c.totalAmount)}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">{formatINR(c.initialPayment)}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">{formatINR(c.amountRepaid)}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">{formatINR(c.remainingBalance)}</td>
                          <td className="px-4 py-3 text-xs">
                            <div className="text-slate-700">{formatDateShort(c.dueDate)}</div>
                            <StatusLabel status={c.remainingBalance > 0 && daysOverdue(c.dueDate) > 0 ? 'overdue' : c.status} />
                          </td>
                          <td className="px-4 py-3 text-right">
                            {c.remainingBalance > 0 ? (
                              <button
                                type="button"
                                onClick={() => setRepaymentModal({ open: true, creditId: c.id })}
                                className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg whitespace-nowrap"
                              >
                                Record Payment
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">Settled</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}

          {tab === 'repayments' ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Repayment Tracking &amp; Verification</h2>
                  <p className="text-xs text-slate-500">Customer-submitted payments stay pending until you verify them.</p>
                </div>
                <button
                  type="button"
                  disabled={!credits.some((c) => c.remainingBalance > 0)}
                  onClick={() => setRepaymentModal({ open: true })}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Record Repayment
                </button>
              </div>

              {pendingRepayments.length > 0 ? (
                <div className="bg-amber-50/60 border border-amber-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-amber-200 text-xs font-semibold text-amber-900">
                    Pending Customer Confirmations ({pendingRepayments.length})
                  </div>
                  <div className="divide-y divide-amber-200/60">
                    {pendingRepayments.map((r) => {
                      const credit = credits.find((c) => c.id === r.creditId);
                      const customer = customers.find((c) => c.id === r.customerId);
                      return (
                        <div key={r.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="text-sm">
                            <div className="font-semibold text-slate-900">
                              {r.customerName} · <span className="font-mono tabular-nums text-emerald-800">{formatINR(r.amount)}</span>
                            </div>
                            <div className="text-xs text-slate-600 mt-0.5">
                              {formatDateShort(r.paymentDate)} · {r.paymentMethod.toUpperCase()} · Ref: {r.referenceNo || 'Cash'} · {r.receiptNumber}
                            </div>
                            {r.notes ? <div className="text-xs text-slate-500 mt-0.5">{r.notes}</div> : null}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busy || !credit}
                              onClick={() =>
                                credit &&
                                handleRunAction(
                                  () => verifyPendingRepayment({ vendor, repayment: r, credit, customer }),
                                  `Verified ${formatINR(r.amount)} from ${r.customerName}. Balance updated.`
                                )
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Verify
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setRejectTarget(r);
                                setRejectReason('');
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg disabled:opacity-60"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              Reject
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {repayments.length === 0 ? (
                <EmptyState
                  icon={HandCoins}
                  title="No repayments recorded"
                  description="Record a full or partial payment, or verify confirmations submitted by customers."
                />
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                      <tr>
                        <th className="text-left px-4 py-3">Receipt</th>
                        <th className="text-left px-4 py-3">Customer</th>
                        <th className="text-left px-4 py-3">Date / Method</th>
                        <th className="text-right px-4 py-3">Amount</th>
                        <th className="text-left px-4 py-3">Status</th>
                        <th className="text-right px-4 py-3">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {repayments.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 text-xs font-mono text-slate-700">
                            <div>{r.receiptNumber}</div>
                            {r.referenceNo ? <div className="text-slate-400">Ref: {r.referenceNo}</div> : null}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900">{r.customerName}</div>
                            <div className="text-xs text-slate-500">By {r.submittedBy}</div>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            <div>{formatDateShort(r.paymentDate)}</div>
                            <div className="uppercase">{r.paymentMethod.replace('_', ' ')}</div>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                            {formatINR(r.amount)}
                          </td>
                          <td className="px-4 py-3">
                            <StatusLabel status={r.status} />
                            {r.rejectionReason ? <div className="text-xs text-red-600 mt-0.5 max-w-[180px] truncate">{r.rejectionReason}</div> : null}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => downloadReceiptHTML(r, credits.find((c) => c.id === r.creditId))}
                              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-900"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}

          {tab === 'late-fees' ? (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl">
                <h2 className="text-base font-semibold text-slate-900">One-Time Late Fee Policy</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Configure your agreed charge (default ₹10 after a 3-day grace period). Always disclose clearly before issuing credit and apply only where legally permitted.
                </p>
                <form
                  className="space-y-4 mt-5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleRunAction(async () => {
                      const nextFee = Number(lfAmount);
                      const nextGrace = Number(lfGrace);
                      await updateVendorLateFeePolicy(vendor.vendorId, {
                        lateFeeEnabled: lfEnabled,
                        lateFeeAmount: nextFee,
                        gracePeriodDays: nextGrace,
                        lateFeePolicyNote: lfNote,
                      });
                      onVendorUpdated({
                        ...vendor,
                        lateFeeEnabled: lfEnabled,
                        lateFeeAmount: nextFee,
                        gracePeriodDays: nextGrace,
                        lateFeePolicyNote: lfNote,
                      });
                    }, 'Late fee policy updated.');
                  }}
                >
                  <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
                    <input
                      type="checkbox"
                      checked={lfEnabled}
                      onChange={(e) => setLfEnabled(e.target.checked)}
                      className="w-4 h-4 rounded accent-emerald-700"
                    />
                    Enable disclosed one-time late fee on new credit purchases
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="One-Time Late Fee (₹)">
                      <input
                        type="number"
                        min="0"
                        max="5000"
                        step="1"
                        value={lfAmount}
                        onChange={(e) => setLfAmount(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </Field>
                    <Field label="Grace Period (days after due date)">
                      <input
                        type="number"
                        min="0"
                        max="60"
                        step="1"
                        value={lfGrace}
                        onChange={(e) => setLfGrace(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </Field>
                  </div>
                  <Field label="Customer Disclosure Statement" hint="Shown transparently to customers on every credit purchase and late fee screen.">
                    <textarea
                      rows={3}
                      maxLength={300}
                      value={lfNote}
                      onChange={(e) => setLfNote(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </Field>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-5 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {busy ? 'Saving...' : 'Save Policy'}
                  </button>
                </form>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">Overdue Credits Eligible for Late Fee</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Only credits past their due date + grace period without an existing fee appear here.
                  </p>
                </div>
                {eligibleLateFees.length === 0 ? (
                  <p className="text-sm text-slate-500 px-5 py-8 text-center">No overdue credits are currently eligible for a late fee.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {eligibleLateFees.map((c) => {
                      const overdue = daysOverdue(c.dueDate);
                      return (
                        <div key={c.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="text-sm">
                            <div className="font-medium text-slate-900">
                              {c.customerName} · <span className="font-mono tabular-nums">{formatINR(c.remainingBalance)}</span> due
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {overdue} days past due ({formatDateShort(c.dueDate)}) · Grace: {c.gracePeriodDays} days · Agreed fee: {formatINR(c.lateFeeAmount)}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleRunAction(
                                () =>
                                  applyLateFeeToCredit({
                                    vendor,
                                    credit: c,
                                    customer: customers.find((cu) => cu.id === c.customerId),
                                  }),
                                `Applied one-time ${formatINR(c.lateFeeAmount)} late fee to ${c.customerName}.`
                              )
                            }
                            className="px-4 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg whitespace-nowrap"
                          >
                            Apply {formatINR(c.lateFeeAmount)} Late Fee
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {tab === 'sales' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['all', 'cash', 'credit'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setSaleFilter(f)}
                      className={`px-3.5 py-1.5 text-xs font-semibold rounded-md capitalize ${
                        saleFilter === f ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      {f === 'all' ? 'All Sales' : `${f} Sales`}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setSaleModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Record Sale
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <StatCard
                  label="Total Cash Sales"
                  value={formatINR(sales.filter((s) => s.saleType === 'cash').reduce((sum, s) => sum + s.amount, 0))}
                  tone="green"
                />
                <StatCard
                  label="Total Credit Sales"
                  value={formatINR(sales.filter((s) => s.saleType === 'credit').reduce((sum, s) => sum + s.amount, 0))}
                  tone="amber"
                />
              </div>

              {filteredSales.length === 0 ? (
                <EmptyState icon={TrendingUp} title="No sales recorded yet" description="Log daily cash sales here. Credit sales are recorded automatically when you issue credit." />
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                      <tr>
                        <th className="text-left px-4 py-3">Date</th>
                        <th className="text-left px-4 py-3">Type</th>
                        <th className="text-left px-4 py-3">Description</th>
                        <th className="text-right px-4 py-3">Amount</th>
                        <th className="text-right px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredSales.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{formatDateShort(s.saleDate)}</td>
                          <td className="px-4 py-3 text-xs font-semibold">
                            <span className={s.saleType === 'cash' ? 'text-emerald-700' : 'text-amber-700'}>
                              {s.saleType === 'cash' ? 'Cash' : 'Credit'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-800">{s.description}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">{formatINR(s.amount)}</td>
                          <td className="px-4 py-3 text-right">
                            {!s.creditId ? (
                              <button
                                type="button"
                                aria-label="Delete sale"
                                onClick={() => handleRunAction(() => deleteSale(s.id), 'Sale deleted.')}
                                className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">Linked</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}

          {tab === 'expenses' ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Business Expenses</h2>
                  <p className="text-xs text-slate-500">
                    Total recorded: <span className="font-mono tabular-nums font-semibold">{formatINR(expenses.reduce((s, e) => s + e.amount, 0))}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Expense
                </button>
              </div>

              {expenses.length === 0 ? (
                <EmptyState icon={Wallet} title="No expenses recorded" description="Track inventory purchases, rent, electricity, salaries, transportation, and miscellaneous costs." />
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                      <tr>
                        <th className="text-left px-4 py-3">Date</th>
                        <th className="text-left px-4 py-3">Category</th>
                        <th className="text-left px-4 py-3">Description</th>
                        <th className="text-right px-4 py-3">Amount</th>
                        <th className="text-right px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {expenses.map((e) => {
                        const catLabel = EXPENSE_CATEGORIES.find((c) => c.value === e.category)?.label || e.category;
                        return (
                          <tr key={e.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{formatDateShort(e.expenseDate)}</td>
                            <td className="px-4 py-3 text-xs font-medium text-slate-700">{catLabel}</td>
                            <td className="px-4 py-3 text-slate-800">{e.description}</td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-amber-800">{formatINR(e.amount)}</td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                aria-label="Delete expense"
                                onClick={() => handleRunAction(() => deleteExpense(e.id), 'Expense deleted.')}
                                className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}

          {tab === 'reports' ? (
            <VendorReportsSection vendor={vendor} sales={sales} expenses={expenses} repayments={repayments} credits={credits} />
          ) : null}

          {tab === 'notifications' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Notifications &amp; Reminders</h2>
                  <p className="text-xs text-slate-500">Upcoming dues, overdue payments, and repayment confirmations.</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    handleRunAction(async () => {
                      const existingIds = new Set(notifications.map((n) => n.relatedId));
                      const count = await generateDueReminders({ vendor, credits, existingNotificationRelatedIds: existingIds });
                      if (count === 0) {
                        showToast('info', 'All upcoming and overdue reminders are already up to date.');
                        return;
                      }
                    }, 'Checked credit dues and sent reminders.')
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-emerald-800 bg-white border border-emerald-200 rounded-lg hover:bg-emerald-50 whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Scan Due Dates &amp; Notify
                </button>
              </div>

              {notifications.length === 0 ? (
                <EmptyState icon={Bell} title="No notifications yet" description="Use 'Scan Due Dates & Notify' or wait for customer payment confirmations." />
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`px-5 py-4 flex items-start justify-between gap-4 ${n.read ? 'bg-white' : 'bg-emerald-50/40'}`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900">{n.title}</div>
                        <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                      </div>
                      {!n.read ? (
                        <button
                          type="button"
                          onClick={() => handleRunAction(() => markNotificationRead(n.id), 'Marked as read.')}
                          className="text-xs font-medium text-emerald-700 hover:text-emerald-900 whitespace-nowrap shrink-0"
                        >
                          Mark read
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400 shrink-0">Read</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </main>
      </div>

      {/* Modals */}
      <CustomerFormModal
        open={customerModal.open}
        editing={customerModal.editing}
        saving={busy}
        onClose={() => setCustomerModal({ open: false, editing: null })}
        onSave={(data) =>
          handleRunAction(async () => {
            if (customerModal.editing) {
              await updateCustomer(customerModal.editing.id, data);
            } else {
              await addCustomer({ vendor, ...data });
            }
            setCustomerModal({ open: false, editing: null });
          }, customerModal.editing ? 'Customer updated.' : 'Customer registered.')
        }
      />

      <CustomerHistoryModal
        customer={historyCustomer}
        credits={credits}
        repayments={repayments}
        onClose={() => setHistoryCustomer(null)}
      />

      <CreditFormModal
        open={creditModalOpen}
        vendor={vendor}
        customers={customers}
        saving={busy}
        onClose={() => setCreditModalOpen(false)}
        onSave={(data) =>
          handleRunAction(async () => {
            const customer = customers.find((c) => c.id === data.customerId);
            if (!customer) throw new Error('Selected customer not found.');
            await recordCreditPurchase({ vendor, customer, ...data });
            setCreditModalOpen(false);
          }, 'Credit purchase recorded and linked to sales.')
        }
      />

      <VendorRepaymentModal
        open={repaymentModal.open}
        credits={credits}
        preselectedCreditId={repaymentModal.creditId}
        saving={busy}
        onClose={() => setRepaymentModal({ open: false })}
        onSave={(data) =>
          handleRunAction(async () => {
            const credit = credits.find((c) => c.id === data.creditId);
            if (!credit) throw new Error('Credit account not found.');
            await recordVendorRepayment({
              vendor,
              credit,
              customer: customers.find((c) => c.id === credit.customerId),
              amount: data.amount,
              paymentMethod: data.paymentMethod,
              referenceNo: data.referenceNo,
              paymentDate: data.paymentDate,
              notes: data.notes,
              existingRepayments: repayments,
            });
            setRepaymentModal({ open: false });
          }, 'Repayment recorded and balance updated.')
        }
      />

      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Reject Payment Confirmation"
        subtitle={rejectTarget ? `${rejectTarget.customerName} · ${formatINR(rejectTarget.amount)}` : ''}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!rejectTarget) return;
            handleRunAction(async () => {
              await rejectPendingRepayment({ vendor, repayment: rejectTarget, reason: rejectReason });
              setRejectTarget(null);
            }, 'Payment confirmation rejected. Customer notified.');
          }}
        >
          <Field label="Reason for Rejection" required>
            <textarea
              required
              rows={2}
              maxLength={200}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Reference number not found in bank/UPI statement"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRejectTarget(null)} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-60">
              Confirm Rejection
            </button>
          </div>
        </form>
      </Modal>

      <SaleFormModal
        open={saleModalOpen}
        saving={busy}
        onClose={() => setSaleModalOpen(false)}
        onSave={(data) =>
          handleRunAction(async () => {
            await addSale({ vendorId: vendor.vendorId, ...data });
            setSaleModalOpen(false);
          }, 'Sale recorded.')
        }
      />

      <ExpenseFormModal
        open={expenseModalOpen}
        saving={busy}
        onClose={() => setExpenseModalOpen(false)}
        onSave={(data) =>
          handleRunAction(async () => {
            await addExpense({ vendorId: vendor.vendorId, ...data });
            setExpenseModalOpen(false);
          }, 'Expense recorded.')
        }
      />
    </div>
  );
}
