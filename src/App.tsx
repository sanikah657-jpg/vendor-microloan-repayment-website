import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import type { PortalRole, UserProfile, VendorProfile } from './types';
import { createVendorProfile, switchUserPortal, upsertUserProfile } from './services/dataService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthPortal, VendorOnboarding } from './components/AuthPortal';
import { VendorDashboard } from './components/vendor/VendorDashboard';
import { CustomerDashboard } from './components/customer/CustomerDashboard';

function AppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [vendorProfile, setVendorProfile] = useState<VendorProfile | null>(null);
  const [portal, setPortal] = useState<PortalRole>('vendor');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [profileLoading, setProfileLoading] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
      if (!fbUser) {
        setUserProfile(null);
        setVendorProfile(null);
        return;
      }
      setProfileLoading(true);
      try {
        const uSnap = await getDoc(doc(db, 'users', fbUser.uid));
        if (uSnap.exists()) {
          const uData = uSnap.data() as UserProfile;
          setUserProfile(uData);
          setPortal(uData.activePortal);
        }
        const vSnap = await getDoc(doc(db, 'vendors', fbUser.uid));
        if (vSnap.exists()) {
          setVendorProfile(vSnap.data() as VendorProfile);
        } else {
          setVendorProfile(null);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${fbUser.uid}`);
      } finally {
        setProfileLoading(false);
      }
    });
    return unsub;
  }, []);

  const handleSignIn = async (selectedRole: PortalRole) => {
    setAuthError('');
    setAuthLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const fbUser = cred.user;
      if (!fbUser.email) {
        throw new Error('Your Google account must provide a verified email address.');
      }
      const profile = await upsertUserProfile({
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName || fbUser.email.split('@')[0],
        activePortal: selectedRole,
      });
      setUserProfile(profile);
      setPortal(selectedRole);

      const vSnap = await getDoc(doc(db, 'vendors', fbUser.uid));
      setVendorProfile(vSnap.exists() ? (vSnap.data() as VendorProfile) : null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed. Please try again.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCreateVendor = async (data: {
    ownerName: string;
    shopName: string;
    category: string;
    phone: string;
    address: string;
  }) => {
    if (!user) return;
    setAuthError('');
    setAuthLoading(true);
    try {
      const created = await createVendorProfile({ vendorId: user.uid, ...data });
      setVendorProfile(created);
      setPortal('vendor');
      await switchUserPortal(user.uid, 'vendor');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not create vendor shop profile.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSwitchPortal = async (next: PortalRole) => {
    if (!user) return;
    setPortal(next);
    if (userProfile) {
      setUserProfile({ ...userProfile, activePortal: next });
      try {
        await switchUserPortal(user.uid, next);
      } catch {
        // Non-fatal UI switch fallback
      }
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setUser(null);
    setUserProfile(null);
    setVendorProfile(null);
    setAuthError('');
  };

  if (!authReady || profileLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-600 font-medium">Loading Microloan Tracker...</div>
      </div>
    );
  }

  if (!user) {
    return <AuthPortal loading={authLoading} error={authError} onSignIn={handleSignIn} />;
  }

  if (portal === 'vendor') {
    if (!vendorProfile) {
      return (
        <VendorOnboarding
          defaultOwnerName={userProfile?.displayName || user.displayName || ''}
          submitting={authLoading}
          error={authError}
          onSubmit={handleCreateVendor}
          onBack={() => handleSwitchPortal('customer')}
        />
      );
    }
    return (
      <VendorDashboard
        vendor={vendorProfile}
        userEmail={user.email || ''}
        onVendorUpdated={setVendorProfile}
        onSwitchPortal={() => handleSwitchPortal('customer')}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <CustomerDashboard
      userUid={user.uid}
      userEmail={user.email || ''}
      userName={userProfile?.displayName || user.displayName || user.email || 'Customer'}
      onSwitchPortal={() => handleSwitchPortal('vendor')}
      onSignOut={handleSignOut}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
