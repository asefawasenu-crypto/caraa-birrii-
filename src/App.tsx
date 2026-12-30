import { useCallback, useEffect, useRef, useState } from 'react';
import { Award, Bell, History, Home, Ticket, User, X } from 'lucide-react';
import { AdminDashboardView } from './components/AdminDashboardView';
import { AuthAccountView } from './components/AuthAccountView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PrizeHero } from './components/PrizeHero';
import { ProfileAvatar } from './components/ProfileAvatar';
import { TelegramWelcomeGate } from './components/TelegramWelcomeGate';
import { TicketPurchaseView } from './components/TicketPurchaseView';
import { VoiceAssistantWidget } from './components/VoiceAssistantWidget';
import { VoiceControlBar } from './components/VoiceControlBar';
import { WinnersHistoryView } from './components/WinnersHistoryView';
import { api } from './lib/api';
import { testConnection } from './lib/firebase';
import { useVoiceGuide, VoiceProvider } from './lib/voiceGuide';
import {
  clearCustomerSession,
  hapticTap,
  initTelegramApp,
  loadCustomerSession,
  peekCachedCustomerSession,
  saveCustomerSession,
} from './lib/telegram';
import {
  DEFAULT_BACKDROP_IMAGE,
  DEFAULT_LOGO_IMAGE,
  DEFAULT_PAYMENT_ACCOUNTS,
  DEFAULT_PRIZE_IMAGE,
  type AppView,
  type Competition,
  type CustomerNotification,
  type CustomerPrivate,
  type PaymentAccounts,
  type WinnerAnnouncement,
} from './types';

const OVERVIEW_CACHE_KEY = 'caraa_birrii_overview_cache_v1';

interface CachedOverview {
  competitions: Competition[];
  winners: WinnerAnnouncement[];
  paymentAccounts?: PaymentAccounts;
}

function readOverviewCache(): CachedOverview | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(OVERVIEW_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedOverview>;
    if (Array.isArray(parsed.competitions) && parsed.competitions.length > 0) {
      return {
        competitions: parsed.competitions,
        winners: Array.isArray(parsed.winners) ? parsed.winners : [],
        paymentAccounts: parsed.paymentAccounts,
      };
    }
  } catch {
    // Ignore corrupted cache
  }
  return null;
}

function writeOverviewCache(data: CachedOverview): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OVERVIEW_CACHE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function buildCachedCustomer(fullName: string, phone: string): CustomerPrivate {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const publicDisplayName =
    parts.length > 1
      ? `${parts[0]} ${(parts[parts.length - 1][0] || '').toUpperCase()}.`
      : parts[0] || 'Hirmaataa';
  return {
    id: 'cached',
    fullName: fullName || 'Hirmaataa',
    publicDisplayName,
    phone,
    phoneVerified: true,
    createdAt: '',
  };
}

function readInitialView(): AppView {
  if (typeof window === 'undefined') return 'home';
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('admin') === '1' || params.get('admin') === 'true' || window.location.hash === '#admin') {
      return 'admin';
    }
  } catch {
    // Ignore URL parse error
  }
  return 'home';
}

function CaraaBirriiApp() {
  const { speakKey, ui } = useVoiceGuide();
  const initialCacheRef = useRef<CachedOverview | null | undefined>(undefined);
  if (initialCacheRef.current === undefined) {
    initialCacheRef.current = readOverviewCache();
  }
  const initialSessionRef = useRef<ReturnType<typeof peekCachedCustomerSession> | undefined>(undefined);
  if (initialSessionRef.current === undefined) {
    initialSessionRef.current = peekCachedCustomerSession();
  }

  const [view, setView] = useState<AppView>(() => readInitialView());
  const [competitions, setCompetitions] = useState<Competition[]>(
    () => initialCacheRef.current?.competitions || []
  );
  const [selectedCompId, setSelectedCompId] = useState<string | null>(() => {
    const list = initialCacheRef.current?.competitions || [];
    const openComp = list.find((c) => c.isOpenForPurchase);
    return openComp?.id || list[0]?.id || null;
  });
  const [winners, setWinners] = useState<WinnerAnnouncement[]>(
    () => initialCacheRef.current?.winners || []
  );
  const [paymentAccounts, setPaymentAccounts] = useState<PaymentAccounts>(
    () => initialCacheRef.current?.paymentAccounts || DEFAULT_PAYMENT_ACCOUNTS
  );
  const [loading, setLoading] = useState(() => !initialCacheRef.current);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Instant-paint customer session (refreshed silently in background)
  const [checkingSession, setCheckingSession] = useState(false);
  const [customerToken, setCustomerToken] = useState<string | null>(
    () => initialSessionRef.current?.token || null
  );
  const [customer, setCustomer] = useState<CustomerPrivate | null>(() =>
    initialSessionRef.current
      ? buildCachedCustomer(initialSessionRef.current.fullName, initialSessionRef.current.phone)
      : null
  );
  const [notifications, setNotifications] = useState<CustomerNotification[]>([]);
  const [dismissedBannerId, setDismissedBannerId] = useState<string | null>(null);
  const notifiedIdsRef = useRef<Set<string>>(new Set());
  const lastFetchedTokenRef = useRef<string | null>(null);
  const autoGreetedHomeRef = useRef(false);

  // Admin session held strictly in React memory (never persisted in storage)
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const data = await api.getOverview();
      setCompetitions(data.competitions);
      setWinners(data.winners);
      if (data.paymentAccounts) setPaymentAccounts(data.paymentAccounts);
      writeOverviewCache({
        competitions: data.competitions,
        winners: data.winners,
        paymentAccounts: data.paymentAccounts,
      });
      setLoadError(null);
      setSelectedCompId((prev) => {
        if (prev && data.competitions.some((c) => c.id === prev)) return prev;
        const openComp = data.competitions.find((c) => c.isOpenForPurchase);
        return openComp?.id || data.competitions[0]?.id || null;
      });
    } catch (err) {
      if (!readOverviewCache()) {
        setLoadError(err instanceof Error ? err.message : "Daataa fe'uu hin dandeenye.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const notifyIfAllowed = useCallback((list: CustomerNotification[]) => {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      for (const n of list) {
        if (!n.read && (n.type === 'winner' || n.type === 'payment_approved') && !notifiedIdsRef.current.has(n.id)) {
          notifiedIdsRef.current.add(n.id);
          try {
            new Notification(n.title, { body: n.message });
          } catch {
            // Ignore notification errors
          }
        }
      }
    }
  }, []);

  useEffect(() => {
    initTelegramApp();
    void loadOverview();

    // Defer secondary Firestore health check so initial Telegram Mini App render is instant
    const fbTimer = window.setTimeout(() => {
      void testConnection();
    }, 1800);

    // Refresh or auto-login returning Telegram Mini App customer silently without blocking render
    void (async () => {
      try {
        const saved = initialSessionRef.current || (await loadCustomerSession());
        if (!saved?.token) return;
        lastFetchedTokenRef.current = saved.token;
        const res = await api.getCustomerMe(saved.token);
        const list = res.notifications || [];
        setCustomerToken(saved.token);
        setCustomer(res.customer);
        setNotifications(list);
        notifyIfAllowed(list);
        saveCustomerSession({
          token: saved.token,
          fullName: res.customer.fullName,
          phone: res.customer.phone,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('401') || msg.includes('403') || msg.toLowerCase().includes('authentication')) {
          clearCustomerSession();
          setCustomerToken(null);
          setCustomer(null);
          setNotifications([]);
        }
      } finally {
        setCheckingSession(false);
      }
    })();

    return () => {
      window.clearTimeout(fbTimer);
    };
  }, [loadOverview, notifyIfAllowed]);

  useEffect(() => {
    if (!checkingSession && customer && view === 'home' && !autoGreetedHomeRef.current) {
      autoGreetedHomeRef.current = true;
      speakKey('homeOpen');
    }
  }, [checkingSession, customer, view, speakKey]);

  const handleNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  useEffect(() => {
    if (!customerToken) {
      setNotifications([]);
      lastFetchedTokenRef.current = null;
      return;
    }
    if (lastFetchedTokenRef.current === customerToken) return;
    lastFetchedTokenRef.current = customerToken;
    api
      .getCustomerMe(customerToken)
      .then((res) => {
        const list = res.notifications || [];
        setNotifications(list);
        notifyIfAllowed(list);
      })
      .catch(() => {});
  }, [customerToken, notifyIfAllowed]);

  // Quiet automatic live refresh (every 12s + whenever user returns to the Mini App/tab)
  useEffect(() => {
    const refreshLive = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void loadOverview();
      if (customerToken) {
        api
          .getCustomerMe(customerToken)
          .then((res) => {
            const list = res.notifications || [];
            setNotifications(list);
            notifyIfAllowed(list);
          })
          .catch(() => {});
      }
    };

    const interval = window.setInterval(refreshLive, 12000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshLive();
    };
    window.addEventListener('focus', refreshLive);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshLive);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [loadOverview, customerToken, notifyIfAllowed]);

  const unreadNotifications = notifications.filter((n) => !n.read);
  const topAlert = unreadNotifications.find(
    (n) => (n.type === 'winner' || n.type === 'payment_approved') && n.id !== dismissedBannerId
  );

  const activeCompetition =
    competitions.find((c) => c.id === selectedCompId) || competitions[0] || null;

  const navigate = (next: AppView) => {
    hapticTap();
    setView(next);
    if (next === 'home') speakKey('homeOpen');
    else if (next === 'tickets') speakKey('ticketsOpen');
    else if (next === 'winners') speakKey('videosOpen');
    else if (next === 'history') speakKey('historyOpen');
    else if (next === 'account') speakKey('accountOpen');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // While checking returning session, show quiet branded loading pulse
  if (checkingSession && view !== 'admin') {
    return (
      <div className="min-h-[100dvh] bg-caraa-canvas flex flex-col items-center justify-center gap-3">
        <div className="w-14 h-14 rounded-2xl card-caraa-gold digital-glow flex items-center justify-center">
          <span className="font-display text-xl font-extrabold text-[#F0C65C]">CB</span>
        </div>
        <div className="font-display text-sm font-bold tracking-widest text-[#F0C65C]">CARAA BIRRII</div>
      </div>
    );
  }

  // First-time customer opening link -> ONLY Name + Phone screen (NO password!)
  if (!customer && view !== 'admin') {
    return (
      <TelegramWelcomeGate
        onEntered={(token, cust) => {
          setCustomerToken(token);
          setCustomer(cust);
          setView('home');
        }}
        onOpenAdmin={() => setView('admin')}
      />
    );
  }

  const desktopNavItems: { id: AppView; label: string }[] = [
    { id: 'home', label: ui.home },
    { id: 'tickets', label: ui.tickets },
    { id: 'winners', label: ui.videos },
    { id: 'history', label: ui.history },
  ];

  const mobileNavItems: { id: AppView; label: string; icon: typeof Home }[] = [
    { id: 'home', label: ui.home, icon: Home },
    { id: 'tickets', label: ui.tickets, icon: Ticket },
    { id: 'winners', label: ui.videos, icon: Award },
    { id: 'history', label: ui.history, icon: History },
    { id: 'account', label: ui.account, icon: User },
  ];

  return (
    <div className="relative min-h-[100dvh] bg-caraa-canvas text-[#FAF9F3] flex flex-col">
      {/* Subtle fixed ambient dark Birr backdrop */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <img
          src={DEFAULT_BACKDROP_IMAGE}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center opacity-[0.20] sm:hidden"
        />
        <img
          src={DEFAULT_PRIZE_IMAGE}
          alt=""
          referrerPolicy="no-referrer"
          className="hidden sm:block w-full h-full object-cover object-center opacity-[0.14]"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#030F0A]/92 via-[#030F0A]/78 to-[#030F0A]/96" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_50%_at_50%_-10%,rgba(16,185,129,0.2),transparent_60%),radial-gradient(ellipse_55%_40%_at_90%_12%,rgba(240,198,92,0.12),transparent_55%)]" />
      </div>

      {/* Compact Digital Header */}
      <header className="sticky top-0 z-40 h-[54px] md:h-[64px] bg-[#030F0A]/90 backdrop-blur-xl border-b border-[#F0C65C]/22">
        <div className="max-w-7xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src={DEFAULT_LOGO_IMAGE}
              alt="200 Birrii"
              className="w-8 h-8 md:w-9 md:h-9 rounded-xl object-cover border border-[#F0C65C]/55 shrink-0"
            />
            <span className="font-display text-base sm:text-lg md:text-xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-[#FBE28E] via-[#F0C65C] to-[#D9AB34]">
              CARAA BIRRII
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#C6D4CC]">
            {desktopNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-1 ${
                  view === item.id
                    ? 'text-[#FAF9F3] border-b-2 border-[#F0C65C]'
                    : 'hover:text-[#F7D774]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <VoiceControlBar compact />
            <button
              type="button"
              onClick={() => navigate('account')}
              className="relative hidden sm:inline-flex min-h-[36px] pl-2 pr-3 rounded-xl bg-[#0F291E] border border-[#F0C65C]/35 text-[#F7D774] text-xs font-bold hover:border-[#F0C65C]/70 transition-colors whitespace-nowrap shrink-0 items-center gap-2 cursor-pointer"
            >
              <ProfileAvatar src={customer?.avatarUrl} name={customer?.fullName} size="xs" />
              <span className="max-w-[90px] truncate">
                {customer ? customer.publicDisplayName : ui.enter}
              </span>
              {unreadNotifications.length > 0 && (
                <span
                  aria-label="Beeksisa haaraa"
                  className="w-2.5 h-2.5 rounded-full bg-[#F0C65C] ring-2 ring-[#030F0A]"
                />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1">
        {topAlert && view !== 'admin' && view !== 'account' && (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-3">
            <div
              className={`rounded-2xl px-4 py-3 border flex items-center justify-between gap-3 ${
                topAlert.type === 'winner'
                  ? 'bg-[#F0C65C]/18 border-[#F0C65C]/60'
                  : 'bg-[#0B3D28]/75 border-[#10B981]/50'
              }`}
            >
              <button
                type="button"
                onClick={() => navigate('account')}
                className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
              >
                <Bell
                  className={`w-4 h-4 shrink-0 ${
                    topAlert.type === 'winner' ? 'text-[#FBE28E]' : 'text-[#34D399]'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[#FAF9F3] truncate">
                    {topAlert.title}
                  </div>
                  <div className="text-[11px] text-[#C6D4CC] truncate">{topAlert.message}</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setDismissedBannerId(topAlert.id)}
                aria-label="Cufi"
                className="w-7 h-7 rounded-lg text-[#C6D4CC] hover:text-[#FAF9F3] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
        {loading && view !== 'admin' ? (
          <div className="max-w-6xl mx-auto px-4 py-24 text-center font-mono text-xs text-[#8BA697]">
            ...
          </div>
        ) : loadError && view !== 'admin' ? (
          <div className="max-w-md mx-auto px-4 py-20 text-center space-y-4">
            <div className="text-sm text-red-300">{loadError}</div>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void loadOverview();
              }}
              className="px-6 py-2.5 rounded-xl btn-gold text-sm font-bold cursor-pointer"
            >
              Irra Deebii
            </button>
          </div>
        ) : view === 'home' ? (
          <PrizeHero
            competition={activeCompetition}
            competitions={competitions}
            winners={winners}
            paymentAccounts={paymentAccounts}
            onSelectCompetition={(id) => {
              hapticTap();
              setSelectedCompId(id);
            }}
            onBuyTickets={() => navigate('tickets')}
            onViewWinners={() => navigate('winners')}
            onViewHistory={() => navigate('history')}
          />
        ) : view === 'tickets' ? (
          <TicketPurchaseView
            competition={activeCompetition}
            paymentAccounts={paymentAccounts}
            customer={customer}
            customerToken={customerToken}
            onRequireLogin={() => navigate('account')}
            onRefreshData={loadOverview}
          />
        ) : view === 'winners' ? (
          <WinnersHistoryView mode="winners" winners={winners} competitions={competitions} />
        ) : view === 'history' ? (
          <WinnersHistoryView mode="history" winners={winners} competitions={competitions} />
        ) : view === 'account' ? (
          <AuthAccountView
            customer={customer}
            customerToken={customerToken}
            onAuthenticated={(token, cust) => {
              setCustomerToken(token);
              setCustomer(cust);
              saveCustomerSession({ token, fullName: cust.fullName, phone: cust.phone });
            }}
            onLogout={() => {
              clearCustomerSession();
              setCustomerToken(null);
              setCustomer(null);
              setNotifications([]);
              setView('home');
            }}
            onGoBuyTickets={() => navigate('tickets')}
            onNotificationsRead={handleNotificationsRead}
          />
        ) : (
          <AdminDashboardView
            adminToken={adminToken}
            onAdminAuthenticated={setAdminToken}
            onAdminLogout={() => setAdminToken(null)}
            onPublicDataChanged={loadOverview}
          />
        )}
      </main>

      {/* Ultra-Minimal Footer with owner link tucked quietly below */}
      <footer className="relative z-10 border-t border-[#A7F3D0]/10 bg-[#020A06]/90 backdrop-blur-md pb-20 md:pb-6 pt-5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col items-center gap-2 text-[11px] text-[#8BA697]">
          <div className="inline-flex items-center gap-2">
            <img
              src={DEFAULT_LOGO_IMAGE}
              alt="200 Birrii"
              className="w-6 h-6 rounded-lg object-cover border border-[#F0C65C]/45"
            />
            <span className="font-display font-bold text-[#F0C65C]">CARAA BIRRII</span>
          </div>
          <button
            type="button"
            onClick={() => navigate('admin')}
            className="text-[10px] text-[#8BA697]/40 hover:text-[#F0C65C] transition-colors cursor-pointer"
          >
            Bulchiinsa
          </button>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Navigeeshinii"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-[56px] bg-[#030F0A]/96 backdrop-blur-xl border-t border-[#F0C65C]/22 grid grid-cols-5 items-center pb-safe"
      >
        {mobileNavItems.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                active ? 'text-[#F0C65C]' : 'text-[#8BA697]'
              }`}
            >
              <span className="relative inline-flex items-center justify-center">
                {item.id === 'account' && customer?.avatarUrl ? (
                  <ProfileAvatar
                    src={customer.avatarUrl}
                    name={customer.fullName}
                    size="xs"
                    className={active ? 'ring-2 ring-[#F0C65C]' : ''}
                  />
                ) : (
                  <Icon className="w-5 h-5" />
                )}
                {item.id === 'account' && unreadNotifications.length > 0 && (
                  <span
                    aria-label="Beeksisa haaraa"
                    className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[#F0C65C] ring-2 ring-[#030F0A]"
                  />
                )}
              </span>
              <span className="text-[10px] font-semibold tracking-tight truncate max-w-full px-1">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
      {/* Floating Live AI Voice Assistant Orb */}
      {view !== 'admin' && <VoiceAssistantWidget currentView={view} />}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <VoiceProvider>
        <CaraaBirriiApp />
      </VoiceProvider>
    </ErrorBoundary>
  );
}
