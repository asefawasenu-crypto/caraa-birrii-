import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Pause, Play, RotateCcw, ShieldCheck, Ticket, Video, Volume2 } from 'lucide-react';
import { formatEtb } from '../lib/api';
import { hapticTap } from '../lib/telegram';
import { useVoiceGuide } from '../lib/voiceGuide';
import {
  DEFAULT_LOGO_IMAGE,
  DEFAULT_PRIZE_IMAGE,
  type Competition,
  type PaymentAccounts,
  type WinnerAnnouncement,
} from '../types';

interface PromoVideoShowcaseProps {
  competition: Competition;
  paymentAccounts: PaymentAccounts;
  winners: WinnerAnnouncement[];
  onBuyTickets: () => void;
  onViewWinners: () => void;
}

interface PromoScene {
  id: string;
  durationMs: number;
  tag: { om: string; am: string; en: string };
  headline: { om: string; am: string; en: string };
  caption: { om: string; am: string; en: string };
}

export function PromoVideoShowcase({
  competition,
  paymentAccounts,
  winners,
  onBuyTickets,
  onViewWinners,
}: PromoVideoShowcaseProps) {
  const { lang, speakKey, stop } = useVoiceGuide();
  const [playing, setPlaying] = useState(false);
  const [sceneIndex, setSceneIndex] = useState(0);
  const [progressPct, setProgressPct] = useState(0);

  const p1 = Math.round(competition.prizeTiers?.[0]?.amount ?? competition.prizeAmount);
  const p2 = Math.round(competition.prizeTiers?.[1]?.amount ?? 1000);
  const p3 = Math.round(competition.prizeTiers?.[2]?.amount ?? 200);
  const price = Math.round(competition.ticketPrice);
  const padWidth = Math.max(3, String(competition.endNumber).length);
  const startLabel = String(competition.startNumber).padStart(padWidth, '0');
  const endLabel = String(competition.endNumber).padStart(padWidth, '0');

  const scenes: PromoScene[] = useMemo(
    () => [
      {
        id: 'intro',
        durationMs: 10500,
        tag: {
          om: 'BEEKSISA IFTOOMAA',
          am: 'ግልጽ ማስታወቂያ',
          en: 'OFFICIAL ANNOUNCEMENT',
        },
        headline: {
          om: `CARAA BIRRII · ${startLabel}–${endLabel}`,
          am: `ጫራ ብር · ${startLabel}–${endLabel}`,
          en: `CARAA BIRRII · ${startLabel}–${endLabel}`,
        },
        caption: {
          om: `Baga gara Caraa Birrii nagaan dhuftan. Tikeetiiwwan ${startLabel} hanga ${endLabel} qofaatu jira.`,
          am: `እንኳን ወደ ጫራ ብር በደህና መጡ። ከ${startLabel} እስከ ${endLabel} ያሉ ቲኬቶች ብቻ አሉ።`,
          en: `Welcome to Caraa Birrii. Only tickets ${startLabel} through ${endLabel} are available.`,
        },
      },
      {
        id: 'prizes',
        durationMs: 11000,
        tag: {
          om: 'BADHAASA DHUGAA',
          am: 'ትክክለኛ ሽልማት',
          en: 'OFFICIAL PRIZES',
        },
        headline: {
          om: `1ffaa ${formatEtb(p1)}`,
          am: `1ኛ ${p1.toLocaleString('en-US')} ብር`,
          en: `1st ${p1.toLocaleString('en-US')} Birr`,
        },
        caption: {
          om: `1ffaa ${formatEtb(p1)} · 2ffaa ${formatEtb(p2)} · 3ffaa ${formatEtb(p3)}.`,
          am: `1ኛ ${p1.toLocaleString('en-US')} ብር · 2ኛ ${p2.toLocaleString('en-US')} ብር · 3ኛ ${p3.toLocaleString('en-US')} ብር።`,
          en: `1st ${p1.toLocaleString('en-US')} Birr · 2nd ${p2.toLocaleString('en-US')} Birr · 3rd ${p3.toLocaleString('en-US')} Birr.`,
        },
      },
      {
        id: 'pay',
        durationMs: 11500,
        tag: {
          om: 'KAFFALTII QULQULLUU',
          am: 'አስተማማኝ ክፍያ',
          en: 'OFFICIAL PAYMENT',
        },
        headline: {
          om: `1 Tikeetii = ${formatEtb(price)}`,
          am: `1 ቲኬት = ${price} ብር`,
          en: `1 Ticket = ${price} Birr`,
        },
        caption: {
          om: `${paymentAccounts.telebirrName} · Telebirr ${paymentAccounts.telebirr} · CBE ${paymentAccounts.cbeBank}`,
          am: `${paymentAccounts.telebirrName} · ቴሌብር ${paymentAccounts.telebirr} · ሲቢኢ ${paymentAccounts.cbeBank}`,
          en: `${paymentAccounts.telebirrName} · Telebirr ${paymentAccounts.telebirr} · CBE ${paymentAccounts.cbeBank}`,
        },
      },
      {
        id: 'cta',
        durationMs: 9500,
        tag: {
          om: 'AMMA QABADHAA',
          am: 'አሁን ይምረጡ',
          en: 'RESERVE NOW',
        },
        headline: {
          om: 'Ragaa Sirrii → Qabduu Ergi',
          am: 'ትክክለኛ ደረሰኝ → ላክ',
          en: 'Real Receipt → Tap Send',
        },
        caption: {
          om: 'Ragaan kaffaltii Telebirr yookaan CBE ofumaan qoratamee mirkanaa\'a.',
          am: 'የቴሌብር ወይም የሲቢኢ ደረሰኝ በራሱ ተመርምሮ ይረጋገጣል።',
          en: 'Every Telebirr or CBE receipt is verified before acceptance.',
        },
      },
    ],
    [endLabel, p1, p2, p3, paymentAccounts.cbeBank, paymentAccounts.telebirr, paymentAccounts.telebirrName, price, startLabel]
  );

  const totalDurationMs = useMemo(
    () => scenes.reduce((acc, s) => acc + s.durationMs, 0),
    [scenes]
  );

  useEffect(() => {
    if (!playing) return;
    const tickMs = 100;
    const startTs = Date.now() - (progressPct / 100) * totalDurationMs;

    const timer = window.setInterval(() => {
      const elapsed = Date.now() - startTs;
      if (elapsed >= totalDurationMs) {
        setProgressPct(100);
        setSceneIndex(scenes.length - 1);
        setPlaying(false);
        return;
      }
      setProgressPct((elapsed / totalDurationMs) * 100);
      let acc = 0;
      for (let i = 0; i < scenes.length; i++) {
        acc += scenes[i].durationMs;
        if (elapsed < acc) {
          setSceneIndex(i);
          break;
        }
      }
    }, tickMs);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, totalDurationMs, scenes]);

  const startPromo = (fromBeginning = false) => {
    hapticTap();
    if (fromBeginning || progressPct >= 99) {
      setSceneIndex(0);
      setProgressPct(0);
    }
    setPlaying(true);
    speakKey('promoAnnouncement', lang, true);
  };

  const pausePromo = () => {
    hapticTap();
    setPlaying(false);
    stop();
  };

  const jumpToScene = (idx: number) => {
    hapticTap();
    let acc = 0;
    for (let i = 0; i < idx; i++) acc += scenes[i].durationMs;
    setSceneIndex(idx);
    setProgressPct((acc / totalDurationMs) * 100);
    const keyMap = ['guideStep1', 'guideStep2', 'guideStep3', 'guideStep4'] as const;
    if (!playing) {
      speakKey(keyMap[idx] || 'promoAnnouncement', lang, true);
    }
  };

  const scene = scenes[sceneIndex] || scenes[0];
  const hasRealDrawVideo = winners.some((w) => Boolean(w.drawVideoUrl));

  const sectionTitle =
    lang === 'am'
      ? 'የማስታወቂያ ቪዲዮ'
      : lang === 'en'
        ? 'Announcement Video'
        : 'Beeksisa Viidiyoo';
  const watchLabel =
    lang === 'am' ? 'ቪዲዮውን ይመልከቱ' : lang === 'en' ? 'Play Announcement' : 'Beeksisa Bani';
  const pauseLabel =
    lang === 'am' ? 'አቁም' : lang === 'en' ? 'Pause' : 'Dhaabi';
  const drawVideosLabel =
    lang === 'am' ? 'የዕጣ ቪዲዮዎች' : lang === 'en' ? 'Draw Videos' : 'Viidiyoo Carraa';

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl digital-tile flex items-center justify-center text-[#F0C65C] shrink-0">
            <Video className="w-4 h-4" />
          </span>
          <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#FAF9F3] truncate">
            {sectionTitle}
          </h2>
        </div>

        {hasRealDrawVideo && (
          <button
            type="button"
            onClick={onViewWinners}
            className="min-h-[34px] px-3 rounded-xl border border-[#F0C65C]/30 text-[11px] font-bold text-[#F0C65C] hover:bg-[#0F291E] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {drawVideosLabel}
          </button>
        )}
      </div>

      <div className="card-caraa-gold rounded-3xl overflow-hidden">
        {/* Cinematic 16:9 Announcement Player */}
        <div className="relative aspect-[16/9] sm:aspect-[21/9] w-full bg-[#030F0A] overflow-hidden">
          <img
            src={competition.prizeImageUrl || DEFAULT_PRIZE_IMAGE}
            alt="CARAA BIRRII"
            referrerPolicy="no-referrer"
            className={`absolute inset-0 w-full h-full object-cover object-center transition-transform duration-[6000ms] ease-out ${
              playing ? 'scale-110' : 'scale-100'
            }`}
            onError={(e) => {
              const el = e.currentTarget as HTMLImageElement;
              if (!el.src.endsWith(DEFAULT_PRIZE_IMAGE)) el.src = DEFAULT_PRIZE_IMAGE;
            }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#030F0A] via-[#030F0A]/70 to-[#030F0A]/45"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(ellipse_70%_55%_at_50%_45%,rgba(16,185,129,0.22),transparent_70%)]"
          />

          {/* Top subtle frame bar */}
          <div className="relative z-10 flex items-center justify-between px-4 sm:px-6 pt-3.5 sm:pt-5">
            <div className="inline-flex items-center gap-2">
              <img
                src={DEFAULT_LOGO_IMAGE}
                alt="200 Birrii"
                className="w-8 h-8 rounded-lg object-cover border border-[#F0C65C]/60"
              />
              <span className="font-mono text-[10px] sm:text-xs font-bold tracking-widest text-[#FBE28E]">
                {scene.tag[lang]}
              </span>
            </div>
            <span className="font-mono text-[11px] font-bold text-[#34D399] tabular-nums">
              0{sceneIndex + 1} / 0{scenes.length}
            </span>
          </div>

          {/* Center dynamic storyboard stage */}
          <div className="relative z-10 h-[calc(100%-56px)] flex flex-col items-center justify-center text-center px-5 sm:px-10 pb-8 sm:pb-10 gap-2.5 sm:gap-3.5">
            <div className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-[#FFF0B3] via-[#F0C65C] to-[#D9AB34] tabular-nums leading-tight">
              {scene.headline[lang]}
            </div>

            {sceneIndex === 1 && (
              <div className="grid grid-cols-3 gap-2 sm:gap-3 w-full max-w-md tabular-nums">
                {[
                  { rank: '1', amt: p1, accent: 'border-[#F0C65C]/70 text-[#FBE28E]' },
                  { rank: '2', amt: p2, accent: 'border-[#A7F3D0]/30 text-[#FAF9F3]' },
                  { rank: '3', amt: p3, accent: 'border-[#A7F3D0]/20 text-[#C6D4CC]' },
                ].map((tier) => (
                  <div
                    key={tier.rank}
                    className={`rounded-xl bg-[#030F0A]/80 border px-2 py-2 ${tier.accent}`}
                  >
                    <div className="text-[10px] text-[#8BA697]">
                      {lang === 'am' ? `${tier.rank}ኛ` : lang === 'en' ? `#${tier.rank}` : `${tier.rank}ffaa`}
                    </div>
                    <div className="font-mono text-xs sm:text-sm font-extrabold">
                      {tier.amt.toLocaleString('en-US')}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <p className="max-w-xl text-xs sm:text-sm font-medium text-[#FAF9F3]/95 leading-relaxed bg-[#030F0A]/65 backdrop-blur-sm px-3.5 py-2 rounded-xl border border-[#F0C65C]/20">
              {scene.caption[lang]}
            </p>

            {/* Primary Play / Pause Trigger */}
            <div className="flex items-center gap-2.5 pt-1">
              {playing ? (
                <button
                  type="button"
                  onClick={pausePromo}
                  className="min-h-[42px] px-5 rounded-xl bg-[#0B1F16]/90 border border-[#F0C65C]/65 text-[#FBE28E] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Pause className="w-4 h-4" />
                  <span>{pauseLabel}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => startPromo(progressPct >= 99)}
                  className="min-h-[44px] px-5 rounded-xl btn-gold text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 active:scale-[0.98] transition-transform cursor-pointer"
                >
                  {progressPct >= 99 ? <RotateCcw className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
                  <span>{watchLabel}</span>
                </button>
              )}

              {sceneIndex === scenes.length - 1 && (
                <button
                  type="button"
                  onClick={onBuyTickets}
                  className="min-h-[44px] px-4 rounded-xl bg-[#10B981] text-[#030F0A] text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Ticket className="w-4 h-4" />
                  <span>{lang === 'am' ? 'ቲኬት' : lang === 'en' ? 'Ticket' : 'Tikeetii'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Bottom live progress line */}
          <div className="absolute inset-x-0 bottom-0 h-1.5 bg-[#05140D]/90">
            <div
              className="h-full bg-gradient-to-r from-[#10B981] via-[#F0C65C] to-[#FBE28E] transition-[width] duration-100 ease-linear"
              style={{ width: `${Math.min(100, progressPct)}%` }}
            />
          </div>
        </div>

        {/* Scene Switcher Strip + Audio Status */}
        <div className="px-4 py-3 bg-[#04120C]/95 border-t border-[#F0C65C]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="grid grid-cols-4 gap-1.5 flex-1">
            {scenes.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => jumpToScene(idx)}
                className={`min-h-[34px] px-2 rounded-lg text-[10px] sm:text-[11px] font-bold transition-colors truncate cursor-pointer ${
                  idx === sceneIndex
                    ? 'bg-[#F0C65C] text-[#030F0A]'
                    : 'bg-[#0A1E15] text-[#C6D4CC] hover:text-[#FAF9F3] border border-[#A7F3D0]/12'
                }`}
              >
                0{idx + 1} · {s.id === 'intro' ? (lang === 'am' ? 'መግቢያ' : lang === 'en' ? 'Intro' : 'Seensa') : s.id === 'prizes' ? (lang === 'am' ? 'ሽልማት' : lang === 'en' ? 'Prizes' : 'Badhaasa') : s.id === 'pay' ? (lang === 'am' ? 'ክፍያ' : lang === 'en' ? 'Pay' : 'Kaffaltii') : (lang === 'am' ? 'ላክ' : lang === 'en' ? 'Send' : 'Ergi')}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-3 text-[11px] text-[#8BA697] shrink-0">
            <span className="inline-flex items-center gap-1 text-[#34D399] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{lang === 'am' ? 'ትክክለኛ መረጃ' : lang === 'en' ? 'Verified Info' : 'Odeeffannoo Sirrii'}</span>
            </span>
            <button
              type="button"
              onClick={() => startPromo(true)}
              className="inline-flex items-center gap-1 text-[#F0C65C] font-bold hover:text-[#FBE28E] cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>{lang === 'am' ? 'አዳምጥ' : lang === 'en' ? 'Listen' : 'Dhaggeeffadhu'}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
