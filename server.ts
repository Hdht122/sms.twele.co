import express from 'express';
import http from 'node:http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import dotenv from 'dotenv';
import {
  createPendingCryptoTransaction,
  createPendingPaystackTransaction,
  getStoredMoniepointAccount,
  isAdminFirestoreConfigured,
  markCryptoTransactionFailed,
  markPaystackTransactionFailed,
  saveMoniepointVirtualAccount,
  settleCryptoTransactionAtomically,
  settleMonnifyDepositAtomically,
  settlePaystackTransactionAtomically,
  verifyAdminIdToken,
} from './server/firebaseAdmin.ts';
import {
  CRYPTO_MAX_DEPOSIT_USD,
  CRYPTO_MIN_DEPOSIT_USD,
  buildCryptoOrderId,
  createNowPaymentsInvoice,
  getCryptoConfigStatus,
  getUsdToNgnRate,
  isValidCryptoOrderId,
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
  PAYSTACK_GH_MAX_GHS,
  PAYSTACK_GH_MIN_GHS,
  PAYSTACK_MAX_DEPOSIT_NAIRA,
  PAYSTACK_MIN_DEPOSIT_NAIRA,
  buildPaystackMomoReference,
  buildPaystackReference,
  getGhsToNgnRate,
  getPaystackConfigStatus,
  initializePaystackGhanaMomo,
  initializePaystackTransaction,
  isValidPaystackReference,
  verifyPaystackSignature,
  verifyPaystackTransaction,
} from './server/paystack.ts';
import {
  cancelLiveOrder,
  checkLiveOrderStatus,
  finishLiveOrder,
  getSmsProviderConfig,
  orderLiveNumber,
  type LiveSmsProvider,
} from './server/smsProvider.ts';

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

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_FILE = path.join(DATA_DIR, 'verify-relay-store.json');

const verifiedTokenCache = new Map<
  string,
  { uid: string; email: string; name: string; expiresAt: number }
>();

async function verifyFirebaseBearerToken(
  req: express.Request
): Promise<{ uid: string; email: string; name: string } | null> {
  const header = String(req.headers.authorization || '').trim();
  if (!header.startsWith('Bearer ')) return null;
  const idToken = header.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) return null;

  const cacheKey = crypto.createHash('sha256').update(idToken).digest('hex');
  const cached = verifiedTokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { uid: cached.uid, email: cached.email, name: cached.name };
  }

  const verified = await verifyAdminIdToken(idToken);
  if (!verified) return null;

  verifiedTokenCache.set(cacheKey, { ...verified, expiresAt: Date.now() + 60_000 });
  if (verifiedTokenCache.size > 500) {
    verifiedTokenCache.clear();
  }
  return verified;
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
          status?: string;
          amount?: number;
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
      if (eventType !== 'charge.success') {
        console.log(`[Paystack Webhook] Ignored non-charge.success event: ${eventType || 'unknown'}`);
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
          channel: verified.channel,
          paidAt: verified.paidAt,
          customerEmail: verified.customerEmail,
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
            `[Monnify Webhook] Ignored non-Twele SMS account reference: ${verified.accountReference}`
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
        console.warn(`[Crypto Webhook] Ignored non-Twele SMS crypto order: "${orderId}"`);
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

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      channels: store.channels.length,
      messages: store.messages.length,
    });
  });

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

  // Profile picture upload & serving
  const AVATARS_DIR = path.join(DATA_DIR, 'avatars');
  const SAFE_UID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

  app.post('/api/profile/avatar', (req, res) => {
    const uid = typeof req.body?.uid === 'string' ? req.body.uid.trim() : '';
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl.trim() : '';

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
      res.json({ ok: true, photoURL: `/api/avatars/${uid}?v=${Date.now()}` });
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
        : authUser.name || authUser.email.split('@')[0] || 'Twele SMS User';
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

    try {
      const baseUrl = resolvePublicAppBaseUrl(req);
      const initialized = await initializePaystackTransaction({
        email,
        amountNaira,
        reference,
        userId: authUser.uid,
        callbackUrl: `${baseUrl}/?paystack_callback=1&reference=${encodeURIComponent(reference)}`,
      });

      console.log(
        `[Paystack Initialize] Created pending deposit of ₦${amountNaira} for user ${authUser.uid} (ref: ${reference}).`
      );
      res.status(201).json({
        authorization_url: initialized.authorization_url,
        reference: initialized.reference,
        amount: initialized.amountNaira,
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

    const rawUsd = req.body?.amountUsd ?? req.body?.amount;
    const amountUsd = Math.round(Number(rawUsd) * 100) / 100;
    if (
      !Number.isFinite(amountUsd) ||
      amountUsd < CRYPTO_MIN_DEPOSIT_USD ||
      amountUsd > CRYPTO_MAX_DEPOSIT_USD
    ) {
      res.status(400).json({
        error: `Crypto deposit must be between $${CRYPTO_MIN_DEPOSIT_USD} and $${CRYPTO_MAX_DEPOSIT_USD}.`,
      });
      return;
    }

    if (!isAdminFirestoreConfigured()) {
      console.error('[Crypto Initialize] FIREBASE_SERVICE_ACCOUNT is not configured on the server.');
      res.status(500).json({ error: 'Payment service is not fully configured on the server.' });
      return;
    }

    const usdRate = getUsdToNgnRate();
    const creditAmountNaira = Math.round(amountUsd * usdRate);
    const email = authUser.email || `${authUser.uid}@sms.twele.co`;
    const orderId = buildCryptoOrderId();

    try {
      await createPendingCryptoTransaction({
        orderId,
        userId: authUser.uid,
        email,
        amountUsd,
        creditAmountNaira,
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
      const invoice = await createNowPaymentsInvoice({
        orderId,
        amountUsd,
        description: `Twele SMS Wallet Top-Up ($${amountUsd})`,
        ipnCallbackUrl: `${baseUrl}/api/webhook/nowpayments`,
        successUrl: `${baseUrl}/?crypto_callback=1&order=${encodeURIComponent(orderId)}`,
        cancelUrl: `${baseUrl}/?crypto_callback=cancelled`,
      });

      console.log(
        `[Crypto Initialize] Created pending $${amountUsd} (₦${creditAmountNaira}) invoice for user ${authUser.uid} (order: ${orderId}).`
      );
      res.status(201).json({
        invoice_url: invoice.invoice_url,
        orderId: invoice.orderId,
        amountUsd: invoice.amountUsd,
        creditAmountNaira,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(
        `[Crypto Initialize] NOWPayments error for user ${authUser.uid} (order: ${orderId}):`,
        message
      );
      await markCryptoTransactionFailed(orderId, message);
      res.status(502).json({
        error: message || 'Unable to start crypto transfer checkout right now.',
      });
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

  app.get('/api/sms/status', (_req, res) => {
    const config = getSmsProviderConfig();
    res.json({
      configured: config.configured,
      provider: config.provider,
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
      res.json({ mode: 'simulation', provider: 'simulation' });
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

    try {
      const order = await orderLiveNumber({ region, platformName, rentalMode });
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
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to order live number right now.',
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
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Twele SMS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
