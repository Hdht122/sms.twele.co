import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  Bell,
  CheckCircle2,
  ChevronRight,
  History,
  LayoutGrid,
  Menu,
  MessageSquareText,
  Smartphone,
  X,
} from 'lucide-react';
import { AppBackground } from './components/AppBackground';
import type { DigitalBillMode, DigitalServiceKind } from './components/DigitalServicesView';
import { LoginPortal } from './components/LoginPortal';
import { OfflineIndicator } from './components/OfflineIndicator';
import type { OwnerTotpStatusSnapshot } from './components/OwnerTotpVerifyGate';
import { PlusVerifyHome } from './components/PlusVerifyHome';
import { PullToRefresh } from './components/PullToRefresh';
import { TweleBrandLogo } from './components/TweleBrandLogo';
import { UserAvatar } from './components/UserAvatar';

const ActiveNumberInbox = lazy(() =>
  import('./components/ActiveNumberInbox').then((m) => ({ default: m.ActiveNumberInbox }))
);
const AdminDashboardView = lazy(() =>
  import('./components/AdminDashboardView').then((m) => ({ default: m.AdminDashboardView }))
);
const BuyNumberHome = lazy(() =>
  import('./components/BuyNumberHome').then((m) => ({ default: m.BuyNumberHome }))
);
const DigitalServicesView = lazy(() =>
  import('./components/DigitalServicesView').then((m) => ({ default: m.DigitalServicesView }))
);
const EmailOtpVerifyGate = lazy(() =>
  import('./components/EmailOtpVerifyGate').then((m) => ({ default: m.EmailOtpVerifyGate }))
);
const FundWalletModal = lazy(() =>
  import('./components/FundWalletModal').then((m) => ({ default: m.FundWalletModal }))
);
const GetAppModal = lazy(() =>
  import('./components/GetAppModal').then((m) => ({ default: m.GetAppModal }))
);
const OrderHistoryView = lazy(() =>
  import('./components/OrderHistoryView').then((m) => ({ default: m.OrderHistoryView }))
);
const OwnerTotpSetupModal = lazy(() =>
  import('./components/OwnerTotpSetupModal').then((m) => ({ default: m.OwnerTotpSetupModal }))
);
const OwnerTotpVerifyGate = lazy(() =>
  import('./components/OwnerTotpVerifyGate').then((m) => ({ default: m.OwnerTotpVerifyGate }))
);
const ProfileView = lazy(() =>
  import('./components/ProfileView').then((m) => ({ default: m.ProfileView }))
);
const SideDrawerMenu = lazy(() =>
  import('./components/SideDrawerMenu').then((m) => ({ default: m.SideDrawerMenu }))
);
const SocialBoostView = lazy(() =>
  import('./components/SocialBoostView').then((m) => ({ default: m.SocialBoostView }))
);
const StaffInvitePortal = lazy(() =>
  import('./components/StaffInvitePortal').then((m) => ({ default: m.StaffInvitePortal }))
);
const SupportView = lazy(() =>
  import('./components/SupportView').then((m) => ({ default: m.SupportView }))
);
const TutorialView = lazy(() =>
  import('./components/TutorialView').then((m) => ({ default: m.TutorialView }))
);

const CACHED_PROFILE_KEY = 'twelesms_profile_cache_v1';

function readAnyCachedUserProfile(): UserProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CACHED_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    if (parsed && typeof parsed.uid === 'string' && parsed.uid && typeof parsed.email === 'string') {
      return {
        uid: parsed.uid,
        email: parsed.email,
        displayName: String(parsed.displayName || 'Account User'),
        username: String(parsed.username || ''),
        photoURL: parsed.photoURL ?? null,
        balanceCents: Number(parsed.balanceCents ?? 0),
        createdAt: String(parsed.createdAt || new Date().toISOString()),
        updatedAt: String(parsed.updatedAt || new Date().toISOString()),
      };
    }
  } catch {
    // Ignore cache errors
  }
  return null;
}

function readCachedUserProfile(uid: string): UserProfile | null {
  const cached = readAnyCachedUserProfile();
  return cached && cached.uid === uid ? cached : null;
}

function buildOptimisticUserProfile(nextUser: User): UserProfile {
  const email = (nextUser.email || '').trim();
  const displayName = (nextUser.displayName || email.split('@')[0] || 'Account User').trim();
  const nowIso = new Date().toISOString();
  return {
    uid: nextUser.uid,
    email,
    displayName,
    username: buildDefaultUsername(displayName, email, nextUser.uid),
    photoURL: nextUser.photoURL ?? null,
    balanceCents: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

function writeCachedUserProfile(profile: UserProfile | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!profile) {
      localStorage.removeItem(CACHED_PROFILE_KEY);
    } else {
      localStorage.setItem(CACHED_PROFILE_KEY, JSON.stringify(profile));
    }
  } catch {
    // Ignore storage quota errors
  }
}

const LazyFallback = (
  <div className="w-full min-h-[240px] flex items-center justify-center py-12">
    <div
      aria-label="Loading view"
      className="w-7 h-7 rounded-full border-[3px] border-purple-100 border-t-[#7C3AED] animate-spin"
    />
  </div>
);
import { usePWAInstall } from './hooks/usePWAInstall';
import { auth, db } from './firebase';
import { authedFetchJson } from './lib/authedFetch';
import { formatNaira, normalizeAddress } from './lib/catalog';
import {
  cancelLiveProviderOrder,
  finishLiveProviderOrder,
  isLiveSmsProvider,
  pollLiveOrderMessages,
  requestNumberFromBackend,
} from './lib/smsClient';
import {
  playOtpArrivalDing,
  playSuccessDing,
  primeNotificationAudio,
} from './lib/soundEffects';
import { buildDefaultUsername } from './lib/usernameAuth';
import {
  clearBiometricSessionUnlocked,
  isBiometricSessionUnlockedForUid,
  loadLocalBiometricProfile,
  markBiometricSessionUnlocked,
} from './lib/webauthnClient';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  completeOrder,
  createSupportTicket,
  deductWalletBalance,
  deleteSupportTicket,
  ensureUserProfile,
  fetchUserWorkspaceFromServer,
  getUserAdminRole,
  mapChannelDoc,
  mapMessageDoc,
  mapOrderDoc,
  mapPlatformSettingsDoc,
  mapTicketDoc,
  provisionVirtualChannel,
  recordVerificationMessage,
  refundOrderAndChannel,
  renewRentedChannel,
  tsToIso,
  updateUserDisplayName,
  updateUserPhotoURL,
  updateUserUsername,
  updateVoiceRouting,
} from './services/firestoreService';
import type {
  AdminRole,
  Channel,
  ChannelType,
  OrderRecord,
  PlatformSettings,
  RentalMode,
  RentalTier,
  ServiceScope,
  SupportTicket,
  SupportTicketType,
  UserProfile,
  VerificationMessage,
  VoiceRouting,
  WalletTransactionRecord,
} from './types';

type BottomTab = 'home' | 'buy-numbers' | 'history' | 'support' | 'tutorial' | 'profile' | 'admin';
type HomeSection = 'dashboard' | 'inbox' | 'services' | 'social-boost';

const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  exchangeRateNgn: 1650,
  markupNgn: 350,
  airtimeMarkupPercent: 0,
  dataMarkupNgn: 50,
  billsFeeNgn: 100,
  socialMarkupPercent: 65,
  bankName: 'Moniepoint',
  smsProvider: 'smspool',
};

function isAdminPath(): boolean {
  try {
    const cleanPath = window.location.pathname.replace(/\/+$/, '');
    return cleanPath === '/admin' || cleanPath === '/admin/owner-dashboard';
  } catch {
    return false;
  }
}

function readStaffInviteFromUrl(): { token: string; email: string } | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('staff_invite')?.trim() || '';
    const email = params.get('email')?.trim().toLowerCase() || '';
    if (token.length >= 16 && email.includes('@')) {
      return { token, email };
    }
  } catch {
    // Ignore URL parsing errors
  }
  return null;
}

export default function App() {
  const initialCachedProfileRef = useRef<UserProfile | null>(readAnyCachedUserProfile());
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(() => auth.currentUser);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(
    () => initialCachedProfileRef.current
  );
  const [isBalanceSyncing, setIsBalanceSyncing] = useState<boolean>(
    () => Boolean(initialCachedProfileRef.current || auth.currentUser)
  );
  const [channels, setChannels] = useState<Channel[]>([]);
  const [messages, setMessages] = useState<VerificationMessage[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [walletTransactions, setWalletTransactions] = useState<WalletTransactionRecord[]>([]);

  const [activeTab, setActiveTab] = useState<BottomTab>('home');
  const [homeSection, setHomeSection] = useState<HomeSection>('dashboard');
  const [digitalService, setDigitalService] = useState<DigitalServiceKind>('airtime-bills');
  const [digitalBillMode, setDigitalBillMode] = useState<DigitalBillMode>('airtime');
  const [serviceAvailability, setServiceAvailability] = useState<
    Partial<Record<DigitalServiceKind, boolean>>
  >({ 'airtime-bills': true });
  const [inboxInitialSubTab, setInboxInitialSubTab] = useState<'active' | 'rent'>('active');
  const [selectedChannelId, setSelectedChannelId] = useState<string | 'all'>('all');
  const [openedFromHistory, setOpenedFromHistory] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [lastSeenNotifMs, setLastSeenNotifMs] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('twelesms_notif_seen_v1');
      return saved ? Number(saved) || 0 : 0;
    } catch {
      return 0;
    }
  });
  const [isFundModalOpen, setIsFundModalOpen] = useState(false);
  const [isGetAppModalOpen, setIsGetAppModalOpen] = useState(false);
  const {
    isInstallable: isPwaInstallable,
    isInstalled: isPwaInstalled,
    platform: pwaPlatform,
    install: promptPwaInstall,
  } = usePWAInstall();
  const [adminRole, setAdminRole] = useState<AdminRole | null>(null);
  const [wantsAdminRoute, setWantsAdminRoute] = useState<boolean>(() => isAdminPath());
  const [isEmailVerified, setIsEmailVerified] = useState<boolean>(
    () => Boolean(initialCachedProfileRef.current)
  );
  const [isUserOtpVerified, setIsUserOtpVerified] = useState<boolean>(
    () => Boolean(initialCachedProfileRef.current)
  );
  const [isOwnerTotpVerified, setIsOwnerTotpVerified] = useState<boolean>(false);
  const [ownerTotpStatus, setOwnerTotpStatus] = useState<OwnerTotpStatusSnapshot | null>(null);
  const [isStaffOtpVerified, setIsStaffOtpVerified] = useState<boolean>(false);
  const [isOwnerTotpModalOpen, setIsOwnerTotpModalOpen] = useState<boolean>(false);
  const [isBiometricLaunchLocked, setIsBiometricLaunchLocked] = useState<boolean>(() => {
    const cached = initialCachedProfileRef.current;
    const enrolledOnDevice = loadLocalBiometricProfile();
    if (!cached || !enrolledOnDevice) return false;
    return (
      enrolledOnDevice.uid === cached.uid &&
      !isBiometricSessionUnlockedForUid(cached.uid)
    );
  });
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState<string | null>(null);
  const appHiddenAtMsRef = useRef<number | null>(null);
  const [pendingStaffInvite, setPendingStaffInvite] = useState<{
    token: string;
    email: string;
  } | null>(() => readStaffInviteFromUrl());
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(
    DEFAULT_PLATFORM_SETTINGS
  );
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);
  const [isRetryingProfile, setIsRetryingProfile] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const channelsRef = useRef<Channel[]>([]);
  const messagesRef = useRef<VerificationMessage[]>([]);
  const ordersRef = useRef<OrderRecord[]>([]);
  const recentClientDispatchesRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    channelsRef.current = channels;
  }, [channels]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2600);
  }, []);

  const loadUserSession = useCallback(async (nextUser: User) => {
    setProfileLoadError(null);
    try {
      const isOwnerAcct =
        (nextUser.email || '').trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

      const fetchOwnerStatus = async (): Promise<OwnerTotpStatusSnapshot | null> => {
        if (!isOwnerAcct) return null;
        try {
          const token = await nextUser.getIdToken();
          const timeoutSignal =
            typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
              ? AbortSignal.timeout(6000)
              : undefined;
          const res = await fetch('/api/auth/owner/totp-status', {
            headers: { Authorization: `Bearer ${token}` },
            ...(timeoutSignal ? { signal: timeoutSignal } : {}),
          });
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            totpEnabled?: boolean;
            remainingBackupCodes?: number;
            sessionTotpVerified?: boolean;
            adminReady?: boolean;
          };
          if (!res.ok || !data.ok) return null;
          return {
            totpEnabled: Boolean(data.totpEnabled),
            adminReady: data.adminReady !== false,
            remainingBackupCodes: Number(data.remainingBackupCodes ?? 0),
            sessionTotpVerified: Boolean(data.sessionTotpVerified),
          };
        } catch {
          return null;
        }
      };

      const fetchServerRole = async (): Promise<AdminRole | null> => {
        if (isOwnerAcct) return null;
        try {
          const token = await nextUser.getIdToken();
          const timeoutSignal =
            typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
              ? AbortSignal.timeout(6000)
              : undefined;
          const res = await fetch('/api/auth/session-role', {
            headers: { Authorization: `Bearer ${token}` },
            ...(timeoutSignal ? { signal: timeoutSignal } : {}),
          });
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            role?: string;
          };
          if (res.ok && data.ok && data.role === 'staff') {
            return 'staff';
          }
        } catch {
          // Ignore network fallback errors
        }
        return null;
      };

      const [profile, serverRole, totpSnap] = await Promise.all([
        ensureUserProfile(nextUser),
        fetchServerRole(),
        fetchOwnerStatus(),
      ]);
      const role: AdminRole | null = isOwnerAcct
        ? 'owner'
        : serverRole ?? (await getUserAdminRole(nextUser).catch(() => null));
      setOwnerTotpStatus(totpSnap);
      if (totpSnap?.sessionTotpVerified || totpSnap?.adminReady === false) {
        setIsOwnerTotpVerified(true);
      }
      setUserProfile(profile);
      setIsBalanceSyncing(false);
      setAdminRole(role);
      if (role) {
        setActiveTab('admin');
      }
    } catch (err) {
      setIsBalanceSyncing(false);
      // Only show a connection interruption notice if we have no profile at all
      const msg = err instanceof Error ? err.message : 'Unable to reach database.';
      setProfileLoadError(
        msg.toLowerCase().includes('offline') || msg.toLowerCase().includes('unavailable')
          ? 'Could not reach Twele servers. Please check your internet connection and tap Retry.'
          : 'Unable to load your account right now. Please tap Retry.'
      );
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setIsEmailVerified(false);
        writeCachedUserProfile(null);
        setUserProfile(null);
        setIsBalanceSyncing(false);
        setAdminRole(null);
        setIsUserOtpVerified(false);
        setIsOwnerTotpVerified(false);
        setOwnerTotpStatus(null);
        setIsStaffOtpVerified(false);
        setIsOwnerTotpModalOpen(false);
        setIsBiometricLaunchLocked(false);
        setProfileLoadError(null);
        setActiveTab('home');
        setHomeSection('dashboard');
        setChannels([]);
        setMessages([]);
        setOrders([]);
        setTickets([]);
        setAuthReady(true);
        return;
      }

      // Immediate Face ID lock check: if enrolled on this device and not yet unlocked this session
      const enrolledOnDevice = loadLocalBiometricProfile();
      const shouldLockWithFaceId =
        Boolean(enrolledOnDevice && enrolledOnDevice.uid === nextUser.uid) &&
        !isBiometricSessionUnlockedForUid(nextUser.uid);
      setIsBiometricLaunchLocked(shouldLockWithFaceId);

      setSessionExpiredNotice(null);
      try {
        sessionStorage.setItem('twelesms_last_activity_v1', String(Date.now()));
      } catch {
        // Ignore storage restrictions
      }

      const isOwnerAcct =
        (nextUser.email || '').trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

      // Immediately hydrate UI with cached or optimistic profile so screen NEVER freezes on network/Firestore
      const cached = readCachedUserProfile(nextUser.uid);
      setIsEmailVerified(Boolean(nextUser.emailVerified || cached));
      if (cached) {
        setIsUserOtpVerified(true);
      }
      setUserProfile((prev) => {
        if (prev && prev.uid === nextUser.uid) return prev;
        return cached || buildOptimisticUserProfile(nextUser);
      });
      setIsBalanceSyncing(true);
      if (isOwnerAcct) {
        setAdminRole('owner');
        setActiveTab('admin');
      }
      setAuthReady(true);

      // Refresh custom claims and live profile/balance asynchronously in the background
      void (async () => {
        try {
          const tokenResult = await nextUser.getIdTokenResult();
          const isWebAuthn = tokenResult.claims.webauthnVerified === true;
          const hasOtpClaim = tokenResult.claims.otpVerified === true;
          if (isWebAuthn) {
            setIsEmailVerified(true);
          }
          setIsOwnerTotpVerified(
            isOwnerAcct ? tokenResult.claims.totpVerified === true || isWebAuthn : true
          );
          setIsStaffOtpVerified(hasOtpClaim || isWebAuthn);
          setIsUserOtpVerified(hasOtpClaim || isWebAuthn);
        } catch {
          setIsOwnerTotpVerified(!isOwnerAcct);
          setIsStaffOtpVerified(false);
          setIsUserOtpVerified(false);
        }
        await loadUserSession(nextUser);
      })();
    });
    return unsubscribe;
  }, [loadUserSession]);

  // Re-lock with Face ID when returning to the Home Screen app after spending >= 45s in the background
  useEffect(() => {
    if (!user) return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        appHiddenAtMsRef.current = Date.now();
        return;
      }
      if (document.visibilityState === 'visible') {
        const hiddenAt = appHiddenAtMsRef.current;
        appHiddenAtMsRef.current = null;
        if (hiddenAt && Date.now() - hiddenAt >= 45 * 1000) {
          const enrolledOnDevice = loadLocalBiometricProfile();
          if (enrolledOnDevice && enrolledOnDevice.uid === user.uid) {
            clearBiometricSessionUnlocked();
            setIsBiometricLaunchLocked(true);
          }
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [user]);

  // Role-based Inactivity Auto-Logout Timers (Client + Server Heartbeat):
  // Regular User: 30 minutes | Staff Admin: 1 hour | Owner Admin: 2 hours
  useEffect(() => {
    if (!user) return;
    const isOwnerAcct =
      (user.email || '').trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
    const roleKey: 'owner' | 'staff' | 'user' = isOwnerAcct
      ? 'owner'
      : adminRole === 'staff'
        ? 'staff'
        : 'user';
    const timeoutMs =
      roleKey === 'owner'
        ? 120 * 60 * 1000
        : roleKey === 'staff'
          ? 60 * 60 * 1000
          : 30 * 60 * 1000;
    const timeoutLabel =
      roleKey === 'owner' ? '2 hours' : roleKey === 'staff' ? '1 hour' : '30 minutes';

    const STORAGE_KEY = 'twelesms_last_activity_v1';
    let lastActivityAt = Date.now();
    try {
      const stored = Number(sessionStorage.getItem(STORAGE_KEY) || 0);
      if (stored > 0 && Date.now() - stored < timeoutMs) {
        lastActivityAt = stored;
      } else {
        sessionStorage.setItem(STORAGE_KEY, String(lastActivityAt));
      }
    } catch {
      // Ignore storage errors
    }

    let lastWriteAt = 0;
    let lastHeartbeatAt = Date.now();
    let expiredTriggered = false;

    const triggerIdleLogout = async (customReason?: string) => {
      if (expiredTriggered) return;
      expiredTriggered = true;
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      try {
        const token = await user.getIdToken();
        void fetch('/api/auth/session-logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      } catch {
        // Ignore token errors during logout
      }
      setSessionExpiredNotice(
        customReason ||
          `You were automatically signed out after ${timeoutLabel} of inactivity. Please sign in again with Face ID or your email and password.`
      );
      await signOut(auth).catch(() => {});
    };

    const recordActivity = () => {
      const now = Date.now();
      lastActivityAt = now;
      if (now - lastWriteAt > 5000) {
        lastWriteAt = now;
        try {
          sessionStorage.setItem(STORAGE_KEY, String(now));
        } catch {
          // Ignore storage errors
        }
      }
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
      'click',
      'scroll',
    ];
    events.forEach((evt) => window.addEventListener(evt, recordActivity, { passive: true }));

    const intervalId = window.setInterval(() => {
      const now = Date.now();
      let effectiveLast = lastActivityAt;
      try {
        const stored = Number(sessionStorage.getItem(STORAGE_KEY) || 0);
        if (stored > effectiveLast) effectiveLast = stored;
      } catch {
        // Ignore storage errors
      }

      if (now - effectiveLast >= timeoutMs) {
        void triggerIdleLogout();
        return;
      }

      // Send periodic server activity heartbeat every 4 minutes while user is active
      if (now - lastHeartbeatAt >= 4 * 60 * 1000 && now - effectiveLast < 4 * 60 * 1000) {
        lastHeartbeatAt = now;
        void user
          .getIdToken()
          .then((token) =>
            fetch('/api/auth/session-activity', {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` },
            })
          )
          .then(async (res) => {
            if (res.status === 401) {
              const payload = (await res.json().catch(() => ({}))) as {
                code?: string;
                error?: string;
              };
              if (payload.code === 'SESSION_IDLE_TIMEOUT') {
                await triggerIdleLogout(payload.error);
              }
            }
          })
          .catch(() => {});
      }
    }, 15_000);

    return () => {
      window.clearInterval(intervalId);
      events.forEach((evt) => window.removeEventListener(evt, recordActivity));
    };
  }, [user, adminRole]);

  const uid = user?.uid ?? null;
  const isProfileReady = Boolean(uid && userProfile && userProfile.uid === uid);

  useEffect(() => {
    const onPopState = () => {
      const onAdmin = isAdminPath();
      setWantsAdminRoute(onAdmin);
      if (adminRole) {
        setActiveTab('admin');
      } else if (!onAdmin && activeTab === 'admin') {
        setActiveTab('home');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [adminRole, activeTab]);

  useEffect(() => {
    try {
      const onAdmin = isAdminPath();
      if (adminRole && !onAdmin) {
        window.history.replaceState({}, '', '/admin');
      } else if (user && !adminRole && onAdmin && isProfileReady) {
        setWantsAdminRoute(false);
        window.history.replaceState({}, '', '/');
      } else if (!adminRole && onAdmin && !wantsAdminRoute) {
        window.history.replaceState({}, '', '/');
      }
    } catch {
      // Ignore history API restrictions
    }
  }, [adminRole, isProfileReady, user, wantsAdminRoute]);

  const isOwnerEmailMatch =
    (user?.email || '').trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
  const isAdminShellVisible = Boolean(
    isProfileReady &&
      (isOwnerEmailMatch
        ? isOwnerTotpVerified
        : adminRole === 'staff'
          ? isStaffOtpVerified
          : false)
  );
  const isCustomerShellVisible = Boolean(
    isProfileReady &&
      !isOwnerEmailMatch &&
      adminRole !== 'staff' &&
      isUserOtpVerified &&
      isEmailVerified
  );

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [isCustomerShellVisible, isAdminShellVisible, activeTab, homeSection]);

  const refreshCustomerWorkspace = useCallback(async () => {
    const snap = await fetchUserWorkspaceFromServer();
    if (!snap) return;
    if (snap.profile) {
      setUserProfile(snap.profile);
      writeCachedUserProfile(snap.profile);
      setIsBalanceSyncing(false);
    }
    setChannels(snap.channels);
    const activeOnly = snap.channels.filter((c) => c.status === 'active');
    setSelectedChannelId((prev) => {
      if (prev !== 'all' && activeOnly.some((c) => c.id === prev)) {
        return prev;
      }
      return activeOnly[0]?.id || 'all';
    });
    setMessages(snap.messages);
    setOrders(snap.orders);
    setTickets(snap.tickets);
    setWalletTransactions(snap.walletTransactions);
    setPlatformSettings(snap.platformSettings);
  }, []);

  const syncPendingPaystackDeposits = useCallback(
    async (options?: { silent?: boolean }): Promise<number> => {
      if (!auth.currentUser) return 0;
      try {
        const { res, data } = await authedFetchJson<{
          ok?: boolean;
          creditedCount?: number;
          totalCreditedNaira?: number;
        }>('/api/paystack/sync-pending', {
          method: 'POST',
        });
        const creditedNaira =
          res.ok && data?.creditedCount && data.creditedCount > 0
            ? Number(data.totalCreditedNaira ?? 0)
            : 0;
        if (creditedNaira > 0) {
          playSuccessDing();
          await refreshCustomerWorkspace();
          showToast(`₦${creditedNaira.toLocaleString('en-NG')} credited to your wallet!`);
          return creditedNaira;
        }
      } catch {
        if (!options?.silent) {
          // Non-fatal: workspace refresh still runs
        }
      }
      return 0;
    },
    [refreshCustomerWorkspace, showToast]
  );

  const lastServiceStatusFetchRef = useRef<number>(0);

  const refreshServiceAvailability = useCallback(async () => {
    lastServiceStatusFetchRef.current = Date.now();
    try {
      const res = await fetch('/api/services/status', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        serviceAvailability?: Partial<Record<DigitalServiceKind, boolean>>;
        gift_card_gateway?: { configured?: boolean };
        virtual_card_gateway?: { configured?: boolean };
        esim_gateway?: { configured?: boolean };
      } | null;
      if (!data) return;
      setServiceAvailability({
        'airtime-bills': true,
        'game-topup': Boolean(
          data.serviceAvailability?.['game-topup'] ?? data.gift_card_gateway?.configured
        ),
        'gift-card': Boolean(
          data.serviceAvailability?.['gift-card'] ?? data.gift_card_gateway?.configured
        ),
        'virtual-card': Boolean(
          data.serviceAvailability?.['virtual-card'] ?? data.virtual_card_gateway?.configured
        ),
        'travel-esim': Boolean(
          data.serviceAvailability?.['travel-esim'] ?? data.esim_gateway?.configured
        ),
      });
    } catch {
      // Non-fatal
    }
  }, []);

  const handlePullToRefresh = useCallback(async () => {
    await Promise.all([
      syncPendingPaystackDeposits({ silent: true }),
      refreshServiceAvailability(),
    ]);
    await refreshCustomerWorkspace();
  }, [
    refreshCustomerWorkspace,
    refreshServiceAvailability,
    syncPendingPaystackDeposits,
  ]);

  useEffect(() => {
    if (!isProfileReady || !user) return;
    let params: URLSearchParams;
    try {
      params = new URLSearchParams(window.location.search);
    } catch {
      return;
    }

    if (params.get('paystack_callback') === '1') {
      const callbackRef = (params.get('reference') || params.get('trxref') || '').trim();
      try {
        const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
        window.history.replaceState({}, document.title, cleanUrl);
      } catch {
        // Ignore history API errors
      }

      if (!callbackRef) {
        void (async () => {
          await syncPendingPaystackDeposits({ silent: true });
          await refreshCustomerWorkspace();
        })();
        return;
      }

      let cancelled = false;
      void (async () => {
        const retryDelaysMs = [0, 2500, 4500];
        for (const delay of retryDelaysMs) {
          if (cancelled) return;
          if (delay > 0) {
            await new Promise((resolve) => window.setTimeout(resolve, delay));
          }
          if (cancelled) return;
          try {
            const { res, data } = await authedFetchJson<{
              credited?: boolean;
              amount?: number;
              message?: string;
            }>('/api/paystack/verify', {
              method: 'POST',
              body: JSON.stringify({ reference: callbackRef }),
            });
            if (res.ok && data?.credited) {
              try {
                window.localStorage.removeItem('twelesms_pending_paystack_ref_v1');
              } catch {
                // Ignore storage errors
              }
              playSuccessDing();
              await refreshCustomerWorkspace();
              const amt = Number(data.amount ?? 0);
              showToast(
                amt > 0
                  ? `₦${amt.toLocaleString('en-NG')} credited to your wallet!`
                  : data.message || 'Deposit confirmed and credited to your wallet!'
              );
              return;
            }
          } catch {
            // Try next attempt
          }
        }
        if (!cancelled) {
          await refreshCustomerWorkspace();
          showToast('Waiting for bank confirmation. Pull down to refresh in a moment.');
        }
      })();

      return () => {
        cancelled = true;
      };
    }

    const cryptoCb = params.get('crypto_callback');
    if (cryptoCb === '1' || cryptoCb === 'cancelled') {
      try {
        const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
        window.history.replaceState({}, document.title, cleanUrl);
      } catch {
        // Ignore history API errors
      }
      showToast(
        cryptoCb === 'cancelled'
          ? 'Crypto deposit was cancelled.'
          : 'Crypto transfer submitted! Your wallet updates automatically once confirmed.'
      );
      void refreshCustomerWorkspace();
    }
  }, [isProfileReady, user, showToast, refreshCustomerWorkspace, syncPendingPaystackDeposits]);

  // One-time pending Paystack deposit catch-up on customer workspace open
  const hasSyncedPendingOnLoadRef = useRef<string | null>(null);
  useEffect(() => {
    if (!authReady || !uid || !isProfileReady || !isUserOtpVerified || adminRole) return;
    if (hasSyncedPendingOnLoadRef.current === uid) return;
    hasSyncedPendingOnLoadRef.current = uid;
    void syncPendingPaystackDeposits({ silent: true });
  }, [authReady, uid, isProfileReady, isUserOtpVerified, adminRole, syncPendingPaystackDeposits]);

  // Silent background watcher for any recent Paystack deposit (survives modal close / bank app switch)
  useEffect(() => {
    if (!authReady || !uid || !isProfileReady || !isUserOtpVerified || adminRole) return;

    let cancelled = false;
    let inFlight = false;
    const PENDING_REF_KEY = 'twelesms_pending_paystack_ref_v1';
    const MAX_AGE_MS = 15 * 60 * 1000;

    const readPendingRef = (): { reference: string; amount: number; createdAt: number } | null => {
      try {
        const raw = localStorage.getItem(PENDING_REF_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as {
          reference?: string;
          amount?: number;
          createdAt?: number;
        };
        const ref = typeof parsed?.reference === 'string' ? parsed.reference.trim() : '';
        const createdAt = Number(parsed?.createdAt ?? 0);
        if (!ref || !Number.isFinite(createdAt) || Date.now() - createdAt > MAX_AGE_MS) {
          localStorage.removeItem(PENDING_REF_KEY);
          return null;
        }
        return { reference: ref, amount: Number(parsed?.amount ?? 0), createdAt };
      } catch {
        return null;
      }
    };

    const verifyQuietly = async (alsoSyncAll = false) => {
      if (cancelled || inFlight) return;
      if (document.visibilityState !== 'visible') return;
      const pending = readPendingRef();
      if (!pending && !alsoSyncAll) return;

      inFlight = true;
      try {
        if (pending) {
          const { res, data } = await authedFetchJson<{
            credited?: boolean;
            amount?: number;
          }>('/api/paystack/verify', {
            method: 'POST',
            body: JSON.stringify({ reference: pending.reference }),
          });
          if (!cancelled && res.ok && data?.credited) {
            try {
              localStorage.removeItem(PENDING_REF_KEY);
            } catch {
              // Ignore storage errors
            }
            playSuccessDing();
            await refreshCustomerWorkspace();
            const amt = Number(data.amount ?? pending.amount);
            showToast(
              amt > 0
                ? `₦${amt.toLocaleString('en-NG')} credited to your wallet!`
                : 'Deposit credited to your wallet!'
            );
            return;
          }
        }
        if (alsoSyncAll && !cancelled) {
          await syncPendingPaystackDeposits({ silent: true });
        }
      } catch {
        // Silent background retry
      } finally {
        inFlight = false;
      }
    };

    void verifyQuietly(false);

    const intervalId = window.setInterval(() => {
      void verifyQuietly(false);
    }, 4_000);

    const handleReturnFromBank = () => {
      if (document.visibilityState === 'visible') {
        void verifyQuietly(true);
      }
    };

    document.addEventListener('visibilitychange', handleReturnFromBank);
    window.addEventListener('focus', handleReturnFromBank);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleReturnFromBank);
      window.removeEventListener('focus', handleReturnFromBank);
    };
  }, [
    authReady,
    uid,
    isProfileReady,
    isUserOtpVerified,
    adminRole,
    refreshCustomerWorkspace,
    showToast,
    syncPendingPaystackDeposits,
  ]);

  useEffect(() => {
    if (!authReady || !uid || !isProfileReady || !isUserOtpVerified || adminRole) return;

    let alive = true;
    void refreshCustomerWorkspace();
    void refreshServiceAvailability();

    const handleVisibilityRefresh = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastServiceStatusFetchRef.current < 30_000) return;
      void refreshServiceAvailability();
    };
    document.addEventListener('visibilitychange', handleVisibilityRefresh);

    const userUnsub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          const email = String(d.email);
          const displayName = String(d.displayName);
          const username =
            typeof d.username === 'string' && d.username.trim()
              ? d.username.trim()
              : buildDefaultUsername(displayName, email, uid);
          const nextBalanceCents = Number(d.balanceCents ?? 0);
          setIsBalanceSyncing(false);
          setUserProfile((prev) => {
            if (prev && prev.uid === String(d.uid) && nextBalanceCents > prev.balanceCents) {
              playSuccessDing();
            }
            const nextProfile: UserProfile = {
              uid: String(d.uid),
              email,
              displayName,
              username,
              photoURL: typeof d.photoURL === 'string' ? d.photoURL : null,
              balanceCents: nextBalanceCents,
              createdAt: tsToIso(d.createdAt),
              updatedAt: tsToIso(d.updatedAt),
            };
            writeCachedUserProfile(nextProfile);
            return nextProfile;
          });
        }
      },
      (err) => console.warn('Profile sync paused:', err.message)
    );

    const channelsQuery = query(
      collection(db, `users/${uid}/channels`),
      where('ownerId', '==', uid),
      limit(50)
    );
    const channelsUnsub = onSnapshot(
      channelsQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => mapChannelDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setChannels(list);
        const activeOnly = list.filter((c) => c.status === 'active');
        setSelectedChannelId((prev) => {
          if (prev !== 'all' && activeOnly.some((c) => c.id === prev)) {
            return prev;
          }
          return activeOnly[0]?.id || 'all';
        });
      },
      (err) => console.warn('Numbers sync paused:', err.message)
    );

    const messagesQuery = query(
      collection(db, `users/${uid}/messages`),
      where('ownerId', '==', uid),
      limit(50)
    );
    const messagesUnsub = onSnapshot(
      messagesQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => mapMessageDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());
        setMessages(list);
      },
      (err) => console.warn('Messages sync paused:', err.message)
    );

    const ordersQuery = query(
      collection(db, `users/${uid}/orders`),
      where('ownerId', '==', uid),
      limit(50)
    );
    const ordersUnsub = onSnapshot(
      ordersQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => mapOrderDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setOrders(list);
      },
      (err) => console.warn('Orders sync paused:', err.message)
    );

    const ticketsQuery = query(
      collection(db, `users/${uid}/tickets`),
      where('ownerId', '==', uid),
      limit(30)
    );
    const ticketsUnsub = onSnapshot(
      ticketsQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => mapTicketDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setTickets(list);
      },
      (err) => console.warn('Tickets sync paused:', err.message)
    );

    // Load sanitized public pricing from backend API (/settings/pricing Firestore doc is strictly Owner-only)
    fetch('/api/pricing/public', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            exchangeRateNgn?: number;
            markupNgn?: number;
            airtimeMarkupPercent?: number;
            dataMarkupNgn?: number;
            billsFeeNgn?: number;
            socialMarkupPercent?: number;
            bankName?: 'Wema Bank' | 'Moniepoint';
          } | null
        ) => {
          if (!alive || !data) return;
          setPlatformSettings((prev) => ({
            ...prev,
            exchangeRateNgn:
              typeof data.exchangeRateNgn === 'number' && data.exchangeRateNgn >= 100
                ? data.exchangeRateNgn
                : prev.exchangeRateNgn,
            markupNgn:
              typeof data.markupNgn === 'number' && data.markupNgn >= 0
                ? data.markupNgn
                : prev.markupNgn,
            airtimeMarkupPercent:
              typeof data.airtimeMarkupPercent === 'number' &&
              data.airtimeMarkupPercent >= -5 &&
              data.airtimeMarkupPercent <= 20
                ? data.airtimeMarkupPercent
                : prev.airtimeMarkupPercent,
            dataMarkupNgn:
              typeof data.dataMarkupNgn === 'number' &&
              data.dataMarkupNgn >= 0 &&
              data.dataMarkupNgn <= 5000
                ? data.dataMarkupNgn
                : prev.dataMarkupNgn,
            billsFeeNgn:
              typeof data.billsFeeNgn === 'number' &&
              data.billsFeeNgn >= 0 &&
              data.billsFeeNgn <= 5000
                ? data.billsFeeNgn
                : prev.billsFeeNgn,
            socialMarkupPercent:
              typeof data.socialMarkupPercent === 'number' &&
              data.socialMarkupPercent >= 0 &&
              data.socialMarkupPercent <= 500
                ? data.socialMarkupPercent
                : prev.socialMarkupPercent,
            bankName: data.bankName === 'Moniepoint' ? 'Moniepoint' : 'Wema Bank',
          }));
        }
      )
      .catch(() => {
        // Fall back to default pricing if endpoint is unreachable
      });

    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', handleVisibilityRefresh);
      userUnsub();
      channelsUnsub();
      messagesUnsub();
      ordersUnsub();
      ticketsUnsub();
    };
  }, [
    authReady,
    uid,
    isProfileReady,
    isUserOtpVerified,
    isEmailVerified,
    adminRole,
    refreshCustomerWorkspace,
    refreshServiceAvailability,
  ]);

  // Listen for live external SMS/OTP deliveries via SSE (customer sessions only)
  useEffect(() => {
    if (!user || !isUserOtpVerified || !isEmailVerified || adminRole) return;
    const eventSource = new EventSource('/api/stream');
    eventSource.onerror = () => {
      // Allow browser EventSource to reconnect silently on transient restarts
    };

    eventSource.addEventListener('message_received', async (evt) => {
      try {
        const incoming = JSON.parse((evt as MessageEvent).data) as VerificationMessage;
        if (recentClientDispatchesRef.current.has(incoming.id)) {
          recentClientDispatchesRef.current.delete(incoming.id);
          return;
        }
        const matchedChannel = channelsRef.current.find(
          (ch) =>
            ch.id === incoming.channelId ||
            ch.normalizedAddress === normalizeAddress(incoming.to)
        );
        if (matchedChannel) {
          await recordVerificationMessage(user.uid, {
            channelId: matchedChannel.id,
            channelType: matchedChannel.type,
            to: matchedChannel.address,
            from: incoming.from,
            subject: incoming.subject,
            body: incoming.body,
            extractedCode: incoming.extractedCode,
            extractedLink: incoming.extractedLink,
            codePattern: incoming.codePattern,
            rawPayload: incoming.rawPayload,
          });
          void refreshCustomerWorkspace();
          playOtpArrivalDing();
          showToast(`New OTP arrived for ${matchedChannel.platformName}`);
        }
      } catch {
        // Ignore malformed SSE frames
      }
    });

    return () => {
      eventSource.close();
    };
  }, [user, isUserOtpVerified, isEmailVerified, adminRole, showToast, refreshCustomerWorkspace]);

  const handleGetNumber = async (input: {
    type: ChannelType;
    region: string;
    platformName: string;
    rentalMode: RentalMode;
    costCents: number;
    wholesaleKobo?: number;
    markupKobo?: number;
    rentalTier?: RentalTier;
    serviceScope?: ServiceScope;
    voiceRouting?: VoiceRouting;
    forwardingNumber?: string;
  }) => {
    if (!user || !userProfile) return;
    primeNotificationAudio();

    let addressOverride: string | undefined;
    let provider: '5sim' | 'sms-activate' | 'daisysms' | 'smspool' | 'simulation' = 'smspool';
    let providerOrderId: string | undefined;
    let expiresAtMsOverride: number | null | undefined;

    if (input.type === 'sms' || input.type === 'voice') {
      const liveOrder = await requestNumberFromBackend({
        region: input.region,
        platformName: input.platformName,
        rentalMode: input.rentalMode,
      });
      if (liveOrder.mode !== 'live' || !liveOrder.phoneNumber || !liveOrder.providerOrderId) {
        throw new Error(
          'This verification service is temporarily unavailable. Your wallet was not charged.'
        );
      }
      provider = liveOrder.provider;
      addressOverride = liveOrder.phoneNumber;
      providerOrderId = liveOrder.providerOrderId;
      expiresAtMsOverride = liveOrder.expiresAtMs ?? null;
    }

    const hasExplicitBreakdown =
      typeof input.wholesaleKobo === 'number' &&
      Number.isFinite(input.wholesaleKobo) &&
      input.wholesaleKobo >= 0 &&
      typeof input.markupKobo === 'number' &&
      Number.isFinite(input.markupKobo) &&
      input.markupKobo >= 0;

    const markupKobo = hasExplicitBreakdown
      ? Math.min(input.costCents, Math.max(0, Math.round(input.markupKobo!)))
      : input.costCents > 0
        ? Math.min(input.costCents, Math.max(0, Math.round((platformSettings.markupNgn || 0) * 100)))
        : 0;
    const wholesaleKobo = hasExplicitBreakdown
      ? Math.min(input.costCents, Math.max(0, Math.round(input.wholesaleKobo!)))
      : Math.max(0, input.costCents - markupKobo);

    const result = await provisionVirtualChannel(user.uid, userProfile.balanceCents, {
      ...input,
      markupKobo,
      wholesaleKobo,
      addressOverride,
      provider,
      providerOrderId,
      expiresAtMsOverride,
    });
    setOpenedFromHistory(false);
    setSelectedChannelId(result.channelId);
    setInboxInitialSubTab('active');
    setActiveTab('home');
    setHomeSection('inbox');
    void refreshCustomerWorkspace();
    playSuccessDing();
    showToast(
      input.rentalMode === 'rental_30d'
        ? `Number rented: ${result.address}`
        : `Number purchased: ${result.address}`
    );
  };

  const handleCheckLiveOtp = useCallback(
    async (channel: Channel, order?: OrderRecord, silent = false): Promise<boolean> => {
      if (!user || !isLiveSmsProvider(channel.provider) || !channel.providerOrderId) {
        return false;
      }
      try {
        const result = await pollLiveOrderMessages(channel.provider, channel.providerOrderId);
        const existingChannelMsgs = messagesRef.current.filter((m) => m.channelId === channel.id);
        let addedAny = false;
        let firstCode: string | null = null;

        for (const incomingMsg of result.messages) {
          const alreadyExists = existingChannelMsgs.some(
            (m) =>
              (incomingMsg.extractedCode && m.extractedCode === incomingMsg.extractedCode) ||
              m.body.trim() === incomingMsg.body.trim()
          );
          if (alreadyExists) continue;

          await recordVerificationMessage(user.uid, {
            channelId: channel.id,
            channelType: channel.type,
            to: channel.address,
            from: incomingMsg.from || channel.platformName,
            subject: null,
            body: incomingMsg.body,
            extractedCode: incomingMsg.extractedCode,
            extractedLink: incomingMsg.extractedLink,
            codePattern: incomingMsg.codePattern,
            rawPayload: JSON.stringify(incomingMsg, null, 2),
          });
          addedAny = true;
          if (!firstCode && incomingMsg.extractedCode) {
            firstCode = incomingMsg.extractedCode;
          }
        }

        if (addedAny) {
          const matchedOrder = order || ordersRef.current.find((o) => o.channelId === channel.id);
          if (matchedOrder && matchedOrder.status === 'active' && channel.rentalMode === 'one_time') {
            await completeOrder(user.uid, matchedOrder.id, channel.id);
            void finishLiveProviderOrder(channel.provider, channel.providerOrderId);
          }
          void refreshCustomerWorkspace();
          playOtpArrivalDing();
          showToast(firstCode ? `OTP ${firstCode} received!` : 'New SMS received!');
          return true;
        }

        if (!silent) {
          showToast('No new SMS yet — checking automatically');
        }
        return false;
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Unable to check SMS right now');
        }
        return false;
      }
    },
    [user, showToast]
  );

  // Automatically poll live SMS provider orders every 5 seconds while active
  useEffect(() => {
    if (!user) return;
    const liveActive = channels.filter(
      (c) => c.status === 'active' && isLiveSmsProvider(c.provider) && Boolean(c.providerOrderId)
    );
    if (liveActive.length === 0) return;

    const timer = window.setInterval(() => {
      for (const ch of liveActive) {
        const ord = ordersRef.current.find((o) => o.channelId === ch.id);
        void handleCheckLiveOtp(ch, ord, true);
      }
    }, 5000);

    return () => window.clearInterval(timer);
  }, [user, channels, handleCheckLiveOtp]);

  const handleRenewChannel = async (
    channel: Channel,
    renewCostCents: number,
    breakdown?: { wholesaleKobo: number; markupKobo: number }
  ) => {
    if (!user || !userProfile) return;
    const hasBreakdown =
      breakdown &&
      Number.isFinite(breakdown.wholesaleKobo) &&
      breakdown.wholesaleKobo >= 0 &&
      Number.isFinite(breakdown.markupKobo) &&
      breakdown.markupKobo >= 0;
    const markupKobo = hasBreakdown
      ? Math.min(renewCostCents, Math.max(0, Math.round(breakdown.markupKobo)))
      : renewCostCents > 0
        ? Math.min(renewCostCents, Math.max(0, Math.round((platformSettings.markupNgn || 0) * 100)))
        : 0;
    const wholesaleKobo = hasBreakdown
      ? Math.min(renewCostCents, Math.max(0, Math.round(breakdown.wholesaleKobo)))
      : Math.max(0, renewCostCents - markupKobo);
    await renewRentedChannel(user.uid, channel, userProfile.balanceCents, renewCostCents, {
      markupKobo,
      wholesaleKobo,
    });
    void refreshCustomerWorkspace();
    playSuccessDing();
    showToast(`${channel.address} renewed for 30 days`);
  };

  const handleUpdateVoiceRouting = async (
    channelId: string,
    voiceRouting: VoiceRouting,
    forwardingNumber: string | null
  ) => {
    if (!user) return;
    await updateVoiceRouting(user.uid, channelId, voiceRouting, forwardingNumber);
    void refreshCustomerWorkspace();
  };

  const handleDeductWallet = async (costKobo: number) => {
    if (!user) return;
    await deductWalletBalance(user.uid, costKobo);
    void refreshCustomerWorkspace();
  };

  const handleSubmitSupportTicket = async (input: {
    ticketType: SupportTicketType;
    category: string;
    subject: string;
    message: string;
    contactInfo: string;
    orderReference?: string;
    businessName?: string;
    estimatedVolume?: string;
    targetCountries?: string;
  }) => {
    if (!user) throw new Error('You must be signed in to submit a ticket.');

    let ticketId = '';
    try {
      const { res: response, data: payload } = await authedFetchJson<{
        ticketId?: string;
        error?: string;
        code?: string;
      }>('/api/support/tickets', {
        method: 'POST',
        body: JSON.stringify({
          ticketType: input.ticketType,
          category: input.category,
          subject: input.subject,
          message: input.message,
          orderReference: input.orderReference,
          businessName: input.businessName,
          estimatedVolume: input.estimatedVolume,
          targetCountries: input.targetCountries,
        }),
      });

      if (response.ok && payload?.ticketId) {
        ticketId = payload.ticketId;
      } else if (response.status === 503 && payload?.code === 'ADMIN_SDK_NOT_CONFIGURED') {
        ticketId = await createSupportTicket(user.uid, {
          ...input,
          contactInfo: userProfile?.email || user.email || input.contactInfo,
        });
      } else {
        throw new Error(payload?.error || 'Unable to submit your support ticket right now.');
      }
    } catch (err) {
      if (err instanceof TypeError) {
        ticketId = await createSupportTicket(user.uid, {
          ...input,
          contactInfo: userProfile?.email || user.email || input.contactInfo,
        });
      } else {
        throw err;
      }
    }

    void refreshCustomerWorkspace();
    showToast(
      input.ticketType === 'wholesale'
        ? 'Wholesale request submitted'
        : 'Support ticket submitted'
    );
    return ticketId;
  };

  const handleDeleteSupportTicket = async (ticketId: string) => {
    if (!user) return;
    await deleteSupportTicket(user.uid, ticketId);
    setTickets((prev) => prev.filter((t) => t.id !== ticketId));
    void refreshCustomerWorkspace();
    showToast('Ticket removed');
  };

  const handleCancelAndRefund = useCallback(
    async (order: OrderRecord, channel: Channel) => {
      if (!user || !userProfile) return;
      if (isLiveSmsProvider(channel.provider) && channel.providerOrderId) {
        const delivered = await handleCheckLiveOtp(channel, order, true);
        if (delivered) {
          return;
        }
        try {
          await cancelLiveProviderOrder(channel.provider, channel.providerOrderId);
        } catch {
          // If the 20-minute countdown expired, SMSPool already timed out the order at $0.00;
          // proceed to unlock and return the customer's held funds to their wallet.
        }
      }
      await refundOrderAndChannel(
        user.uid,
        order.id,
        channel.id,
        userProfile.balanceCents,
        order.costCents
      );
      void refreshCustomerWorkspace();
      showToast(`Refunded ${formatNaira(order.costCents)} to Wallet`);
    },
    [user, userProfile, showToast, handleCheckLiveOtp, refreshCustomerWorkspace]
  );

  // Background 20-minute automatic refund sweep so expired OTP numbers refund even if user navigated away
  const bgAutoRefundedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!user || !userProfile) return;
    const TWENTY_MIN_MS = 20 * 60 * 1000;

    const sweepExpiredOrders = () => {
      const now = Date.now();
      for (const ord of orders) {
        if (ord.status !== 'active' || ord.rentalMode === 'rental_30d') continue;
        if (bgAutoRefundedRef.current.has(ord.id)) continue;
        const ch = channels.find((c) => c.id === ord.channelId);
        if (!ch || ch.status !== 'active' || ch.rentalMode === 'rental_30d') continue;
        const hasOtp = messages.some((m) => m.channelId === ch.id && Boolean(m.extractedCode));
        if (hasOtp) continue;
        const createdMs = new Date(ch.createdAt || ord.createdAt).getTime();
        if (!Number.isFinite(createdMs)) continue;
        if (now - createdMs >= TWENTY_MIN_MS) {
          bgAutoRefundedRef.current.add(ord.id);
          void handleCancelAndRefund(ord, ch);
        }
      }
    };

    sweepExpiredOrders();
    const timer = window.setInterval(sweepExpiredOrders, 15000);
    return () => window.clearInterval(timer);
  }, [user, userProfile, orders, channels, messages, handleCancelAndRefund]);

  const handleSavePlatformSettings = async (next: PlatformSettings) => {
    if (!user || adminRole !== 'owner') {
      throw new Error('Only the platform Owner can modify pricing and settings.');
    }
    const { res, data } = await authedFetchJson<{ error?: string }>('/api/admin/pricing', {
      method: 'PUT',
      body: JSON.stringify({
        exchangeRateNgn: next.exchangeRateNgn,
        markupNgn: next.markupNgn,
        airtimeMarkupPercent: next.airtimeMarkupPercent,
        dataMarkupNgn: next.dataMarkupNgn,
        billsFeeNgn: next.billsFeeNgn,
        socialMarkupPercent: next.socialMarkupPercent,
        bankName: next.bankName,
        smsProvider: next.smsProvider,
      }),
    });
    if (!res.ok) {
      throw new Error(data.error || 'Could not save pricing settings. Please retry.');
    }
    setPlatformSettings({
      ...next,
      updatedBy: user.uid,
      updatedAt: new Date().toISOString(),
    });
    showToast('Global pricing & settings saved live');
  };

  const handlePlatformSettingsLoaded = useCallback((loaded: PlatformSettings) => {
    setPlatformSettings((prev) => {
      if (
        prev.exchangeRateNgn === loaded.exchangeRateNgn &&
        prev.markupNgn === loaded.markupNgn &&
        prev.airtimeMarkupPercent === loaded.airtimeMarkupPercent &&
        prev.dataMarkupNgn === loaded.dataMarkupNgn &&
        prev.billsFeeNgn === loaded.billsFeeNgn &&
        prev.socialMarkupPercent === loaded.socialMarkupPercent &&
        prev.bankName === loaded.bankName &&
        prev.smsProvider === loaded.smsProvider &&
        prev.updatedAt === loaded.updatedAt
      ) {
        return prev;
      }
      return loaded;
    });
  }, []);

  const handleUpdateAdminPhotoURL = useCallback(
    async (photoURL: string | null) => {
      if (!user) return;
      await updateUserPhotoURL(user.uid, photoURL);
      setUserProfile((prev) => (prev ? { ...prev, photoURL } : prev));
    },
    [user]
  );

  const handleOpenOwnerTotpSetup = useCallback(() => {
    setIsOwnerTotpModalOpen(true);
  }, []);

  const handleOwnerTotpVerified = useCallback(async () => {
    const activeUser = auth.currentUser || user;
    if (!activeUser) return;
    const isDirectSession = ownerTotpStatus?.adminReady === false;
    try {
      await activeUser.reload();
      const tokenResult = await activeUser.getIdTokenResult(true);
      setIsOwnerTotpVerified(
        tokenResult.claims.totpVerified === true || isDirectSession
      );
      setIsEmailVerified(Boolean(activeUser.emailVerified));
    } catch {
      setIsOwnerTotpVerified(true);
      setIsEmailVerified(true);
    }
    const nextRole = await getUserAdminRole(activeUser);
    setAdminRole(nextRole || 'owner');
    setActiveTab('admin');
    if (!isDirectSession) {
      showToast('Owner Authenticator verified — Owner Dashboard unlocked');
    }
  }, [user, ownerTotpStatus, showToast]);

  const handleEmailOtpVerified = useCallback(
    async (verifiedRole: 'staff' | 'user') => {
      const activeUser = auth.currentUser || user;
      if (!activeUser) return;
      try {
        await activeUser.reload();
        const tokenResult = await activeUser.getIdTokenResult(true);
        const hasOtp = tokenResult.claims.otpVerified === true;
        setIsStaffOtpVerified(hasOtp || verifiedRole === 'staff');
        setIsUserOtpVerified(hasOtp || verifiedRole === 'user');
      } catch {
        if (verifiedRole === 'staff') {
          setIsStaffOtpVerified(true);
        } else {
          setIsUserOtpVerified(true);
        }
      }
      const nextRole = await getUserAdminRole(activeUser);
      setAdminRole(nextRole);
      setIsEmailVerified(true);
      if (nextRole === 'staff' || verifiedRole === 'staff') {
        setActiveTab('admin');
        showToast('Staff verification complete — Staff Dashboard unlocked!');
      } else {
        setActiveTab('home');
        setHomeSection('dashboard');
        showToast('6-digit email verification complete — Welcome to Twele');
      }
    },
    [user, showToast]
  );

  const handleSignOut = async () => {
    clearBiometricSessionUnlocked();
    setIsBiometricLaunchLocked(false);
    try {
      sessionStorage.removeItem('twelesms_last_activity_v1');
    } catch {
      // Ignore storage errors
    }
    try {
      const activeUser = auth.currentUser || user;
      if (activeUser) {
        const token = await activeUser.getIdToken();
        void fetch('/api/auth/session-logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }
    } catch {
      // Ignore network errors during logout
    }
    await signOut(auth);
  };

  const clearStaffInviteUrl = () => {
    try {
      window.history.replaceState({}, '', window.location.pathname);
    } catch {
      // Ignore history API restrictions
    }
    setPendingStaffInvite(null);
  };

  const wrapLazy = (content: ReactNode) => (
    <Suspense fallback={LazyFallback}>{content}</Suspense>
  );

  if (pendingStaffInvite) {
    return wrapLazy(
      <StaffInvitePortal
        inviteToken={pendingStaffInvite.token}
        invitedEmail={pendingStaffInvite.email}
        currentUser={user}
        onAccepted={async (acceptedUser) => {
          const profile = await ensureUserProfile(acceptedUser);
          setUserProfile(profile);
          setAdminRole('staff');
          setIsStaffOtpVerified(true);
          setIsEmailVerified(true);
          clearStaffInviteUrl();
          setActiveTab('admin');
          showToast('Staff account active — Welcome email sent!');
        }}
        onCancel={clearStaffInviteUrl}
      />
    );
  }

  // Biometric launch gate: triggers native Face ID immediately on mount if enrolled on this device
  if (isBiometricLaunchLocked && userProfile) {
    return wrapLazy(
      <LoginPortal
        biometricLockMode
        lockedUserEmail={userProfile.email}
        onBiometricUnlocked={(method) => {
          const unlockUid = user?.uid || userProfile.uid;
          if (unlockUid) {
            markBiometricSessionUnlocked(unlockUid);
          }
          if (method === 'biometric') {
            setIsEmailVerified(true);
            setIsOwnerTotpVerified(true);
            setIsStaffOtpVerified(true);
            setIsUserOtpVerified(true);
          }
          setIsBiometricLaunchLocked(false);
        }}
      />
    );
  }

  if (user && !userProfile && profileLoadError) {
    return wrapLazy(
      <div className="relative min-h-screen w-full flex items-center justify-center px-6">
        <AppBackground />
        <div className="relative z-10 w-full max-w-sm bg-white/95 backdrop-blur-md border border-purple-100 rounded-3xl p-6 shadow-xl text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl overflow-hidden shadow-md mx-auto">
            <img
              src="/pwa-512x512.png"
              alt="Twele logo"
              width={64}
              height={64}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 font-display">
              Connection Interrupted
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">{profileLoadError}</p>
          </div>
          <div className="space-y-2">
            <button
              type="button"
              disabled={isRetryingProfile}
              onClick={async () => {
                setIsRetryingProfile(true);
                try {
                  await loadUserSession(user);
                } finally {
                  setIsRetryingProfile(false);
                }
              }}
              className="w-full py-3 px-4 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-bold disabled:opacity-60 cursor-pointer transition-colors"
            >
              {isRetryingProfile ? 'Reconnecting...' : 'Retry Connection'}
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Optimistic instant dashboard for returning cached customers while Firebase Auth hydrates in background
  const hasOptimisticCachedCustomer = Boolean(!authReady && !user && userProfile);

  if ((!user && !hasOptimisticCachedCustomer) || !userProfile) {
    return wrapLazy(
      <LoginPortal
        sessionExpiredNotice={sessionExpiredNotice}
        onDismissNotice={() => setSessionExpiredNotice(null)}
      />
    );
  }

  const isOwnerAccount =
    ((user?.email || userProfile.email || '').trim().toLowerCase() ===
      BOOTSTRAP_ADMIN_EMAIL.toLowerCase());

  // TIER 1 OWNER: Mandatory 6-digit Authenticator TOTP on Email+Password (Face ID/Passkey bypasses directly)
  if (user && isOwnerAccount && !isOwnerTotpVerified) {
    return wrapLazy(
      <OwnerTotpVerifyGate
        user={user}
        initialStatus={ownerTotpStatus}
        onVerified={handleOwnerTotpVerified}
        onSignOut={handleSignOut}
      />
    );
  }

  // TIER 2 SECOND ADMIN (STAFF): Mandatory 5-digit Email OTP on Email+Password (Face ID/Passkey bypasses directly)
  if (user && !isOwnerAccount && adminRole === 'staff' && !isStaffOtpVerified) {
    return wrapLazy(
      <EmailOtpVerifyGate
        user={user}
        role="staff"
        onVerified={handleEmailOtpVerified}
        onSignOut={handleSignOut}
      />
    );
  }

  // TIER 3 REGULAR USER: Mandatory 6-digit Email OTP on Email+Password (Face ID/Passkey bypasses directly)
  if (user && !isOwnerAccount && adminRole !== 'staff' && (!isUserOtpVerified || !isEmailVerified)) {
    return wrapLazy(
      <EmailOtpVerifyGate
        user={user}
        role="user"
        onVerified={handleEmailOtpVerified}
        onSignOut={handleSignOut}
      />
    );
  }

  // STANDALONE ADMIN SHELL: Lock verified Owner & Staff strictly inside Admin Dashboard
  // (No customer header, no side drawer, no notifications dropdown, no customer bottom bar)
  const resolvedAdminRole = isOwnerAccount ? 'owner' : adminRole;
  if (user && (resolvedAdminRole === 'owner' || resolvedAdminRole === 'staff')) {
    return wrapLazy(
      <div className="relative min-h-[100dvh] w-full max-w-full overflow-x-clip flex flex-col text-slate-900">
        <AppBackground />
        <main className="relative z-10 flex-1 w-full min-w-0">
          <AdminDashboardView
            adminRole={resolvedAdminRole}
            currentAdminUid={user.uid}
            currentAdminEmail={userProfile.email}
            currentAdminName={userProfile.displayName}
            currentAdminPhotoURL={userProfile.photoURL}
            onUpdateAdminPhotoURL={handleUpdateAdminPhotoURL}
            platformSettings={platformSettings}
            onPlatformSettingsLoaded={handlePlatformSettingsLoaded}
            onSavePlatformSettings={handleSavePlatformSettings}
            onOpenOwnerTotpSetup={
              resolvedAdminRole === 'owner' ? handleOpenOwnerTotpSetup : undefined
            }
            onSignOut={handleSignOut}
            onCopyToast={showToast}
          />
        </main>

        {toastMessage && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] px-4 py-2.5 bg-slate-900 text-white text-xs font-bold rounded-xl shadow-lg flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#A78BFA]" />
            <span className="truncate">{toastMessage}</span>
          </div>
        )}

        <OfflineIndicator />

        {isOwnerTotpModalOpen && resolvedAdminRole === 'owner' && (
          <OwnerTotpSetupModal
            user={user}
            onComplete={async () => {
              setIsOwnerTotpModalOpen(false);
              await handleOwnerTotpVerified();
            }}
            onClose={() => setIsOwnerTotpModalOpen(false)}
          />
        )}
      </div>
    );
  }

  const activeChannelsList = channels.filter((c) => c.status === 'active');
  const activeNumbersCount = activeChannelsList.length;

  const notifications = [
    ...messages.slice(0, 10).map((msg) => ({
      id: `msg-${msg.id}`,
      title: msg.extractedCode
        ? `OTP ${msg.extractedCode} received`
        : msg.channelType === 'voice'
          ? 'Incoming Voice Call'
          : 'New SMS received',
      subtitle: `${msg.from} • ${msg.to}`,
      timestamp: msg.receivedAt,
      tsMs: new Date(msg.receivedAt).getTime() || 0,
      target: 'inbox' as const,
      channelId: msg.channelId,
    })),
    ...orders.slice(0, 10).map((ord) => ({
      id: `ord-${ord.id}`,
      title:
        ord.status === 'refunded'
          ? `Refunded ${formatNaira(ord.costCents)}`
          : ord.status === 'completed'
            ? `Completed: ${ord.platformName}`
            : `${ord.rentalMode === 'rental_30d' ? '30-Day Rental' : 'Number Active'}: ${ord.platformName}`,
      subtitle: `${ord.address} • ${ord.region}`,
      timestamp: ord.createdAt,
      tsMs: new Date(ord.createdAt).getTime() || 0,
      target: ord.status === 'active' ? ('inbox' as const) : ('history' as const),
      channelId: ord.channelId,
    })),
    ...walletTransactions
      .filter((tx) => tx.kind === 'bill' || (tx.kind === 'deposit' && tx.status === 'success'))
      .slice(0, 12)
      .map((tx) => {
        const isDeposit = tx.kind === 'deposit';
        const isRefunded = tx.status === 'refunded';
        return {
          id: `tx-${tx.id}`,
          title: isDeposit
            ? `Wallet Credited · +${formatNaira(tx.amountKobo)}`
            : isRefunded
              ? `Refunded: ${tx.title}`
              : `${tx.title} Delivered`,
          subtitle: isDeposit
            ? `${tx.title} • ${tx.reference}`
            : `${tx.subtitle} • ${formatNaira(tx.amountKobo)}`,
          timestamp: tx.createdAt,
          tsMs: new Date(tx.createdAt).getTime() || 0,
          target: 'history' as const,
          channelId: undefined as string | undefined,
        };
      }),
  ]
    .sort((a, b) => b.tsMs - a.tsMs)
    .slice(0, 16);

  const unreadNotificationsCount = notifications.filter((n) => n.tsMs > lastSeenNotifMs).length;

  const markNotificationsRead = () => {
    const now = Date.now();
    setLastSeenNotifMs(now);
    try {
      localStorage.setItem('twelesms_notif_seen_v1', String(now));
    } catch {
      // Ignore storage errors
    }
  };

  const navigateHomeSection = (section: HomeSection) => {
    setActiveTab('home');
    setHomeSection(section);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const openDigitalService = (service: DigitalServiceKind, billMode?: DigitalBillMode) => {
    const isUnlocked =
      service === 'airtime-bills' ||
      Boolean(serviceAvailability[service]) ||
      (service === 'travel-esim' && isOwnerEmailMatch);
    if (!isUnlocked) {
      showToast('This service is coming soon.');
      return;
    }
    setDigitalService(service);
    if (billMode) {
      setDigitalBillMode(billMode);
    }
    navigateHomeSection('services');
  };

  const handleOpenGetApp = async () => {
    if (isPwaInstallable) {
      const accepted = await promptPwaInstall();
      if (accepted) {
        showToast('Twele added to your Home Screen!');
        return;
      }
    }
    setIsGetAppModalOpen(true);
  };

  const isBuyNumbersPillActive = activeTab === 'buy-numbers';
  const isDataAirtimePillActive =
    activeTab === 'home' &&
    homeSection === 'services' &&
    digitalService === 'airtime-bills' &&
    (digitalBillMode === 'data' || digitalBillMode === 'airtime');
  const isBillsPillActive =
    activeTab === 'home' &&
    homeSection === 'services' &&
    digitalService === 'airtime-bills' &&
    digitalBillMode === 'bills';
  const isSocialBoostPillActive = activeTab === 'home' && homeSection === 'social-boost';

  return (
    <div className="relative min-h-[100dvh] w-full max-w-full overflow-x-clip bg-[#F7F6FB] md:bg-[#EEEBF7] text-slate-900">
      <AppBackground />
      <div className="relative z-10 min-h-[100dvh] w-full md:max-w-xl md:mx-auto flex flex-col bg-[#F7F6FB] md:border-x md:border-purple-200/70 md:shadow-[0_0_48px_rgba(91,17,237,0.08)]">
      {/* Permanent Locked Top Header (fixed so it never scrolls away on iOS Safari / PWA) */}
      <header
        style={{ paddingTop: 'env(safe-area-inset-top, 12px)' }}
        className="fixed top-0 left-0 right-0 md:left-1/2 md:right-auto md:-translate-x-1/2 md:w-full md:max-w-xl z-30 bg-white border-b border-purple-100/90 md:border-x md:border-purple-200/70 shadow-[0_2px_12px_rgba(91,17,237,0.06)]"
      >
        <div className="w-full px-4 pt-1.5 pb-2.5 short:px-3 short:pt-1 short:pb-1.5 relative">
          {/* Top Row: Menu | Mathematically Centered Twele Purple & Gold Logo | Bell + Avatar */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              aria-label="Open menu"
              className="justify-self-start w-10 h-10 short:w-8 short:h-8 rounded-xl short:rounded-lg bg-white hover:bg-[#f5f2ff] border border-purple-100 shadow-xs text-slate-700 flex items-center justify-center shrink-0 cursor-pointer relative"
            >
              <Menu className="w-5 h-5 short:w-4 short:h-4" />
              {activeNumbersCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 bg-[#5b11ed] text-white text-[10px] font-mono font-bold rounded-full flex items-center justify-center">
                  {activeNumbersCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigateHomeSection('dashboard')}
              aria-label="Go to Twele Home"
              className="justify-self-center min-w-0 flex items-center justify-center cursor-pointer short:scale-90 origin-center"
            >
              <TweleBrandLogo variant="header" />
            </button>

            <div className="justify-self-end flex items-center gap-1 bg-white border border-purple-100 rounded-full p-1 short:p-0.5 shadow-xs shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsNotificationsOpen((prev) => {
                    const next = !prev;
                    if (next) {
                      markNotificationsRead();
                    }
                    return next;
                  });
                }}
                aria-label="Open notifications"
                className="w-8 h-8 short:w-7 short:h-7 rounded-full bg-[#f5f2ff] hover:bg-purple-100 text-[#5b11ed] flex items-center justify-center relative cursor-pointer transition-colors"
              >
                <Bell className="w-4 h-4 short:w-3.5 short:h-3.5" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 bg-[#5b11ed] text-white text-[10px] font-mono font-bold rounded-full flex items-center justify-center">
                    {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsNotificationsOpen(false);
                  setActiveTab('profile');
                }}
                aria-label="Open profile and photo settings"
                className="w-8 h-8 short:w-7 short:h-7 rounded-full overflow-hidden shadow-xs cursor-pointer hover:opacity-95 transition-opacity ring-1 ring-purple-200/80"
              >
                <UserAvatar
                  photoURL={userProfile.photoURL}
                  seed={userProfile.uid || userProfile.email}
                  displayName={userProfile.displayName}
                  className="w-8 h-8 short:w-7 short:h-7 rounded-full"
                />
              </button>
            </div>
          </div>

          {/* "Buy" Quick-Pills Horizontal Action Bar */}
          <nav
            aria-label="Quick Buy Services"
            className="mt-2 pt-2 short:mt-1 short:pt-1 border-t border-purple-100/70 flex items-center gap-2 short:gap-1.5 overflow-x-auto no-scrollbar"
          >
            <span className="text-xs short:text-[11px] font-extrabold text-slate-900 tracking-tight shrink-0 pr-0.5">
              Buy
            </span>

            <button
              type="button"
              onClick={() => {
                setActiveTab('buy-numbers');
                window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
              }}
              className={`inline-flex items-center gap-1.5 short:gap-1 px-3 py-1.5 short:px-2.5 short:py-0.5 rounded-full border text-xs short:text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all duration-150 ${
                isBuyNumbersPillActive
                  ? 'bg-[#5b11ed] border-[#5b11ed] text-white shadow-sm shadow-[#5b11ed]/25'
                  : 'bg-[#f5f2ff] border-[#5b11ed]/35 text-[#5b11ed] hover:bg-[#ece6ff]'
              }`}
            >
              <span aria-hidden="true">📱</span>
              <span>Numbers</span>
            </button>

            <button
              type="button"
              onClick={() => openDigitalService('airtime-bills', 'data')}
              className={`inline-flex items-center gap-1.5 short:gap-1 px-3 py-1.5 short:px-2.5 short:py-0.5 rounded-full border text-xs short:text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all duration-150 ${
                isDataAirtimePillActive
                  ? 'bg-[#5b11ed] border-[#5b11ed] text-white shadow-sm shadow-[#5b11ed]/25'
                  : 'bg-[#f5f2ff] border-[#5b11ed]/35 text-[#5b11ed] hover:bg-[#ece6ff]'
              }`}
            >
              <span aria-hidden="true">📶</span>
              <span>Data/Airtime</span>
            </button>

            <button
              type="button"
              onClick={() => openDigitalService('airtime-bills', 'bills')}
              className={`inline-flex items-center gap-1.5 short:gap-1 px-3 py-1.5 short:px-2.5 short:py-0.5 rounded-full border text-xs short:text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all duration-150 ${
                isBillsPillActive
                  ? 'bg-[#5b11ed] border-[#5b11ed] text-white shadow-sm shadow-[#5b11ed]/25'
                  : 'bg-[#f5f2ff] border-[#5b11ed]/35 text-[#5b11ed] hover:bg-[#ece6ff]'
              }`}
            >
              <span aria-hidden="true">⚡</span>
              <span>Bills</span>
            </button>

            <button
              type="button"
              onClick={() => navigateHomeSection('social-boost')}
              className={`inline-flex items-center gap-1.5 short:gap-1 px-3 py-1.5 short:px-2.5 short:py-0.5 rounded-full border text-xs short:text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all duration-150 ${
                isSocialBoostPillActive
                  ? 'bg-[#5b11ed] border-[#5b11ed] text-white shadow-sm shadow-[#5b11ed]/25'
                  : 'bg-[#f5f2ff] border-[#5b11ed]/35 text-[#5b11ed] hover:bg-[#ece6ff]'
              }`}
            >
              <span aria-hidden="true">🚀</span>
              <span>Social Boost</span>
            </button>
          </nav>
        </div>
      </header>

      {/* Notification Dropdown Panel (outside sticky header stacking context) */}
      {isNotificationsOpen && (
        <div className="fixed inset-0 z-50">
          <div
            className="fixed inset-0 bg-slate-900/20"
            onClick={() => setIsNotificationsOpen(false)}
            aria-hidden="true"
          />
          <div className="relative max-w-xl mx-auto px-4 pt-28 short:pt-20 flex justify-end pointer-events-none">
            <div
              onClick={(e) => e.stopPropagation()}
              className="pointer-events-auto w-80 max-w-full bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#7C3AED]" />
                  <span className="text-xs font-bold text-slate-900">Notifications</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsNotificationsOpen(false)}
                  aria-label="Close notifications"
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {notifications.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-500">
                  No notifications yet. Airtime, data, deposits, and incoming OTP alerts will appear here.
                </div>
              ) : (
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {notifications.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setIsNotificationsOpen(false);
                        const targetChannel = channels.find((c) => c.id === item.channelId);
                        if (targetChannel) {
                          setOpenedFromHistory(targetChannel.status !== 'active');
                          setSelectedChannelId(targetChannel.id);
                          setInboxInitialSubTab('active');
                          navigateHomeSection('inbox');
                        } else {
                          setActiveTab('history');
                        }
                      }}
                      className="w-full px-4 py-3 text-left hover:bg-[#F5F3FF] active:bg-purple-50 transition-colors cursor-pointer flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{item.subtitle}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {new Date(item.timestamp).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Safe-area + fixed header spacer (logo row + Buy quick-pills row) so content starts cleanly underneath */}
      <div aria-hidden="true" style={{ paddingTop: 'env(safe-area-inset-top, 12px)' }} className="shrink-0">
        <div className="h-[104px] short:h-[76px]" />
      </div>

      {/* Mobile Pull-to-Refresh (syncs pending deposits, balance, and orders) */}
      <PullToRefresh
        enabled={!isFundModalOpen && !isDrawerOpen && !isNotificationsOpen && !isGetAppModalOpen}
        onRefresh={handlePullToRefresh}
      />

      {/* Main Content */}
      <main className="relative z-10 flex-1 w-full min-w-0 overflow-x-hidden">
        <Suspense fallback={LazyFallback}>

        {activeTab === 'home' && homeSection === 'dashboard' && (
          <PlusVerifyHome
            userProfile={userProfile}
            activeChannels={activeChannelsList}
            isLoadingBalance={isBalanceSyncing}
            showGetApp={!isPwaInstalled}
            isOwner={isOwnerEmailMatch}
            serviceAvailability={serviceAvailability}
            onOpenFund={() => setIsFundModalOpen(true)}
            onGoBuyNumber={() => setActiveTab('buy-numbers')}
            onOpenRent30Day={() => {
              setOpenedFromHistory(false);
              setInboxInitialSubTab('rent');
              navigateHomeSection('inbox');
            }}
            onGoHistory={() => {
              void refreshCustomerWorkspace();
              setActiveTab('history');
            }}
            onOpenActiveInbox={(channelId) => {
              setOpenedFromHistory(false);
              if (channelId) {
                setSelectedChannelId(channelId);
              }
              setInboxInitialSubTab('active');
              navigateHomeSection('inbox');
            }}
            onOpenDigitalService={openDigitalService}
            onOpenSocialBoost={() => navigateHomeSection('social-boost')}
            onGetApp={() => void handleOpenGetApp()}
          />
        )}

        {activeTab === 'home' && homeSection === 'services' && (
          <DigitalServicesView
            initialService={digitalService}
            initialBillMode={digitalBillMode}
            userProfile={userProfile}
            isOwner={isOwnerEmailMatch}
            exchangeRateNgn={platformSettings.exchangeRateNgn}
            markupNgn={platformSettings.markupNgn}
            airtimeMarkupPercent={platformSettings.airtimeMarkupPercent}
            dataMarkupNgn={platformSettings.dataMarkupNgn}
            billsFeeNgn={platformSettings.billsFeeNgn}
            onDeductWallet={handleDeductWallet}
            onOpenFund={() => setIsFundModalOpen(true)}
            onBackHome={() => navigateHomeSection('dashboard')}
            onCopyToast={showToast}
            onReportIssue={() => setActiveTab('support')}
            onOrderCompleted={() => void refreshCustomerWorkspace()}
            onBalanceUpdated={(newBal) => {
              setUserProfile((p) => (p ? { ...p, balanceCents: newBal } : null));
            }}
          />
        )}

        {activeTab === 'home' && homeSection === 'social-boost' && (
          <SocialBoostView
            userProfile={userProfile}
            exchangeRateNgn={platformSettings.exchangeRateNgn}
            socialMarkupPercent={platformSettings.socialMarkupPercent}
            onOpenFund={() => setIsFundModalOpen(true)}
            onBackHome={() => navigateHomeSection('dashboard')}
            onCopyToast={showToast}
            onOrderCompleted={() => void refreshCustomerWorkspace()}
            onBalanceUpdated={(newBal) => {
              setUserProfile((p) => (p ? { ...p, balanceCents: newBal } : null));
            }}
            onGoHistory={() => {
              void refreshCustomerWorkspace();
              setActiveTab('history');
            }}
          />
        )}

        {activeTab === 'buy-numbers' && (
          <BuyNumberHome
            userProfile={userProfile}
            exchangeRateNgn={platformSettings.exchangeRateNgn}
            markupNgn={platformSettings.markupNgn}
            onOpenFund={() => setIsFundModalOpen(true)}
            onGetNumber={handleGetNumber}
            onBackHome={() => navigateHomeSection('dashboard')}
            onOpenRent30Day={() => {
              setOpenedFromHistory(false);
              setInboxInitialSubTab('rent');
              navigateHomeSection('inbox');
            }}
          />
        )}

        {activeTab === 'home' && homeSection === 'inbox' && (
          <ActiveNumberInbox
            userProfile={userProfile}
            channels={channels}
            orders={orders}
            messages={messages}
            selectedChannelId={selectedChannelId}
            openedFromHistory={openedFromHistory}
            exchangeRateNgn={platformSettings.exchangeRateNgn}
            markupNgn={platformSettings.markupNgn}
            initialSubTab={inboxInitialSubTab}
            onBackToMenu={() => navigateHomeSection('dashboard')}
            onSelectChannel={(id) => {
              setOpenedFromHistory(false);
              setSelectedChannelId(id);
            }}
            onCheckLiveOtp={handleCheckLiveOtp}
            onCancelAndRefund={handleCancelAndRefund}
            onRent30DayNumber={handleGetNumber}
            onRenewChannel={handleRenewChannel}
            onUpdateVoiceRouting={handleUpdateVoiceRouting}
            onOpenFund={() => setIsFundModalOpen(true)}
            onCopyToast={showToast}
            onGoBuyNumber={() => setActiveTab('buy-numbers')}
          />
        )}

        {activeTab === 'history' && (
          <OrderHistoryView
            orders={orders}
            messages={messages}
            walletTransactions={walletTransactions}
            onOpenChannel={(channelId) => {
              setOpenedFromHistory(true);
              setSelectedChannelId(channelId);
              setInboxInitialSubTab('active');
              navigateHomeSection('inbox');
            }}
            onCopyToast={showToast}
            onGoBuyNumber={() => setActiveTab('buy-numbers')}
            onBackHome={() => navigateHomeSection('dashboard')}
            onReportIssue={() => setActiveTab('support')}
            onRefreshWorkspace={() => void refreshCustomerWorkspace()}
            onBalanceUpdated={(newBal) => {
              setUserProfile((p) => (p ? { ...p, balanceCents: newBal } : null));
            }}
          />
        )}

        {activeTab === 'support' && (
          <SupportView
            userProfile={userProfile}
            tickets={tickets}
            onSubmitTicket={handleSubmitSupportTicket}
            onDeleteTicket={handleDeleteSupportTicket}
            onBackHome={() => navigateHomeSection('dashboard')}
          />
        )}

        {activeTab === 'tutorial' && (
          <TutorialView
            onGoBuyNumber={() => setActiveTab('buy-numbers')}
            onOpenRent30Day={() => {
              setOpenedFromHistory(false);
              setInboxInitialSubTab('rent');
              navigateHomeSection('inbox');
            }}
            onOpenFund={() => setIsFundModalOpen(true)}
            onBackHome={() => navigateHomeSection('dashboard')}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            userProfile={userProfile}
            onUpdateDisplayName={async (displayName) => {
              const targetUid = user?.uid || userProfile.uid;
              await updateUserDisplayName(targetUid, displayName);
              setUserProfile((prev) => (prev ? { ...prev, displayName } : prev));
            }}
            onUpdateUsername={async (username) => {
              const targetUid = user?.uid || userProfile.uid;
              const saved = await updateUserUsername(targetUid, userProfile.email, username);
              setUserProfile((prev) => (prev ? { ...prev, username: saved } : prev));
              return saved;
            }}
            onUpdatePhotoURL={async (photoURL) => {
              const targetUid = user?.uid || userProfile.uid;
              await updateUserPhotoURL(targetUid, photoURL);
              setUserProfile((prev) => (prev ? { ...prev, photoURL } : prev));
            }}
            onRewardBalanceUpdated={(newBalanceKobo) => {
              setUserProfile((prev) =>
                prev ? { ...prev, balanceCents: newBalanceKobo } : prev
              );
              void refreshCustomerWorkspace().catch(() => {});
            }}
            onBackHome={() => navigateHomeSection('dashboard')}
            onCopyToast={showToast}
            onSignOut={handleSignOut}
          />
        )}

        </Suspense>
      </main>

      {/* Bottom Navigation Bar (Home, Buy Numbers, History, Active Inbox) */}
      <nav
        aria-label="Bottom navigation"
        className="fixed bottom-0 left-0 right-0 md:left-1/2 md:right-auto md:-translate-x-1/2 md:w-full md:max-w-xl z-30 bg-white border-t border-purple-100/80 md:border-x md:border-purple-200/70 shadow-lg pb-[env(safe-area-inset-bottom)] after:content-[''] after:absolute after:top-full after:left-0 after:right-0 after:h-[120px] after:bg-white after:pointer-events-none"
      >
        <div className="w-full grid grid-cols-4 h-16 short:h-11">
          {(
            [
              { id: 'home', label: 'Home', icon: LayoutGrid },
              { id: 'buy-numbers', label: 'Buy Numbers', icon: MessageSquareText },
              { id: 'history', label: 'History', icon: History },
              {
                id: 'active-inbox',
                label: 'Active Inbox',
                icon: Smartphone,
                badge: activeNumbersCount,
              },
            ] as Array<{
              id: 'home' | 'buy-numbers' | 'history' | 'active-inbox';
              label: string;
              icon: typeof LayoutGrid;
              badge?: number;
            }>
          ).map((tab) => {
            const Icon = tab.icon;
            const active =
              tab.id === 'active-inbox'
                ? activeTab === 'home' && homeSection === 'inbox'
                : tab.id === 'home'
                  ? activeTab === 'home' && homeSection !== 'inbox'
                  : activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'active-inbox') {
                    setOpenedFromHistory(false);
                    setInboxInitialSubTab('active');
                    setActiveTab('home');
                    setHomeSection('inbox');
                  } else if (tab.id === 'home') {
                    setHomeSection('dashboard');
                    setActiveTab('home');
                  } else {
                    if (tab.id === 'history') {
                      void refreshCustomerWorkspace();
                    }
                    setActiveTab(tab.id);
                  }
                }}
                className={`relative flex flex-col short:flex-row items-center justify-center gap-1 short:gap-1.5 px-1 text-[11px] short:text-[10.5px] font-semibold transition-colors cursor-pointer ${
                  active ? 'text-[#7C3AED]' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <span className="relative shrink-0">
                  <Icon className="w-5 h-5 short:w-4 short:h-4" />
                  {tab.badge !== undefined && tab.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 bg-[#7C3AED] text-white text-[9px] font-mono font-bold rounded-full flex items-center justify-center">
                      {tab.badge > 9 ? '9+' : tab.badge}
                    </span>
                  )}
                </span>
                <span className="truncate">{tab.label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 w-10 h-0.5 rounded-full bg-[#7C3AED]"
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Slide-out 3-Line Menu Drawer */}
      {isDrawerOpen && (
        <Suspense fallback={null}>
          <SideDrawerMenu
            isOpen={isDrawerOpen}
            activeNumbersCount={activeNumbersCount}
            showGetApp={!isPwaInstalled}
            isOwner={isOwnerEmailMatch}
            serviceAvailability={serviceAvailability}
            onClose={() => setIsDrawerOpen(false)}
            onGoHome={() => navigateHomeSection('dashboard')}
            onGoBuyNumber={() => setActiveTab('buy-numbers')}
            onOpenRent30Day={() => {
              setOpenedFromHistory(false);
              setInboxInitialSubTab('rent');
              navigateHomeSection('inbox');
            }}
            onOpenActiveInbox={() => {
              setOpenedFromHistory(false);
              setInboxInitialSubTab('active');
              navigateHomeSection('inbox');
            }}
            onGoHistory={() => {
              void refreshCustomerWorkspace();
              setActiveTab('history');
            }}
            onGoTutorial={() => setActiveTab('tutorial')}
            onGoSupport={() => setActiveTab('support')}
            onGoProfile={() => setActiveTab('profile')}
            onOpenDigitalService={openDigitalService}
            onOpenSocialBoost={() => navigateHomeSection('social-boost')}
            onGetApp={() => void handleOpenGetApp()}
          />
        </Suspense>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-20 short:bottom-14 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] px-4 py-2.5 bg-slate-900 text-white text-xs font-bold rounded-xl shadow-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#A78BFA]" />
          <span className="truncate">{toastMessage}</span>
        </div>
      )}

      {isFundModalOpen && (
        <Suspense fallback={null}>
          <FundWalletModal
            isOpen={isFundModalOpen}
            userName={userProfile.displayName}
            currentBalanceKobo={userProfile.balanceCents}
            bankName={platformSettings.bankName}
            exchangeRateNgn={platformSettings.exchangeRateNgn}
            onClose={() => setIsFundModalOpen(false)}
            onGoSupport={() => setActiveTab('support')}
            onDepositActivity={() => void refreshCustomerWorkspace()}
          />
        </Suspense>
      )}

      {isGetAppModalOpen && (
        <Suspense fallback={null}>
          <GetAppModal
            isOpen={isGetAppModalOpen}
            isInstallable={isPwaInstallable}
            isInstalled={isPwaInstalled}
            detectedPlatform={pwaPlatform}
            onInstallPrompt={async () => {
              const accepted = await promptPwaInstall();
              if (accepted) {
                showToast('Twele added to your Home Screen!');
              }
              return accepted;
            }}
            onClose={() => setIsGetAppModalOpen(false)}
          />
        </Suspense>
      )}

      <OfflineIndicator />

      {isOwnerTotpModalOpen && adminRole === 'owner' && user && (
        <Suspense fallback={null}>
          <OwnerTotpSetupModal
            user={user}
            onComplete={async () => {
              setIsOwnerTotpModalOpen(false);
              await handleOwnerTotpVerified();
            }}
            onClose={() => setIsOwnerTotpModalOpen(false)}
          />
        </Suspense>
      )}
      </div>
    </div>
  );
}
