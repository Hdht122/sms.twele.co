import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BriefcaseBusiness,
  CheckCircle2,
  ChevronRight,
  Lock,
  MessageSquareWarning,
  Send,
  Ticket,
  X,
} from 'lucide-react';
import { toUserFriendlyError } from '../lib/errorFormat';
import type { SupportTicket, SupportTicketType, UserProfile } from '../types';

interface SupportViewProps {
  userProfile: UserProfile;
  tickets: SupportTicket[];
  onSubmitTicket: (input: {
    ticketType: SupportTicketType;
    category: string;
    subject: string;
    message: string;
    contactInfo: string;
    orderReference?: string;
    businessName?: string;
    estimatedVolume?: string;
    targetCountries?: string;
  }) => Promise<string>;
  onDeleteTicket?: (ticketId: string) => Promise<void>;
  onBackHome?: () => void;
}

type SupportTab = 'complaint' | 'wholesale' | 'tickets';

const COMPLAINT_CATEGORIES = [
  'Missing OTP / Number Issue',
  'Wallet Funding / Bank Transfer',
  'Refund Request',
  '30-Day Rental Support',
  'Account or Login Help',
  'Other Complaint',
];

const WHOLESALE_CATEGORIES = [
  'Bulk OTP Numbers',
  '30-Day Dedicated Rental Bundle',
  'Reseller / API Partnership',
  'Custom Country & App Supply',
];

const VOLUME_OPTIONS = [
  '100 – 500 numbers / month',
  '500 – 2,000 numbers / month',
  '2,000 – 10,000 numbers / month',
  '10,000+ numbers / month',
];

export function SupportView({
  userProfile,
  tickets,
  onSubmitTicket,
  onBackHome,
}: SupportViewProps) {
  const [activeTab, setActiveTab] = useState<SupportTab>('complaint');

  const accountEmail = (userProfile.email || '').trim();

  // Complaint form state
  const [complaintCategory, setComplaintCategory] = useState(COMPLAINT_CATEGORIES[0]);
  const [complaintSubject, setComplaintSubject] = useState('');
  const [orderReference, setOrderReference] = useState('');
  const [complaintMessage, setComplaintMessage] = useState('');

  // Wholesale form state
  const [wholesaleCategory, setWholesaleCategory] = useState(WHOLESALE_CATEGORIES[0]);
  const [businessName, setBusinessName] = useState('');
  const [estimatedVolume, setEstimatedVolume] = useState(VOLUME_OPTIONS[0]);
  const [targetCountries, setTargetCountries] = useState('');
  const [wholesaleMessage, setWholesaleMessage] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastSubmittedId, setLastSubmittedId] = useState<string | null>(null);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  const selectedTicket = tickets.find((t) => t.id === selectedTicketId) ?? null;

  useEffect(() => {
    if (!selectedTicket) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedTicketId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedTicket]);

  const getCustomerCategoryBadge = (ticket: SupportTicket): string => {
    if (ticket.ticketType === 'wholesale') {
      return 'Wholesale Inquiry';
    }
    const cat = (ticket.category || '').toLowerCase();
    if (cat.includes('wallet') || cat.includes('funding') || cat.includes('bank') || cat.includes('payment')) {
      return 'Payment Issue';
    }
    if (cat.includes('otp') || cat.includes('number')) {
      return 'OTP Issue';
    }
    if (cat.includes('refund')) {
      return 'Refund Request';
    }
    if (cat.includes('rental')) {
      return 'Rental Support';
    }
    if (cat.includes('account') || cat.includes('login')) {
      return 'Account Help';
    }
    return ticket.category?.trim() || 'Support Request';
  };

  const getCustomerStatusMeta = (
    ticket: SupportTicket
  ): { label: string; badgeClass: string } => {
    if (ticket.status === 'resolved') {
      return {
        label: 'Resolved',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    }
    if (ticket.adminReply && ticket.adminReply.trim()) {
      return {
        label: 'Staff Replied',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
      };
    }
    if (ticket.status === 'in_review') {
      return {
        label: 'In Review',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    }
    return {
      label: 'Open',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  };

  const formatTicketError = (err: unknown, fallback: string): string =>
    toUserFriendlyError(err, fallback);

  const handleComplaintSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setLastSubmittedId(null);

    if (!complaintSubject.trim()) {
      setFormError('Please enter a short subject for your complaint.');
      return;
    }
    if (complaintMessage.trim().length < 5) {
      setFormError('Please describe your issue in at least a few words.');
      return;
    }
    if (!accountEmail) {
      setFormError('No account email was found on your profile. Please sign in again.');
      return;
    }

    setIsSubmitting(true);
    try {
      const ticketId = await onSubmitTicket({
        ticketType: 'complaint',
        category: complaintCategory,
        subject: complaintSubject,
        message: complaintMessage,
        contactInfo: accountEmail,
        orderReference: orderReference.trim() || undefined,
      });
      setLastSubmittedId(ticketId);
      setComplaintSubject('');
      setOrderReference('');
      setComplaintMessage('');
    } catch (err) {
      setFormError(formatTicketError(err, 'Unable to submit ticket right now.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleWholesaleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setLastSubmittedId(null);

    if (!businessName.trim()) {
      setFormError('Please enter your business, brand, or team name.');
      return;
    }
    if (!targetCountries.trim()) {
      setFormError('Please list the countries or services you need wholesale supply for.');
      return;
    }
    if (wholesaleMessage.trim().length < 5) {
      setFormError('Please share a brief overview of your wholesale requirements.');
      return;
    }
    if (!accountEmail) {
      setFormError('No account email was found on your profile. Please sign in again.');
      return;
    }

    setIsSubmitting(true);
    try {
      const ticketId = await onSubmitTicket({
        ticketType: 'wholesale',
        category: wholesaleCategory,
        subject: `${wholesaleCategory} — ${businessName.trim()}`,
        message: wholesaleMessage,
        contactInfo: accountEmail,
        businessName: businessName.trim(),
        estimatedVolume,
        targetCountries: targetCountries.trim(),
      });
      setLastSubmittedId(ticketId);
      setBusinessName('');
      setTargetCountries('');
      setWholesaleMessage('');
    } catch (err) {
      setFormError(formatTicketError(err, 'Unable to submit wholesale request right now.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto px-4 py-5 space-y-5 pb-24">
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
      <div className="space-y-1">
        <h1 className="text-xl font-bold text-slate-900 font-display">Support &amp; Tickets</h1>
        <p className="text-xs text-slate-600">
          Submit a complaint ticket, request wholesale bulk pricing, or track your requests.
        </p>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-3 gap-1.5 p-1 bg-white/90 border border-slate-200 rounded-2xl shadow-xs">
        <button
          type="button"
          onClick={() => {
            setActiveTab('complaint');
            setFormError(null);
            setLastSubmittedId(null);
          }}
          className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeTab === 'complaint'
              ? 'bg-[#7C3AED] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <MessageSquareWarning className="w-3.5 h-3.5 shrink-0" />
          <span>Complaint</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('wholesale');
            setFormError(null);
            setLastSubmittedId(null);
          }}
          className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeTab === 'wholesale'
              ? 'bg-[#7C3AED] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <BriefcaseBusiness className="w-3.5 h-3.5 shrink-0" />
          <span>Wholesale</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('tickets');
            setFormError(null);
          }}
          className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeTab === 'tickets'
              ? 'bg-[#7C3AED] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Ticket className="w-3.5 h-3.5 shrink-0" />
          <span>My Tickets{tickets.length > 0 ? ` (${tickets.length})` : ''}</span>
        </button>
      </div>

      {/* Confirmation Banner */}
      {lastSubmittedId && activeTab !== 'tickets' && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5 text-xs">
              <div className="font-bold text-emerald-900">Ticket Submitted</div>
              <p className="text-emerald-800">
                Your support ticket has been logged. Our team will review it and reply inside My
                Tickets.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('tickets')}
            className="text-xs font-bold text-emerald-800 hover:underline shrink-0 cursor-pointer"
          >
            View
          </button>
        </div>
      )}

      {/* Complaint Ticket Form */}
      {activeTab === 'complaint' && (
        <section className="bg-white border border-slate-200 shadow-xs rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="space-y-0.5">
            <h2 className="text-sm font-bold text-slate-900 font-display">
              Open a Support Ticket
            </h2>
            <p className="text-xs text-slate-500">
              Report a missing OTP, wallet transfer issue, refund question, or any other complaint.
            </p>
          </div>

          <form onSubmit={handleComplaintSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="complaint-category"
                className="block text-xs font-semibold text-slate-700"
              >
                Issue Category
              </label>
              <select
                id="complaint-category"
                value={complaintCategory}
                onChange={(e) => setComplaintCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED]"
              >
                {COMPLAINT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="complaint-subject"
                className="block text-xs font-semibold text-slate-700"
              >
                Subject
              </label>
              <input
                id="complaint-subject"
                type="text"
                required
                maxLength={140}
                value={complaintSubject}
                onChange={(e) => setComplaintSubject(e.target.value)}
                placeholder="e.g. OTP code did not arrive for Nigeria WhatsApp number"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="complaint-order-ref"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Number / Order Ref (Optional)
                </label>
                <input
                  id="complaint-order-ref"
                  type="text"
                  maxLength={80}
                  value={orderReference}
                  onChange={(e) => setOrderReference(e.target.value)}
                  placeholder="e.g. +234 803 123 4567"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="complaint-contact"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Account Email
                </label>
                <div className="relative">
                  <input
                    id="complaint-contact"
                    type="email"
                    readOnly
                    aria-readonly="true"
                    value={accountEmail}
                    className="w-full pl-3.5 pr-9 py-2.5 text-sm bg-slate-100 border border-slate-200 rounded-xl text-slate-600 cursor-not-allowed select-none focus:outline-none"
                  />
                  <Lock className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="complaint-message"
                className="block text-xs font-semibold text-slate-700"
              >
                Complaint Details
              </label>
              <textarea
                id="complaint-message"
                rows={4}
                required
                maxLength={2000}
                value={complaintMessage}
                onChange={(e) => setComplaintMessage(e.target.value)}
                placeholder="Explain what happened, including the time, service name, or transfer amount..."
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED] resize-y"
              />
            </div>

            {formError && (
              <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl break-words">
                {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{isSubmitting ? 'Submitting Ticket...' : 'Submit Support Ticket'}</span>
            </button>
          </form>
        </section>
      )}

      {/* Wholesale Request Form */}
      {activeTab === 'wholesale' && (
        <section className="bg-white border border-slate-200 shadow-xs rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="space-y-0.5">
            <h2 className="text-sm font-bold text-slate-900 font-display">
              Request Wholesale Pricing
            </h2>
            <p className="text-xs text-slate-500">
              Need bulk numbers, dedicated 30-day bundles, or reseller rates? Fill out the form
              below for custom wholesale pricing.
            </p>
          </div>

          <form onSubmit={handleWholesaleSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="wholesale-category"
                className="block text-xs font-semibold text-slate-700"
              >
                Wholesale Package Type
              </label>
              <select
                id="wholesale-category"
                value={wholesaleCategory}
                onChange={(e) => setWholesaleCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED]"
              >
                {WHOLESALE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="wholesale-business"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Business / Brand Name
                </label>
                <input
                  id="wholesale-business"
                  type="text"
                  required
                  maxLength={100}
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Your company or reseller name"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="wholesale-volume"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Estimated Monthly Volume
                </label>
                <select
                  id="wholesale-volume"
                  value={estimatedVolume}
                  onChange={(e) => setEstimatedVolume(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED]"
                >
                  {VOLUME_OPTIONS.map((vol) => (
                    <option key={vol} value={vol}>
                      {vol}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="wholesale-countries"
                className="block text-xs font-semibold text-slate-700"
              >
                Target Countries &amp; Services
              </label>
              <input
                id="wholesale-countries"
                type="text"
                required
                maxLength={160}
                value={targetCountries}
                onChange={(e) => setTargetCountries(e.target.value)}
                placeholder="e.g. Nigeria, UK, Canada — WhatsApp, Telegram, Google"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="wholesale-contact"
                className="block text-xs font-semibold text-slate-700"
              >
                Account Email
              </label>
              <div className="relative">
                <input
                  id="wholesale-contact"
                  type="email"
                  readOnly
                  aria-readonly="true"
                  value={accountEmail}
                  className="w-full pl-3.5 pr-9 py-2.5 text-sm bg-slate-100 border border-slate-200 rounded-xl text-slate-600 cursor-not-allowed select-none focus:outline-none"
                />
                <Lock className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="wholesale-notes"
                className="block text-xs font-semibold text-slate-700"
              >
                Additional Requirements
              </label>
              <textarea
                id="wholesale-notes"
                rows={4}
                required
                maxLength={2000}
                value={wholesaleMessage}
                onChange={(e) => setWholesaleMessage(e.target.value)}
                placeholder="Share your target budget, preferred delivery method (dashboard or API), and timeline..."
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED] resize-y"
              />
            </div>

            {formError && (
              <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl break-words">
                {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{isSubmitting ? 'Sending Request...' : 'Submit Wholesale Request'}</span>
            </button>
          </form>
        </section>
      )}

      {/* Submitted Tickets List */}
      {activeTab === 'tickets' && (
        <section className="bg-white border border-slate-200 shadow-xs rounded-2xl overflow-hidden">
          {tickets.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <Ticket className="w-7 h-7 text-[#7C3AED] mx-auto" />
              <div className="space-y-1">
                <div className="text-sm font-bold text-slate-900">No Support Tickets Yet</div>
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  Any complaint or wholesale request you submit will appear here with its reference
                  number and status.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('complaint')}
                  className="min-h-[40px] px-4 py-2 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl cursor-pointer transition-colors"
                >
                  New Complaint
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('wholesale')}
                  className="min-h-[40px] px-4 py-2 text-xs font-bold text-[#7C3AED] bg-purple-50 hover:bg-purple-100 rounded-xl cursor-pointer"
                >
                  Wholesale Form
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {tickets.map((ticket) => {
                const categoryLabel = getCustomerCategoryBadge(ticket);
                const statusMeta = getCustomerStatusMeta(ticket);
                const createdLabel = new Date(ticket.createdAt).toLocaleDateString([], {
                  month: 'short',
                  day: 'numeric',
                });

                return (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => setSelectedTicketId(ticket.id)}
                    className="w-full text-left p-4 hover:bg-slate-50/80 active:bg-slate-100/70 transition-colors cursor-pointer space-y-2.5 block"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-purple-50 text-[#7C3AED] border border-purple-200/80">
                        {categoryLabel}
                      </span>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-slate-900 break-words leading-snug">
                        {ticket.subject}
                      </h3>
                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-2 whitespace-pre-wrap break-words">
                        {ticket.message}
                      </p>
                    </div>

                    {ticket.adminReply && ticket.adminReply.trim() && (
                      <div className="px-3 py-2 bg-blue-50/70 border border-blue-200/70 rounded-xl text-xs text-blue-950 line-clamp-1">
                        <span className="font-bold text-slate-900">
                          {ticket.adminReplyByName || 'Twele SMS Support'}:{' '}
                        </span>
                        {ticket.adminReply}
                      </div>
                    )}

                    <div className="pt-0.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>{createdLabel}</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#7C3AED]">
                        <span>View conversation</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Full Ticket Conversation Modal */}
      {selectedTicket && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSelectedTicketId(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Ticket conversation"
        >
          <div
            className="w-full sm:max-w-lg max-h-[88vh] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-purple-50 text-[#7C3AED] border border-purple-200/80">
                    {getCustomerCategoryBadge(selectedTicket)}
                  </span>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getCustomerStatusMeta(selectedTicket).badgeClass}`}
                  >
                    {getCustomerStatusMeta(selectedTicket).label}
                  </span>
                </div>
                <h2 className="text-base font-bold text-slate-900 font-display break-words leading-snug">
                  {selectedTicket.subject}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setSelectedTicketId(null)}
                aria-label="Close ticket conversation"
                className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {(selectedTicket.orderReference ||
                selectedTicket.businessName ||
                selectedTicket.estimatedVolume ||
                selectedTicket.targetCountries) && (
                <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5 text-xs text-slate-600 space-y-1">
                  {selectedTicket.orderReference && (
                    <div>
                      Reference:{' '}
                      <span className="font-mono font-semibold text-slate-900 break-all">
                        {selectedTicket.orderReference}
                      </span>
                    </div>
                  )}
                  {selectedTicket.businessName && (
                    <div>
                      Business:{' '}
                      <span className="font-semibold text-slate-900">
                        {selectedTicket.businessName}
                      </span>
                    </div>
                  )}
                  {selectedTicket.estimatedVolume && (
                    <div>
                      Estimated Volume:{' '}
                      <span className="font-semibold text-slate-900">
                        {selectedTicket.estimatedVolume}
                      </span>
                    </div>
                  )}
                  {selectedTicket.targetCountries && (
                    <div>
                      Target Countries:{' '}
                      <span className="font-semibold text-slate-900">
                        {selectedTicket.targetCountries}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Customer Message Bubble */}
              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-slate-800">You</span>
                  <span className="text-slate-400">
                    {new Date(selectedTicket.createdAt).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
                  {selectedTicket.message}
                </p>
              </div>

              {/* Staff Reply Bubble */}
              {selectedTicket.adminReply && selectedTicket.adminReply.trim() ? (
                <div className="bg-blue-50/80 border border-blue-200 rounded-2xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900 tracking-tight">
                      {selectedTicket.adminReplyByName || 'Twele SMS Support'}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                    {selectedTicket.adminReply}
                  </p>
                </div>
              ) : (
                <div className="bg-amber-50/70 border border-amber-200/80 rounded-2xl p-3.5 text-xs text-amber-900 leading-relaxed">
                  Our support team has received your request and will post a reply here shortly.
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/60">
              <button
                type="button"
                onClick={() => setSelectedTicketId(null)}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-bold cursor-pointer transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
