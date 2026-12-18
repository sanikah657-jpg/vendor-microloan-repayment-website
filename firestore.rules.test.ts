/**
 * Security Rules Specification Test Suite (Dirty Dozen Payloads)
 * Reference test suite matching security_spec.md invariants.
 * Run against the Firestore Emulator with @firebase/rules-unit-testing if installed locally.
 */

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Shadow field injection on /credits create', expect: 'PERMISSION_DENIED' },
  { id: 2, name: 'Customer self-verification of /repayments', expect: 'PERMISSION_DENIED' },
  { id: 3, name: 'Cross-vendor read of /sales or /expenses', expect: 'PERMISSION_DENIED' },
  { id: 4, name: 'Cross-customer read of /credits', expect: 'PERMISSION_DENIED' },
  { id: 5, name: 'Unverified email token spoofing', expect: 'PERMISSION_DENIED' },
  { id: 6, name: 'ID poisoning (>128 chars or invalid regex)', expect: 'PERMISSION_DENIED' },
  { id: 7, name: 'Re-opening terminal verified repayment', expect: 'PERMISSION_DENIED' },
  { id: 8, name: 'Customer balance tampering on /credits update', expect: 'PERMISSION_DENIED' },
  { id: 9, name: 'Duplicate /repaymentKeys overwrite or delete', expect: 'PERMISSION_DENIED' },
  { id: 10, name: 'Client-forged createdAt timestamp on /expenses', expect: 'PERMISSION_DENIED' },
  { id: 11, name: 'Immutable vendorId hijack on /customers update', expect: 'PERMISSION_DENIED' },
  { id: 12, name: 'Negative amount or oversized string on /sales', expect: 'PERMISSION_DENIED' },
] as const;
