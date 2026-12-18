# Security Specification: Microloan and Repayment Tracker for Small Vendors

## 1. Data Invariants
1. **Vendor Isolation**: Every `/customers`, `/credits`, `/repayments`, `/sales`, and `/expenses` document carries an immutable `vendorId` equal to the owning shop vendor's `request.auth.uid`. Vendors can never read or modify another vendor's records.
2. **Customer Isolation**: Customers can only read `/customers`, `/credits`, `/repayments`, and `/notifications` belonging to their own `customerUid == request.auth.uid` or verified `customerEmail == request.auth.token.email`. Customers can never read `/sales`, `/expenses`, or another customer's records.
3. **PII Isolation**: `/users/{userId}` stores personal `email` and `phone` and is strictly owner-only (`request.auth.uid == userId`). `/vendors/{vendorId}` excludes personal email addresses and prohibits `allow list` across other vendors.
4. **Payment Verification Integrity**: Customer-submitted repayments must be created with `submittedBy == 'customer'` and `status == 'pending_verification'`. Customers can never mark a repayment `verified` or alter credit balances.
5. **Terminal Repayment State**: Once a repayment status reaches `verified` or `rejected`, no further client updates are permitted.
6. **Duplicate Repayment Guard**: Every repayment creates a write-once lock document at `/repaymentKeys/{dedupeKey}` atomically with the repayment entry; updates and deletes to lock documents are forbidden.
7. **Server Timestamps & Strict Schemas**: `createdAt` (and `updatedAt` on mutable collections) must equal `request.time`. All string lengths, ID patterns (`^[a-zA-Z0-9_\-]+$`), enums, numeric bounds, and exact key allowlists are enforced via standalone `isValid*` helper functions on both `create` and `update`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on Credit Create**: Including `isApproved: true` inside `/credits/{id}` create payload. Must fail (`hasOnly`).
2. **Customer Self-Verification Attack**: Customer submits `/repayments/{id}` with `status: 'verified'` or updates a `pending_verification` repayment to `verified`. Must fail.
3. **Cross-Vendor Data Read**: Vendor A queries `/sales` or `/expenses` where `vendorId == VendorB`. Must fail.
4. **Cross-Customer Credit Read**: Customer A attempts `get` or `list` on `/credits` where `customerEmail == CustomerB`. Must fail.
5. **Unverified Email Spoofing**: Request with matching `customerEmail` token string but `email_verified == false`. Must fail.
6. **ID Poisoning Attack**: Creating a document with a 200-character or special-character document ID (`../../evil` or 1.5KB junk). Must fail (`isValidId`).
7. **Re-opening Terminal Repayment**: Vendor attempts to update a repayment whose `existing().status == 'verified'` back to `'pending_verification'`. Must fail.
8. **Balance Tampering by Customer**: Customer attempts `update` on `/credits/{id}` to set `remainingBalance: 0`. Must fail.
9. **Duplicate Repayment Key Overwrite**: Attacker attempts `update` or `delete` on `/repaymentKeys/{dedupeKey}` to replay a payment. Must fail.
10. **Client-Forged Timestamp**: Sending a backdated `createdAt` timestamp on `/expenses/{id}` create instead of `request.time`. Must fail.
11. **Immutable Ownership Hijack**: Vendor A updates `vendorId` on `/customers/{id}` to Vendor B's UID. Must fail.
12. **Negative Financial Value / Value Poisoning**: Sending `amount: -500` or a 10KB string in `description` on `/sales/{id}` or `/repayments/{id}`. Must fail.
