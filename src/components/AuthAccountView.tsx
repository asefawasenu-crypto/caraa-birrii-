import { useEffect, useState } from 'react';
import { Bell, Check, CheckCircle2, Copy, LogOut, Phone, Ticket, Trophy, XCircle } from 'lucide-react';
import { api, formatDateOm, formatEtb } from '../lib/api';
import { hapticTap } from '../lib/telegram';
import { useVoiceGuide } from '../lib/voiceGuide';
import type {
  CustomerNotification,
  CustomerPrivate,
  PaymentRecord,
  TicketRecord,
} from '../types';
import { ProfileAvatar } from './ProfileAvatar';

interface AuthAccountViewProps {
  customer: CustomerPrivate | null;
  customerToken: string | null;
  onAuthenticated: (token: string, customer: CustomerPrivate) => void;
  onLogout: () => void;
  onGoBuyTickets: () => void;
  onNotificationsRead?: () => void;
}

export function AuthAccountView({
  customer,
  customerToken,
  onLogout,
  onGoBuyTickets,
  onNotificationsRead,
}: AuthAccountViewProps) {
  const { lang, speak } = useVoiceGuide();
  const [myTickets, setMyTickets] = useState<TicketRecord[]>([]);
  const [myPayments, setMyPayments] = useState<PaymentRecord[]>([]);
  const [notifications, setNotifications] = useState<CustomerNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [copiedTickets, setCopiedTickets] = useState(false);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  useEffect(() => {
    if (!customerToken) return;
    setLoading(true);
    api
      .getCustomerMe(customerToken)
      .then((res) => {
        setMyTickets(res.tickets);
        setMyPayments(res.payments);
        const list = res.notifications || [];
        setNotifications(list);
        if (list.some((n) => !n.read)) {
          void api
            .markNotificationsRead(customerToken)
            .then(() => {
              onNotificationsRead?.();
            })
            .catch(() => {});
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [customerToken, onNotificationsRead]);

  const handleEnablePhoneAlerts = async () => {
    hapticTap();
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
    } catch {
      // Ignore permission prompt errors in restricted webviews
    }
  };

  if (!customer || !customerToken) {
    return null;
  }

  const verifiedCount = myTickets.filter((t) => t.status === 'verified').length;
  const speakSummary = () => {
    hapticTap();
    if (lang === 'am') {
      speak(`${customer.fullName}፣ በአጠቃላይ ${myTickets.length} ቲኬቶች አሉዎት። ከእነዚህም ${verifiedCount} ተረጋግጠዋል።`, 'am', true);
      return;
    }
    if (lang === 'en') {
      speak(`${customer.fullName}, you have ${myTickets.length} total tickets, and ${verifiedCount} are approved.`, 'en', true);
      return;
    }
    speak(
      `${customer.fullName}, waliigala tikeetii ${myTickets.length} qabdu. Isaan keessaa ${verifiedCount} mirkanaa'aniiru.`,
      'om',
      true
    );
  };

  return (
    <section className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-5 pb-24">
      {/* Saved Identity Card */}
      <div
        role="button"
        tabIndex={0}
        onClick={speakSummary}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') speakSummary();
        }}
        className="card-caraa-gold rounded-3xl p-5 flex items-center justify-between gap-4 cursor-pointer"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <ProfileAvatar src={customer.avatarUrl} name={customer.fullName} size="md" />
          <div className="min-w-0">
            <h1 className="font-display text-xl font-extrabold text-[#FAF9F3] truncate">
              {customer.fullName}
            </h1>
            <div className="font-mono text-xs text-[#F0C65C] tabular-nums inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
              <span className="inline-flex items-center gap-1.5">
                <Phone className="w-3 h-3" />
                <span>{customer.phone}</span>
              </span>
              {customer.telegramUsername && (
                <span className="text-[#C6D4CC]">@{customer.telegramUsername}</span>
              )}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            hapticTap();
            onLogout();
          }}
          aria-label="Ba'i"
          className="min-h-[40px] min-w-[40px] rounded-xl border border-[#A7F3D0]/18 text-[#C6D4CC] hover:text-[#FAF9F3] flex items-center justify-center shrink-0 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>

      {/* Numeric Totals */}
      <div
        role="button"
        tabIndex={0}
        onClick={speakSummary}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') speakSummary();
        }}
        className="grid grid-cols-2 gap-3 tabular-nums cursor-pointer"
      >
        <div className="card-caraa rounded-2xl p-4 text-center">
          <div className="font-mono text-3xl font-bold text-[#F0C65C]">{myTickets.length}</div>
          <div className="text-[11px] text-[#8BA697] mt-1">Tikeetii Koo</div>
        </div>
        <div className="card-caraa rounded-2xl p-4 text-center">
          <div className="font-mono text-3xl font-bold text-[#34D399]">
            {verifiedCount}
          </div>
          <div className="text-[11px] text-[#8BA697] mt-1">Mirkanaa&apos;e</div>
        </div>
      </div>

      {/* Beeksisa (Notifications & optional browser/phone alert permission) */}
      {(notifications.length > 0 || notifPermission === 'default') && (
        <div className="card-caraa rounded-3xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-display text-base font-bold text-[#FAF9F3]">
              <Bell className="w-4 h-4 text-[#F0C65C]" />
              <span>Beeksisa</span>
            </div>
            {notifPermission === 'default' && (
              <button
                type="button"
                onClick={() => void handleEnablePhoneAlerts()}
                className="min-h-[34px] px-3 rounded-xl border border-[#F0C65C]/40 text-[11px] font-bold text-[#FBE28E] hover:bg-[#0F291E] cursor-pointer"
              >
                Beeksisa Bilbilaa Bani
              </button>
            )}
          </div>

          {notifications.length > 0 && (
            <div className="space-y-2">
              {notifications.map((n) => {
                const isWinner = n.type === 'winner';
                const isApproved = n.type === 'payment_approved';
                return (
                  <div
                    key={n.id}
                    className={`p-3.5 rounded-2xl border space-y-1.5 ${
                      isWinner
                        ? 'bg-[#F0C65C]/14 border-[#F0C65C]/55'
                        : isApproved
                          ? 'bg-[#10B981]/12 border-[#10B981]/40'
                          : 'bg-red-950/35 border-red-500/35'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#FAF9F3]">
                        {isWinner ? (
                          <Trophy className="w-3.5 h-3.5 text-[#FBE28E] shrink-0" />
                        ) : isApproved ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#34D399] shrink-0" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                        )}
                        <span
                          className={
                            isWinner
                              ? 'text-[#FBE28E]'
                              : isApproved
                                ? 'text-[#6EE7B7]'
                                : 'text-red-300'
                          }
                        >
                          {n.title}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-[#8BA697] shrink-0">
                        {formatDateOm(n.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[#FAF9F3]/90 leading-relaxed">{n.message}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* My Tickets */}
      <div className="card-caraa rounded-3xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-display text-base font-bold text-[#FAF9F3]">
            <Ticket className="w-4 h-4 text-[#F0C65C]" />
            <span>Tikeetiiwwan</span>
          </div>
          <div className="flex items-center gap-2.5">
            {myTickets.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  hapticTap();
                  const summary = myTickets
                    .map(
                      (t) =>
                        `#${t.ticketNumber} (${t.status === 'verified' ? "Mirkanaa'e" : t.status === 'cancelled' ? 'Haqame' : 'Qabame'})`
                    )
                    .join(', ');
                  void navigator.clipboard
                    ?.writeText(`CARAA BIRRII — ${customer.fullName}: ${summary}`)
                    .catch(() => {});
                  setCopiedTickets(true);
                  window.setTimeout(() => setCopiedTickets(false), 2000);
                }}
                className="text-[11px] font-bold text-[#C6D4CC] hover:text-[#FBE28E] inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedTickets ? (
                  <Check className="w-3.5 h-3.5 text-[#34D399]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedTickets ? "Koppii Ta'e" : 'Koppii'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onGoBuyTickets}
              className="text-xs font-bold text-[#F0C65C] hover:underline cursor-pointer"
            >
              + Bitadhu
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-6 text-center font-mono text-xs text-[#8BA697]">...</div>
        ) : myTickets.length === 0 ? (
          <div className="py-6 text-center font-mono text-sm text-[#8BA697]">0</div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 tabular-nums">
            {myTickets.map((t) => (
              <div
                key={t.id}
                className={`rounded-2xl p-3 text-center border ${
                  t.status === 'verified'
                    ? 'bg-[#10B981]/18 border-[#10B981]/45 text-[#6EE7B7]'
                    : t.status === 'cancelled'
                      ? 'bg-red-950/40 border-red-500/35 text-red-300'
                      : 'bg-[#F0C65C]/12 border-[#F0C65C]/35 text-[#FBE28E]'
                }`}
              >
                <div className="font-mono text-lg font-extrabold">#{t.ticketNumber}</div>
                <div className="text-[10px] opacity-85 mt-0.5">
                  {t.status === 'verified' ? '✓' : t.status === 'cancelled' ? '✕' : '•••'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* My Payments */}
      {myPayments.length > 0 && (
        <div className="card-caraa rounded-3xl p-5 space-y-2.5">
          {myPayments.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-[#05140D] border border-[#A7F3D0]/10 text-xs tabular-nums"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {p.screenshotUrl && (
                  <img
                    src={p.screenshotUrl}
                    alt="Receipt"
                    className="w-10 h-10 rounded-lg object-cover border border-[#F0C65C]/30 shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <div className="font-mono font-bold text-[#F0C65C] truncate">
                    {p.ticketNumbers.map((n) => `#${n}`).join(' ')}
                  </div>
                  <div className="font-mono text-[10px] text-[#8BA697] truncate">
                    {p.method.toUpperCase()}
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-mono font-bold text-[#FAF9F3]">{formatEtb(p.amount)}</div>
                <div
                  className={`text-[10px] font-bold ${
                    p.status === 'verified'
                      ? 'text-[#34D399]'
                      : p.status === 'cancelled'
                        ? 'text-red-400'
                        : 'text-[#F0C65C]'
                  }`}
                >
                  {p.status === 'verified' ? '✓ Approved' : p.status === 'cancelled' ? '✕ Rejected' : '••• Pending'}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
