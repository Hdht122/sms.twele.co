import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Coins,
  Copy,
  KeyRound,
  Link2,
  Mail,
  MessageSquareReply,
  RefreshCw,
  Save,
  Search,
  Server,
  ShieldCheck,
  ShoppingBag,
  Sliders,
  Ticket,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import { formatNaira } from '../lib/catalog';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  adminResolveOrder,
  adminUpdateSupportTicket,
  createStaffInvite,
  fetchAdminDashboardData,
  fetchOwnerStaffInvites,
  ownerRemoveStaffAccount,
  revokeStaffInvite,
  type AdminDashboardStats,
} from '../services/firestoreService';
import type {
  AdminRecord,
  AdminRole,
  OrderRecord,
  PlatformSettings,
  StaffInvite,
  SupportTicket,
  UserProfile,
} from '../types';

type AdminTab = 'tickets' | 'users' | 'orders' | 'pricing';
type TicketFilter = 'all' | 'open' | 'complaint' | 'wholesale' | 'resolved';
type OrderFilter = 'all' | 'active' | 'completed' | 'refunded';
type UserSortMode = 'newest' | 'wallet';

interface SmsGatewayStatus {
  configured: boolean;
  provider: string;
}

interface AdminDashboardViewProps {
  adminRole: AdminRole;
  currentAdminUid: string;
  currentAdminEmail: string;
  platformSettings: PlatformSettings;
  onSavePlatformSettings: (next: PlatformSettings) => Promise<void>;
  onOpenOwnerTotpSetup?: () => void;
  onBackHome: () => void;
  onCopyToast: (msg: string) => void;
}

function buildInviteUrl(token: string, email: string): string {
  const configuredOrigin =
    typeof import.meta.env.VITE_PUBLIC_APP_URL === 'string'
      ? import.meta.env.VITE_PUBLIC_APP_URL.trim().replace(/\/+$/, '')
      : '';
  const origin =
    configuredOrigin && configuredOrigin.startsWith('https://')
      ? configuredOrigin
      : typeof window !== 'undefined'
        ? window.location.origin
        : 'https://sms.twele.co';
  return `${origin}/?staff_invite=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`;
}

export function AdminDashboardView({
  adminRole,
  currentAdminUid,
  currentAdminEmail,
  platformSettings,
  onSavePlatformSettings,
  onOpenOwnerTotpSetup,
  onBackHome,
  onCopyToast,
}: AdminDashboardViewProps) {
  const isOwner = adminRole === 'owner';

  const [activeTab, setActiveTab] = useState<AdminTab>('tickets');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [staffRecords, setStaffRecords] = useState<AdminRecord[]>([]);
  const [staffInvites, setStaffInvites] = useState<StaffInvite[]>([]);
  const [liveStats, setLiveStats] = useState<AdminDashboardStats | null>(null);
  const [smsStatus, setSmsStatus] = useState<SmsGatewayStatus | null>(null);

  // Tickets state
  const [ticketFilter, setTicketFilter] = useState<TicketFilter>('all');
  const [ticketOwnerFilter, setTicketOwnerFilter] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, SupportTicket['status']>>({});
  const [savingTicketId, setSavingTicketId] = useState<string | null>(null);

  // Users state
  const [userSearch, setUserSearch] = useState('');
  const [userSort, setUserSort] = useState<UserSortMode>('newest');
  const [expandedUserUid, setExpandedUserUid] = useState<string | null>(null);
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

  // Pricing form state (Owner only)
  const [exchangeRateNgn, setExchangeRateNgn] = useState(String(platformSettings.exchangeRateNgn));
  const [markupNgn, setMarkupNgn] = useState(String(platformSettings.markupNgn));
  const [bankName, setBankName] = useState<PlatformSettings['bankName']>(platformSettings.bankName);
  const [smsProvider, setSmsProvider] = useState<PlatformSettings['smsProvider']>(
    platformSettings.smsProvider
  );
  const [isSavingPricing, setIsSavingPricing] = useState(false);
  const [pricingSavedAt, setPricingSavedAt] = useState<string | null>(null);

  // Guard: Staff can strictly access Tickets & Orders only (never Pricing or User/Role management)
  useEffect(() => {
    if (!isOwner && (activeTab === 'pricing' || activeTab === 'users')) {
      setActiveTab('tickets');
    }
  }, [isOwner, activeTab]);

  useEffect(() => {
    setExchangeRateNgn(String(platformSettings.exchangeRateNgn));
    setMarkupNgn(String(platformSettings.markupNgn));
    setBankName(platformSettings.bankName);
    setSmsProvider(platformSettings.smsProvider);
  }, [platformSettings]);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [dashboardData, invitesList, statusRes] = await Promise.all([
        fetchAdminDashboardData(isOwner),
        isOwner ? fetchOwnerStaffInvites() : Promise.resolve<StaffInvite[]>([]),
        isOwner
          ? fetch('/api/sms/status')
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
          : Promise.resolve(null),
      ]);

      setUsers(dashboardData.users);
      setTickets(dashboardData.tickets);
      setOrders(dashboardData.orders);
      setStaffRecords(dashboardData.admins);
      setLiveStats(dashboardData.stats);
      setStaffInvites(invitesList);

      const nextReplies: Record<string, string> = {};
      const nextStatuses: Record<string, SupportTicket['status']> = {};
      for (const t of dashboardData.tickets) {
        nextReplies[t.id] = t.adminReply || '';
        nextStatuses[t.id] = t.status;
      }
      setReplyDrafts(nextReplies);
      setStatusDrafts(nextStatuses);

      if (statusRes && typeof statusRes.configured === 'boolean') {
        setSmsStatus({
          configured: statusRes.configured,
          provider: String(statusRes.provider || 'simulation'),
        });
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load admin dashboard data.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const usersById = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const u of users) {
      map.set(u.uid, u);
    }
    return map;
  }, [users]);

  const staffUidSet = useMemo(() => new Set(staffRecords.map((a) => a.uid)), [staffRecords]);

  const pendingInvites = useMemo(
    () => staffInvites.filter((inv) => inv.status === 'pending' && inv.expiresAtMs > Date.now()),
    [staffInvites]
  );

  // Live Firestore KPI calculations (server-aggregated totals with instant client updates)
  const totalUsersCount = liveStats?.totalUsers ?? users.length;
  const totalWalletKobo =
    liveStats?.totalWalletKobo ??
    users.reduce((sum, u) => sum + Math.max(0, u.balanceCents || 0), 0);

  const openTicketsCount = useMemo(
    () => tickets.filter((t) => t.status !== 'resolved').length,
    [tickets]
  );

  const totalTicketsCount = Math.max(liveStats?.totalTickets ?? 0, tickets.length);

  const wholesaleCount = useMemo(
    () => tickets.filter((t) => t.ticketType === 'wholesale' && t.status !== 'resolved').length,
    [tickets]
  );

  const activeOrdersCount = useMemo(() => {
    const loadedActive = orders.filter((o) => o.status === 'active').length;
    return liveStats ? Math.max(liveStats.activeOrders, loadedActive) : loadedActive;
  }, [orders, liveStats]);

  const totalOrdersCount = Math.max(liveStats?.totalOrders ?? 0, orders.length);

  const totalRevenueKobo =
    liveStats?.totalRevenueKobo ??
    orders
      .filter((o) => o.status !== 'refunded')
      .reduce((sum, o) => sum + Math.max(0, o.costCents || 0), 0);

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

  const jumpToUser = (targetUser: UserProfile | undefined) => {
    if (!isOwner || !targetUser) return;
    setUserSort('newest');
    setUserSearch(targetUser.email);
    setExpandedUserUid(targetUser.uid);
    setActiveTab('users');
  };

  const jumpToUserOrders = (uid: string) => {
    setOrderOwnerFilter(uid);
    setOrderFilter('all');
    setOrderSearch('');
    setActiveTab('orders');
  };

  const jumpToUserTickets = (uid: string) => {
    setTicketOwnerFilter(uid);
    setTicketFilter('all');
    setActiveTab('tickets');
  };

  const handleSaveTicket = async (ticket: SupportTicket) => {
    const nextStatus = statusDrafts[ticket.id] || ticket.status;
    const nextReply = replyDrafts[ticket.id] ?? '';
    setSavingTicketId(ticket.id);
    try {
      await adminUpdateSupportTicket(ticket.ownerId, ticket.id, nextStatus, nextReply);
      setTickets((prev) =>
        prev.map((item) =>
          item.id === ticket.id
            ? { ...item, status: nextStatus, adminReply: nextReply.trim() || null }
            : item
        )
      );
      onCopyToast('Ticket response saved');
    } catch (err) {
      onCopyToast(err instanceof Error ? err.message : 'Failed to update ticket');
    } finally {
      setSavingTicketId(null);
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
      const idToken = await auth.currentUser?.getIdToken();
      let invite: StaffInvite;
      if (idToken) {
        const res = await fetch('/api/admin/staff/invite', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ email: cleanEmail }),
        });
        if (res.status === 503) {
          invite = await createStaffInvite(currentAdminUid, cleanEmail);
        } else {
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            invite?: StaffInvite;
            error?: string;
          };
          if (!res.ok || !data.ok || !data.invite) {
            throw new Error(data.error || 'Could not create staff invite.');
          }
          invite = {
            ...data.invite,
            acceptedByUid: null,
            acceptedAt: null,
          };
        }
      } else {
        invite = await createStaffInvite(currentAdminUid, cleanEmail);
      }

      setStaffInvites((prev) => [invite, ...prev]);
      setLatestInvite(invite);
      setInviteEmail('');
      const url = buildInviteUrl(invite.token, invite.email);
      try {
        await navigator.clipboard.writeText(url);
        setCopiedToken(invite.token);
        onCopyToast(`Invite link created & copied for ${invite.email}`);
      } catch {
        onCopyToast(`Invite link created for ${invite.email}`);
      }
    } catch (err) {
      onCopyToast(err instanceof Error ? err.message : 'Could not create invite link');
    } finally {
      setIsCreatingInvite(false);
    }
  };

  const handleRevokeInvite = async (invite: StaffInvite) => {
    if (!isOwner) return;
    setBusyUid(invite.token);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (idToken) {
        const res = await fetch('/api/admin/staff/revoke', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ token: invite.token }),
        });
        if (res.status === 503) {
          await revokeStaffInvite(invite.token);
        } else if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || 'Could not revoke invite.');
        }
      } else {
        await revokeStaffInvite(invite.token);
      }
      setStaffInvites((prev) =>
        prev.map((i) => (i.token === invite.token ? { ...i, status: 'revoked' } : i))
      );
      if (latestInvite?.token === invite.token) {
        setLatestInvite(null);
      }
      onCopyToast(`Revoked invite for ${invite.email}`);
    } catch (err) {
      onCopyToast(err instanceof Error ? err.message : 'Could not revoke invite');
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
    setBusyUid(record.uid);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (idToken) {
        const res = await fetch(`/api/admin/staff/${encodeURIComponent(record.uid)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (res.status === 503) {
          await ownerRemoveStaffAccount(record.uid);
        } else if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || 'Could not remove staff member.');
        }
      } else {
        await ownerRemoveStaffAccount(record.uid);
      }
      setStaffRecords((prev) => prev.filter((a) => a.uid !== record.uid));
      onCopyToast(`Removed ${record.email} from Staff`);
    } catch (err) {
      onCopyToast(err instanceof Error ? err.message : 'Could not remove staff member');
    } finally {
      setBusyUid(null);
    }
  };

  const handleResolveOrder = async (ord: OrderRecord) => {
    if (ord.status !== 'active') return;
    setResolvingOrderId(ord.id);
    try {
      await adminResolveOrder(ord.ownerId, ord.id, ord.channelId);
      setOrders((prev) =>
        prev.map((item) => (item.id === ord.id ? { ...item, status: 'completed' } : item))
      );
      setLiveStats((prev) =>
        prev ? { ...prev, activeOrders: Math.max(0, prev.activeOrders - 1) } : prev
      );
      onCopyToast(`Order ${ord.id} marked as completed`);
    } catch (err) {
      onCopyToast(err instanceof Error ? err.message : 'Failed to resolve order');
    } finally {
      setResolvingOrderId(null);
    }
  };

  const handleSavePricingForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    const rawRate = Number(exchangeRateNgn);
    const rawMarkup = Number(markupNgn);
    if (!Number.isFinite(rawRate) || rawRate < 100 || rawRate > 10000) {
      onCopyToast('USD to NGN rate must be between ₦100 and ₦10,000');
      return;
    }
    if (!Number.isFinite(rawMarkup) || rawMarkup < 0 || rawMarkup > 50000) {
      onCopyToast('Markup must be between ₦0 and ₦50,000');
      return;
    }
    const rate = Math.round(rawRate);
    const markup = Math.round(rawMarkup);
    setIsSavingPricing(true);
    try {
      await onSavePlatformSettings({
        exchangeRateNgn: rate,
        markupNgn: markup,
        bankName,
        smsProvider,
      });
      setPricingSavedAt(new Date().toISOString());
    } catch (err) {
      onCopyToast(err instanceof Error ? err.message : 'Could not save pricing settings');
    } finally {
      setIsSavingPricing(false);
    }
  };

  const previewRate = Math.max(100, Number(exchangeRateNgn) || 1650);
  const previewMarkup = Math.max(0, Number(markupNgn) || 0);
  const sampleSmsNgn = Math.round(0.4 * previewRate + previewMarkup);

  const visibleTabs: Array<{
    id: AdminTab;
    label: string;
    icon: typeof Ticket;
    badge?: number;
  }> = isOwner
    ? [
        { id: 'tickets', label: 'Tickets', icon: Ticket, badge: openTicketsCount },
        { id: 'users', label: 'Users', icon: Users },
        { id: 'orders', label: 'Orders', icon: ShoppingBag },
        { id: 'pricing', label: 'Pricing', icon: Sliders },
      ]
    : [
        { id: 'tickets', label: 'Tickets', icon: Ticket, badge: openTicketsCount },
        { id: 'orders', label: 'Orders', icon: ShoppingBag },
      ];

  const filteredTicketOwner = ticketOwnerFilter ? usersById.get(ticketOwnerFilter) : null;
  const filteredOrderOwner = orderOwnerFilter ? usersById.get(orderOwnerFilter) : null;

  return (
    <div className="max-w-xl mx-auto px-4 pt-4 pb-24 space-y-4">
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackHome}
            aria-label="Back to home"
            className="w-10 h-10 rounded-xl bg-white border border-purple-100 shadow-xs text-slate-700 hover:bg-purple-50 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#7C3AED] shrink-0" />
              <h1 className="text-base font-bold text-slate-900 font-display truncate">
                {isOwner ? 'Owner Dashboard' : 'Staff Dashboard'}
              </h1>
            </div>
            <p className="text-[11px] text-slate-500 truncate">
              {isOwner ? 'Owner · TOTP Verified' : 'Staff Support'} · {currentAdminEmail}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isOwner && onOpenOwnerTotpSetup && (
            <button
              type="button"
              onClick={onOpenOwnerTotpSetup}
              title="Reset Authenticator & Backup Codes"
              className="min-h-[40px] px-2.5 py-2 rounded-xl bg-purple-50 border border-purple-200 text-xs font-bold text-[#7C3AED] hover:bg-purple-100 inline-flex items-center gap-1 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>2FA</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void loadData()}
            disabled={isLoading}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-white border border-purple-100 shadow-xs text-xs font-bold text-[#7C3AED] hover:bg-purple-50 disabled:opacity-60 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Clickable KPI Stat Cards: Owner sees full live stats; Staff sees Tickets & Orders only */}
      <section className="grid grid-cols-2 gap-3" aria-label="Platform metrics">
        {isOwner && (
          <button
            type="button"
            onClick={() => {
              setUserSearch('');
              setUserSort('newest');
              setActiveTab('users');
            }}
            className={`text-left bg-white border rounded-2xl p-3.5 shadow-xs space-y-1 transition-all cursor-pointer active:scale-[0.98] ${
              activeTab === 'users' && userSort === 'newest'
                ? 'border-[#7C3AED] ring-2 ring-purple-100'
                : 'border-purple-100 hover:border-purple-300'
            }`}
          >
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-[11px] font-semibold">Total Users</span>
              <Users className="w-4 h-4 text-[#7C3AED]" />
            </div>
            <div className="text-xl font-extrabold text-slate-900 font-mono tabular-nums">
              {totalUsersCount.toLocaleString()}
            </div>
            <div className="text-[10px] text-slate-400 flex items-center justify-between">
              <span>
                {staffRecords.length} staff member{staffRecords.length === 1 ? '' : 's'}
              </span>
              <ChevronRight className="w-3 h-3 text-slate-300" />
            </div>
          </button>
        )}

        {isOwner && (
          <button
            type="button"
            onClick={() => {
              setUserSearch('');
              setUserSort('wallet');
              setActiveTab('users');
            }}
            className={`text-left bg-white border rounded-2xl p-3.5 shadow-xs space-y-1 transition-all cursor-pointer active:scale-[0.98] ${
              activeTab === 'users' && userSort === 'wallet'
                ? 'border-[#E11D74] ring-2 ring-pink-100'
                : 'border-purple-100 hover:border-pink-300'
            }`}
          >
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-[11px] font-semibold">User Wallets</span>
              <Wallet className="w-4 h-4 text-[#E11D74]" />
            </div>
            <div className="text-xl font-extrabold text-slate-900 font-mono tabular-nums truncate">
              {formatNaira(totalWalletKobo)}
            </div>
            <div className="text-[10px] text-slate-400 flex items-center justify-between">
              <span>Sort by balance</span>
              <ChevronRight className="w-3 h-3 text-slate-300" />
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setTicketOwnerFilter(null);
            setTicketFilter('open');
            setActiveTab('tickets');
          }}
          className={`text-left bg-white border rounded-2xl p-3.5 shadow-xs space-y-1 transition-all cursor-pointer active:scale-[0.98] ${
            activeTab === 'tickets' && ticketFilter === 'open'
              ? 'border-amber-400 ring-2 ring-amber-100'
              : 'border-purple-100 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[11px] font-semibold">Open Tickets</span>
            <Ticket className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl font-extrabold text-slate-900 font-mono tabular-nums">
            {openTicketsCount.toLocaleString()}
          </div>
          <div className="text-[10px] text-slate-400 flex items-center justify-between">
            <span>
              {wholesaleCount} wholesale · {totalTicketsCount} total
            </span>
            <ChevronRight className="w-3 h-3 text-slate-300" />
          </div>
        </button>

        {isOwner ? (
          <button
            type="button"
            onClick={() => {
              setOrderOwnerFilter(null);
              setOrderSearch('');
              setOrderFilter('active');
              setActiveTab('orders');
            }}
            className={`text-left bg-white border rounded-2xl p-3.5 shadow-xs space-y-1 transition-all cursor-pointer active:scale-[0.98] ${
              activeTab === 'orders'
                ? 'border-emerald-400 ring-2 ring-emerald-100'
                : 'border-purple-100 hover:border-emerald-300'
            }`}
          >
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-[11px] font-semibold">Orders Revenue</span>
              <ShoppingBag className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-xl font-extrabold text-slate-900 font-mono tabular-nums truncate">
              {formatNaira(totalRevenueKobo)}
            </div>
            <div className="text-[10px] text-slate-400 flex items-center justify-between">
              <span>
                {activeOrdersCount} active · {totalOrdersCount} total
              </span>
              <ChevronRight className="w-3 h-3 text-slate-300" />
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setOrderOwnerFilter(null);
              setOrderSearch('');
              setOrderFilter('active');
              setActiveTab('orders');
            }}
            className={`text-left bg-white border rounded-2xl p-3.5 shadow-xs space-y-1 transition-all cursor-pointer active:scale-[0.98] ${
              activeTab === 'orders'
                ? 'border-emerald-400 ring-2 ring-emerald-100'
                : 'border-purple-100 hover:border-emerald-300'
            }`}
          >
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-[11px] font-semibold">Active Orders</span>
              <ShoppingBag className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-xl font-extrabold text-slate-900 font-mono tabular-nums">
              {activeOrdersCount.toLocaleString()}
            </div>
            <div className="text-[10px] text-slate-400 flex items-center justify-between">
              <span>{totalOrdersCount} total</span>
              <ChevronRight className="w-3 h-3 text-slate-300" />
            </div>
          </button>
        )}
      </section>

      {loadError && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700">
          {loadError}
        </div>
      )}

      {/* Navigation Tabs */}
      <div
        className={`grid ${isOwner ? 'grid-cols-4' : 'grid-cols-3'} gap-1.5 bg-white p-1.5 rounded-2xl border border-purple-100 shadow-xs`}
      >
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[42px] px-2 py-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                active
                  ? 'bg-gradient-to-r from-[#7C3AED] to-[#E11D74] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-purple-50 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
              {tab.badge !== undefined && tab.badge > 0 && (
                <span
                  className={`px-1.5 py-0.5 text-[9px] font-mono rounded-full ${
                    active ? 'bg-white/25 text-white' : 'bg-[#E11D74] text-white'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: TICKETS & WHOLESALE (Owner + Staff) */}
      {activeTab === 'tickets' && (
        <section className="space-y-3">
          {filteredTicketOwner && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 bg-purple-50 border border-purple-200 rounded-xl text-xs">
              <span className="text-slate-700 truncate">
                Showing tickets for{' '}
                <span className="font-bold text-[#7C3AED]">{filteredTicketOwner.email}</span>
              </span>
              <button
                type="button"
                onClick={() => setTicketOwnerFilter(null)}
                className="inline-flex items-center gap-1 font-bold text-[#7C3AED] hover:text-purple-900 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: `All (${tickets.length})` },
                { id: 'open', label: `Open (${openTicketsCount})` },
                { id: 'complaint', label: 'Complaints' },
                { id: 'wholesale', label: 'Wholesale' },
                { id: 'resolved', label: 'Resolved' },
              ] as Array<{ id: TicketFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTicketFilter(f.id)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                  ticketFilter === f.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {isLoading ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
              Loading tickets...
            </div>
          ) : filteredTickets.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
              <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto" />
              <div className="text-sm font-bold text-slate-900">No tickets in this view</div>
              <p className="text-xs text-slate-500">
                Customer complaints and wholesale inquiries will appear here in real time.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTickets.map((ticket) => {
                const owner = usersById.get(ticket.ownerId);
                const draftStatus = statusDrafts[ticket.id] || ticket.status;
                const draftReply = replyDrafts[ticket.id] ?? '';
                const isSaving = savingTicketId === ticket.id;

                return (
                  <article
                    key={ticket.id}
                    className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setTicketFilter(ticket.ticketType)}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase cursor-pointer ${
                              ticket.ticketType === 'wholesale'
                                ? 'bg-purple-100 text-[#7C3AED] hover:bg-purple-200'
                                : 'bg-pink-100 text-[#E11D74] hover:bg-pink-200'
                            }`}
                          >
                            {ticket.ticketType}
                          </button>
                          <span className="text-[11px] font-medium text-slate-500">
                            {ticket.category}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText(ticket.id, `Copied ticket ID ${ticket.id}`)}
                            className="text-[10px] font-mono text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            {ticket.id}
                          </button>
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 break-words">
                          {ticket.subject}
                        </h3>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const nextOrder: SupportTicket['status'][] = [
                            'open',
                            'in_review',
                            'resolved',
                          ];
                          const next =
                            nextOrder[(nextOrder.indexOf(draftStatus) + 1) % nextOrder.length];
                          setStatusDrafts((prev) => ({ ...prev, [ticket.id]: next }));
                        }}
                        title="Tap to cycle status"
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold capitalize shrink-0 cursor-pointer ${
                          draftStatus === 'resolved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : draftStatus === 'in_review'
                              ? 'bg-purple-100 text-[#7C3AED]'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {draftStatus.replace('_', ' ')}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => jumpToUser(owner)}
                      className="w-full text-left text-[11px] text-slate-600 bg-slate-50 hover:bg-purple-50/70 border border-slate-100 hover:border-purple-200 rounded-xl p-2.5 space-y-0.5 transition-colors cursor-pointer flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="truncate">
                          <span className="font-semibold text-slate-800">
                            {owner ? `${owner.displayName} (@${owner.username})` : 'Customer'}
                          </span>
                          {owner && <span className="text-slate-500"> · {owner.email}</span>}
                        </div>
                        <div className="text-slate-500 truncate">
                          Contact: <span className="text-slate-800">{ticket.contactInfo}</span> ·{' '}
                          {new Date(ticket.createdAt).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                    </button>

                    <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                      {ticket.message}
                    </p>

                    {(ticket.orderReference ||
                      ticket.businessName ||
                      ticket.estimatedVolume ||
                      ticket.targetCountries) && (
                      <div className="grid grid-cols-1 gap-1 text-[11px] text-slate-600 bg-purple-50/50 border border-purple-100 rounded-xl p-2.5">
                        {ticket.orderReference && (
                          <button
                            type="button"
                            onClick={() => {
                              setOrderOwnerFilter(null);
                              setOrderFilter('all');
                              setOrderSearch(ticket.orderReference || '');
                              setActiveTab('orders');
                            }}
                            className="text-left hover:underline cursor-pointer"
                          >
                            Order Ref:{' '}
                            <span className="font-mono font-semibold text-[#7C3AED]">
                              {ticket.orderReference}
                            </span>
                          </button>
                        )}
                        {ticket.businessName && (
                          <div>
                            Business:{' '}
                            <span className="font-semibold text-slate-900">
                              {ticket.businessName}
                            </span>
                          </div>
                        )}
                        {ticket.estimatedVolume && (
                          <div>
                            Est. Volume:{' '}
                            <span className="font-semibold text-slate-900">
                              {ticket.estimatedVolume}
                            </span>
                          </div>
                        )}
                        {ticket.targetCountries && (
                          <div>
                            Targets:{' '}
                            <span className="font-semibold text-slate-900">
                              {ticket.targetCountries}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Reply & Status Controls */}
                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`reply-${ticket.id}`}
                          className="text-[11px] font-bold text-slate-700 inline-flex items-center gap-1"
                        >
                          <MessageSquareReply className="w-3.5 h-3.5 text-[#7C3AED]" />
                          <span>Support Reply (visible to user)</span>
                        </label>
                        <select
                          aria-label="Ticket status"
                          value={draftStatus}
                          onChange={(e) =>
                            setStatusDrafts((prev) => ({
                              ...prev,
                              [ticket.id]: e.target.value as SupportTicket['status'],
                            }))
                          }
                          className="px-2.5 py-1.5 text-[11px] font-bold bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-[#7C3AED] cursor-pointer"
                        >
                          <option value="open">Open</option>
                          <option value="in_review">In Review</option>
                          <option value="resolved">Resolved</option>
                        </select>
                      </div>

                      <textarea
                        id={`reply-${ticket.id}`}
                        rows={2}
                        value={draftReply}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [ticket.id]: e.target.value }))
                        }
                        placeholder="Write a reply or resolution note for the customer..."
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED] resize-y"
                      />

                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => jumpToUserOrders(ticket.ownerId)}
                          className="text-[11px] font-bold text-slate-500 hover:text-[#7C3AED] cursor-pointer"
                        >
                          Inspect User Orders →
                        </button>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => void handleSaveTicket(ticket)}
                          className="min-h-[38px] px-4 py-1.5 text-xs font-bold text-white bg-[#7C3AED] hover:bg-purple-700 disabled:opacity-60 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{isSaving ? 'Saving...' : 'Save Update'}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: USERS + OWNER EMAIL INVITE LINKS */}
      {activeTab === 'users' && (
        <section className="space-y-3">
          {/* Owner-only: Invite Second Admin (Staff) by Email Address */}
          {isOwner && (
            <div className="bg-white border border-purple-200 rounded-2xl p-4 shadow-xs space-y-3">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#7C3AED]" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Invite Second Admin (Staff) by Email
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Enter their email to generate a private invite link where they create their own
                    password.
                  </p>
                </div>
              </div>

              <form onSubmit={(e) => void handleCreateInvite(e)} className="flex gap-2">
                <div className="relative flex-1 min-w-0">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="staff@twele.co"
                    className="w-full pl-9 pr-3 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isCreatingInvite}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>{isCreatingInvite ? 'Creating...' : 'Create Link'}</span>
                </button>
              </form>

              {latestInvite && (
                <div className="p-3 bg-purple-50 border border-purple-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-[#7C3AED]">
                      Invite Link Ready for {latestInvite.email}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyInviteLink(latestInvite)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#7C3AED] text-white font-bold cursor-pointer"
                    >
                      {copiedToken === latestInvite.token ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyInviteLink(latestInvite)}
                    className="w-full text-left font-mono text-[10px] text-slate-700 bg-white border border-purple-100 rounded-lg p-2 break-all cursor-pointer hover:border-purple-300"
                  >
                    {buildInviteUrl(latestInvite.token, latestInvite.email)}
                  </button>
                </div>
              )}

              {pendingInvites.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="text-[11px] font-bold text-slate-600">
                    Pending Staff Invites ({pendingInvites.length})
                  </div>
                  <div className="space-y-1.5">
                    {pendingInvites.map((inv) => (
                      <div
                        key={inv.token}
                        className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-100 rounded-xl"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {inv.email}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Expires{' '}
                            {new Date(inv.expiresAtMs).toLocaleDateString([], {
                              month: 'short',
                              day: 'numeric',
                            })}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => copyInviteLink(inv)}
                            className="px-2.5 py-1.5 rounded-lg bg-purple-100 hover:bg-purple-200 text-[#7C3AED] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            {copiedToken === inv.token ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedToken === inv.token ? 'Copied' : 'Copy'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyUid === inv.token}
                            onClick={() => void handleRevokeInvite(inv)}
                            aria-label={`Revoke invite for ${inv.email}`}
                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer disabled:opacity-60"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Search & Sort Row */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search by name, @username, or email..."
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-2xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED] shadow-xs"
              />
            </div>

            {isOwner && (
              <button
                type="button"
                onClick={() => setUserSort((prev) => (prev === 'newest' ? 'wallet' : 'newest'))}
                className={`min-h-[42px] px-3 py-2 rounded-2xl text-[11px] font-bold border shrink-0 cursor-pointer transition-colors ${
                  userSort === 'wallet'
                    ? 'bg-pink-50 border-pink-200 text-[#E11D74]'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {userSort === 'wallet' ? 'Sort: Wallet ↓' : 'Sort: Newest'}
              </button>
            )}
          </div>

          {isLoading ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
              Loading users...
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
              No matching user accounts found.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredUsers.map((u) => {
                const isAccountOwner =
                  u.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
                const isAccountStaff = !isAccountOwner && staffUidSet.has(u.uid);
                const roleLabel = isAccountOwner ? 'Owner' : isAccountStaff ? 'Staff' : 'User';
                const isExpanded = expandedUserUid === u.uid;
                const userOrdersCount = orderCountByUser.get(u.uid) || 0;
                const userTicketsCount = ticketCountByUser.get(u.uid) || 0;
                const matchingStaffRecord = isAccountStaff
                  ? staffRecords.find((s) => s.uid === u.uid)
                  : undefined;

                return (
                  <article
                    key={u.uid}
                    className={`bg-white border rounded-2xl shadow-xs overflow-hidden transition-colors ${
                      isExpanded ? 'border-purple-300' : 'border-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedUserUid((prev) => (prev === u.uid ? null : u.uid))
                      }
                      className="w-full p-4 text-left hover:bg-purple-50/40 transition-colors cursor-pointer flex items-start justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full overflow-hidden bg-gradient-to-br from-[#9333EA] to-[#6D28D9] text-white text-sm font-bold flex items-center justify-center shrink-0">
                          {u.photoURL ? (
                            <img
                              src={u.photoURL}
                              alt={u.displayName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span>{(u.displayName[0] || 'U').toUpperCase()}</span>
                          )}
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-bold text-slate-900 truncate">
                              {u.displayName}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0 ${
                                isAccountOwner
                                  ? 'bg-purple-100 text-[#7C3AED]'
                                  : isAccountStaff
                                    ? 'bg-pink-100 text-[#E11D74]'
                                    : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {roleLabel}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 truncate">
                            @{u.username} · {u.email}
                          </div>
                          <div className="text-[10px] text-slate-400 inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3 shrink-0" />
                            <span>
                              Joined{' '}
                              {new Date(u.createdAt).toLocaleDateString([], {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                              })}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isOwner && (
                          <div className="text-right">
                            <div className="text-sm font-extrabold font-mono text-slate-900 tabular-nums">
                              {formatNaira(u.balanceCents)}
                            </div>
                            <div className="text-[10px] text-slate-400">Wallet</div>
                          </div>
                        )}
                        <ChevronRight
                          className={`w-4 h-4 text-slate-300 transition-transform ${
                            isExpanded ? 'rotate-90 text-[#7C3AED]' : ''
                          }`}
                        />
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="px-4 pb-3.5 pt-2 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => jumpToUserOrders(u.uid)}
                          className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-purple-300 text-xs font-bold text-slate-700 hover:text-[#7C3AED] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          <span>Orders ({userOrdersCount})</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => jumpToUserTickets(u.uid)}
                          className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-purple-300 text-xs font-bold text-slate-700 hover:text-[#7C3AED] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Ticket className="w-3.5 h-3.5" />
                          <span>Tickets ({userTicketsCount})</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => copyText(u.email, `Copied ${u.email}`)}
                          className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-purple-300 text-xs font-bold text-slate-700 hover:text-[#7C3AED] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Email</span>
                        </button>

                        {isOwner && matchingStaffRecord && (
                          <button
                            type="button"
                            disabled={busyUid === u.uid}
                            onClick={() => void handleRemoveStaffRecord(matchingStaffRecord)}
                            className="ml-auto px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-60"
                          >
                            Remove Staff
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: ORDERS (Owner sees all details; Staff inspects delivery status without financial amounts) */}
      {activeTab === 'orders' && (
        <section className="space-y-3">
          {filteredOrderOwner && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 bg-purple-50 border border-purple-200 rounded-xl text-xs">
              <span className="text-slate-700 truncate">
                Showing orders for{' '}
                <span className="font-bold text-[#7C3AED]">{filteredOrderOwner.email}</span>
              </span>
              <button
                type="button"
                onClick={() => setOrderOwnerFilter(null)}
                className="inline-flex items-center gap-1 font-bold text-[#7C3AED] hover:text-purple-900 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            </div>
          )}

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="Search phone number, app, country, or order ID..."
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-2xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED] shadow-xs"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: `All (${orders.length})` },
                { id: 'active', label: 'Active' },
                { id: 'completed', label: 'Completed' },
                { id: 'refunded', label: 'Refunded' },
              ] as Array<{ id: OrderFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setOrderFilter(f.id)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                  orderFilter === f.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {isLoading ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
              Loading orders...
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
              No matching orders found.
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 shadow-xs overflow-hidden">
              {filteredOrders.map((ord) => {
                const owner = usersById.get(ord.ownerId);
                return (
                  <div
                    key={ord.id}
                    className="p-3.5 hover:bg-purple-50/30 transition-colors flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => copyText(ord.address, `Copied ${ord.address}`)}
                          className="text-xs font-bold font-mono text-slate-900 hover:text-[#7C3AED] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>{ord.address}</span>
                          <Copy className="w-3 h-3 text-slate-400" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setOrderFilter(ord.status)}
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold capitalize cursor-pointer ${
                            ord.status === 'completed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : ord.status === 'refunded'
                                ? 'bg-slate-100 text-slate-600'
                                : 'bg-purple-100 text-[#7C3AED]'
                          }`}
                        >
                          {ord.status}
                        </button>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {ord.platformName} · {ord.region} ·{' '}
                        {ord.rentalMode === 'rental_30d' ? '30-Day Rental' : 'One-Time SMS'}
                      </div>
                      <button
                        type="button"
                        onClick={() => jumpToUser(owner)}
                        className="text-[10px] text-slate-500 hover:text-[#7C3AED] truncate block cursor-pointer"
                      >
                        {owner ? `${owner.displayName} (@${owner.username})` : ord.ownerId} ·{' '}
                        {new Date(ord.createdAt).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </button>
                    </div>

                    <div className="text-right shrink-0 space-y-1">
                      {isOwner && (
                        <div className="text-xs font-extrabold font-mono text-slate-900 tabular-nums">
                          {formatNaira(ord.costCents)}
                        </div>
                      )}
                      <div>
                        <button
                          type="button"
                          onClick={() => copyText(ord.id, `Copied Order ID ${ord.id}`)}
                          className="text-[10px] font-mono text-slate-400 hover:text-[#7C3AED] cursor-pointer"
                        >
                          {ord.id}
                        </button>
                      </div>
                      {ord.status === 'active' && (
                        <button
                          type="button"
                          disabled={resolvingOrderId === ord.id}
                          onClick={() => void handleResolveOrder(ord)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{resolvingOrderId === ord.id ? 'Saving...' : 'Mark Resolved'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 4: PRICING & TEAM (Owner ONLY) */}
      {isOwner && activeTab === 'pricing' && (
        <section className="space-y-4">
          {/* Global Pricing & Markup Form */}
          <form
            onSubmit={(e) => void handleSavePricingForm(e)}
            className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-4"
          >
            <div className="flex items-center gap-2">
              <Coins className="w-4 h-4 text-[#E11D74]" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Global NGN Pricing & Profit Markup
                </h2>
                <p className="text-[11px] text-slate-500">
                  Owner-only configuration synced live via Firestore to all customers.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="admin-rate-ngn"
                  className="text-[11px] font-bold text-slate-700"
                >
                  USD → NGN Rate (₦)
                </label>
                <input
                  id="admin-rate-ngn"
                  type="number"
                  min={100}
                  max={10000}
                  required
                  value={exchangeRateNgn}
                  onChange={(e) => setExchangeRateNgn(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED]"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="admin-markup-ngn"
                  className="text-[11px] font-bold text-slate-700"
                >
                  Flat Profit Markup (₦)
                </label>
                <input
                  id="admin-markup-ngn"
                  type="number"
                  min={0}
                  max={50000}
                  required
                  value={markupNgn}
                  onChange={(e) => setMarkupNgn(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED]"
                />
              </div>
            </div>

            <div className="p-3 bg-purple-50/70 border border-purple-100 rounded-xl text-xs text-slate-700 flex items-center justify-between gap-2">
              <span>Example $0.40 SMS number retail price:</span>
              <span className="font-mono font-extrabold text-[#7C3AED]">
                ₦{sampleSmsNgn.toLocaleString()}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="admin-bank-name"
                  className="text-[11px] font-bold text-slate-700"
                >
                  Default Funding Bank
                </label>
                <select
                  id="admin-bank-name"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value as PlatformSettings['bankName'])}
                  className="w-full px-3 py-2.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED] cursor-pointer"
                >
                  <option value="Moniepoint">Moniepoint</option>
                  <option value="Wema Bank">Wema Bank</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="admin-sms-provider"
                  className="text-[11px] font-bold text-slate-700"
                >
                  Preferred SMS Provider
                </label>
                <select
                  id="admin-sms-provider"
                  value={smsProvider}
                  onChange={(e) =>
                    setSmsProvider(e.target.value as PlatformSettings['smsProvider'])
                  }
                  className="w-full px-3 py-2.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED] cursor-pointer"
                >
                  <option value="smspool">SMSPool</option>
                  <option value="5sim">5sim.net</option>
                  <option value="sms-activate">SMS-Activate</option>
                  <option value="daisysms">DaisySMS</option>
                </select>
              </div>
            </div>

            {(pricingSavedAt || platformSettings.updatedAt) && (
              <div className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Synced live via Firestore · Last updated{' '}
                  {new Date(pricingSavedAt || platformSettings.updatedAt || '').toLocaleString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSavingPricing}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{isSavingPricing ? 'Saving...' : 'Save Global Settings'}</span>
            </button>
          </form>

          {/* Live SMS Provider Server Status */}
          <button
            type="button"
            onClick={() => void loadData()}
            className="w-full text-left bg-white border border-slate-200 hover:border-purple-300 rounded-2xl p-4 shadow-xs space-y-2 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-[#7C3AED]" />
                <h2 className="text-sm font-bold text-slate-900">SMS Provider Gateway</h2>
              </div>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                  smsStatus?.configured
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {smsStatus?.configured ? `Live · ${smsStatus.provider}` : 'Preview Mode'}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {smsStatus?.configured
                ? `Connected to ${smsStatus.provider}. Number purchases and 5-second OTP polling are running live through your server.`
                : 'Running in preview mode because SMS_API_KEY is not yet configured. Add SMS_PROVIDER and SMS_API_KEY in your app Secrets to switch to live numbers.'}
            </p>
          </button>

          {/* Owner & Active Staff Team List */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#7C3AED]" />
                <h2 className="text-sm font-bold text-slate-900">Owner & Staff Team</h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('users')}
                className="text-[11px] font-bold text-[#7C3AED] hover:text-purple-900 cursor-pointer"
              >
                + Invite by Email
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              <div className="py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">
                    {BOOTSTRAP_ADMIN_EMAIL}
                  </div>
                  <div className="text-[10px] text-slate-500">Owner · Full Access</div>
                </div>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-100 text-[#7C3AED] shrink-0">
                  Owner
                </span>
              </div>

              {staffRecords.length === 0 ? (
                <div className="py-3 text-xs text-slate-500">
                  No Staff Admins active yet. Tap{' '}
                  <button
                    type="button"
                    onClick={() => setActiveTab('users')}
                    className="font-bold text-[#7C3AED] hover:underline cursor-pointer"
                  >
                    + Invite by Email
                  </button>{' '}
                  to create a Staff invite link.
                </div>
              ) : (
                staffRecords.map((staff) => (
                  <div key={staff.uid} className="py-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setUserSearch(staff.email);
                        setExpandedUserUid(staff.uid);
                        setActiveTab('users');
                      }}
                      className="min-w-0 text-left cursor-pointer"
                    >
                      <div className="text-xs font-bold text-slate-900 hover:text-[#7C3AED] truncate">
                        {staff.email}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        Staff · Joined{' '}
                        {new Date(staff.createdAt).toLocaleDateString([], {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={busyUid === staff.uid}
                      onClick={() => void handleRemoveStaffRecord(staff)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 cursor-pointer shrink-0 disabled:opacity-60"
                    >
                      Remove Staff
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
