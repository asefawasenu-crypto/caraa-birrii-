import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Phone, User, Volume2 } from 'lucide-react';
import { api } from '../lib/api';
import {
  getTelegramInitData,
  getTelegramUser,
  hapticSuccess,
  hapticTap,
  saveCustomerSession,
} from '../lib/telegram';
import { useVoiceGuide } from '../lib/voiceGuide';
import { DEFAULT_BACKDROP_IMAGE, DEFAULT_LOGO_IMAGE, DEFAULT_PRIZE_IMAGE, type CustomerPrivate } from '../types';
import { ProfileAvatar } from './ProfileAvatar';
import { VoiceAssistantWidget } from './VoiceAssistantWidget';
import { VoiceControlBar } from './VoiceControlBar';

interface TelegramWelcomeGateProps {
  onEntered: (token: string, customer: CustomerPrivate) => void;
  onOpenAdmin: () => void;
}

export function TelegramWelcomeGate({ onEntered, onOpenAdmin }: TelegramWelcomeGateProps) {
  const { speakKey, ui } = useVoiceGuide();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [tgPhotoUrl, setTgPhotoUrl] = useState<string | undefined>(undefined);
  const [tgUsername, setTgUsername] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const greetedRef = useRef(false);

  useEffect(() => {
    const tgUser = getTelegramUser();
    if (tgUser?.suggestedName) {
      setFullName((prev) => prev || tgUser.suggestedName);
    }
    if (tgUser?.photoUrl) {
      setTgPhotoUrl(tgUser.photoUrl);
    }
    if (tgUser?.username) {
      setTgUsername(tgUser.username);
    }
    // Attempt initial welcome audio immediately (plays automatically if browser allows)
    speakKey('welcomeOpen');
  }, [speakKey]);

  const handleFirstGesture = () => {
    if (!greetedRef.current) {
      greetedRef.current = true;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    hapticTap();
    setError(null);

    if (fullName.trim().length < 2) {
      setError(ui.nameLabel);
      speakKey('errName');
      return;
    }
    if (phone.replace(/\D/g, '').length < 9) {
      setError(ui.phoneLabel);
      speakKey('errPhone');
      return;
    }

    setBusy(true);
    try {
      const tgUser = getTelegramUser();
      const res = await api.telegramEnter({
        fullName: fullName.trim(),
        phone: phone.trim(),
        telegramUserId: tgUser?.id,
        telegramUsername: tgUser?.username || tgUsername,
        telegramPhotoUrl: tgUser?.photoUrl || tgPhotoUrl,
        initData: getTelegramInitData() || undefined,
      });
      saveCustomerSession({
        token: res.token,
        fullName: res.customer.fullName,
        phone: res.customer.phone,
      });
      hapticSuccess();
      speakKey('enterSuccess');
      onEntered(res.token, res.customer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Irra deebii yaali');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      onClick={handleFirstGesture}
      className="relative min-h-[100dvh] bg-[#030F0A] text-[#FAF9F3] flex flex-col items-center justify-between px-5 py-6 pb-safe overflow-hidden"
    >
      {/* Luxury Dark Emerald Birr Ambient Backdrop */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <img
          src={DEFAULT_BACKDROP_IMAGE}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center opacity-55 sm:hidden"
          onError={(e) => {
            const el = e.currentTarget as HTMLImageElement;
            if (!el.src.endsWith(DEFAULT_PRIZE_IMAGE)) el.src = DEFAULT_PRIZE_IMAGE;
          }}
        />
        <img
          src={DEFAULT_PRIZE_IMAGE}
          alt=""
          referrerPolicy="no-referrer"
          className="hidden sm:block w-full h-full object-cover object-center opacity-40"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#030F0A]/90 via-[#030F0A]/62 to-[#030F0A]/96" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_75%_55%_at_50%_40%,rgba(16,185,129,0.16),transparent_68%)]" />
      </div>

      {/* Top Voice & Language Bar */}
      <div className="relative z-10 w-full max-w-sm flex items-center justify-end">
        <VoiceControlBar />
      </div>

      <div className="relative z-10 w-full max-w-sm space-y-7">
        {/* Crisp Digital Brand Mark / Telegram Profile Photo Preview */}
        <div className="text-center space-y-3.5">
          <button
            type="button"
            onClick={() => {
              hapticTap();
              speakKey('welcomeOpen', undefined, true);
            }}
            aria-label="Sagalee dhaggeeffadhu"
            className="mx-auto flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
          >
            {tgPhotoUrl ? (
              <div className="flex items-center gap-3">
                <img
                  src={DEFAULT_LOGO_IMAGE}
                  alt="CARAA BIRRII 200"
                  className="w-16 h-16 rounded-2xl object-cover border border-[#F0C65C]/55 digital-glow"
                />
                <ProfileAvatar
                  src={tgPhotoUrl}
                  name={fullName}
                  size="lg"
                  className="ring-2 ring-[#F0C65C]/45 digital-glow"
                />
              </div>
            ) : (
              <img
                src={DEFAULT_LOGO_IMAGE}
                alt="CARAA BIRRII 200"
                className="w-20 h-20 rounded-2xl object-cover border border-[#F0C65C]/60 digital-glow"
              />
            )}
          </button>
          <div className="space-y-1">
            <h1 className="font-display text-3xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-[#FBE28E] via-[#F0C65C] to-[#D9AB34]">
              CARAA BIRRII
            </h1>
            {tgUsername && (
              <div className="font-mono text-[11px] text-[#C6D4CC]">@{tgUsername}</div>
            )}
            <button
              type="button"
              onClick={() => {
                hapticTap();
                speakKey('welcomeOpen', undefined, true);
              }}
              className="inline-flex items-center gap-1.5 font-mono text-xs text-[#34D399] tracking-widest tabular-nums cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>001 — 100</span>
            </button>
          </div>
        </div>

        {/* ONLY Name + Phone — Zero Password, Zero Clutter */}
        <form onSubmit={handleSubmit} className="card-caraa-gold rounded-3xl p-6 space-y-5">
          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-red-950/60 border border-red-500/40 text-xs text-red-200 text-center">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="tg-name" className="block text-xs font-medium text-[#C6D4CC]">
              {ui.nameLabel}
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#F0C65C]/80 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="tg-name"
                type="text"
                autoComplete="name"
                required
                value={fullName}
                onFocus={() => {
                  greetedRef.current = true;
                  speakKey('enterName');
                }}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={ui.nameLabel}
                className="w-full min-h-[50px] pl-10 pr-4 rounded-2xl bg-[#05140D] border border-[#A7F3D0]/18 text-sm text-[#FAF9F3] placeholder-[#8BA697]/70 focus:outline-none focus:border-[#F0C65C] transition-colors"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tg-phone" className="block text-xs font-medium text-[#C6D4CC]">
              {ui.phoneLabel}
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-[#F0C65C]/80 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="tg-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                value={phone}
                onFocus={() => {
                  greetedRef.current = true;
                  speakKey('enterPhone');
                }}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0912345678"
                className="w-full min-h-[50px] pl-10 pr-4 rounded-2xl bg-[#05140D] border border-[#A7F3D0]/18 font-mono text-sm text-[#FAF9F3] placeholder-[#8BA697]/70 focus:outline-none focus:border-[#F0C65C] transition-colors tabular-nums"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[52px] rounded-2xl btn-gold text-sm font-extrabold flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-55 cursor-pointer"
          >
            <span>{busy ? '...' : ui.enter}</span>
            {!busy && <ArrowRight className="w-4 h-4" />}
          </button>
        </form>
      </div>

      {/* Subtle Owner Shortcut pushed below customer area */}
      <div className="relative z-10 pt-8 pb-2 text-center">
        <button
          type="button"
          onClick={onOpenAdmin}
          className="text-[10px] tracking-wide text-[#8BA697]/45 hover:text-[#F0C65C] transition-colors cursor-pointer"
        >
          Bulchiinsa
        </button>
      </div>

      {/* Floating Live AI Voice Guide Orb on Welcome Gate */}
      <VoiceAssistantWidget currentView="welcome" />
    </div>
  );
}
