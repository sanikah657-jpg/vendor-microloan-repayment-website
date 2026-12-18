import React, { useState } from 'react';
import { Store, UserRound, ArrowRight, ShieldCheck, BookOpen, ReceiptIndianRupee } from 'lucide-react';
import type { PortalRole } from '../types';

export function AuthPortal({
  loading,
  error,
  onSignIn,
}: {
  loading: boolean;
  error: string;
  onSignIn: (role: PortalRole) => void;
}) {
  const [selectedInfo, setSelectedInfo] = useState<'overview' | 'how'>('overview');

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar Contract: Brand | Nav links | 1 Primary action */}
      <header className="bg-white border-b border-slate-200 px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
        <a href="#top" className="font-display font-bold text-lg tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          MicroLoan Tracker
        </a>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <button
            type="button"
            onClick={() => setSelectedInfo('overview')}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              selectedInfo === 'overview' ? 'text-slate-900 underline underline-offset-4' : 'hover:text-slate-900'
            }`}
          >
            Portals
          </button>
          <button
            type="button"
            onClick={() => setSelectedInfo('how')}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              selectedInfo === 'how' ? 'text-slate-900 underline underline-offset-4' : 'hover:text-slate-900'
            }`}
          >
            How It Works
          </button>
        </nav>
        <button
          type="button"
          disabled={loading}
          onClick={() => onSignIn('vendor')}
          className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          {loading ? 'Signing in...' : 'Vendor Sign In'}
        </button>
      </header>

      <main id="top" className="flex-1 max-w-6xl w-full mx-auto px-6 lg:px-10 py-10 lg:py-16">
        <div className="max-w-2xl mb-10">
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
            Microloan and Repayment Tracker for Small Vendors
          </h1>
          <p className="text-base text-slate-600 mt-3 leading-relaxed">
            Record customer credit purchases, verify repayments before updating balances, track daily sales and expenses, and keep both shops and customers informed from one shared database.
          </p>
        </div>

        {error ? (
          <div className="mb-6 bg-red-50 border border-red-200 text-red-800 rounded-lg px-4 py-3 text-sm">
            {error}
          </div>
        ) : null}

        {selectedInfo === 'overview' ? (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
              {/* Vendor Portal Card - Green & White */}
              <div className="bg-white border border-slate-200 rounded-xl p-7 flex flex-col justify-between">
                <div>
                  <div className="w-11 h-11 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center mb-5">
                    <Store className="w-5 h-5" />
                  </div>
                  <div className="text-xs font-medium text-emerald-700 mb-1">Green &amp; White Shop Workspace</div>
                  <h2 className="font-display text-xl font-semibold text-slate-900">Vendor Dashboard</h2>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    Built for small shop owners to manage credit customers, confirm repayments, apply disclosed late fees, and monitor daily cash flow and net profit.
                  </p>
                  <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
                    <li className="flex items-start gap-2.5">
                      <span className="text-emerald-700 font-semibold">·</span>
                      <span>Customer ledger with credit history and live balances</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="text-emerald-700 font-semibold">·</span>
                      <span>Verify customer-submitted payments before updating dues</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="text-emerald-700 font-semibold">·</span>
                      <span>Agreed ₹10 one-time late fee with 3-day grace period</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="text-emerald-700 font-semibold">·</span>
                      <span>Daily cash/credit sales, expenses, and profit reports</span>
                    </li>
                  </ul>
                </div>

                <div className="mt-7 pt-5 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onSignIn('vendor')}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-60"
                  >
                    Continue as Vendor with Google
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Customer Portal Card - Blue & White */}
              <div className="bg-white border border-slate-200 rounded-xl p-7 flex flex-col justify-between">
                <div>
                  <div className="w-11 h-11 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center mb-5">
                    <UserRound className="w-5 h-5" />
                  </div>
                  <div className="text-xs font-medium text-blue-700 mb-1">Blue &amp; White Personal Workspace</div>
                  <h2 className="font-display text-xl font-semibold text-slate-900">Customer Dashboard</h2>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    See every participating shop you have purchased from on credit, track repayment schedules, submit payment confirmations, and download receipts.
                  </p>
                  <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
                    <li className="flex items-start gap-2.5">
                      <span className="text-blue-700 font-semibold">·</span>
                      <span>Private view restricted strictly to your own credit records</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="text-blue-700 font-semibold">·</span>
                      <span>Original purchase, initial payment, repaid &amp; remaining balance</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="text-blue-700 font-semibold">·</span>
                      <span>Transparent late fee breakdown with grace period reason</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="text-blue-700 font-semibold">·</span>
                      <span>Submit payment proofs and download verified receipts</span>
                    </li>
                  </ul>
                </div>

                <div className="mt-7 pt-5 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onSignIn('customer')}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors disabled:opacity-60"
                  >
                    Continue as Customer with Google
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* 3-column concise trust strip */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-8">
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Role-Isolated Access</h3>
                  <p className="text-xs text-slate-600 mt-1">Vendors only see their shop data; customers only see credit linked to their verified email.</p>
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start gap-3">
                <BookOpen className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Duplicate-Proof Payments</h3>
                  <p className="text-xs text-slate-600 mt-1">Atomic reference locks prevent double-recorded repayments across both dashboards.</p>
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start gap-3">
                <ReceiptIndianRupee className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Clear Late Fee Disclosure</h3>
                  <p className="text-xs text-slate-600 mt-1">Late charges (default ₹10 after 3-day grace) are shown separately with reason and policy.</p>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-7 grid grid-cols-1 md:grid-cols-3 gap-8">
            <div>
              <div className="text-xs font-semibold text-emerald-700 mb-1">01. Setup Shop &amp; Register</div>
              <h3 className="text-base font-semibold text-slate-900">Vendor records credit</h3>
              <p className="text-sm text-slate-600 mt-2">
                A vendor registers a customer with their email, records products sold on credit, initial payment, due date, and disclosed late fee policy.
              </p>
            </div>
            <div>
              <div className="text-xs font-semibold text-blue-700 mb-1">02. Track &amp; Submit</div>
              <h3 className="text-base font-semibold text-slate-900">Customer confirms payment</h3>
              <p className="text-sm text-slate-600 mt-2">
                Signing in with that matching Google email gives the customer live access to balances, due dates, and a form to submit payment proofs.
              </p>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-900 mb-1">03. Verify &amp; Report</div>
              <h3 className="text-base font-semibold text-slate-900">Vendor approves &amp; updates</h3>
              <p className="text-sm text-slate-600 mt-2">
                The vendor verifies the incoming payment. Balances update automatically, receipts become downloadable, and financial reports stay current.
              </p>
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white px-6 lg:px-10 py-4 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span>Microloan and Repayment Tracker for Small Vendors</span>
        <span>Apply late fees only where agreed and legally permitted</span>
      </footer>
    </div>
  );
}

export function VendorOnboarding({
  defaultOwnerName,
  submitting,
  error,
  onSubmit,
  onBack,
}: {
  defaultOwnerName: string;
  submitting: boolean;
  error: string;
  onSubmit: (data: { ownerName: string; shopName: string; category: string; phone: string; address: string }) => void;
  onBack: () => void;
}) {
  const [ownerName, setOwnerName] = useState(defaultOwnerName);
  const [shopName, setShopName] = useState('');
  const [category, setCategory] = useState('Grocery / Kirana');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');

  return (
    <div className="min-h-screen bg-emerald-50/40 flex items-center justify-center p-6">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-7">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <Store className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-lg font-semibold text-slate-900">Set up your shop profile</h1>
            <p className="text-xs text-slate-500">Default late fee starts at ₹10 with a 3-day grace period (editable anytime).</p>
          </div>
        </div>

        {error ? (
          <div className="mb-4 bg-red-50 border border-red-200 text-red-800 rounded-lg px-3 py-2 text-xs">
            {error}
          </div>
        ) : null}

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit({ ownerName, shopName, category, phone, address });
          }}
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Shop Name *</label>
            <input
              required
              maxLength={120}
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="e.g. Shree Ganesh Kirana Store"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Owner Name *</label>
              <input
                required
                maxLength={120}
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Shop Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              >
                <option>Grocery / Kirana</option>
                <option>Dairy &amp; Bakery</option>
                <option>Medical / Pharmacy</option>
                <option>Hardware &amp; Electrical</option>
                <option>Clothing &amp; Tailoring</option>
                <option>Vegetables &amp; Fruits</option>
                <option>General Store</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Business Phone</label>
            <input
              maxLength={24}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Shop Address</label>
            <input
              maxLength={250}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, area, city"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-3">
            <button
              type="button"
              onClick={onBack}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
            >
              Switch to Customer
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-60"
            >
              {submitting ? 'Creating Shop...' : 'Open Vendor Dashboard'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
