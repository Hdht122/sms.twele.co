import { COUNTRY_OPTIONS } from './catalog';

export interface TravelEsimPlan {
  id: string;
  label: string;
  dataGb: number;
  validityDays: number;
  usd: number;
}

export interface TravelEsimDestination {
  id: string;
  code: string;
  flag: string;
  name: string;
  coverage: string;
  network: string;
  plans: TravelEsimPlan[];
}

const DESTINATION_OVERRIDES: Record<
  string,
  { startingUsd: number; network: string; coverage?: string }
> = {
  AL: { startingUsd: 0.35, network: 'Vodafone AL / One' },
  DZ: { startingUsd: 0.35, network: 'Ooredoo / Mobilis' },
  AD: { startingUsd: 1.4, network: 'Andorra Telecom' },
  AO: { startingUsd: 6.5, network: 'Unitel Angola' },
  AR: { startingUsd: 0.54, network: 'Claro / Movistar' },
  US: { startingUsd: 4.5, network: 'AT&T / T-Mobile' },
  UK: { startingUsd: 4.0, network: 'EE / Vodafone UK' },
  CA: { startingUsd: 5.5, network: 'Rogers / Bell' },
  NG: { startingUsd: 3.2, network: 'MTN / Airtel NG' },
  AE: { startingUsd: 5.0, network: 'Etisalat / du' },
  FR: { startingUsd: 3.8, network: 'Orange / SFR' },
  DE: { startingUsd: 3.8, network: 'Telekom / Vodafone DE' },
  ES: { startingUsd: 3.6, network: 'Movistar / Orange ES' },
  IT: { startingUsd: 3.6, network: 'TIM / Vodafone IT' },
  GH: { startingUsd: 4.2, network: 'MTN Ghana / Telecel' },
  KE: { startingUsd: 4.0, network: 'Safaricom / Airtel KE' },
  ZA: { startingUsd: 4.0, network: 'Vodacom / MTN ZA' },
  TR: { startingUsd: 2.9, network: 'Turkcell / Vodafone TR' },
  SA: { startingUsd: 4.8, network: 'STC / Mobily' },
  JP: { startingUsd: 4.5, network: 'NTT Docomo / SoftBank' },
  AU: { startingUsd: 4.8, network: 'Telstra / Optus' },
};

const EXTRA_DESTINATIONS: Array<{
  id: string;
  code: string;
  flag: string;
  name: string;
  coverage: string;
  network: string;
  startingUsd: number;
}> = [
  {
    id: 'ax',
    code: 'AX',
    flag: '🇦🇽',
    name: 'Aland Islands',
    coverage: 'Aland Islands · 4G / 5G',
    network: 'Elisa / Telia FI',
    startingUsd: 0.94,
  },
  {
    id: 'ai',
    code: 'AI',
    flag: '🇦🇮',
    name: 'Anguilla',
    coverage: 'Anguilla · 4G / LTE',
    network: 'Flow / Digicel',
    startingUsd: 2.75,
  },
  {
    id: 'eu',
    code: 'EU',
    flag: '🇪🇺',
    name: 'Europe (36 Countries)',
    coverage: 'EU + Schengen · 5G / LTE',
    network: 'Orange / Telefonica',
    startingUsd: 4.5,
  },
  {
    id: 'global',
    code: 'GL',
    flag: '🌐',
    name: 'Global (120+ Countries)',
    coverage: 'Worldwide · 4G / 5G',
    network: 'Multi-Carrier Roaming',
    startingUsd: 8.0,
  },
];

function buildPlansForStartingUsd(id: string, startingUsd: number): TravelEsimPlan[] {
  const base = Math.max(0.35, startingUsd);
  const roundUsd = (val: number) => Number(val.toFixed(2));
  return [
    { id: `${id}-1gb`, label: '1GB · 7 Days', dataGb: 1, validityDays: 7, usd: roundUsd(base) },
    {
      id: `${id}-3gb`,
      label: '3GB · 15 Days',
      dataGb: 3,
      validityDays: 15,
      usd: roundUsd(base * 2.15),
    },
    {
      id: `${id}-5gb`,
      label: '5GB · 30 Days',
      dataGb: 5,
      validityDays: 30,
      usd: roundUsd(base * 3.25),
    },
    {
      id: `${id}-10gb`,
      label: '10GB · 30 Days',
      dataGb: 10,
      validityDays: 30,
      usd: roundUsd(base * 5.4),
    },
  ];
}

const countryEntries: TravelEsimDestination[] = COUNTRY_OPTIONS.map((c) => {
  const override = DESTINATION_OVERRIDES[c.code];
  const startingUsd = override ? override.startingUsd : Math.max(1.2, Number((c.usdBase * 3.2).toFixed(2)));
  return {
    id: c.code.toLowerCase(),
    code: c.code,
    flag: c.flag,
    name: c.name,
    coverage: override?.coverage || `${c.name} · 4G / 5G`,
    network: override?.network || 'Local Tier-1 Carrier',
    plans: buildPlansForStartingUsd(c.code.toLowerCase(), startingUsd),
  };
});

const extraEntries: TravelEsimDestination[] = EXTRA_DESTINATIONS.map((item) => ({
  id: item.id,
  code: item.code,
  flag: item.flag,
  name: item.name,
  coverage: item.coverage,
  network: item.network,
  plans: buildPlansForStartingUsd(item.id, item.startingUsd),
}));

export const TRAVEL_ESIM_DESTINATIONS: TravelEsimDestination[] = [
  ...countryEntries,
  ...extraEntries,
].sort((a, b) => a.name.localeCompare(b.name));

export const ESIM_BEGINNER_TIPS: Array<{ title: string; body: string }> = [
  {
    title: '1. What is an eSIM?',
    body: 'An eSIM is a built-in digital SIM card. You do not need to remove your physical SIM or visit a store—just install it on your phone in minutes.',
  },
  {
    title: '2. Check if your phone supports eSIM',
    body: 'Dial *#06# on your phone. If you see an EID number, your device supports eSIM. Make sure your phone is carrier-unlocked.',
  },
  {
    title: '3. Install before you travel',
    body: 'Add the eSIM while connected to Wi-Fi before your flight. Once you land, turn on the Travel eSIM line and enable Data Roaming.',
  },
  {
    title: '4. Keep your WhatsApp & main number',
    body: 'Your Travel eSIM handles fast mobile data abroad while your existing WhatsApp number and home SIM keep working normally.',
  },
];

export function filterTravelEsimDestinations(
  destinations: TravelEsimDestination[],
  queryText: string
): TravelEsimDestination[] {
  const q = queryText.trim().toLowerCase();
  if (!q) return destinations;
  return destinations.filter(
    (d) =>
      d.name.toLowerCase().includes(q) ||
      d.code.toLowerCase().includes(q) ||
      d.coverage.toLowerCase().includes(q)
  );
}

export function computeTravelEsimCostKobo(
  planUsd: number,
  exchangeRateNgn: number,
  markupNgn = 0
): number {
  const safeUsd = Math.max(0, planUsd);
  const ngn = Math.round(safeUsd * exchangeRateNgn + markupNgn);
  return Math.max(0, ngn) * 100;
}

export function buildTravelEsimActivation(
  destinationId: string,
  randomToken: string,
  iccidSuffix: string
): {
  iccid: string;
  smdpAddress: string;
  activationCode: string;
  lpaString: string;
} {
  const cleanCode = randomToken.replace(/[^A-Z0-9-]/gi, '').toUpperCase() || 'TWL8842';
  const cleanIccid = iccidSuffix.replace(/\D/g, '').padEnd(11, '0').slice(0, 11);
  const destPrefix = destinationId.toUpperCase().slice(0, 3);
  const smdpAddress = 'rsp.twele-esim.com';
  const activationCode = `TWL-${destPrefix}-${cleanCode}`;
  return {
    iccid: `89012600${cleanIccid}`,
    smdpAddress,
    activationCode,
    lpaString: `LPA:1$${smdpAddress}$${activationCode}`,
  };
}
