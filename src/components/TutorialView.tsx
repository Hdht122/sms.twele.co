import { ArrowLeft, CalendarClock, Landmark, PlayCircle, Smartphone } from 'lucide-react';

interface TutorialViewProps {
  onGoBuyNumber: () => void;
  onOpenRent30Day: () => void;
  onOpenFund: () => void;
  onBackHome?: () => void;
}

const TUTORIAL_STEPS = [
  {
    id: 'buy-otp',
    icon: Smartphone,
    title: 'How to Buy a Virtual Number & Receive OTP',
    duration: '1 min guide',
    steps: [
      'Tap Buy Number from Quick Services on the Home dashboard.',
      'Select your target Country first (Nigeria, UK, Canada, or 196 countries), then select the App (WhatsApp, Telegram, TikTok, etc.).',
      'Tap Get Number to rent the line and receive your verification code within seconds.',
      'If no OTP arrives within 20 minutes (or you cancel early), your held funds are automatically returned to your Naira wallet.',
    ],
  },
  {
    id: 'rent-30d',
    icon: CalendarClock,
    title: 'How 30-Day SMS & Voice Number Rentals Work',
    duration: '2 min guide',
    steps: [
      'Open the 3-line menu or Buy Number screen and choose Rent 30-Day Number.',
      'Pick SMS Numbers (Single or Multiple apps, 300 SMS/service), Premium SMS (Unlimited worldwide), Voice Numbers (WebPhone or Forwarding), or Premium Voice.',
      'Keep the same number active for 30 days and renew anytime right inside your Active Inbox.',
    ],
  },
  {
    id: 'fund-wallet',
    icon: Landmark,
    title: 'How to Fund Your Naira Wallet',
    duration: '1 min guide',
    steps: [
      'Tap Add Money on the purple Total Balance card.',
      'Choose a quick amount (₦1,000 – ₦10,000) or enter a custom Naira amount.',
      'Copy your dedicated Wema Bank or Moniepoint account number and complete the transfer.',
    ],
  },
];

export function TutorialView({
  onGoBuyNumber,
  onOpenRent30Day,
  onOpenFund,
  onBackHome,
}: TutorialViewProps) {
  return (
    <div className="max-w-xl mx-auto px-4 py-5 space-y-4 pb-24">
      {onBackHome && (
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 bg-white/90 hover:bg-white rounded-xl shadow-xs text-xs font-semibold text-slate-800 cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Home</span>
        </button>
      )}

      <div>
        <h1 className="text-xl font-bold text-slate-900 font-display">
          Video &amp; Step Guides
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Learn how to buy numbers, receive SMS OTP codes, and manage 30-day rentals.
        </p>
      </div>

      <div className="space-y-3">
        {TUTORIAL_STEPS.map((guide) => {
          const Icon = guide.icon;
          return (
            <section
              key={guide.id}
              className="bg-white border border-slate-100 shadow-sm rounded-3xl p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-[#F5F3FF] text-[#7C3AED] flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">{guide.title}</h2>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7C3AED]">
                      <PlayCircle className="w-3 h-3" />
                      <span>{guide.duration}</span>
                    </span>
                  </div>
                </div>
              </div>

              <ol className="space-y-2 text-xs text-slate-600 pl-1">
                {guide.steps.map((step, idx) => (
                  <li key={step} className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-800 font-mono font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>

              <div className="pt-1">
                {guide.id === 'buy-otp' && (
                  <button
                    type="button"
                    onClick={onGoBuyNumber}
                    className="px-4 py-2 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl cursor-pointer transition-colors"
                  >
                    Try Buy Number
                  </button>
                )}
                {guide.id === 'rent-30d' && (
                  <button
                    type="button"
                    onClick={onOpenRent30Day}
                    className="px-4 py-2 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl cursor-pointer transition-colors"
                  >
                    Try 30-Day Rental
                  </button>
                )}
                {guide.id === 'fund-wallet' && (
                  <button
                    type="button"
                    onClick={onOpenFund}
                    className="px-4 py-2 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl cursor-pointer transition-colors"
                  >
                    Add Money Now
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
