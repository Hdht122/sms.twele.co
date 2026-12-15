import { authedFetchJson } from './authedFetch';
import type { RentalMode, SmsProviderId } from '../types';

export interface LiveProviderOrderResponse {
  mode: 'live' | 'simulation';
  provider: SmsProviderId;
  providerOrderId?: string;
  phoneNumber?: string;
  expiresAtMs?: number | null;
}

export interface LiveProviderMessage {
  from: string;
  body: string;
  extractedCode: string | null;
  extractedLink: string | null;
  codePattern: string | null;
  receivedAt: string;
}

export interface LiveOrderPollResponse {
  provider: SmsProviderId;
  providerOrderId: string;
  status: 'pending' | 'received' | 'completed' | 'canceled' | 'expired';
  messages: LiveProviderMessage[];
}

export function isLiveSmsProvider(
  provider?: SmsProviderId | null
): provider is '5sim' | 'sms-activate' | 'daisysms' | 'smspool' {
  return (
    provider === '5sim' ||
    provider === 'sms-activate' ||
    provider === 'daisysms' ||
    provider === 'smspool'
  );
}

export async function requestNumberFromBackend(input: {
  region: string;
  platformName: string;
  rentalMode: RentalMode;
}): Promise<LiveProviderOrderResponse> {
  const { res, data } = await authedFetchJson<Partial<LiveProviderOrderResponse>>(
    '/api/sms/order',
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
  if (!res.ok) {
    throw new Error(data.error || 'Unable to reserve a number from the SMS provider.');
  }
  return {
    mode: data.mode === 'live' ? 'live' : 'simulation',
    provider: data.provider || 'simulation',
    providerOrderId: data.providerOrderId,
    phoneNumber: data.phoneNumber,
    expiresAtMs: data.expiresAtMs ?? null,
  };
}

export async function pollLiveOrderMessages(
  provider: '5sim' | 'sms-activate' | 'daisysms' | 'smspool',
  providerOrderId: string
): Promise<LiveOrderPollResponse> {
  const { res, data } = await authedFetchJson<Partial<LiveOrderPollResponse>>(
    `/api/sms/order/${encodeURIComponent(provider)}/${encodeURIComponent(providerOrderId)}`
  );
  if (!res.ok) {
    throw new Error(data.error || 'Unable to check incoming SMS right now.');
  }
  return {
    provider: data.provider || provider,
    providerOrderId: data.providerOrderId || providerOrderId,
    status: data.status || 'pending',
    messages: Array.isArray(data.messages) ? data.messages : [],
  };
}

export async function cancelLiveProviderOrder(
  provider: '5sim' | 'sms-activate' | 'daisysms' | 'smspool',
  providerOrderId: string
): Promise<{ ok: boolean; status: string }> {
  const { data } = await authedFetchJson<{ ok?: boolean; status?: string }>(
    `/api/sms/order/${encodeURIComponent(provider)}/${encodeURIComponent(providerOrderId)}/cancel`,
    { method: 'POST' }
  );
  return { ok: Boolean(data.ok), status: data.status || 'unknown' };
}

export async function finishLiveProviderOrder(
  provider: '5sim' | 'sms-activate' | 'daisysms' | 'smspool',
  providerOrderId: string
): Promise<void> {
  try {
    await authedFetchJson(
      `/api/sms/order/${encodeURIComponent(provider)}/${encodeURIComponent(providerOrderId)}/finish`,
      { method: 'POST' }
    );
  } catch {
    // Non-fatal cleanup call
  }
}
