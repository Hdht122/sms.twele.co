import { COUNTRY_OPTIONS } from './catalog';

export interface TravelEsimPlan {
  id: string;
  label: string;
  dataGb: number;
  validityDays: number;
  usd: number;
  priceKobo?: number;
}

export interface TravelEsimDestination {
  id: string;
  code: string;
  name: string;
  flag: string;
  coverage: string;
  network: string;
  plans: TravelEsimPlan[];
}

export interface TravelEsimActivation {
  iccid: string;
  smdpAddress: string;
  activationCode: string;
  lpaString: string;
}

const STARTING_USD_BY_CODE: Record<string, number> = {
  US: 4.5,
  UK: 4.5,
  CA: 5.5,
  NG: 5.0,
  ZA: 5.0,
  NL: 4.5,
  DE: 4.5,
  FR: 4.5,
  ES: 4.5,
  IT: 4.5,
  AE: 6.0,
  TR: 4.5,
  GH: 6.0,
  KE: 5.5,
  AU: 5.0,
  SG: 4.5,
  JP: 5.0,
  KR: 5.0,
  BR: 6.0,
  MX: 5.5,
  IN: 4.5,
  SA: 5.5,
  QA: 6.0,
  EG: 5.5,
  MA: 5.5,
  TH: 4.0,
  MY: 4.0,
  ID: 4.5,
  PH: 5.0,
  VN: 4.0,
};

const NETWORK_BY_CODE: Record<string, string> = {
  US: 'AT&T / T-Mobile 5G',
  UK: 'EE / Vodafone 5G',
  CA: 'Rogers / Bell 5G',
  NG: 'MTN / Airtel 4G/5G',
  ZA: 'Vodacom / MTN 5G',
  NL: 'KPN / Odido 5G',
  DE: 'Telekom / Vodafone 5G',
  FR: 'Orange / SFR 5G',
  ES: 'Movistar / Orange 5G',
  IT: 'TIM / Vodafone 5G',
  AE: 'Etisalat / du 5G',
  TR: 'Turkcell / Vodafone 5G',
  GH: 'MTN / Telecel 4G',
  KE: 'Safaricom 4G/5G',
  AU: 'Telstra / Optus 5G',
  SG: 'Singtel / StarHub 5G',
  JP: 'NTT Docomo / SoftBank 5G',
  KR: 'SK Telecom / KT 5G',
  BR: 'Vivo / Claro 5G',
  MX: 'Telcel / AT&T 5G',
};

const EXTRA_DESTINATIONS: Array<{
  id: string;
  code: string;
  name: string;
  flag: string;
  coverage: string;
  network: string;
  startingUsd: number;
}> = [
  {
    id: 'europe-regional',
    code: 'EU',
    name: 'Europe (35+ Countries)',
    flag: '🇪🇺',
    coverage: '35+ European Countries',
    network: 'Multi-Carrier 4G/5G',
    startingUsd: 5.5,
  },
  {
    id: 'africa-regional',
    code: 'AF',
    name: 'Africa Regional',
    flag: '🌍',
    coverage: '20+ African Countries',
    network: 'Multi-Carrier 4G/5G',
    startingUsd: 8.0,
  },
  {
    id: 'global-130',
    code: 'GL',
    name: 'Global (130+ Countries)',
    flag: '🌐',
    coverage: '130+ Worldwide Destinations',
    network: 'Global Partner 4G/5G',
    startingUsd: 11.0,
  },
];

function buildPlansForStartingUsd(id: string, startingUsd: number): TravelEsimPlan[] {
  const roundUsd = (val: number) => Math.round(val * 100) / 100;
  return [
    {
      id: `${id}-1gb-7d`,
      label: '1 GB · 7 Days',
      dataGb: 1,
      validityDays: 7,
      usd: roundUsd(startingUsd),
    },
    {
      id: `${id}-3gb-15d`,
      label: '3 GB · 15 Days',
      dataGb: 3,
      validityDays: 15,
      usd: roundUsd(startingUsd * 2.1),
    },
    {
      id: `${id}-5gb-30d`,
      label: '5 GB · 30 Days',
      dataGb: 5,
      validityDays: 30,
      usd: roundUsd(startingUsd * 3.1),
    },
    {
      id: `${id}-10gb-30d`,
      label: '10 GB · 30 Days',
      dataGb: 10,
      validityDays: 30,
      usd: roundUsd(startingUsd * 5.2),
    },
  ];
}

const countryEntries: TravelEsimDestination[] = COUNTRY_OPTIONS.map((c) => {
  const id = c.code.toLowerCase();
  const startingUsd = STARTING_USD_BY_CODE[c.code] ?? 5.5;
  return {
    id,
    code: c.code,
    name: c.name,
    flag: c.flag,
    coverage: `${c.name} Local Data`,
    network: NETWORK_BY_CODE[c.code] ?? 'Local Tier-1 4G/5G',
    plans: buildPlansForStartingUsd(id, startingUsd),
  };
});

const extraEntries: TravelEsimDestination[] = EXTRA_DESTINATIONS.map((item) => ({
  id: item.id,
  code: item.code,
  name: item.name,
  flag: item.flag,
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
    title: '4. Keep your WhatsApp & primary SIM',
    body: 'Your Travel eSIM handles fast mobile data abroad while your existing WhatsApp number and home SIM keep working normally.',
  },
];

export const ESIM_WHAT_IS_GUIDE: {
  title: string;
  subtitle: string;
  sections: Array<{ heading: string; body: string }>;
} = {
  title: 'What is eSIM?',
  subtitle: 'Everything you need to know before buying your first Travel eSIM.',
  sections: [
    {
      heading: 'A digital SIM already inside your phone',
      body: 'An eSIM works just like a regular MTN, Airtel, or Glo SIM card, except there is no plastic card to insert. You download a mobile data plan directly onto your phone in minutes.',
    },
    {
      heading: 'Fast internet when you travel abroad',
      body: 'Instead of paying expensive roaming charges or queueing at the airport for a local SIM, a Travel eSIM connects you to top 4G/5G networks the moment your flight lands.',
    },
    {
      heading: 'Your Nigerian SIM and WhatsApp stay active',
      body: 'You do not have to remove your Nigerian SIM card. Your Nigerian number keeps receiving calls and bank OTPs while your Travel eSIM handles affordable data abroad — and your WhatsApp number stays exactly the same.',
    },
    {
      heading: 'How to check if your phone supports eSIM',
      body: 'Open your phone dialer and dial *#06#. If you see an EID number on screen (and your phone is unlocked), your iPhone or Android device supports eSIM.',
    },
  ],
};

export const ESIM_HOW_IT_WORKS_GUIDE: {
  title: string;
  subtitle: 'Four simple steps from purchase to fast 4G/5G data.',
  steps: Array<{ step: string; title: string; body: string }>;
} = {
  title: 'How eSIM Works',
  subtitle: 'Four simple steps from purchase to fast 4G/5G data.',
  steps: [
    {
      step: '01',
      title: 'Choose your destination and data plan',
      body: 'Search for the country you are visiting (such as Nigeria, UK, Canada, UAE, or USA), choose iPhone or Android, and select the GB bundle that fits your trip.',
    },
    {
      step: '02',
      title: 'Pay instantly from your Twele SMS wallet',
      body: 'Confirm your order in Naira. Your Travel eSIM QR code and manual SM-DP+ activation code are delivered immediately on your receipt.',
    },
    {
      step: '03',
      title: 'Install on Wi-Fi before you travel',
      body: 'Go to Settings → Mobile Service / SIMs → Add eSIM, then scan the QR code or paste the SM-DP+ address and activation code while connected to Wi-Fi.',
    },
    {
      step: '04',
      title: 'Turn on Data Roaming when you land',
      body: 'Once you arrive at your destination, select your new Travel eSIM for Mobile Data and switch on Data Roaming. Your phone connects automatically within seconds.',
    },
  ],
};

export function filterTravelEsimDestinations(
  destinations: TravelEsimDestination[],
  rawQuery: string
): TravelEsimDestination[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return destinations;
  return destinations.filter(
    (dest) =>
      dest.name.toLowerCase().includes(q) ||
      dest.code.toLowerCase().includes(q) ||
      dest.coverage.toLowerCase().includes(q)
  );
}

export function computeTravelEsimCostKobo(
  planUsd: number,
  exchangeRateNgn: number,
  markupNgn: number
): number {
  const ngn = Math.round(planUsd * exchangeRateNgn + markupNgn);
  return Math.max(0, ngn) * 100;
}

export function buildTravelEsimActivation(
  destId: string,
  token: string,
  iccidSuffix: string
): TravelEsimActivation {
  const cleanDest = destId.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'GL';
  const cleanToken = token.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'TWL001';
  const cleanDigits = iccidSuffix.replace(/\D/g, '').padStart(11, '0').slice(-11);
  const smdpAddress = 'rsp.twele-esim.com';
  const activationCode = `TWL-${cleanDest}-${cleanToken}`;
  const iccid = `89012600${cleanDigits}`;
  return {
    iccid,
    smdpAddress,
    activationCode,
    lpaString: `LPA:1$${smdpAddress}$${activationCode}`,
  };
}
