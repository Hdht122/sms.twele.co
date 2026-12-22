import express from 'express';
import http from 'node:http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import dotenv from 'dotenv';
import {
  attachCryptoDepositDetails,
  attachSocialExternalOrderAdmin,
  claimUserRewardTierAtomicallyAdmin,
  clearChannelMessagesAdmin,
  completeOrderAdmin,
  completeServiceOrder,
  completeStaffInviteAdmin,
  createCustomAuthTokenAdmin,
  createOwnerPayoutRequestAdmin,
  createPendingCryptoTransaction,
  createPendingPaystackTransaction,
  createStaffInviteAdmin,
  createUserSupportTicketAdmin,
  deductWalletBalanceAdmin,
  deleteChannelAndMessagesAdmin,
  deleteUserSupportTicketAdmin,
  deleteVerificationMessageAdmin,
  ensureUserProfileAdmin,
  findAuthUserByEmailAdmin,
  findAuthUserByUidAdmin,
  getAdminActionLogsData,
  getAdminDb,
  getAdminOrdersData,
  getAdminOverviewData,
  getAdminPaymentsData,
  getAdminTicketsData,
  getAdminUsersData,
  getCryptoTransactionByOrderId,
  getOwnerProfitDashboardAdmin,
  getPlatformPricingAdmin,
  getServiceOrderByIdAdmin,
  getStoredMoniepointAccount,
  getUserRewardTierSummaryAdmin,
  getUserRoleAdmin,
  getUserWorkspaceAdmin,
  getVerifiedStaffUidsAdmin,
  holdWalletForServiceOrder,
  isAdminFirestoreConfigured,
  markCryptoTransactionFailed,
  markPaystackTransactionFailed,
  markStaffEmailCodeVerifiedAdmin,
  markUserEmailVerifiedAdmin,
  provisionVirtualChannelAdmin,
  recordAdminActionLog,
  recordOwnerPaystackPayoutAdmin,
  recordVerificationMessageAdmin,
  refundFailedServiceOrder,
  refundOrderAndChannelAdmin,
  removeStaffAccountAdmin,
  renewRentedChannelAdmin,
  resolveAdminReplySignature,
  resolveOrderAdmin,
  revokeStaffInviteAdmin,
  saveMoniepointVirtualAccount,
  savePlatformPricingAdmin,
  settleCryptoTransactionAtomically,
  settleMonnifyDepositAtomically,
  settlePaystackTransactionAtomically,
  updateOwnerPayoutStatusByReferenceAdmin,
  updateSupportTicketAdmin,
  updateUserProfileAdmin,
  updateVoiceRoutingAdmin,
  verifyAdminIdToken,
  type VerifiedAdminToken,
} from './server/firebaseAdmin.ts';
import {
  createWebAuthnAuthenticationOptions,
  createWebAuthnRegistrationOptions,
  deleteUserPasskeyAdmin,
  listUserPublicPasskeysAdmin,
  verifyAndSaveWebAuthnRegistration,
  verifyWebAuthnAuthentication,
} from './server/webauthn.ts';
import {
  dismissProviderLowFundsAlert,
  getLiveGatewayBalancesForOwner,
  getProviderHealthSnapshot,
  getProviderLowFundsAlerts,
  getPublicServicesOperationalStatus,
  isLowFundsProviderError,
  recordProviderFailure,
  recordProviderLowFundsIncident,
  recordProviderSuccess,
  redactProviderNamesForStaff,
  runProviderHealthChecks,
  startProviderHealthMonitor,
} from './server/providerHealth.ts';
import {
  PRIMARY_REFUND_REASONS,
  RefundValidationError,
  approveRefundRequestOwnerOnly,
  checkDisputeProviderStatusAdmin,
  createCustomerDisputeAdmin,
  getStaffActivityLogsOwnerOnly,
  issueStrictWalletRefund,
  listDisputesAdmin,
  listRefundRequestsOwnerOnly,
  markDisputeResolvedAdmin,
  recordSensitiveStaffActivity,
  rejectDisputeAdmin,
  rejectRefundRequestOwnerOnly,
  submitRefundRequestAdmin,
  type DisputeServiceType,
} from './server/opsSecurity.ts';
import {
  clearUserSessionActivity,
  resetUserSessionActivity,
  verifyAndTouchSessionActivity,
} from './server/sessionTimeout.ts';
import {
  getEmailOtpConfigStatus,
  issueAndSendEmailOtp,
  verifyEmailOtpCode,
} from './server/emailOtp.ts';
import {
  getEsimAccessBalance,
  getEsimAccessConfigStatus,
  listEsimAccessPackages,
  orderEsimAccessPackage,
  runEsimAccessDiagnostic,
} from './server/esimAccess.ts';
import {
  OWNER_EMAIL,
  beginOwnerTotpSetup,
  confirmOwnerTotpSetup,
  confirmPasswordResetWithOtp,
  getOwnerTotpEnrolledByEmail,
  getOwnerTotpStatus,
  getThreeTierEmailConfig,
  isOwnerEmail,
  isValidEmailAddress,
  issuePasswordResetOtp,
  issueTierEmailOtp,
  resolveEmailTier,
  sendServicePurchaseNotificationEmail,
  sendStaffInviteEmail,
  sendStaffLoginNotificationEmail,
  sendStaffWelcomeEmail,
  verifyOwnerTotpOrBackup,
  verifyTierEmailOtp,
} from './server/threeTierAuth.ts';
import {
  CRYPTO_MAX_DEPOSIT_USD,
  CRYPTO_MIN_DEPOSIT_USD,
  buildCryptoOrderId,
  createNowPaymentsDirectPayment,
  getCryptoConfigStatus,
  getNowPaymentsPaymentStatus,
  getUsdToNgnRate,
  isValidCryptoOrderId,
  normalizeAllowedCryptoPayCurrency,
  verifyNowPaymentsPayment,
  verifyNowPaymentsSignature,
} from './server/cryptoPayments.ts';
import {
  createMoniepointReservedAccount,
  getMonnifyConfigStatus,
  isTweleMoniepointAccountRef,
  isValidMonnifyTransactionRef,
  verifyMonnifyTransaction,
  verifyMonnifyWebhookSignature,
} from './server/monnify.ts';
import {
  OWNER_PAYOUT_MAX_NGN,
  OWNER_PAYOUT_MIN_NGN,
  PAYSTACK_GH_MAX_GHS,
  PAYSTACK_GH_MIN_GHS,
  PAYSTACK_MAX_DEPOSIT_NAIRA,
  PAYSTACK_MIN_DEPOSIT_NAIRA,
  buildOwnerPayoutReference,
  buildPaystackMomoReference,
  buildPaystackReference,
  checkPaystackTransactionStatus,
  computePaystackTransferFeeKobo,
  createPaystackTransferRecipient,
  getGhsToNgnRate,
  getPaystackConfigStatus,
  initializePaystackDirectBankTransfer,
  initializePaystackGhanaMomo,
  initializePaystackTransaction,
  initiatePaystackTransfer,
  isValidPaystackReference,
  listPaystackNigerianBanks,
  resolvePaystackBankAccount,
  verifyPaystackSignature,
  verifyPaystackTransaction,
  type PaystackChannel,
} from './server/paystack.ts';
import {
  cancelLiveOrder,
  checkLiveOrderStatus,
  finishLiveOrder,
  getLiveSmsProviderBalance,
  getSmsProviderConfig,
  orderLiveNumber,
  type LiveSmsProvider,
} from './server/smsProvider.ts';
import {
  buildClubkonnectRequestId,
  ClubkonnectApiError,
  CLUBKONNECT_BETTING_COMPANIES,
  CLUBKONNECT_CABLE_PACKAGES,
  CLUBKONNECT_DISCOS,
  executeClubkonnectPurchase,
  fetchClubkonnectDataPlans,
  getClubkonnectConfigStatus,
  getClubkonnectWalletBalance,
  normalizeNigerianPhone,
  verifyClubkonnectAccount,
  type ClubkonnectBillMode,
} from './server/clubkonnect.ts';
import {
  executeReloadlyOrder,
  getReloadlyConfigStatus,
} from './server/reloadly.ts';
import {
  calculateSocialOrderPricingKobo,
  checkSocialOrderStatus,
  clearSocialCatalogCache,
  fetchSocialServicesCatalog,
  getSocialGatewayConfigStatus,
  placeSocialBoostOrder,
  sanitizeSocialTargetLink,
  toPublicSocialServices,
  type SocialPlatformId,
} from './server/smmGateway.ts';

dotenv.config();

interface Channel {
  id: string;
  type: 'sms' | 'email' | 'webhook';
  address: string;
  normalizedAddress: string;
  label: string;
  region: string;
  createdAt: string;
}

interface VerificationMessage {
  id: string;
  channelId: string;
  channelType: 'sms' | 'email' | 'webhook';
  to: string;
  from: string;
  subject: string | null;
  body: string;
  extractedCode: string | null;
  extractedLink: string | null;
  codePattern: string | null;
  receivedAt: string;
  expiresAt: string;
  rawHeaders: Record<string, string>;
  rawPayload: string;
}

interface UsernameRecord {
  email: string;
  uid: string;
  updatedAt: string;
}

interface StoreState {
  channels: Channel[];
  messages: VerificationMessage[];
  usernames: Record<string, UsernameRecord>;
  liveOrderOwners: Record<string, string>;
}

const PORT =
  process.env.NODE_ENV === 'production' ? Number(process.env.PORT || 3000) : 3000;
const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_FILE = path.join(DATA_DIR, 'verify-relay-store.json');

const verifiedTokenCache = new Map<
  string,
  VerifiedAdminToken & { expiresAt: number }
>();

async function verifyFirebaseBearerToken(
  req: express.Request
): Promise<VerifiedAdminToken | null> {
  const header = String(req.headers.authorization || '').trim();
  if (!header.startsWith('Bearer ')) return null;
  const idToken = header.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) return null;

  const cacheKey = crypto.createHash('sha256').update(idToken).digest('hex');
  const cached = verifiedTokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      uid: cached.uid,
      email: cached.email,
      name: cached.name,
      emailVerified: cached.emailVerified,
      role: cached.role,
      totpVerified: cached.totpVerified,
      otpVerified: cached.otpVerified,
      webauthnVerified: cached.webauthnVerified,
      authTimeSec: cached.authTimeSec,
    };
  }

  const verified = await verifyAdminIdToken(idToken);
  if (!verified) return null;

  verifiedTokenCache.set(cacheKey, { ...verified, expiresAt: Date.now() + 60_000 });
  if (verifiedTokenCache.size > 500) {
    verifiedTokenCache.clear();
  }
  return verified;
}

async function verifyOwner(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): Promise<void> {
  const authUser = await verifyFirebaseBearerToken(req);
  if (!authUser || !authUser.email) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!isOwnerEmail(authUser.email)) {
    res.status(403).json({ error: 'Forbidden: Owner privileges required.' });
    return;
  }

  const idleCheck = verifyAndTouchSessionActivity({
    uid: authUser.uid,
    role: 'owner',
    authTimeSec: authUser.authTimeSec,
  });
  if (idleCheck.expired) {
    res.status(401).json({
      code: 'SESSION_IDLE_TIMEOUT',
      error: idleCheck.message || 'Owner session expired due to inactivity. Please sign in again.',
    });
    return;
  }

  if (isAdminFirestoreConfigured()) {
    const passkeyAuthorized = authUser.webauthnVerified && authUser.role === 'owner';
    if (!passkeyAuthorized) {
      const totpStatus = await getOwnerTotpStatus(authUser.uid);
      if (!totpStatus.totpEnabled || !authUser.totpVerified || authUser.role !== 'owner') {
        res.status(403).json({
          code: 'OWNER_TOTP_REQUIRED',
          error: 'Owner Authenticator (TOTP) verification is required for this action.',
        });
        return;
      }
    }
  } else if (!authUser.emailVerified) {
    res.status(403).json({ error: 'Owner email verification required.' });
    return;
  }

  res.locals.ownerUser = authUser;
  next();
}

async function verifyAdmin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): Promise<void> {
  const authUser = await verifyFirebaseBearerToken(req);
  if (!authUser || !authUser.email) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const resolvedRole = await getUserRoleAdmin(authUser.uid, authUser.email);
  if (resolvedRole !== 'owner' && resolvedRole !== 'staff') {
    res.status(403).json({ error: 'Forbidden: Admin access required.' });
    return;
  }

  const idleCheck = verifyAndTouchSessionActivity({
    uid: authUser.uid,
    role: resolvedRole,
    authTimeSec: authUser.authTimeSec,
  });
  if (idleCheck.expired) {
    res.status(401).json({
      code: 'SESSION_IDLE_TIMEOUT',
      error: idleCheck.message || 'Session expired due to inactivity. Please sign in again.',
    });
    return;
  }

  if (resolvedRole === 'owner') {
    if (isAdminFirestoreConfigured()) {
      const passkeyAuthorized = authUser.webauthnVerified && authUser.role === 'owner';
      if (!passkeyAuthorized) {
        const totpStatus = await getOwnerTotpStatus(authUser.uid);
        if (!totpStatus.totpEnabled || !authUser.totpVerified || authUser.role !== 'owner') {
          res.status(403).json({
            code: 'OWNER_TOTP_REQUIRED',
            error: 'Owner Authenticator (TOTP) verification is required.',
          });
          return;
        }
      }
    }
  } else if (resolvedRole === 'staff') {
    if (
      isAdminFirestoreConfigured() &&
      !authUser.otpVerified &&
      !authUser.webauthnVerified &&
      !authUser.emailVerified
    ) {
      res.status(403).json({
        code: 'STAFF_OTP_REQUIRED',
        error: 'Staff 5-digit email OTP verification is required.',
      });
      return;
    }
  }

  res.locals.adminUser = authUser;
  res.locals.adminRole = resolvedRole;
  next();
}

function resolvePublicAppBaseUrl(req: express.Request): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fall back to request host
    }
  }
  const proto = req.protocol === 'https' ? 'https' : 'http';
  const host = req.get('host') || 'sms.twele.co';
  return `${proto}://${host}`;
}

function normalizeAddress(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (trimmed.includes('@')) {
    return trimmed;
  }
  const digits = trimmed.replace(/[^0-9a-z]/g, '');
  return digits || trimmed;
}

function extractVerificationData(
  body: string,
  subject?: string | null,
  explicitCode?: string | null
): {
  extractedCode: string | null;
  extractedLink: string | null;
  codePattern: string | null;
} {
  const combined = [subject || '', body || ''].filter(Boolean).join('\n');

  const linkMatch = combined.match(/https?:\/\/[^\s<>"')]+/i);
  const extractedLink = linkMatch ? linkMatch[0] : null;

  if (explicitCode && explicitCode.trim()) {
    return {
      extractedCode: explicitCode.trim(),
      extractedLink,
      codePattern: 'Explicit OTP Field',
    };
  }

  // 1. Prefixed codes like G-482910 or VER-9182
  const prefixedMatch = combined.match(/\b([A-Z]{1,4}-\d{4,8})\b/);
  if (prefixedMatch) {
    return {
      extractedCode: prefixedMatch[1],
      extractedLink,
      codePattern: 'Prefixed Verification Code',
    };
  }

  // 2. Keyword-anchored numeric/spaced codes (e.g. "code is 482 910", "OTP: 739204")
  const keywordNumeric = combined.match(
    /(?:verification\s*code|security\s*code|auth(?:entication)?\s*code|passcode|one[- ]time\s*(?:password|code)|otp|pin|code)\s*(?:is|:|=|-|\s)\s*(\d{3}[-\s]?\d{3}|\d{4,8})\b/i
  );
  if (keywordNumeric) {
    const clean = keywordNumeric[1].replace(/[-\s]/g, '');
    return {
      extractedCode: clean,
      extractedLink,
      codePattern: `${clean.length}-digit OTP`,
    };
  }

  // 3. Keyword-anchored alphanumeric codes (e.g. "token: X9K2-M4P1")
  const keywordAlpha = combined.match(
    /(?:verification\s*code|code|token|otp|key)\s*(?:is|:|=)\s*([A-Z0-9]{4,6}-[A-Z0-9]{4,6}|[A-Z0-9]{6,10})\b/i
  );
  if (keywordAlpha && /\d/.test(keywordAlpha[1])) {
    return {
      extractedCode: keywordAlpha[1],
      extractedLink,
      codePattern: 'Alphanumeric Code',
    };
  }

  // 4. Standalone 6-digit numeric code (prioritize 6 digits over years/amounts)
  const sixDigitMatch = combined.match(/(?:^|[\s:(])(\d{6})(?:$|[\s.,)!?])/);
  if (sixDigitMatch) {
    return {
      extractedCode: sixDigitMatch[1],
      extractedLink,
      codePattern: '6-digit OTP',
    };
  }

  // 5. Standalone 4, 5, 7, or 8 digit numeric code
  const numericMatches = combined.match(/\b\d{4,8}\b/g);
  if (numericMatches && numericMatches.length > 0) {
    const nonYear = numericMatches.find((n) => !/^20[2-3]\d$/.test(n)) || numericMatches[0];
    return {
      extractedCode: nonYear,
      extractedLink,
      codePattern: `${nonYear.length}-digit OTP`,
    };
  }

  return {
    extractedCode: null,
    extractedLink,
    codePattern: extractedLink ? 'Verification Link' : null,
  };
}

function buildInitialState(): StoreState {
  const now = Date.now();
  const minutesAgo = (mins: number) => new Date(now - mins * 60_000).toISOString();
  const minutesFrom = (baseMinsAgo: number, ttlMins = 10) =>
    new Date(now - baseMinsAgo * 60_000 + ttlMins * 60_000).toISOString();

  const channels: Channel[] = [
    {
      id: 'ch_us_sms_1',
      type: 'sms',
      address: '+1 (415) 890-4102',
      normalizedAddress: '14158904102',
      label: 'US West Virtual SMS',
      region: 'US',
      createdAt: minutesAgo(1440),
    },
    {
      id: 'ch_uk_sms_1',
      type: 'sms',
      address: '+44 7700 900412',
      normalizedAddress: '447700900412',
      label: 'UK London Virtual SMS',
      region: 'UK',
      createdAt: minutesAgo(1440),
    },
    {
      id: 'ch_de_sms_1',
      type: 'sms',
      address: '+49 1512 394810',
      normalizedAddress: '491512394810',
      label: 'DE Frankfurt Virtual SMS',
      region: 'DE',
      createdAt: minutesAgo(1440),
    },
    {
      id: 'ch_email_1',
      type: 'email',
      address: 'verify-alpha@sms.twele.co',
      normalizedAddress: 'verify-alpha@sms.twele.co',
      label: 'Staging Auth Email',
      region: 'Global',
      createdAt: minutesAgo(1440),
    },
    {
      id: 'ch_webhook_1',
      type: 'webhook',
      address: 'wh_staging_auth_01',
      normalizedAddress: 'wh_staging_auth_01',
      label: 'QA Webhook Sink',
      region: 'Global',
      createdAt: minutesAgo(1440),
    },
  ];

  const seedRawMessages = [
    {
      id: 'msg_seed_1',
      channelId: 'ch_us_sms_1',
      channelType: 'sms' as const,
      to: '+1 (415) 890-4102',
      from: 'Cloudflare',
      subject: null,
      body: 'Cloudflare: Your verification code is 482910. This code expires in 10 minutes. Do not share it with anyone.',
      minsAgo: 1,
    },
    {
      id: 'msg_seed_2',
      channelId: 'ch_us_sms_1',
      channelType: 'sms' as const,
      to: '+1 (415) 890-4102',
      from: 'Stripe',
      subject: null,
      body: 'Use 739-204 as your Stripe security code to authorize payout settings.',
      minsAgo: 6,
    },
    {
      id: 'msg_seed_3',
      channelId: 'ch_uk_sms_1',
      channelType: 'sms' as const,
      to: '+44 7700 900412',
      from: 'GitHub',
      subject: null,
      body: 'GitHub authentication code: 910482. Valid for 15 minutes for device verification.',
      minsAgo: 3,
    },
    {
      id: 'msg_seed_4',
      channelId: 'ch_email_1',
      channelType: 'email' as const,
      to: 'verify-alpha@sms.twele.co',
      from: 'no-reply@accounts.linear.app',
      subject: 'Your Linear login verification code',
      body: 'Enter verification code G-618402 or open https://linear.app/verify?token=ln_98f2a10c to complete sign-in.',
      minsAgo: 2,
    },
    {
      id: 'msg_seed_5',
      channelId: 'ch_de_sms_1',
      channelType: 'sms' as const,
      to: '+49 1512 394810',
      from: 'Auth0',
      subject: null,
      body: 'Your one-time passcode is 552019. Enter it on the verification screen to continue.',
      minsAgo: 9,
    },
    {
      id: 'msg_seed_6',
      channelId: 'ch_webhook_1',
      channelType: 'webhook' as const,
      to: 'wh_staging_auth_01',
      from: 'qa-e2e-runner',
      subject: 'CI Password Reset OTP',
      body: '{"event":"otp.dispatched","user":"test_runner","otp":"884129","message":"Your verification code is 884129"}',
      minsAgo: 4,
    },
  ];

  const messages: VerificationMessage[] = seedRawMessages.map((item) => {
    const parsed = extractVerificationData(item.body, item.subject);
    return {
      id: item.id,
      channelId: item.channelId,
      channelType: item.channelType,
      to: item.to,
      from: item.from,
      subject: item.subject,
      body: item.body,
      extractedCode: parsed.extractedCode,
      extractedLink: parsed.extractedLink,
      codePattern: parsed.codePattern,
      receivedAt: minutesAgo(item.minsAgo),
      expiresAt: minutesFrom(item.minsAgo, 10),
      rawHeaders: {
        'content-type': item.channelType === 'webhook' ? 'application/json' : 'text/plain',
        'x-relay-channel': item.channelId,
      },
      rawPayload: JSON.stringify(
        {
          to: item.to,
          from: item.from,
          ...(item.subject ? { subject: item.subject } : {}),
          body: item.body,
        },
        null,
        2
      ),
    };
  });

  return { channels, messages, usernames: {}, liveOrderOwners: {} };
}

function loadStore(): StoreState {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoreState>;
      if (Array.isArray(parsed.channels) && Array.isArray(parsed.messages)) {
        return {
          channels: parsed.channels,
          messages: parsed.messages,
          usernames:
            parsed.usernames && typeof parsed.usernames === 'object' ? parsed.usernames : {},
          liveOrderOwners:
            parsed.liveOrderOwners && typeof parsed.liveOrderOwners === 'object'
              ? parsed.liveOrderOwners
              : {},
        };
      }
    }
  } catch {
    // Fallback to initial seed state if store is missing or unreadable
  }
  const initial = buildInitialState();
  saveStore(initial);
  return initial;
}

function saveStore(state: StoreState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch {
    // Ignore write failures in read-only environments
  }
}

const store: StoreState = loadStore();
const sseClients = new Set<express.Response>();

function broadcastEvent(event: string, payload: unknown): void {
  const serialized = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(serialized);
    } catch {
      sseClients.delete(client);
    }
  }
}

function generateVirtualAddress(type: 'sms' | 'email' | 'webhook', region: string, customAlias?: string): {
  address: string;
  label: string;
} {
  const randDigits = (count: number) =>
    Array.from({ length: count }, () => Math.floor(Math.random() * 10)).join('');

  if (type === 'email') {
    const cleanAlias = customAlias
      ? customAlias.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '')
      : `verify-${crypto.randomBytes(3).toString('hex')}`;
    const address = cleanAlias.includes('@')
      ? cleanAlias
      : `${cleanAlias || `verify-${randDigits(4)}`}@sms.twele.co`;
    return { address, label: customAlias ? `Email · ${customAlias}` : 'Disposable Email Inbox' };
  }

  if (type === 'webhook') {
    const cleanId = customAlias
      ? customAlias.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_')
      : `wh_${crypto.randomBytes(4).toString('hex')}`;
    return { address: cleanId, label: customAlias ? `Webhook · ${customAlias}` : 'Custom Webhook Sink' };
  }

  switch (region) {
    case 'UK':
      return {
        address: `+44 7700 9${randDigits(5)}`,
        label: 'UK Mobile Virtual SMS',
      };
    case 'DE':
      return {
        address: `+49 1512 ${randDigits(6)}`,
        label: 'DE Frankfurt Virtual SMS',
      };
    case 'CA':
      return {
        address: `+1 (647) 555-${randDigits(4)}`,
        label: 'CA Toronto Virtual SMS',
      };
    case 'SG':
      return {
        address: `+65 8123 ${randDigits(4)}`,
        label: 'SG Singapore Virtual SMS',
      };
    default:
      return {
        address: `+1 (415) ${200 + Math.floor(Math.random() * 799)}-${randDigits(4)}`,
        label: 'US Virtual SMS',
      };
  }
}

function findMatchingChannel(toRaw: string | undefined, channelParam?: string): Channel | undefined {
  if (channelParam) {
    const byId = store.channels.find(
      (c) => c.id === channelParam || c.normalizedAddress === normalizeAddress(channelParam)
    );
    if (byId) return byId;
  }

  if (toRaw && toRaw.trim()) {
    const norm = normalizeAddress(toRaw);
    const exact = store.channels.find(
      (c) =>
        c.id === toRaw.trim() ||
        c.address.toLowerCase() === toRaw.trim().toLowerCase() ||
        c.normalizedAddress === norm
    );
    if (exact) return exact;
  }

  return store.channels[0];
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);

  // Paystack Webhook — MUST read RAW request body BEFORE express.json() for HMAC SHA512 verification
  app.post(
    '/api/webhook/paystack',
    express.raw({ type: '*/*', limit: '1mb' }),
    async (req, res) => {
      const rawBody = Buffer.isBuffer(req.body) ? req.body : undefined;
      const sigHeader = req.headers['x-paystack-signature'];
      const receivedSignature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;

      if (!verifyPaystackSignature(rawBody, receivedSignature)) {
        console.error(
          '[Paystack Webhook] Rejected request: missing or invalid x-paystack-signature.'
        );
        res.status(401).json({ error: 'Invalid Paystack signature.' });
        return;
      }

      let payload: {
        event?: string;
        data?: {
          reference?: string;
          transfer_code?: string;
          status?: string;
          amount?: number;
          reason?: string;
          failures?: unknown;
        };
      };

      try {
        payload = JSON.parse(rawBody!.toString('utf8')) as typeof payload;
      } catch (err) {
        console.error('[Paystack Webhook] Invalid JSON payload:', err);
        res.status(400).json({ error: 'Invalid JSON payload.' });
        return;
      }

      const eventType = String(payload.event || '').trim();

      // Handle Paystack Transfer Webhooks (Owner Bank Withdrawals)
      if (
        eventType === 'transfer.success' ||
        eventType === 'transfer.failed' ||
        eventType === 'transfer.reversed'
      ) {
        const transferRef = String(payload.data?.reference || '').trim();
        const transferCode = String(payload.data?.transfer_code || '').trim();
        const mappedStatus: 'successful' | 'failed' | 'reversed' =
          eventType === 'transfer.success'
            ? 'successful'
            : eventType === 'transfer.reversed'
              ? 'reversed'
              : 'failed';
        const failureReason =
          typeof payload.data?.reason === 'string' && payload.data.reason.trim()
            ? payload.data.reason.trim()
            : undefined;

        try {
          const result = await updateOwnerPayoutStatusByReferenceAdmin({
            reference: transferRef,
            transferCode,
            status: mappedStatus,
            failureReason,
          });
          console.log(
            `[Paystack Webhook] Processed ${eventType} for ref="${transferRef || transferCode}" (updated=${result.updated}, status=${result.status}).`
          );
          res.status(200).json({
            ok: true,
            event: eventType,
            updated: result.updated,
            status: result.status,
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.error(`[Paystack Webhook] Transfer event error (${eventType}):`, message);
          res.status(500).json({ error: 'Unable to update transfer status.' });
        }
        return;
      }

      if (eventType !== 'charge.success') {
        console.log(`[Paystack Webhook] Ignored event: ${eventType || 'unknown'}`);
        res.status(200).json({ ok: true, ignored: true });
        return;
      }

      const reference = String(payload.data?.reference || '').trim();
      if (!isValidPaystackReference(reference)) {
        console.error(`[Paystack Webhook] Invalid or missing reference in payload: "${reference}"`);
        res.status(200).json({ ok: true, ignored: true, reason: 'invalid_reference' });
        return;
      }

      try {
        const verified = await verifyPaystackTransaction(reference);

        const settlement = await settlePaystackTransactionAtomically({
          reference: verified.reference,
          paystackTransactionId: verified.id,
          verifiedCurrency: verified.currency,
          verifiedAmountSubunit: verified.amountSubunit,
          verifiedAmountMajor: verified.amountMajor,
          verifiedRequestedAmountSubunit: verified.requestedAmountSubunit,
          channel: verified.channel,
          paidAt: verified.paidAt,
          customerEmail: verified.customerEmail,
          metadataUserId: verified.metadataUserId,
        });

        if (settlement.status === 'not_found') {
          console.warn(
            `[Paystack Webhook] No pending Firestore transaction found for reference ${reference}. Ignored.`
          );
          res.status(200).json({ ok: true, ignored: true, reason: 'reference_not_found' });
          return;
        }

        if (settlement.status === 'already_credited') {
          console.log(
            `[Paystack Webhook] Reference ${reference} already marked success for user ${settlement.userId}. Skipped duplicate credit.`
          );
          res.status(200).json({ ok: true, alreadyProcessed: true, reference });
          return;
        }

        if (settlement.status === 'amount_mismatch') {
          console.error(
            `[Paystack Webhook] AMOUNT MISMATCH for ${reference}: expected ${settlement.currency} ${settlement.expectedAmount}, Paystack charged ${settlement.paidAmount}. Wallet NOT credited.`
          );
          res.status(200).json({ ok: true, credited: false, reason: 'amount_mismatch' });
          return;
        }

        if (settlement.status === 'invalid_state') {
          console.warn(
            `[Paystack Webhook] Transaction ${reference} is in state "${settlement.currentStatus}" (expected "pending"). Skipped.`
          );
          res.status(200).json({ ok: true, credited: false, reason: settlement.currentStatus });
          return;
        }

        console.log(
          `[Paystack Webhook] Credited ₦${settlement.amountNaira} (${settlement.amountKobo} kobo) to user ${settlement.userId} for reference ${reference}.`
        );
        res.status(200).json({
          ok: true,
          credited: true,
          reference: settlement.reference,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[Paystack Webhook] Processing error for reference ${reference}:`, message);
        res.status(500).json({ error: 'Unable to process Paystack webhook.' });
      }
    }
  );

  // Monnify Webhook (Moniepoint Automated Funding) — MUST read RAW body BEFORE express.json()
  app.post(
    '/api/webhook/monnify',
    express.raw({ type: '*/*', limit: '1mb' }),
    async (req, res) => {
      const rawBody = Buffer.isBuffer(req.body) ? req.body : undefined;
      const sigHeader = req.headers['monnify-signature'];
      const receivedSignature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;

      if (!verifyMonnifyWebhookSignature(rawBody, receivedSignature)) {
        console.error(
          '[Monnify Webhook] Rejected request: missing or invalid monnify-signature.'
        );
        res.status(401).json({ error: 'Invalid Monnify signature.' });
        return;
      }

      let payload: {
        eventType?: string;
        eventData?: {
          transactionReference?: string;
          paymentReference?: string;
          product?: { type?: string; reference?: string };
        };
      };

      try {
        payload = JSON.parse(rawBody!.toString('utf8')) as typeof payload;
      } catch (err) {
        console.error('[Monnify Webhook] Invalid JSON payload:', err);
        res.status(400).json({ error: 'Invalid JSON payload.' });
        return;
      }

      const eventType = String(payload.eventType || '').trim().toUpperCase();
      if (eventType !== 'SUCCESSFUL_TRANSACTION') {
        console.log(`[Monnify Webhook] Ignored event: ${eventType || 'unknown'}`);
        res.status(200).json({ ok: true, ignored: true });
        return;
      }

      const txRef = String(payload.eventData?.transactionReference || '').trim();
      const rawAccountRef = String(payload.eventData?.product?.reference || '').trim();

      if (rawAccountRef && !isTweleMoniepointAccountRef(rawAccountRef)) {
        res.status(200).json({ ok: true, ignored: true, reason: 'non_twelesms_account' });
        return;
      }

      if (!isValidMonnifyTransactionRef(txRef)) {
        console.error(`[Monnify Webhook] Invalid or missing transactionReference: "${txRef}"`);
        res.status(200).json({ ok: true, ignored: true, reason: 'invalid_reference' });
        return;
      }

      try {
        const verified = await verifyMonnifyTransaction(txRef);
        if (!isTweleMoniepointAccountRef(verified.accountReference)) {
          console.log(
            `[Monnify Webhook] Ignored non-Twele account reference: ${verified.accountReference}`
          );
          res.status(200).json({ ok: true, ignored: true, reason: 'non_twelesms_account' });
          return;
        }

        const settlement = await settleMonnifyDepositAtomically({
          transactionReference: verified.transactionReference,
          paymentReference: verified.paymentReference,
          accountReference: verified.accountReference,
          amountPaidNaira: verified.amountPaidNaira,
          amountPaidKobo: verified.amountPaidKobo,
          paidOn: verified.paidOn,
          customerEmail: verified.customerEmail,
        });

        if (settlement.status === 'account_not_found') {
          console.warn(
            `[Monnify Webhook] No virtual account found for ${verified.accountReference}. Ignored.`
          );
          res.status(200).json({ ok: true, ignored: true, reason: 'account_not_found' });
          return;
        }

        if (settlement.status === 'already_credited') {
          console.log(
            `[Monnify Webhook] Duplicate transaction ${verified.transactionReference} skipped for user ${settlement.userId}.`
          );
          res.status(200).json({ ok: true, alreadyProcessed: true });
          return;
        }

        console.log(
          `[Monnify Webhook] Credited ₦${settlement.amountNaira} (${settlement.amountKobo} kobo) to user ${settlement.userId} (tx: ${settlement.transactionReference}).`
        );
        res.status(200).json({
          ok: true,
          credited: true,
          transactionReference: settlement.transactionReference,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[Monnify Webhook] Error processing ${txRef}:`, message);
        res.status(500).json({ error: 'Unable to process Monnify webhook.' });
      }
    }
  );

  // NOWPayments Crypto IPN Webhook (Global 24/7 Instant) — verified via HMAC SHA512
  app.post(
    '/api/webhook/nowpayments',
    express.json({ limit: '1mb' }),
    async (req, res) => {
      const sigHeader = req.headers['x-nowpayments-sig'];
      const receivedSignature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;

      if (!verifyNowPaymentsSignature(req.body, receivedSignature)) {
        console.error(
          '[Crypto Webhook] Rejected request: missing or invalid x-nowpayments-sig.'
        );
        res.status(401).json({ error: 'Invalid NOWPayments signature.' });
        return;
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        payment_id?: string | number;
        order_id?: string;
        payment_status?: string;
      };

      const paymentStatus = String(body.payment_status || '').toLowerCase();
      if (paymentStatus !== 'finished') {
        console.log(`[Crypto Webhook] Ignored status "${paymentStatus || 'unknown'}".`);
        res.status(200).json({ ok: true, ignored: true });
        return;
      }

      const paymentId = String(body.payment_id ?? '').trim();
      const orderId = String(body.order_id || '').trim();
      if (!paymentId || !isValidCryptoOrderId(orderId)) {
        console.warn(`[Crypto Webhook] Ignored non-Twele crypto order: "${orderId}"`);
        res.status(200).json({ ok: true, ignored: true });
        return;
      }

      try {
        const verified = await verifyNowPaymentsPayment(paymentId);
        if (verified.orderId !== orderId) {
          console.error(
            `[Crypto Webhook] Order ID mismatch: webhook "${orderId}" vs API "${verified.orderId}".`
          );
          res.status(200).json({ ok: true, credited: false, reason: 'order_mismatch' });
          return;
        }

        const settlement = await settleCryptoTransactionAtomically({
          orderId: verified.orderId,
          paymentId: verified.paymentId,
          priceAmountUsd: verified.priceAmountUsd,
          payCurrency: verified.payCurrency,
          actuallyPaid: verified.actuallyPaid,
        });

        if (settlement.status === 'not_found') {
          console.warn(`[Crypto Webhook] Pending order ${orderId} not found. Ignored.`);
          res.status(200).json({ ok: true, ignored: true });
          return;
        }

        if (settlement.status === 'already_credited') {
          console.log(
            `[Crypto Webhook] Duplicate finished IPN skipped for ${orderId} (user ${settlement.userId}).`
          );
          res.status(200).json({ ok: true, alreadyProcessed: true });
          return;
        }

        if (settlement.status === 'amount_mismatch') {
          console.error(
            `[Crypto Webhook] AMOUNT MISMATCH for ${orderId}: expected $${settlement.expectedUsd}, got $${settlement.paidUsd}. Wallet NOT credited.`
          );
          res.status(200).json({ ok: true, credited: false, reason: 'amount_mismatch' });
          return;
        }

        if (settlement.status === 'invalid_state') {
          console.warn(
            `[Crypto Webhook] Order ${orderId} in state "${settlement.currentStatus}". Skipped.`
          );
          res.status(200).json({ ok: true, credited: false });
          return;
        }

        console.log(
          `[Crypto Webhook] Credited ₦${settlement.amountNaira} to user ${settlement.userId} (order: ${orderId}, ${verified.payCurrency}).`
        );
        res.status(200).json({ ok: true, credited: true, orderId });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[Crypto Webhook] Error processing ${orderId}:`, message);
        res.status(500).json({ error: 'Unable to process crypto webhook.' });
      }
    }
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(express.text({ type: 'text/plain', limit: '1mb' }));

  // Lightweight Keep-Alive Healthcheck (GET + HEAD on /api/health and /healthz)
  const handleKeepAliveHealth = (req: express.Request, res: express.Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    if (req.method === 'HEAD') {
      res.status(200).end();
      return;
    }
    res.status(200).json({
      ok: true,
      status: 'awake',
      uptimeSeconds: Math.floor(process.uptime()),
    });
  };
  app.get('/api/health', handleKeepAliveHealth);
  app.head('/api/health', handleKeepAliveHealth);
  app.get('/healthz', handleKeepAliveHealth);
  app.head('/healthz', handleKeepAliveHealth);

  // Username directory & sign-in identifier resolution
  const USERNAME_PATTERN = /^[a-z0-9._-]{3,30}$/;
  const normalizeUsername = (raw: unknown): string =>
    typeof raw === 'string'
      ? raw
          .trim()
          .replace(/^@+/, '')
          .toLowerCase()
          .replace(/[^a-z0-9._-]/g, '')
          .slice(0, 30)
      : '';

  app.post('/api/auth/check-username', (req, res) => {
    const normalized = normalizeUsername(req.body?.username);
    const uid = typeof req.body?.uid === 'string' ? req.body.uid.trim() : '';
    if (!USERNAME_PATTERN.test(normalized)) {
      res.json({ available: false, normalized });
      return;
    }
    const existing = store.usernames[normalized];
    const available = !existing || (Boolean(uid) && existing.uid === uid);
    res.json({ available, normalized });
  });

  app.post('/api/auth/register-username', (req, res) => {
    const normalized = normalizeUsername(req.body?.username);
    const email =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
    const uid = typeof req.body?.uid === 'string' ? req.body.uid.trim().slice(0, 128) : '';

    if (!USERNAME_PATTERN.test(normalized)) {
      res.status(400).json({
        error: 'Username must be 3–30 characters using letters, numbers, dots, underscores, or hyphens.',
      });
      return;
    }
    if (!email || !email.includes('@') || !uid) {
      res.status(400).json({ error: 'Valid account email and user ID are required.' });
      return;
    }

    const currentOwner = store.usernames[normalized];
    if (currentOwner && currentOwner.uid !== uid) {
      res.status(409).json({ error: 'That username is already taken. Please choose another one.' });
      return;
    }

    // Release any previous username owned by this uid
    for (const [key, record] of Object.entries(store.usernames)) {
      if (record.uid === uid && key !== normalized) {
        delete store.usernames[key];
      }
    }

    store.usernames[normalized] = {
      email,
      uid,
      updatedAt: new Date().toISOString(),
    };
    saveStore(store);
    res.json({ ok: true, username: normalized });
  });

  app.post('/api/auth/resolve-identifier', (req, res) => {
    const raw = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
    if (!raw) {
      res.status(400).json({ error: 'Username or email is required.' });
      return;
    }
    const atIndex = raw.indexOf('@');
    if (atIndex > 0) {
      res.json({ email: raw.toLowerCase() });
      return;
    }
    const normalized = normalizeUsername(raw);
    const record = normalized ? store.usernames[normalized] : undefined;
    if (!record) {
      res.status(404).json({ error: 'No account found with that username.' });
      return;
    }
    res.json({ email: record.email });
  });

  // 6-Digit Email Verification OTP Routes (Firebase Bearer token required)
  app.get('/api/auth/email-otp/status', (_req, res) => {
    const cfg = getEmailOtpConfigStatus();
    res.json({
      configured: cfg.configured && isAdminFirestoreConfigured(),
      provider: cfg.provider,
      adminReady: isAdminFirestoreConfigured(),
    });
  });

  app.post('/api/auth/email-otp/send', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser || !authUser.email) {
      res.status(401).json({ error: 'Please sign in to verify your email.' });
      return;
    }

    const cfg = getEmailOtpConfigStatus();
    if (!cfg.configured || !isAdminFirestoreConfigured()) {
      res.status(503).json({
        code: 'EMAIL_OTP_NOT_CONFIGURED',
        error:
          '6-digit email code delivery is waiting for BREVO_API_KEY in server environment variables.',
      });
      return;
    }

    try {
      const result = await issueAndSendEmailOtp({
        uid: authUser.uid,
        email: authUser.email,
        name: authUser.name || authUser.email.split('@')[0] || 'Customer',
      });
      console.log(`[EmailOTP] Sent 6-digit verification code to ${authUser.email} (${authUser.uid}).`);
      res.json({
        ok: true,
        email: authUser.email,
        cooldownSeconds: result.cooldownSeconds,
        expiresInSeconds: result.expiresInSeconds,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send verification code right now.';
      const statusCode = /wait \d+s|too many/i.test(msg) ? 429 : 502;
      res.status(statusCode).json({ error: msg });
    }
  });

  app.post('/api/auth/email-otp/verify', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser || !authUser.email) {
      res.status(401).json({ error: 'Please sign in to verify your email.' });
      return;
    }

    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Server verification service is not configured yet.' });
      return;
    }

    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const check = verifyEmailOtpCode({
      uid: authUser.uid,
      email: authUser.email,
      code,
    });

    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }

    try {
      await markUserEmailVerifiedAdmin(authUser.uid);
      console.log(`[EmailOTP] Marked user ${authUser.uid} (${authUser.email}) as emailVerified.`);
      res.json({ ok: true, verified: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to finalize email verification.';
      console.error(`[EmailOTP] Failed marking ${authUser.uid} verified:`, msg);
      res.status(500).json({ error: 'Unable to complete verification right now. Please try again.' });
    }
  });

  // =========================================================================
  // 3-Tier Production Authentication Routes (Owner TOTP / Staff OTP / User OTP)
  // =========================================================================
  app.get('/api/auth/tier-status', (_req, res) => {
    const emailCfg = getThreeTierEmailConfig();
    res.json({
      emailConfigured: emailCfg.configured,
      provider: emailCfg.provider,
      adminReady: isAdminFirestoreConfigured(),
    });
  });

  app.get('/api/auth/session-role', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser || !authUser.email) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    try {
      const role = await getUserRoleAdmin(authUser.uid, authUser.email);
      const emailCfg = getThreeTierEmailConfig();
      let totpEnabled = false;
      if (role === 'owner' && isAdminFirestoreConfigured()) {
        const status = await getOwnerTotpStatus(authUser.uid);
        totpEnabled = status.totpEnabled;
      }
      res.json({
        ok: true,
        uid: authUser.uid,
        email: authUser.email,
        role,
        emailVerified: authUser.emailVerified,
        totpVerified: authUser.totpVerified,
        otpVerified: authUser.otpVerified,
        totpEnabled,
        adminReady: isAdminFirestoreConfigured(),
        emailConfigured: emailCfg.configured,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to determine account role.';
      console.error('[ThreeTierAuth] session-role failed:', msg);
      res.status(500).json({ error: 'Unable to verify session role.' });
    }
  });

  app.post('/api/auth/post-password-challenge', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser || !authUser.email) {
      res.status(401).json({ error: 'Password authentication required.' });
      return;
    }

    const displayName =
      typeof req.body?.displayName === 'string'
        ? req.body.displayName.trim().slice(0, 100)
        : authUser.name || '';

    try {
      const role = await getUserRoleAdmin(authUser.uid, authUser.email);

      // TIER 1: OWNER — Mandatory TOTP (NEVER send email OTP)
      if (role === 'owner') {
        const status = await getOwnerTotpStatus(authUser.uid);
        res.json({
          ok: true,
          role: 'owner',
          method: 'totp',
          email: OWNER_EMAIL,
          totpEnrolled: status.totpEnabled,
          alreadyVerified: authUser.totpVerified && authUser.role === 'owner',
        });
        return;
      }

      // Already verified in this session
      if (authUser.otpVerified) {
        res.json({
          ok: true,
          role,
          method: 'email_otp',
          email: authUser.email,
          codeLength: role === 'staff' ? 5 : 6,
          alreadyVerified: true,
        });
        return;
      }

      // TIER 2 (Staff: 5 digits) & TIER 3 (Regular User: 6 digits)
      const otpResult = await issueTierEmailOtp({
        email: authUser.email,
        role,
        displayName,
      });

      if (!otpResult.ok) {
        res.status(otpResult.statusCode).json({
          error: otpResult.error,
          role,
          codeLength: role === 'staff' ? 5 : 6,
          ...(otpResult.code ? { code: otpResult.code } : {}),
        });
        return;
      }

      res.json({
        ok: true,
        role,
        method: 'email_otp',
        email: authUser.email,
        codeLength: otpResult.codeLength,
        expiresInSeconds: otpResult.expiresInSeconds,
        cooldownSeconds: otpResult.cooldownSeconds,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send verification challenge.';
      console.error('[ThreeTierAuth] post-password-challenge failed:', msg);
      res.status(500).json({ error: 'Unable to start verification step right now.' });
    }
  });

  function extractClientLoginDetails(req: express.Request): {
    loginTime: string;
    ipAddress: string;
    deviceInfo: string;
    approxLocation: string;
  } {
    const loginTime = `${new Date().toLocaleString('en-GB', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
      timeZone: 'Africa/Lagos',
    })} (WAT)`;

    const forwardedFor = req.headers['x-forwarded-for'];
    const rawForwarded = Array.isArray(forwardedFor)
      ? forwardedFor[0]
      : typeof forwardedFor === 'string'
        ? forwardedFor.split(',')[0]
        : '';
    const rawIp = (rawForwarded || req.ip || req.socket?.remoteAddress || 'Unknown').trim();
    const ipAddress = rawIp.replace(/^::ffff:/, '').slice(0, 64) || 'Unknown';

    const ua = String(req.headers['user-agent'] || '').trim();
    let browser = 'Web Browser';
    if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
    else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
    else if (/Firefox\//i.test(ua)) browser = 'Firefox';
    else if (/CriOS\/|Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
    else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

    let os = 'Unknown OS';
    if (/iPhone/i.test(ua)) os = 'iPhone (iOS)';
    else if (/iPad/i.test(ua)) os = 'iPad (iPadOS)';
    else if (/Android/i.test(ua)) os = 'Android';
    else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
    else if (/Windows NT/i.test(ua)) os = 'Windows';
    else if (/Linux/i.test(ua)) os = 'Linux';

    const deviceInfo = ua ? `${browser} on ${os}` : 'Unknown device';

    const city = String(
      req.headers['cf-ipcity'] ||
        req.headers['x-vercel-ip-city'] ||
        req.headers['x-appengine-city'] ||
        req.headers['x-geo-city'] ||
        ''
    ).trim();
    const region = String(
      req.headers['cf-region'] ||
        req.headers['x-vercel-ip-country-region'] ||
        req.headers['x-appengine-region'] ||
        ''
    ).trim();
    const country = String(
      req.headers['cf-ipcountry'] ||
        req.headers['x-vercel-ip-country'] ||
        req.headers['x-appengine-country'] ||
        req.headers['x-geo-country'] ||
        ''
    ).trim();

    const locParts = [city, region, country].filter(
      (part) => part && part.toUpperCase() !== 'XX' && part.toUpperCase() !== 'ZZ'
    );
    const approxLocation = locParts.length > 0 ? locParts.join(', ') : 'Approximate location unavailable';

    return { loginTime, ipAddress, deviceInfo, approxLocation };
  }

  app.post('/api/auth/login-initiate', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser || !authUser.email) {
      res.status(401).json({ error: 'Password authentication is required before verification.' });
      return;
    }

    const rawEmail = authUser.email.trim().toLowerCase();
    const displayName =
      typeof req.body?.displayName === 'string' && req.body.displayName.trim()
        ? req.body.displayName.trim().slice(0, 100)
        : authUser.name || '';

    if (!isValidEmailAddress(rawEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    try {
      const role = await getUserRoleAdmin(authUser.uid, rawEmail);

      // TIER 1: OWNER — Mandatory TOTP (NEVER send email OTP for normal Owner login)
      if (role === 'owner') {
        const ownerState = await getOwnerTotpEnrolledByEmail();
        res.json({
          ok: true,
          method: 'totp',
          role: 'owner',
          email: OWNER_EMAIL,
          totpEnrolled: ownerState.totpEnabled,
          accountExists: ownerState.accountExists,
        });
        return;
      }

      // TIER 2 (Staff Admin: 5 digits, 15 min) & TIER 3 (Ordinary User: 6 digits, 15 min)
      const otpResult = await issueTierEmailOtp({
        email: rawEmail,
        role,
        displayName,
      });

      if (!otpResult.ok) {
        res.status(otpResult.statusCode).json({
          error: otpResult.error,
          ...(otpResult.code ? { code: otpResult.code } : {}),
        });
        return;
      }

      res.json({
        ok: true,
        method: 'email_otp',
        role,
        email: rawEmail,
        codeLength: otpResult.codeLength,
        expiresInSeconds: otpResult.expiresInSeconds,
        cooldownSeconds: otpResult.cooldownSeconds,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start sign-in right now.';
      console.error('[ThreeTierAuth] login-initiate failed:', msg);
      res.status(500).json({ error: 'Unable to initiate login right now. Please try again.' });
    }
  });

  app.post('/api/auth/resend-otp', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser || !authUser.email) {
      res.status(401).json({ error: 'Authentication required to resend verification code.' });
      return;
    }

    const rawEmail = authUser.email.trim().toLowerCase();
    const displayName =
      typeof req.body?.displayName === 'string' && req.body.displayName.trim()
        ? req.body.displayName.trim().slice(0, 100)
        : authUser.name || '';

    if (!isValidEmailAddress(rawEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    if (isOwnerEmail(rawEmail)) {
      res.status(403).json({
        error: 'Owner accounts use Google/Microsoft Authenticator (TOTP), not email OTP.',
      });
      return;
    }

    try {
      const resolved = await getUserRoleAdmin(authUser.uid, rawEmail);
      const role: 'staff' | 'user' = resolved === 'staff' ? 'staff' : 'user';
      const result = await issueTierEmailOtp({
        email: rawEmail,
        role,
        displayName,
      });

      if (!result.ok) {
        res.status(result.statusCode).json({
          error: result.error,
          ...(result.code ? { code: result.code } : {}),
        });
        return;
      }

      res.json({
        ok: true,
        method: 'email_otp',
        role,
        email: rawEmail,
        codeLength: result.codeLength,
        expiresInSeconds: result.expiresInSeconds,
        cooldownSeconds: result.cooldownSeconds,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to resend code right now.';
      console.error('[ThreeTierAuth] resend-otp failed:', msg);
      res.status(500).json({ error: 'Unable to resend verification code right now.' });
    }
  });

  app.post('/api/auth/verify-email-otp', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser || !authUser.email) {
      res.status(401).json({ error: 'Password authentication is required before verifying OTP.' });
      return;
    }

    const rawEmail = authUser.email.trim().toLowerCase();
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const displayName =
      typeof req.body?.displayName === 'string' && req.body.displayName.trim()
        ? req.body.displayName.trim().slice(0, 100)
        : authUser.name || '';
    const username =
      typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 30) : '';

    if (!isValidEmailAddress(rawEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }

    if (isOwnerEmail(rawEmail)) {
      res.status(403).json({
        error: 'Owner accounts must authenticate with Google/Microsoft Authenticator (TOTP).',
      });
      return;
    }

    try {
      const result = await verifyTierEmailOtp({
        email: rawEmail,
        code,
        displayName,
        username,
      });

      if (!result.ok) {
        res.status(result.statusCode).json({ error: result.error });
        return;
      }

      // Reset inactivity timer on fresh OTP verification
      resetUserSessionActivity(result.uid);

      // Mark staff account as code-verified and dispatch login alert email (non-blocking)
      if (result.role === 'staff') {
        try {
          await markStaffEmailCodeVerifiedAdmin(result.uid);
        } catch (markErr) {
          console.warn(
            '[ThreeTierAuth] Unable to persist staff verification flag:',
            markErr instanceof Error ? markErr.message : String(markErr)
          );
        }

        const loginMeta = extractClientLoginDetails(req);
        void sendStaffLoginNotificationEmail({
          to: result.email,
          loginTime: loginMeta.loginTime,
          ipAddress: loginMeta.ipAddress,
          deviceInfo: loginMeta.deviceInfo,
          approxLocation: loginMeta.approxLocation,
        }).catch((notifyErr) => {
          const notifyMsg = notifyErr instanceof Error ? notifyErr.message : String(notifyErr);
          console.error('[ThreeTierAuth] Staff login notification email failed:', notifyMsg);
        });
      }

      res.json({
        ok: true,
        role: result.role,
        uid: result.uid,
        email: result.email,
        customToken: result.customToken,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to verify email code.';
      console.error('[ThreeTierAuth] verify-email-otp failed:', msg);
      res.status(500).json({ error: 'Unable to verify code right now. Please try again.' });
    }
  });

  // Branded Twele 6-Digit Password Reset (Zero Firebase Links or Domains)
  app.post('/api/auth/password-reset/send', async (req, res) => {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!isValidEmailAddress(rawEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    try {
      const result = await issuePasswordResetOtp({ email: rawEmail });
      if (!result.ok) {
        res.status(result.statusCode).json({
          error: result.error,
          ...(result.code ? { code: result.code } : {}),
        });
        return;
      }

      res.json({
        ok: true,
        expiresInSeconds: result.expiresInSeconds,
        cooldownSeconds: result.cooldownSeconds,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send reset code right now.';
      console.error('[PasswordReset] send failed:', msg);
      res.status(500).json({ error: 'Unable to send password reset code right now. Please try again.' });
    }
  });

  app.post('/api/auth/password-reset/confirm', async (req, res) => {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!isValidEmailAddress(rawEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }

    try {
      const result = await confirmPasswordResetWithOtp({
        email: rawEmail,
        code,
        newPassword,
      });

      if (!result.ok) {
        res.status(result.statusCode).json({ error: result.error });
        return;
      }

      res.json({ ok: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reset password right now.';
      console.error('[PasswordReset] confirm failed:', msg);
      res.status(500).json({ error: 'Unable to update your password right now. Please try again.' });
    }
  });

  // Session inactivity heartbeat & explicit server logout cleanup
  app.post('/api/auth/session-activity', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser || !authUser.email) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const role = await getUserRoleAdmin(authUser.uid, authUser.email);
      const check = verifyAndTouchSessionActivity({
        uid: authUser.uid,
        role,
        authTimeSec: authUser.authTimeSec,
      });
      if (check.expired) {
        res.status(401).json({
          code: 'SESSION_IDLE_TIMEOUT',
          error: check.message || 'Session expired due to inactivity. Please sign in again.',
        });
        return;
      }
      res.json({ ok: true, role, timeoutMs: check.timeoutMs });
    } catch {
      res.json({ ok: true });
    }
  });

  app.post('/api/auth/session-logout', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (authUser?.uid) {
      clearUserSessionActivity(authUser.uid);
    }
    res.json({ ok: true });
  });

  // One-time Staff Invite Completion + Official Resend Welcome Email
  app.post('/api/auth/staff/complete-invite', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser || !authUser.email) {
      res.status(401).json({ error: 'Please authenticate with your invited email first.' });
      return;
    }

    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        code: 'ADMIN_SDK_NOT_CONFIGURED',
        error: 'Server admin credentials are not configured yet.',
      });
      return;
    }

    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const displayName =
      typeof req.body?.displayName === 'string' && req.body.displayName.trim()
        ? req.body.displayName.trim().slice(0, 80)
        : authUser.name || authUser.email.split('@')[0] || 'Staff Member';

    if (!/^[a-zA-Z0-9_-]{16,128}$/.test(token)) {
      res.status(400).json({ error: 'Invalid staff invitation token.' });
      return;
    }

    try {
      const activated = await completeStaffInviteAdmin({
        uid: authUser.uid,
        email: authUser.email,
        displayName,
        token,
      });

      resetUserSessionActivity(activated.uid);

      let welcomeEmailSent = false;
      try {
        const emailResult = await sendStaffWelcomeEmail({
          to: activated.email,
          staffName: activated.displayName,
        });
        welcomeEmailSent = emailResult.sent;
      } catch (mailErr) {
        const mailMsg = mailErr instanceof Error ? mailErr.message : String(mailErr);
        console.warn('[StaffInvite] Official welcome email failed:', mailMsg);
      }

      void recordAdminActionLog({
        actorUid: activated.uid,
        actorEmail: activated.email,
        actorRole: 'staff',
        action: 'Activated Staff Support Account',
        target: activated.email,
        details: 'Completed one-time password setup',
      });

      res.json({
        ok: true,
        role: 'staff',
        uid: activated.uid,
        email: activated.email,
        displayName: activated.displayName,
        customToken: activated.customToken,
        welcomeEmailSent,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to activate staff invitation.';
      res.status(400).json({ error: msg });
    }
  });

  app.get('/api/auth/owner/totp-status', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser || !isOwnerEmail(authUser.email)) {
      res.status(403).json({ error: 'Forbidden: Owner authentication required.' });
      return;
    }

    try {
      const status = await getOwnerTotpStatus(authUser.uid);
      res.json({
        ok: true,
        totpEnabled: status.totpEnabled,
        remainingBackupCodes: status.remainingBackupCodes,
        lockedUntilMs: status.lockedUntilMs,
        sessionTotpVerified: authUser.totpVerified || authUser.webauthnVerified,
        adminReady: isAdminFirestoreConfigured(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to read TOTP status.';
      console.error('[ThreeTierAuth] owner/totp-status failed:', msg);
      res.status(500).json({ error: 'Unable to check Owner Authenticator status.' });
    }
  });

  app.post('/api/auth/owner/setup-totp', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser || !isOwnerEmail(authUser.email)) {
      res.status(403).json({ error: 'Forbidden: Owner authentication required.' });
      return;
    }

    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        error: 'Server security store (FIREBASE_SERVICE_ACCOUNT) is not configured yet.',
      });
      return;
    }

    try {
      const existingStatus = await getOwnerTotpStatus(authUser.uid);
      // If TOTP is already enrolled, only an already TOTP-verified Owner session may rotate it
      if (existingStatus.totpEnabled && !authUser.totpVerified) {
        res.status(403).json({
          error:
            'Authenticator is already active on this Owner account. Verify with your current Authenticator or a backup code first.',
        });
        return;
      }

      const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
      const action = typeof req.body?.action === 'string' ? req.body.action.trim() : '';

      if (action === 'confirm' || code.length > 0) {
        const confirmed = await confirmOwnerTotpSetup({
          ownerUid: authUser.uid,
          ownerEmail: authUser.email,
          code,
        });
        res.json({
          ok: true,
          totpEnabled: true,
          backupCodes: confirmed.backupCodes,
          customToken: confirmed.customToken,
        });
        return;
      }

      const setup = await beginOwnerTotpSetup(authUser.uid, authUser.email);
      res.json({
        ok: true,
        qrCodeDataUrl: setup.qrCodeDataUrl,
        manualSecret: setup.manualSecret,
        issuer: setup.issuer,
        accountName: setup.accountName,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to configure Authenticator.';
      const status = /invalid|enter the 6-digit|not found|pending/i.test(msg) ? 400 : 500;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/auth/verify-totp', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser || !isOwnerEmail(authUser.email)) {
      res.status(401).json({
        error: 'Owner password authentication is required before verifying TOTP.',
      });
      return;
    }

    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const isBackupCode = req.body?.isBackupCode === true;

    try {
      const result = await verifyOwnerTotpOrBackup({
        ownerUid: authUser.uid,
        ownerEmail: authUser.email,
        code,
        isBackupCode,
      });

      if (!result.ok) {
        res.status(result.statusCode).json({ error: result.error });
        return;
      }

      resetUserSessionActivity(authUser.uid);

      res.json({
        ok: true,
        role: 'owner',
        customToken: result.customToken,
        usedBackupCode: result.usedBackupCode,
        remainingBackupCodes: result.remainingBackupCodes,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to verify Authenticator code.';
      console.error('[ThreeTierAuth] verify-totp failed:', msg);
      res.status(500).json({ error: 'Unable to verify Authenticator code right now.' });
    }
  });

  // =========================================================================
  // Passkeys / WebAuthn Biometric Authentication (/api/auth/webauthn)
  // Face ID, Touch ID, Android Fingerprint/Face Unlock, Windows Hello
  // =========================================================================
  const webauthnPublicRateMap = new Map<string, { count: number; resetAtMs: number }>();

  function checkWebAuthnRateLimit(req: express.Request): boolean {
    const meta = extractClientLoginDetails(req);
    const key = meta.ipAddress || 'unknown';
    const now = Date.now();
    const existing = webauthnPublicRateMap.get(key);
    if (!existing || existing.resetAtMs <= now) {
      webauthnPublicRateMap.set(key, { count: 1, resetAtMs: now + 60_000 });
      if (webauthnPublicRateMap.size > 1000) webauthnPublicRateMap.clear();
      return true;
    }
    if (existing.count >= 25) {
      return false;
    }
    existing.count += 1;
    return true;
  }

  app.get('/api/auth/webauthn/passkeys', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required to view registered passkeys.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.json({ ok: true, passkeys: [], configured: false });
      return;
    }
    try {
      const passkeys = await listUserPublicPasskeysAdmin(authUser.uid);
      res.json({ ok: true, passkeys, configured: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load biometric devices.';
      console.error('[WebAuthn] list passkeys failed:', msg);
      res.status(500).json({ error: 'Unable to load biometric devices right now.' });
    }
  });

  app.delete('/api/auth/webauthn/passkeys/:credentialId', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required to remove a biometric device.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        ok: false,
        configured: false,
        error: 'Biometric sign-in is temporarily unavailable right now. Please sign in with your email and password.',
      });
      return;
    }
    const credentialId = String(req.params.credentialId || '').trim();
    if (!credentialId) {
      res.status(400).json({ error: 'Invalid passkey identifier.' });
      return;
    }
    try {
      const result = await deleteUserPasskeyAdmin(authUser.uid, credentialId);
      if (!result.deleted) {
        res.status(404).json({ error: 'Biometric device not found.' });
        return;
      }
      res.json({ ok: true, success: true, credentialId });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to remove biometric device.';
      console.error('[WebAuthn] delete passkey failed:', msg);
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/auth/webauthn/register-options', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser || !authUser.email) {
      res.status(401).json({ error: 'Please sign in before enabling Biometric Sign-In.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        ok: false,
        configured: false,
        error: 'Biometric sign-in is temporarily unavailable right now. Please sign in with your email and password.',
      });
      return;
    }
    try {
      const options = await createWebAuthnRegistrationOptions({
        req,
        uid: authUser.uid,
        email: authUser.email,
        displayName: authUser.name || authUser.email,
      });
      res.json(options);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start biometric setup.';
      console.error('[WebAuthn] register-options failed:', msg);
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/auth/webauthn/verify-registration', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser || !authUser.email) {
      res.status(401).json({ error: 'Please sign in before completing Biometric Sign-In setup.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        ok: false,
        configured: false,
        error: 'Biometric sign-in is temporarily unavailable right now. Please sign in with your email and password.',
      });
      return;
    }
    const payload =
      req.body && typeof req.body === 'object' && 'response' in req.body && req.body.credential
        ? req.body.credential
        : req.body?.response && req.body?.id
          ? req.body
          : req.body?.attestationResponse;

    if (!payload || typeof payload !== 'object' || !payload.id || !payload.response) {
      res.status(400).json({ error: 'Invalid biometric registration response.' });
      return;
    }

    const deviceNameOverride =
      typeof req.body?.deviceName === 'string' ? req.body.deviceName.trim() : undefined;

    try {
      const passkey = await verifyAndSaveWebAuthnRegistration({
        req,
        uid: authUser.uid,
        email: authUser.email,
        response: payload,
        deviceNameOverride,
      });
      res.json({
        ok: true,
        success: true,
        message: 'Biometric login enabled successfully!',
        passkey,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to verify biometric registration.';
      console.error('[WebAuthn] verify-registration failed:', msg);
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/auth/webauthn/auth-options', async (req, res) => {
    if (!checkWebAuthnRateLimit(req)) {
      res.status(429).json({ error: 'Too many sign-in attempts. Please wait a minute and retry.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        ok: false,
        configured: false,
        error: 'Biometric sign-in is temporarily unavailable right now. Please sign in with your email and password.',
      });
      return;
    }
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    try {
      let targetUid: string | null = null;
      if (rawEmail) {
        if (!isValidEmailAddress(rawEmail)) {
          res.status(400).json({ error: 'Please enter a valid email address or leave it blank.' });
          return;
        }
        const userRecord = await findAuthUserByEmailAdmin(rawEmail);
        if (!userRecord) {
          res.status(404).json({
            error:
              'No biometric passkey is registered for this email yet. Sign in with your password and enable Biometric Sign-In in settings.',
          });
          return;
        }
        targetUid = userRecord.uid;
      }

      const options = await createWebAuthnAuthenticationOptions({
        req,
        uid: targetUid,
      });
      res.json(options);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start biometric sign-in.';
      if (msg === 'NO_PASSKEY_FOR_ACCOUNT') {
        res.status(404).json({
          error:
            'No biometric passkey is registered for this account yet. Sign in with your password and enable Biometric Sign-In in settings.',
        });
        return;
      }
      console.error('[WebAuthn] auth-options failed:', msg);
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/auth/webauthn/verify-auth', async (req, res) => {
    if (!checkWebAuthnRateLimit(req)) {
      res.status(429).json({ error: 'Too many sign-in attempts. Please wait a minute and retry.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        ok: false,
        configured: false,
        error: 'Biometric sign-in is temporarily unavailable right now. Please sign in with your email and password.',
      });
      return;
    }

    const payload =
      req.body && typeof req.body === 'object' && req.body.id && req.body.response
        ? req.body
        : req.body?.assertionResponse;

    if (!payload || typeof payload !== 'object' || !payload.id || !payload.response) {
      res.status(400).json({ error: 'Invalid biometric sign-in response.' });
      return;
    }

    try {
      const verified = await verifyWebAuthnAuthentication({ response: payload });
      const authUser = await findAuthUserByUidAdmin(verified.uid);
      if (!authUser || !authUser.email) {
        res.status(404).json({ error: 'Account linked to this passkey was not found.' });
        return;
      }

      const role = await getUserRoleAdmin(authUser.uid, authUser.email);

      if (role === 'user' && !authUser.emailVerified) {
        await markUserEmailVerifiedAdmin(authUser.uid).catch(() => {});
      }

      const claims: Record<string, unknown> =
        role === 'owner'
          ? {
              role: 'owner',
              totpVerified: true,
              webauthnVerified: true,
              totpVerifiedAt: Date.now(),
            }
          : role === 'staff'
            ? {
                role: 'staff',
                otpVerified: true,
                webauthnVerified: true,
                otpVerifiedAt: Date.now(),
              }
            : {
                role: 'user',
                otpVerified: true,
                webauthnVerified: true,
              };

      const customToken = await createCustomAuthTokenAdmin(authUser.uid, claims);

      resetUserSessionActivity(authUser.uid);

      // Keep Staff login notification alerts active even for biometric logins
      if (role === 'staff') {
        const loginMeta = extractClientLoginDetails(req);
        void sendStaffLoginNotificationEmail({
          to: authUser.email,
          loginTime: loginMeta.loginTime,
          ipAddress: loginMeta.ipAddress,
          deviceInfo: `${verified.deviceName} (${loginMeta.deviceInfo})`,
          approxLocation: loginMeta.approxLocation,
        }).catch((notifyErr) => {
          const notifyMsg = notifyErr instanceof Error ? notifyErr.message : String(notifyErr);
          console.error('[WebAuthn] Staff login notification email failed:', notifyMsg);
        });
      }

      res.json({
        ok: true,
        success: true,
        role,
        uid: authUser.uid,
        email: authUser.email,
        deviceName: verified.deviceName,
        customToken,
        redirectTo: role === 'owner' || role === 'staff' ? '/admin' : '/',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Biometric sign-in verification failed.';
      console.error('[WebAuthn] verify-auth failed:', msg);
      res.status(401).json({ error: msg });
    }
  });

  // =========================================================================
  // Admin Dashboard Backend Data & Action Endpoints (Firebase Admin SDK)
  // Bypasses client Firestore rules safely behind strict verifyAdmin / verifyOwner
  // =========================================================================
  app.get('/api/admin/overview', verifyAdmin, async (_req, res) => {
    const adminRole = res.locals.adminRole as 'owner' | 'staff';
    const adminUser = res.locals.adminUser as VerifiedAdminToken;
    const isOwner = adminRole === 'owner';

    const smsCfg = getSmsProviderConfig();
    const paystackCfg = getPaystackConfigStatus();
    const monnifyCfg = getMonnifyConfigStatus();
    const cryptoCfg = getCryptoConfigStatus();
    const clubkonnectCfg = getClubkonnectConfigStatus();
    const reloadlyCfg = getReloadlyConfigStatus();
    const emailCfg = getThreeTierEmailConfig();

    const gatewayStatus = isOwner
      ? {
          sms: { configured: smsCfg.configured, provider: smsCfg.provider },
          paystack: paystackCfg.configured,
          monnify: monnifyCfg.configured,
          crypto: cryptoCfg.configured,
          clubkonnect: clubkonnectCfg.configured,
          reloadly: reloadlyCfg.configured,
          emailOtp: emailCfg.configured,
        }
      : {
          sms: { configured: smsCfg.configured, provider: 'sms-service' },
          paystack: false,
          monnify: false,
          crypto: false,
          clubkonnect: false,
          reloadly: false,
          emailOtp: emailCfg.configured,
        };

    const safeSmsStatus = {
      configured: smsCfg.configured,
      provider: isOwner ? smsCfg.provider : 'sms-service',
    };

    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        code: 'ADMIN_SDK_NOT_CONFIGURED',
        error: 'The admin database connection is not configured on this server yet.',
        smsStatus: safeSmsStatus,
        gatewayStatus,
      });
      return;
    }

    try {
      const [overview, smsBalance, verifiedStaffUids] = await Promise.all([
        getAdminOverviewData(isOwner, adminUser?.uid),
        isOwner ? getLiveSmsProviderBalance() : Promise.resolve(null),
        getVerifiedStaffUidsAdmin(isOwner ? undefined : adminUser?.uid).catch(() => []),
      ]);
      const sanitizedOverview = isOwner
        ? overview
        : {
            ...overview,
            platformSettings: overview.platformSettings
              ? { ...overview.platformSettings, smsProvider: 'sms-service' }
              : overview.platformSettings,
            actionLogs: (overview.actionLogs || []).map((entry) => ({
              ...entry,
              action: redactProviderNamesForStaff(entry.action),
              target: redactProviderNamesForStaff(entry.target),
              details: redactProviderNamesForStaff(entry.details),
            })),
          };
      res.json({
        ok: true,
        ...sanitizedOverview,
        verifiedStaffUids,
        smsStatus: safeSmsStatus,
        smsBalance,
        gatewayStatus,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load admin overview.';
      console.error('[AdminAPI] GET /api/admin/overview failed:', msg);
      res.status(500).json({ error: 'Unable to load dashboard metrics right now. Please retry.' });
    }
  });

  app.get('/api/admin/payments', verifyOwner, async (_req, res) => {
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        code: 'ADMIN_SDK_NOT_CONFIGURED',
        error: 'The admin database connection is not configured on this server yet.',
      });
      return;
    }
    try {
      const data = await getAdminPaymentsData();
      res.json({ ok: true, ...data });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load payments.';
      console.error('[AdminAPI] GET /api/admin/payments failed:', msg);
      res.status(500).json({ error: 'Unable to load payments right now. Please retry.' });
    }
  });

  // Strict Owner-Only Profit Dashboard & Payout Controls (403 Forbidden for Staff & Customers)
  app.get('/api/admin/owner/profit-dashboard', verifyOwner, async (_req, res) => {
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        code: 'ADMIN_SDK_NOT_CONFIGURED',
        error: 'The admin database connection is not configured on this server yet.',
      });
      return;
    }
    try {
      const ckConfigured = getClubkonnectConfigStatus().configured;
      const esimConfigured = getEsimAccessConfigStatus().configured;
      const [dashboard, smsBalance, ckBalance, esimBalance] = await Promise.all([
        getOwnerProfitDashboardAdmin(),
        getLiveSmsProviderBalance().catch(() => null),
        getClubkonnectWalletBalance().catch(() => ({
          available: false,
          balanceNgn: null,
          formatted: 'Unavailable',
        })),
        getEsimAccessBalance().catch(() => ({
          configured: esimConfigured,
          available: false,
          balanceUsd: null,
          formatted: esimConfigured ? 'Unavailable' : 'Not configured',
        })),
      ]);
      res.json({
        ok: true,
        ...dashboard,
        providerBalances: {
          smspool: smsBalance,
          clubkonnect: {
            configured: ckConfigured,
            available: ckBalance.available,
            balance: ckBalance.balanceNgn,
            formatted: ckBalance.formatted,
          },
          esimaccess: {
            configured: esimConfigured,
            available: esimBalance.available,
            balance: esimBalance.balanceUsd,
            formatted: esimBalance.formatted,
          },
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load owner profit dashboard.';
      console.error('[OwnerProfitAPI] GET /api/admin/owner/profit-dashboard failed:', msg);
      res.status(500).json({ error: 'Unable to load profit ledger right now. Please retry.' });
    }
  });

  app.post('/api/admin/owner/payout-requests', verifyOwner, async (req, res) => {
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        code: 'ADMIN_SDK_NOT_CONFIGURED',
        error: 'The admin database connection is not configured on this server yet.',
      });
      return;
    }
    const ownerUser = res.locals.ownerUser as VerifiedAdminToken;
    const body = (req.body || {}) as Record<string, unknown>;
    const amountNgn = Number(body.amountNgn);
    const bankName = typeof body.bankName === 'string' ? body.bankName : '';
    const accountNumber = typeof body.accountNumber === 'string' ? body.accountNumber : '';
    const accountName = typeof body.accountName === 'string' ? body.accountName : '';
    const note = typeof body.note === 'string' ? body.note : '';

    try {
      const payout = await createOwnerPayoutRequestAdmin({
        amountNgn,
        bankName,
        accountNumber,
        accountName,
        note,
        requestedByUid: ownerUser.uid,
        requestedByEmail: ownerUser.email,
      });
      res.status(201).json({ ok: true, payout });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to record payout request.';
      res.status(400).json({ error: msg });
    }
  });

  // Strict Owner-Only Paystack Bank Transfers (403 Forbidden for Staff & Customers)
  app.get('/api/owner/banks', verifyOwner, async (req, res) => {
    try {
      const forceRefresh = String(req.query.refresh || '') === '1';
      const result = await listPaystackNigerianBanks(forceRefresh);
      res.json({
        ok: true,
        banks: result.banks,
        source: result.source,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load Nigerian bank list.';
      res.status(502).json({ error: msg });
    }
  });

  app.get('/api/owner/banks/resolve', verifyOwner, async (req, res) => {
    const accountNumber = String(req.query.account_number || '').replace(/\D/g, '');
    const bankCode = String(req.query.bank_code || '').trim();

    if (!/^\d{10}$/.test(accountNumber)) {
      res.status(400).json({ error: 'Enter a valid 10-digit Nigerian account number.' });
      return;
    }
    if (!/^[a-zA-Z0-9_-]{2,16}$/.test(bankCode)) {
      res.status(400).json({ error: 'Select a valid bank before verifying account details.' });
      return;
    }

    try {
      const resolved = await resolvePaystackBankAccount({ accountNumber, bankCode });
      res.json({
        ok: true,
        accountNumber: resolved.accountNumber,
        accountName: resolved.accountName,
        bankCode: resolved.bankCode,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to resolve this account name. Please double-check the account number and bank.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/owner/payout', verifyOwner, async (req, res) => {
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        code: 'ADMIN_SDK_NOT_CONFIGURED',
        error: 'The admin database connection is not configured on this server yet.',
      });
      return;
    }

    const ownerUser = res.locals.ownerUser as VerifiedAdminToken;
    const body = (req.body || {}) as Record<string, unknown>;
    const rawAmountNgn = Number(body.amountNgn);
    const amountNgn = Math.round(rawAmountNgn);
    const bankCode = typeof body.bankCode === 'string' ? body.bankCode.trim() : '';
    const bankNameInput = typeof body.bankName === 'string' ? body.bankName.trim() : '';
    const accountNumber =
      typeof body.accountNumber === 'string' ? body.accountNumber.replace(/\D/g, '') : '';
    const accountNameInput = typeof body.accountName === 'string' ? body.accountName.trim() : '';
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 120) : '';

    if (
      !Number.isFinite(rawAmountNgn) ||
      amountNgn < OWNER_PAYOUT_MIN_NGN ||
      amountNgn > OWNER_PAYOUT_MAX_NGN
    ) {
      res.status(400).json({
        error: `Enter a valid withdrawal amount between ₦${OWNER_PAYOUT_MIN_NGN.toLocaleString()} and ₦${OWNER_PAYOUT_MAX_NGN.toLocaleString()}.`,
      });
      return;
    }
    if (!/^\d{10}$/.test(accountNumber)) {
      res.status(400).json({ error: 'Account number must be exactly 10 digits.' });
      return;
    }
    if (!/^[a-zA-Z0-9_-]{2,16}$/.test(bankCode)) {
      res.status(400).json({ error: 'Please select a valid destination bank.' });
      return;
    }
    if (accountNameInput.length < 2) {
      res.status(400).json({ error: 'Please verify the destination account name before transferring.' });
      return;
    }

    const amountKobo = amountNgn * 100;
    const feeKobo = computePaystackTransferFeeKobo(amountNgn);

    try {
      // 1. Authoritative server-side check against Owner available balance
      const profitDashboard = await getOwnerProfitDashboardAdmin();
      const availableKobo = Math.max(0, profitDashboard.summary.availableProfitBalanceKobo);
      if (amountKobo > availableKobo) {
        res.status(400).json({
          error: `Insufficient owner balance. Available balance is ₦${Math.floor(
            availableKobo / 100
          ).toLocaleString()}.`,
        });
        return;
      }

      // 2. Create Paystack Transfer Recipient (type: nuban, currency: NGN)
      const recipient = await createPaystackTransferRecipient({
        name: accountNameInput,
        accountNumber,
        bankCode,
      });

      // 3. Initiate Paystack Transfer (source: balance, amount in kobo)
      const reference = buildOwnerPayoutReference();
      const transfer = await initiatePaystackTransfer({
        amountKobo,
        recipientCode: recipient.recipientCode,
        reference,
        reason: note || 'Twele Owner Withdrawal',
      });

      // 4. Only after Paystack succeeds in initiating the transfer, record & deduct from Owner ledger
      const ledgerStatus: 'pending' | 'successful' =
        transfer.status === 'success' ? 'successful' : 'pending';

      const payout = await recordOwnerPaystackPayoutAdmin({
        reference: transfer.reference,
        amountKobo: transfer.amountKobo,
        feeKobo,
        bankName: recipient.bankName || bankNameInput || `Bank (${bankCode})`,
        bankCode: recipient.bankCode || bankCode,
        accountNumber: recipient.accountNumber || accountNumber,
        accountName: recipient.name || accountNameInput,
        transferCode: transfer.transferCode,
        recipientCode: recipient.recipientCode,
        status: ledgerStatus,
        note: note || 'Twele Owner Withdrawal',
        requestedByUid: ownerUser.uid,
        requestedByEmail: ownerUser.email,
      });

      res.status(201).json({
        ok: true,
        payout,
        transfer: {
          reference: transfer.reference,
          transferCode: transfer.transferCode,
          status: ledgerStatus,
          feeKobo,
          message: transfer.message,
        },
      });
    } catch (err) {
      // Paystack failure / insufficient Paystack balance: DO NOT deduct or record in Owner ledger
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to initiate Paystack bank transfer right now.';
      console.error('[OwnerPayoutAPI] POST /api/owner/payout failed (ledger NOT deducted):', msg);
      res.status(400).json({ error: msg });
    }
  });

  app.get('/api/admin/action-logs', verifyAdmin, async (_req, res) => {
    const adminRole = res.locals.adminRole as 'owner' | 'staff';
    const adminUser = res.locals.adminUser as VerifiedAdminToken;
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        code: 'ADMIN_SDK_NOT_CONFIGURED',
        error: 'The admin database connection is not configured on this server yet.',
      });
      return;
    }
    try {
      const [data, verifiedStaffUids] = await Promise.all([
        getAdminActionLogsData(adminUser.uid, adminRole === 'owner'),
        getVerifiedStaffUidsAdmin(adminRole === 'owner' ? undefined : adminUser.uid).catch(() => []),
      ]);
      const safeActionLogs =
        adminRole === 'owner'
          ? data.actionLogs
          : data.actionLogs.map((entry) => ({
              ...entry,
              action: redactProviderNamesForStaff(entry.action),
              target: redactProviderNamesForStaff(entry.target),
              details: redactProviderNamesForStaff(entry.details),
            }));
      res.json({ ok: true, ...data, actionLogs: safeActionLogs, verifiedStaffUids });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load action log.';
      console.error('[AdminAPI] GET /api/admin/action-logs failed:', msg);
      res.status(500).json({ error: 'Unable to load action log right now. Please retry.' });
    }
  });

  app.get('/api/admin/tickets', verifyAdmin, async (_req, res) => {
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        code: 'ADMIN_SDK_NOT_CONFIGURED',
        error: 'The admin database connection is not configured on this server yet.',
      });
      return;
    }

    try {
      const data = await getAdminTicketsData();
      res.json({ ok: true, ...data });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load tickets.';
      console.error('[AdminAPI] GET /api/admin/tickets failed:', msg);
      res.status(500).json({ error: 'Unable to load support tickets right now. Please retry.' });
    }
  });

  app.get('/api/admin/orders', verifyAdmin, async (_req, res) => {
    const adminRole = res.locals.adminRole as 'owner' | 'staff';
    const isOwner = adminRole === 'owner';

    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        code: 'ADMIN_SDK_NOT_CONFIGURED',
        error: 'The admin database connection is not configured on this server yet.',
      });
      return;
    }

    try {
      const data = await getAdminOrdersData(isOwner);
      res.json({ ok: true, ...data });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load orders.';
      console.error('[AdminAPI] GET /api/admin/orders failed:', msg);
      res.status(500).json({ error: 'Unable to load orders right now. Please retry.' });
    }
  });

  app.get('/api/admin/users', verifyOwner, async (_req, res) => {
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        code: 'ADMIN_SDK_NOT_CONFIGURED',
        error: 'The admin database connection is not configured on this server yet.',
      });
      return;
    }

    try {
      const data = await getAdminUsersData();
      res.json({ ok: true, ...data });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load users.';
      console.error('[AdminAPI] GET /api/admin/users failed:', msg);
      res.status(500).json({ error: 'Unable to load user accounts right now. Please retry.' });
    }
  });

  const SAFE_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

  app.patch('/api/admin/tickets/:ownerId/:ticketId', verifyAdmin, async (req, res) => {
    const ownerId = String(req.params.ownerId || '').trim();
    const ticketId = String(req.params.ticketId || '').trim();
    const status = String(req.body?.status || '').trim();
    const adminReply = typeof req.body?.adminReply === 'string' ? req.body.adminReply : '';

    if (!SAFE_DOC_ID_RE.test(ownerId) || !SAFE_DOC_ID_RE.test(ticketId)) {
      res.status(400).json({ error: 'Invalid ticket reference.' });
      return;
    }
    if (status !== 'open' && status !== 'in_review' && status !== 'resolved') {
      res.status(400).json({ error: 'Status must be open, in_review, or resolved.' });
      return;
    }

    try {
      const adminUser = res.locals.adminUser as VerifiedAdminToken;
      const adminRole = res.locals.adminRole as 'owner' | 'staff';
      const trimmedReply = adminReply.trim();
      const adminReplyByName = trimmedReply
        ? await resolveAdminReplySignature(adminUser.uid, adminUser.email)
        : null;

      await updateSupportTicketAdmin({
        ownerId,
        ticketId,
        status,
        adminReply,
        adminReplyByName,
      });

      void recordAdminActionLog({
        actorUid: adminUser.uid,
        actorEmail: adminUser.email,
        actorRole: adminRole,
        action: 'Updated Ticket',
        target: ticketId,
        details: `Marked ticket ${status}${trimmedReply ? ' with reply' : ''}`,
      });
      res.json({
        ok: true,
        ownerId,
        ticketId,
        status,
        adminReply: trimmedReply || null,
        adminReplyByName,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update ticket.';
      console.error('[AdminAPI] PATCH ticket failed:', msg);
      res.status(500).json({ error: 'Unable to save ticket update right now.' });
    }
  });

  app.post('/api/admin/orders/:ownerId/:orderId/resolve', verifyAdmin, async (req, res) => {
    const ownerId = String(req.params.ownerId || '').trim();
    const orderId = String(req.params.orderId || '').trim();
    const channelId =
      typeof req.body?.channelId === 'string' && SAFE_DOC_ID_RE.test(req.body.channelId.trim())
        ? req.body.channelId.trim()
        : null;

    if (!SAFE_DOC_ID_RE.test(ownerId) || !SAFE_DOC_ID_RE.test(orderId)) {
      res.status(400).json({ error: 'Invalid order reference.' });
      return;
    }

    try {
      await resolveOrderAdmin({ ownerId, orderId, channelId });
      const adminUser = res.locals.adminUser as VerifiedAdminToken;
      const adminRole = res.locals.adminRole as 'owner' | 'staff';
      void recordAdminActionLog({
        actorUid: adminUser.uid,
        actorEmail: adminUser.email,
        actorRole: adminRole,
        action: 'Resolved SMS Order',
        target: orderId,
        details: 'Marked active number order as completed',
      });
      const forwardedFor = req.headers['x-forwarded-for'];
      const rawForwarded = Array.isArray(forwardedFor)
        ? forwardedFor[0]
        : typeof forwardedFor === 'string'
          ? forwardedFor.split(',')[0]
          : '';
      const requestIp = (rawForwarded || req.ip || req.socket?.remoteAddress || 'Unknown').trim();
      void recordSensitiveStaffActivity({
        action: 'Order Status Altered',
        staffId: adminUser.uid,
        staffName: adminUser.name || adminUser.email,
        staffEmail: adminUser.email,
        staffRole: adminRole,
        targetUser: ownerId,
        transactionRef: orderId,
        amountNaira: null,
        reason: 'Marked active SMS number order as completed',
        ipAddress: requestIp,
        notifyOwner: false,
      });
      res.json({ ok: true, ownerId, orderId, status: 'completed' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to resolve order.';
      console.error('[AdminAPI] Resolve order failed:', msg);
      res.status(500).json({ error: 'Unable to resolve order right now.' });
    }
  });

  // =========================================================================
  // Operational & Security Systems:
  // 1) Strict Refund Accountability (refund_logs)
  // 2) Provider Health Monitoring (SMSPool & Clubkonnect -> system_status/providers)
  // 3) Customer Dispute Management (Staff Desk)
  // 4) Owner Real-Time Notifications & Immutable Staff Activity Log
  // =========================================================================
  const extractClientIp = (req: express.Request): string => {
    const forwardedFor = req.headers['x-forwarded-for'];
    const rawForwarded = Array.isArray(forwardedFor)
      ? forwardedFor[0]
      : typeof forwardedFor === 'string'
        ? forwardedFor.split(',')[0]
        : '';
    return (rawForwarded || req.ip || req.socket?.remoteAddress || 'Unknown').trim();
  };

  app.get('/api/admin/owner/esim-diagnostic', verifyOwner, async (_req, res) => {
    try {
      const diag = await runEsimAccessDiagnostic();
      res.json({ ok: true, ...diag });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to test eSIM Access connection.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  app.get('/api/admin/gateway-balances', verifyOwner, async (_req, res) => {
    try {
      const balances = await getLiveGatewayBalancesForOwner();
      res.json({ ok: true, balances });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch gateway balances';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  app.get('/api/admin/providers/health', verifyAdmin, async (req, res) => {
    const adminRole = res.locals.adminRole as 'owner' | 'staff';
    const isOwner = adminRole === 'owner';
    try {
      if (String(req.query.refresh || '') === '1' || String(req.query.refresh || '') === 'true') {
        await runProviderHealthChecks();
      }
      const baseServices = getPublicServicesOperationalStatus();
      res.json({
        ok: true,
        providers: getProviderHealthSnapshot(isOwner),
        lowFundsAlerts: isOwner ? getProviderLowFundsAlerts() : [],
        services: isOwner
          ? baseServices
          : {
              sms: { ...baseServices.sms, provider: 'sms-service' },
              airtime: { ...baseServices.airtime, provider: 'bills-service' },
              data: { ...baseServices.data, provider: 'bills-service' },
            },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch provider health.';
      res.status(500).json({ error: isOwner ? msg : 'Unable to check service status right now.' });
    }
  });

  app.post('/api/admin/providers/health/check', verifyAdmin, async (_req, res) => {
    const adminRole = res.locals.adminRole as 'owner' | 'staff';
    const isOwner = adminRole === 'owner';
    try {
      await runProviderHealthChecks();
      const baseServices = getPublicServicesOperationalStatus();
      res.json({
        ok: true,
        providers: getProviderHealthSnapshot(isOwner),
        lowFundsAlerts: isOwner ? getProviderLowFundsAlerts() : [],
        services: isOwner
          ? baseServices
          : {
              sms: { ...baseServices.sms, provider: 'sms-service' },
              airtime: { ...baseServices.airtime, provider: 'bills-service' },
              data: { ...baseServices.data, provider: 'bills-service' },
            },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to run provider health check.';
      res.status(500).json({ error: isOwner ? msg : 'Unable to check service status right now.' });
    }
  });

  app.post('/api/admin/providers/low-funds-alerts/dismiss', verifyAdmin, async (req, res) => {
    const adminRole = res.locals.adminRole as 'owner' | 'staff';
    if (adminRole !== 'owner') {
      res.status(403).json({ error: 'Only the Owner can dismiss provider low-funds alerts.' });
      return;
    }
    const provider = String(req.body?.provider || '').trim();
    if (
      provider !== 'smspool' &&
      provider !== 'clubkonnect' &&
      provider !== 'esim_access' &&
      provider !== 'smm_gateway'
    ) {
      res.status(400).json({ error: 'Invalid provider identifier.' });
      return;
    }
    dismissProviderLowFundsAlert(
      provider as 'smspool' | 'clubkonnect' | 'esim_access' | 'smm_gateway'
    );
    res.json({
      ok: true,
      lowFundsAlerts: getProviderLowFundsAlerts(),
    });
  });

  const maskProviderOrderIdForStaff = (rawId: string | null | undefined): string | null => {
    const clean = typeof rawId === 'string' ? rawId.trim() : '';
    if (!clean) return null;
    const suffix = clean.slice(-4);
    return `REF-••••${suffix}`;
  };

  app.get('/api/admin/disputes', verifyAdmin, async (_req, res) => {
    const isOwner = res.locals.adminRole === 'owner';
    try {
      const data = await listDisputesAdmin();
      const disputes = isOwner
        ? data.disputes
        : data.disputes.map((d) => {
            const { customerWalletKobo: _strippedWallet, ...rest } = d;
            return {
              ...rest,
              provider: d.orderSource === 'service' ? 'Utility Network' : 'SMS Server',
              providerOrderId: maskProviderOrderIdForStaff(d.providerOrderId),
              providerResponseLog: redactProviderNamesForStaff(d.providerResponseLog || ''),
              complaint: redactProviderNamesForStaff(d.complaint || ''),
              resolutionNote: d.resolutionNote ? redactProviderNamesForStaff(d.resolutionNote) : d.resolutionNote,
              rejectionReason: d.rejectionReason ? redactProviderNamesForStaff(d.rejectionReason) : d.rejectionReason,
            };
          });
      res.json({
        ok: true,
        disputes,
        refundReasons: PRIMARY_REFUND_REASONS,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load customer disputes.';
      res.status(500).json({ error: isOwner ? msg : redactProviderNamesForStaff(msg) });
    }
  });

  app.post('/api/disputes', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser || !authUser.email) {
      res.status(401).json({ error: 'Please sign in to submit a dispute.' });
      return;
    }

    const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
    const complaint = typeof req.body?.complaint === 'string' ? req.body.complaint.trim() : '';
    const orderSource = req.body?.orderSource === 'service' ? 'service' : 'sms';
    const rawServiceType = typeof req.body?.serviceType === 'string' ? req.body.serviceType.trim() : 'SMS';
    const allowedServices: DisputeServiceType[] = [
      'SMS',
      'Airtime',
      'Data',
      'Electricity',
      'Cable',
      'Gift Card',
    ];
    const serviceType = allowedServices.includes(rawServiceType as DisputeServiceType)
      ? (rawServiceType as DisputeServiceType)
      : 'SMS';

    if (!orderId || orderId.length > 128) {
      res.status(400).json({ error: 'Please provide a valid order ID.' });
      return;
    }
    if (complaint.length < 5 || complaint.length > 1000) {
      res.status(400).json({ error: 'Please describe your issue (5–1000 characters).' });
      return;
    }

    try {
      const dispute = await createCustomerDisputeAdmin({
        customerUserId: authUser.uid,
        customerEmail: authUser.email,
        orderId,
        orderSource,
        serviceType,
        complaint,
      });
      res.status(201).json({ ok: true, dispute });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to open dispute right now.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/admin/disputes', verifyAdmin, async (req, res) => {
    const customerUserId =
      typeof req.body?.customerUserId === 'string' ? req.body.customerUserId.trim() : '';
    const customerEmail =
      typeof req.body?.customerEmail === 'string' ? req.body.customerEmail.trim().toLowerCase() : '';
    const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
    const complaint = typeof req.body?.complaint === 'string' ? req.body.complaint.trim() : '';
    const orderSource = req.body?.orderSource === 'service' ? 'service' : 'sms';
    const rawServiceType = typeof req.body?.serviceType === 'string' ? req.body.serviceType.trim() : 'SMS';
    const allowedServices: DisputeServiceType[] = [
      'SMS',
      'Airtime',
      'Data',
      'Electricity',
      'Cable',
      'Gift Card',
    ];
    const serviceType = allowedServices.includes(rawServiceType as DisputeServiceType)
      ? (rawServiceType as DisputeServiceType)
      : 'SMS';
    const amountNaira = Number(req.body?.amountNaira ?? 0);

    if (!SAFE_DOC_ID_RE.test(customerUserId) || !orderId || !complaint) {
      res.status(400).json({ error: 'Customer UID, Order ID, and complaint description are required.' });
      return;
    }

    const isOwner = res.locals.adminRole === 'owner';
    try {
      const dispute = await createCustomerDisputeAdmin({
        customerUserId,
        customerEmail: customerEmail || 'customer@sms.twele.co',
        orderId,
        orderSource,
        serviceType,
        complaint,
        amountNaira: Number.isFinite(amountNaira) && amountNaira > 0 ? amountNaira : undefined,
      });
      if (isOwner) {
        res.status(201).json({ ok: true, dispute });
      } else {
        const { customerWalletKobo: _strippedWallet, ...rest } = dispute;
        res.status(201).json({
          ok: true,
          dispute: {
            ...rest,
            provider: dispute.orderSource === 'service' ? 'Utility Network' : 'SMS Server',
            providerOrderId: maskProviderOrderIdForStaff(dispute.providerOrderId),
            providerResponseLog: redactProviderNamesForStaff(dispute.providerResponseLog || ''),
            complaint: redactProviderNamesForStaff(dispute.complaint || ''),
          },
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to create dispute record.';
      res.status(500).json({ error: isOwner ? msg : redactProviderNamesForStaff(msg) });
    }
  });

  app.post('/api/admin/disputes/:disputeId/check-provider', verifyAdmin, async (req, res) => {
    const disputeId = String(req.params.disputeId || '').trim();
    if (!SAFE_DOC_ID_RE.test(disputeId)) {
      res.status(400).json({ error: 'Invalid dispute ID.' });
      return;
    }
    const isOwner = res.locals.adminRole === 'owner';
    const adminUser = res.locals.adminUser as VerifiedAdminToken;
    try {
      const result = await checkDisputeProviderStatusAdmin({
        disputeId,
        staffAdminId: adminUser.uid,
        staffAdminName: adminUser.name || adminUser.email,
      });
      if (isOwner) {
        res.json({ ok: true, ...result });
      } else {
        res.json({
          ok: true,
          ...result,
          summary: redactProviderNamesForStaff(result.summary || ''),
          providerResponseLog: redactProviderNamesForStaff(result.providerResponseLog || ''),
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to check service status.';
      res.status(500).json({ error: isOwner ? msg : redactProviderNamesForStaff(msg) });
    }
  });

  // Direct dispute refund execution is STRICTLY OWNER-ONLY (Staff must submit a Refund Request)
  app.post('/api/admin/disputes/:disputeId/refund', verifyOwner, async (req, res) => {
    const disputeId = String(req.params.disputeId || '').trim();
    if (!SAFE_DOC_ID_RE.test(disputeId)) {
      res.status(400).json({ error: 'Invalid dispute ID.' });
      return;
    }
    const ownerUser = res.locals.ownerUser as VerifiedAdminToken;

    const orderSource = req.body?.orderSource === 'service' ? 'service' : 'sms';
    const originalTransactionRef =
      typeof req.body?.originalTransactionRef === 'string'
        ? req.body.originalTransactionRef.trim()
        : typeof req.body?.orderId === 'string'
          ? req.body.orderId.trim()
          : '';
    const transactionRef =
      typeof req.body?.transactionRef === 'string' ? req.body.transactionRef.trim() : undefined;
    const customerUserId =
      typeof req.body?.customerUserId === 'string'
        ? req.body.customerUserId.trim()
        : typeof req.body?.customerUid === 'string'
          ? req.body.customerUid.trim()
          : '';
    const amountNaira = Number(req.body?.amountNaira ?? req.body?.amountRefunded ?? req.body?.amount);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

    try {
      const result = await issueStrictWalletRefund({
        orderSource,
        originalTransactionRef,
        transactionRef,
        customerUserId,
        amountNaira,
        reason,
        notes,
        disputeId,
        staffAdminId: ownerUser.uid,
        staffAdminName: ownerUser.name || ownerUser.email,
        staffAdminEmail: ownerUser.email,
        staffAdminRole: 'owner',
        ipAddress: extractClientIp(req),
      });

      void recordAdminActionLog({
        actorUid: ownerUser.uid,
        actorEmail: ownerUser.email,
        actorRole: 'owner',
        action: 'Issued Wallet Refund',
        target: `${originalTransactionRef} (${result.refundAudit.refundId})`,
        details: `₦${result.refundAudit.amountRefunded.toLocaleString('en-NG')} · ${reason}`,
      });

      res.json({
        ok: true,
        refundAudit: result.refundAudit,
        newCustomerBalanceKobo: result.newCustomerBalanceKobo,
      });
    } catch (err) {
      if (err instanceof RefundValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unable to process refund right now.';
      console.error('[AdminAPI] Dispute refund failed:', msg);
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/admin/disputes/:disputeId/resolve', verifyAdmin, async (req, res) => {
    const disputeId = String(req.params.disputeId || '').trim();
    if (!SAFE_DOC_ID_RE.test(disputeId)) {
      res.status(400).json({ error: 'Invalid dispute ID.' });
      return;
    }
    const adminUser = res.locals.adminUser as VerifiedAdminToken;
    const adminRole = res.locals.adminRole as 'owner' | 'staff';
    const resolutionReason =
      typeof req.body?.resolutionReason === 'string'
        ? req.body.resolutionReason.trim()
        : typeof req.body?.reason === 'string'
          ? req.body.reason.trim()
          : '';
    const resolutionNote =
      typeof req.body?.resolutionNote === 'string'
        ? req.body.resolutionNote.trim()
        : typeof req.body?.notes === 'string'
          ? req.body.notes.trim()
          : '';

    try {
      const result = await markDisputeResolvedAdmin({
        disputeId,
        resolutionReason,
        resolutionNote,
        staffAdminId: adminUser.uid,
        staffAdminName: adminUser.name || adminUser.email,
        staffAdminEmail: adminUser.email,
        staffAdminRole: adminRole,
        ipAddress: extractClientIp(req),
      });
      void recordAdminActionLog({
        actorUid: adminUser.uid,
        actorEmail: adminUser.email,
        actorRole: adminRole,
        action: 'Resolved Customer Dispute',
        target: disputeId,
        details: `${result.resolutionReason}: ${result.resolutionNote}`,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to resolve dispute.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/admin/disputes/:disputeId/reject', verifyAdmin, async (req, res) => {
    const disputeId = String(req.params.disputeId || '').trim();
    if (!SAFE_DOC_ID_RE.test(disputeId)) {
      res.status(400).json({ error: 'Invalid dispute ID.' });
      return;
    }
    const adminUser = res.locals.adminUser as VerifiedAdminToken;
    const adminRole = res.locals.adminRole as 'owner' | 'staff';
    const rejectionReason =
      typeof req.body?.rejectionReason === 'string' ? req.body.rejectionReason.trim() : '';

    try {
      const result = await rejectDisputeAdmin({
        disputeId,
        rejectionReason,
        staffAdminId: adminUser.uid,
        staffAdminName: adminUser.name || adminUser.email,
        staffAdminEmail: adminUser.email,
        staffAdminRole: adminRole,
        ipAddress: extractClientIp(req),
      });
      void recordAdminActionLog({
        actorUid: adminUser.uid,
        actorEmail: adminUser.email,
        actorRole: adminRole,
        action: 'Rejected Customer Dispute',
        target: disputeId,
        details: result.rejectionReason,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reject dispute.';
      res.status(400).json({ error: msg });
    }
  });

  // Direct wallet refund execution is STRICTLY OWNER-ONLY (Staff receives 403)
  app.post('/api/admin/refunds', verifyOwner, async (req, res) => {
    const ownerUser = res.locals.ownerUser as VerifiedAdminToken;
    const orderSource = req.body?.orderSource === 'service' ? 'service' : 'sms';
    const originalTransactionRef =
      typeof req.body?.originalTransactionRef === 'string'
        ? req.body.originalTransactionRef.trim()
        : typeof req.body?.orderId === 'string'
          ? req.body.orderId.trim()
          : '';
    const transactionRef =
      typeof req.body?.transactionRef === 'string' ? req.body.transactionRef.trim() : undefined;
    const customerUserId =
      typeof req.body?.customerUserId === 'string'
        ? req.body.customerUserId.trim()
        : typeof req.body?.customerUid === 'string'
          ? req.body.customerUid.trim()
          : '';
    const amountNaira = Number(req.body?.amountNaira ?? req.body?.amountRefunded ?? req.body?.amount);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
    const disputeId =
      typeof req.body?.disputeId === 'string' && SAFE_DOC_ID_RE.test(req.body.disputeId.trim())
        ? req.body.disputeId.trim()
        : null;

    try {
      const result = await issueStrictWalletRefund({
        orderSource,
        originalTransactionRef,
        transactionRef,
        customerUserId,
        amountNaira,
        reason,
        notes,
        disputeId,
        staffAdminId: ownerUser.uid,
        staffAdminName: ownerUser.name || ownerUser.email,
        staffAdminEmail: ownerUser.email,
        staffAdminRole: 'owner',
        ipAddress: extractClientIp(req),
      });

      void recordAdminActionLog({
        actorUid: ownerUser.uid,
        actorEmail: ownerUser.email,
        actorRole: 'owner',
        action: 'Issued Wallet Refund',
        target: `${originalTransactionRef} (${result.refundAudit.refundId})`,
        details: `₦${result.refundAudit.amountRefunded.toLocaleString('en-NG')} · ${reason}`,
      });

      res.status(201).json({
        ok: true,
        refundAudit: result.refundAudit,
        newCustomerBalanceKobo: result.newCustomerBalanceKobo,
      });
    } catch (err) {
      if (err instanceof RefundValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unable to issue refund.';
      res.status(500).json({ error: msg });
    }
  });

  // Staff/Admin Refund Request Submission (ZERO money moves; sends instant Owner email alert)
  app.post('/api/admin/refund-requests', verifyAdmin, async (req, res) => {
    const adminUser = res.locals.adminUser as VerifiedAdminToken;
    const adminRole = res.locals.adminRole as 'owner' | 'staff';
    const orderSource = req.body?.orderSource === 'service' ? 'service' : 'sms';
    const orderId =
      typeof req.body?.orderId === 'string'
        ? req.body.orderId.trim()
        : typeof req.body?.originalTransactionRef === 'string'
          ? req.body.originalTransactionRef.trim()
          : '';
    const transactionRef =
      typeof req.body?.transactionRef === 'string' ? req.body.transactionRef.trim() : undefined;
    const customerUserId =
      typeof req.body?.customerUserId === 'string'
        ? req.body.customerUserId.trim()
        : typeof req.body?.customerUid === 'string'
          ? req.body.customerUid.trim()
          : '';
    const amountNaira = Number(req.body?.amountNaira ?? req.body?.amountRefunded ?? req.body?.amount);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
    const disputeId =
      typeof req.body?.disputeId === 'string' && SAFE_DOC_ID_RE.test(req.body.disputeId.trim())
        ? req.body.disputeId.trim()
        : null;
    const allowedServices: DisputeServiceType[] = [
      'SMS',
      'Airtime',
      'Data',
      'Electricity',
      'Cable',
      'Gift Card',
    ];
    const rawServiceType = typeof req.body?.serviceType === 'string' ? req.body.serviceType.trim() : '';
    const serviceType = allowedServices.includes(rawServiceType as DisputeServiceType)
      ? (rawServiceType as DisputeServiceType)
      : undefined;

    try {
      const requestRecord = await submitRefundRequestAdmin({
        orderSource,
        orderId,
        transactionRef,
        serviceType,
        customerUserId,
        amountNaira,
        reason,
        notes,
        disputeId,
        staffAdminId: adminUser.uid,
        staffAdminName: adminUser.name || adminUser.email,
        staffAdminEmail: adminUser.email,
        staffAdminRole: adminRole,
        ipAddress: extractClientIp(req),
      });

      void recordAdminActionLog({
        actorUid: adminUser.uid,
        actorEmail: adminUser.email,
        actorRole: adminRole,
        action: 'Submitted Refund Request to Owner',
        target: `${orderId} (${requestRecord.id})`,
        details: `Pending Owner Approval · ₦${requestRecord.amountNaira.toLocaleString('en-NG')} · ${reason}`,
      });

      res.status(201).json({
        ok: true,
        refundRequest: requestRecord,
      });
    } catch (err) {
      if (err instanceof RefundValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unable to submit refund request.';
      res.status(500).json({ error: msg });
    }
  });

  // Strict Owner-Only Pending Refund Approvals Hub
  app.get('/api/admin/refund-requests', verifyOwner, async (_req, res) => {
    try {
      const requests = await listRefundRequestsOwnerOnly();
      res.json({ ok: true, requests });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load pending refund approvals.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/admin/refund-requests/:requestId/approve', verifyOwner, async (req, res) => {
    const requestId = String(req.params.requestId || '').trim();
    if (!SAFE_DOC_ID_RE.test(requestId)) {
      res.status(400).json({ error: 'Invalid refund request ID.' });
      return;
    }
    const ownerUser = res.locals.ownerUser as VerifiedAdminToken;
    try {
      const result = await approveRefundRequestOwnerOnly({
        requestId,
        ownerUid: ownerUser.uid,
        ownerName: ownerUser.name || ownerUser.email,
        ownerEmail: ownerUser.email,
        ipAddress: extractClientIp(req),
      });

      void recordAdminActionLog({
        actorUid: ownerUser.uid,
        actorEmail: ownerUser.email,
        actorRole: 'owner',
        action: 'Approved Refund Request',
        target: `${requestId} -> ${result.refundAudit.refundId}`,
        details: `Credited ₦${result.refundAudit.amountRefunded.toLocaleString('en-NG')} to ${result.refundAudit.maskedCustomerEmail}`,
      });

      res.json({
        ok: true,
        request: result.request,
        refundAudit: result.refundAudit,
        newCustomerBalanceKobo: result.newCustomerBalanceKobo,
      });
    } catch (err) {
      if (err instanceof RefundValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unable to approve refund request.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/admin/refund-requests/:requestId/reject', verifyOwner, async (req, res) => {
    const requestId = String(req.params.requestId || '').trim();
    if (!SAFE_DOC_ID_RE.test(requestId)) {
      res.status(400).json({ error: 'Invalid refund request ID.' });
      return;
    }
    const ownerUser = res.locals.ownerUser as VerifiedAdminToken;
    const rejectionNote =
      typeof req.body?.rejectionNote === 'string' ? req.body.rejectionNote.trim() : '';

    try {
      const updated = await rejectRefundRequestOwnerOnly({
        requestId,
        rejectionNote,
        ownerUid: ownerUser.uid,
        ownerName: ownerUser.name || ownerUser.email,
        ownerEmail: ownerUser.email,
        ipAddress: extractClientIp(req),
      });

      void recordAdminActionLog({
        actorUid: ownerUser.uid,
        actorEmail: ownerUser.email,
        actorRole: 'owner',
        action: 'Rejected Refund Request',
        target: requestId,
        details: updated.rejectionNote || 'Declined by Owner (zero wallet credit moved)',
      });

      res.json({ ok: true, request: updated });
    } catch (err) {
      if (err instanceof RefundValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unable to reject refund request.';
      res.status(500).json({ error: msg });
    }
  });

  // Strict Owner-only immutable Staff Activity Log & Refund Logs viewer (Staff receives 403)
  app.get('/api/admin/staff-activity-logs', verifyOwner, async (_req, res) => {
    try {
      const data = await getStaffActivityLogsOwnerOnly();
      res.json({
        ok: true,
        logs: data.logs,
        refundAudits: data.refundAudits,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load staff activity logs.';
      res.status(500).json({ error: msg });
    }
  });

  // =========================================================================
  // Owner-Only Protected Admin Endpoints (strict verifyOwner middleware)
  // =========================================================================
  const handleOwnerPricingUpdate = async (req: express.Request, res: express.Response) => {
    const ownerUser = res.locals.ownerUser as VerifiedAdminToken;
    const exchangeRateNgn = Math.round(Number(req.body?.exchangeRateNgn));
    const markupNgn = Math.round(Number(req.body?.markupNgn));
    const rawAirtime =
      req.body?.airtimeMarkupPercent === undefined ? 0 : Number(req.body?.airtimeMarkupPercent);
    const airtimeMarkupPercent = Math.round(rawAirtime * 10) / 10;
    const dataMarkupNgn = Math.round(
      req.body?.dataMarkupNgn === undefined ? 50 : Number(req.body?.dataMarkupNgn)
    );
    const billsFeeNgn = Math.round(
      req.body?.billsFeeNgn === undefined ? 100 : Number(req.body?.billsFeeNgn)
    );
    const socialMarkupPercent = Math.round(
      req.body?.socialMarkupPercent === undefined ? 65 : Number(req.body?.socialMarkupPercent)
    );
    const bankName = req.body?.bankName;
    const smsProvider = req.body?.smsProvider;

    if (!Number.isFinite(exchangeRateNgn) || exchangeRateNgn < 100 || exchangeRateNgn > 10000) {
      res.status(400).json({ error: 'exchangeRateNgn must be between 100 and 10000.' });
      return;
    }
    if (!Number.isFinite(markupNgn) || markupNgn < 0 || markupNgn > 50000) {
      res.status(400).json({ error: 'markupNgn must be between 0 and 50000.' });
      return;
    }
    if (
      !Number.isFinite(airtimeMarkupPercent) ||
      airtimeMarkupPercent < -5 ||
      airtimeMarkupPercent > 20
    ) {
      res.status(400).json({ error: 'airtimeMarkupPercent must be between -5% and 20%.' });
      return;
    }
    if (!Number.isFinite(dataMarkupNgn) || dataMarkupNgn < 0 || dataMarkupNgn > 5000) {
      res.status(400).json({ error: 'dataMarkupNgn must be between ₦0 and ₦5,000.' });
      return;
    }
    if (!Number.isFinite(billsFeeNgn) || billsFeeNgn < 0 || billsFeeNgn > 5000) {
      res.status(400).json({ error: 'billsFeeNgn must be between ₦0 and ₦5,000.' });
      return;
    }
    if (
      !Number.isFinite(socialMarkupPercent) ||
      socialMarkupPercent < 0 ||
      socialMarkupPercent > 500
    ) {
      res.status(400).json({ error: 'socialMarkupPercent must be between 0% and 500%.' });
      return;
    }
    if (bankName !== 'Wema Bank' && bankName !== 'Moniepoint') {
      res.status(400).json({ error: 'Invalid bankName.' });
      return;
    }
    if (
      smsProvider !== '5sim' &&
      smsProvider !== 'sms-activate' &&
      smsProvider !== 'daisysms' &&
      smsProvider !== 'smspool'
    ) {
      res.status(400).json({ error: 'Invalid smsProvider.' });
      return;
    }

    try {
      await savePlatformPricingAdmin(ownerUser.uid, {
        exchangeRateNgn,
        markupNgn,
        airtimeMarkupPercent,
        dataMarkupNgn,
        billsFeeNgn,
        socialMarkupPercent,
        bankName,
        smsProvider,
      });
      clearSocialCatalogCache();
      void recordAdminActionLog({
        actorUid: ownerUser.uid,
        actorEmail: ownerUser.email,
        actorRole: 'owner',
        action: 'Updated Pricing & Provider',
        target: smsProvider,
        details: `Rate ₦${exchangeRateNgn}/$, SMS +₦${markupNgn}, Airtime ${airtimeMarkupPercent >= 0 ? '+' : ''}${airtimeMarkupPercent}%, Data +₦${dataMarkupNgn}, Bills +₦${billsFeeNgn}, Social +${socialMarkupPercent}%, Bank ${bankName}`,
      });
      res.json({
        ok: true,
        settings: {
          exchangeRateNgn,
          markupNgn,
          airtimeMarkupPercent,
          dataMarkupNgn,
          billsFeeNgn,
          socialMarkupPercent,
          bankName,
          smsProvider,
          updatedBy: ownerUser.uid,
          updatedAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save pricing settings.';
      res.status(500).json({ error: msg });
    }
  };

  app.post('/api/admin/pricing', verifyOwner, handleOwnerPricingUpdate);
  app.put('/api/admin/pricing', verifyOwner, handleOwnerPricingUpdate);

  app.post('/api/admin/staff/invite', verifyOwner, async (req, res) => {
    const ownerUser = res.locals.ownerUser as VerifiedAdminToken;
    const targetEmail =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    if (!isValidEmailAddress(targetEmail)) {
      res.status(400).json({ error: 'Please provide a valid staff email address.' });
      return;
    }
    if (isOwnerEmail(targetEmail)) {
      res.status(400).json({ error: 'That email already belongs to the platform Owner.' });
      return;
    }

    try {
      const invite = await createStaffInviteAdmin(ownerUser.uid, targetEmail);
      const baseOrigin = resolvePublicAppBaseUrl(req) || 'https://sms.twele.co';
      const inviteUrl = `${baseOrigin}/?staff_invite=${encodeURIComponent(invite.token)}&email=${encodeURIComponent(invite.email)}`;

      let emailSent = false;
      try {
        const mailRes = await sendStaffInviteEmail({
          to: invite.email,
          inviteUrl,
          invitedByEmail: ownerUser.email,
        });
        emailSent = mailRes.sent;
      } catch (mailErr) {
        const mailMsg = mailErr instanceof Error ? mailErr.message : String(mailErr);
        console.warn('[AdminAPI] Staff invite Resend email failed:', mailMsg);
      }

      void recordAdminActionLog({
        actorUid: ownerUser.uid,
        actorEmail: ownerUser.email,
        actorRole: 'owner',
        action: 'Invited Staff Member',
        target: targetEmail,
        details: emailSent
          ? 'Generated one-time Staff setup link and emailed via Resend'
          : 'Generated one-time Staff setup link',
      });
      res.status(201).json({ ok: true, invite, inviteUrl, emailSent });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to create staff invite.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/admin/staff/revoke', verifyOwner, async (req, res) => {
    const ownerUser = res.locals.ownerUser as VerifiedAdminToken;
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!/^[a-zA-Z0-9_-]{16,128}$/.test(token)) {
      res.status(400).json({ error: 'Invalid invite token.' });
      return;
    }
    try {
      await revokeStaffInviteAdmin(token);
      void recordAdminActionLog({
        actorUid: ownerUser.uid,
        actorEmail: ownerUser.email,
        actorRole: 'owner',
        action: 'Revoked Staff Invite',
        target: token.slice(0, 14),
        details: 'Revoked pending Staff invitation',
      });
      res.json({ ok: true, token });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to revoke invite.';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/admin/staff/:uid', verifyOwner, async (req, res) => {
    const ownerUser = res.locals.ownerUser as VerifiedAdminToken;
    const targetUid = String(req.params.uid || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
      res.status(400).json({ error: 'Invalid staff UID.' });
      return;
    }
    if (targetUid === ownerUser.uid) {
      res.status(400).json({ error: 'Owner account cannot be removed.' });
      return;
    }
    try {
      await removeStaffAccountAdmin(targetUid);
      void recordAdminActionLog({
        actorUid: ownerUser.uid,
        actorEmail: ownerUser.email,
        actorRole: 'owner',
        action: 'Removed Staff Role',
        target: targetUid,
        details: 'Revoked Staff Admin permissions',
      });
      res.json({ ok: true, uid: targetUid });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to remove staff account.';
      res.status(500).json({ error: msg });
    }
  });

  // Profile picture upload & serving (available to all authenticated Users, Staff, and Owner)
  const AVATARS_DIR = path.join(DATA_DIR, 'avatars');
  const SAFE_UID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

  app.post('/api/profile/avatar', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    const requestedUid = typeof req.body?.uid === 'string' ? req.body.uid.trim() : '';
    const uid = authUser ? authUser.uid : requestedUid;
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl.trim() : '';

    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to upload a profile picture.' });
      return;
    }

    if (requestedUid && requestedUid !== authUser.uid) {
      res.status(403).json({ error: 'You can only update your own profile picture.' });
      return;
    }

    if (!SAFE_UID_PATTERN.test(uid)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }

    const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      res.status(400).json({ error: 'Please upload a valid JPEG, PNG, or WebP image.' });
      return;
    }

    const ext = match[1] === 'jpg' ? 'jpeg' : match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 400_000) {
      res.status(400).json({ error: 'Image is too large. Please choose a smaller photo.' });
      return;
    }

    try {
      if (!fs.existsSync(AVATARS_DIR)) {
        fs.mkdirSync(AVATARS_DIR, { recursive: true });
      }
      for (const oldExt of ['jpeg', 'png', 'webp']) {
        const oldPath = path.resolve(AVATARS_DIR, `${uid}.${oldExt}`);
        if (
          oldExt !== ext &&
          oldPath.startsWith(AVATARS_DIR + path.sep) &&
          fs.existsSync(oldPath)
        ) {
          fs.unlinkSync(oldPath);
        }
      }
      const targetPath = path.resolve(AVATARS_DIR, `${uid}.${ext}`);
      if (!targetPath.startsWith(AVATARS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid avatar path.' });
        return;
      }
      fs.writeFileSync(targetPath, buffer);
      const photoURL = `/api/avatars/${uid}?v=${Date.now()}`;
      if (isAdminFirestoreConfigured()) {
        try {
          const { FieldValue } = await import('firebase-admin/firestore');
          await getAdminDb().collection('users').doc(uid).set(
            { photoURL, updatedAt: FieldValue.serverTimestamp() },
            { merge: true }
          );
        } catch {
          // Client will also persist photoURL via Firestore SDK
        }
      }
      res.json({ ok: true, photoURL });
    } catch {
      res.status(500).json({ error: 'Unable to save profile picture right now.' });
    }
  });

  app.get('/api/avatars/:uid', (req, res) => {
    const uid = String(req.params.uid || '').trim();
    if (!SAFE_UID_PATTERN.test(uid)) {
      res.status(400).end();
      return;
    }
    const candidates: Array<{ ext: string; mime: string }> = [
      { ext: 'jpeg', mime: 'image/jpeg' },
      { ext: 'png', mime: 'image/png' },
      { ext: 'webp', mime: 'image/webp' },
    ];
    for (const { ext, mime } of candidates) {
      const filePath = path.resolve(AVATARS_DIR, `${uid}.${ext}`);
      if (filePath.startsWith(AVATARS_DIR + path.sep) && fs.existsSync(filePath)) {
        res.setHeader('Content-Type', mime);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.sendFile(filePath);
        return;
      }
    }
    res.status(404).end();
  });

  // Monnify Dedicated Virtual Account Routes (Moniepoint Automated Funding)
  app.get('/api/monnify/virtual-account', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to view your Moniepoint account.' });
      return;
    }

    const config = getMonnifyConfigStatus();
    try {
      const account = await getStoredMoniepointAccount(authUser.uid);
      res.json({
        configured: config.configured,
        account,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[Monnify] Failed loading virtual account for ${authUser.uid}:`, message);
      res.json({
        configured: config.configured,
        account: null,
      });
    }
  });

  app.post('/api/monnify/virtual-account', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to generate a Moniepoint account.' });
      return;
    }

    if (!isAdminFirestoreConfigured()) {
      console.error('[Monnify] FIREBASE_SERVICE_ACCOUNT is not configured on the server.');
      res.status(500).json({ error: 'Server database credentials are not configured yet.' });
      return;
    }

    try {
      const existing = await getStoredMoniepointAccount(authUser.uid);
      if (existing) {
        res.json({ account: existing });
        return;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[Monnify] Error checking existing account for ${authUser.uid}:`, message);
    }

    const customerName =
      typeof req.body?.fullName === 'string' && req.body.fullName.trim()
        ? req.body.fullName.trim().slice(0, 80)
        : authUser.name || authUser.email.split('@')[0] || 'Twele User';
    const idType = req.body?.idType === 'bvn' ? 'bvn' : 'nin';
    const idNumber = typeof req.body?.idNumber === 'string' ? req.body.idNumber.trim() : '';

    if (!/^\d{11}$/.test(idNumber.replace(/\s+/g, ''))) {
      res.status(400).json({ error: 'Please enter a valid 11-digit NIN or BVN.' });
      return;
    }

    try {
      const account = await createMoniepointReservedAccount({
        userId: authUser.uid,
        customerName,
        customerEmail: authUser.email || `${authUser.uid}@sms.twele.co`,
        idType,
        idNumber,
      });

      await saveMoniepointVirtualAccount(account);
      console.log(
        `[Monnify] Generated Moniepoint account ${account.accountNumber} for user ${authUser.uid}.`
      );
      res.status(201).json({ account });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[Monnify] Account generation failed for ${authUser.uid}:`, message);
      res.status(502).json({
        error: message || 'Unable to generate your Moniepoint virtual account right now.',
      });
    }
  });

  // Paystack Live Payment Gateway Routes (wallets are ONLY credited by POST /api/webhook/paystack)
  app.get('/api/paystack/status', (_req, res) => {
    const psk = getPaystackConfigStatus();
    res.json({
      ...psk,
      adminReady: isAdminFirestoreConfigured(),
    });
  });

  app.post('/api/paystack/initialize', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to top up your wallet.' });
      return;
    }

    const rawAmount = req.body?.amount ?? req.body?.amountNaira;
    const amountNaira = Math.round(Number(rawAmount));
    if (
      !Number.isFinite(amountNaira) ||
      amountNaira < PAYSTACK_MIN_DEPOSIT_NAIRA ||
      amountNaira > PAYSTACK_MAX_DEPOSIT_NAIRA
    ) {
      res.status(400).json({
        error: `Deposit amount must be between ₦${PAYSTACK_MIN_DEPOSIT_NAIRA.toLocaleString('en-NG')} and ₦${PAYSTACK_MAX_DEPOSIT_NAIRA.toLocaleString('en-NG')}.`,
      });
      return;
    }

    if (!isAdminFirestoreConfigured()) {
      console.error(
        '[Paystack Initialize] FIREBASE_SERVICE_ACCOUNT is not configured on the server.'
      );
      res.status(500).json({ error: 'Payment service is not fully configured on the server.' });
      return;
    }

    const ALLOWED_PAYSTACK_CHANNELS = new Set<PaystackChannel>([
      'bank_transfer',
      'card',
      'bank',
      'ussd',
    ]);
    const requestedChannels: PaystackChannel[] = [];
    if (Array.isArray(req.body?.channels)) {
      for (const ch of req.body.channels) {
        const normalized = String(ch || '').trim().toLowerCase() as PaystackChannel;
        if (ALLOWED_PAYSTACK_CHANNELS.has(normalized) && !requestedChannels.includes(normalized)) {
          requestedChannels.push(normalized);
        }
      }
    }
    const paymentMethod = String(req.body?.paymentMethod || '').trim().toLowerCase();
    if (requestedChannels.length === 0 && paymentMethod === 'bank_transfer') {
      requestedChannels.push('bank_transfer');
    } else if (requestedChannels.length === 0 && paymentMethod === 'card') {
      requestedChannels.push('card');
    }

    const isDirectBankTransfer =
      requestedChannels.length === 1 && requestedChannels[0] === 'bank_transfer';

    const email = authUser.email || `${authUser.uid}@sms.twele.co`;
    const reference = buildPaystackReference();

    try {
      await createPendingPaystackTransaction({
        userId: authUser.uid,
        email,
        amount: amountNaira,
        reference,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(
        `[Paystack Initialize] Failed to save pending Firestore transaction for user ${authUser.uid}:`,
        message
      );
      res.status(500).json({ error: 'Unable to create deposit record right now.' });
      return;
    }

    if (isDirectBankTransfer) {
      try {
        const direct = await initializePaystackDirectBankTransfer({
          email,
          amountNaira,
          reference,
          userId: authUser.uid,
        });

        console.log(
          `[Paystack Direct Bank Transfer] Issued ${direct.bankName} account for ₦${amountNaira} (user ${authUser.uid}, ref: ${direct.reference}).`
        );
        res.status(201).json({
          mode: 'bank_transfer',
          reference: direct.reference,
          amount: direct.amountNaira,
          bankName: direct.bankName,
          accountNumber: direct.accountNumber,
          accountName: direct.accountName,
          expiresAt: direct.expiresAt,
          channels: ['bank_transfer'],
        });
        return;
      } catch (directErr) {
        const directMsg = directErr instanceof Error ? directErr.message : String(directErr);
        console.warn(
          `[Paystack Direct Bank Transfer] Charge API unavailable for ref ${reference}, falling back to hosted bank_transfer checkout:`,
          directMsg
        );
        await markPaystackTransactionFailed(reference, `Direct charge fallback: ${directMsg}`);

        const fallbackRef = buildPaystackReference();
        try {
          await createPendingPaystackTransaction({
            userId: authUser.uid,
            email,
            amount: amountNaira,
            reference: fallbackRef,
          });
          const baseUrl = resolvePublicAppBaseUrl(req);
          const initialized = await initializePaystackTransaction({
            email,
            amountNaira,
            reference: fallbackRef,
            userId: authUser.uid,
            callbackUrl: `${baseUrl}/?paystack_callback=1&reference=${encodeURIComponent(fallbackRef)}`,
            channels: ['bank_transfer'],
          });
          res.status(201).json({
            mode: 'checkout',
            authorization_url: initialized.authorization_url,
            reference: initialized.reference,
            amount: initialized.amountNaira,
            channels: ['bank_transfer'],
          });
          return;
        } catch (fallbackErr) {
          const fallbackMsg =
            fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
          await markPaystackTransactionFailed(fallbackRef, fallbackMsg);
          res.status(502).json({
            error: fallbackMsg || 'Unable to initialize bank transfer right now.',
          });
          return;
        }
      }
    }

    try {
      const baseUrl = resolvePublicAppBaseUrl(req);
      const initialized = await initializePaystackTransaction({
        email,
        amountNaira,
        reference,
        userId: authUser.uid,
        callbackUrl: `${baseUrl}/?paystack_callback=1&reference=${encodeURIComponent(reference)}`,
        ...(requestedChannels.length > 0 ? { channels: requestedChannels } : {}),
      });

      console.log(
        `[Paystack Initialize] Created pending deposit of ₦${amountNaira} for user ${authUser.uid} (ref: ${reference}).`
      );
      res.status(201).json({
        mode: 'checkout',
        authorization_url: initialized.authorization_url,
        reference: initialized.reference,
        amount: initialized.amountNaira,
        ...(requestedChannels.length > 0 ? { channels: requestedChannels } : {}),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(
        `[Paystack Initialize] Paystack API error for user ${authUser.uid} (ref: ${reference}):`,
        message
      );
      await markPaystackTransactionFailed(reference, message);
      res.status(502).json({
        error: message || 'Unable to initialize Paystack checkout right now.',
      });
    }
  });

  app.post('/api/paystack/verify', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to verify your deposit.' });
      return;
    }

    if (!isAdminFirestoreConfigured()) {
      res.status(500).json({ error: 'Payment verification is not fully configured on the server.' });
      return;
    }

    const reference = String(req.body?.reference || '').trim();
    if (!isValidPaystackReference(reference)) {
      res.status(400).json({ error: 'Invalid payment reference.' });
      return;
    }

    try {
      const db = getAdminDb();
      const txSnap = await db.collection('paystackTransactions').doc(reference).get();
      const txData = txSnap.exists ? txSnap.data() || {} : null;

      if (txData && String(txData.userId || '').trim() !== authUser.uid) {
        res.status(403).json({ error: 'You do not have permission to verify this deposit.' });
        return;
      }

      if (txData && String(txData.status || '') === 'success') {
        res.status(200).json({
          credited: true,
          alreadyProcessed: true,
          reference,
          amount: Number(txData.creditedAmountNaira ?? txData.amount ?? 0),
          message: 'Your deposit has already been credited to your wallet.',
        });
        return;
      }

      const check = await checkPaystackTransactionStatus(reference);
      if (!check.verified) {
        res.status(200).json({
          credited: false,
          status: check.status,
          reference,
          message:
            'We have not received confirmation from your bank yet. Please wait a moment and try again.',
        });
        return;
      }

      const verified = check.transaction;

      // If no pre-existing Firestore doc existed, enforce ownership via Paystack verified metadata/email
      if (!txData) {
        const metaMatches = verified.metadataUserId === authUser.uid;
        const emailMatches =
          Boolean(authUser.email) &&
          verified.customerEmail.trim().toLowerCase() === authUser.email!.trim().toLowerCase();
        if (!metaMatches && !emailMatches) {
          res.status(403).json({ error: 'You do not have permission to verify this deposit.' });
          return;
        }
      }

      const settlement = await settlePaystackTransactionAtomically({
        reference: verified.reference,
        paystackTransactionId: verified.id,
        verifiedCurrency: verified.currency,
        verifiedAmountSubunit: verified.amountSubunit,
        verifiedAmountMajor: verified.amountMajor,
        verifiedRequestedAmountSubunit: verified.requestedAmountSubunit,
        channel: verified.channel,
        paidAt: verified.paidAt,
        customerEmail: verified.customerEmail,
        metadataUserId: verified.metadataUserId || authUser.uid,
      });

      if (settlement.status === 'credited') {
        res.status(200).json({
          credited: true,
          reference: settlement.reference,
          amount: settlement.amountNaira,
          newBalanceKobo: settlement.newBalanceKobo,
          message: `₦${settlement.amountNaira.toLocaleString('en-NG')} has been confirmed and credited to your wallet!`,
        });
        return;
      }

      if (settlement.status === 'already_credited') {
        res.status(200).json({
          credited: true,
          alreadyProcessed: true,
          reference: settlement.reference,
          amount: Number(txData?.creditedAmountNaira ?? txData?.amount ?? verified.amountMajor ?? 0),
          message: 'Your deposit has been confirmed and credited to your wallet!',
        });
        return;
      }

      if (settlement.status === 'amount_mismatch') {
        res.status(409).json({
          credited: false,
          error:
            'The transferred amount did not match the exact deposit amount. Please contact Support with your payment reference.',
        });
        return;
      }

      res.status(200).json({
        credited: false,
        status: settlement.status,
        message: 'Deposit is still being processed. Please check again shortly.',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[Paystack Verify] Error verifying reference ${reference}:`, message);
      res.status(502).json({
        error: 'Unable to check bank transfer status right now. Please try again in a moment.',
      });
    }
  });

  // Sweep recent pending Paystack deposits for the signed-in user (pull-to-refresh / app open)
  app.post('/api/paystack/sync-pending', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to sync your deposits.' });
      return;
    }

    if (!isAdminFirestoreConfigured()) {
      res.status(500).json({ error: 'Payment sync is not fully configured on the server.' });
      return;
    }

    try {
      const db = getAdminDb();
      // Fetch up to 100 pending/unsettled docs for this user so older unpaid attempts never hide new deposits
      const userTxSnap = await db
        .collection('paystackTransactions')
        .where('userId', '==', authUser.uid)
        .limit(100)
        .get();

      if (userTxSnap.empty) {
        res.status(200).json({
          ok: true,
          checkedCount: 0,
          creditedCount: 0,
          totalCreditedNaira: 0,
          creditedReferences: [],
        });
        return;
      }

      const cutoffMs = Date.now() - 48 * 60 * 60 * 1000;
      const candidates = userTxSnap.docs
        .map((docSnap) => {
          const d = docSnap.data() || {};
          const status = String(d.status || '');
          const ref = String(d.reference || docSnap.id || '').trim();
          const rawCreated = d.createdAt;
          let createdMs = 0;
          if (rawCreated && typeof rawCreated.toMillis === 'function') {
            createdMs = rawCreated.toMillis();
          } else if (typeof rawCreated === 'string') {
            const parsed = Date.parse(rawCreated);
            if (Number.isFinite(parsed)) createdMs = parsed;
          }
          if (!createdMs) {
            const tsMatch = ref.match(/twelesms-(?:psk|momo)-(\d{12,14})-/);
            if (tsMatch) {
              const parsedTs = Number(tsMatch[1]);
              if (Number.isFinite(parsedTs)) createdMs = parsedTs;
            }
          }
          return { ref, status, createdMs };
        })
        .filter(
          (item) =>
            (item.status === 'pending' || item.status === 'amount_mismatch') &&
            isValidPaystackReference(item.ref) &&
            item.createdMs >= cutoffMs
        )
        .sort((a, b) => b.createdMs - a.createdMs)
        .slice(0, 8);

      let totalCreditedNaira = 0;
      let latestBalanceKobo: number | undefined;
      const creditedReferences: string[] = [];

      for (const item of candidates) {
        try {
          const check = await checkPaystackTransactionStatus(item.ref);
          if (!check.verified) continue;

          const verified = check.transaction;
          const settlement = await settlePaystackTransactionAtomically({
            reference: verified.reference,
            paystackTransactionId: verified.id,
            verifiedCurrency: verified.currency,
            verifiedAmountSubunit: verified.amountSubunit,
            verifiedAmountMajor: verified.amountMajor,
            verifiedRequestedAmountSubunit: verified.requestedAmountSubunit,
            channel: verified.channel,
            paidAt: verified.paidAt,
            customerEmail: verified.customerEmail,
            metadataUserId: verified.metadataUserId || authUser.uid,
          });

          if (settlement.status === 'credited') {
            totalCreditedNaira += settlement.amountNaira;
            latestBalanceKobo = settlement.newBalanceKobo;
            creditedReferences.push(settlement.reference);
            console.log(
              `[Paystack Sync] Credited ₦${settlement.amountNaira} to user ${authUser.uid} (ref: ${settlement.reference}).`
            );
          }
        } catch (itemErr) {
          const msg = itemErr instanceof Error ? itemErr.message : String(itemErr);
          console.warn(`[Paystack Sync] Skipping reference ${item.ref}:`, msg);
        }
      }

      res.status(200).json({
        ok: true,
        checkedCount: candidates.length,
        creditedCount: creditedReferences.length,
        totalCreditedNaira,
        creditedReferences,
        ...(typeof latestBalanceKobo === 'number' ? { newBalanceKobo: latestBalanceKobo } : {}),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[Paystack Sync] Error syncing pending deposits for ${authUser.uid}:`, message);
      res.status(500).json({ error: 'Unable to check pending deposits right now.' });
    }
  });

  // Ghana Mobile Money via Paystack (GHS -> Wallet NGN, credited ONLY by POST /api/webhook/paystack)
  app.post('/api/paystack/momo/initialize', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to top up via Mobile Money.' });
      return;
    }

    const rawGhs = req.body?.amountGhs ?? req.body?.amount;
    const amountGhs = Math.round(Number(rawGhs) * 100) / 100;
    if (
      !Number.isFinite(amountGhs) ||
      amountGhs < PAYSTACK_GH_MIN_GHS ||
      amountGhs > PAYSTACK_GH_MAX_GHS
    ) {
      res.status(400).json({
        error: `Mobile Money deposit must be between GH₵${PAYSTACK_GH_MIN_GHS} and GH₵${PAYSTACK_GH_MAX_GHS.toLocaleString('en-GH')}.`,
      });
      return;
    }

    if (!isAdminFirestoreConfigured()) {
      console.error('[Paystack MoMo] FIREBASE_SERVICE_ACCOUNT is not configured on the server.');
      res.status(500).json({ error: 'Payment service is not fully configured on the server.' });
      return;
    }

    const ghsRate = getGhsToNgnRate();
    const creditAmountNaira = Math.round(amountGhs * ghsRate);
    const email = authUser.email || `${authUser.uid}@sms.twele.co`;
    const reference = buildPaystackMomoReference();

    try {
      await createPendingPaystackTransaction({
        userId: authUser.uid,
        email,
        amount: amountGhs,
        currency: 'GHS',
        creditAmountNaira,
        reference,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(
        `[Paystack MoMo] Failed to save pending Firestore transaction for ${authUser.uid}:`,
        message
      );
      res.status(500).json({ error: 'Unable to create Mobile Money deposit record right now.' });
      return;
    }

    try {
      const baseUrl = resolvePublicAppBaseUrl(req);
      const initialized = await initializePaystackGhanaMomo({
        email,
        amountGhs,
        reference,
        userId: authUser.uid,
        callbackUrl: `${baseUrl}/?paystack_callback=1&reference=${encodeURIComponent(reference)}`,
      });

      console.log(
        `[Paystack MoMo] Created pending GH₵${amountGhs} (₦${creditAmountNaira}) deposit for user ${authUser.uid} (ref: ${reference}).`
      );
      res.status(201).json({
        authorization_url: initialized.authorization_url,
        reference: initialized.reference,
        amountGhs: initialized.amountGhs,
        creditAmountNaira,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(
        `[Paystack MoMo] Paystack API error for user ${authUser.uid} (ref: ${reference}):`,
        message
      );
      await markPaystackTransactionFailed(reference, message);
      res.status(502).json({
        error: message || 'Unable to start Ghana Mobile Money checkout right now.',
      });
    }
  });

  // Customer Support & Wholesale Tickets (Firebase Auth required, account email server-locked)
  app.post('/api/support/tickets', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in again to submit a support ticket.' });
      return;
    }

    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        error: 'Support service is temporarily unavailable on the server.',
        code: 'ADMIN_SDK_NOT_CONFIGURED',
      });
      return;
    }

    const rawType = String(req.body?.ticketType || '').trim().toLowerCase();
    if (rawType !== 'complaint' && rawType !== 'wholesale') {
      res.status(400).json({ error: 'Invalid ticket type.' });
      return;
    }

    const category = String(req.body?.category || '').trim();
    const subject = String(req.body?.subject || '').trim();
    const message = String(req.body?.message || '').trim();
    const orderReference =
      typeof req.body?.orderReference === 'string' ? req.body.orderReference.trim() : '';
    const businessName =
      typeof req.body?.businessName === 'string' ? req.body.businessName.trim() : '';
    const estimatedVolume =
      typeof req.body?.estimatedVolume === 'string' ? req.body.estimatedVolume.trim() : '';
    const targetCountries =
      typeof req.body?.targetCountries === 'string' ? req.body.targetCountries.trim() : '';

    if (!category || category.length > 64) {
      res.status(400).json({ error: 'Please choose a valid ticket category.' });
      return;
    }
    if (!subject || subject.length > 140) {
      res.status(400).json({ error: 'Please enter a short subject (1–140 characters).' });
      return;
    }
    if (message.length < 5 || message.length > 2000) {
      res.status(400).json({ error: 'Please describe your request in 5–2,000 characters.' });
      return;
    }

    let accountEmail = (authUser.email || '').trim().toLowerCase();
    if (!accountEmail) {
      try {
        const userSnap = await getAdminDb().collection('users').doc(authUser.uid).get();
        accountEmail = String(userSnap.data()?.email || '').trim().toLowerCase();
      } catch {
        // Fallback below
      }
    }
    if (!accountEmail) {
      res.status(400).json({ error: 'No verified email address is linked to your account.' });
      return;
    }

    try {
      const { ticketId } = await createUserSupportTicketAdmin({
        userId: authUser.uid,
        ticketType: rawType,
        category,
        subject,
        message,
        contactInfo: accountEmail,
        orderReference: orderReference || undefined,
        businessName: businessName || undefined,
        estimatedVolume: estimatedVolume || undefined,
        targetCountries: targetCountries || undefined,
      });

      res.status(201).json({ ok: true, ticketId });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error(`[Support Tickets] Failed to create ticket for ${authUser.uid}:`, errMsg);
      res.status(500).json({ error: 'Unable to submit your support ticket right now.' });
    }
  });

  app.delete('/api/support/tickets/:ticketId', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in again to delete this ticket.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Service unavailable.', code: 'ADMIN_SDK_NOT_CONFIGURED' });
      return;
    }
    const ticketId = String(req.params.ticketId || '').trim();
    if (!ticketId) {
      res.status(400).json({ error: 'Invalid ticket ID.' });
      return;
    }
    try {
      await deleteUserSupportTicketAdmin(authUser.uid, ticketId);
      res.json({ ok: true });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to remove ticket right now.';
      res.status(400).json({ error: errMsg });
    }
  });

  // Server-backed User Profile & Workspace API (bypasses stale client Firestore rules safely with Bearer auth)
  app.post('/api/user/profile/ensure', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in again to load your profile.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Service unavailable.', code: 'ADMIN_SDK_NOT_CONFIGURED' });
      return;
    }
    try {
      const preferredUsername =
        typeof req.body?.preferredUsername === 'string' ? req.body.preferredUsername : undefined;
      const bodyDisplayName =
        typeof req.body?.displayName === 'string' ? req.body.displayName : undefined;
      const bodyPhotoURL =
        typeof req.body?.photoURL === 'string' ? req.body.photoURL : undefined;

      const profile = await ensureUserProfileAdmin({
        uid: authUser.uid,
        email: authUser.email || '',
        displayName: bodyDisplayName || authUser.name || undefined,
        preferredUsername,
        photoURL: bodyPhotoURL,
      });

      if (profile.username && profile.email) {
        store.usernames[profile.username.toLowerCase()] = {
          email: profile.email.toLowerCase(),
          uid: authUser.uid,
          updatedAt: new Date().toISOString(),
        };
        saveStore(store);
      }

      res.json({ ok: true, profile });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to load your profile right now.';
      res.status(500).json({ error: errMsg });
    }
  });

  app.put('/api/user/profile', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in again to update your profile.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Service unavailable.', code: 'ADMIN_SDK_NOT_CONFIGURED' });
      return;
    }

    const hasDisplayName = typeof req.body?.displayName === 'string';
    const hasUsername = typeof req.body?.username === 'string';
    const hasPhotoURL = Object.prototype.hasOwnProperty.call(req.body || {}, 'photoURL');

    if (!hasDisplayName && !hasUsername && !hasPhotoURL) {
      res.status(400).json({ error: 'No profile fields provided to update.' });
      return;
    }

    try {
      if (hasUsername) {
        const cleanUsername = String(req.body.username || '')
          .trim()
          .toLowerCase()
          .replace(/^@+/, '');
        if (!/^[a-z0-9._-]{3,30}$/.test(cleanUsername)) {
          res.status(400).json({
            error:
              'Username must be 3–30 characters using lowercase letters, numbers, dots, underscores, or hyphens.',
          });
          return;
        }
        const existingOwner = store.usernames[cleanUsername];
        if (existingOwner && existingOwner.uid && existingOwner.uid !== authUser.uid) {
          res.status(409).json({ error: 'That username is already taken.' });
          return;
        }
        for (const [key, rec] of Object.entries(store.usernames)) {
          if (rec.uid === authUser.uid && key !== cleanUsername) {
            delete store.usernames[key];
          }
        }
        store.usernames[cleanUsername] = {
          email: (authUser.email || '').toLowerCase(),
          uid: authUser.uid,
          updatedAt: new Date().toISOString(),
        };
        saveStore(store);
      }

      const profile = await updateUserProfileAdmin({
        uid: authUser.uid,
        displayName: hasDisplayName ? String(req.body.displayName) : undefined,
        username: hasUsername
          ? String(req.body.username).trim().toLowerCase().replace(/^@+/, '')
          : undefined,
        photoURL: hasPhotoURL
          ? req.body.photoURL === null
            ? null
            : String(req.body.photoURL)
          : undefined,
        hasPhotoURL,
      });

      res.json({ ok: true, profile });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to update your profile right now.';
      res.status(400).json({ error: errMsg });
    }
  });

  app.get('/api/user/workspace', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in again to load your workspace.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Service unavailable.', code: 'ADMIN_SDK_NOT_CONFIGURED' });
      return;
    }
    try {
      const workspace = await getUserWorkspaceAdmin(authUser.uid);
      res.json({ ok: true, ...workspace });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to load your workspace right now.';
      res.status(500).json({ error: errMsg });
    }
  });

  app.post('/api/user/channels/provision', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in again to buy or rent a number.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Service unavailable.', code: 'ADMIN_SDK_NOT_CONFIGURED' });
      return;
    }
    const rawType = String(req.body?.type || 'sms').trim();
    const validTypes = new Set(['sms', 'email', 'webhook', 'voice']);
    const rawRentalMode = String(req.body?.rentalMode || 'one_time').trim();
    const validModes = new Set(['one_time', 'rental_7d', 'rental_30d', 'webhook']);
    const address = String(req.body?.address || '').trim();
    const normalizedAddress = String(req.body?.normalizedAddress || address).trim();
    const label = String(req.body?.label || '').trim();
    const region = String(req.body?.region || 'US').trim();
    const platformName = String(req.body?.platformName || 'General').trim();
    const costCents = Number(req.body?.costCents ?? 0);

    if (!validTypes.has(rawType) || !validModes.has(rawRentalMode)) {
      res.status(400).json({ error: 'Invalid channel configuration.' });
      return;
    }
    if (!address || !label || !Number.isFinite(costCents) || costCents < 0) {
      res.status(400).json({ error: 'Missing required number details.' });
      return;
    }

    const rawProvider = typeof req.body?.provider === 'string' ? req.body.provider.trim() : '';
    const allowedProviders = new Set(['5sim', 'sms-activate', 'daisysms', 'smspool', 'simulation']);
    const rawTier = typeof req.body?.rentalTier === 'string' ? req.body.rentalTier.trim() : '';
    const allowedTiers = new Set(['sms', 'premium_sms', 'voice', 'premium_voice']);
    const rawScope = typeof req.body?.serviceScope === 'string' ? req.body.serviceScope.trim() : '';
    const allowedScopes = new Set(['single', 'multiple', 'worldwide']);
    const rawVoice = typeof req.body?.voiceRouting === 'string' ? req.body.voiceRouting.trim() : '';
    const allowedVoice = new Set(['webphone', 'forwarding']);

    try {
      const result = await provisionVirtualChannelAdmin({
        userId: authUser.uid,
        type: rawType as 'sms' | 'email' | 'webhook' | 'voice',
        address,
        normalizedAddress,
        label,
        region,
        platformName,
        rentalMode: rawRentalMode as 'one_time' | 'rental_7d' | 'rental_30d' | 'webhook',
        costCents,
        markupKobo:
          typeof req.body?.markupKobo === 'number' ? req.body.markupKobo : undefined,
        wholesaleKobo:
          typeof req.body?.wholesaleKobo === 'number' ? req.body.wholesaleKobo : undefined,
        rentalTier: allowedTiers.has(rawTier)
          ? (rawTier as 'sms' | 'premium_sms' | 'voice' | 'premium_voice')
          : undefined,
        serviceScope: allowedScopes.has(rawScope)
          ? (rawScope as 'single' | 'multiple' | 'worldwide')
          : undefined,
        voiceRouting: allowedVoice.has(rawVoice)
          ? (rawVoice as 'webphone' | 'forwarding')
          : undefined,
        forwardingNumber:
          typeof req.body?.forwardingNumber === 'string' ? req.body.forwardingNumber : undefined,
        expiresAtMs:
          typeof req.body?.expiresAtMs === 'number' ? req.body.expiresAtMs : null,
        provider: allowedProviders.has(rawProvider)
          ? (rawProvider as '5sim' | 'sms-activate' | 'daisysms' | 'smspool' | 'simulation')
          : undefined,
        providerOrderId:
          typeof req.body?.providerOrderId === 'string' ? req.body.providerOrderId : undefined,
      });
      res.status(201).json({ ok: true, ...result });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to provision number right now.';
      res.status(400).json({ error: errMsg });
    }
  });

  app.post('/api/user/channels/:channelId/renew', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in again to renew your number.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Service unavailable.', code: 'ADMIN_SDK_NOT_CONFIGURED' });
      return;
    }
    const channelId = String(req.params.channelId || '').trim();
    const renewCostCents = Number(req.body?.renewCostCents ?? 0);
    if (!channelId || !Number.isFinite(renewCostCents) || renewCostCents < 0) {
      res.status(400).json({ error: 'Invalid renewal details.' });
      return;
    }
    try {
      const result = await renewRentedChannelAdmin({
        userId: authUser.uid,
        channelId,
        renewCostCents,
        markupKobo:
          typeof req.body?.markupKobo === 'number' ? req.body.markupKobo : undefined,
        wholesaleKobo:
          typeof req.body?.wholesaleKobo === 'number' ? req.body.wholesaleKobo : undefined,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to renew this number right now.';
      res.status(400).json({ error: errMsg });
    }
  });

  app.patch('/api/user/channels/:channelId/voice-routing', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in again to update voice routing.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Service unavailable.', code: 'ADMIN_SDK_NOT_CONFIGURED' });
      return;
    }
    const channelId = String(req.params.channelId || '').trim();
    const voiceRouting = String(req.body?.voiceRouting || '').trim();
    if (!channelId || (voiceRouting !== 'webphone' && voiceRouting !== 'forwarding')) {
      res.status(400).json({ error: 'Invalid voice routing settings.' });
      return;
    }
    try {
      await updateVoiceRoutingAdmin({
        userId: authUser.uid,
        channelId,
        voiceRouting,
        forwardingNumber:
          typeof req.body?.forwardingNumber === 'string' ? req.body.forwardingNumber : null,
      });
      res.json({ ok: true });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to update voice routing right now.';
      res.status(400).json({ error: errMsg });
    }
  });

  app.delete('/api/user/channels/:channelId', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in again to delete this number.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Service unavailable.', code: 'ADMIN_SDK_NOT_CONFIGURED' });
      return;
    }
    const channelId = String(req.params.channelId || '').trim();
    try {
      await deleteChannelAndMessagesAdmin(authUser.uid, channelId);
      res.json({ ok: true });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to remove number right now.';
      res.status(400).json({ error: errMsg });
    }
  });

  app.delete('/api/user/channels/:channelId/messages', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in again to clear messages.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Service unavailable.', code: 'ADMIN_SDK_NOT_CONFIGURED' });
      return;
    }
    const channelId = String(req.params.channelId || '').trim();
    try {
      await clearChannelMessagesAdmin(authUser.uid, channelId);
      res.json({ ok: true });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to clear messages right now.';
      res.status(400).json({ error: errMsg });
    }
  });

  app.post('/api/user/wallet/deduct', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in again to complete this purchase.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Service unavailable.', code: 'ADMIN_SDK_NOT_CONFIGURED' });
      return;
    }
    const costCents = Number(req.body?.costCents ?? 0);
    if (!Number.isFinite(costCents) || costCents <= 0) {
      res.status(400).json({ error: 'Invalid purchase amount.' });
      return;
    }
    try {
      const newBalanceCents = await deductWalletBalanceAdmin(authUser.uid, costCents);
      res.json({ ok: true, newBalanceCents });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to update wallet balance.';
      res.status(400).json({ error: errMsg });
    }
  });

  app.post('/api/user/messages', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in again to save this message.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Service unavailable.', code: 'ADMIN_SDK_NOT_CONFIGURED' });
      return;
    }
    const channelId = String(req.body?.channelId || '').trim();
    const channelType = String(req.body?.channelType || 'sms').trim();
    const to = String(req.body?.to || '').trim();
    const from = String(req.body?.from || '').trim();
    const body = String(req.body?.body || '').trim();
    const validTypes = new Set(['sms', 'email', 'webhook', 'voice']);
    if (!channelId || !validTypes.has(channelType) || !to || !from || !body) {
      res.status(400).json({ error: 'Incomplete verification message payload.' });
      return;
    }
    try {
      const messageId = await recordVerificationMessageAdmin({
        userId: authUser.uid,
        channelId,
        channelType: channelType as 'sms' | 'email' | 'webhook' | 'voice',
        to,
        from,
        subject: typeof req.body?.subject === 'string' ? req.body.subject : null,
        body,
        extractedCode:
          typeof req.body?.extractedCode === 'string' ? req.body.extractedCode : null,
        extractedLink:
          typeof req.body?.extractedLink === 'string' ? req.body.extractedLink : null,
        codePattern: typeof req.body?.codePattern === 'string' ? req.body.codePattern : null,
        rawPayload: typeof req.body?.rawPayload === 'string' ? req.body.rawPayload : '',
      });
      res.status(201).json({ ok: true, messageId });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to record message right now.';
      res.status(400).json({ error: errMsg });
    }
  });

  app.delete('/api/user/messages/:messageId', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in again to delete this message.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Service unavailable.', code: 'ADMIN_SDK_NOT_CONFIGURED' });
      return;
    }
    const messageId = String(req.params.messageId || '').trim();
    try {
      await deleteVerificationMessageAdmin(authUser.uid, messageId);
      res.json({ ok: true });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to delete message right now.';
      res.status(400).json({ error: errMsg });
    }
  });

  app.post('/api/user/orders/:orderId/complete', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in again to complete this order.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Service unavailable.', code: 'ADMIN_SDK_NOT_CONFIGURED' });
      return;
    }
    const orderId = String(req.params.orderId || '').trim();
    const channelId =
      typeof req.body?.channelId === 'string' ? req.body.channelId.trim() : undefined;
    try {
      await completeOrderAdmin(authUser.uid, orderId, channelId);
      res.json({ ok: true });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to complete order right now.';
      res.status(400).json({ error: errMsg });
    }
  });

  app.post('/api/user/orders/:orderId/refund', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in again to cancel and refund this order.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Service unavailable.', code: 'ADMIN_SDK_NOT_CONFIGURED' });
      return;
    }
    const orderId = String(req.params.orderId || '').trim();
    const channelId =
      typeof req.body?.channelId === 'string' ? req.body.channelId.trim() : undefined;
    try {
      const result = await refundOrderAndChannelAdmin({
        userId: authUser.uid,
        orderId,
        channelId,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : 'Unable to cancel and refund this order right now.';
      res.status(400).json({ error: errMsg });
    }
  });

  // Gamified Customer Reward Tiers (Server-Side Silent Spend Tracking — Privacy-Safe Responses Only)
  app.get('/api/user/tiers', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to view your milestone progress.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Service unavailable.', code: 'ADMIN_SDK_NOT_CONFIGURED' });
      return;
    }
    try {
      const tierState = await getUserRewardTierSummaryAdmin(authUser.uid);
      res.json({ ok: true, tierState });
    } catch (err) {
      console.error('[RewardTiers] Failed to load tier summary:', err);
      res.status(500).json({ error: 'Unable to load milestone progress right now.' });
    }
  });

  app.post('/api/user/tiers/claim', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to unlock your milestone reward.' });
      return;
    }
    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Service unavailable.', code: 'ADMIN_SDK_NOT_CONFIGURED' });
      return;
    }

    const rawTierId = req.body?.tierId;
    const requestedTierId =
      typeof rawTierId === 'string' && rawTierId.trim() ? rawTierId.trim() : undefined;

    try {
      const result = await claimUserRewardTierAtomicallyAdmin(authUser.uid, requestedTierId);

      if (result.outcome === 'invalid_tier') {
        res.status(400).json({
          ok: false,
          code: 'INVALID_TIER',
          error: 'Invalid milestone tier selected.',
          tierState: result.tierState,
        });
        return;
      }

      if (result.outcome === 'already_claimed' || result.outcome === 'all_claimed') {
        res.status(409).json({
          ok: false,
          code: 'ALREADY_CLAIMED',
          error: 'This milestone reward has already been unlocked.',
          tierState: result.tierState,
        });
        return;
      }

      if (result.outcome !== 'claimed') {
        res.status(400).json({
          ok: false,
          code: 'THRESHOLD_NOT_MET',
          error: 'Keep completing orders to reach 100% and unlock this reward.',
          tierState: result.tierState,
        });
        return;
      }

      res.json({
        ok: true,
        claimed: true,
        tierId: result.tier.id,
        tierNumber: result.tier.tierNumber,
        tierName: result.tier.tierName,
        shortLabel: result.tier.shortLabel,
        rewardKobo: result.tier.rewardKobo,
        rewardNaira: result.tier.rewardNaira,
        nonWithdrawable: true,
        newBalanceKobo: result.newBalanceKobo,
        tierState: result.tierState,
      });
    } catch (err) {
      console.error('[RewardTiers] Failed to claim tier reward:', err);
      res.status(500).json({ error: 'Unable to unlock reward right now. Please try again.' });
    }
  });

  // Global Crypto Transfer via NOWPayments (USD -> Wallet NGN, credited ONLY by POST /api/webhook/nowpayments)
  app.get('/api/crypto/status', (_req, res) => {
    const cryptoCfg = getCryptoConfigStatus();
    res.json({
      ...cryptoCfg,
      adminReady: isAdminFirestoreConfigured(),
    });
  });

  app.post('/api/crypto/initialize', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to top up via Crypto Transfer.' });
      return;
    }

    const pricing = isAdminFirestoreConfigured()
      ? await getPlatformPricingAdmin().catch(() => null)
      : null;
    const usdRate =
      pricing && Number.isFinite(pricing.exchangeRateNgn) && pricing.exchangeRateNgn >= 500
        ? pricing.exchangeRateNgn
        : getUsdToNgnRate();

    const rawNaira = req.body?.amountNaira;
    const rawUsd = req.body?.amountUsd ?? req.body?.amount;

    let amountUsd = 0;
    let creditAmountNaira = 0;

    if (rawNaira !== undefined && rawNaira !== null && String(rawNaira).trim() !== '') {
      const parsedNaira = Math.round(Number(rawNaira));
      if (!Number.isFinite(parsedNaira) || parsedNaira <= 0) {
        res.status(400).json({ error: 'Enter a valid Naira deposit amount.' });
        return;
      }
      creditAmountNaira = parsedNaira;
      amountUsd = Math.round((parsedNaira / usdRate) * 100) / 100;
    } else {
      amountUsd = Math.round(Number(rawUsd) * 100) / 100;
      creditAmountNaira = Math.round(amountUsd * usdRate);
    }

    const minNaira = Math.ceil(CRYPTO_MIN_DEPOSIT_USD * usdRate);
    const maxNaira = Math.floor(CRYPTO_MAX_DEPOSIT_USD * usdRate);

    if (
      !Number.isFinite(amountUsd) ||
      amountUsd < CRYPTO_MIN_DEPOSIT_USD ||
      amountUsd > CRYPTO_MAX_DEPOSIT_USD
    ) {
      res.status(400).json({
        error: `Crypto deposit must be between ₦${minNaira.toLocaleString('en-NG')} ($${CRYPTO_MIN_DEPOSIT_USD}) and ₦${maxNaira.toLocaleString('en-NG')} ($${CRYPTO_MAX_DEPOSIT_USD}).`,
      });
      return;
    }

    const payCurrency = normalizeAllowedCryptoPayCurrency(req.body?.payCurrency);
    if (!payCurrency) {
      res.status(400).json({
        error:
          'Unsupported cryptocurrency selected. Please choose USDC (BEP20/Solana), USDT (BEP20/TRC20), or LTC.',
      });
      return;
    }

    if (!isAdminFirestoreConfigured()) {
      console.error('[Crypto Initialize] FIREBASE_SERVICE_ACCOUNT is not configured on the server.');
      res.status(500).json({ error: 'Payment service is not fully configured on the server.' });
      return;
    }

    const email = authUser.email || `${authUser.uid}@sms.twele.co`;
    const orderId = buildCryptoOrderId();

    try {
      await createPendingCryptoTransaction({
        orderId,
        userId: authUser.uid,
        email,
        amountUsd,
        creditAmountNaira,
        payCurrency,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(
        `[Crypto Initialize] Failed to save pending crypto order for ${authUser.uid}:`,
        message
      );
      res.status(500).json({ error: 'Unable to create crypto deposit record right now.' });
      return;
    }

    try {
      const baseUrl = resolvePublicAppBaseUrl(req);
      const payment = await createNowPaymentsDirectPayment({
        orderId,
        amountUsd,
        payCurrency,
        description: `Twele Wallet Top-Up (₦${creditAmountNaira.toLocaleString('en-NG')})`,
        ipnCallbackUrl: `${baseUrl}/api/webhook/nowpayments`,
      });

      await attachCryptoDepositDetails(orderId, {
        paymentId: payment.paymentId,
        payAmount: payment.payAmount,
        payCurrency: payment.payCurrency || payCurrency,
        network: payment.network,
        payAddress: payment.payAddress,
      });

      console.log(
        `[Crypto Initialize] Generated direct deposit address for ₦${creditAmountNaira} ($${amountUsd} / ${payCurrency.toUpperCase()}) for user ${authUser.uid} (order: ${orderId}, paymentId: ${payment.paymentId}).`
      );
      res.status(201).json({
        paymentId: payment.paymentId,
        orderId: payment.orderId,
        payAddress: payment.payAddress,
        payAmount: payment.payAmount,
        payCurrency: payment.payCurrency,
        network: payment.network,
        paymentStatus: payment.paymentStatus,
        amountUsd: payment.amountUsd,
        creditAmountNaira,
        expiresAt: payment.expiresAt,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(
        `[Crypto Initialize] NOWPayments error for user ${authUser.uid} (order: ${orderId}):`,
        message
      );
      await markCryptoTransactionFailed(orderId, message);
      res.status(502).json({
        error: message || 'Unable to generate crypto deposit address right now.',
      });
    }
  });

  app.get('/api/crypto/payment/:paymentId', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to check payment status.' });
      return;
    }

    const paymentId = String(req.params.paymentId || '').trim();
    if (!/^\d{1,30}$/.test(paymentId)) {
      res.status(400).json({ error: 'Invalid payment ID.' });
      return;
    }

    try {
      const live = await getNowPaymentsPaymentStatus(paymentId);
      const txRecord = await getCryptoTransactionByOrderId(live.orderId);
      if (!txRecord || txRecord.userId !== authUser.uid) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }

      let credited = txRecord.status === 'success';
      if (live.paymentStatus === 'finished' && !credited) {
        const verified = await verifyNowPaymentsPayment(paymentId);
        const settlement = await settleCryptoTransactionAtomically({
          orderId: verified.orderId,
          paymentId: verified.paymentId,
          priceAmountUsd: verified.priceAmountUsd,
          payCurrency: verified.payCurrency,
          actuallyPaid: verified.actuallyPaid,
        });
        credited =
          settlement.status === 'credited' || settlement.status === 'already_credited';
      }

      res.json({
        paymentId: live.paymentId,
        orderId: live.orderId,
        paymentStatus: live.paymentStatus,
        credited,
        creditAmountNaira: txRecord.creditAmountNaira,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(502).json({ error: message || 'Unable to check payment status right now.' });
    }
  });

  // Live SMS/OTP Provider Proxy Routes (server-side API key only, Firebase Auth required)
  const VALID_LIVE_PROVIDERS = new Set<LiveSmsProvider>([
    '5sim',
    'sms-activate',
    'daisysms',
    'smspool',
  ]);
  const SAFE_ORDER_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

  // Customer-safe public pricing config (excludes upstream smsProvider; /settings/pricing Firestore doc is Owner-only)
  app.get('/api/pricing/public', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const defaults = {
      exchangeRateNgn: 1650,
      markupNgn: 350,
      airtimeMarkupPercent: 0,
      dataMarkupNgn: 50,
      billsFeeNgn: 100,
      socialMarkupPercent: 65,
      bankName: 'Wema Bank' as 'Wema Bank' | 'Moniepoint',
    };
    if (!isAdminFirestoreConfigured()) {
      res.json(defaults);
      return;
    }
    try {
      const snap = await getAdminDb().collection('settings').doc('pricing').get();
      if (!snap.exists) {
        res.json(defaults);
        return;
      }
      const d = snap.data() || {};
      res.json({
        exchangeRateNgn:
          typeof d.exchangeRateNgn === 'number' && d.exchangeRateNgn >= 100
            ? d.exchangeRateNgn
            : defaults.exchangeRateNgn,
        markupNgn:
          typeof d.markupNgn === 'number' && d.markupNgn >= 0 ? d.markupNgn : defaults.markupNgn,
        airtimeMarkupPercent:
          typeof d.airtimeMarkupPercent === 'number' &&
          d.airtimeMarkupPercent >= -5 &&
          d.airtimeMarkupPercent <= 20
            ? d.airtimeMarkupPercent
            : defaults.airtimeMarkupPercent,
        dataMarkupNgn:
          typeof d.dataMarkupNgn === 'number' &&
          d.dataMarkupNgn >= 0 &&
          d.dataMarkupNgn <= 5000
            ? d.dataMarkupNgn
            : defaults.dataMarkupNgn,
        billsFeeNgn:
          typeof d.billsFeeNgn === 'number' && d.billsFeeNgn >= 0 && d.billsFeeNgn <= 5000
            ? d.billsFeeNgn
            : defaults.billsFeeNgn,
        socialMarkupPercent:
          typeof d.socialMarkupPercent === 'number' &&
          d.socialMarkupPercent >= 0 &&
          d.socialMarkupPercent <= 500
            ? d.socialMarkupPercent
            : defaults.socialMarkupPercent,
        bankName: d.bankName === 'Moniepoint' ? 'Moniepoint' : 'Wema Bank',
      });
    } catch {
      res.json(defaults);
    }
  });

  app.get('/api/sms/status', (_req, res) => {
    const config = getSmsProviderConfig();
    res.json({
      configured: config.configured,
      gateway: 'sms_gateway',
      provider: 'SMS Server',
    });
  });

  app.post('/api/sms/order', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to order a number.' });
      return;
    }

    const config = getSmsProviderConfig();
    if (!config.configured || config.provider === 'simulation') {
      res.status(503).json({
        error:
          'This verification service is temporarily unavailable. Your wallet was not charged.',
      });
      return;
    }

    const region =
      typeof req.body?.region === 'string' && /^[A-Za-z]{2,32}$/.test(req.body.region.trim())
        ? req.body.region.trim().toUpperCase()
        : 'US';
    const platformName =
      typeof req.body?.platformName === 'string' && req.body.platformName.trim()
        ? req.body.platformName.trim().slice(0, 64)
        : 'WhatsApp';
    const rentalMode =
      req.body?.rentalMode === 'rental_30d' ||
      req.body?.rentalMode === 'rental_7d' ||
      req.body?.rentalMode === 'webhook'
        ? req.body.rentalMode
        : 'one_time';

    const smsOpStatus = getPublicServicesOperationalStatus().sms;
    if (!smsOpStatus.operational) {
      res.status(503).json({
        error:
          smsOpStatus.message ||
          'Temporarily under provider maintenance; please check back shortly.',
      });
      return;
    }

    const smsStartedAt = Date.now();
    try {
      const order = await orderLiveNumber({ region, platformName, rentalMode });
      recordProviderSuccess('smspool', Date.now() - smsStartedAt);
      dismissProviderLowFundsAlert('smspool');
      store.liveOrderOwners[`${order.provider}:${order.providerOrderId}`] = authUser.uid;
      saveStore(store);
      res.status(201).json({
        mode: 'live',
        provider: order.provider,
        providerOrderId: order.providerOrderId,
        phoneNumber: order.phoneNumber,
        expiresAtMs: order.expiresAtMs ?? null,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to order live number right now.';
      recordProviderFailure('smspool', errMsg, Date.now() - smsStartedAt);
      if (isLowFundsProviderError(errMsg)) {
        recordProviderLowFundsIncident({
          provider: 'smspool',
          serviceName: `SMS Number (${platformName})`,
          errorMessage: errMsg,
        });
      }
      res.status(502).json({
        error:
          'This verification is temporarily at capacity. Your wallet has been refunded. Please try another route or retry shortly.',
      });
    }
  });

  app.get('/api/sms/order/:provider/:providerOrderId', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    const provider = String(req.params.provider || '').trim() as LiveSmsProvider;
    const providerOrderId = String(req.params.providerOrderId || '').trim();
    if (!VALID_LIVE_PROVIDERS.has(provider) || !SAFE_ORDER_ID_PATTERN.test(providerOrderId)) {
      res.status(400).json({ error: 'Invalid provider order reference.' });
      return;
    }

    const ownerKey = `${provider}:${providerOrderId}`;
    const recordedOwner = store.liveOrderOwners[ownerKey];
    if (!recordedOwner || recordedOwner !== authUser.uid) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    try {
      const status = await checkLiveOrderStatus(provider, providerOrderId);
      const enrichedMessages = status.messages.map((m) => {
        const parsed = extractVerificationData(m.body, null, m.code);
        return {
          from: m.from,
          body: m.body,
          extractedCode: parsed.extractedCode || m.code,
          extractedLink: parsed.extractedLink,
          codePattern: parsed.codePattern || (m.code ? `${m.code.length}-digit OTP` : 'SMS'),
          receivedAt: m.receivedAt,
        };
      });
      res.json({
        provider: status.provider,
        providerOrderId: status.providerOrderId,
        status: status.status,
        messages: enrichedMessages,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to check incoming SMS right now.',
      });
    }
  });

  app.post('/api/sms/order/:provider/:providerOrderId/cancel', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    const provider = String(req.params.provider || '').trim() as LiveSmsProvider;
    const providerOrderId = String(req.params.providerOrderId || '').trim();
    if (!VALID_LIVE_PROVIDERS.has(provider) || !SAFE_ORDER_ID_PATTERN.test(providerOrderId)) {
      res.status(400).json({ error: 'Invalid provider order reference.' });
      return;
    }

    const ownerKey = `${provider}:${providerOrderId}`;
    const recordedOwner = store.liveOrderOwners[ownerKey];
    if (!recordedOwner || recordedOwner !== authUser.uid) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    try {
      const result = await cancelLiveOrder(provider, providerOrderId);
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to cancel order with provider.',
      });
    }
  });

  app.post('/api/sms/order/:provider/:providerOrderId/finish', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    const provider = String(req.params.provider || '').trim() as LiveSmsProvider;
    const providerOrderId = String(req.params.providerOrderId || '').trim();
    if (!VALID_LIVE_PROVIDERS.has(provider) || !SAFE_ORDER_ID_PATTERN.test(providerOrderId)) {
      res.status(400).json({ error: 'Invalid provider order reference.' });
      return;
    }

    const ownerKey = `${provider}:${providerOrderId}`;
    const recordedOwner = store.liveOrderOwners[ownerKey];
    if (!recordedOwner || recordedOwner !== authUser.uid) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    try {
      await finishLiveOrder(provider, providerOrderId);
      res.json({ ok: true });
    } catch {
      res.json({ ok: false });
    }
  });

  // Live Digital Services Routes: Clubkonnect (Airtime, Data, Electricity, Cable TV & Betting) + Reloadly (Game Top Up & Gift Cards)
  // Server-authoritative pricing + atomic wallet debit + automatic refund if provider rejects the order.
  const VTU_NETWORKS = new Set(['MTN', 'Airtel', 'Glo', '9mobile']);
  const VTU_DATA_BUNDLES: Record<string, { label: string; priceNgn: number }> = {
    '500mb': { label: '500MB · 30 Days', priceNgn: 220 },
    '1gb': { label: '1GB · 30 Days', priceNgn: 380 },
    '2gb': { label: '2GB · 30 Days', priceNgn: 740 },
    '5gb': { label: '5GB · 30 Days', priceNgn: 1750 },
    '10gb': { label: '10GB · 30 Days', priceNgn: 3400 },
    '20gb': { label: '20GB · 30 Days', priceNgn: 6500 },
  };
  const VTU_BILLERS: Record<string, string> = {
    dstv: 'DSTV',
    gotv: 'GOtv',
    startimes: 'StarTimes',
    ekedc: CLUBKONNECT_DISCOS.ekedc.name,
    ikedc: CLUBKONNECT_DISCOS.ikedc.name,
    aedc: CLUBKONNECT_DISCOS.aedc.name,
    kedco: CLUBKONNECT_DISCOS.kedco.name,
    phed: CLUBKONNECT_DISCOS.phed.name,
    eedc: CLUBKONNECT_DISCOS.eedc.name,
    ibedc: CLUBKONNECT_DISCOS.ibedc.name,
  };
  const VTU_BETTING_NAMES: Record<string, string> = CLUBKONNECT_BETTING_COMPANIES;

  const RELOADLY_GAME_CATALOG: Record<
    string,
    { name: string; idLabel: string; packages: Array<{ label: string; usd: number }> }
  > = {
    pubg: {
      name: 'PUBG Mobile',
      idLabel: 'Character ID (UID)',
      packages: [
        { label: '60 UC', usd: 0.99 },
        { label: '325 UC', usd: 4.99 },
        { label: '660 UC', usd: 9.99 },
        { label: '1,800 UC', usd: 24.99 },
      ],
    },
    freefire: {
      name: 'Free Fire',
      idLabel: 'Player ID',
      packages: [
        { label: '100 Diamonds', usd: 1.1 },
        { label: '310 Diamonds', usd: 3.1 },
        { label: '520 Diamonds', usd: 5.2 },
        { label: '1,060 Diamonds', usd: 10.2 },
      ],
    },
    codm: {
      name: 'Call of Duty Mobile',
      idLabel: 'OpenID / Player UID',
      packages: [
        { label: '80 CP', usd: 1.0 },
        { label: '420 CP', usd: 5.0 },
        { label: '880 CP', usd: 10.0 },
        { label: '2,400 CP', usd: 25.0 },
      ],
    },
    mlbb: {
      name: 'Mobile Legends',
      idLabel: 'User ID (Zone ID)',
      packages: [
        { label: '86 Diamonds', usd: 1.5 },
        { label: '257 Diamonds', usd: 4.5 },
        { label: '706 Diamonds', usd: 11.5 },
        { label: '2,195 Diamonds', usd: 33.0 },
      ],
    },
    roblox: {
      name: 'Roblox',
      idLabel: 'Roblox Username',
      packages: [
        { label: '400 Robux', usd: 4.99 },
        { label: '800 Robux', usd: 9.99 },
        { label: '1,700 Robux', usd: 19.99 },
        { label: '4,500 Robux', usd: 49.99 },
      ],
    },
    valorant: {
      name: 'Valorant',
      idLabel: 'Riot ID (Name#Tag)',
      packages: [
        { label: '475 VP', usd: 4.99 },
        { label: '1,000 VP', usd: 9.99 },
        { label: '2,050 VP', usd: 19.99 },
        { label: '5,350 VP', usd: 49.99 },
      ],
    },
  };

  const RELOADLY_GIFT_BRANDS: Record<string, string> = {
    amazon: 'Amazon',
    apple: 'Apple / iTunes',
    steam: 'Steam Wallet',
    'google-play': 'Google Play',
    playstation: 'PlayStation Store',
    xbox: 'Xbox Live',
    netflix: 'Netflix',
    sephora: 'Sephora',
    razer: 'Razer Gold',
    uber: 'Uber / Eats',
  };
  const RELOADLY_GIFT_REGIONS: Record<string, { label: string; symbol: string }> = {
    US: { label: 'United States (USD)', symbol: '$' },
    UK: { label: 'United Kingdom (GBP)', symbol: '£' },
    GLOBAL: { label: 'Global (USD)', symbol: '$' },
  };
  const RELOADLY_GIFT_VALUES = new Set([10, 25, 50, 100]);

  app.get('/api/services/status', (_req, res) => {
    const providerSnap = getProviderHealthSnapshot(false);
    const smsHealth = providerSnap.find((p) => p.provider === 'smspool');
    const ckHealth = providerSnap.find((p) => p.provider === 'clubkonnect');
    const services = getPublicServicesOperationalStatus();
    const utilityConfigured =
      Boolean(process.env.CLUBKONNECT_USER_ID && process.env.CLUBKONNECT_API_KEY) &&
      getClubkonnectConfigStatus().configured;
    const giftCardStatus = getReloadlyConfigStatus();
    const esimStatus = getEsimAccessConfigStatus();
    const virtualCardConfigured = Boolean(
      (process.env.VIRTUAL_CARD_API_KEY ||
        process.env.SUDO_API_KEY ||
        process.env.MAPLE_RAD_API_KEY ||
        process.env.STROWALLET_API_KEY ||
        '').trim()
    );
    const travelEsimConfigured = Boolean(
      esimStatus.configured || (process.env.AIRALO_API_KEY || '').trim()
    );
    const socialGatewayConfigured = getSocialGatewayConfigStatus().configured;

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({
      sms_gateway: {
        configured: Boolean(smsHealth?.configured),
        status: smsHealth?.status || 'operational',
        operational: services.sms.operational,
        provider: 'SMS Server',
        latencyMs: smsHealth?.latencyMs ?? null,
        lastChecked: smsHealth?.lastChecked ?? null,
      },
      utility_gateway: {
        configured: utilityConfigured,
        status: ckHealth?.status || 'operational',
        operational: services.airtime.operational,
        provider: 'Utility Network',
        latencyMs: ckHealth?.latencyMs ?? null,
        lastChecked: ckHealth?.lastChecked ?? null,
      },
      gift_card_gateway: {
        configured: Boolean(giftCardStatus.configured),
        env: giftCardStatus.env,
        provider: 'Gift Card Network',
      },
      virtual_card_gateway: {
        configured: virtualCardConfigured,
        provider: 'Virtual Card Network',
      },
      esim_gateway: {
        configured: travelEsimConfigured,
        provider: travelEsimConfigured ? 'Travel eSIM Network' : null,
      },
      social_gateway: {
        configured: socialGatewayConfigured,
        provider: 'Social Gateway',
      },
      serviceAvailability: {
        'airtime-bills': utilityConfigured,
        'game-topup': Boolean(giftCardStatus.configured),
        'gift-card': Boolean(giftCardStatus.configured),
        'virtual-card': virtualCardConfigured,
        'travel-esim': travelEsimConfigured,
        'social-boost': true,
      },
      adminReady: isAdminFirestoreConfigured(),
      services,
    });
  });

  // Live Nigerian Direct data bundle plans per network (MTN strictly Direct plans, never SME Data Share)
  app.get('/api/services/vtu/data-plans', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const rawTelco = typeof req.query?.telco === 'string' ? req.query.telco.trim() : 'MTN';
    const telco = VTU_NETWORKS.has(rawTelco) ? rawTelco : 'MTN';
    const ckStatus = getClubkonnectConfigStatus();
    const pricing = await getPlatformPricingAdmin();
    const dataMarkupNgn = pricing.dataMarkupNgn;

    const fallbackPlans = Object.entries(VTU_DATA_BUNDLES).map(([id, spec]) => ({
      id,
      telco,
      label: spec.label,
      priceNgn: spec.priceNgn + dataMarkupNgn,
      isDirect: true,
    }));

    if (!ckStatus.configured) {
      res.status(200).json({
        configured: false,
        telco,
        planType: 'Direct',
        plans: fallbackPlans,
      });
      return;
    }

    try {
      const livePlans = await fetchClubkonnectDataPlans(telco);
      res.status(200).json({
        configured: true,
        telco,
        planType: 'Direct',
        plans:
          livePlans.length > 0
            ? livePlans.map((p) => ({
                id: p.id,
                telco: p.telco,
                label: p.label,
                priceNgn: p.priceNgn + dataMarkupNgn,
                isDirect: p.isDirect,
              }))
            : fallbackPlans,
      });
    } catch (err) {
      console.error('[Clubkonnect] Failed to fetch live data plans:', err);
      res.status(200).json({
        configured: true,
        telco,
        planType: 'Direct',
        plans: fallbackPlans,
      });
    }
  });

  app.post('/api/services/clubkonnect/verify-account', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to verify account.' });
      return;
    }

    const type = req.body?.type === 'electricity' ? 'electricity' : 'cable';
    const providerId = String(req.body?.providerId || '').trim();
    const accountNumber = String(req.body?.accountNumber || '').trim();
    const meterType = req.body?.meterType === '02' ? '02' : '01';

    try {
      const result = await verifyClubkonnectAccount({
        type,
        providerId,
        accountNumber,
        meterType,
      });
      res.json(result);
    } catch {
      res.status(500).json({
        verified: false,
        accountNumber,
        providerId,
        error: 'Account verification is temporarily unavailable. Please try again shortly.',
      });
    }
  });

  app.post('/api/services/vtu/purchase', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to make a purchase.' });
      return;
    }

    const clubkonnectStatus = getClubkonnectConfigStatus();
    if (!clubkonnectStatus.configured) {
      res.status(503).json({
        error:
          'Nigerian VTU bill payment gateway is temporarily unavailable while API credentials are being finalized.',
      });
      return;
    }

    const vtuOpStatus = getPublicServicesOperationalStatus().airtime;
    if (!vtuOpStatus.operational) {
      res.status(503).json({
        error:
          vtuOpStatus.message ||
          'Temporarily under provider maintenance; please check back shortly.',
      });
      return;
    }

    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({
        error: 'Wallet service is temporarily unavailable. Please try again shortly.',
      });
      return;
    }

    const rawMode = String(req.body?.mode || '').trim().toLowerCase();
    if (
      rawMode !== 'airtime' &&
      rawMode !== 'data' &&
      rawMode !== 'bills' &&
      rawMode !== 'betting'
    ) {
      res.status(400).json({ error: 'Invalid service mode selected.' });
      return;
    }
    const mode = rawMode as ClubkonnectBillMode;

    let amountNgn = 0;
    let title = '';
    let targetLabel = '';
    let resolvedDataPlanCode: string | undefined;
    let resolvedAltDataPlanCode: string | undefined;
    const telco = typeof req.body?.telco === 'string' ? req.body.telco.trim() : 'MTN';
    const rawBundleId = typeof req.body?.bundleId === 'string' ? req.body.bundleId.trim() : '';
    const bundleId = rawBundleId.toLowerCase();
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const normalizedPhone = rawPhone ? normalizeNigerianPhone(rawPhone) : '08011111111';
    const billProviderId =
      typeof req.body?.billProviderId === 'string'
        ? req.body.billProviderId.trim().toLowerCase()
        : '';
    const billAccountNumber =
      typeof req.body?.billAccountNumber === 'string'
        ? req.body.billAccountNumber.trim().slice(0, 40)
        : '';
    const meterType: '01' | '02' =
      String(req.body?.meterType || '').trim() === '02' ? '02' : '01';
    const cablePackageId =
      typeof req.body?.cablePackageId === 'string'
        ? req.body.cablePackageId.trim().toLowerCase().slice(0, 40)
        : undefined;
    const bettingProviderId =
      typeof req.body?.bettingProviderId === 'string'
        ? req.body.bettingProviderId.trim().toLowerCase()
        : '';
    const bettingCustomerId =
      typeof req.body?.bettingCustomerId === 'string'
        ? req.body.bettingCustomerId.trim().slice(0, 40)
        : '';

    const pricing = await getPlatformPricingAdmin();
    let retailPriceNgn = 0;

    if (mode === 'airtime') {
      if (!VTU_NETWORKS.has(telco)) {
        res.status(400).json({ error: 'Select a supported Nigerian mobile network.' });
        return;
      }
      if (rawPhone.replace(/\D/g, '').length < 10) {
        res.status(400).json({ error: 'Enter a valid Nigerian phone number (e.g. 08031234567).' });
        return;
      }
      amountNgn = Math.round(Number(req.body?.amountNgn));
      if (!Number.isFinite(amountNgn) || amountNgn < 50 || amountNgn > 50000) {
        res.status(400).json({ error: 'Airtime amount must be between ₦50 and ₦50,000.' });
        return;
      }
      retailPriceNgn = Math.max(
        50,
        Math.round(amountNgn * (1 + pricing.airtimeMarkupPercent / 100))
      );
      title = `${telco} Airtime · ₦${amountNgn.toLocaleString('en-NG')}`;
      targetLabel = normalizedPhone;
    } else if (mode === 'data') {
      if (!VTU_NETWORKS.has(telco)) {
        res.status(400).json({ error: 'Select a supported Nigerian mobile network.' });
        return;
      }
      if (rawPhone.replace(/\D/g, '').length < 10) {
        res.status(400).json({ error: 'Enter a valid Nigerian phone number (e.g. 08031234567).' });
        return;
      }
      const livePlans = await fetchClubkonnectDataPlans(telco).catch(() => []);
      const matchedLive = livePlans.find(
        (p) => p.id === rawBundleId || p.id.toLowerCase() === bundleId
      );
      if (matchedLive) {
        amountNgn = matchedLive.priceNgn;
        title = `${telco} Data · ${matchedLive.label}`;
        resolvedDataPlanCode = matchedLive.id;
        resolvedAltDataPlanCode = matchedLive.altPlanCode;
      } else if (livePlans.length > 0) {
        res.status(400).json({
          error: `Please select a current ${telco} Direct data plan and try again.`,
        });
        return;
      } else {
        const bundle = VTU_DATA_BUNDLES[bundleId];
        if (!bundle) {
          res.status(400).json({ error: 'Select a valid data bundle plan.' });
          return;
        }
        amountNgn = bundle.priceNgn;
        title = `${telco} Data · ${bundle.label}`;
      }
      retailPriceNgn = amountNgn + pricing.dataMarkupNgn;
      targetLabel = normalizedPhone;
    } else if (mode === 'betting') {
      const providerName = VTU_BETTING_NAMES[bettingProviderId];
      if (!providerName) {
        res.status(400).json({ error: 'Select a supported betting platform.' });
        return;
      }
      if (bettingCustomerId.length < 3 || !/^[a-zA-Z0-9._@-]{3,40}$/.test(bettingCustomerId)) {
        res.status(400).json({ error: 'Enter a valid betting account ID.' });
        return;
      }
      amountNgn = Math.round(Number(req.body?.amountNgn));
      if (!Number.isFinite(amountNgn) || amountNgn < 100 || amountNgn > 500000) {
        res.status(400).json({ error: 'Betting top-up amount must be between ₦100 and ₦500,000.' });
        return;
      }
      retailPriceNgn = amountNgn + pricing.billsFeeNgn;
      title = `${providerName} · ₦${amountNgn.toLocaleString('en-NG')}`;
      targetLabel = `User ID: ${bettingCustomerId}`;
    } else {
      const billerName = VTU_BILLERS[billProviderId];
      if (!billerName) {
        res.status(400).json({ error: 'Select a supported Cable TV or Electricity biller.' });
        return;
      }
      if (billAccountNumber.length < 8 || !/^[a-zA-Z0-9-]{8,40}$/.test(billAccountNumber)) {
        res.status(400).json({ error: `Enter a valid ${billerName} meter or smartcard number.` });
        return;
      }
      if (billProviderId === 'dstv' || billProviderId === 'gotv' || billProviderId === 'startimes') {
        const cableKey: 'dstv' | 'gotv' | 'startimes' = billProviderId;
        const packages = CLUBKONNECT_CABLE_PACKAGES[cableKey];
        const matchedPkg = cablePackageId
          ? packages.find((p) => p.id === cablePackageId)
          : undefined;
        amountNgn = matchedPkg ? matchedPkg.priceNgn : Math.round(Number(req.body?.amountNgn));
        if (!Number.isFinite(amountNgn) || amountNgn < 500 || amountNgn > 200000) {
          res.status(400).json({ error: 'Cable TV amount must be between ₦500 and ₦200,000.' });
          return;
        }
        title = `${matchedPkg ? matchedPkg.label : billerName} · ₦${amountNgn.toLocaleString('en-NG')}`;
      } else {
        amountNgn = Math.round(Number(req.body?.amountNgn));
        if (!Number.isFinite(amountNgn) || amountNgn < 500 || amountNgn > 200000) {
          res.status(400).json({ error: 'Electricity bill amount must be between ₦500 and ₦200,000.' });
          return;
        }
        title = `${billerName} ${meterType === '01' ? 'Prepaid' : 'Postpaid'} · ₦${amountNgn.toLocaleString('en-NG')}`;
      }
      retailPriceNgn = amountNgn + pricing.billsFeeNgn;
      targetLabel = billAccountNumber;
    }

    const costKobo = retailPriceNgn * 100;
    const wholesaleKobo = amountNgn * 100;
    const requestId = buildClubkonnectRequestId();

    let holdResult: { previousBalanceKobo: number; newBalanceKobo: number };
    try {
      holdResult = await holdWalletForServiceOrder({
        orderId: requestId,
        userId: authUser.uid,
        provider: 'clubkonnect',
        serviceKind: 'airtime-bills',
        title,
        targetLabel,
        costKobo,
        wholesaleKobo,
        retailPriceNgn,
        wholesaleCostNgn: amountNgn,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to debit wallet.';
      res.status(400).json({ error: msg });
      return;
    }

    const vtuStartedAt = Date.now();
    try {
      const result = await executeClubkonnectPurchase({
        mode,
        requestId,
        telco,
        bundleId,
        dataPlanCode: resolvedDataPlanCode,
        altDataPlanCode: resolvedAltDataPlanCode,
        phone: normalizedPhone,
        billProviderId,
        billAccountNumber,
        meterType,
        cablePackageId,
        bettingProviderId,
        bettingCustomerId,
        amountNgn,
      });
      recordProviderSuccess('clubkonnect', Date.now() - vtuStartedAt);
      dismissProviderLowFundsAlert('clubkonnect');

      try {
        await completeServiceOrder({
          orderId: requestId,
          providerRef: result.providerRef,
          fulfillmentLabel: result.fulfillmentLabel,
          fulfillmentCode: result.fulfillmentCode,
          meterToken: result.meterToken || null,
          units: result.units || null,
          meterNo: result.meterNo || billAccountNumber || null,
          customerName: req.body?.customerName ? String(req.body.customerName).trim() : null,
          discoName: result.discoName || null,
          phone: normalizedPhone || null,
          telco: telco || null,
          planName: mode === 'data' ? (bundleId || null) : mode === 'airtime' ? `${telco} Airtime` : null,
        });
      } catch (completeErr) {
        console.error(
          `[Clubkonnect] Order ${requestId} delivered but Firestore update failed:`,
          completeErr
        );
      }

      console.log(
        `[Clubkonnect] Delivered ${mode} order ${requestId} (₦${amountNgn}) for user ${authUser.uid}.`
      );
      if (authUser.email) {
        void sendServicePurchaseNotificationEmail({
          to: authUser.email,
          title,
          subtitle: result.subtitle,
          targetLabel,
          amountNgn,
          reference: result.providerRef || requestId,
          token: result.meterToken || null,
          units: result.units || null,
        }).catch((mailErr) => {
          console.error('[Clubkonnect] Purchase receipt email failed:', mailErr);
        });
      }
      res.status(201).json({
        orderId: requestId,
        provider: 'clubkonnect',
        providerRef: result.providerRef,
        status: result.status,
        title,
        subtitle: result.subtitle,
        targetLabel,
        costKobo,
        fulfillmentLabel: result.fulfillmentLabel,
        fulfillmentCode: result.fulfillmentCode,
        isElectricity: Boolean(result.isElectricity),
        token: result.meterToken || null,
        meterToken: result.meterToken || null,
        units: result.units || null,
        meterNo: result.meterNo || null,
        meterType: result.meterType || null,
        discoName: result.discoName || null,
        customerName: req.body?.customerName ? String(req.body.customerName).trim() : null,
        newBalanceKobo: holdResult.newBalanceKobo,
      });
    } catch (err) {
      const rawDiagnostic =
        err instanceof ClubkonnectApiError
          ? err.rawDetail
          : err instanceof Error
            ? err.message
            : 'Bill payment could not be completed.';
      const customerError =
        err instanceof ClubkonnectApiError
          ? err.customerMessage
          : 'Network gateway is temporarily busy. Your wallet has been refunded. Please try again in a few moments.';
      const isCustomerInputRejection =
        err instanceof ClubkonnectApiError && err.isCustomerInputError;

      if (!isCustomerInputRejection) {
        recordProviderFailure('clubkonnect', rawDiagnostic, Date.now() - vtuStartedAt);
      }
      if (isLowFundsProviderError(rawDiagnostic)) {
        recordProviderLowFundsIncident({
          provider: 'clubkonnect',
          serviceName: title || mode,
          errorMessage: rawDiagnostic,
        });
      }
      console.error(`[Clubkonnect] Order ${requestId} failed for user ${authUser.uid}:`, rawDiagnostic);
      let refunded = false;
      let newBalanceKobo: number | undefined;
      try {
        const refRes = await refundFailedServiceOrder({
          orderId: requestId,
          userId: authUser.uid,
          reason: customerError,
        });
        refunded = refRes.refunded;
        newBalanceKobo = refRes.newBalanceKobo;
      } catch (refundErr) {
        console.error(`[Clubkonnect] CRITICAL: Auto-refund failed for ${requestId}:`, refundErr);
      }
      res.status(isCustomerInputRejection ? 400 : 502).json({
        error: customerError,
        refunded,
        newBalanceKobo,
      });
    }
  });

  // Lightweight Clubkonnect CallBackURL receiver (acknowledges async order status callbacks cleanly)
  app.all('/api/webhooks/clubkonnect', (req, res) => {
    const orderId = String(req.query?.orderid || req.body?.orderid || req.query?.OrderID || '').trim();
    const status = String(req.query?.status || req.body?.status || req.query?.Status || '').trim();
    if (orderId || status) {
      console.log(`[Clubkonnect Webhook] Callback received order=${orderId || 'n/a'} status=${status || 'n/a'}`);
    }
    res.status(200).json({ received: true });
  });

  app.post('/api/services/reloadly/order', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to make a purchase.' });
      return;
    }

    // Unverified services (Gift Cards & Game Top-Up) are strictly disabled ("Coming Soon")
    res.status(503).json({
      error: 'Gift Cards and Game Top-Up are coming soon and not available for purchase yet.',
    });
  });

  // Live Travel eSIM Catalog (eSIM Access — auto-unlocks as soon as ESIM_ACCESS_KEY is set)
  app.get('/api/services/esim/packages', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const status = getEsimAccessConfigStatus();
    if (!status.configured) {
      res.json({ configured: false, packages: [] });
      return;
    }

    const rawLoc = typeof req.query.locationCode === 'string' ? req.query.locationCode.trim() : '';
    const locationCode = /^[A-Za-z]{2,3}$/.test(rawLoc) ? rawLoc.toUpperCase() : '';

    try {
      const [packages, pricing] = await Promise.all([
        listEsimAccessPackages(locationCode),
        getPlatformPricingAdmin(),
      ]);

      const pricedPackages = packages.map((pkg) => {
        const ngn = Math.max(
          500,
          Math.round(pkg.priceUsd * pricing.exchangeRateNgn + pricing.markupNgn)
        );
        return {
          packageCode: pkg.packageCode,
          name: pkg.name,
          locationCode: pkg.locationCode,
          locationName: pkg.locationName,
          dataGb: pkg.dataGb,
          validityDays: pkg.validityDays,
          priceUsd: pkg.priceUsd,
          priceKobo: ngn * 100,
          speed: pkg.speed,
        };
      });

      res.json({
        configured: true,
        provider: 'esimaccess',
        packages: pricedPackages,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch Travel eSIM plans.';
      console.error('[eSIMAccess] GET /api/services/esim/packages failed:', msg);
      res.status(502).json({
        configured: true,
        packages: [],
        error: 'Unable to load live Travel eSIM plans right now. Please retry.',
      });
    }
  });

  // Live Travel eSIM Purchase (Firebase Auth verified + server-authoritative NGN pricing + auto-refund)
  app.post('/api/services/esim/purchase', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to buy a Travel eSIM.' });
      return;
    }

    const esimStatus = getEsimAccessConfigStatus();
    if (!esimStatus.configured) {
      res.status(503).json({
        error: 'Travel eSIM is coming soon and will unlock as soon as provider credentials are added.',
      });
      return;
    }

    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Wallet billing service is temporarily unavailable.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const packageCode =
      typeof body.packageCode === 'string' ? body.packageCode.trim().slice(0, 80) : '';
    const deviceType =
      body.deviceType === 'Android' ? 'Android' : 'iPhone / iPad';

    if (!packageCode || !/^[A-Za-z0-9_.-]+$/.test(packageCode)) {
      res.status(400).json({ error: 'Please choose a valid Travel eSIM data plan.' });
      return;
    }

    // Verify exact live package & compute authoritative Naira cost server-side
    let selectedPkg;
    let pricing;
    try {
      const [allPackages, livePricing] = await Promise.all([
        listEsimAccessPackages(''),
        getPlatformPricingAdmin(),
      ]);
      pricing = livePricing;
      selectedPkg = allPackages.find((p) => p.packageCode === packageCode);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to verify eSIM plan.';
      console.error('[eSIMAccess] Package lookup failed before purchase:', msg);
      res.status(502).json({
        error:
          'This travel package is temporarily unavailable. Your wallet was not charged. Please try again shortly.',
      });
      return;
    }

    if (!selectedPkg) {
      res.status(404).json({ error: 'Selected Travel eSIM plan is no longer available.' });
      return;
    }

    const priceNgn = Math.max(
      500,
      Math.round(selectedPkg.priceUsd * pricing.exchangeRateNgn + pricing.markupNgn)
    );
    const costKobo = priceNgn * 100;
    const orderId = `esim_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
    const planLabel = `${selectedPkg.dataGb} GB · ${selectedPkg.validityDays} Days`;
    const title = `${selectedPkg.locationName} eSIM (${planLabel})`;

    let holdResult: { previousBalanceKobo: number; newBalanceKobo: number };
    try {
      holdResult = await holdWalletForServiceOrder({
        orderId,
        userId: authUser.uid,
        provider: 'esimaccess',
        serviceKind: 'travel-esim',
        title,
        targetLabel: `${selectedPkg.locationName} · ${deviceType}`,
        costKobo,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to debit wallet.';
      res.status(400).json({ error: msg });
      return;
    }

    try {
      const provisioned = await orderEsimAccessPackage({
        packageCode: selectedPkg.packageCode,
        transactionId: orderId,
        priceRaw: selectedPkg.priceRaw,
      });

      const fulfillmentCode = provisioned.lpaString || provisioned.activationCode || provisioned.iccid;
      try {
        await completeServiceOrder({
          orderId,
          providerRef: provisioned.orderNo,
          fulfillmentLabel: 'eSIM Activation (LPA)',
          fulfillmentCode,
        });
      } catch (completeErr) {
        console.error(
          `[eSIMAccess] Order ${orderId} delivered but Firestore update failed:`,
          completeErr
        );
      }

      console.log(
        `[eSIMAccess] Delivered Travel eSIM ${selectedPkg.packageCode} (${orderId}) for user ${authUser.uid}.`
      );
      if (authUser.email) {
        void sendServicePurchaseNotificationEmail({
          to: authUser.email,
          title,
          subtitle: `${selectedPkg.locationName} · ${planLabel} (${deviceType})`,
          targetLabel: `${selectedPkg.locationName} · ${deviceType}`,
          amountNgn: Math.round(costKobo / 100),
          reference: provisioned.orderNo || orderId,
        }).catch((mailErr) => {
          console.error('[eSIMAccess] Purchase receipt email failed:', mailErr);
        });
      }
      res.status(201).json({
        orderId,
        provider: 'esimaccess',
        orderNo: provisioned.orderNo,
        title,
        destination: selectedPkg.locationName,
        planLabel,
        deviceType,
        costKobo,
        newBalanceKobo: holdResult.newBalanceKobo,
        esimDetails: {
          iccid: provisioned.iccid,
          smdpAddress: provisioned.smdpAddress,
          activationCode: provisioned.activationCode,
          lpaString: provisioned.lpaString,
          qrCodeUrl: provisioned.qrCodeUrl,
          deviceType,
        },
      });
    } catch (err) {
      const reason =
        err instanceof Error ? err.message : 'Travel eSIM purchase could not be completed.';
      recordProviderFailure('esim_access', reason);
      if (isLowFundsProviderError(reason)) {
        recordProviderLowFundsIncident({
          provider: 'esim_access',
          serviceName: title,
          errorMessage: reason,
        });
      }
      console.error(`[eSIMAccess] Order ${orderId} failed for user ${authUser.uid}:`, reason);
      let refunded = false;
      let newBalanceKobo: number | undefined;
      try {
        const refRes = await refundFailedServiceOrder({
          orderId,
          userId: authUser.uid,
          reason,
        });
        refunded = refRes.refunded;
        newBalanceKobo = refRes.newBalanceKobo;
      } catch (refundErr) {
        console.error(`[eSIMAccess] CRITICAL: Auto-refund failed for ${orderId}:`, refundErr);
      }
      res.status(502).json({
        error:
          'This travel package is temporarily unavailable. Your wallet has been refunded. Please try again shortly.',
        refunded,
        newBalanceKobo,
      });
    }
  });

  // =========================================================================
  // Social Media Boost (Growth Network / Social Gateway)
  // =========================================================================
  const SOCIAL_PLATFORM_LABELS: Record<SocialPlatformId, string> = {
    instagram: 'Instagram',
    tiktok: 'TikTok',
    youtube: 'YouTube',
    telegram: 'Telegram',
    facebook: 'Facebook',
    x: 'X (Twitter)',
  };

  app.get('/api/social/services', async (_req, res) => {
    try {
      const pricing = await getPlatformPricingAdmin().catch(() => ({
        exchangeRateNgn: 1650,
        markupNgn: 350,
        airtimeMarkupPercent: 0,
        dataMarkupNgn: 50,
        billsFeeNgn: 100,
        socialMarkupPercent: 65,
      }));
      const { configured, items } = await fetchSocialServicesCatalog(
        pricing.exchangeRateNgn,
        pricing.socialMarkupPercent
      );
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.json({
        ok: true,
        configured,
        gateway: 'Social Gateway',
        services: toPublicSocialServices(items),
      });
    } catch (err) {
      console.error('[SocialGateway] Services catalog error:', err);
      res.status(503).json({
        error: 'Social Boost services are temporarily unavailable. Please try again shortly.',
      });
    }
  });

  app.post('/api/social/order', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to place a Social Boost order.' });
      return;
    }

    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Wallet billing service is temporarily unavailable.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const serviceId =
      typeof body.serviceId === 'string' || typeof body.serviceId === 'number'
        ? String(body.serviceId).trim().slice(0, 64)
        : '';
    const quantity = Math.round(Number(body.quantity ?? 0));

    if (!serviceId || !/^[A-Za-z0-9_-]+$/.test(serviceId)) {
      res.status(400).json({ error: 'Please select a valid Social Boost service.' });
      return;
    }

    const sanitizedLink = sanitizeSocialTargetLink(body.link);
    if (!sanitizedLink.ok) {
      res.status(400).json({ error: sanitizedLink.error });
      return;
    }

    if (!Number.isFinite(quantity) || quantity <= 0) {
      res.status(400).json({ error: 'Please enter a valid order quantity.' });
      return;
    }

    const pricing = await getPlatformPricingAdmin().catch(() => ({
      exchangeRateNgn: 1650,
      markupNgn: 350,
      airtimeMarkupPercent: 0,
      dataMarkupNgn: 50,
      billsFeeNgn: 100,
      socialMarkupPercent: 65,
    }));
    const { configured, items } = await fetchSocialServicesCatalog(
      pricing.exchangeRateNgn,
      pricing.socialMarkupPercent
    );
    const selectedService = items.find((s) => s.id === serviceId);

    if (!selectedService) {
      res.status(404).json({ error: 'Selected Social Boost service is no longer available.' });
      return;
    }

    if (quantity < selectedService.min || quantity > selectedService.max) {
      res.status(400).json({
        error: `Quantity must be between ${selectedService.min.toLocaleString('en-US')} and ${selectedService.max.toLocaleString('en-US')} for this service.`,
      });
      return;
    }

    if (!configured || !selectedService.live) {
      res.status(503).json({
        error: 'Order could not be processed at this time. Your wallet has not been charged.',
      });
      return;
    }

    const { retailPriceNgn, retailCostKobo, wholesaleCostNgn, wholesaleCostKobo } =
      calculateSocialOrderPricingKobo(selectedService, quantity);

    const platformLabel = SOCIAL_PLATFORM_LABELS[selectedService.platform] || 'Social';
    const orderTitle = `${platformLabel} ${selectedService.serviceType} - ${quantity.toLocaleString('en-US')}`;
    const orderId = `smm_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;

    let holdResult: { previousBalanceKobo: number; newBalanceKobo: number };
    try {
      holdResult = await holdWalletForServiceOrder({
        orderId,
        userId: authUser.uid,
        provider: 'social_gateway',
        serviceKind: 'social-boost',
        title: orderTitle,
        targetLabel: sanitizedLink.link,
        costKobo: retailCostKobo,
        wholesaleKobo: wholesaleCostKobo,
        retailPriceNgn,
        wholesaleCostNgn,
        socialPlatform: selectedService.platform,
        socialServiceId: selectedService.id,
        socialServiceName: selectedService.name,
        targetLink: sanitizedLink.link,
        quantity,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to debit wallet.';
      res.status(400).json({ error: msg });
      return;
    }

    const startedAt = Date.now();
    try {
      const upstream = await placeSocialBoostOrder({
        serviceId: selectedService.id,
        link: sanitizedLink.link,
        quantity,
      });

      await attachSocialExternalOrderAdmin({
        orderId,
        externalOrderId: upstream.externalOrderId,
      });

      recordProviderSuccess('smm_gateway', Date.now() - startedAt);
      dismissProviderLowFundsAlert('smm_gateway');

      res.status(201).json({
        ok: true,
        orderId,
        reference: orderId,
        title: orderTitle,
        platform: selectedService.platform,
        serviceName: selectedService.name,
        serviceType: selectedService.serviceType,
        targetLink: sanitizedLink.link,
        quantity,
        retailPriceNgn,
        costKobo: retailCostKobo,
        status: 'processing',
        gateway: 'Social Gateway',
        newBalanceKobo: holdResult.newBalanceKobo,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Social Gateway order rejected';
      recordProviderFailure('smm_gateway', reason, Date.now() - startedAt);

      if (isLowFundsProviderError(reason)) {
        recordProviderLowFundsIncident({
          provider: 'smm_gateway',
          serviceName: orderTitle,
          errorMessage: 'Social Gateway balance is low. Please top up your reseller wallet.',
        });
      }

      console.error(`[SocialGateway] Order ${orderId} failed for user ${authUser.uid}:`, reason);
      let refunded = false;
      let newBalanceKobo: number | undefined;
      try {
        const refRes = await refundFailedServiceOrder({
          orderId,
          userId: authUser.uid,
          reason: 'Social Gateway order failed',
        });
        refunded = refRes.refunded;
        newBalanceKobo = refRes.newBalanceKobo;
      } catch (refundErr) {
        console.error(`[SocialGateway] CRITICAL: Auto-refund failed for ${orderId}:`, refundErr);
      }

      res.status(502).json({
        error: 'Order could not be processed at this time. Your wallet has not been charged.',
        refunded,
        newBalanceKobo,
      });
    }
  });

  app.post('/api/social/order-status', async (req, res) => {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to check order status.' });
      return;
    }

    if (!isAdminFirestoreConfigured()) {
      res.status(503).json({ error: 'Order tracking is temporarily unavailable.' });
      return;
    }

    const orderId =
      typeof req.body?.orderId === 'string' ? req.body.orderId.trim().slice(0, 80) : '';
    if (!orderId || !/^[A-Za-z0-9_-]+$/.test(orderId)) {
      res.status(400).json({ error: 'Please provide a valid order reference.' });
      return;
    }

    const order = await getServiceOrderByIdAdmin(orderId);
    if (!order || order.serviceKind !== 'social-boost') {
      res.status(404).json({ error: 'Social Boost order not found.' });
      return;
    }

    if (order.userId !== authUser.uid) {
      res.status(403).json({ error: 'You do not have permission to view this order.' });
      return;
    }

    if (order.status === 'completed' || order.status === 'refunded') {
      res.json({
        ok: true,
        orderId: order.orderId,
        status: order.status,
        changed: false,
      });
      return;
    }

    if (!order.externalOrderId || !getSocialGatewayConfigStatus().configured) {
      res.json({
        ok: true,
        orderId: order.orderId,
        status: 'processing',
        changed: false,
      });
      return;
    }

    try {
      const statusRes = await checkSocialOrderStatus(order.externalOrderId);

      if (statusRes.normalizedStatus === 'completed') {
        await completeServiceOrder({
          orderId: order.orderId,
          providerRef: order.externalOrderId,
          fulfillmentLabel: 'Order Ref',
          fulfillmentCode: order.orderId,
        });
        res.json({
          ok: true,
          orderId: order.orderId,
          status: 'completed',
          changed: true,
          remains: 0,
        });
        return;
      }

      if (statusRes.normalizedStatus === 'refunded') {
        const refRes = await refundFailedServiceOrder({
          orderId: order.orderId,
          userId: authUser.uid,
          reason: 'Order canceled or refunded by Social Gateway',
        });
        res.json({
          ok: true,
          orderId: order.orderId,
          status: 'refunded',
          changed: true,
          refunded: refRes.refunded,
          newBalanceKobo: refRes.newBalanceKobo,
        });
        return;
      }

      res.json({
        ok: true,
        orderId: order.orderId,
        status: 'processing',
        changed: false,
        remains: statusRes.remains,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Status check failed';
      console.error(`[SocialGateway] Status check failed for ${order.orderId}:`, msg);
      res.status(502).json({
        error: 'Unable to check order status right now. Please try again shortly.',
      });
    }
  });

  // Initial state
  app.get('/api/state', (_req, res) => {
    res.json({
      channels: store.channels,
      messages: store.messages,
    });
  });

  // Live SSE Stream
  app.get('/api/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sseClients.add(res);
    res.write(`event: connected\ndata: ${JSON.stringify({ connectedAt: new Date().toISOString() })}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  // Create a new virtual channel
  app.post('/api/channels', (req, res) => {
    const type = req.body?.type === 'email' || req.body?.type === 'webhook' ? req.body.type : 'sms';
    const region = typeof req.body?.region === 'string' && req.body.region.trim() ? req.body.region.trim() : 'US';
    const customLabel = typeof req.body?.label === 'string' ? req.body.label.trim() : '';
    const customAlias = typeof req.body?.alias === 'string' ? req.body.alias.trim() : '';

    const generated = generateVirtualAddress(type, region, customAlias);
    const channel: Channel = {
      id: `ch_${crypto.randomBytes(4).toString('hex')}`,
      type,
      address: generated.address,
      normalizedAddress: normalizeAddress(generated.address),
      label: customLabel || generated.label,
      region: type === 'sms' ? region : 'Global',
      createdAt: new Date().toISOString(),
    };

    store.channels.unshift(channel);
    saveStore(store);
    broadcastEvent('channel_created', channel);
    res.status(201).json(channel);
  });

  // Delete a channel
  app.delete('/api/channels/:id', (req, res) => {
    const { id } = req.params;
    const index = store.channels.findIndex((c) => c.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'Channel not found' });
      return;
    }
    store.channels.splice(index, 1);
    store.messages = store.messages.filter((m) => m.channelId !== id);
    saveStore(store);
    broadcastEvent('channel_deleted', { id });
    res.json({ ok: true, id });
  });

  // Receive verification code via HTTP POST / Webhook (JSON, Twilio form, Mailgun, plain text)
  const handleReceive = (req: express.Request, res: express.Response) => {
    const channelParam = req.params.channelId;
    const rawBody = req.body;
    const payloadObj: Record<string, unknown> =
      typeof rawBody === 'string'
        ? { body: rawBody }
        : rawBody && typeof rawBody === 'object'
          ? (rawBody as Record<string, unknown>)
          : {};

    const toField = String(
      payloadObj.to || payloadObj.To || payloadObj.recipient || payloadObj.channel || ''
    ).trim();
    const fromField = String(
      payloadObj.from ||
        payloadObj.From ||
        payloadObj.sender ||
        payloadObj.service ||
        payloadObj.app ||
        'External Sender'
    ).trim();
    const subjectField = payloadObj.subject || payloadObj.Subject;
    const subject = typeof subjectField === 'string' && subjectField.trim() ? subjectField.trim() : null;

    const bodyText = String(
      payloadObj.body ||
        payloadObj.Body ||
        payloadObj.text ||
        payloadObj.message ||
        payloadObj['body-plain'] ||
        payloadObj.content ||
        (typeof rawBody === 'string' ? rawBody : JSON.stringify(payloadObj))
    ).trim();

    if (!bodyText) {
      res.status(400).json({ error: 'Message body is required (provide body, text, or message).' });
      return;
    }

    const explicitCode =
      typeof payloadObj.code === 'string' || typeof payloadObj.code === 'number'
        ? String(payloadObj.code)
        : typeof payloadObj.otp === 'string' || typeof payloadObj.otp === 'number'
          ? String(payloadObj.otp)
          : null;

    let channel = findMatchingChannel(toField, channelParam);
    if (!channel) {
      const inferredType = toField.includes('@') ? 'email' : toField.startsWith('wh_') ? 'webhook' : 'sms';
      channel = {
        id: `ch_${crypto.randomBytes(4).toString('hex')}`,
        type: inferredType,
        address: toField || 'default-inbox@sms.twele.co',
        normalizedAddress: normalizeAddress(toField || 'default-inbox@sms.twele.co'),
        label: 'Auto-created Inbox',
        region: 'Global',
        createdAt: new Date().toISOString(),
      };
      store.channels.unshift(channel);
      broadcastEvent('channel_created', channel);
    }

    const parsed = extractVerificationData(bodyText, subject, explicitCode);
    const now = Date.now();
    const headersSubset: Record<string, string> = {};
    for (const [key, val] of Object.entries(req.headers)) {
      if (typeof val === 'string' && !key.toLowerCase().includes('cookie')) {
        headersSubset[key] = val;
      }
    }

    const message: VerificationMessage = {
      id: `msg_${crypto.randomBytes(5).toString('hex')}`,
      channelId: channel.id,
      channelType: channel.type,
      to: toField || channel.address,
      from: fromField,
      subject,
      body: bodyText,
      extractedCode: parsed.extractedCode,
      extractedLink: parsed.extractedLink,
      codePattern: parsed.codePattern,
      receivedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 10 * 60_000).toISOString(),
      rawHeaders: headersSubset,
      rawPayload:
        typeof rawBody === 'string' ? rawBody : JSON.stringify(payloadObj, null, 2),
    };

    store.messages.unshift(message);
    if (store.messages.length > 250) {
      store.messages = store.messages.slice(0, 250);
    }
    saveStore(store);
    broadcastEvent('message_received', message);

    res.status(201).json({
      ok: true,
      id: message.id,
      channelId: channel.id,
      channelAddress: channel.address,
      extractedCode: message.extractedCode,
      extractedLink: message.extractedLink,
      codePattern: message.codePattern,
      receivedAt: message.receivedAt,
    });
  };

  app.post('/api/receive', handleReceive);
  app.post('/api/v1/receive', handleReceive);
  app.post('/api/webhook/:channelId', handleReceive);

  // Delete single message
  app.delete('/api/messages/:id', (req, res) => {
    const { id } = req.params;
    const index = store.messages.findIndex((m) => m.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'Message not found' });
      return;
    }
    store.messages.splice(index, 1);
    saveStore(store);
    broadcastEvent('message_deleted', { id });
    res.json({ ok: true, id });
  });

  // Clear all messages for a channel
  app.post('/api/channels/:id/clear', (req, res) => {
    const { id } = req.params;
    store.messages = store.messages.filter((m) => m.channelId !== id);
    saveStore(store);
    broadcastEvent('inbox_cleared', { channelId: id });
    res.json({ ok: true, channelId: id });
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'silence-disabled-hmr-ws',
          transform(code, id) {
            if (id.includes('@vite/client') || id.endsWith('dist/client/client.mjs')) {
              return code
                .replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR WebSocket disabled */'
                )
                .replace('wsTransport.send(data);', '/* HMR send disabled */')
                .replace(
                  'else throw new SendBeforeConnectError("send was called before connect");',
                  'else return;'
                )
                .replace(
                  'else throw new SendBeforeConnectError("invoke was called before connect");',
                  'else return;'
                );
            }
          },
        },
      ],
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const staticAssetExtRegex = /\.(?:js|mjs|cjs|css|map|json|png|jpe?g|gif|svg|ico|webp|avif|woff2?|ttf|eot|txt|xml|webmanifest)$/i;
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          const baseName = path.basename(filePath);
          if (
            baseName === 'index.html' ||
            baseName === 'sw.js' ||
            baseName === 'manifest.json' ||
            baseName.startsWith('workbox-')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.use((req, res, next) => {
      if (
        (req.method !== 'GET' && req.method !== 'HEAD') ||
        req.path.startsWith('/api/') ||
        req.path.startsWith('/webhooks/') ||
        req.path === '/healthz'
      ) {
        next();
        return;
      }
      // Never serve index.html for missing hashed chunks or static files —
      // returning 200 text/html for a missing .js file causes Safari module MIME errors & blank screens.
      if (
        req.path.startsWith('/assets/') ||
        req.path.startsWith('/splash/') ||
        staticAssetExtRegex.test(req.path)
      ) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(404).type('text/plain').send('Asset not found');
        return;
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const startProductionKeepAlive = () => {
    if (process.env.NODE_ENV !== 'production') return;
    const rawUrl = (process.env.RENDER_EXTERNAL_URL || process.env.APP_URL || '').trim();
    if (!rawUrl) return;
    let pingTarget = '';
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:') return;
      pingTarget = `${parsed.origin}/api/health`;
    } catch {
      return;
    }
    const KEEP_ALIVE_INTERVAL_MS = 10 * 60 * 1000; // Every 10 minutes (< Render's 15m idle timeout)
    const timer = setInterval(() => {
      void fetch(pingTarget, {
        method: 'HEAD',
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      }).catch(() => {
        // Non-fatal transient network error; next interval will retry
      });
    }, KEEP_ALIVE_INTERVAL_MS);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  };

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Twele server running on http://0.0.0.0:${PORT}`);
    startProviderHealthMonitor();
    startProductionKeepAlive();
  });
}

startServer();
