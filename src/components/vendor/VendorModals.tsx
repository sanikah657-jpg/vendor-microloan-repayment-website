import React, { useEffect, useState } from 'react';
import type {
  CreditEntry,
  CustomerRecord,
  ExpenseCategory,
  PaymentMethod,
  Repayment,
  RepaymentFrequency,
  SaleType,
  VendorProfile,
} from '../../types';
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, REPAYMENT_FREQUENCIES } from '../../types';
import { addDaysISO, formatDateShort, formatINR, todayISO } from '../../utils/finance';
import { Field, Modal, StatusLabel } from '../ui/Primitives';

const inputCls =
  'w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600';

export function CustomerFormModal({
  open,
  editing,
  saving,
  onClose,
  onSave,
}: {
  open: boolean;
  editing: CustomerRecord | null;
  saving: boolean;
  onClose: () => void;
  onSave: (data: { name: string; email: string; phone: string; address: string; notes: string }) => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (open) {
      setName(editing?.name || '');
      setEmail(editing?.customerEmail || '');
      setPhone(editing?.phone || '');
      setAddress(editing?.address || '');
      setNotes(editing?.notes || '');
    }
  }, [open, editing]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit Customer' : 'Register New Customer'}
      subtitle="Add their Google email so they can view credits and submit payments in the Customer Dashboard."
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ name, email, phone, address, notes });
        }}
      >
        <Field label="Full Name" required>
          <input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Email Address" hint="Links customer portal access">
            <input type="email" maxLength={160} value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Phone Number">
            <input maxLength={24} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98..." className={inputCls} />
          </Field>
        </div>
        <Field label="Address">
          <input maxLength={250} value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Notes">
          <textarea maxLength={300} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60"
          >
            {saving ? 'Saving...' : editing ? 'Update Customer' : 'Register Customer'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function CustomerHistoryModal({
  customer,
  credits,
  repayments,
  onClose,
}: {
  customer: CustomerRecord | null;
  credits: CreditEntry[];
  repayments: Repayment[];
  onClose: () => void;
}) {
  if (!customer) return null;
  const custCredits = credits.filter((c) => c.customerId === customer.id);
  const custRepayments = repayments.filter((r) => r.customerId === customer.id);

  return (
    <Modal
      open={Boolean(customer)}
      onClose={onClose}
      title={customer.name}
      subtitle={`${customer.phone || 'No phone'} · ${customer.customerEmail || 'No email linked'}`}
    >
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="border border-slate-200 rounded-lg p-3">
            <div className="text-xs text-slate-500">Credit Given</div>
            <div className="font-mono tabular-nums font-semibold text-sm mt-1">{formatINR(customer.totalCreditGiven)}</div>
          </div>
          <div className="border border-slate-200 rounded-lg p-3">
            <div className="text-xs text-slate-500">Repaid</div>
            <div className="font-mono tabular-nums font-semibold text-sm text-emerald-700 mt-1">{formatINR(customer.totalRepaid)}</div>
          </div>
          <div className="border border-slate-200 rounded-lg p-3">
            <div className="text-xs text-slate-500">Outstanding</div>
            <div className="font-mono tabular-nums font-semibold text-sm text-amber-700 mt-1">{formatINR(customer.outstandingBalance)}</div>
          </div>
        </div>

        <div>
          <h3 className="text-xs font-semibold text-slate-700 mb-2">Credit History ({custCredits.length})</h3>
          {custCredits.length === 0 ? (
            <p className="text-xs text-slate-500">No credit purchases recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {custCredits.map((c) => (
                <div key={c.id} className="p-3 text-xs flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 truncate">{c.items}</div>
                    <div className="text-slate-500 mt-0.5">
                      Due {formatDateShort(c.dueDate)} · <StatusLabel status={c.status} />
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <div className="font-semibold text-slate-900">{formatINR(c.remainingBalance)}</div>
                    <div className="text-slate-500">of {formatINR(c.principalBalance)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <h3 className="text-xs font-semibold text-slate-700 mb-2">Repayments ({custRepayments.length})</h3>
          {custRepayments.length === 0 ? (
            <p className="text-xs text-slate-500">No repayments recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {custRepayments.map((r) => (
                <div key={r.id} className="p-3 text-xs flex items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-slate-900">{r.receiptNumber}</div>
                    <div className="text-slate-500">
                      {formatDateShort(r.paymentDate)} · {r.paymentMethod.toUpperCase()} · <StatusLabel status={r.status} />
                    </div>
                  </div>
                  <div className="font-mono tabular-nums font-semibold text-emerald-700">{formatINR(r.amount)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

export function CreditFormModal({
  open,
  vendor,
  customers,
  saving,
  onClose,
  onSave,
}: {
  open: boolean;
  vendor: VendorProfile;
  customers: CustomerRecord[];
  saving: boolean;
  onClose: () => void;
  onSave: (data: {
    customerId: string;
    items: string;
    totalAmount: number;
    initialPayment: number;
    purchaseDate: string;
    dueDate: string;
    repaymentFrequency: RepaymentFrequency;
  }) => void;
}) {
  const [customerId, setCustomerId] = useState('');
  const [items, setItems] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [initialPayment, setInitialPayment] = useState('0');
  const [purchaseDate, setPurchaseDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState(addDaysISO(todayISO(), 14));
  const [frequency, setFrequency] = useState<RepaymentFrequency>('weekly');

  useEffect(() => {
    if (open) {
      setCustomerId(customers[0]?.id || '');
      setItems('');
      setTotalAmount('');
      setInitialPayment('0');
      const t = todayISO();
      setPurchaseDate(t);
      setDueDate(addDaysISO(t, 14));
      setFrequency('weekly');
    }
  }, [open, customers]);

  const totalNum = Number(totalAmount) || 0;
  const initNum = Number(initialPayment) || 0;
  const remainingPreview = Math.max(0, totalNum - initNum);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record Credit Purchase"
      subtitle="Credit sale and customer balance update automatically."
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            customerId,
            items,
            totalAmount: Number(totalAmount),
            initialPayment: Number(initialPayment) || 0,
            purchaseDate,
            dueDate,
            repaymentFrequency: frequency,
          });
        }}
      >
        <Field label="Customer" required>
          <select required value={customerId} onChange={(e) => setCustomerId(e.target.value)} className={inputCls}>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.phone ? `(${c.phone})` : ''}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Products Purchased on Credit" required>
          <textarea
            required
            maxLength={400}
            rows={2}
            value={items}
            onChange={(e) => setItems(e.target.value)}
            placeholder="e.g. Rice bag 10kg, cooking oil 2L, spices"
            className={inputCls}
          />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Total Bill (₹)" required>
            <input
              required
              type="number"
              min="1"
              step="0.01"
              value={totalAmount}
              onChange={(e) => setTotalAmount(e.target.value)}
              className={`${inputCls} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Initial Payment (₹)">
            <input
              type="number"
              min="0"
              step="0.01"
              value={initialPayment}
              onChange={(e) => setInitialPayment(e.target.value)}
              className={`${inputCls} font-mono tabular-nums`}
            />
          </Field>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 flex items-center justify-between text-xs">
          <span className="text-slate-600">Remaining Credit Balance</span>
          <span className="font-mono tabular-nums font-semibold text-slate-900">{formatINR(remainingPreview)}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Purchase Date" required>
            <input required type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Due Date" required>
            <input required type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Frequency">
            <select value={frequency} onChange={(e) => setFrequency(e.target.value as RepaymentFrequency)} className={inputCls}>
              {REPAYMENT_FREQUENCIES.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <p className="text-xs text-slate-500 border-t border-slate-100 pt-3">
          {vendor.lateFeeEnabled
            ? `Disclosed late fee policy: One-time ${formatINR(vendor.lateFeeAmount)} after a ${vendor.gracePeriodDays}-day grace period, only where agreed and legally permitted.`
            : 'No late fee will be attached to this credit purchase.'}
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !customerId}
            className="px-5 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60"
          >
            {saving ? 'Recording...' : 'Save Credit Entry'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function VendorRepaymentModal({
  open,
  credits,
  preselectedCreditId,
  saving,
  onClose,
  onSave,
}: {
  open: boolean;
  credits: CreditEntry[];
  preselectedCreditId?: string;
  saving: boolean;
  onClose: () => void;
  onSave: (data: {
    creditId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    referenceNo: string;
    paymentDate: string;
    notes: string;
  }) => void;
}) {
  const openCredits = credits.filter((c) => c.remainingBalance > 0);
  const [creditId, setCreditId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [refNo, setRefNo] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (open) {
      const picked = preselectedCreditId || openCredits[0]?.id || '';
      setCreditId(picked);
      const found = openCredits.find((c) => c.id === picked);
      setAmount(found ? String(found.remainingBalance) : '');
      setMethod('cash');
      setRefNo('');
      setPaymentDate(todayISO());
      setNotes('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, preselectedCreditId]);

  const selected = openCredits.find((c) => c.id === creditId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record Repayment"
      subtitle="Full or partial repayment. Duplicate entries are automatically blocked."
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ creditId, amount: Number(amount), paymentMethod: method, referenceNo: refNo, paymentDate, notes });
        }}
      >
        <Field label="Credit Account" required>
          <select
            required
            value={creditId}
            onChange={(e) => {
              setCreditId(e.target.value);
              const found = openCredits.find((c) => c.id === e.target.value);
              if (found) setAmount(String(found.remainingBalance));
            }}
            className={inputCls}
          >
            {openCredits.map((c) => (
              <option key={c.id} value={c.id}>
                {c.customerName} — {formatINR(c.remainingBalance)} due ({c.items.slice(0, 32)})
              </option>
            ))}
          </select>
        </Field>
        {selected ? (
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs flex justify-between">
            <span className="text-slate-600">Current remaining balance</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">{formatINR(selected.remainingBalance)}</span>
          </div>
        ) : null}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Amount Received (₹)" required>
            <input
              required
              type="number"
              min="1"
              max={selected ? selected.remainingBalance : undefined}
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={`${inputCls} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Payment Date" required>
            <input required type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className={inputCls} />
          </Field>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Method">
            <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} className={inputCls}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Reference No." hint="Optional for cash; prevents duplicates">
            <input maxLength={80} value={refNo} onChange={(e) => setRefNo(e.target.value)} placeholder="UPI / txn ID" className={inputCls} />
          </Field>
        </div>
        <Field label="Notes">
          <input maxLength={250} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Partial or full payment" className={inputCls} />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !creditId}
            className="px-5 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60"
          >
            {saving ? 'Recording...' : 'Confirm Repayment'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function SaleFormModal({
  open,
  saving,
  onClose,
  onSave,
}: {
  open: boolean;
  saving: boolean;
  onClose: () => void;
  onSave: (data: { saleType: SaleType; amount: number; description: string; saleDate: string }) => void;
}) {
  const [saleType, setSaleType] = useState<SaleType>('cash');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [saleDate, setSaleDate] = useState(todayISO());

  useEffect(() => {
    if (open) {
      setSaleType('cash');
      setAmount('');
      setDescription('');
      setSaleDate(todayISO());
    }
  }, [open]);

  return (
    <Modal open={open} onClose={onClose} title="Record Daily Sale" subtitle="Track cash and credit sales separately.">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ saleType, amount: Number(amount), description, saleDate });
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          {(['cash', 'credit'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSaleType(t)}
              className={`py-2 text-sm font-medium rounded-lg border transition-colors ${
                saleType === t
                  ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t === 'cash' ? 'Cash Sale' : 'Credit Sale'}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Amount (₹)" required>
            <input required type="number" min="1" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
          </Field>
          <Field label="Date" required>
            <input required type="date" value={saleDate} onChange={(e) => setSaleDate(e.target.value)} className={inputCls} />
          </Field>
        </div>
        <Field label="Description" required>
          <input required maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Evening counter cash sales" className={inputCls} />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60">
            {saving ? 'Saving...' : 'Save Sale'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ExpenseFormModal({
  open,
  saving,
  onClose,
  onSave,
}: {
  open: boolean;
  saving: boolean;
  onClose: () => void;
  onSave: (data: { category: ExpenseCategory; amount: number; description: string; expenseDate: string }) => void;
}) {
  const [category, setCategory] = useState<ExpenseCategory>('inventory');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayISO());

  useEffect(() => {
    if (open) {
      setCategory('inventory');
      setAmount('');
      setDescription('');
      setExpenseDate(todayISO());
    }
  }, [open]);

  return (
    <Modal open={open} onClose={onClose} title="Record Expense" subtitle="Track inventory, rent, electricity, salaries, transport, and more.">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ category, amount: Number(amount), description, expenseDate });
        }}
      >
        <Field label="Category" required>
          <select value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)} className={inputCls}>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Amount (₹)" required>
            <input required type="number" min="1" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
          </Field>
          <Field label="Date" required>
            <input required type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} className={inputCls} />
          </Field>
        </div>
        <Field label="Description" required>
          <input required maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Wholesale stock purchase" className={inputCls} />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60">
            {saving ? 'Saving...' : 'Save Expense'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
