import { useState } from 'react';
import {
  BriefcaseBusiness,
  CheckCircle2,
  MessageSquareWarning,
  Send,
  Ticket,
  Trash2,
} from 'lucide-react';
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
  onDeleteTicket: (ticketId: string) => Promise<void>;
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
  onDeleteTicket,
}: SupportViewProps) {
  const [activeTab, setActiveTab] = useState<SupportTab>('complaint');

  // Complaint form state
  const [complaintCategory, setComplaintCategory] = useState(COMPLAINT_CATEGORIES[0]);
  const [complaintSubject, setComplaintSubject] = useState('');
  const [orderReference, setOrderReference] = useState('');
  const [complaintContact, setComplaintContact] = useState(userProfile.email || '');
  const [complaintMessage, setComplaintMessage] = useState('');

  // Wholesale form state
  const [wholesaleCategory, setWholesaleCategory] = useState(WHOLESALE_CATEGORIES[0]);
  const [businessName, setBusinessName] = useState('');
  const [estimatedVolume, setEstimatedVolume] = useState(VOLUME_OPTIONS[0]);
  const [targetCountries, setTargetCountries] = useState('');
  const [wholesaleContact, setWholesaleContact] = useState(userProfile.email || '');
  const [wholesaleMessage, setWholesaleMessage] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastSubmittedId, setLastSubmittedId] = useState<string | null>(null);

  const formatTicketError = (err: unknown, fallback: string): string => {
    const raw = err instanceof Error ? err.message : '';
    if (!raw) return fallback;
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error && /permission/i.test(parsed.error)) {
        return 'Permission denied by Firestore rules. Please publish the latest firestore.rules in Firebase Console → Firestore Database → Rules.';
      }
      if (parsed.error) return parsed.error;
    } catch {
      // Not JSON
    }
    if (/permission/i.test(raw)) {
      return 'Permission denied by Firestore rules. Please publish the latest firestore.rules in Firebase Console → Firestore Database → Rules.';
    }
    return raw;
  };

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
    if (complaintContact.trim().length < 3) {
      setFormError('Please provide an email address or WhatsApp number so we can reply.');
      return;
    }

    setIsSubmitting(true);
    try {
      const ticketId = await onSubmitTicket({
        ticketType: 'complaint',
        category: complaintCategory,
        subject: complaintSubject,
        message: complaintMessage,
        contactInfo: complaintContact,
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
    if (wholesaleContact.trim().length < 3) {
      setFormError('Please provide an email address or WhatsApp number for our wholesale desk.');
      return;
    }

    setIsSubmitting(true);
    try {
      const ticketId = await onSubmitTicket({
        ticketType: 'wholesale',
        category: wholesaleCategory,
        subject: `${wholesaleCategory} — ${businessName.trim()}`,
        message: wholesaleMessage,
        contactInfo: wholesaleContact,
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

  const handleDelete = async (ticketId: string) => {
    setDeletingId(ticketId);
    try {
      await onDeleteTicket(ticketId);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="max-w-xl mx-auto px-4 py-5 space-y-5 pb-24">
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
                Reference <span className="font-mono font-semibold">{lastSubmittedId}</span> has
                been logged. Our team will respond via your contact details.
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
                placeholder="e.g. OTP code did not arrive for US WhatsApp number"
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
                  placeholder="e.g. +1 (415) 890-4102"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="complaint-contact"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Email or WhatsApp
                </label>
                <input
                  id="complaint-contact"
                  type="text"
                  required
                  maxLength={120}
                  value={complaintContact}
                  onChange={(e) => setComplaintContact(e.target.value)}
                  placeholder="you@gmail.com or +234..."
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED]"
                />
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
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-bold text-white bg-[#E11D74] hover:bg-pink-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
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
                placeholder="e.g. USA, UK, Canada — WhatsApp, Telegram, Google"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="wholesale-contact"
                className="block text-xs font-semibold text-slate-700"
              >
                Contact Email or WhatsApp
              </label>
              <input
                id="wholesale-contact"
                type="text"
                required
                maxLength={120}
                value={wholesaleContact}
                onChange={(e) => setWholesaleContact(e.target.value)}
                placeholder="business@twele.co or +234..."
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED]"
              />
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
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-bold text-white bg-[#E11D74] hover:bg-pink-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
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
                  className="min-h-[40px] px-4 py-2 text-xs font-bold text-white bg-[#E11D74] hover:bg-pink-700 rounded-xl cursor-pointer"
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
              {tickets.map((ticket) => (
                <article key={ticket.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <h3 className="text-sm font-bold text-slate-900 break-words">
                        {ticket.subject}
                      </h3>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="font-semibold text-[#7C3AED]">
                          {ticket.ticketType === 'wholesale' ? 'Wholesale' : 'Complaint'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{ticket.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{ticket.id}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDelete(ticket.id)}
                      disabled={deletingId === ticket.id}
                      aria-label="Delete ticket"
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-red-600 rounded-lg cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                    {ticket.message}
                  </p>

                  {(ticket.orderReference ||
                    ticket.businessName ||
                    ticket.estimatedVolume ||
                    ticket.targetCountries) && (
                    <div className="text-[11px] text-slate-600 space-y-0.5 pt-1">
                      {ticket.orderReference && (
                        <div>
                          Ref: <span className="font-mono text-slate-900">{ticket.orderReference}</span>
                        </div>
                      )}
                      {ticket.businessName && (
                        <div>
                          Business: <span className="font-semibold text-slate-900">{ticket.businessName}</span>
                        </div>
                      )}
                      {ticket.estimatedVolume && (
                        <div>
                          Volume: <span className="text-slate-900">{ticket.estimatedVolume}</span>
                        </div>
                      )}
                      {ticket.targetCountries && (
                        <div>
                          Targets: <span className="text-slate-900">{ticket.targetCountries}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {ticket.adminReply && (
                    <div className="mt-2 p-3 bg-purple-50/90 border border-purple-200/80 rounded-xl space-y-1">
                      <div className="text-[11px] font-bold text-[#7C3AED]">Support Reply</div>
                      <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
                        {ticket.adminReply}
                      </p>
                    </div>
                  )}

                  <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="truncate">Contact: {ticket.contactInfo}</span>
                    <span
                      className={`font-semibold shrink-0 capitalize ${
                        ticket.status === 'resolved'
                          ? 'text-emerald-700'
                          : ticket.status === 'in_review'
                            ? 'text-[#7C3AED]'
                            : 'text-amber-700'
                      }`}
                    >
                      {ticket.status.replace('_', ' ')} ·{' '}
                      {new Date(ticket.createdAt).toLocaleDateString([], {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
