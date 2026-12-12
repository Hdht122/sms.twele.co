import { auth } from '../firebase';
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

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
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
  const headers = await getAuthHeaders();
  const res = await fetch('/api/sms/order', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<LiveProviderOrderResponse> & {
    error?: string;
  };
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
  const headers = await getAuthHeaders();
  const res = await fetch(
    `/api/sms/order/${encodeURIComponent(provider)}/${encodeURIComponent(providerOrderId)}`,
    { headers }
  );
  const data = (await res.json().catch(() => ({}))) as Partial<LiveOrderPollResponse> & {
    error?: string;
  };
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
  const headers = await getAuthHeaders();
  const res = await fetch(
    `/api/sms/order/${encodeURIComponent(provider)}/${encodeURIComponent(providerOrderId)}/cancel`,
    { method: 'POST', headers }
  );
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; status?: string };
  return { ok: Boolean(data.ok), status: data.status || 'unknown' };
}

export async function finishLiveProviderOrder(
  provider: '5sim' | 'sms-activate' | 'daisysms' | 'smspool',
  providerOrderId: string
): Promise<void> {
  try {
    const headers = await getAuthHeaders();
    await fetch(
      `/api/sms/order/${encodeURIComponent(provider)}/${encodeURIComponent(providerOrderId)}/finish`,
      { method: 'POST', headers }
    );
  } catch {
    // Non-fatal cleanup call
  }
}
