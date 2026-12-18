import type { Timestamp } from 'firebase/firestore';

export type PortalRole = 'vendor' | 'customer';
export type RepaymentFrequency = 'one-time' | 'weekly' | 'biweekly' | 'monthly';
export type CreditStatus = 'active' | 'partially_paid' | 'overdue' | 'paid';
export type PaymentMethod = 'cash' | 'upi' | 'bank_transfer' | 'card' | 'other';
export type RepaymentStatus = 'pending_verification' | 'verified' | 'rejected';
export type SaleType = 'cash' | 'credit';
export type ExpenseCategory =
  | 'inventory'
  | 'rent'
  | 'electricity'
  | 'salaries'
  | 'transportation'
  | 'miscellaneous';
export type NotificationType =
  | 'upcoming_due'
  | 'overdue'
  | 'payment_confirmed'
  | 'payment_submitted'
  | 'payment_rejected'
  | 'late_fee'
  | 'credit_recorded';

export const SCHEMA_LIMITS = {
  NAME_MAX: 120,
  EMAIL_MAX: 160,
  PHONE_MAX: 24,
  ADDRESS_MAX: 250,
  CATEGORY_MAX: 80,
  NOTES_MAX: 300,
  ITEMS_MAX: 400,
  DESC_MAX: 200,
  REPAYMENT_NOTES_MAX: 250,
  REASON_MAX: 240,
  POLICY_MAX: 300,
  REF_MAX: 80,
  RECEIPT_MAX: 60,
  NOTIF_TITLE_MAX: 120,
  NOTIF_MSG_MAX: 400,
  LATE_FEE_MAX: 5000,
  GRACE_DAYS_MAX: 60,
  AMOUNT_MAX: 100000000,
  DATE_REGEX: /^\d{4}-\d{2}-\d{2}$/,
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
} as const;

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  activePortal: PortalRole;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface VendorProfile {
  vendorId: string;
  ownerName: string;
  shopName: string;
  category: string;
  phone: string;
  address: string;
  lateFeeEnabled: boolean;
  lateFeeAmount: number;
  gracePeriodDays: number;
  lateFeePolicyNote: string;
  demoSeeded: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CustomerRecord {
  id: string;
  vendorId: string;
  vendorShopName: string;
  customerUid: string;
  customerEmail: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  totalCreditGiven: number;
  totalRepaid: number;
  outstandingBalance: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CreditEntry {
  id: string;
  vendorId: string;
  vendorShopName: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerUid: string;
  items: string;
  totalAmount: number;
  initialPayment: number;
  principalBalance: number;
  amountRepaid: number;
  lateFeeAmount: number;
  gracePeriodDays: number;
  lateFeeApplied: boolean;
  lateFeeReason: string;
  lateFeePolicySnapshot: string;
  remainingBalance: number;
  repaymentFrequency: RepaymentFrequency;
  purchaseDate: string;
  dueDate: string;
  status: CreditStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Repayment {
  id: string;
  vendorId: string;
  vendorShopName: string;
  creditId: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerUid: string;
  amount: number;
  paymentMethod: PaymentMethod;
  referenceNo: string;
  receiptNumber: string;
  paymentDate: string;
  notes: string;
  submittedBy: PortalRole;
  status: RepaymentStatus;
  verifiedBy: string;
  verifiedAt: string;
  rejectionReason: string;
  dedupeKey: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SaleRecord {
  id: string;
  vendorId: string;
  saleType: SaleType;
  amount: number;
  description: string;
  customerId: string;
  customerName: string;
  creditId: string;
  saleDate: string;
  createdAt?: Timestamp;
}

export interface ExpenseRecord {
  id: string;
  vendorId: string;
  category: ExpenseCategory;
  amount: number;
  description: string;
  expenseDate: string;
  createdAt?: Timestamp;
}

export interface NotificationItem {
  id: string;
  vendorId: string;
  recipientRole: PortalRole;
  recipientUid: string;
  recipientEmail: string;
  title: string;
  message: string;
  type: NotificationType;
  relatedId: string;
  read: boolean;
  createdAt?: Timestamp;
}

export const DEFAULT_LATE_FEE_POLICY =
  'A one-time late fee of ₹10 applies only after the 3-day grace period past the due date, strictly where agreed in advance and permitted by local law.';

export const EXPENSE_CATEGORIES: { value: ExpenseCategory; label: string }[] = [
  { value: 'inventory', label: 'Inventory Purchases' },
  { value: 'rent', label: 'Rent' },
  { value: 'electricity', label: 'Electricity' },
  { value: 'salaries', label: 'Salaries' },
  { value: 'transportation', label: 'Transportation' },
  { value: 'miscellaneous', label: 'Miscellaneous' },
];

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'card', label: 'Card' },
  { value: 'other', label: 'Other' },
];

export const REPAYMENT_FREQUENCIES: { value: RepaymentFrequency; label: string }[] = [
  { value: 'one-time', label: 'One-time' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Bi-weekly' },
  { value: 'monthly', label: 'Monthly' },
];
