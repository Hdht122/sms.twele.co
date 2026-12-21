export type ChannelType = 'sms' | 'email' | 'webhook' | 'voice';

export type RentalMode = 'one_time' | 'rental_7d' | 'rental_30d' | 'webhook';

export type RentalTier = 'sms' | 'premium_sms' | 'voice' | 'premium_voice';

export type ServiceScope = 'single' | 'multiple' | 'worldwide';

export type VoiceRouting = 'webphone' | 'forwarding';

export type SmsProviderId = '5sim' | 'sms-activate' | 'daisysms' | 'smspool' | 'simulation';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  username: string;
  photoURL?: string | null;
  balanceCents: number;
  createdAt: string;
  updatedAt: string;
}

export interface Channel {
  id: string;
  ownerId?: string;
  type: ChannelType;
  address: string;
  normalizedAddress: string;
  label: string;
  region: string;
  platformName: string;
  rentalMode: RentalMode;
  rentalTier?: RentalTier | null;
  serviceScope?: ServiceScope | null;
  voiceRouting?: VoiceRouting | null;
  forwardingNumber?: string | null;
  expiresAtMs?: number | null;
  provider?: SmsProviderId | null;
  providerOrderId?: string | null;
  status: 'active' | 'completed' | 'expired';
  createdAt: string;
}

export interface VerificationMessage {
  id: string;
  ownerId?: string;
  channelId: string;
  channelType: ChannelType;
  to: string;
  from: string;
  subject: string | null;
  body: string;
  extractedCode: string | null;
  extractedLink: string | null;
  codePattern: string | null;
  receivedAt: string;
  expiresAt: string;
  rawPayload: string;
}

export interface OrderRecord {
  id: string;
  ownerId: string;
  channelId: string;
  platformName: string;
  region: string;
  address: string;
  rentalMode: RentalMode;
  costCents: number;
  customerPriceNgn?: number;
  markupKobo?: number;
  wholesaleKobo?: number;
  status: 'active' | 'completed' | 'refunded' | 'pending_owner_approval' | 'rejected_by_owner';
  createdAt: string;
}

export interface WalletTransactionRecord {
  id: string;
  reference: string;
  kind: 'deposit' | 'bill';
  direction: 'credit' | 'debit';
  title: string;
  subtitle: string;
  provider: string;
  amountKobo: number;
  status: string;
  fulfillmentLabel?: string | null;
  fulfillmentCode?: string | null;
  coinSymbol?: string | null;
  coinNetwork?: string | null;
  cryptoAmount?: number | null;
  amountUsd?: number | null;
  payAddress?: string | null;
  paymentChannel?: string | null;
  serviceCategory?: string | null;
  serviceKind?: string | null;
  socialPlatform?: string | null;
  targetLink?: string | null;
  quantity?: number | null;
  meterToken?: string | null;
  units?: string | null;
  meterNo?: string | null;
  customerName?: string | null;
  discoName?: string | null;
  phone?: string | null;
  telco?: string | null;
  planName?: string | null;
  createdAt: string;
}

export type SocialPlatformId =
  | 'instagram'
  | 'tiktok'
  | 'youtube'
  | 'telegram'
  | 'facebook'
  | 'x';

export interface PublicSocialServiceItem {
  id: string;
  platform: SocialPlatformId;
  name: string;
  serviceType: string;
  min: number;
  max: number;
  retailNgnPer1000: number;
}

export type SupportTicketType = 'complaint' | 'wholesale';

export interface SupportTicket {
  id: string;
  ownerId: string;
  ticketType: SupportTicketType;
  category: string;
  subject: string;
  message: string;
  contactInfo: string;
  orderReference?: string | null;
  businessName?: string | null;
  estimatedVolume?: string | null;
  targetCountries?: string | null;
  status: 'open' | 'in_review' | 'resolved';
  adminReply?: string | null;
  adminReplyByName?: string | null;
  createdAt: string;
}

export interface PlatformSettings {
  exchangeRateNgn: number;
  markupNgn: number;
  airtimeMarkupPercent: number;
  dataMarkupNgn: number;
  billsFeeNgn: number;
  socialMarkupPercent: number;
  bankName: 'Wema Bank' | 'Moniepoint';
  smsProvider: '5sim' | 'sms-activate' | 'daisysms' | 'smspool';
  updatedBy?: string;
  updatedAt?: string;
}

export type AdminRole = 'owner' | 'staff';

export interface AdminRecord {
  uid: string;
  email: string;
  role?: 'staff';
  inviteToken?: string;
  addedBy: string;
  createdAt: string;
}

export interface StaffInvite {
  token: string;
  email: string;
  role: 'staff';
  status: 'pending' | 'accepted' | 'revoked';
  createdBy: string;
  createdAt: string;
  expiresAtMs: number;
  acceptedByUid?: string | null;
  acceptedAt?: string | null;
}

export type ActiveNavView = 'inbox' | 'get-number' | 'orders' | 'api';

export interface GatewayResellerBalances {
  sms: {
    provider: string;
    currency: string;
    configured?: boolean;
    balance: number | null;
    formatted: string;
    status: 'green' | 'amber' | 'red';
  };
  utility: {
    provider: string;
    currency: string;
    configured?: boolean;
    balance: number | null;
    formatted: string;
    status: 'green' | 'amber' | 'red';
  };
  esim: {
    provider: string;
    currency: string;
    configured?: boolean;
    balance: number | null;
    formatted: string;
    status: 'green' | 'amber' | 'red';
  };
  social?: {
    provider: string;
    currency: string;
    configured?: boolean;
    balance: number | null;
    formatted: string;
    status: 'green' | 'amber' | 'red';
  };
}
