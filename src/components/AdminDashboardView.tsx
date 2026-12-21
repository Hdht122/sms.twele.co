import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  Activity,
  AlertCircle,
  Bell,
  Building2,
  Calendar,
  Camera,
  ChevronRight,
  ChevronsUpDown,
  Clock,
  CreditCard,
  DollarSign,
  Eye,
  EyeOff,
  Gavel,
  Home,
  KeyRound,
  LogOut,
  Menu,
  Phone,
  RefreshCw,
  ScanFace,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Ticket,
  TrendingUp,
  Users,
  Wallet,
  Globe,
  Zap,
  X,
} from 'lucide-react';
import { BOOTSTRAP_ADMIN_EMAIL } from '../services/firestoreService';
import type {
  AdminRecord,
  AdminRole,
  GatewayResellerBalances,
  OrderRecord,
  PlatformSettings,
  StaffInvite,
  SupportTicket,
  UserProfile,
} from '../types';
import { AdminWorkspaceViews } from './admin/AdminWorkspaceViews';
import { OwnerReceiveTopUpModal } from './admin/OwnerReceiveTopUpModal';
import { ProfitBreakdownSection, summarizeProfitMetrics } from './admin/ProfitBreakdownSection';
import { StaffCodeVerifyModal } from './admin/StaffCodeVerifyModal';
import { BiometricPasskeyCard } from './BiometricPasskeyCard';
import { FundWalletModal } from './FundWalletModal';
import { UserAvatar } from './UserAvatar';
import {
  adminApiFetch,
  buildInviteUrl,
  formatProviderLabel,
  isOtpDisputeTicket,
  isWithinDateRange,
  sanitizeAdminError,
  type AdminActionLogRecord,
  type AdminOverviewResponse,
  type AdminPaymentRecord,
  type AdminSection,
  type AdminServiceOrderRecord,
  type AdminStatsSnapshot,
  type DateRangeKey,
  type DirectoryEntry,
  type DisputeRecord,
  type DisputeServiceType,
  type GatewayStatusSummary,
  type OrderFilter,
  type OwnerProfitDashboardResponse,
  type PaymentFilter,
  type ProviderHealthEntry,
  type ProviderLowFundsAlert,
  type RefundAuditRecord,
  type RefundRequestRecord,
  type SmsBalanceInfo,
  type SmsGatewayStatus,
  type StaffActivityLogRecord,
  type TicketFilter,
  type UserSortMode,
} from './admin/adminTypes';

export interface AdminDashboardViewProps {
  adminRole: AdminRole;
  currentAdminUid: string;
  currentAdminEmail: string;
  currentAdminName?: string;
  currentAdminPhotoURL?: string | null;
  onUpdateAdminPhotoURL?: (photoURL: string | null) => Promise<void>;
  platformSettings: PlatformSettings;
  onPlatformSettingsLoaded?: (settings: PlatformSettings) => void;
  onSavePlatformSettings: (next: PlatformSettings) => Promise<void>;
  onOpenOwnerTotpSetup?: () => void;
  onSignOut: () => Promise<void>;
  onCopyToast: (msg: string) => void;
}

const OWNER_ONLY_SECTIONS = new Set<AdminSection>([
  'profit',
  'approvals',
  'payments',
  'users',
  'pricing',
  'staff',
  'providers',
  'staff-activity',
]);

function formatNairaWhole(kobo: number): string {
  const naira = Math.round(Math.max(0, kobo) / 100);
  return `₦${naira.toLocaleString()}`;
}

function formatAdminHeaderName(name: string | undefined, email: string): string {
  const cleanName = (name || '').trim();
  if (cleanName && cleanName.toLowerCase() !== 'admin') {
    return cleanName;
  }
  const localPart = (email || '').split('@')[0]?.trim() || '';
  if (!localPart) return 'Twele Admin';
  return localPart
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function formatProviderLatency(ms: number | null): string | null {
  if (ms === null || !Number.isFinite(ms)) return null;
  if (ms >= 1000) {
    return `${(ms / 1000).toFixed(1)}s`;
  }
  return `${Math.round(ms)}ms`;
}

async function resizeAvatarFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas not supported.'));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function AdminDashboardView({
  adminRole,
  currentAdminUid,
  currentAdminEmail,
  currentAdminName,
  currentAdminPhotoURL,
  onUpdateAdminPhotoURL,
  platformSettings,
  onPlatformSettingsLoaded,
  onSavePlatformSettings,
  onOpenOwnerTotpSetup,
  onSignOut,
  onCopyToast,
}: AdminDashboardViewProps) {
  const isOwner = adminRole === 'owner';
  const adminHeaderName = formatAdminHeaderName(currentAdminName, currentAdminEmail);

  const [activeSection, setActiveSection] = useState<AdminSection>(() => {
    try {
      const cleanPath = window.location.pathname.replace(/\/+$/, '');
      if (isOwner && cleanPath === '/admin/owner-dashboard') {
        return 'profit';
      }
    } catch {
      // Ignore path read errors
    }
    return 'dashboard';
  });
  const [hideOwnerProfit, setHideOwnerProfit] = useState<boolean>(() => {
    try {
      return localStorage.getItem('twelesms_owner_profit_hidden_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [ownerProfitData, setOwnerProfitData] = useState<OwnerProfitDashboardResponse | null>(null);
  const [openOwnerWithdrawModal, setOpenOwnerWithdrawModal] = useState(false);
  const [isOwnerTopUpModalOpen, setIsOwnerTopUpModalOpen] = useState(false);
  const [isOwnerPaystackTopUpOpen, setIsOwnerPaystackTopUpOpen] = useState(false);
  const [gatewayBalances, setGatewayBalances] = useState<GatewayResellerBalances | null>(null);
  const [isLoadingGatewayBalances, setIsLoadingGatewayBalances] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dateRange, setDateRange] = useState<DateRangeKey>(() => (adminRole === 'owner' ? '7d' : 'all'));
  const prevRoleForDateRef = useRef(adminRole);
  useEffect(() => {
    if (prevRoleForDateRef.current !== adminRole) {
      prevRoleForDateRef.current = adminRole;
      if (adminRole !== 'owner') {
        setDateRange('all');
      }
    }
  }, [adminRole]);
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [showSecurityMenu, setShowSecurityMenu] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isTestingEsim, setIsTestingEsim] = useState(false);
  const [esimDiag, setEsimDiag] = useState<{
    keyDetected: boolean;
    secretDetected: boolean;
    matchedKeyEnvName?: string | null;
    matchedSecretEnvName?: string | null;
    detectedEsimEnvNames?: string[];
    configured: boolean;
    balanceAvailable: boolean;
    balanceFormatted: string | null;
    packageCount: number | null;
    latencyMs: number;
    error?: string;
    checkedAt: number;
  } | null>(null);

  const toggleHideOwnerProfit = useCallback(() => {
    setHideOwnerProfit((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('twelesms_owner_profit_hidden_v1', String(next));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  }, []);

  // Enforce strict Owner-only route protection on /admin/owner-dashboard & handle browser history navigation
  useEffect(() => {
    const syncPath = () => {
      try {
        const cleanPath = window.location.pathname.replace(/\/+$/, '');
        if (cleanPath === '/admin/owner-dashboard') {
          if (isOwner) {
            setActiveSection('profit');
          } else {
            window.history.replaceState({}, '', '/admin');
            setActiveSection('dashboard');
          }
        }
      } catch {
        // Ignore history errors
      }
    };
    syncPath();
    window.addEventListener('popstate', syncPath);
    return () => window.removeEventListener('popstate', syncPath);
  }, [isOwner]);

  const [isLoading, setIsLoading] = useState(true);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [userDirectory, setUserDirectory] = useState<Record<string, DirectoryEntry>>({});
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [serviceOrders, setServiceOrders] = useState<AdminServiceOrderRecord[]>([]);
  const [payments, setPayments] = useState<AdminPaymentRecord[]>([]);
  const [actionLogs, setActionLogs] = useState<AdminActionLogRecord[]>([]);
  const [verifiedStaffUids, setVerifiedStaffUids] = useState<string[]>([]);
  const [isStaffVerifyModalOpen, setIsStaffVerifyModalOpen] = useState(false);
  const [staffRecords, setStaffRecords] = useState<AdminRecord[]>([]);
  const [staffInvites, setStaffInvites] = useState<StaffInvite[]>([]);
  const [liveStats, setLiveStats] = useState<AdminStatsSnapshot | null>(null);
  const [smsStatus, setSmsStatus] = useState<SmsGatewayStatus | null>(null);
  const [smsBalance, setSmsBalance] = useState<SmsBalanceInfo | null>(null);
  const [gatewayStatus, setGatewayStatus] = useState<GatewayStatusSummary | null>(null);

  // Operational & Security systems state
  const [providerHealth, setProviderHealth] = useState<ProviderHealthEntry[]>([]);
  const [lowFundsAlerts, setLowFundsAlerts] = useState<ProviderLowFundsAlert[]>([]);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);
  const [disputes, setDisputes] = useState<DisputeRecord[]>([]);
  const [busyDisputeId, setBusyDisputeId] = useState<string | null>(null);
  const [staffActivityLogs, setStaffActivityLogs] = useState<StaffActivityLogRecord[]>([]);
  const [refundAudits, setRefundAudits] = useState<RefundAuditRecord[]>([]);
  const [isLoadingStaffActivity, setIsLoadingStaffActivity] = useState(false);
  const [refundRequests, setRefundRequests] = useState<RefundRequestRecord[]>([]);
  const [isLoadingRefundRequests, setIsLoadingRefundRequests] = useState(false);
  const [busyRefundRequestId, setBusyRefundRequestId] = useState<string | null>(null);

  // Tickets state
  const [ticketFilter, setTicketFilter] = useState<TicketFilter>('all');
  const [ticketOwnerFilter, setTicketOwnerFilter] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, SupportTicket['status']>>({});
  const [savingTicketId, setSavingTicketId] = useState<string | null>(null);

  // Users state (Owner only)
  const [userSearch, setUserSearch] = useState('');
  const [userSort, setUserSort] = useState<UserSortMode>('newest');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  // Staff Invite form state (Owner only)
  const [inviteEmail, setInviteEmail] = useState('');
  const [isCreatingInvite, setIsCreatingInvite] = useState(false);
  const [latestInvite, setLatestInvite] = useState<StaffInvite | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  // Orders state
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderOwnerFilter, setOrderOwnerFilter] = useState<string | null>(null);
  const [resolvingOrderId, setResolvingOrderId] = useState<string | null>(null);

  // Payments state (Owner only)
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');
  const [paymentSearch, setPaymentSearch] = useState('');

  // Pricing & Provider form state (Owner only)
  const [exchangeRateNgn, setExchangeRateNgn] = useState(String(platformSettings.exchangeRateNgn));
  const [markupNgn, setMarkupNgn] = useState(String(platformSettings.markupNgn));
  const [airtimeMarkupPercent, setAirtimeMarkupPercent] = useState(
    String(platformSettings.airtimeMarkupPercent ?? 0)
  );
  const [dataMarkupNgn, setDataMarkupNgn] = useState(String(platformSettings.dataMarkupNgn ?? 50));
  const [billsFeeNgn, setBillsFeeNgn] = useState(String(platformSettings.billsFeeNgn ?? 100));
  const [socialMarkupPercent, setSocialMarkupPercent] = useState(
    String(platformSettings.socialMarkupPercent ?? 65)
  );
  const [bankName, setBankName] = useState<PlatformSettings['bankName']>(platformSettings.bankName);
  const [smsProvider, setSmsProvider] = useState<PlatformSettings['smsProvider']>(
    platformSettings.smsProvider
  );
  const [isSavingPricing, setIsSavingPricing] = useState(false);
  const [pricingSavedAt, setPricingSavedAt] = useState<string | null>(null);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const onCopyToastRef = useRef(onCopyToast);
  const onPlatformSettingsLoadedRef = useRef(onPlatformSettingsLoaded);
  const loadInFlightRef = useRef(false);

  useEffect(() => {
    onCopyToastRef.current = onCopyToast;
  }, [onCopyToast]);

  useEffect(() => {
    onPlatformSettingsLoadedRef.current = onPlatformSettingsLoaded;
  }, [onPlatformSettingsLoaded]);

  // Enforce strict Owner vs Staff section guard
  useEffect(() => {
    if (!isOwner && OWNER_ONLY_SECTIONS.has(activeSection)) {
      setActiveSection('dashboard');
    }
  }, [isOwner, activeSection]);

  useEffect(() => {
    setExchangeRateNgn(String(platformSettings.exchangeRateNgn));
    setMarkupNgn(String(platformSettings.markupNgn));
    setAirtimeMarkupPercent(String(platformSettings.airtimeMarkupPercent ?? 0));
    setDataMarkupNgn(String(platformSettings.dataMarkupNgn ?? 50));
    setBillsFeeNgn(String(platformSettings.billsFeeNgn ?? 100));
    setSocialMarkupPercent(String(platformSettings.socialMarkupPercent ?? 65));
    setBankName(platformSettings.bankName);
    setSmsProvider(platformSettings.smsProvider);
  }, [
    platformSettings.exchangeRateNgn,
    platformSettings.markupNgn,
    platformSettings.airtimeMarkupPercent,
    platformSettings.dataMarkupNgn,
    platformSettings.billsFeeNgn,
    platformSettings.socialMarkupPercent,
    platformSettings.bankName,
    platformSettings.smsProvider,
  ]);

  const appendLocalActionLog = useCallback(
    (action: string, target: string, details: string) => {
      const next: AdminActionLogRecord = {
        id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        actorUid: currentAdminUid,
        actorEmail: currentAdminEmail,
        actorRole: isOwner ? 'owner' : 'staff',
        action,
        target,
        details,
        createdAt: new Date().toISOString(),
      };
      setActionLogs((prev) => [next, ...prev]);
    },
    [currentAdminEmail, currentAdminUid, isOwner]
  );

  const syncTicketDrafts = useCallback((nextTickets: SupportTicket[]) => {
    setReplyDrafts((prev) => {
      const nextReplies: Record<string, string> = {};
      for (const t of nextTickets) {
        nextReplies[t.id] = prev[t.id] !== undefined ? prev[t.id] : t.adminReply || '';
      }
      return nextReplies;
    });
    setStatusDrafts((prev) => {
      const nextStatuses: Record<string, SupportTicket['status']> = {};
      for (const t of nextTickets) {
        nextStatuses[t.id] = prev[t.id] !== undefined ? prev[t.id] : t.status;
      }
      return nextStatuses;
    });
  }, []);

  const fetchProviderHealth = useCallback(async (forceRefresh = false) => {
    setIsCheckingHealth(true);
    try {
      const data = forceRefresh
        ? await adminApiFetch<{
            ok?: boolean;
            providers?: ProviderHealthEntry[];
            lowFundsAlerts?: ProviderLowFundsAlert[];
          }>('/api/admin/providers/health/check', { method: 'POST' })
        : await adminApiFetch<{
            ok?: boolean;
            providers?: ProviderHealthEntry[];
            lowFundsAlerts?: ProviderLowFundsAlert[];
          }>('/api/admin/providers/health');
      if (Array.isArray(data.providers)) {
        setProviderHealth(data.providers);
      }
      if (isOwner && Array.isArray(data.lowFundsAlerts)) {
        setLowFundsAlerts(data.lowFundsAlerts);
      } else if (!isOwner) {
        setLowFundsAlerts([]);
      }
      if (forceRefresh) {
        onCopyToastRef.current(isOwner ? 'Provider balances refreshed' : 'Service status refreshed');
      }
    } catch (err) {
      if (forceRefresh) {
        onCopyToastRef.current(
          sanitizeAdminError(
            err,
            isOwner ? 'Unable to run provider health check.' : 'Unable to check service status.'
          )
        );
      }
    } finally {
      setIsCheckingHealth(false);
    }
  }, [isOwner]);

  const handleTestEsimConnection = useCallback(async () => {
    if (!isOwner) return;
    setIsTestingEsim(true);
    try {
      const data = await adminApiFetch<{
        ok?: boolean;
        keyDetected?: boolean;
        secretDetected?: boolean;
        matchedKeyEnvName?: string | null;
        matchedSecretEnvName?: string | null;
        detectedEsimEnvNames?: string[];
        configured?: boolean;
        balanceAvailable?: boolean;
        balanceFormatted?: string | null;
        packageCount?: number | null;
        latencyMs?: number;
        error?: string;
      }>('/api/admin/owner/esim-diagnostic');
      setEsimDiag({
        keyDetected: Boolean(data.keyDetected),
        secretDetected: Boolean(data.secretDetected),
        matchedKeyEnvName: data.matchedKeyEnvName ?? null,
        matchedSecretEnvName: data.matchedSecretEnvName ?? null,
        detectedEsimEnvNames: Array.isArray(data.detectedEsimEnvNames)
          ? data.detectedEsimEnvNames
          : [],
        configured: Boolean(data.configured),
        balanceAvailable: Boolean(data.balanceAvailable),
        balanceFormatted: data.balanceFormatted ?? null,
        packageCount: typeof data.packageCount === 'number' ? data.packageCount : null,
        latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : 0,
        error: data.error,
        checkedAt: Date.now(),
      });
      if (data.configured && data.balanceAvailable) {
        onCopyToastRef.current(
          `eSIM Access connected${data.balanceFormatted ? ` (${data.balanceFormatted})` : ''}`
        );
      } else if (!data.keyDetected) {
        onCopyToastRef.current('ESIM_ACCESS_KEY not detected on running server');
      } else {
        onCopyToastRef.current(data.error || 'eSIM Access check completed');
      }
    } catch (err) {
      const msg = sanitizeAdminError(err, 'Unable to run eSIM Access diagnostic.');
      setEsimDiag({
        keyDetected: false,
        secretDetected: false,
        configured: false,
        balanceAvailable: false,
        balanceFormatted: null,
        packageCount: null,
        latencyMs: 0,
        error: msg,
        checkedAt: Date.now(),
      });
      onCopyToastRef.current(msg);
    } finally {
      setIsTestingEsim(false);
    }
  }, [isOwner]);

  const handleDismissLowFundsAlert = useCallback(
    async (provider: 'smspool' | 'clubkonnect' | 'esim_access' | 'smm_gateway') => {
    try {
      const data = await adminApiFetch<{
        ok?: boolean;
        lowFundsAlerts?: ProviderLowFundsAlert[];
      }>('/api/admin/providers/low-funds-alerts/dismiss', {
        method: 'POST',
        body: JSON.stringify({ provider }),
      });
      if (Array.isArray(data.lowFundsAlerts)) {
        setLowFundsAlerts(data.lowFundsAlerts);
      } else {
        setLowFundsAlerts((prev) => prev.filter((item) => item.provider !== provider));
      }
      onCopyToastRef.current('Low-funds alert dismissed');
    } catch (err) {
      onCopyToastRef.current(sanitizeAdminError(err, 'Unable to dismiss alert.'));
    }
  }, []);

  const fetchDisputesList = useCallback(async () => {
    try {
      const data = await adminApiFetch<{ ok?: boolean; disputes?: DisputeRecord[] }>(
        '/api/admin/disputes'
      );
      if (Array.isArray(data.disputes)) {
        setDisputes(data.disputes);
      }
    } catch {
      // Keep existing disputes list on background failure
    }
  }, []);

  const fetchStaffActivityLogs = useCallback(async () => {
    if (!isOwner) return;
    setIsLoadingStaffActivity(true);
    try {
      const data = await adminApiFetch<{
        ok?: boolean;
        logs?: StaffActivityLogRecord[];
        refundAudits?: RefundAuditRecord[];
      }>('/api/admin/staff-activity-logs');
      if (Array.isArray(data.logs)) setStaffActivityLogs(data.logs);
      if (Array.isArray(data.refundAudits)) setRefundAudits(data.refundAudits);
    } catch {
      // Non-fatal
    } finally {
      setIsLoadingStaffActivity(false);
    }
  }, [isOwner]);

  const fetchRefundRequests = useCallback(async () => {
    if (!isOwner) return;
    setIsLoadingRefundRequests(true);
    try {
      const data = await adminApiFetch<{
        ok?: boolean;
        requests?: RefundRequestRecord[];
      }>('/api/admin/refund-requests');
      if (Array.isArray(data.requests)) {
        setRefundRequests(data.requests);
      }
    } catch {
      // Non-fatal
    } finally {
      setIsLoadingRefundRequests(false);
    }
  }, [isOwner]);

  const fetchOwnerProfitDashboard = useCallback(async () => {
    if (!isOwner) return;
    try {
      const data = await adminApiFetch<OwnerProfitDashboardResponse>(
        '/api/admin/owner/profit-dashboard'
      );
      if (data && data.summary) {
        setOwnerProfitData(data);
      }
    } catch {
      // Non-fatal; fallback metrics remain available from completed orders
    }
  }, [isOwner]);

  const fetchGatewayBalances = useCallback(async () => {
    if (!isOwner) return;
    setIsLoadingGatewayBalances(true);
    try {
      const data = await adminApiFetch<{
        ok?: boolean;
        balances?: GatewayResellerBalances;
      }>('/api/admin/gateway-balances');
      if (data?.balances) {
        setGatewayBalances(data.balances);
      }
    } catch {
      // Non-fatal; gateway balances fallback to inline values
    } finally {
      setIsLoadingGatewayBalances(false);
    }
  }, [isOwner]);

  const loadData = useCallback(async () => {
    if (loadInFlightRef.current) return;
    loadInFlightRef.current = true;
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await adminApiFetch<AdminOverviewResponse>('/api/admin/overview');

      const nextUsers = Array.isArray(data.users) ? data.users : [];
      const nextTickets = Array.isArray(data.tickets) ? data.tickets : [];
      const nextOrders = Array.isArray(data.orders) ? data.orders : [];
      const nextServiceOrders =
        isOwner && Array.isArray(data.serviceOrders) ? data.serviceOrders : [];
      const nextPayments = Array.isArray(data.payments) ? data.payments : [];
      const nextLogs = Array.isArray(data.actionLogs) ? data.actionLogs : [];
      const nextVerifiedStaff = Array.isArray(data.verifiedStaffUids)
        ? data.verifiedStaffUids
        : [];
      const nextAdmins = Array.isArray(data.admins) ? data.admins : [];
      const nextInvites = Array.isArray(data.staffInvites) ? data.staffInvites : [];

      setUsers(nextUsers);
      setUserDirectory(data.userDirectory || {});
      setVerifiedStaffUids(nextVerifiedStaff);
      setTickets(nextTickets);
      setOrders(nextOrders);
      setServiceOrders(nextServiceOrders);
      setPayments(nextPayments);
      setActionLogs(nextLogs);
      setStaffRecords(nextAdmins);
      setStaffInvites(nextInvites);
      if (data.stats) setLiveStats(data.stats);
      if (data.smsStatus) setSmsStatus(data.smsStatus);
      if (data.smsBalance) setSmsBalance(data.smsBalance);
      if (data.gatewayStatus) setGatewayStatus(data.gatewayStatus);
      if (data.platformSettings && onPlatformSettingsLoadedRef.current) {
        onPlatformSettingsLoadedRef.current(data.platformSettings);
      }
      syncTicketDrafts(nextTickets);
      void fetchProviderHealth(false);
      void fetchDisputesList();
      if (isOwner) {
        void fetchOwnerProfitDashboard();
        void fetchGatewayBalances();
        void fetchStaffActivityLogs();
        void fetchRefundRequests();
      }
    } catch (err) {
      setLoadError(
        sanitizeAdminError(
          err,
          'Unable to load admin dashboard data right now. Please tap Retry.'
        )
      );
    } finally {
      loadInFlightRef.current = false;
      setIsLoading(false);
    }
  }, [
    fetchDisputesList,
    fetchGatewayBalances,
    fetchOwnerProfitDashboard,
    fetchProviderHealth,
    fetchRefundRequests,
    fetchStaffActivityLogs,
    isOwner,
    syncTicketDrafts,
  ]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAutoOpenWithdrawHandled = useCallback(() => {
    setOpenOwnerWithdrawModal(false);
  }, []);

  const handleOpenOwnerTopUpModal = useCallback(() => {
    setDrawerOpen(false);
    setIsOwnerTopUpModalOpen(true);
    void fetchProviderHealth(true);
  }, [fetchProviderHealth]);

  const handleRefreshProfitSection = useCallback(async () => {
    await Promise.all([fetchOwnerProfitDashboard(), loadData()]);
  }, [fetchOwnerProfitDashboard, loadData]);

  const refreshSectionData = useCallback(
    async (section: AdminSection) => {
      try {
        if (section === 'tickets') {
          const res = await adminApiFetch<{
            tickets?: SupportTicket[];
            userDirectory?: Record<string, DirectoryEntry>;
          }>('/api/admin/tickets');
          if (Array.isArray(res.tickets)) {
            setTickets(res.tickets);
            syncTicketDrafts(res.tickets);
          }
          if (res.userDirectory) {
            setUserDirectory((prev) => ({ ...prev, ...res.userDirectory }));
          }
        } else if (section === 'disputes') {
          await Promise.all([
            fetchDisputesList(),
            adminApiFetch<{
              tickets?: SupportTicket[];
              userDirectory?: Record<string, DirectoryEntry>;
            }>('/api/admin/tickets').then((res) => {
              if (Array.isArray(res.tickets)) {
                setTickets(res.tickets);
                syncTicketDrafts(res.tickets);
              }
              if (res.userDirectory) {
                setUserDirectory((prev) => ({ ...prev, ...res.userDirectory }));
              }
            }),
          ]);
        } else if (section === 'orders') {
          const res = await adminApiFetch<{
            orders?: OrderRecord[];
            userDirectory?: Record<string, DirectoryEntry>;
          }>('/api/admin/orders');
          if (Array.isArray(res.orders)) setOrders(res.orders);
          if (res.userDirectory) {
            setUserDirectory((prev) => ({ ...prev, ...res.userDirectory }));
          }
        } else if (section === 'payments' && isOwner) {
          const res = await adminApiFetch<{ payments?: AdminPaymentRecord[] }>(
            '/api/admin/payments'
          );
          if (Array.isArray(res.payments)) setPayments(res.payments);
        } else if ((section === 'users' || section === 'staff') && isOwner) {
          const res = await adminApiFetch<{
            users?: UserProfile[];
            admins?: AdminRecord[];
            staffInvites?: StaffInvite[];
          }>('/api/admin/users');
          if (Array.isArray(res.users)) setUsers(res.users);
          if (Array.isArray(res.admins)) setStaffRecords(res.admins);
          if (Array.isArray(res.staffInvites)) setStaffInvites(res.staffInvites);
        } else if (section === 'approvals' && isOwner) {
          await fetchRefundRequests();
        } else if (section === 'providers' && isOwner) {
          await fetchProviderHealth(false);
        } else if (section === 'staff-activity' && isOwner) {
          await fetchStaffActivityLogs();
        } else if (section === 'profit' && isOwner) {
          await fetchOwnerProfitDashboard();
          const res = await adminApiFetch<AdminOverviewResponse>('/api/admin/overview');
          if (Array.isArray(res.orders)) setOrders(res.orders);
          if (Array.isArray(res.serviceOrders)) setServiceOrders(res.serviceOrders);
          if (Array.isArray(res.payments)) setPayments(res.payments);
          if (Array.isArray(res.users)) setUsers(res.users);
          if (res.userDirectory) {
            setUserDirectory((prev) => ({ ...prev, ...res.userDirectory }));
          }
        } else if (section === 'logs') {
          const res = await adminApiFetch<{
            actionLogs?: AdminActionLogRecord[];
            verifiedStaffUids?: string[];
          }>('/api/admin/action-logs');
          if (Array.isArray(res.actionLogs)) setActionLogs(res.actionLogs);
          if (Array.isArray(res.verifiedStaffUids)) setVerifiedStaffUids(res.verifiedStaffUids);
        }
      } catch {
        // Keep currently loaded state visible if background refresh fails
      }
    },
    [
      fetchDisputesList,
      fetchOwnerProfitDashboard,
      fetchProviderHealth,
      fetchRefundRequests,
      fetchStaffActivityLogs,
      isOwner,
      syncTicketDrafts,
    ]
  );

  const navigateTo = useCallback(
    (section: AdminSection) => {
      if (!isOwner && OWNER_ONLY_SECTIONS.has(section)) return;
      setActiveSection(section);
      setDrawerOpen(false);
      setShowNotifMenu(false);
      setShowSecurityMenu(false);
      try {
        const currentPath = window.location.pathname.replace(/\/+$/, '');
        if (section === 'profit' && isOwner) {
          if (currentPath !== '/admin/owner-dashboard') {
            window.history.pushState({}, '', '/admin/owner-dashboard');
          }
        } else if (currentPath === '/admin/owner-dashboard') {
          window.history.pushState({}, '', '/admin');
        }
      } catch {
        // Ignore history pushState errors in restricted frames
      }
      if (
        !isLoading &&
        !loadError &&
        section !== 'dashboard' &&
        section !== 'pricing' &&
        section !== 'login-settings'
      ) {
        void refreshSectionData(section);
      }
    },
    [isLoading, isOwner, loadError, refreshSectionData]
  );

  // Lookup maps & counts
  const usersById = useMemo(() => {
    const map = new Map<string, DirectoryEntry>();
    for (const [uid, entry] of Object.entries(userDirectory)) {
      map.set(uid, entry);
    }
    for (const u of users) {
      map.set(u.uid, {
        uid: u.uid,
        displayName: u.displayName,
        username: u.username,
        email: u.email,
      });
    }
    return map;
  }, [userDirectory, users]);

  const staffUidSet = useMemo(() => new Set(staffRecords.map((a) => a.uid)), [staffRecords]);

  const pendingInvites = useMemo(
    () => staffInvites.filter((inv) => inv.status === 'pending' && inv.expiresAtMs > Date.now()),
    [staffInvites]
  );

  const orderCountByUser = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of orders) {
      map.set(o.ownerId, (map.get(o.ownerId) || 0) + 1);
    }
    return map;
  }, [orders]);

  const ticketCountByUser = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tickets) {
      map.set(t.ownerId, (map.get(t.ownerId) || 0) + 1);
    }
    return map;
  }, [tickets]);

  // Date-range-filtered KPI figures
  const rangedOrders = useMemo(
    () => orders.filter((o) => isWithinDateRange(o.createdAt, dateRange)),
    [orders, dateRange]
  );

  const rangedRevenueKobo = useMemo(() => {
    if (dateRange === 'all' && typeof liveStats?.totalRevenueKobo === 'number') {
      return liveStats.totalRevenueKobo;
    }
    return rangedOrders
      .filter((o) => o.status !== 'refunded')
      .reduce((sum, o) => sum + Math.max(0, o.costCents || 0), 0);
  }, [dateRange, liveStats?.totalRevenueKobo, rangedOrders]);

  const rangedProfitSummary = useMemo(() => {
    if (!isOwner) return null;
    return summarizeProfitMetrics({
      orders,
      serviceOrders,
      payments,
      users,
      dateRange,
      defaultMarkupNgn: platformSettings.markupNgn,
    });
  }, [isOwner, orders, serviceOrders, payments, users, dateRange, platformSettings.markupNgn]);

  const rangedCompletedOrders = useMemo(() => {
    if (dateRange === 'all' && typeof liveStats?.completedOrders === 'number') {
      return liveStats.completedOrders;
    }
    return rangedOrders.filter((o) => o.status === 'completed').length;
  }, [dateRange, liveStats?.completedOrders, rangedOrders]);

  const openTicketsCount = useMemo(
    () => tickets.filter((t) => t.status !== 'resolved').length,
    [tickets]
  );

  const disputeTickets = useMemo(() => tickets.filter(isOtpDisputeTicket), [tickets]);
  const openDeskDisputesCount = useMemo(
    () =>
      disputes.filter((d) => d.status === 'Open' || d.status === 'Under Investigation').length,
    [disputes]
  );
  const openDisputesCount = useMemo(
    () => openDeskDisputesCount + disputeTickets.filter((t) => t.status !== 'resolved').length,
    [openDeskDisputesCount, disputeTickets]
  );
  const disputeOrders = useMemo(
    () => orders.filter((o) => o.status === 'refunded'),
    [orders]
  );

  const activeNumbersCount = useMemo(() => {
    const loadedActive = orders.filter((o) => o.status === 'active').length;
    return liveStats ? Math.max(liveStats.activeNumbers, loadedActive) : loadedActive;
  }, [orders, liveStats]);

  const totalUsersCount = Math.max(liveStats?.totalUsers ?? 0, users.length);
  const teamCount = Math.max(1, staffRecords.length);
  const pendingApprovalsCount = useMemo(
    () => refundRequests.filter((r) => r.status === 'Pending Owner Approval').length,
    [refundRequests]
  );
  const unreadAlertsCount =
    openTicketsCount +
    openDisputesCount +
    (isOwner ? lowFundsAlerts.length : 0) +
    (isOwner ? pendingApprovalsCount : 0);

  // Section filters
  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (ticketOwnerFilter && t.ownerId !== ticketOwnerFilter) return false;
      if (ticketFilter === 'open') return t.status !== 'resolved';
      if (ticketFilter === 'resolved') return t.status === 'resolved';
      if (ticketFilter === 'complaint') return t.ticketType === 'complaint';
      if (ticketFilter === 'wholesale') return t.ticketType === 'wholesale';
      return true;
    });
  }, [tickets, ticketFilter, ticketOwnerFilter]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    const list = q
      ? users.filter(
          (u) =>
            u.displayName.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q) ||
            u.username.toLowerCase().includes(q) ||
            u.uid.toLowerCase().includes(q)
        )
      : [...users];

    if (isOwner && userSort === 'wallet') {
      list.sort((a, b) => (b.balanceCents || 0) - (a.balanceCents || 0));
    } else {
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return list;
  }, [users, userSearch, userSort, isOwner]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderOwnerFilter && o.ownerId !== orderOwnerFilter) return false;
      if (orderFilter !== 'all' && o.status !== orderFilter) return false;
      if (!q) return true;
      const owner = usersById.get(o.ownerId);
      return (
        o.address.toLowerCase().includes(q) ||
        o.platformName.toLowerCase().includes(q) ||
        o.region.toLowerCase().includes(q) ||
        o.id.toLowerCase().includes(q) ||
        (owner?.email.toLowerCase().includes(q) ?? false) ||
        (owner?.username.toLowerCase().includes(q) ?? false)
      );
    });
  }, [orders, orderFilter, orderSearch, orderOwnerFilter, usersById]);

  const filteredPayments = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    return payments.filter((p) => {
      if (paymentFilter === 'paystack' && !p.provider.startsWith('paystack')) return false;
      if (paymentFilter === 'monnify' && p.provider !== 'monnify') return false;
      if (paymentFilter === 'nowpayments' && p.provider !== 'nowpayments') return false;
      if (!q) return true;
      return (
        p.reference.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.providerLabel.toLowerCase().includes(q)
      );
    });
  }, [payments, paymentFilter, paymentSearch]);

  // Actions
  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    onCopyToast(label);
  };

  const copyInviteLink = (invite: StaffInvite) => {
    const url = buildInviteUrl(invite.token, invite.email);
    navigator.clipboard.writeText(url);
    setCopiedToken(invite.token);
    onCopyToast(`Invite link copied for ${invite.email}`);
    window.setTimeout(() => {
      setCopiedToken((prev) => (prev === invite.token ? null : prev));
    }, 2000);
  };

  const handleAvatarFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUpdateAdminPhotoURL) return;
    if (!file.type.startsWith('image/')) {
      onCopyToast('Please select a valid image file');
      return;
    }
    setIsUploadingAvatar(true);
    try {
      const dataUrl = await resizeAvatarFileToDataUrl(file);
      const uploaded = await adminApiFetch<{ ok?: boolean; photoURL?: string }>(
        '/api/profile/avatar',
        {
          method: 'POST',
          body: JSON.stringify({
            uid: currentAdminUid,
            dataUrl,
          }),
        }
      );
      if (!uploaded.photoURL) {
        throw new Error('Could not upload profile picture.');
      }
      await onUpdateAdminPhotoURL(uploaded.photoURL);
      onCopyToast('Profile picture updated');
    } catch (err) {
      onCopyToast(sanitizeAdminError(err, 'Could not update profile photo.'));
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleSaveTicket = async (ticket: SupportTicket) => {
    const nextStatus = statusDrafts[ticket.id] || ticket.status;
    const nextReply = replyDrafts[ticket.id] ?? '';
    setSavingTicketId(ticket.id);
    try {
      const saved = await adminApiFetch<{
        adminReply?: string | null;
        adminReplyByName?: string | null;
      }>(
        `/api/admin/tickets/${encodeURIComponent(ticket.ownerId)}/${encodeURIComponent(ticket.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus, adminReply: nextReply }),
        }
      );
      setTickets((prev) =>
        prev.map((item) =>
          item.id === ticket.id
            ? {
                ...item,
                status: nextStatus,
                adminReply: nextReply.trim() || null,
                adminReplyByName: nextReply.trim()
                  ? saved?.adminReplyByName || item.adminReplyByName || null
                  : null,
              }
            : item
        )
      );
      appendLocalActionLog(
        'Updated Support Ticket',
        ticket.id,
        `Marked "${ticket.subject}" as ${nextStatus.replace('_', ' ')}`
      );
      onCopyToast('Ticket response saved');
    } catch (err) {
      onCopyToast(sanitizeAdminError(err, 'Failed to update ticket. Please retry.'));
    } finally {
      setSavingTicketId(null);
    }
  };

  const handleResolveOrder = async (ord: OrderRecord) => {
    if (ord.status !== 'active') return;
    setResolvingOrderId(ord.id);
    try {
      await adminApiFetch(
        `/api/admin/orders/${encodeURIComponent(ord.ownerId)}/${encodeURIComponent(ord.id)}/resolve`,
        {
          method: 'POST',
          body: JSON.stringify({ channelId: ord.channelId || null }),
        }
      );
      setOrders((prev) =>
        prev.map((item) => (item.id === ord.id ? { ...item, status: 'completed' } : item))
      );
      setLiveStats((prev) =>
        prev
          ? {
              ...prev,
              activeOrders: Math.max(0, prev.activeOrders - 1),
              activeNumbers: Math.max(0, prev.activeNumbers - 1),
              completedOrders: prev.completedOrders + 1,
            }
          : prev
      );
      appendLocalActionLog(
        'Resolved SMS Order',
        ord.id,
        `Marked ${ord.address} (${ord.platformName}) as completed`
      );
      onCopyToast(`Order ${ord.id} marked as completed`);
    } catch (err) {
      onCopyToast(sanitizeAdminError(err, 'Failed to resolve order. Please retry.'));
    } finally {
      setResolvingOrderId(null);
    }
  };

  // Disputes Desk & Strict Refund handlers
  const handleCheckDisputeProviderStatus = async (dispute: DisputeRecord) => {
    setBusyDisputeId(dispute.id);
    try {
      const res = await adminApiFetch<{
        ok?: boolean;
        summary?: string;
        providerResponseLog?: string;
        nextStatus?: DisputeRecord['status'];
      }>(`/api/admin/disputes/${encodeURIComponent(dispute.id)}/check-provider`, {
        method: 'POST',
      });
      setDisputes((prev) =>
        prev.map((d) =>
          d.id === dispute.id
            ? {
                ...d,
                providerResponseLog: res.providerResponseLog || d.providerResponseLog,
                status: res.nextStatus || d.status,
                updatedAt: new Date().toISOString(),
              }
            : d
        )
      );
      onCopyToast(res.summary || 'Provider status updated');
    } catch (err) {
      onCopyToast(sanitizeAdminError(err, 'Unable to check provider status right now.'));
    } finally {
      setBusyDisputeId(null);
    }
  };

  const handleIssueDisputeRefund = async (input: {
    dispute: DisputeRecord;
    amountNaira: number;
    reason: string;
    notes: string;
  }): Promise<boolean> => {
    setBusyDisputeId(input.dispute.id);
    try {
      // Staff cannot credit wallets directly — submit a Refund Request for Owner approval
      if (!isOwner) {
        const res = await adminApiFetch<{
          ok?: boolean;
          request?: RefundRequestRecord;
        }>('/api/admin/refund-requests', {
          method: 'POST',
          body: JSON.stringify({
            orderSource: input.dispute.orderSource,
            orderId: input.dispute.orderId,
            originalTransactionRef: input.dispute.orderId,
            transactionRef: input.dispute.providerOrderId || input.dispute.orderId,
            customerUserId: input.dispute.customerUserId,
            disputeId: input.dispute.id,
            amountNaira: input.amountNaira,
            reason: input.reason,
            notes: input.notes,
          }),
        });
        const reqId = res.request?.id || 'PENDING';
        setDisputes((prev) =>
          prev.map((d) =>
            d.id === input.dispute.id
              ? {
                  ...d,
                  status: 'Pending Owner Approval',
                  resolutionReason: input.reason,
                  resolutionNote: `Refund request ${reqId} (₦${input.amountNaira.toLocaleString('en-NG')}) submitted — Pending Owner Approval.`,
                  updatedAt: new Date().toISOString(),
                }
              : d
          )
        );
        if (input.dispute.orderSource === 'sms') {
          setOrders((prev) =>
            prev.map((o) =>
              o.id === input.dispute.orderId
                ? { ...o, status: 'pending_owner_approval' }
                : o
            )
          );
        }
        appendLocalActionLog(
          'Submitted Refund Request',
          `${input.dispute.orderId} (${reqId})`,
          `₦${input.amountNaira.toLocaleString('en-NG')} · ${input.reason} · Pending Owner Approval`
        );
        onCopyToast('Refund request submitted to Owner for approval');
        return true;
      }

      // Owner-only direct refund execution
      const res = await adminApiFetch<{
        ok?: boolean;
        refundAudit?: RefundAuditRecord;
        newCustomerBalanceKobo?: number;
      }>(`/api/admin/disputes/${encodeURIComponent(input.dispute.id)}/refund`, {
        method: 'POST',
        body: JSON.stringify({
          orderSource: input.dispute.orderSource,
          orderId: input.dispute.orderId,
          originalTransactionRef: input.dispute.orderId,
          transactionRef: input.dispute.providerOrderId || input.dispute.orderId,
          customerUserId: input.dispute.customerUserId,
          amountNaira: input.amountNaira,
          reason: input.reason,
          notes: input.notes,
        }),
      });
      const refId = res.refundAudit?.refundId || 'REFUNDED';
      setDisputes((prev) =>
        prev.map((d) =>
          d.id === input.dispute.id
            ? {
                ...d,
                status: 'Resolved - Refunded',
                refundId: refId,
                resolutionReason: input.reason,
                resolutionNote: `Refund ${refId} (₦${input.amountNaira.toLocaleString('en-NG')}): ${input.reason} — ${input.notes}`,
                customerWalletKobo:
                  typeof res.newCustomerBalanceKobo === 'number'
                    ? res.newCustomerBalanceKobo
                    : d.customerWalletKobo,
                updatedAt: new Date().toISOString(),
              }
            : d
        )
      );
      if (input.dispute.orderSource === 'sms') {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === input.dispute.orderId ? { ...o, status: 'refunded' } : o
          )
        );
      }
      void fetchStaffActivityLogs();
      void fetchRefundRequests();
      appendLocalActionLog(
        'Issued Wallet Refund',
        `${input.dispute.orderId} (${refId})`,
        `₦${input.amountNaira.toLocaleString('en-NG')} · ${input.reason}`
      );
      onCopyToast(`Refund ${refId} credited to customer wallet`);
      return true;
    } catch (err) {
      onCopyToast(
        sanitizeAdminError(
          err,
          isOwner ? 'Unable to authorize refund.' : 'Unable to submit refund request.'
        )
      );
      return false;
    } finally {
      setBusyDisputeId(null);
    }
  };

  const handleResolveDispute = async (input: {
    disputeId: string;
    resolutionReason: string;
    resolutionNote: string;
  }): Promise<boolean> => {
    setBusyDisputeId(input.disputeId);
    try {
      await adminApiFetch(
        `/api/admin/disputes/${encodeURIComponent(input.disputeId)}/resolve`,
        {
          method: 'POST',
          body: JSON.stringify({
            resolutionReason: input.resolutionReason,
            resolutionNote: input.resolutionNote,
          }),
        }
      );
      setDisputes((prev) =>
        prev.map((d) =>
          d.id === input.disputeId
            ? {
                ...d,
                status: 'Resolved',
                resolutionReason: input.resolutionReason,
                resolutionNote: input.resolutionNote,
                updatedAt: new Date().toISOString(),
              }
            : d
        )
      );
      if (isOwner) {
        void fetchStaffActivityLogs();
      }
      appendLocalActionLog(
        'Resolved Customer Dispute',
        input.disputeId,
        `${input.resolutionReason}: ${input.resolutionNote}`
      );
      onCopyToast(`Dispute ${input.disputeId} marked resolved`);
      return true;
    } catch (err) {
      onCopyToast(sanitizeAdminError(err, 'Unable to resolve dispute.'));
      return false;
    } finally {
      setBusyDisputeId(null);
    }
  };

  const handleRejectDispute = async (input: {
    disputeId: string;
    rejectionReason: string;
  }): Promise<boolean> => {
    setBusyDisputeId(input.disputeId);
    try {
      await adminApiFetch(
        `/api/admin/disputes/${encodeURIComponent(input.disputeId)}/reject`,
        {
          method: 'POST',
          body: JSON.stringify({ rejectionReason: input.rejectionReason }),
        }
      );
      setDisputes((prev) =>
        prev.map((d) =>
          d.id === input.disputeId
            ? {
                ...d,
                status: 'Rejected',
                rejectionReason: input.rejectionReason,
                updatedAt: new Date().toISOString(),
              }
            : d
        )
      );
      if (isOwner) {
        void fetchStaffActivityLogs();
      }
      appendLocalActionLog(
        'Rejected Customer Dispute',
        input.disputeId,
        input.rejectionReason
      );
      onCopyToast(`Dispute ${input.disputeId} rejected`);
      return true;
    } catch (err) {
      onCopyToast(sanitizeAdminError(err, 'Unable to reject dispute.'));
      return false;
    } finally {
      setBusyDisputeId(null);
    }
  };

  const handleCreateDispute = async (input: {
    customerUserId: string;
    customerEmail: string;
    orderId: string;
    orderSource: 'sms' | 'service';
    serviceType: DisputeServiceType;
    amountNaira: number;
    complaint: string;
  }): Promise<boolean> => {
    try {
      const res = await adminApiFetch<{ ok?: boolean; dispute?: DisputeRecord }>(
        '/api/admin/disputes',
        {
          method: 'POST',
          body: JSON.stringify(input),
        }
      );
      if (res.dispute) {
        setDisputes((prev) => [res.dispute!, ...prev]);
      }
      onCopyToast('Customer dispute logged into Support Desk');
      return true;
    } catch (err) {
      onCopyToast(sanitizeAdminError(err, 'Unable to create dispute case.'));
      return false;
    }
  };

  const handleIssueOrderRefund = async (input: {
    ord: OrderRecord;
    amountNaira: number;
    reason: string;
    notes: string;
  }): Promise<boolean> => {
    if (!Number.isFinite(input.amountNaira) || input.amountNaira <= 0) {
      onCopyToast('Enter a valid positive Naira refund amount');
      return false;
    }
    if (input.notes.trim().length < 3) {
      onCopyToast('Explanation notes are required before submitting a refund');
      return false;
    }
    try {
      if (!isOwner) {
        const res = await adminApiFetch<{
          ok?: boolean;
          request?: RefundRequestRecord;
        }>('/api/admin/refund-requests', {
          method: 'POST',
          body: JSON.stringify({
            orderSource: 'sms',
            orderId: input.ord.id,
            originalTransactionRef: input.ord.id,
            customerUserId: input.ord.ownerId,
            amountNaira: input.amountNaira,
            reason: input.reason,
            notes: input.notes,
          }),
        });
        setOrders((prev) =>
          prev.map((item) =>
            item.id === input.ord.id
              ? { ...item, status: 'pending_owner_approval' }
              : item
          )
        );
        const reqId = res.request?.id || 'PENDING';
        appendLocalActionLog(
          'Submitted Refund Request',
          `${input.ord.id} (${reqId})`,
          `₦${input.amountNaira.toLocaleString('en-NG')} · ${input.reason} · Pending Owner Approval`
        );
        onCopyToast('Refund request submitted to Owner for approval');
        return true;
      }

      const res = await adminApiFetch<{
        ok?: boolean;
        refundAudit?: RefundAuditRecord;
      }>('/api/admin/refunds', {
        method: 'POST',
        body: JSON.stringify({
          orderSource: 'sms',
          orderId: input.ord.id,
          originalTransactionRef: input.ord.id,
          customerUserId: input.ord.ownerId,
          amountNaira: input.amountNaira,
          reason: input.reason,
          notes: input.notes,
        }),
      });
      setOrders((prev) =>
        prev.map((item) => (item.id === input.ord.id ? { ...item, status: 'refunded' } : item))
      );
      const refId = res.refundAudit?.refundId || 'REFUNDED';
      void fetchStaffActivityLogs();
      void fetchRefundRequests();
      appendLocalActionLog(
        'Issued Wallet Refund',
        `${input.ord.id} (${refId})`,
        `₦${input.amountNaira.toLocaleString('en-NG')} · ${input.reason}`
      );
      onCopyToast(`Refund ${refId} issued and logged`);
      return true;
    } catch (err) {
      onCopyToast(
        sanitizeAdminError(
          err,
          isOwner ? 'Unable to issue refund for this order.' : 'Unable to submit refund request.'
        )
      );
      return false;
    }
  };

  const handleApproveRefundRequest = async (
    request: RefundRequestRecord
  ): Promise<boolean> => {
    if (!isOwner) return false;
    const requestId = request.id;
    setBusyRefundRequestId(requestId);
    try {
      const res = await adminApiFetch<{
        ok?: boolean;
        request?: RefundRequestRecord;
        refundAudit?: RefundAuditRecord;
      }>(`/api/admin/refund-requests/${encodeURIComponent(requestId)}/approve`, {
        method: 'POST',
      });
      const updated = res.request;
      const refId = res.refundAudit?.refundId || updated?.refundId || 'REFUNDED';
      if (updated) {
        setRefundRequests((prev) =>
          prev.map((r) => (r.id === requestId ? updated : r))
        );
        if (updated.orderSource === 'sms') {
          setOrders((prev) =>
            prev.map((o) =>
              o.id === updated.orderId ? { ...o, status: 'refunded' } : o
            )
          );
        }
        if (updated.disputeId) {
          setDisputes((prev) =>
            prev.map((d) =>
              d.id === updated.disputeId
                ? {
                    ...d,
                    status: 'Resolved - Refunded',
                    refundId: refId,
                    updatedAt: new Date().toISOString(),
                  }
                : d
            )
          );
        }
      }
      void fetchStaffActivityLogs();
      appendLocalActionLog(
        'Approved Refund Request',
        `${request.orderId} (${refId})`,
        `Owner approved ₦${request.amountNaira.toLocaleString('en-NG')} refund requested by ${request.requestedByEmail}`
      );
      onCopyToast(`Refund ${refId} approved & credited to customer wallet`);
      return true;
    } catch (err) {
      onCopyToast(sanitizeAdminError(err, 'Unable to approve refund request.'));
      return false;
    } finally {
      setBusyRefundRequestId(null);
    }
  };

  const handleRejectRefundRequest = async (
    request: RefundRequestRecord,
    rejectionNote: string
  ): Promise<boolean> => {
    if (!isOwner) return false;
    const requestId = request.id;
    setBusyRefundRequestId(requestId);
    try {
      const res = await adminApiFetch<{
        ok?: boolean;
        request?: RefundRequestRecord;
      }>(`/api/admin/refund-requests/${encodeURIComponent(requestId)}/reject`, {
        method: 'POST',
        body: JSON.stringify({ rejectionReason: rejectionNote }),
      });
      const updated = res.request;
      if (updated) {
        setRefundRequests((prev) =>
          prev.map((r) => (r.id === requestId ? updated : r))
        );
        if (updated.orderSource === 'sms') {
          setOrders((prev) =>
            prev.map((o) =>
              o.id === updated.orderId ? { ...o, status: 'rejected_by_owner' } : o
            )
          );
        }
        if (updated.disputeId) {
          setDisputes((prev) =>
            prev.map((d) =>
              d.id === updated.disputeId
                ? {
                    ...d,
                    status: 'Rejected by Owner',
                    rejectionReason: rejectionNote.trim() || 'Rejected by Owner',
                    updatedAt: new Date().toISOString(),
                  }
                : d
            )
          );
        }
      }
      void fetchStaffActivityLogs();
      appendLocalActionLog(
        'Rejected Refund Request',
        request.orderId,
        rejectionNote.trim() || 'Rejected by Owner (zero money moved)'
      );
      onCopyToast('Refund request rejected — zero funds moved');
      return true;
    } catch (err) {
      onCopyToast(sanitizeAdminError(err, 'Unable to reject refund request.'));
      return false;
    } finally {
      setBusyRefundRequestId(null);
    }
  };

  const handleCreateInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    const cleanEmail = inviteEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      onCopyToast('Enter a valid email address');
      return;
    }
    setIsCreatingInvite(true);
    try {
      const data = await adminApiFetch<{
        ok?: boolean;
        invite?: StaffInvite;
        emailSent?: boolean;
      }>('/api/admin/staff/invite', {
        method: 'POST',
        body: JSON.stringify({ email: cleanEmail }),
      });
      if (!data.ok || !data.invite) {
        throw new Error('Could not create staff invite right now.');
      }
      const invite: StaffInvite = {
        ...data.invite,
        acceptedByUid: null,
        acceptedAt: null,
      };
      setStaffInvites((prev) => [invite, ...prev]);
      setLatestInvite(invite);
      setInviteEmail('');
      appendLocalActionLog(
        'Sent Staff Invite',
        cleanEmail,
        data.emailSent
          ? `Emailed one-time setup link to ${cleanEmail}`
          : `Generated one-time setup link for ${cleanEmail}`
      );
      try {
        await navigator.clipboard.writeText(buildInviteUrl(invite.token, invite.email));
        setCopiedToken(invite.token);
        onCopyToast(
          data.emailSent
            ? `Staff invite emailed to ${invite.email} & link copied`
            : `Invite link created & copied for ${invite.email}`
        );
      } catch {
        onCopyToast(
          data.emailSent
            ? `Staff invite emailed to ${invite.email}`
            : `Invite link created for ${invite.email}`
        );
      }
    } catch (err) {
      onCopyToast(sanitizeAdminError(err, 'Could not create invite link.'));
    } finally {
      setIsCreatingInvite(false);
    }
  };

  const handleRevokeInvite = async (invite: StaffInvite) => {
    if (!isOwner) return;
    setBusyUid(invite.token);
    try {
      await adminApiFetch('/api/admin/staff/revoke', {
        method: 'POST',
        body: JSON.stringify({ token: invite.token }),
      });
      setStaffInvites((prev) =>
        prev.map((i) => (i.token === invite.token ? { ...i, status: 'revoked' } : i))
      );
      if (latestInvite?.token === invite.token) setLatestInvite(null);
      appendLocalActionLog('Revoked Staff Invite', invite.email, `Revoked pending invite for ${invite.email}`);
      onCopyToast(`Revoked invite for ${invite.email}`);
    } catch (err) {
      onCopyToast(sanitizeAdminError(err, 'Could not revoke invite.'));
    } finally {
      setBusyUid(null);
    }
  };

  const handleRemoveStaffRecord = async (record: AdminRecord) => {
    if (!isOwner) return;
    if (record.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
      onCopyToast('Owner role cannot be removed');
      return;
    }
    if (record.uid === currentAdminUid) {
      onCopyToast('You cannot remove your own account');
      return;
    }
    setBusyUid(record.uid);
    try {
      await adminApiFetch(`/api/admin/staff/${encodeURIComponent(record.uid)}`, {
        method: 'DELETE',
      });
      setStaffRecords((prev) => prev.filter((a) => a.uid !== record.uid));
      appendLocalActionLog('Removed Staff Member', record.email, `Removed ${record.email} from admin team`);
      onCopyToast(`Removed ${record.email} from Staff`);
    } catch (err) {
      onCopyToast(sanitizeAdminError(err, 'Could not remove staff member.'));
    } finally {
      setBusyUid(null);
    }
  };

  const handleSavePricingForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    const rawRate = Number(exchangeRateNgn);
    const rawMarkup = Number(markupNgn);
    const rawAirtime = Number(airtimeMarkupPercent);
    const rawData = Number(dataMarkupNgn);
    const rawBills = Number(billsFeeNgn);
    const rawSocial = Number(socialMarkupPercent);

    if (!Number.isFinite(rawRate) || rawRate < 100 || rawRate > 10000) {
      onCopyToast('USD to NGN rate must be between ₦100 and ₦10,000');
      return;
    }
    if (!Number.isFinite(rawMarkup) || rawMarkup < 0 || rawMarkup > 50000) {
      onCopyToast('Virtual number markup must be between ₦0 and ₦50,000');
      return;
    }
    if (!Number.isFinite(rawAirtime) || rawAirtime < -5 || rawAirtime > 20) {
      onCopyToast('Airtime adjustment must be between -5% and 20%');
      return;
    }
    if (!Number.isFinite(rawData) || rawData < 0 || rawData > 5000) {
      onCopyToast('Data bundle markup must be between ₦0 and ₦5,000');
      return;
    }
    if (!Number.isFinite(rawBills) || rawBills < 0 || rawBills > 5000) {
      onCopyToast('Utility bill fee must be between ₦0 and ₦5,000');
      return;
    }
    if (!Number.isFinite(rawSocial) || rawSocial < 0 || rawSocial > 500) {
      onCopyToast('Social boost margin must be between 0% and 500%');
      return;
    }

    setIsSavingPricing(true);
    try {
      const rate = Math.round(rawRate);
      const markup = Math.round(rawMarkup);
      const airtimePct = Math.round(rawAirtime * 10) / 10;
      const dataMarkup = Math.round(rawData);
      const billsFee = Math.round(rawBills);
      const socialPct = Math.round(rawSocial);

      await onSavePlatformSettings({
        exchangeRateNgn: rate,
        markupNgn: markup,
        airtimeMarkupPercent: airtimePct,
        dataMarkupNgn: dataMarkup,
        billsFeeNgn: billsFee,
        socialMarkupPercent: socialPct,
        bankName,
        smsProvider,
      });
      setPricingSavedAt(new Date().toISOString());
      appendLocalActionLog(
        'Updated Pricing & Markup',
        `${formatProviderLabel(smsProvider)}`,
        `Saved ₦${rate}/$, SMS +₦${markup}, Airtime ${airtimePct >= 0 ? '+' : ''}${airtimePct}%, Data +₦${dataMarkup}, Bills +₦${billsFee}, Social +${socialPct}%`
      );
    } catch (err) {
      onCopyToast(sanitizeAdminError(err, 'Could not save pricing settings.'));
    } finally {
      setIsSavingPricing(false);
    }
  };

  const handleSaveProviderOnly = async () => {
    if (!isOwner) return;
    setIsSavingPricing(true);
    try {
      await onSavePlatformSettings({
        exchangeRateNgn: platformSettings.exchangeRateNgn,
        markupNgn: platformSettings.markupNgn,
        airtimeMarkupPercent: platformSettings.airtimeMarkupPercent ?? 0,
        dataMarkupNgn: platformSettings.dataMarkupNgn ?? 50,
        billsFeeNgn: platformSettings.billsFeeNgn ?? 100,
        socialMarkupPercent: platformSettings.socialMarkupPercent ?? 65,
        bankName: platformSettings.bankName,
        smsProvider,
      });
      appendLocalActionLog(
        'Updated SMS Provider',
        formatProviderLabel(smsProvider),
        `Switched active SMS provider to ${formatProviderLabel(smsProvider)}`
      );
      onCopyToast(`Active SMS provider saved: ${formatProviderLabel(smsProvider)}`);
    } catch (err) {
      onCopyToast(sanitizeAdminError(err, 'Could not save provider selection.'));
    } finally {
      setIsSavingPricing(false);
    }
  };

  const handleAdminSignOut = async () => {
    setIsSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setIsSigningOut(false);
    }
  };

  const jumpToUser = (targetUser: DirectoryEntry | undefined) => {
    if (!isOwner || !targetUser) return;
    setUserSort('newest');
    setUserSearch(targetUser.email);
    navigateTo('users');
  };

  const jumpToUserOrders = (uid: string) => {
    setOrderOwnerFilter(uid);
    setOrderFilter('all');
    setOrderSearch('');
    navigateTo('orders');
  };

  const jumpToUserTickets = (uid: string) => {
    setTicketOwnerFilter(uid);
    setTicketFilter('all');
    navigateTo('tickets');
  };

  // Sidebar items matching IMG_6447_88d2d115.png exactly
  const navItems = useMemo(() => {
    const allItems: Array<{
      id: AdminSection;
      label: string;
      icon: typeof Home;
      ownerOnly?: boolean;
      badge?: number;
      badgeTone?: string;
    }> = [
      { id: 'dashboard', label: 'Dashboard', icon: Home },
      {
        id: 'profit',
        label: 'Profit',
        icon: TrendingUp,
        ownerOnly: true,
      },
      {
        id: 'approvals',
        label: 'Pending Approvals',
        icon: ShieldCheck,
        ownerOnly: true,
        badge: pendingApprovalsCount,
        badgeTone: 'bg-amber-50 text-amber-700',
      },
      {
        id: 'orders',
        label: 'SMS Orders',
        icon: Phone,
        badge: orders.length,
        badgeTone: 'bg-sky-50 text-sky-600',
      },
      {
        id: 'payments',
        label: 'Payments & Top-ups',
        icon: CreditCard,
        ownerOnly: true,
        badge: payments.length,
        badgeTone: 'bg-emerald-50 text-emerald-600',
      },
      {
        id: 'tickets',
        label: 'Tickets & Wholesale',
        icon: Ticket,
        badge: openTicketsCount,
        badgeTone: 'bg-amber-50 text-amber-600',
      },
      {
        id: 'users',
        label: 'Users & Wallets',
        icon: Users,
        ownerOnly: true,
        badge: totalUsersCount,
        badgeTone: 'bg-emerald-50 text-emerald-600',
      },
      {
        id: 'disputes',
        label: 'Disputes & Support',
        icon: Gavel,
        badge: openDisputesCount,
        badgeTone: 'bg-[#F5F3FF] text-[#6D28D9]',
      },
      {
        id: 'pricing',
        label: 'Pricing & Markup',
        icon: SlidersHorizontal,
        ownerOnly: true,
      },
      {
        id: 'staff',
        label: 'Staff & Roles',
        icon: Shield,
        ownerOnly: true,
        badge: teamCount,
        badgeTone: 'bg-purple-50 text-[#6D28D9]',
      },
      {
        id: 'providers',
        label: 'Provider Settings',
        icon: Settings,
        ownerOnly: true,
      },
      {
        id: 'staff-activity',
        label: 'Staff Activity Log',
        icon: ShieldAlert,
        ownerOnly: true,
        badge: staffActivityLogs.length,
        badgeTone: 'bg-[#F5F3FF] text-[#6D28D9]',
      },
      {
        id: 'login-settings',
        label: 'Login Settings',
        icon: ScanFace,
      },
      {
        id: 'logs',
        label: 'My Action Log',
        icon: Clock,
      },
    ];

    return isOwner ? allItems : allItems.filter((item) => !item.ownerOnly);
  }, [
    isOwner,
    openDisputesCount,
    openTicketsCount,
    orders.length,
    payments.length,
    pendingApprovalsCount,
    staffActivityLogs.length,
    teamCount,
    totalUsersCount,
  ]);

  const activeProviderLabel = formatProviderLabel(
    smsBalance?.provider || smsStatus?.provider || platformSettings.smsProvider
  );

  const sidebarContent = (isMobileDrawer: boolean) => (
    <div className="h-full flex flex-col bg-white">
      {/* Brand Header with exact approved Twele logo */}
      <div className="px-5 py-4 border-b border-purple-100/70 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-[11px] overflow-hidden shadow-sm shrink-0">
            <img
              src="/pwa-512x512.png"
              alt="Twele logo"
              width={44}
              height={44}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <div className="text-[18px] font-extrabold text-[#6D28D9] leading-tight tracking-tight">
              Twele
            </div>
            <div className="text-[10px] font-bold tracking-[0.12em] text-slate-500 uppercase mt-0.5">
              ADMIN PORTAL
            </div>
          </div>
        </div>
        {isMobileDrawer && (
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation menu"
            className="w-9 h-9 rounded-xl hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Owner-Only Quick Summary Card directly beneath Brand Header (Hidden completely for Staff) */}
      {isOwner && (
        <div className="px-4 pt-3.5 pb-1">
          <div
            role="button"
            tabIndex={0}
            onClick={() => navigateTo('profit')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                navigateTo('profit');
              }
            }}
            className="w-full rounded-2xl bg-gradient-to-br from-[#5B11ED] to-[#3E06A5] text-white p-3.5 shadow-md shadow-purple-900/20 hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer select-none"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-purple-100 tracking-wide">Profit</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleHideOwnerProfit();
                }}
                aria-label={hideOwnerProfit ? 'Show profit amount' : 'Hide profit amount'}
                className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                {hideOwnerProfit ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <div className="text-xl font-extrabold tracking-tight tabular-nums truncate">
                {hideOwnerProfit
                  ? '₦••••••'
                  : formatNairaWhole(
                      ownerProfitData?.summary?.availableProfitBalanceKobo ??
                        ownerProfitData?.summary?.allTimeProfitKobo ??
                        rangedProfitSummary?.totalGainKobo ??
                        0
                    )}
              </div>
              <ChevronRight className="w-4 h-4 text-purple-200 shrink-0" />
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                title="Withdraw to Bank"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenOwnerWithdrawModal(true);
                  navigateTo('profit');
                }}
                className="px-2 py-1.5 rounded-lg bg-white text-[#4C1D95] hover:bg-[#F5F3FF] text-[11px] font-extrabold whitespace-nowrap transition-colors cursor-pointer"
              >
                Withdraw
              </button>
              <button
                type="button"
                title="Receive / Top-up"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenOwnerTopUpModal();
                }}
                className="px-2 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-extrabold whitespace-nowrap transition-colors cursor-pointer"
              >
                Top-up
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Navigation Links */}
      <nav aria-label="Admin navigation" className="flex-1 overflow-y-auto px-3.5 py-3 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTo(item.id)}
              className={`w-full px-3.5 py-3 rounded-2xl flex items-center justify-between gap-3 text-[14.5px] font-semibold transition-all cursor-pointer ${
                active
                  ? 'bg-[#6D28D9] text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-50 hover:text-slate-950'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-[18px] h-[18px] shrink-0 ${
                    active ? 'text-white' : 'text-slate-500'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badge === 'number' && (
                <span
                  className={`min-w-[24px] h-6 px-1.5 rounded-lg text-xs font-bold inline-flex items-center justify-center tabular-nums shrink-0 ${
                    active ? 'bg-white/20 text-white' : item.badgeTone || 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Log Out */}
      <div className="px-4 py-4 border-t border-slate-100">
        <button
          type="button"
          disabled={isSigningOut}
          onClick={() => void handleAdminSignOut()}
          className="w-full px-3 py-2.5 rounded-xl text-[#E11D48] hover:bg-rose-50 font-semibold text-[15px] flex items-center gap-3 transition-colors cursor-pointer disabled:opacity-60"
        >
          <LogOut className="w-[18px] h-[18px] shrink-0" />
          <span>{isSigningOut ? 'Logging out...' : 'Log out'}</span>
        </button>
      </div>
    </div>
  );

  // Quick Workspace tiles with compact labels so nothing clips on mobile
  const quickWorkspaceCards = useMemo(() => {
    if (isOwner) {
      return [
        {
          id: 'profit' as AdminSection,
          title: 'Profit',
          value: hideOwnerProfit
            ? '₦••••••'
            : formatNairaWhole(
                ownerProfitData?.summary?.allTimeProfitKobo ??
                  rangedProfitSummary?.totalGainKobo ??
                  0
              ),
          icon: TrendingUp,
          borderClass: 'border-[#D3F3DF] hover:border-emerald-300',
          iconBgClass: 'bg-[#EEFBF3] text-[#15803D]',
        },
        {
          id: 'payments' as AdminSection,
          title: 'Payments',
          value: payments.length > 0 ? `${payments.length} Top-ups` : 'Paystack',
          icon: CreditCard,
          borderClass: 'border-[#D3F3DF] hover:border-emerald-300',
          iconBgClass: 'bg-[#EEFBF3] text-[#15803D]',
        },
        {
          id: 'users' as AdminSection,
          title: 'Users',
          value: `${totalUsersCount} Users`,
          icon: Building2,
          borderClass: 'border-[#D6EAFB] hover:border-sky-300',
          iconBgClass: 'bg-[#EFF7FE] text-[#1D4ED8]',
        },
        {
          id: 'pricing' as AdminSection,
          title: 'Pricing',
          value: `₦${platformSettings.exchangeRateNgn.toLocaleString()}/$`,
          icon: SlidersHorizontal,
          borderClass: 'border-[#E5DCFE] hover:border-purple-300',
          iconBgClass: 'bg-[#F5F2FF] text-[#6D28D9]',
        },
        {
          id: 'staff' as AdminSection,
          title: 'Staff',
          value: `${teamCount} Team`,
          icon: Shield,
          borderClass: 'border-[#FDECC4] hover:border-amber-300',
          iconBgClass: 'bg-[#FEF9EC] text-[#B45309]',
        },
        {
          id: 'providers' as AdminSection,
          title: 'Providers',
          value: activeProviderLabel,
          icon: Settings,
          borderClass: 'border-slate-200/90 hover:border-slate-300',
          iconBgClass: 'bg-slate-100 text-slate-700',
        },
      ];
    }

    return [
      {
        id: 'orders' as AdminSection,
        title: 'Orders',
        value: `${orders.length} Orders`,
        icon: Phone,
        borderClass: 'border-[#D6EAFB] hover:border-sky-300',
        iconBgClass: 'bg-[#EFF7FE] text-[#1D4ED8]',
      },
      {
        id: 'tickets' as AdminSection,
        title: 'Tickets',
        value: `${openTicketsCount} Open`,
        icon: Ticket,
        borderClass: 'border-[#FDECC4] hover:border-amber-300',
        iconBgClass: 'bg-[#FEF9EC] text-[#B45309]',
      },
      {
        id: 'disputes' as AdminSection,
        title: 'Disputes',
        value: `${openDisputesCount} Active`,
        icon: Gavel,
        borderClass: 'border-[#DDD6FE] hover:border-purple-300',
        iconBgClass: 'bg-[#F5F3FF] text-[#6D28D9]',
      },
      {
        id: 'logs' as AdminSection,
        title: 'Action Log',
        value: `${actionLogs.length} Events`,
        icon: Clock,
        borderClass: 'border-slate-200/90 hover:border-slate-300',
        iconBgClass: 'bg-slate-100 text-slate-700',
      },
    ];
  }, [
    actionLogs.length,
    activeProviderLabel,
    hideOwnerProfit,
    isOwner,
    openDisputesCount,
    openTicketsCount,
    orders.length,
    ownerProfitData?.summary?.allTimeProfitKobo,
    payments.length,
    platformSettings.exchangeRateNgn,
    rangedProfitSummary?.totalGainKobo,
    teamCount,
    totalUsersCount,
  ]);

  const isDashboardLocked = false;

  return (
    <div className="min-h-[100dvh] bg-transparent text-slate-900 flex">
      {/* Hidden Admin Avatar Upload Input */}
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleAvatarFileChange(e)}
      />

      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 border-r border-purple-100/80 bg-white/95 backdrop-blur-md sticky top-0 h-screen">
        {sidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Drawer matching IMG_6447_88d2d115.png */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex" role="dialog" aria-modal="true">
          <div className="w-[292px] max-w-[84vw] h-full shadow-2xl relative z-10">
            {sidebarContent(true)}
          </div>
          <button
            type="button"
            aria-label="Close menu backdrop"
            onClick={() => setDrawerOpen(false)}
            className="flex-1 bg-transparent cursor-pointer"
          />
        </div>
      )}

      {/* Main Content Shell */}
      <div
        className={`flex-1 min-w-0 flex flex-col ${
          isDashboardLocked ? 'h-[100dvh] overflow-hidden' : 'min-h-[100dvh]'
        }`}
      >
        {/* Permanently Fixed Top Admin Header with Twele logo and translucent glass bar */}
        <header className="fixed top-0 left-0 lg:left-[264px] right-0 z-30 pt-[env(safe-area-inset-top)] bg-white/92 backdrop-blur-md border-b border-purple-100/80 shadow-[0_1px_10px_rgba(124,58,237,0.05)]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open admin navigation menu"
                className="lg:hidden w-10 h-10 rounded-2xl border border-purple-100 bg-white hover:bg-purple-50/70 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer transition-colors shadow-2xs"
              >
                <Menu className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => navigateTo('dashboard')}
                className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left"
              >
                <span className="w-9 h-9 rounded-[9px] overflow-hidden shadow-xs shrink-0">
                  <img
                    src="/pwa-512x512.png"
                    alt="Twele logo"
                    width={36}
                    height={36}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </span>
                <span className="text-[17px] sm:text-[20px] font-extrabold text-[#6D28D9] tracking-tight truncate">
                  {adminHeaderName}
                </span>
              </button>
            </div>

            {/* Right Utility Controls: Verified Shield, Bell with crimson badge, Avatar with purple camera badge */}
            <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 relative">
              {/* Green Verified Shield */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowSecurityMenu((prev) => !prev);
                    setShowNotifMenu(false);
                  }}
                  aria-label="Security verification status"
                  className="w-9 h-9 rounded-xl hover:bg-emerald-50 text-[#16A34A] flex items-center justify-center cursor-pointer transition-colors"
                >
                  <ShieldCheck className="w-[21px] h-[21px]" />
                </button>

                {showSecurityMenu && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-2xl shadow-xl p-4 z-40 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900">
                          {isOwner ? 'Owner 2FA Verified' : 'Staff Security Verified'}
                        </div>
                        <div className="text-[11px] text-slate-500 break-all mt-0.5">
                          {currentAdminEmail}
                        </div>
                      </div>
                    </div>
                    {isOwner && onOpenOwnerTotpSetup && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowSecurityMenu(false);
                          onOpenOwnerTotpSetup();
                        }}
                        className="w-full h-9 rounded-xl bg-purple-50 hover:bg-purple-100 text-[#6D28D9] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Manage Authenticator 2FA</span>
                      </button>
                    )}
                    <BiometricPasskeyCard
                      compact
                      displayName={currentAdminName || currentAdminEmail}
                      email={currentAdminEmail}
                      role={isOwner ? 'owner' : 'staff'}
                      onToast={onCopyToast}
                    />
                  </div>
                )}
              </div>

              {/* Notifications Bell */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifMenu((prev) => !prev);
                    setShowSecurityMenu(false);
                  }}
                  aria-label="Open admin notifications"
                  className="w-10 h-10 rounded-2xl border border-slate-200/80 bg-[#F8F9FC] hover:bg-slate-100 text-slate-700 flex items-center justify-center relative cursor-pointer transition-colors"
                >
                  <Bell className="w-[18px] h-[18px]" />
                  {unreadAlertsCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-[20px] px-1 rounded-full bg-[#E11D48] text-white text-[11px] font-bold flex items-center justify-center shadow-xs tabular-nums">
                      {unreadAlertsCount > 99 ? '99+' : unreadAlertsCount}
                    </span>
                  )}
                </button>

                {showNotifMenu && (
                  <div className="absolute right-0 mt-2 w-72 bg-white border border-slate-200 rounded-2xl shadow-xl p-3.5 z-40 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-slate-900">Action Queue</span>
                      <span className="text-[11px] font-bold text-[#6D28D9]">
                        {unreadAlertsCount} pending
                      </span>
                    </div>
                    {isOwner &&
                      lowFundsAlerts.map((alert) => (
                        <button
                          key={alert.id}
                          type="button"
                          onClick={() => {
                            setShowNotifMenu(false);
                            handleOpenOwnerTopUpModal();
                          }}
                          className="w-full text-left p-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 space-y-1 cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-rose-900 truncate">
                              Low Funds: {alert.label}
                            </span>
                            <span className="px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold shrink-0 tabular-nums">
                              {alert.occurrences}x
                            </span>
                          </div>
                          <div className="text-[11px] text-rose-800 leading-snug line-clamp-2">
                            {alert.serviceName} — {alert.errorMessage}
                          </div>
                          <div className="text-[10px] font-bold text-rose-700">
                            Tap to view balances &amp; top up &rarr;
                          </div>
                        </button>
                      ))}
                    {isOwner && (
                      <button
                        type="button"
                        onClick={() => navigateTo('approvals')}
                        className="w-full text-left p-2.5 rounded-xl bg-amber-100/80 hover:bg-amber-100 border border-amber-300/80 flex items-center justify-between cursor-pointer"
                      >
                        <span className="text-xs font-extrabold text-amber-950">
                          Pending Refund Approvals
                        </span>
                        <span className="text-xs font-extrabold text-amber-800 tabular-nums">
                          {pendingApprovalsCount}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setTicketFilter('open');
                        navigateTo('tickets');
                      }}
                      className="w-full text-left p-2.5 rounded-xl bg-amber-50/70 hover:bg-amber-50 border border-amber-200/70 flex items-center justify-between cursor-pointer"
                    >
                      <span className="text-xs font-bold text-amber-900">Open Support Tickets</span>
                      <span className="text-xs font-extrabold text-amber-700 tabular-nums">
                        {openTicketsCount}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('disputes')}
                      className="w-full text-left p-2.5 rounded-xl bg-[#F5F3FF] hover:bg-purple-100/70 border border-[#DDD6FE] flex items-center justify-between cursor-pointer"
                    >
                      <span className="text-xs font-bold text-[#4C1D95]">OTP Disputes</span>
                      <span className="text-xs font-extrabold text-[#6D28D9] tabular-nums">
                        {openDisputesCount}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOrderFilter('active');
                        navigateTo('orders');
                      }}
                      className="w-full text-left p-2.5 rounded-xl bg-purple-50/70 hover:bg-purple-50 border border-purple-200/70 flex items-center justify-between cursor-pointer"
                    >
                      <span className="text-xs font-bold text-purple-900">Active Numbers</span>
                      <span className="text-xs font-extrabold text-[#6D28D9] tabular-nums">
                        {activeNumbersCount}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {/* Admin Avatar + Purple Camera Badge */}
              <button
                type="button"
                disabled={isUploadingAvatar}
                onClick={() => {
                  if (onUpdateAdminPhotoURL) {
                    avatarInputRef.current?.click();
                  } else {
                    setShowSecurityMenu((prev) => !prev);
                  }
                }}
                title={
                  onUpdateAdminPhotoURL
                    ? `Update avatar (${currentAdminName || currentAdminEmail})`
                    : currentAdminEmail
                }
                className="relative w-10 h-10 rounded-full shrink-0 cursor-pointer group disabled:opacity-60"
              >
                <UserAvatar
                  photoURL={currentAdminPhotoURL}
                  seed={currentAdminUid || currentAdminEmail}
                  displayName={currentAdminName || currentAdminEmail}
                  className="w-10 h-10 rounded-full border-2 border-white shadow-xs"
                />
                <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#6D28D9] border-2 border-white text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <Camera className="w-2.5 h-2.5" />
                </span>
              </button>
            </div>
          </div>
        </header>

        {/* Exact height spacer so scrollable dashboard content starts cleanly beneath the fixed header */}
        <div aria-hidden="true" className="shrink-0 pt-[env(safe-area-inset-top)]">
          <div className="h-14 sm:h-16" />
        </div>

        {/* Main Area (fixed header above, scrollable workspace below) */}
        <main
          className={
            isDashboardLocked
              ? 'flex-1 min-h-0 max-w-5xl w-full mx-auto px-4 sm:px-6 pt-3 sm:pt-5 pb-3 sm:pb-5 flex flex-col gap-3 sm:gap-5 overflow-hidden touch-none sm:touch-auto'
              : 'flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 pt-5 pb-14 space-y-6'
          }
          onClick={() => {
            if (showNotifMenu) setShowNotifMenu(false);
            if (showSecurityMenu) setShowSecurityMenu(false);
          }}
        >
          {/* Clean Human-Readable Alert with Retry Button */}
          {loadError && (
            <div
              role="alert"
              className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-extrabold text-rose-900">
                    Unable to sync live admin data
                  </div>
                  <p className="text-xs text-rose-700 leading-relaxed">{loadError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadData()}
                disabled={isLoading}
                className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                <span>Retry</span>
              </button>
            </div>
          )}

          {activeSection === 'dashboard' ? (
            <>
              {/* Single-Row Dashboard Header */}
              <div className="flex flex-nowrap items-center justify-between gap-2">
                <h1 className="text-[22px] sm:text-[28px] font-extrabold text-[#1E1B4B] tracking-tight leading-none shrink-0">
                  Dashboard
                </h1>

                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <div className="relative flex items-center bg-white border border-slate-200 rounded-xl sm:rounded-2xl px-2.5 sm:px-3 h-9 sm:h-10 shadow-2xs">
                    <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 shrink-0 pointer-events-none" />
                    <select
                      value={dateRange}
                      onChange={(e) => setDateRange(e.target.value as DateRangeKey)}
                      aria-label="Filter dashboard metrics by date range"
                      className="appearance-none bg-transparent pl-1.5 sm:pl-2 pr-4 sm:pr-5 text-[12px] sm:text-[13px] font-semibold text-slate-700 focus:outline-none cursor-pointer"
                    >
                      <option value="today">Today</option>
                      <option value="7d">Last 7 Days</option>
                      <option value="30d">Last 30 Days</option>
                      <option value="all">All Time</option>
                    </select>
                    <ChevronsUpDown className="w-3.5 h-3.5 text-slate-500 absolute right-2 sm:right-2.5 pointer-events-none" />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      void loadData();
                      void fetchProviderHealth(true);
                    }}
                    disabled={isLoading || isCheckingHealth}
                    aria-label="Refresh admin dashboard"
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center justify-center shadow-2xs cursor-pointer disabled:opacity-60 transition-colors shrink-0"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isLoading || isCheckingHealth ? 'animate-spin' : ''}`}
                    />
                  </button>
                </div>
              </div>

              {/* Slim Live Service / Provider Health Status Bar */}
              {providerHealth.length > 0 && (
                <div
                  aria-label={isOwner ? 'Live provider health status' : 'Live service status'}
                  className="bg-white/90 border border-slate-200/80 rounded-xl px-2.5 sm:px-3 py-1.5 flex items-center justify-between gap-2 shadow-2xs shrink-0"
                >
                  <div className="flex items-center flex-nowrap gap-3 sm:gap-4 min-w-0 overflow-x-auto pr-1">
                    <span className="hidden sm:inline-flex items-center gap-1 text-[10.5px] font-extrabold uppercase tracking-wider text-slate-400 shrink-0">
                      <Activity className="w-3 h-3 text-[#6D28D9]" />
                      <span>{isOwner ? 'Providers' : 'Services'}</span>
                    </span>
                    {providerHealth.map((p) => {
                      const dotClass = !p.configured
                        ? 'bg-slate-300'
                        : p.status === 'down'
                          ? 'bg-rose-500'
                          : p.status === 'degraded'
                            ? 'bg-amber-500'
                            : 'bg-emerald-500';
                      const textClass = !p.configured
                        ? 'text-slate-400'
                        : p.status === 'down'
                          ? 'text-rose-700'
                          : p.status === 'degraded'
                            ? 'text-amber-700'
                            : 'text-emerald-700';
                      const latencyLabel = formatProviderLatency(p.latencyMs);
                      const staffFallbackLabel =
                        p.provider === 'smspool'
                          ? 'SMS Service'
                          : p.provider === 'clubkonnect'
                            ? 'Bills & Data'
                            : p.provider === 'esim_access'
                              ? 'Travel eSIM'
                              : 'Growth Network';
                      const displayLabel = isOwner ? p.label : p.label || staffFallbackLabel;
                      const ownerInlineBalance = isOwner
                        ? p.balanceFormatted ||
                          (p.provider === 'smspool'
                            ? gatewayBalances?.sms?.configured !== false && gatewayBalances?.sms?.formatted && gatewayBalances.sms.formatted !== 'Not linked'
                              ? gatewayBalances.sms.formatted
                              : smsBalance?.available
                                ? smsBalance.formatted
                                : null
                            : p.provider === 'clubkonnect'
                              ? gatewayBalances?.utility?.configured !== false && gatewayBalances?.utility?.formatted && gatewayBalances.utility.formatted !== 'Not linked'
                                ? gatewayBalances.utility.formatted
                                : null
                              : p.provider === 'esim_access'
                                ? gatewayBalances?.esim?.configured !== false && gatewayBalances?.esim?.formatted && gatewayBalances.esim.formatted !== 'Not linked'
                                  ? gatewayBalances.esim.formatted
                                  : null
                                : gatewayBalances?.social?.configured !== false && gatewayBalances?.social?.formatted && gatewayBalances.social.formatted !== 'Not linked'
                                  ? gatewayBalances.social.formatted
                                  : null)
                        : null;
                      return (
                        <div
                          key={p.provider}
                          className="flex items-center gap-1.5 text-[11px] whitespace-nowrap shrink-0"
                        >
                          <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
                          <span className="font-bold text-slate-800">{displayLabel}</span>
                          {ownerInlineBalance ? (
                            <span className="font-mono font-extrabold text-[#6D28D9] tabular-nums">
                              {ownerInlineBalance}
                            </span>
                          ) : !p.configured ? (
                            <span className="font-semibold text-slate-400">
                              {isOwner ? 'Unlinked' : 'Standby'}
                            </span>
                          ) : (
                            <span className={`font-bold capitalize ${textClass}`}>
                              {p.status}
                            </span>
                          )}
                          {latencyLabel && (
                            <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                              {latencyLabel}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    disabled={isCheckingHealth}
                    onClick={() => void fetchProviderHealth(true)}
                    title={isOwner ? 'Run on-demand provider health check' : 'Check live service status'}
                    className="h-7 px-2 rounded-lg bg-slate-50 hover:bg-purple-50 border border-slate-200 text-[10.5px] font-bold text-slate-600 hover:text-[#6D28D9] inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${isCheckingHealth ? 'animate-spin' : ''}`}
                    />
                    <span className="hidden sm:inline">Check</span>
                  </button>
                </div>
              )}

              {/* 6 Pastel-Tinted KPI Cards */}
              <section
                aria-label="Operational summary"
                className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3"
              >
                {/* Card 1: Orders Revenue & Net Gain (Owner) / Total Orders (Staff) */}
                <button
                  type="button"
                  onClick={() => {
                    if (isOwner) {
                      navigateTo('profit');
                    } else {
                      setOrderFilter('all');
                      navigateTo('orders');
                    }
                  }}
                  className="text-left bg-[#EEFBF3] border border-[#D3F3DF] hover:border-emerald-300 rounded-[20px] sm:rounded-[22px] p-3 sm:p-4 flex items-center gap-2.5 sm:gap-3 transition-all cursor-pointer active:scale-[0.99]"
                >
                  <span className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-[#D7F5E3] text-[#15803D] flex items-center justify-center shrink-0">
                    {isOwner ? (
                      <DollarSign className="w-5 h-5" />
                    ) : (
                      <Phone className="w-5 h-5" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11.5px] sm:text-[13px] font-semibold text-[#14532D]/85 truncate">
                      {isOwner ? 'Orders Revenue' : 'Total Orders'}
                    </div>
                    <div className="text-[18px] sm:text-[22px] font-extrabold text-[#14532D] tabular-nums leading-tight mt-0.5 truncate">
                      {isOwner
                        ? formatNairaWhole(rangedProfitSummary?.grossCustomerSalesKobo ?? rangedRevenueKobo)
                        : rangedOrders.length.toLocaleString()}
                    </div>
                    {isOwner && (
                      <div className="text-[10.5px] sm:text-[11.5px] font-bold text-[#15803D] tabular-nums truncate mt-0.5">
                        Profit:{' '}
                        {hideOwnerProfit
                          ? '₦••••••'
                          : formatNairaWhole(rangedProfitSummary?.totalGainKobo ?? 0)}
                      </div>
                    )}
                  </div>
                </button>

                {/* Card 2: Completed Orders */}
                <button
                  type="button"
                  onClick={() => {
                    setOrderFilter('completed');
                    navigateTo('orders');
                  }}
                  className="text-left bg-[#EFF7FE] border border-[#D6EAFB] hover:border-sky-300 rounded-[20px] sm:rounded-[22px] p-3 sm:p-4 flex items-center gap-2.5 sm:gap-3 transition-all cursor-pointer active:scale-[0.99]"
                >
                  <span className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-[#DCEEFD] text-[#1D4ED8] flex items-center justify-center shrink-0">
                    <Phone className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11.5px] sm:text-[13px] font-semibold text-[#1E3A8A]/80 truncate">
                      Completed Orders
                    </div>
                    <div className="text-[18px] sm:text-[22px] font-extrabold text-[#1D4ED8] tabular-nums leading-tight mt-0.5">
                      {rangedCompletedOrders.toLocaleString()}
                    </div>
                  </div>
                </button>

                {/* Card 3: Open Tickets */}
                <button
                  type="button"
                  onClick={() => {
                    setTicketFilter('open');
                    navigateTo('tickets');
                  }}
                  className="text-left bg-[#FEF9EC] border border-[#FDECC4] hover:border-amber-300 rounded-[20px] sm:rounded-[22px] p-3 sm:p-4 flex items-center gap-2.5 sm:gap-3 transition-all cursor-pointer active:scale-[0.99]"
                >
                  <span className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-[#FDEFC8] text-[#B45309] flex items-center justify-center shrink-0">
                    <Ticket className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11.5px] sm:text-[13px] font-semibold text-[#78350F]/85 truncate">
                      Open Tickets
                    </div>
                    <div className="text-[18px] sm:text-[22px] font-extrabold text-[#9A3412] tabular-nums leading-tight mt-0.5">
                      {openTicketsCount.toLocaleString()}
                    </div>
                  </div>
                </button>

                {/* Card 4: OTP Disputes */}
                <button
                  type="button"
                  onClick={() => navigateTo('disputes')}
                  className="text-left bg-[#F5F3FF] border border-[#DDD6FE] hover:border-purple-300 rounded-[20px] sm:rounded-[22px] p-3 sm:p-4 flex items-center gap-2.5 sm:gap-3 transition-all cursor-pointer active:scale-[0.99]"
                >
                  <span className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-[#EDE9FE] text-[#7C3AED] flex items-center justify-center shrink-0">
                    <Gavel className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11.5px] sm:text-[13px] font-semibold text-[#4C1D95]/85 truncate">
                      OTP Disputes
                    </div>
                    <div className="text-[18px] sm:text-[22px] font-extrabold text-[#6D28D9] tabular-nums leading-tight mt-0.5">
                      {openDisputesCount.toLocaleString()}
                    </div>
                  </div>
                </button>

                {/* Card 5: All 4 Active Provider Balances (Owner) / Wholesale Queue (Staff) */}
                {(() => {
                  const smsEntry = providerHealth.find((p) => p.provider === 'smspool');
                  const ckEntry = providerHealth.find((p) => p.provider === 'clubkonnect');
                  const esimHealthEntry = providerHealth.find((p) => p.provider === 'esim_access');
                  const socialHealthEntry = providerHealth.find((p) => p.provider === 'smm_gateway');
                  const smsBal =
                    gatewayBalances?.sms?.formatted ||
                    smsEntry?.balanceFormatted ||
                    (smsBalance?.available ? smsBalance.formatted : smsEntry?.configured ? '—' : 'Unlinked');
                  const ckBal =
                    gatewayBalances?.utility?.formatted ||
                    ckEntry?.balanceFormatted ||
                    (ownerProfitData?.providerBalances?.clubkonnect?.available
                      ? ownerProfitData.providerBalances.clubkonnect.formatted
                      : ckEntry?.configured
                        ? '—'
                        : 'Unlinked');
                  const esimEntry = ownerProfitData?.providerBalances?.esimaccess;
                  const esimBal =
                    gatewayBalances?.esim?.formatted ||
                    esimHealthEntry?.balanceFormatted ||
                    (esimEntry?.available
                      ? esimEntry.formatted
                      : esimDiag?.balanceFormatted
                        ? esimDiag.balanceFormatted
                        : esimHealthEntry?.configured || esimEntry?.configured
                          ? '—'
                          : 'Unlinked');
                  const socialBal =
                    gatewayBalances?.social?.formatted ||
                    socialHealthEntry?.balanceFormatted ||
                    (socialHealthEntry?.configured ? '—' : 'Unlinked');

                  return (
                    <button
                      type="button"
                      onClick={() => {
                        if (isOwner) {
                          handleOpenOwnerTopUpModal();
                        } else {
                          navigateTo('tickets');
                        }
                      }}
                      className="text-left bg-[#FEFBE8] border border-[#F9EEB6] hover:border-yellow-300 rounded-[20px] sm:rounded-[22px] p-3 sm:p-4 flex items-center gap-2.5 sm:gap-3 transition-all cursor-pointer active:scale-[0.99]"
                    >
                      <span className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-[#FAF1C2] text-[#A16207] flex items-center justify-center shrink-0">
                        <Wallet className="w-5 h-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[11.5px] sm:text-[13px] font-semibold text-[#713F12]/85 truncate">
                          {isOwner ? 'Provider Balances' : 'Wholesale Queue'}
                        </div>
                        {isOwner ? (
                          <div className="mt-0.5 space-y-0.5">
                            <div className="flex items-baseline justify-between gap-1.5 text-[10.5px] sm:text-[11.5px] leading-tight">
                              <span className="font-semibold text-[#713F12]/75 truncate">SMSPool</span>
                              <span className="font-mono font-extrabold text-[#854D0E] tabular-nums shrink-0">
                                {smsBal}
                              </span>
                            </div>
                            <div className="flex items-baseline justify-between gap-1.5 text-[10.5px] sm:text-[11.5px] leading-tight">
                              <span className="font-semibold text-[#713F12]/75 truncate">Clubkonnect</span>
                              <span className="font-mono font-extrabold text-[#854D0E] tabular-nums shrink-0">
                                {ckBal}
                              </span>
                            </div>
                            <div className="flex items-baseline justify-between gap-1.5 text-[10.5px] sm:text-[11.5px] leading-tight">
                              <span className="font-semibold text-[#713F12]/75 truncate">eSIM Access</span>
                              <span className="font-mono font-extrabold text-[#854D0E] tabular-nums shrink-0">
                                {esimBal}
                              </span>
                            </div>
                            <div className="flex items-baseline justify-between gap-1.5 text-[10.5px] sm:text-[11.5px] leading-tight">
                              <span className="font-semibold text-[#713F12]/75 truncate">Social Gateway</span>
                              <span className="font-mono font-extrabold text-[#854D0E] tabular-nums shrink-0">
                                {socialBal}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div className="text-[18px] sm:text-[22px] font-extrabold text-[#854D0E] tabular-nums leading-tight mt-0.5 truncate">
                            {tickets
                              .filter((t) => t.ticketType === 'wholesale' && t.status !== 'resolved')
                              .length.toLocaleString()}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })()}

                {/* Card 6: Active Numbers */}
                <button
                  type="button"
                  onClick={() => {
                    setOrderFilter('active');
                    navigateTo('orders');
                  }}
                  className="text-left bg-[#F5F2FF] border border-[#E5DCFE] hover:border-purple-300 rounded-[20px] sm:rounded-[22px] p-3 sm:p-4 flex items-center gap-2.5 sm:gap-3 transition-all cursor-pointer active:scale-[0.99]"
                >
                  <span className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-[#EAE1FE] text-[#6D28D9] flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11.5px] sm:text-[13px] font-semibold text-[#4C1D95]/85 truncate">
                      Active Numbers
                    </div>
                    <div className="text-[18px] sm:text-[22px] font-extrabold text-[#5B21B6] tabular-nums leading-tight mt-0.5">
                      {activeNumbersCount.toLocaleString()}
                    </div>
                  </div>
                </button>
              </section>

              {/* Quick Workspace Grid */}
              <section aria-label="Quick Workspace" className="space-y-2.5 sm:space-y-3.5 pt-0.5">
                <h2 className="text-[17px] sm:text-[18px] font-extrabold text-[#1E1B4B] tracking-tight">
                  Quick Workspace
                </h2>

                <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3.5">
                  {quickWorkspaceCards.map((card) => {
                    const Icon = card.icon;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => navigateTo(card.id)}
                        className={`text-left bg-white border ${card.borderClass} rounded-[18px] sm:rounded-[22px] p-2.5 sm:p-4 flex items-center gap-2 sm:gap-3 shadow-[0_1px_3px_rgba(15,23,42,0.03)] hover:shadow-sm transition-all cursor-pointer active:scale-[0.99]`}
                      >
                        <span
                          className={`w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl ${card.iconBgClass} flex items-center justify-center shrink-0`}
                        >
                          <Icon className="w-[17px] h-[17px] sm:w-[18px] sm:h-[18px]" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11.5px] sm:text-[13px] font-medium text-slate-500 truncate">
                            {card.title}
                          </div>
                          <div className="text-[13.5px] sm:text-[15px] font-extrabold text-slate-900 tabular-nums truncate mt-0.5">
                            {card.value}
                          </div>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-300 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Owner-Only Live Gateway Reseller Balances Status Card */}
              {isOwner && (
                <section
                  aria-label="Gateway Reseller Balances"
                  className="bg-white border border-slate-200/80 rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-2xs space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="w-9 h-9 rounded-xl bg-purple-100 text-[#6D28D9] flex items-center justify-center shrink-0">
                        <Wallet className="w-4 h-4" />
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-sm sm:text-[15px] font-extrabold text-slate-900">
                            Gateway Reseller Balances
                          </h2>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-purple-100 text-[#6D28D9]">
                            Owner Only
                          </span>
                        </div>
                        <p className="text-[11.5px] text-slate-500">
                          Live wholesale provider balances across SMS, Utility &amp; eSIM engines
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isLoadingGatewayBalances}
                        onClick={() => void fetchGatewayBalances()}
                        className="h-8 px-2.5 rounded-xl bg-slate-100 hover:bg-purple-50 text-slate-700 hover:text-[#6D28D9] border border-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isLoadingGatewayBalances ? 'animate-spin' : ''}`} />
                        <span>Refresh</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleOpenOwnerTopUpModal}
                        className="h-8 px-3 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                      >
                        <DollarSign className="w-3.5 h-3.5" />
                        <span>Top Up Gateways</span>
                      </button>
                    </div>
                  </div>

                  {/* 4 Engine Cards Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {/* 1. SMS Engine */}
                    {(() => {
                      const item = gatewayBalances?.sms;
                      const isConfigured = item ? item.configured !== false : true;
                      const status = item?.status || 'green';
                      const statusClasses = !isConfigured
                        ? { badge: 'bg-slate-100 text-slate-600 border-slate-200', dot: 'bg-slate-400', label: 'Not Linked' }
                        : status === 'green'
                          ? { badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500', label: 'Sufficient Balance' }
                          : status === 'amber'
                            ? { badge: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500 animate-pulse', label: 'Warning: Low Balance (< $5)' }
                            : { badge: 'bg-rose-50 text-rose-700 border-rose-200', dot: 'bg-rose-500 animate-ping', label: 'Critical: Empty / Low' };
                      const displayBal = item?.formatted || (smsBalance?.available ? smsBalance.formatted : '$0.00');

                      return (
                        <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="w-7 h-7 rounded-lg bg-[#EAE1FE] text-[#6D28D9] flex items-center justify-center shrink-0">
                                <Phone className="w-3.5 h-3.5" />
                              </span>
                              <div>
                                <div className="text-xs font-extrabold text-slate-900">SMS Engine</div>
                                <div className="text-[10px] text-slate-500 font-medium">SMSPool Wholesale</div>
                              </div>
                            </div>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold border ${statusClasses.badge}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${statusClasses.dot}`} />
                              {statusClasses.label}
                            </span>
                          </div>

                          <div className="space-y-1">
                            <div className="text-xl sm:text-2xl font-black text-slate-900 font-mono tabular-nums tracking-tight">
                              {displayBal}
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-slate-500">
                              <span>Warning: &lt; $5.00</span>
                              <span className="font-semibold text-slate-600">USD ($)</span>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* 2. Utility Engine */}
                    {(() => {
                      const item = gatewayBalances?.utility;
                      const isConfigured = item ? item.configured !== false : true;
                      const status = item?.status || 'green';
                      const statusClasses = !isConfigured
                        ? { badge: 'bg-slate-100 text-slate-600 border-slate-200', dot: 'bg-slate-400', label: 'Not Linked' }
                        : status === 'green'
                          ? { badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500', label: 'Sufficient Balance' }
                          : status === 'amber'
                            ? { badge: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500 animate-pulse', label: 'Warning: Low Balance (< ₦2k)' }
                            : { badge: 'bg-rose-50 text-rose-700 border-rose-200', dot: 'bg-rose-500 animate-ping', label: 'Critical: Empty / Low' };
                      const displayBal =
                        item?.formatted ||
                        (ownerProfitData?.providerBalances?.clubkonnect?.formatted || '₦0');

                      return (
                        <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                                <Zap className="w-3.5 h-3.5" />
                              </span>
                              <div>
                                <div className="text-xs font-extrabold text-slate-900">Utility Engine</div>
                                <div className="text-[10px] text-slate-500 font-medium">Clubkonnect Bills</div>
                              </div>
                            </div>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold border ${statusClasses.badge}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${statusClasses.dot}`} />
                              {statusClasses.label}
                            </span>
                          </div>

                          <div className="space-y-1">
                            <div className="text-xl sm:text-2xl font-black text-slate-900 font-mono tabular-nums tracking-tight">
                              {displayBal}
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-slate-500">
                              <span>Warning: &lt; ₦2,000</span>
                              <span className="font-semibold text-slate-600">NGN (₦)</span>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* 3. eSIM Engine */}
                    {(() => {
                      const item = gatewayBalances?.esim;
                      const isConfigured = item ? item.configured !== false : Boolean(esimDiag?.configured);
                      const status = item?.status || 'green';
                      const statusClasses = !isConfigured
                        ? { badge: 'bg-slate-100 text-slate-600 border-slate-200', dot: 'bg-slate-400', label: 'Not Linked' }
                        : status === 'green'
                          ? { badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500', label: 'Sufficient Balance' }
                          : status === 'amber'
                            ? { badge: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500 animate-pulse', label: 'Warning: Low Balance (< $10)' }
                            : { badge: 'bg-rose-50 text-rose-700 border-rose-200', dot: 'bg-rose-500 animate-ping', label: 'Critical: Empty / Low' };
                      const displayBal =
                        item?.formatted ||
                        (esimDiag?.configured && esimDiag.balanceFormatted ? esimDiag.balanceFormatted : '$0.00');

                      return (
                        <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="w-7 h-7 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                                <Globe className="w-3.5 h-3.5" />
                              </span>
                              <div>
                                <div className="text-xs font-extrabold text-slate-900">eSIM Engine</div>
                                <div className="text-[10px] text-slate-500 font-medium">eSIM Access Wholesale</div>
                              </div>
                            </div>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold border ${statusClasses.badge}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${statusClasses.dot}`} />
                              {statusClasses.label}
                            </span>
                          </div>

                          <div className="space-y-1">
                            <div className="text-xl sm:text-2xl font-black text-slate-900 font-mono tabular-nums tracking-tight">
                              {displayBal}
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-slate-500">
                              <span>Warning: &lt; $10.00</span>
                              <span className="font-semibold text-slate-600">USD ($)</span>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* 4. Social Engine */}
                    {(() => {
                      const item = gatewayBalances?.social;
                      const socialHealth = providerHealth.find((p) => p.provider === 'smm_gateway');
                      const isConfigured = item ? item.configured !== false : Boolean(socialHealth?.configured);
                      const status = item?.status || (socialHealth?.status === 'down' ? 'red' : socialHealth?.status === 'degraded' ? 'amber' : 'green');
                      const currencyCode = (item?.currency || 'USD').toUpperCase();
                      const lowHint = currencyCode === 'NGN' ? '< ₦2,000' : '< $5.00';
                      const statusClasses = !isConfigured
                        ? { badge: 'bg-slate-100 text-slate-600 border-slate-200', dot: 'bg-slate-400', label: 'Not Linked' }
                        : status === 'green'
                          ? { badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500', label: 'Sufficient Balance' }
                          : status === 'amber'
                            ? { badge: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500 animate-pulse', label: `Warning: Low (${lowHint})` }
                            : { badge: 'bg-rose-50 text-rose-700 border-rose-200', dot: 'bg-rose-500 animate-ping', label: 'Critical: Empty / Low' };
                      const displayBal =
                        item?.formatted ||
                        socialHealth?.balanceFormatted ||
                        (isConfigured ? '$0.00' : 'Not linked');

                      return (
                        <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="w-7 h-7 rounded-lg bg-fuchsia-100 text-fuchsia-700 flex items-center justify-center shrink-0">
                                <TrendingUp className="w-3.5 h-3.5" />
                              </span>
                              <div>
                                <div className="text-xs font-extrabold text-slate-900">Social Engine</div>
                                <div className="text-[10px] text-slate-500 font-medium">Social Gateway SMM</div>
                              </div>
                            </div>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold border ${statusClasses.badge}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${statusClasses.dot}`} />
                              {statusClasses.label}
                            </span>
                          </div>

                          <div className="space-y-1">
                            <div className="text-xl sm:text-2xl font-black text-slate-900 font-mono tabular-nums tracking-tight">
                              {displayBal}
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-slate-500">
                              <span>Warning: {lowHint}</span>
                              <span className="font-semibold text-slate-600">
                                {currencyCode === 'NGN' ? 'NGN (₦)' : `${currencyCode} ($)`}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Low Balance Warning Banner if any configured engine is amber or red */}
                  {((gatewayBalances?.sms?.configured !== false && gatewayBalances?.sms?.status && gatewayBalances.sms.status !== 'green') ||
                    (gatewayBalances?.utility?.configured !== false && gatewayBalances?.utility?.status && gatewayBalances.utility.status !== 'green') ||
                    (gatewayBalances?.esim?.configured !== false && gatewayBalances?.esim?.status && gatewayBalances.esim.status !== 'green') ||
                    (gatewayBalances?.social?.configured !== false && gatewayBalances?.social?.status && gatewayBalances.social.status !== 'green')) && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>
                          Upstream wholesale balance is low. Automated alerts sent to Owner bell &amp; email. Please top up your reseller wallet to prevent customer order failures.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleOpenOwnerTopUpModal}
                        className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 cursor-pointer"
                      >
                        Top Up Now
                      </button>
                    </div>
                  )}
                </section>
              )}

              {/* Owner Read-Only Self-Serve Provider Activation Checklist */}
              {isOwner && (
                <section
                  aria-label="Service Provider Status"
                  className="bg-white border border-slate-200/80 rounded-2xl p-3.5 sm:p-4 shadow-2xs space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs sm:text-[13px] font-extrabold text-slate-900">
                      Self-Serve Provider Setup
                    </h2>
                    <span className="text-[11px] text-slate-500">
                      Add server env keys to auto-unlock services
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-bold text-slate-900">Travel eSIM · eSIM Access</div>
                          <div className="text-[11px] text-slate-500">
                            Env vars: <span className="font-mono text-slate-700">ESIM_ACCESS_KEY</span> &amp;{' '}
                            <span className="font-mono text-slate-700">ESIM_ACCESS_SECRET</span>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-bold shrink-0 ${
                            esimDiag?.configured || ownerProfitData?.providerBalances?.esimaccess?.configured
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {esimDiag
                            ? esimDiag.configured
                              ? esimDiag.balanceAvailable && esimDiag.balanceFormatted
                                ? esimDiag.balanceFormatted
                                : 'Connected'
                              : 'Standby'
                            : ownerProfitData?.providerBalances?.esimaccess?.configured
                              ? ownerProfitData.providerBalances.esimaccess.available
                                ? ownerProfitData.providerBalances.esimaccess.formatted
                                : 'Connected'
                              : 'Standby'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
                        <span className="text-[11px] text-slate-500 truncate">
                          {esimDiag
                            ? esimDiag.configured && esimDiag.balanceAvailable
                              ? `${esimDiag.packageCount ?? 0} US plans live · ${esimDiag.latencyMs}ms`
                              : esimDiag.keyDetected
                                ? esimDiag.error || 'Key detected — awaiting API confirmation'
                                : 'Key not active on this server revision yet'
                            : 'Verify live keys, balance & plans'}
                        </span>
                        <button
                          type="button"
                          disabled={isTestingEsim}
                          onClick={() => void handleTestEsimConnection()}
                          className="min-h-[40px] px-3 rounded-lg bg-white hover:bg-purple-50 border border-slate-200 text-xs font-bold text-[#6D28D9] inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isTestingEsim ? 'animate-spin' : ''}`} />
                          <span>{isTestingEsim ? 'Testing...' : 'Test Connection'}</span>
                        </button>
                      </div>

                      {esimDiag && (
                        <div
                          className={`rounded-lg px-2.5 py-2 text-[11px] leading-snug border space-y-1 ${
                            esimDiag.configured && esimDiag.balanceAvailable
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                              : 'bg-amber-50 border-amber-200 text-amber-900'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-semibold">
                            <span>
                              Key:{' '}
                              {esimDiag.keyDetected
                                ? esimDiag.matchedKeyEnvName || 'Detected'
                                : 'Missing'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Secret:{' '}
                              {esimDiag.secretDetected
                                ? esimDiag.matchedSecretEnvName || 'Detected'
                                : 'Not set'}
                            </span>
                            {esimDiag.balanceFormatted && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  Bal: {esimDiag.balanceFormatted}
                                </span>
                              </>
                            )}
                            {typeof esimDiag.packageCount === 'number' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">
                                  US Plans: {esimDiag.packageCount}
                                </span>
                              </>
                            )}
                          </div>
                          {esimDiag.detectedEsimEnvNames &&
                            esimDiag.detectedEsimEnvNames.length > 0 &&
                            !esimDiag.keyDetected && (
                              <div className="text-[10.5px] font-mono opacity-90">
                                Server env vars found: {esimDiag.detectedEsimEnvNames.join(', ')}
                              </div>
                            )}
                          {esimDiag.error && (
                            <div className="text-[10.5px] opacity-90">{esimDiag.error}</div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-bold text-slate-900">Gift Cards &amp; Games · Reloadly</div>
                        <div className="text-[11px] text-slate-500">
                          Sign up at reloadly.com &amp; add <span className="font-mono text-slate-700">RELOADLY_CLIENT_ID</span>
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-slate-600 shrink-0">
                        Pre-wired
                      </span>
                    </div>
                  </div>
                </section>
              )}
            </>
          ) : activeSection === 'profit' && isOwner ? (
            <ProfitBreakdownSection
              ownerProfitData={ownerProfitData}
              orders={orders}
              serviceOrders={serviceOrders}
              payments={payments}
              users={users}
              usersById={usersById}
              platformSettings={platformSettings}
              smsBalance={smsBalance}
              hideBalance={hideOwnerProfit}
              onToggleHideBalance={toggleHideOwnerProfit}
              isLoading={isLoading}
              onRefresh={handleRefreshProfitSection}
              onOpenPricing={() => navigateTo('pricing')}
              onBackToDashboard={() => navigateTo('dashboard')}
              onCopyToast={onCopyToast}
              onOpenTopUpModal={handleOpenOwnerTopUpModal}
              autoOpenWithdrawModal={openOwnerWithdrawModal}
              onAutoOpenWithdrawHandled={handleAutoOpenWithdrawHandled}
            />
          ) : (
            <AdminWorkspaceViews
              activeSection={activeSection === 'profit' ? 'orders' : activeSection}
              isOwner={isOwner}
              isLoading={isLoading}
              currentAdminUid={currentAdminUid}
              currentAdminEmail={currentAdminEmail}
              currentAdminName={currentAdminName}
              users={users}
              usersById={usersById}
              orders={orders}
              tickets={tickets}
              disputeTickets={disputeTickets}
              disputeOrders={disputeOrders}
              payments={payments}
              actionLogs={actionLogs}
              staffRecords={staffRecords}
              staffInvites={staffInvites}
              pendingInvites={pendingInvites}
              platformSettings={platformSettings}
              smsStatus={smsStatus}
              smsBalance={smsBalance}
              gatewayStatus={gatewayStatus}
              orderFilter={orderFilter}
              setOrderFilter={setOrderFilter}
              orderSearch={orderSearch}
              setOrderSearch={setOrderSearch}
              orderOwnerFilter={orderOwnerFilter}
              setOrderOwnerFilter={setOrderOwnerFilter}
              filteredOrders={filteredOrders}
              resolvingOrderId={resolvingOrderId}
              onResolveOrder={handleResolveOrder}
              paymentFilter={paymentFilter}
              setPaymentFilter={setPaymentFilter}
              paymentSearch={paymentSearch}
              setPaymentSearch={setPaymentSearch}
              filteredPayments={filteredPayments}
              ticketFilter={ticketFilter}
              setTicketFilter={setTicketFilter}
              ticketOwnerFilter={ticketOwnerFilter}
              setTicketOwnerFilter={setTicketOwnerFilter}
              filteredTickets={filteredTickets}
              openTicketsCount={openTicketsCount}
              replyDrafts={replyDrafts}
              setReplyDrafts={setReplyDrafts}
              statusDrafts={statusDrafts}
              setStatusDrafts={setStatusDrafts}
              savingTicketId={savingTicketId}
              onSaveTicket={handleSaveTicket}
              userSearch={userSearch}
              setUserSearch={setUserSearch}
              userSort={userSort}
              setUserSort={setUserSort}
              filteredUsers={filteredUsers}
              orderCountByUser={orderCountByUser}
              ticketCountByUser={ticketCountByUser}
              staffUidSet={staffUidSet}
              onJumpToUser={jumpToUser}
              onJumpToUserOrders={jumpToUserOrders}
              onJumpToUserTickets={jumpToUserTickets}
              exchangeRateNgn={exchangeRateNgn}
              setExchangeRateNgn={setExchangeRateNgn}
              markupNgn={markupNgn}
              setMarkupNgn={setMarkupNgn}
              airtimeMarkupPercent={airtimeMarkupPercent}
              setAirtimeMarkupPercent={setAirtimeMarkupPercent}
              dataMarkupNgn={dataMarkupNgn}
              setDataMarkupNgn={setDataMarkupNgn}
              billsFeeNgn={billsFeeNgn}
              setBillsFeeNgn={setBillsFeeNgn}
              socialMarkupPercent={socialMarkupPercent}
              setSocialMarkupPercent={setSocialMarkupPercent}
              bankName={bankName}
              setBankName={setBankName}
              smsProvider={smsProvider}
              setSmsProvider={setSmsProvider}
              isSavingPricing={isSavingPricing}
              pricingSavedAt={pricingSavedAt}
              onSavePricingForm={handleSavePricingForm}
              onSaveProviderOnly={handleSaveProviderOnly}
              onOpenOwnerTotpSetup={onOpenOwnerTotpSetup}
              inviteEmail={inviteEmail}
              setInviteEmail={setInviteEmail}
              isCreatingInvite={isCreatingInvite}
              latestInvite={latestInvite}
              copiedToken={copiedToken}
              busyUid={busyUid}
              onCreateInvite={handleCreateInvite}
              onCopyInviteLink={copyInviteLink}
              onRevokeInvite={handleRevokeInvite}
              onRemoveStaffRecord={handleRemoveStaffRecord}
              disputes={disputes}
              busyDisputeId={busyDisputeId}
              onRefreshDisputes={fetchDisputesList}
              onCheckProviderStatus={handleCheckDisputeProviderStatus}
              onIssueDisputeRefund={handleIssueDisputeRefund}
              onResolveDispute={handleResolveDispute}
              onRejectDispute={handleRejectDispute}
              onCreateDispute={handleCreateDispute}
              onIssueOrderRefund={handleIssueOrderRefund}
              providerHealth={providerHealth}
              isCheckingHealth={isCheckingHealth}
              onRunHealthCheck={() => fetchProviderHealth(true)}
              staffActivityLogs={staffActivityLogs}
              refundAudits={refundAudits}
              isLoadingStaffActivity={isLoadingStaffActivity}
              onRefreshStaffActivity={fetchStaffActivityLogs}
              refundRequests={refundRequests}
              isLoadingRefundRequests={isLoadingRefundRequests}
              busyRefundRequestId={busyRefundRequestId}
              onRefreshRefundRequests={fetchRefundRequests}
              onApproveRefundRequest={handleApproveRefundRequest}
              onRejectRefundRequest={handleRejectRefundRequest}
              verifiedStaffUids={verifiedStaffUids}
              onOpenStaffVerifyModal={() => setIsStaffVerifyModalOpen(true)}
              onBackToDashboard={() => navigateTo('dashboard')}
              onCopyText={copyText}
              onToast={onCopyToast}
            />
          )}
        </main>
      </div>

      {isOwner && (
        <OwnerReceiveTopUpModal
          isOpen={isOwnerTopUpModalOpen}
          ownerBalanceKobo={
            ownerProfitData?.summary?.availableProfitBalanceKobo ??
            ownerProfitData?.summary?.allTimeProfitKobo ??
            rangedProfitSummary?.totalGainKobo ??
            0
          }
          ownerName={currentAdminName || currentAdminEmail}
          ownerEmail={currentAdminEmail}
          bankNamePreference={platformSettings.bankName}
          providers={providerHealth}
          lowFundsAlerts={lowFundsAlerts}
          isRefreshingProviders={isCheckingHealth}
          recentPayouts={ownerProfitData?.payoutRequests || []}
          onRefreshProviders={() => fetchProviderHealth(true)}
          onDismissLowFundsAlert={handleDismissLowFundsAlert}
          onOpenPaystackCryptoTopUp={() => {
            setIsOwnerTopUpModalOpen(false);
            setIsOwnerPaystackTopUpOpen(true);
          }}
          onCopyText={copyText}
          onClose={() => setIsOwnerTopUpModalOpen(false)}
        />
      )}

      {isOwner && (
        <FundWalletModal
          isOpen={isOwnerPaystackTopUpOpen}
          userName={currentAdminName || currentAdminEmail}
          currentBalanceKobo={
            ownerProfitData?.summary?.availableProfitBalanceKobo ??
            ownerProfitData?.summary?.allTimeProfitKobo ??
            rangedProfitSummary?.totalGainKobo ??
            0
          }
          bankName={platformSettings.bankName}
          exchangeRateNgn={platformSettings.exchangeRateNgn}
          titleOverride="Receive / Top-up"
          balanceLabel="Owner Balance"
          ownerMode
          onClose={() => setIsOwnerPaystackTopUpOpen(false)}
        />
      )}

      {!isOwner && (
        <StaffCodeVerifyModal
          isOpen={isStaffVerifyModalOpen}
          staffEmail={currentAdminEmail}
          onVerified={() => {
            setVerifiedStaffUids((prev) =>
              prev.includes(currentAdminUid) ? prev : [...prev, currentAdminUid]
            );
            onCopyToast('Staff account verified');
            void refreshSectionData('logs');
          }}
          onClose={() => setIsStaffVerifyModalOpen(false)}
        />
      )}
    </div>
  );
}
