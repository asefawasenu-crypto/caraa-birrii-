import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Send,
  ShieldCheck,
  Ticket,
  Trophy,
  Video,
  Volume2,
  Wallet,
} from 'lucide-react';
import { formatEtb } from '../lib/api';
import { hapticTap } from '../lib/telegram';
import { useVoiceGuide } from '../lib/voiceGuide';
import {
  DEFAULT_LOGO_IMAGE,
  DEFAULT_PAYMENT_ACCOUNTS,
  DEFAULT_PRIZE_IMAGE,
  type Competition,
  type PaymentAccounts,
  type WinnerAnnouncement,
} from '../types';
import { CountdownDisplay } from './CountdownDisplay';
import { PromoVideoShowcase } from './PromoVideoShowcase';

interface PrizeHeroProps {
  competition: Competition | null;
  competitions: Competition[];
  winners: WinnerAnnouncement[];
  paymentAccounts?: PaymentAccounts;
  onSelectCompetition: (id: string) => void;
  onBuyTickets: () => void;
  onViewWinners: () => void;
  onViewHistory: () => void;
}

export function PrizeHero({
  competition,
  competitions,
  winners,
  paymentAccounts = DEFAULT_PAYMENT_ACCOUNTS,
  onSelectCompetition,
  onBuyTickets,
  onViewWinners,
}: PrizeHeroProps) {
  const { lang, speak, speakKey, ui } = useVoiceGuide();
  const [showDatePanel, setShowDatePanel] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  if (!competition) {
    return (
      <section className="max-w-md mx-auto px-4 py-20 text-center">
        <div className="font-display text-3xl font-extrabold text-[#F0C65C]">CARAA BIRRII</div>
      </section>
    );
  }

  const padWidth = Math.max(3, String(competition.endNumber).length);
  const rangeStr = `${String(competition.startNumber).padStart(padWidth, '0')}–${String(competition.endNumber).padStart(padWidth, '0')}`;

  const speakPrizeOverview = () => {
    const p1 = Math.round(competition.prizeTiers?.[0]?.amount ?? competition.prizeAmount).toLocaleString('en-US');
    const p2 = Math.round(competition.prizeTiers?.[1]?.amount ?? 1000).toLocaleString('en-US');
    const p3 = Math.round(competition.prizeTiers?.[2]?.amount ?? 200).toLocaleString('en-US');
    const price = Math.round(competition.ticketPrice).toLocaleString('en-US');
    if (lang === 'am') {
      speak(`የመጀመሪያው ሽልማት ${p1} ብር፣ ሁለተኛው ${p2} ብር፣ ሶስተኛው ${p3} ብር ነው። የአንድ ቲኬት ዋጋ ${price} ብር ብቻ ነው። ለመሳተፍ ቲኬት የሚለውን ቁልፍ ይጫኑ።`, 'am', true);
      return;
    }
    if (lang === 'en') {
      speak(`First prize is ${p1} Birr, second prize is ${p2} Birr, and third prize is ${p3} Birr. One ticket costs ${price} Birr. Tap the Ticket button to join.`, 'en', true);
      return;
    }
    speakKey('homeOpen', 'om', true);
  };

  const handleToggleDate = () => {
    hapticTap();
    const next = !showDatePanel;
    setShowDatePanel(next);
    speakKey(next ? 'dateShown' : 'dateHidden');
  };

  const handleToggleGuide = () => {
    hapticTap();
    setShowGuide((prev) => !prev);
  };

  const activeWinners = winners.filter((w) => w.competitionId === competition.id);

  return (
    <div className="space-y-6 pb-20 pt-5 sm:pt-8">
      {/* Focused Luxury Hero — Date & Videos hidden until user chooses to open them */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-stretch">
          {/* Prize Numbers & 3 Tiers — sits below Birr hero image on mobile, left column on desktop */}
          <div className="order-2 lg:order-1 lg:col-span-6 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className={competition.isOpenForPurchase ? 'text-[#34D399] font-bold' : 'text-[#F0C65C]'}>
                  {competition.isOpenForPurchase ? 'BANAA' : 'CUFAMEERA'}
                </span>
                <span className="text-[#F0C65C] font-semibold tabular-nums">#{rangeStr}</span>
              </div>

              <div
                role="button"
                tabIndex={0}
                onClick={() => {
                  hapticTap();
                  speakPrizeOverview();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    hapticTap();
                    speakPrizeOverview();
                  }
                }}
                className="card-caraa-gold rounded-3xl p-5 sm:p-6 space-y-4 cursor-pointer active:scale-[0.99] transition-transform"
              >
                <div>
                  <div className="text-[11px] font-medium text-[#8BA697]">1ffaa</div>
                  <div className="font-display text-[clamp(2.4rem,8vw,4rem)] font-extrabold leading-none text-transparent bg-clip-text bg-gradient-to-r from-[#FFF0B3] via-[#F0C65C] to-[#D9AB34] tabular-nums tracking-tight mt-1">
                    {formatEtb(competition.prizeAmount)}
                  </div>
                </div>

                {competition.prizeTiers && competition.prizeTiers.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#F0C65C]/18">
                    {competition.prizeTiers.map((tier) => (
                      <div
                        key={tier.rank}
                        className={`digital-tile rounded-xl px-2.5 py-2 text-center ${
                          tier.rank === 1 ? 'border-[#F0C65C]/50' : ''
                        }`}
                      >
                        <div className="text-[10px] text-[#8BA697]">{tier.rank}ffaa</div>
                        <div
                          className={`mt-0.5 font-mono text-xs sm:text-sm font-bold tabular-nums ${
                            tier.rank === 1 ? 'text-[#FBE28E]' : 'text-[#FAF9F3]'
                          }`}
                        >
                          {Math.round(tier.amount).toLocaleString('en-US')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2 pt-2 border-t border-[#A7F3D0]/10 font-mono text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="text-[#8BA697]">1 {ui.tickets}</span>
                    <span className="text-[#FAF9F3] font-bold">{formatEtb(competition.ticketPrice)}</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#05140D] border border-[#A7F3D0]/12 overflow-hidden flex">
                    <div
                      className="h-full bg-gradient-to-r from-[#10B981] to-[#34D399] transition-all duration-500"
                      style={{ width: `${Math.min(100, competition.percentSold)}%` }}
                    />
                    <div
                      className="h-full bg-[#F0C65C]/65 transition-all duration-500"
                      style={{
                        width: `${Math.min(
                          100 - competition.percentSold,
                          (competition.pendingTickets / Math.max(1, competition.totalTickets)) * 100
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[#34D399] font-semibold">
                      Gurgurame {competition.soldTickets}
                    </span>
                    <span className="text-[#F0C65C] font-semibold">
                      Hafe {competition.remainingTickets}/{competition.totalTickets}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Primary CTA + Quiet Optional Toggles (Date & Video hidden by default) */}
            <div className="space-y-3">
              <button
                type="button"
                onClick={onBuyTickets}
                className="w-full min-h-[54px] px-5 rounded-2xl btn-gold font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 whitespace-nowrap active:scale-[0.98] transition-all cursor-pointer"
              >
                <Ticket className="w-5 h-5" />
                <span>{ui.tickets}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={handleToggleDate}
                  aria-expanded={showDatePanel}
                  className="min-h-[44px] px-2.5 sm:px-3 rounded-2xl card-caraa border-[#F0C65C]/22 text-[#C6D4CC] hover:text-[#FAF9F3] hover:border-[#F0C65C]/50 text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                >
                  <Calendar className="w-3.5 h-3.5 text-[#F0C65C] shrink-0" />
                  <span className="truncate">{showDatePanel ? ui.hideDate : ui.dateToggle}</span>
                </button>
                <button
                  type="button"
                  onClick={onViewWinners}
                  className="min-h-[44px] px-2.5 sm:px-3 rounded-2xl card-caraa border-[#F0C65C]/22 text-[#C6D4CC] hover:text-[#FAF9F3] hover:border-[#F0C65C]/50 text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                >
                  <Video className="w-3.5 h-3.5 text-[#F0C65C] shrink-0" />
                  <span className="truncate">{ui.videos}</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleGuide}
                  aria-expanded={showGuide}
                  className={`min-h-[44px] px-2.5 sm:px-3 rounded-2xl border text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                    showGuide
                      ? 'bg-[#0F291E] border-[#F0C65C] text-[#FBE28E]'
                      : 'card-caraa border-[#F0C65C]/22 text-[#C6D4CC] hover:text-[#FAF9F3] hover:border-[#F0C65C]/50'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5 text-[#F0C65C] shrink-0" />
                  <span className="truncate">
                    {showGuide
                      ? lang === 'am'
                        ? 'ደብቅ'
                        : lang === 'en'
                          ? 'Hide'
                          : 'Dhoksi'
                      : lang === 'am'
                        ? 'መመሪያ'
                        : lang === 'en'
                          ? 'Guide'
                          : 'Qajeelfama'}
                  </span>
                  {showGuide ? (
                    <ChevronUp className="w-3 h-3 shrink-0" />
                  ) : (
                    <ChevronDown className="w-3 h-3 shrink-0" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Top Hero Anchor: Ethiopian Birr Dark Emerald Studio Showcase (FIRST at the top!) */}
          <div className="order-1 lg:order-2 lg:col-span-6">
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                hapticTap();
                speakPrizeOverview();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  hapticTap();
                  speakPrizeOverview();
                }
              }}
              className="relative h-full w-full rounded-3xl overflow-hidden card-caraa-gold flex flex-col justify-between min-h-[220px] sm:min-h-[300px] cursor-pointer"
            >
              <div className="relative flex-1 bg-[#030F0A] overflow-hidden aspect-[16/9] lg:aspect-auto">
                <img
                  src={competition.prizeImageUrl || DEFAULT_PRIZE_IMAGE}
                  alt={formatEtb(competition.prizeAmount)}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center transition-transform duration-500 hover:scale-[1.03]"
                  onError={(e) => {
                    const el = e.currentTarget as HTMLImageElement;
                    if (!el.src.endsWith(DEFAULT_PRIZE_IMAGE)) {
                      el.src = DEFAULT_PRIZE_IMAGE;
                    }
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#030F0A] via-transparent to-[#030F0A]/25"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 shadow-[inset_0_0_48px_rgba(3,15,10,0.65)]"
                />
                <img
                  src={DEFAULT_LOGO_IMAGE}
                  alt="200 Birrii"
                  className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl object-cover border border-[#F0C65C]/65 shadow-[0_6px_18px_rgba(0,0,0,0.6)] absolute top-3 left-3"
                />
              </div>
              <div className="relative z-10 px-4 sm:px-5 py-3 bg-[#04120C]/92 backdrop-blur-md flex items-center justify-between gap-2 font-mono text-xs border-t border-[#F0C65C]/25 tabular-nums">
                <span className="text-[#FAF9F3] font-bold truncate">{competition.title}</span>
                <span className="text-[#F0C65C] font-bold shrink-0">
                  {formatEtb(competition.prizeAmount)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Published Winner Announcement Banner (only shown when real winner exists) */}
      {activeWinners.length > 0 && (
        <section className="max-w-6xl mx-auto px-4 sm:px-6 space-y-2.5">
          {activeWinners.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={onViewWinners}
              className="w-full text-left card-caraa-gold rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3 border-[#F0C65C]/60 hover:border-[#FBE28E] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-[#F0C65C]/18 border border-[#F0C65C]/45 flex items-center justify-center text-[#FBE28E] shrink-0">
                  <Trophy className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#34D399] truncate">
                    {w.prizeLabel || `Mo'ataa ${w.prizeRank ? `${w.prizeRank}ffaa` : ''}`}
                  </div>
                  <div className="text-sm font-extrabold text-[#FAF9F3] truncate">
                    #{w.winningTicketNumber} · {w.winnerPublicName}
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-mono text-sm font-extrabold text-[#FBE28E] tabular-nums">
                  {formatEtb(w.prizeAmount)}
                </div>
                <div className="text-[10px] font-semibold text-[#C6D4CC]">
                  {ui.videos} →
                </div>
              </div>
            </button>
          ))}
        </section>
      )}

      {/* Optional Collapsible Date, Countdown & Live Ticket Stats (HIDDEN by default) */}
      {showDatePanel && (
        <section className="max-w-6xl mx-auto px-4 sm:px-6 space-y-4">
          <div className="card-caraa-gold rounded-2xl p-4 sm:p-6">
            <CountdownDisplay
              openingDate={competition.openingDate}
              closingDate={competition.closingDate}
              drawDate={competition.drawDate}
              status={competition.status}
            />
          </div>

          <div className="grid grid-cols-4 gap-2.5 sm:gap-4">
            {[
              { label: 'Waliigala', val: competition.totalTickets, color: 'text-[#FAF9F3]' },
              { label: 'Gurgurame', val: competition.soldTickets, color: 'text-[#34D399]' },
              { label: 'Hafe', val: competition.remainingTickets, color: 'text-[#F0C65C]' },
              { label: 'Eegaa', val: competition.pendingTickets, color: 'text-[#FBE28E]' },
            ].map((k) => (
              <div key={k.label} className="card-caraa rounded-2xl p-3 sm:p-4 text-center">
                <div className={`font-mono text-2xl sm:text-3xl font-bold tabular-nums leading-none ${k.color}`}>
                  {k.val}
                </div>
                <div className="mt-1.5 text-[10px] sm:text-xs text-[#8BA697] truncate">{k.label}</div>
              </div>
            ))}
          </div>

          <div className="card-caraa rounded-2xl p-4 space-y-2">
            <div className="h-2.5 w-full rounded-full bg-[#05140D] border border-[#A7F3D0]/12 overflow-hidden flex">
              <div
                className="h-full bg-gradient-to-r from-[#10B981] to-[#34D399] transition-all duration-300"
                style={{ width: `${Math.min(100, competition.percentSold)}%` }}
              />
              <div
                className="h-full bg-[#F0C65C]/60 transition-all duration-300"
                style={{
                  width: `${Math.min(
                    100 - competition.percentSold,
                    (competition.pendingTickets / Math.max(1, competition.totalTickets)) * 100
                  )}%`,
                }}
              />
            </div>
            <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
              <span className="text-[#34D399] font-semibold">{competition.percentSold.toFixed(1)}%</span>
              <span className="text-[#F0C65C] font-semibold">{competition.percentRemaining.toFixed(1)}%</span>
            </div>
          </div>
        </section>
      )}

      {/* Clear Video Announcement Showcase */}
      <PromoVideoShowcase
        competition={competition}
        paymentAccounts={paymentAccounts}
        winners={winners}
        onBuyTickets={onBuyTickets}
        onViewWinners={onViewWinners}
      />

      {/* Simple 4-Step Visual & Spoken Competition Guide (HIDDEN by default behind Qajeelfama toggle) */}
      {showGuide && (
      <section className="max-w-6xl mx-auto px-4 sm:px-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#FAF9F3]">
              {lang === 'am'
                ? 'የውድድር መመሪያ'
                : lang === 'en'
                  ? 'Competition Guide'
                  : 'Qajeelfama Dorgommii'}
            </h2>
            <p className="text-xs text-[#8BA697]">
              {lang === 'am'
                ? 'እያንዳንዱን እርምጃ ነክተው በድምፅ መስማት ይችላሉ።'
                : lang === 'en'
                  ? 'Tap any step below to hear it spoken clearly.'
                  : 'Tarkaaffii kamuu tuqaatii sagaleedhaan suuta dhaggeeffadhaa.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              hapticTap();
              speakKey('guideFull', lang, true);
            }}
            className="min-h-[38px] px-4 rounded-xl card-caraa border-[#F0C65C]/35 text-xs font-bold text-[#FBE28E] hover:border-[#F0C65C] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Volume2 className="w-4 h-4 text-[#F0C65C]" />
            <span>
              {lang === 'am'
                ? 'ሙሉ መመሪያ አዳምጥ'
                : lang === 'en'
                  ? 'Listen to Full Guide'
                  : 'Qajeelfama Guutuu Dhaggeeffadhu'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              num: '01',
              key: 'guideStep1' as const,
              icon: Ticket,
              title:
                lang === 'am'
                  ? 'ቁጥር ይምረጡ'
                  : lang === 'en'
                    ? 'Pick a Number'
                    : 'Lakkoofsa Filadhaa',
              body:
                lang === 'am'
                  ? `ቲኬት የሚለውን ተጭነው ከ ${rangeStr} ክፍት ቁጥር ይያዙ።`
                  : lang === 'en'
                    ? `Tap Ticket and select any open number (${rangeStr}).`
                    : `Qabduu Tikeetii tuqaatii lakkoofsa banaa (${rangeStr}) qabadhaa.`,
            },
            {
              num: '02',
              key: 'guideStep2' as const,
              icon: Wallet,
              title:
                lang === 'am'
                  ? `${Math.round(competition.ticketPrice)} ብር ይላኩ`
                  : lang === 'en'
                    ? `Send ${Math.round(competition.ticketPrice)} Birr`
                    : `${formatEtb(competition.ticketPrice)} Ergaa`,
              body:
                lang === 'am'
                  ? `${paymentAccounts.telebirrName} · ቴሌብር ${paymentAccounts.telebirr} ወይም ሲቢኢ ${paymentAccounts.cbeBank}።`
                  : lang === 'en'
                    ? `To ${paymentAccounts.telebirrName}: Telebirr ${paymentAccounts.telebirr} or CBE ${paymentAccounts.cbeBank}.`
                    : `Maqaa ${paymentAccounts.telebirrName}: Telebirr ${paymentAccounts.telebirr} ykn CBE ${paymentAccounts.cbeBank}.`,
            },
            {
              num: '03',
              key: 'guideStep3' as const,
              icon: ImagePlus,
              title:
                lang === 'am'
                  ? 'ትክክለኛ ደረሰኝ ያስገቡ'
                  : lang === 'en'
                    ? 'Upload Real Receipt'
                    : 'Ragaa Sirrii Ol-fe\'aa',
              body:
                lang === 'am'
                  ? 'የቴሌብር ወይም የሲቢኢ ደረሰኝ ስክሪንሾት ብቻ ይጫኑ። ሐሰተኛ ፎቶ አይቀበልም።'
                  : lang === 'en'
                    ? 'Upload a genuine Telebirr or CBE receipt. Fake screenshots are blocked.'
                    : 'Iskireenshuutii Telebirr ykn CBE dhugaa qofa galchaa. Sobni ni didama.',
            },
            {
              num: '04',
              key: 'guideStep4' as const,
              icon: Send,
              title:
                lang === 'am'
                  ? 'ላክ የሚለውን ይጫኑ'
                  : lang === 'en'
                    ? 'Tap Send'
                    : 'Qabduu Ergi Tuqaa',
              body:
                lang === 'am'
                  ? 'አስተዳዳሪው ክፍያዎን ሲያረጋግጥ ቲኬትዎ በይፋ ይመዘገባል።'
                  : lang === 'en'
                    ? 'Your ticket is confirmed once the admin verifies your payment.'
                    : 'Bulchaan kaffaltii erga mirkaneessee tikeetiin keessan ni qabama.',
            },
          ].map((step) => {
            const Icon = step.icon;
            return (
              <button
                key={step.num}
                type="button"
                onClick={() => {
                  hapticTap();
                  speakKey(step.key, lang, true);
                }}
                className="text-left card-caraa rounded-2xl p-4 space-y-2.5 hover:border-[#F0C65C]/50 transition-colors cursor-pointer group flex flex-col justify-between"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="w-9 h-9 rounded-xl digital-tile flex items-center justify-center text-[#F0C65C]">
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="font-mono text-xs font-extrabold text-[#34D399] tabular-nums">
                      {step.num}
                    </span>
                  </div>
                  <div className="font-display text-sm font-extrabold text-[#FAF9F3] group-hover:text-[#FBE28E] transition-colors">
                    {step.title}
                  </div>
                  <p className="text-xs text-[#C6D4CC] leading-relaxed">{step.body}</p>
                </div>
                <div className="pt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#F0C65C]">
                  <Volume2 className="w-3 h-3" />
                  <span>
                    {lang === 'am' ? 'ስማ' : lang === 'en' ? 'Listen' : 'Dhaggeeffadhu'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Quiet Transparency & Safety Rules */}
        <div className="card-caraa rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-[#C6D4CC]">
          <div className="inline-flex items-center gap-2 text-[#34D399] font-bold shrink-0">
            <ShieldCheck className="w-4 h-4" />
            <span>
              {lang === 'am'
                ? 'ግልጽና ትክክለኛ ህግ'
                : lang === 'en'
                  ? 'Verified Rules'
                  : 'Seera Iftoomaa'}
            </span>
          </div>
          <div className="text-[#C6D4CC] leading-relaxed">
            {lang === 'am'
              ? `ክፍያ ወደ ${paymentAccounts.telebirrName} ብቻ ይላካል። ሐሰተኛ ወይም የተደገመ ደረሰኝ በራሱ ይታገዳል።`
              : lang === 'en'
                ? `Payments go only to ${paymentAccounts.telebirrName}. Fake or reused receipts are blocked automatically.`
                : `Kaffaltiin maqaa ${paymentAccounts.telebirrName} qofatti ergama. Ragaan sobaa yookiin irra-deebi'ame ofumaan ni cufama.`}
          </div>
        </div>
      </section>
      )}

      {/* Competition Switcher (only if multiple competitions exist) */}
      {competitions.length > 1 && (
        <section className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-2 sm:grid-cols-3 gap-3">
          {competitions.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelectCompetition(c.id)}
              className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                c.id === competition.id
                  ? 'card-caraa-gold border-[#F0C65C]'
                  : 'card-caraa hover:border-[#F0C65C]/45'
              }`}
            >
              <div className="font-mono text-sm font-bold text-[#F0C65C] tabular-nums">
                {formatEtb(c.prizeAmount)}
              </div>
              <div className="mt-1 text-xs font-semibold text-[#FAF9F3] truncate">{c.title}</div>
              <div className="mt-1 font-mono text-[11px] text-[#34D399] tabular-nums">
                {c.soldTickets}/{c.totalTickets}
              </div>
            </button>
          ))}
        </section>
      )}
    </div>
  );
}
