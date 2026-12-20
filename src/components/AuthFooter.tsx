import { useEffect, useState } from 'react';
import { FileText, ShieldCheck, X } from 'lucide-react';

type LegalTab = 'terms' | 'privacy';

export function AuthFooter() {
  const [openTab, setOpenTab] = useState<LegalTab | null>(null);

  useEffect(() => {
    if (!openTab) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenTab(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openTab]);

  return (
    <>
      <footer className="pt-2 text-center space-y-1.5 select-none">
        <p className="text-xs font-medium text-slate-600 leading-relaxed">
          &copy; 2026 Twele. All rights reserved.
        </p>
        <p className="text-[11px] font-medium text-slate-500 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setOpenTab('terms')}
            className="hover:text-[#5b11ed] underline-offset-2 hover:underline cursor-pointer transition-colors"
          >
            Terms
          </button>
          <span aria-hidden="true">&middot;</span>
          <button
            type="button"
            onClick={() => setOpenTab('privacy')}
            className="hover:text-[#5b11ed] underline-offset-2 hover:underline cursor-pointer transition-colors"
          >
            Privacy
          </button>
        </p>
      </footer>

      {openTab && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="twele-legal-modal-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/55 backdrop-blur-xs"
          onClick={() => setOpenTab(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[86dvh] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-purple-100 flex flex-col overflow-hidden text-left"
          >
            {/* Header */}
            <div className="px-5 pt-4 pb-3 border-b border-purple-100/80 flex items-center justify-between gap-3 shrink-0 bg-[#FBF9FF]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-[#5b11ed]/10 text-[#5b11ed] flex items-center justify-center shrink-0">
                  {openTab === 'terms' ? (
                    <FileText className="w-4 h-4" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" />
                  )}
                </span>
                <div className="min-w-0">
                  <h2
                    id="twele-legal-modal-title"
                    className="text-sm sm:text-base font-extrabold font-display text-slate-900 truncate"
                  >
                    {openTab === 'terms' ? 'Terms of Service' : 'Privacy Policy'}
                  </h2>
                  <p className="text-[11px] font-medium text-slate-500">
                    Last updated: December 2026
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpenTab(null)}
                aria-label="Close legal notice"
                className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Switcher Tabs */}
            <div className="px-5 pt-3 shrink-0">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#F7F6FB] border border-purple-100">
                <button
                  type="button"
                  onClick={() => setOpenTab('terms')}
                  className={`py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                    openTab === 'terms'
                      ? 'bg-[#5b11ed] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Terms of Service
                </button>
                <button
                  type="button"
                  onClick={() => setOpenTab('privacy')}
                  className={`py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                    openTab === 'privacy'
                      ? 'bg-[#5b11ed] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Privacy Policy
                </button>
              </div>
            </div>

            {/* Scrollable Legal Content */}
            <div className="p-5 overflow-y-auto space-y-4 text-xs sm:text-[13px] text-slate-700 leading-relaxed select-text">
              {openTab === 'terms' ? (
                <>
                  <section className="space-y-1">
                    <h3 className="text-sm font-bold text-slate-900">1. Overview</h3>
                    <p>
                      Twele (sms.twele.co) provides automated digital telecommunications services,
                      including temporary virtual phone numbers for online SMS verification, mobile
                      airtime, data bundles, and utility bill payments.
                    </p>
                  </section>

                  <section className="space-y-1">
                    <h3 className="text-sm font-bold text-slate-900">
                      2. Account &amp; Eligibility
                    </h3>
                    <p>
                      You are responsible for maintaining the confidentiality of your login
                      credentials, passkeys, and account access. You agree to provide accurate email
                      information for account notifications and receipts.
                    </p>
                  </section>

                  <section className="space-y-1">
                    <h3 className="text-sm font-bold text-slate-900">3. Acceptable Use Policy</h3>
                    <p>
                      All services and virtual numbers are provided strictly for legitimate
                      verification and personal communications. Using Twele numbers or services for
                      fraudulent activities, financial scams, harassment, spam, or any illegal
                      activities under Nigerian or international law is strictly prohibited. Any
                      violation will result in immediate account termination and forfeiture of
                      wallet balance.
                    </p>
                  </section>

                  <section className="space-y-1.5">
                    <h3 className="text-sm font-bold text-slate-900">
                      4. Wallet Funding &amp; Pricing
                    </h3>
                    <ul className="list-disc pl-4 space-y-1">
                      <li>
                        All account balances, transactions, and service charges are denominated in
                        Nigerian Naira (NGN).
                      </li>
                      <li>
                        Service rates are displayed on the platform and may be adjusted dynamically.
                      </li>
                      <li>
                        Payment of wallet funding is processed through secure, authorized payment
                        gateways.
                      </li>
                    </ul>
                  </section>

                  <section className="space-y-1.5">
                    <h3 className="text-sm font-bold text-slate-900">
                      5. Delivery &amp; Refund Policy
                    </h3>
                    <ul className="list-disc pl-4 space-y-1">
                      <li>
                        <strong>Virtual SMS Numbers:</strong> If a verification code is not received
                        within the designated timeout window, the full cost of the number is
                        automatically credited back to your wallet balance.
                      </li>
                      <li>
                        <strong>Airtime, Mobile Data &amp; Utility Bills:</strong> Once a top-up or
                        bill payment is processed and confirmed with the network operator or utility
                        provider, the transaction is final and non-refundable.
                      </li>
                      <li>
                        If a bill payment fails at the provider level, the debited amount will be
                        returned to your wallet balance.
                      </li>
                    </ul>
                  </section>

                  <section className="space-y-1">
                    <h3 className="text-sm font-bold text-slate-900">6. Service Availability</h3>
                    <p>
                      While we strive for 24/7 uptime, services rely on mobile network operators and
                      utility providers. We do not guarantee delivery if an external carrier network
                      is experiencing nationwide downtime.
                    </p>
                  </section>
                </>
              ) : (
                <>
                  <section className="space-y-1.5">
                    <h3 className="text-sm font-bold text-slate-900">
                      1. Information We Collect
                    </h3>
                    <ul className="list-disc pl-4 space-y-1">
                      <li>
                        <strong>Account Data:</strong> Your email address, used solely for
                        authentication, security verification, and transactional receipts.
                      </li>
                      <li>
                        <strong>Transaction History:</strong> Records of wallet funding, orders, and
                        service usage for your personal accounting and receipt generation.
                      </li>
                      <li>
                        We NEVER collect, store, or have access to your bank account passwords,
                        debit card numbers, BVN, or National Identity Number (NIN).
                      </li>
                    </ul>
                  </section>

                  <section className="space-y-1.5">
                    <h3 className="text-sm font-bold text-slate-900">2. How Your Data Is Used</h3>
                    <p>Your information is used exclusively to:</p>
                    <ul className="list-disc pl-4 space-y-1">
                      <li>Authenticate your access and secure your account.</li>
                      <li>Deliver transactional receipts and order notifications.</li>
                      <li>Investigate and resolve service support tickets.</li>
                    </ul>
                  </section>

                  <section className="space-y-1.5">
                    <h3 className="text-sm font-bold text-slate-900">
                      3. Security &amp; Data Protection
                    </h3>
                    <ul className="list-disc pl-4 space-y-1">
                      <li>
                        All data transmitted between your device and Twele is protected with
                        end-to-end HTTPS encryption.
                      </li>
                      <li>
                        Verification codes received on virtual numbers are private to your session
                        and are automatically cleared according to data retention schedules.
                      </li>
                    </ul>
                  </section>

                  <section className="space-y-1">
                    <h3 className="text-sm font-bold text-slate-900">4. Contact &amp; Support</h3>
                    <p>
                      For any questions, privacy inquiries, or account assistance, contact our
                      support team at{' '}
                      <a
                        href="mailto:support@sms.twele.co"
                        className="font-bold text-[#5b11ed] hover:underline"
                      >
                        support@sms.twele.co
                      </a>
                      .
                    </p>
                  </section>
                </>
              )}
            </div>

            {/* Footer Action */}
            <div className="px-5 py-3.5 border-t border-purple-100/80 bg-[#FBF9FF] shrink-0 pb-[max(14px,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => setOpenTab(null)}
                className="w-full py-2.5 px-4 rounded-xl bg-[#5b11ed] hover:bg-[#490bc4] text-white text-xs font-bold cursor-pointer transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
