import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_LATE_FEE_POLICY,
  SCHEMA_LIMITS,
  type CreditEntry,
  type CustomerRecord,
  type ExpenseCategory,
  type PaymentMethod,
  type PortalRole,
  type Repayment,
  type RepaymentFrequency,
  type SaleType,
  type UserProfile,
  type VendorProfile,
} from '../types';
import {
  addDaysISO,
  buildRepaymentDedupeKey,
  computeCreditStatus,
  daysFromToday,
  daysOverdue,
  generateReceiptNumber,
  isEligibleForLateFee,
  roundMoney,
  todayISO,
} from '../utils/finance';

function clampStr(val: string | undefined | null, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function normEmail(val: string | undefined | null): string {
  return clampStr(val, SCHEMA_LIMITS.EMAIL_MAX).toLowerCase();
}

function ensureDate(val: string, label: string): string {
  const clean = val.trim();
  if (!SCHEMA_LIMITS.DATE_REGEX.test(clean)) {
    throw new Error(`${label} must be a valid date (YYYY-MM-DD).`);
  }
  return clean;
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

// -----------------------------------------------------------------------------
// User & Vendor Profiles
// -----------------------------------------------------------------------------
export async function upsertUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  activePortal: PortalRole;
}): Promise<UserProfile> {
  const path = `users/${params.uid}`;
  try {
    const ref = doc(db, 'users', params.uid);
    const snap = await getDoc(ref);
    const cleanEmail = normEmail(params.email);
    const cleanName = clampStr(params.displayName, SCHEMA_LIMITS.NAME_MAX) || 'User';
    const cleanPhone = clampStr(params.phone, SCHEMA_LIMITS.PHONE_MAX);

    if (!snap.exists()) {
      const payload = {
        uid: params.uid,
        email: cleanEmail,
        displayName: cleanName,
        phone: cleanPhone,
        activePortal: params.activePortal,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return {
        uid: params.uid,
        email: cleanEmail,
        displayName: cleanName,
        phone: cleanPhone,
        activePortal: params.activePortal,
      };
    }

    await updateDoc(ref, {
      displayName: cleanName,
      phone: cleanPhone,
      activePortal: params.activePortal,
      updatedAt: serverTimestamp(),
    });
    const existing = snap.data() as UserProfile;
    return {
      ...existing,
      displayName: cleanName,
      phone: cleanPhone,
      activePortal: params.activePortal,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function switchUserPortal(uid: string, activePortal: PortalRole): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      activePortal,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createVendorProfile(params: {
  vendorId: string;
  ownerName: string;
  shopName: string;
  category: string;
  phone: string;
  address: string;
}): Promise<VendorProfile> {
  const shopName = clampStr(params.shopName, SCHEMA_LIMITS.NAME_MAX);
  if (!shopName) throw new Error('Shop name is required.');
  const ownerName = clampStr(params.ownerName, SCHEMA_LIMITS.NAME_MAX) || 'Shop Owner';
  const payload = {
    vendorId: params.vendorId,
    ownerName,
    shopName,
    category: clampStr(params.category, SCHEMA_LIMITS.CATEGORY_MAX) || 'General Store',
    phone: clampStr(params.phone, SCHEMA_LIMITS.PHONE_MAX),
    address: clampStr(params.address, SCHEMA_LIMITS.ADDRESS_MAX),
    lateFeeEnabled: true,
    lateFeeAmount: 10,
    gracePeriodDays: 3,
    lateFeePolicyNote: clampStr(DEFAULT_LATE_FEE_POLICY, SCHEMA_LIMITS.POLICY_MAX),
    demoSeeded: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'vendors', params.vendorId), payload);
    return {
      vendorId: payload.vendorId,
      ownerName: payload.ownerName,
      shopName: payload.shopName,
      category: payload.category,
      phone: payload.phone,
      address: payload.address,
      lateFeeEnabled: payload.lateFeeEnabled,
      lateFeeAmount: payload.lateFeeAmount,
      gracePeriodDays: payload.gracePeriodDays,
      lateFeePolicyNote: payload.lateFeePolicyNote,
      demoSeeded: payload.demoSeeded,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `vendors/${params.vendorId}`);
  }
}

export async function updateVendorLateFeePolicy(
  vendorId: string,
  params: {
    lateFeeEnabled: boolean;
    lateFeeAmount: number;
    gracePeriodDays: number;
    lateFeePolicyNote: string;
  }
): Promise<void> {
  const fee = roundMoney(params.lateFeeAmount);
  const grace = Math.round(params.gracePeriodDays);
  if (!Number.isFinite(fee) || fee < 0 || fee > SCHEMA_LIMITS.LATE_FEE_MAX) {
    throw new Error(`Late fee must be between ₹0 and ₹${SCHEMA_LIMITS.LATE_FEE_MAX}.`);
  }
  if (!Number.isFinite(grace) || grace < 0 || grace > SCHEMA_LIMITS.GRACE_DAYS_MAX) {
    throw new Error(`Grace period must be between 0 and ${SCHEMA_LIMITS.GRACE_DAYS_MAX} days.`);
  }
  try {
    await updateDoc(doc(db, 'vendors', vendorId), {
      lateFeeEnabled: params.lateFeeEnabled,
      lateFeeAmount: fee,
      gracePeriodDays: grace,
      lateFeePolicyNote: clampStr(params.lateFeePolicyNote, SCHEMA_LIMITS.POLICY_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `vendors/${vendorId}`);
  }
}

// -----------------------------------------------------------------------------
// Customer Management
// -----------------------------------------------------------------------------
export async function addCustomer(params: {
  vendor: VendorProfile;
  name: string;
  email: string;
  phone: string;
  address: string;
  notes: string;
}): Promise<string> {
  const name = clampStr(params.name, SCHEMA_LIMITS.NAME_MAX);
  if (!name) throw new Error('Customer name is required.');
  const customerEmail = normEmail(params.email);
  if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    throw new Error('Please enter a valid customer email address.');
  }
  const id = makeDocId('cust');
  try {
    await setDoc(doc(db, 'customers', id), {
      vendorId: params.vendor.vendorId,
      vendorShopName: clampStr(params.vendor.shopName, SCHEMA_LIMITS.NAME_MAX),
      customerUid: '',
      customerEmail,
      name,
      phone: clampStr(params.phone, SCHEMA_LIMITS.PHONE_MAX),
      address: clampStr(params.address, SCHEMA_LIMITS.ADDRESS_MAX),
      notes: clampStr(params.notes, SCHEMA_LIMITS.NOTES_MAX),
      totalCreditGiven: 0,
      totalRepaid: 0,
      outstandingBalance: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `customers/${id}`);
  }
}

export async function updateCustomer(
  customerId: string,
  params: { name: string; email: string; phone: string; address: string; notes: string }
): Promise<void> {
  const name = clampStr(params.name, SCHEMA_LIMITS.NAME_MAX);
  if (!name) throw new Error('Customer name is required.');
  const customerEmail = normEmail(params.email);
  if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    throw new Error('Please enter a valid customer email address.');
  }
  try {
    await updateDoc(doc(db, 'customers', customerId), {
      name,
      customerEmail,
      phone: clampStr(params.phone, SCHEMA_LIMITS.PHONE_MAX),
      address: clampStr(params.address, SCHEMA_LIMITS.ADDRESS_MAX),
      notes: clampStr(params.notes, SCHEMA_LIMITS.NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `customers/${customerId}`);
  }
}

export async function deleteCustomer(customerId: string, hasCredits: boolean): Promise<void> {
  if (hasCredits) {
    throw new Error('Cannot remove a customer who has credit history.');
  }
  try {
    await deleteDoc(doc(db, 'customers', customerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `customers/${customerId}`);
  }
}

// -----------------------------------------------------------------------------
// Credit Management (atomic credit + credit sale + customer balance + alert)
// -----------------------------------------------------------------------------
export async function recordCreditPurchase(params: {
  vendor: VendorProfile;
  customer: CustomerRecord;
  items: string;
  totalAmount: number;
  initialPayment: number;
  purchaseDate: string;
  dueDate: string;
  repaymentFrequency: RepaymentFrequency;
}): Promise<string> {
  const items = clampStr(params.items, SCHEMA_LIMITS.ITEMS_MAX);
  if (!items) throw new Error('Please list the products purchased on credit.');
  const totalAmount = roundMoney(params.totalAmount);
  const initialPayment = roundMoney(params.initialPayment);
  if (!Number.isFinite(totalAmount) || totalAmount <= 0 || totalAmount > SCHEMA_LIMITS.AMOUNT_MAX) {
    throw new Error('Total bill amount must be greater than ₹0.');
  }
  if (!Number.isFinite(initialPayment) || initialPayment < 0 || initialPayment > totalAmount) {
    throw new Error('Initial payment must be between ₹0 and the total bill amount.');
  }
  const purchaseDate = ensureDate(params.purchaseDate, 'Purchase date');
  const dueDate = ensureDate(params.dueDate, 'Due date');
  if (dueDate < purchaseDate) {
    throw new Error('Repayment due date cannot be earlier than the purchase date.');
  }

  const { principalBalance, remainingBalance, status } = computeCreditStatus(
    totalAmount,
    initialPayment,
    0,
    false,
    0,
    dueDate
  );

  const creditId = makeDocId('cred');
  const batch = writeBatch(db);

  batch.set(doc(db, 'credits', creditId), {
    vendorId: params.vendor.vendorId,
    vendorShopName: clampStr(params.vendor.shopName, SCHEMA_LIMITS.NAME_MAX),
    customerId: params.customer.id,
    customerName: clampStr(params.customer.name, SCHEMA_LIMITS.NAME_MAX),
    customerEmail: normEmail(params.customer.customerEmail),
    customerUid: params.customer.customerUid || '',
    items,
    totalAmount,
    initialPayment,
    principalBalance,
    amountRepaid: 0,
    lateFeeAmount: params.vendor.lateFeeEnabled ? params.vendor.lateFeeAmount : 0,
    gracePeriodDays: params.vendor.gracePeriodDays,
    lateFeeApplied: false,
    lateFeeReason: '',
    lateFeePolicySnapshot: clampStr(
      params.vendor.lateFeeEnabled
        ? params.vendor.lateFeePolicyNote || DEFAULT_LATE_FEE_POLICY
        : 'No late fee configured for this credit purchase.',
      SCHEMA_LIMITS.POLICY_MAX
    ),
    remainingBalance,
    repaymentFrequency: params.repaymentFrequency,
    purchaseDate,
    dueDate,
    status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Automatically record linked credit sale (and cash portion if initial payment > 0)
  const creditSaleId = makeDocId('sale');
  batch.set(doc(db, 'sales', creditSaleId), {
    vendorId: params.vendor.vendorId,
    saleType: 'credit',
    amount: principalBalance > 0 ? principalBalance : totalAmount,
    description: clampStr(`Credit: ${items}`, SCHEMA_LIMITS.DESC_MAX),
    customerId: params.customer.id,
    customerName: clampStr(params.customer.name, SCHEMA_LIMITS.NAME_MAX),
    creditId,
    saleDate: purchaseDate,
    createdAt: serverTimestamp(),
  });

  if (initialPayment > 0) {
    const downSaleId = makeDocId('sale');
    batch.set(doc(db, 'sales', downSaleId), {
      vendorId: params.vendor.vendorId,
      saleType: 'cash',
      amount: initialPayment,
      description: clampStr(`Initial payment: ${items}`, SCHEMA_LIMITS.DESC_MAX),
      customerId: params.customer.id,
      customerName: clampStr(params.customer.name, SCHEMA_LIMITS.NAME_MAX),
      creditId,
      saleDate: purchaseDate,
      createdAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'customers', params.customer.id), {
    totalCreditGiven: roundMoney(params.customer.totalCreditGiven + principalBalance),
    outstandingBalance: roundMoney(params.customer.outstandingBalance + remainingBalance),
    updatedAt: serverTimestamp(),
  });

  if (params.customer.customerEmail || params.customer.customerUid) {
    const notifId = makeDocId('ntf');
    batch.set(doc(db, 'notifications', notifId), {
      vendorId: params.vendor.vendorId,
      recipientRole: 'customer',
      recipientUid: params.customer.customerUid || '',
      recipientEmail: normEmail(params.customer.customerEmail),
      title: 'New credit purchase recorded',
      message: clampStr(
        `${params.vendor.shopName} recorded ₹${principalBalance.toFixed(0)} credit for "${items}". Due on ${dueDate}.${
          params.vendor.lateFeeEnabled
            ? ` Late fee disclosure: ₹${params.vendor.lateFeeAmount} one-time after ${params.vendor.gracePeriodDays}-day grace.`
            : ''
        }`,
        SCHEMA_LIMITS.NOTIF_MSG_MAX
      ),
      type: 'credit_recorded',
      relatedId: creditId,
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return creditId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `credits/${creditId}`);
  }
}

export async function applyLateFeeToCredit(params: {
  vendor: VendorProfile;
  credit: CreditEntry;
  customer: CustomerRecord | undefined;
}): Promise<void> {
  if (!isEligibleForLateFee(params.credit)) {
    throw new Error('This credit is not yet eligible for the one-time late fee.');
  }
  const overdue = daysOverdue(params.credit.dueDate);
  const reason = clampStr(
    `One-time ₹${params.credit.lateFeeAmount} late fee applied ${overdue} days past due date (${params.credit.gracePeriodDays}-day grace period ended). Agreed where legally permitted.`,
    SCHEMA_LIMITS.REASON_MAX
  );
  const { remainingBalance, status } = computeCreditStatus(
    params.credit.totalAmount,
    params.credit.initialPayment,
    params.credit.amountRepaid,
    true,
    params.credit.lateFeeAmount,
    params.credit.dueDate
  );

  const batch = writeBatch(db);
  batch.update(doc(db, 'credits', params.credit.id), {
    lateFeeApplied: true,
    lateFeeReason: reason,
    remainingBalance,
    status,
    updatedAt: serverTimestamp(),
  });

  if (params.customer) {
    batch.update(doc(db, 'customers', params.customer.id), {
      outstandingBalance: roundMoney(params.customer.outstandingBalance + params.credit.lateFeeAmount),
      updatedAt: serverTimestamp(),
    });
  }

  if (params.credit.customerEmail || params.credit.customerUid) {
    const notifId = makeDocId('ntf');
    batch.set(doc(db, 'notifications', notifId), {
      vendorId: params.vendor.vendorId,
      recipientRole: 'customer',
      recipientUid: params.credit.customerUid || '',
      recipientEmail: normEmail(params.credit.customerEmail),
      title: 'Late fee applied',
      message: clampStr(`${params.vendor.shopName}: ${reason}`, SCHEMA_LIMITS.NOTIF_MSG_MAX),
      type: 'late_fee',
      relatedId: params.credit.id,
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `credits/${params.credit.id}`);
  }
}

// -----------------------------------------------------------------------------
// Repayments (Atomic dedupe lock + verification workflow)
// -----------------------------------------------------------------------------
export async function recordVendorRepayment(params: {
  vendor: VendorProfile;
  credit: CreditEntry;
  customer: CustomerRecord | undefined;
  amount: number;
  paymentMethod: PaymentMethod;
  referenceNo: string;
  paymentDate: string;
  notes: string;
  existingRepayments: Repayment[];
}): Promise<string> {
  const amount = roundMoney(params.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Repayment amount must be greater than ₹0.');
  }
  if (amount > params.credit.remainingBalance + 0.01) {
    throw new Error(`Amount exceeds remaining balance of ₹${params.credit.remainingBalance.toFixed(2)}.`);
  }
  const paymentDate = ensureDate(params.paymentDate, 'Payment date');
  const referenceNo = clampStr(params.referenceNo, SCHEMA_LIMITS.REF_MAX);
  const dedupeKey = buildRepaymentDedupeKey({
    creditId: params.credit.id,
    amount,
    paymentDate,
    paymentMethod: params.paymentMethod,
    referenceNo,
  });

  if (params.existingRepayments.some((r) => r.dedupeKey === dedupeKey && r.status !== 'rejected')) {
    throw new Error('Duplicate repayment detected. This payment entry has already been recorded.');
  }

  const newAmountRepaid = roundMoney(params.credit.amountRepaid + amount);
  const { remainingBalance, status } = computeCreditStatus(
    params.credit.totalAmount,
    params.credit.initialPayment,
    newAmountRepaid,
    params.credit.lateFeeApplied,
    params.credit.lateFeeAmount,
    params.credit.dueDate
  );

  const repaymentId = makeDocId('rep');
  const receiptNumber = generateReceiptNumber(paymentDate, repaymentId.slice(-5));
  const batch = writeBatch(db);

  batch.set(doc(db, 'repaymentKeys', dedupeKey), {
    vendorId: params.vendor.vendorId,
    creditId: params.credit.id,
    repaymentId,
    createdBy: params.vendor.vendorId,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'repayments', repaymentId), {
    vendorId: params.vendor.vendorId,
    vendorShopName: clampStr(params.vendor.shopName, SCHEMA_LIMITS.NAME_MAX),
    creditId: params.credit.id,
    customerId: params.credit.customerId,
    customerName: clampStr(params.credit.customerName, SCHEMA_LIMITS.NAME_MAX),
    customerEmail: normEmail(params.credit.customerEmail),
    customerUid: params.credit.customerUid || '',
    amount,
    paymentMethod: params.paymentMethod,
    referenceNo,
    receiptNumber,
    paymentDate,
    notes: clampStr(params.notes, SCHEMA_LIMITS.REPAYMENT_NOTES_MAX),
    submittedBy: 'vendor',
    status: 'verified',
    verifiedBy: params.vendor.vendorId,
    verifiedAt: new Date().toISOString().slice(0, 19),
    rejectionReason: '',
    dedupeKey,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'credits', params.credit.id), {
    amountRepaid: newAmountRepaid,
    remainingBalance,
    status,
    updatedAt: serverTimestamp(),
  });

  if (params.customer) {
    batch.update(doc(db, 'customers', params.customer.id), {
      totalRepaid: roundMoney(params.customer.totalRepaid + amount),
      outstandingBalance: Math.max(0, roundMoney(params.customer.outstandingBalance - amount)),
      updatedAt: serverTimestamp(),
    });
  }

  // Vendor confirmation notification
  batch.set(doc(db, 'notifications', makeDocId('ntf')), {
    vendorId: params.vendor.vendorId,
    recipientRole: 'vendor',
    recipientUid: params.vendor.vendorId,
    recipientEmail: '',
    title: 'Repayment recorded',
    message: clampStr(
      `Received ₹${amount.toFixed(0)} from ${params.credit.customerName} (${receiptNumber}). New balance: ₹${remainingBalance.toFixed(0)}.`,
      SCHEMA_LIMITS.NOTIF_MSG_MAX
    ),
    type: 'payment_confirmed',
    relatedId: repaymentId,
    read: false,
    createdAt: serverTimestamp(),
  });

  // Customer confirmation notification
  if (params.credit.customerEmail || params.credit.customerUid) {
    batch.set(doc(db, 'notifications', makeDocId('ntf')), {
      vendorId: params.vendor.vendorId,
      recipientRole: 'customer',
      recipientUid: params.credit.customerUid || '',
      recipientEmail: normEmail(params.credit.customerEmail),
      title: 'Payment confirmed',
      message: clampStr(
        `${params.vendor.shopName} confirmed your repayment of ₹${amount.toFixed(0)} (${receiptNumber}). Remaining balance: ₹${remainingBalance.toFixed(0)}.`,
        SCHEMA_LIMITS.NOTIF_MSG_MAX
      ),
      type: 'payment_confirmed',
      relatedId: repaymentId,
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return repaymentId;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('already exists') || msg.toLowerCase().includes('permission')) {
      // Check if duplicate lock existed
      if (msg.toLowerCase().includes('already exists')) {
        throw new Error('Duplicate repayment entry blocked. This payment already exists.');
      }
    }
    handleFirestoreError(error, OperationType.WRITE, `repayments/${repaymentId}`);
  }
}

export async function submitCustomerRepaymentConfirmation(params: {
  customerUid: string;
  customerEmail: string;
  credit: CreditEntry;
  amount: number;
  paymentMethod: PaymentMethod;
  referenceNo: string;
  paymentDate: string;
  notes: string;
  existingRepayments: Repayment[];
}): Promise<string> {
  const amount = roundMoney(params.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Payment amount must be greater than ₹0.');
  }
  if (amount > params.credit.remainingBalance + 0.01) {
    throw new Error(`Amount cannot exceed your remaining balance of ₹${params.credit.remainingBalance.toFixed(2)}.`);
  }
  const paymentDate = ensureDate(params.paymentDate, 'Payment date');
  const referenceNo = clampStr(params.referenceNo, SCHEMA_LIMITS.REF_MAX);
  if (params.paymentMethod !== 'cash' && !referenceNo) {
    throw new Error('Please enter a transaction/reference number so the vendor can verify your payment.');
  }
  const dedupeKey = buildRepaymentDedupeKey({
    creditId: params.credit.id,
    amount,
    paymentDate,
    paymentMethod: params.paymentMethod,
    referenceNo,
  });

  if (params.existingRepayments.some((r) => r.dedupeKey === dedupeKey && r.status !== 'rejected')) {
    throw new Error('You have already submitted this exact payment. Please wait for vendor verification.');
  }

  const repaymentId = makeDocId('rep');
  const receiptNumber = generateReceiptNumber(paymentDate, repaymentId.slice(-5));
  const cleanEmail = normEmail(params.customerEmail);

  const batch = writeBatch(db);
  batch.set(doc(db, 'repaymentKeys', dedupeKey), {
    vendorId: params.credit.vendorId,
    creditId: params.credit.id,
    repaymentId,
    createdBy: params.customerUid,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'repayments', repaymentId), {
    vendorId: params.credit.vendorId,
    vendorShopName: clampStr(params.credit.vendorShopName, SCHEMA_LIMITS.NAME_MAX),
    creditId: params.credit.id,
    customerId: params.credit.customerId,
    customerName: clampStr(params.credit.customerName, SCHEMA_LIMITS.NAME_MAX),
    customerEmail: cleanEmail,
    customerUid: params.customerUid,
    amount,
    paymentMethod: params.paymentMethod,
    referenceNo,
    receiptNumber,
    paymentDate,
    notes: clampStr(params.notes, SCHEMA_LIMITS.REPAYMENT_NOTES_MAX),
    submittedBy: 'customer',
    status: 'pending_verification',
    verifiedBy: '',
    verifiedAt: '',
    rejectionReason: '',
    dedupeKey,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'notifications', makeDocId('ntf')), {
    vendorId: params.credit.vendorId,
    recipientRole: 'vendor',
    recipientUid: params.credit.vendorId,
    recipientEmail: '',
    title: 'Payment confirmation pending',
    message: clampStr(
      `${params.credit.customerName} submitted a ${params.paymentMethod.toUpperCase()} payment of ₹${amount.toFixed(0)} (Ref: ${referenceNo || 'Cash'}). Please verify before balance updates.`,
      SCHEMA_LIMITS.NOTIF_MSG_MAX
    ),
    type: 'payment_submitted',
    relatedId: params.credit.id,
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return repaymentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `repayments/${repaymentId}`);
  }
}

export async function verifyPendingRepayment(params: {
  vendor: VendorProfile;
  repayment: Repayment;
  credit: CreditEntry;
  customer: CustomerRecord | undefined;
}): Promise<void> {
  if (params.repayment.status !== 'pending_verification') {
    throw new Error('This repayment has already been processed.');
  }
  const newAmountRepaid = roundMoney(params.credit.amountRepaid + params.repayment.amount);
  const { remainingBalance, status } = computeCreditStatus(
    params.credit.totalAmount,
    params.credit.initialPayment,
    newAmountRepaid,
    params.credit.lateFeeApplied,
    params.credit.lateFeeAmount,
    params.credit.dueDate
  );

  const batch = writeBatch(db);
  batch.update(doc(db, 'repayments', params.repayment.id), {
    status: 'verified',
    verifiedBy: params.vendor.vendorId,
    verifiedAt: new Date().toISOString().slice(0, 19),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'credits', params.credit.id), {
    amountRepaid: newAmountRepaid,
    remainingBalance,
    status,
    updatedAt: serverTimestamp(),
  });

  if (params.customer) {
    batch.update(doc(db, 'customers', params.customer.id), {
      totalRepaid: roundMoney(params.customer.totalRepaid + params.repayment.amount),
      outstandingBalance: Math.max(0, roundMoney(params.customer.outstandingBalance - params.repayment.amount)),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'notifications', makeDocId('ntf')), {
    vendorId: params.vendor.vendorId,
    recipientRole: 'customer',
    recipientUid: params.repayment.customerUid || '',
    recipientEmail: normEmail(params.repayment.customerEmail),
    title: 'Payment verified',
    message: clampStr(
      `${params.vendor.shopName} verified your payment of ₹${params.repayment.amount.toFixed(0)} (${params.repayment.receiptNumber}). Updated balance: ₹${remainingBalance.toFixed(0)}.`,
      SCHEMA_LIMITS.NOTIF_MSG_MAX
    ),
    type: 'payment_confirmed',
    relatedId: params.repayment.id,
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `repayments/${params.repayment.id}`);
  }
}

export async function rejectPendingRepayment(params: {
  vendor: VendorProfile;
  repayment: Repayment;
  reason: string;
}): Promise<void> {
  if (params.repayment.status !== 'pending_verification') {
    throw new Error('This repayment has already been processed.');
  }
  const cleanReason = clampStr(params.reason, 200) || 'Payment could not be matched in shop records.';
  const batch = writeBatch(db);
  batch.update(doc(db, 'repayments', params.repayment.id), {
    status: 'rejected',
    verifiedBy: params.vendor.vendorId,
    verifiedAt: new Date().toISOString().slice(0, 19),
    rejectionReason: cleanReason,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'notifications', makeDocId('ntf')), {
    vendorId: params.vendor.vendorId,
    recipientRole: 'customer',
    recipientUid: params.repayment.customerUid || '',
    recipientEmail: normEmail(params.repayment.customerEmail),
    title: 'Payment confirmation declined',
    message: clampStr(
      `${params.vendor.shopName} could not verify ₹${params.repayment.amount.toFixed(0)} (${params.repayment.receiptNumber}): ${cleanReason}`,
      SCHEMA_LIMITS.NOTIF_MSG_MAX
    ),
    type: 'payment_rejected',
    relatedId: params.repayment.id,
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `repayments/${params.repayment.id}`);
  }
}

// -----------------------------------------------------------------------------
// Sales & Expenses
// -----------------------------------------------------------------------------
export async function addSale(params: {
  vendorId: string;
  saleType: SaleType;
  amount: number;
  description: string;
  saleDate: string;
}): Promise<string> {
  const amount = roundMoney(params.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Sale amount must be greater than ₹0.');
  const description = clampStr(params.description, SCHEMA_LIMITS.DESC_MAX);
  if (!description) throw new Error('Sale description is required.');
  const saleDate = ensureDate(params.saleDate, 'Sale date');
  const id = makeDocId('sale');
  try {
    await setDoc(doc(db, 'sales', id), {
      vendorId: params.vendorId,
      saleType: params.saleType,
      amount,
      description,
      customerId: '',
      customerName: '',
      creditId: '',
      saleDate,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `sales/${id}`);
  }
}

export async function deleteSale(saleId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sales', saleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `sales/${saleId}`);
  }
}

export async function addExpense(params: {
  vendorId: string;
  category: ExpenseCategory;
  amount: number;
  description: string;
  expenseDate: string;
}): Promise<string> {
  const amount = roundMoney(params.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Expense amount must be greater than ₹0.');
  const description = clampStr(params.description, SCHEMA_LIMITS.DESC_MAX);
  if (!description) throw new Error('Expense description is required.');
  const expenseDate = ensureDate(params.expenseDate, 'Expense date');
  const id = makeDocId('exp');
  try {
    await setDoc(doc(db, 'expenses', id), {
      vendorId: params.vendorId,
      category: params.category,
      amount,
      description,
      expenseDate,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `expenses/${id}`);
  }
}

export async function deleteExpense(expenseId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'expenses', expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `expenses/${expenseId}`);
  }
}

// -----------------------------------------------------------------------------
// Notifications
// -----------------------------------------------------------------------------
export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function generateDueReminders(params: {
  vendor: VendorProfile;
  credits: CreditEntry[];
  existingNotificationRelatedIds: Set<string>;
}): Promise<number> {
  const batch = writeBatch(db);
  let created = 0;

  for (const credit of params.credits) {
    if (credit.remainingBalance <= 0) continue;
    const diff = daysFromToday(credit.dueDate);
    if (diff < 0 && !params.existingNotificationRelatedIds.has(`overdue_${credit.id}`)) {
      batch.set(doc(db, 'notifications', makeDocId('ntf')), {
        vendorId: params.vendor.vendorId,
        recipientRole: 'vendor',
        recipientUid: params.vendor.vendorId,
        recipientEmail: '',
        title: `Overdue: ${credit.customerName}`,
        message: clampStr(
          `₹${credit.remainingBalance.toFixed(0)} overdue by ${Math.abs(diff)} days for "${credit.items}".`,
          SCHEMA_LIMITS.NOTIF_MSG_MAX
        ),
        type: 'overdue',
        relatedId: `overdue_${credit.id}`,
        read: false,
        createdAt: serverTimestamp(),
      });
      if (credit.customerEmail || credit.customerUid) {
        batch.set(doc(db, 'notifications', makeDocId('ntf')), {
          vendorId: params.vendor.vendorId,
          recipientRole: 'customer',
          recipientUid: credit.customerUid || '',
          recipientEmail: normEmail(credit.customerEmail),
          title: `Overdue payment at ${params.vendor.shopName}`,
          message: clampStr(
            `Your payment of ₹${credit.remainingBalance.toFixed(0)} is overdue by ${Math.abs(diff)} days. Please settle soon to avoid the disclosed ₹${credit.lateFeeAmount} late fee.`,
            SCHEMA_LIMITS.NOTIF_MSG_MAX
          ),
          type: 'overdue',
          relatedId: `overdue_${credit.id}`,
          read: false,
          createdAt: serverTimestamp(),
        });
      }
      created++;
    } else if (diff >= 0 && diff <= 3 && !params.existingNotificationRelatedIds.has(`due_${credit.id}`)) {
      batch.set(doc(db, 'notifications', makeDocId('ntf')), {
        vendorId: params.vendor.vendorId,
        recipientRole: 'vendor',
        recipientUid: params.vendor.vendorId,
        recipientEmail: '',
        title: `Upcoming due: ${credit.customerName}`,
        message: clampStr(
          `₹${credit.remainingBalance.toFixed(0)} is due ${diff === 0 ? 'today' : `in ${diff} day(s)`} (${credit.dueDate}).`,
          SCHEMA_LIMITS.NOTIF_MSG_MAX
        ),
        type: 'upcoming_due',
        relatedId: `due_${credit.id}`,
        read: false,
        createdAt: serverTimestamp(),
      });
      if (credit.customerEmail || credit.customerUid) {
        batch.set(doc(db, 'notifications', makeDocId('ntf')), {
          vendorId: params.vendor.vendorId,
          recipientRole: 'customer',
          recipientUid: credit.customerUid || '',
          recipientEmail: normEmail(credit.customerEmail),
          title: `Upcoming payment due`,
          message: clampStr(
            `Reminder: ₹${credit.remainingBalance.toFixed(0)} is due to ${params.vendor.shopName} on ${credit.dueDate}.`,
            SCHEMA_LIMITS.NOTIF_MSG_MAX
          ),
          type: 'upcoming_due',
          relatedId: `due_${credit.id}`,
          read: false,
          createdAt: serverTimestamp(),
        });
      }
      created++;
    }
  }

  if (created === 0) return 0;
  try {
    await batch.commit();
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'notifications');
  }
}

// -----------------------------------------------------------------------------
// Guarded Once-Only Sample Data Seeding (<= 10 docs via explicit user button)
// -----------------------------------------------------------------------------
export async function seedVendorSampleData(params: {
  vendor: VendorProfile;
  vendorEmail: string;
}): Promise<void> {
  if (params.vendor.demoSeeded) {
    throw new Error('Sample data has already been added for this shop.');
  }
  const today = todayISO();
  const c1Id = makeDocId('cust_demo');
  const c2Id = makeDocId('cust_demo');
  const cr1Id = makeDocId('cred_demo');
  const cr2Id = makeDocId('cred_demo');
  const cr3Id = makeDocId('cred_demo');
  const rep1Id = makeDocId('rep_demo');
  const rk1Id = buildRepaymentDedupeKey({
    creditId: cr1Id,
    amount: 500,
    paymentDate: addDaysISO(today, -2),
    paymentMethod: 'upi',
    referenceNo: 'UPI409821DEMO',
  });
  const s1Id = makeDocId('sale_demo');
  const e1Id = makeDocId('exp_demo');
  const e2Id = makeDocId('exp_demo');
  const policyText = clampStr(
    params.vendor.lateFeePolicyNote || DEFAULT_LATE_FEE_POLICY,
    SCHEMA_LIMITS.POLICY_MAX
  );

  const linkedEmail = normEmail(params.vendorEmail);
  const batch = writeBatch(db);

  // 1. Update sentinel flag on vendor doc
  batch.update(doc(db, 'vendors', params.vendor.vendorId), {
    demoSeeded: true,
    updatedAt: serverTimestamp(),
  });

  // 2-3. Customers (2 docs) — Customer 1 uses signed-in email so user can test both dashboards live!
  batch.set(doc(db, 'customers', c1Id), {
    vendorId: params.vendor.vendorId,
    vendorShopName: clampStr(params.vendor.shopName, SCHEMA_LIMITS.NAME_MAX),
    customerUid: params.vendor.vendorId,
    customerEmail: linkedEmail,
    name: 'Priya Sharma',
    phone: '+91 98201 44120',
    address: '14 Laxmi Nagar, Near Market Road',
    notes: 'Regular monthly customer (linked to your email to preview Customer Dashboard)',
    totalCreditGiven: 2000,
    totalRepaid: 500,
    outstandingBalance: 1500,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'customers', c2Id), {
    vendorId: params.vendor.vendorId,
    vendorShopName: clampStr(params.vendor.shopName, SCHEMA_LIMITS.NAME_MAX),
    customerUid: '',
    customerEmail: 'rahul.verma.shopdemo@example.com',
    name: 'Rahul Verma',
    phone: '+91 97654 32109',
    address: '8B Station Colony',
    notes: 'Weekly grain buyer — follow up on overdue balance',
    totalCreditGiven: 2000,
    totalRepaid: 0,
    outstandingBalance: 2000,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 4-6. Credits (3 docs)
  batch.set(doc(db, 'credits', cr1Id), {
    vendorId: params.vendor.vendorId,
    vendorShopName: clampStr(params.vendor.shopName, SCHEMA_LIMITS.NAME_MAX),
    customerId: c1Id,
    customerName: 'Priya Sharma',
    customerEmail: linkedEmail,
    customerUid: params.vendor.vendorId,
    items: 'Cooking oil (5L), wheat flour (10kg), sugar (2kg)',
    totalAmount: 1850,
    initialPayment: 350,
    principalBalance: 1500,
    amountRepaid: 500,
    lateFeeAmount: params.vendor.lateFeeAmount,
    gracePeriodDays: params.vendor.gracePeriodDays,
    lateFeeApplied: false,
    lateFeeReason: '',
    lateFeePolicySnapshot: policyText,
    remainingBalance: 1000,
    repaymentFrequency: 'weekly',
    purchaseDate: addDaysISO(today, -10),
    dueDate: addDaysISO(today, 4),
    status: 'partially_paid',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'credits', cr2Id), {
    vendorId: params.vendor.vendorId,
    vendorShopName: clampStr(params.vendor.shopName, SCHEMA_LIMITS.NAME_MAX),
    customerId: c2Id,
    customerName: 'Rahul Verma',
    customerEmail: 'rahul.verma.shopdemo@example.com',
    customerUid: '',
    items: 'Basmati rice bag (25kg) and mixed pulses',
    totalAmount: 2400,
    initialPayment: 400,
    principalBalance: 2000,
    amountRepaid: 0,
    lateFeeAmount: params.vendor.lateFeeAmount,
    gracePeriodDays: params.vendor.gracePeriodDays,
    lateFeeApplied: false,
    lateFeeReason: '',
    lateFeePolicySnapshot: policyText,
    remainingBalance: 2000,
    repaymentFrequency: 'biweekly',
    purchaseDate: addDaysISO(today, -20),
    dueDate: addDaysISO(today, -6),
    status: 'overdue',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'credits', cr3Id), {
    vendorId: params.vendor.vendorId,
    vendorShopName: clampStr(params.vendor.shopName, SCHEMA_LIMITS.NAME_MAX),
    customerId: c1Id,
    customerName: 'Priya Sharma',
    customerEmail: linkedEmail,
    customerUid: params.vendor.vendorId,
    items: 'Milk packs, butter, bread, and tea powder',
    totalAmount: 650,
    initialPayment: 150,
    principalBalance: 500,
    amountRepaid: 0,
    lateFeeAmount: params.vendor.lateFeeAmount,
    gracePeriodDays: params.vendor.gracePeriodDays,
    lateFeeApplied: false,
    lateFeeReason: '',
    lateFeePolicySnapshot: policyText,
    remainingBalance: 500,
    repaymentFrequency: 'monthly',
    purchaseDate: addDaysISO(today, -1),
    dueDate: addDaysISO(today, 14),
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 7-8. Repayment + lock key (2 docs)
  batch.set(doc(db, 'repaymentKeys', rk1Id), {
    vendorId: params.vendor.vendorId,
    creditId: cr1Id,
    repaymentId: rep1Id,
    createdBy: params.vendor.vendorId,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'repayments', rep1Id), {
    vendorId: params.vendor.vendorId,
    vendorShopName: clampStr(params.vendor.shopName, SCHEMA_LIMITS.NAME_MAX),
    creditId: cr1Id,
    customerId: c1Id,
    customerName: 'Priya Sharma',
    customerEmail: linkedEmail,
    customerUid: params.vendor.vendorId,
    amount: 500,
    paymentMethod: 'upi',
    referenceNo: 'UPI409821DEMO',
    receiptNumber: generateReceiptNumber(addDaysISO(today, -2), 'SM001'),
    paymentDate: addDaysISO(today, -2),
    notes: 'First partial installment via UPI',
    submittedBy: 'vendor',
    status: 'verified',
    verifiedBy: params.vendor.vendorId,
    verifiedAt: new Date().toISOString().slice(0, 19),
    rejectionReason: '',
    dedupeKey: rk1Id,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 9. Cash Sale (1 doc)
  batch.set(doc(db, 'sales', s1Id), {
    vendorId: params.vendor.vendorId,
    saleType: 'cash',
    amount: 3420,
    description: 'Daily counter cash sales (groceries & beverages)',
    customerId: '',
    customerName: '',
    creditId: '',
    saleDate: today,
    createdAt: serverTimestamp(),
  });

  // 10-11. Expenses (Wait: keep total NEW docs strictly <= 10! So 1 expense here: 2+3+2+1+1 = 9 new docs + 1 vendor update = 10 writes!)
  batch.set(doc(db, 'expenses', e1Id), {
    vendorId: params.vendor.vendorId,
    category: 'inventory',
    amount: 2150,
    description: 'Wholesale flour & edible oil restock',
    expenseDate: today,
    createdAt: serverTimestamp(),
  });

  void e2Id; // reserved

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'demo_seed');
  }
}
