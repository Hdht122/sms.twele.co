export interface BettingProvider {
  id: string;
  name: string;
  idLabel: string;
  placeholder: string;
}

export const BETTING_PROVIDERS: BettingProvider[] = [
  {
    id: 'bet9ja',
    name: 'Bet9ja',
    idLabel: 'Bet9ja User ID',
    placeholder: 'Enter your Bet9ja User ID',
  },
  {
    id: 'sportybet',
    name: 'SportyBet',
    idLabel: 'SportyBet Phone / User ID',
    placeholder: 'e.g. 08031234567',
  },
  {
    id: '1xbet',
    name: '1xBet',
    idLabel: '1xBet Account ID',
    placeholder: 'Enter your 1xBet Account ID',
  },
  {
    id: 'betking',
    name: 'BetKing',
    idLabel: 'BetKing User ID',
    placeholder: 'Enter your BetKing User ID',
  },
  {
    id: 'msport',
    name: 'MSport',
    idLabel: 'MSport Phone / Account ID',
    placeholder: 'e.g. 08031234567',
  },
  {
    id: 'betway',
    name: 'BetWay',
    idLabel: 'BetWay Phone / Account ID',
    placeholder: 'e.g. 08031234567',
  },
];

export const BETTING_AMOUNT_PRESETS = [500, 1000, 2000, 5000, 10000];
export const BETTING_MIN_NGN = 100;
export const BETTING_MAX_NGN = 200000;

export function getBettingProvider(providerId: string): BettingProvider {
  return BETTING_PROVIDERS.find((p) => p.id === providerId) || BETTING_PROVIDERS[0];
}

export function computeBettingCostKobo(amountNgn: number): number {
  if (!Number.isFinite(amountNgn) || amountNgn <= 0) return 0;
  return Math.round(amountNgn) * 100;
}

export function validateBettingOrder(params: {
  providerId: string;
  customerId: string;
  amountNgn: number;
}): string | null {
  const provider = getBettingProvider(params.providerId);
  const trimmedId = params.customerId.trim();
  if (trimmedId.length < 3) {
    return `Enter a valid ${provider.idLabel}.`;
  }
  if (
    !Number.isFinite(params.amountNgn) ||
    params.amountNgn < BETTING_MIN_NGN ||
    params.amountNgn > BETTING_MAX_NGN
  ) {
    return `Betting amount must be between ₦${BETTING_MIN_NGN.toLocaleString('en-NG')} and ₦${BETTING_MAX_NGN.toLocaleString('en-NG')}.`;
  }
  return null;
}
