import { Volume2, VolumeX } from 'lucide-react';
import { hapticTap } from '../lib/telegram';
import { useVoiceGuide, VOICE_LANG_META, type VoiceLang } from '../lib/voiceGuide';

interface VoiceControlBarProps {
  compact?: boolean;
}

const LANGS: VoiceLang[] = ['om', 'am', 'en'];

export function VoiceControlBar({ compact = false }: VoiceControlBarProps) {
  const { enabled, lang, speaking, needsGestureUnlock, toggleEnabled, setLang } = useVoiceGuide();

  return (
    <div className="inline-flex items-center gap-1.5 shrink-0">
      {/* Language Selector: OM | አማ | EN */}
      <div
        role="group"
        aria-label="Afaan sagalee"
        className="inline-flex items-center p-0.5 rounded-xl bg-[#05140D]/90 border border-[#F0C65C]/25"
      >
        {LANGS.map((code) => {
          const active = lang === code;
          return (
            <button
              key={code}
              type="button"
              onClick={() => {
                hapticTap();
                setLang(code);
              }}
              className={`min-h-[30px] px-2 rounded-lg text-[10px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#F0C65C] text-[#030F0A]'
                  : 'text-[#C6D4CC] hover:text-[#FAF9F3]'
              }`}
              title={VOICE_LANG_META[code].label}
            >
              {VOICE_LANG_META[code].short}
            </button>
          );
        })}
      </div>

      {/* Sound ON / OFF Toggle */}
      <button
        type="button"
        onClick={() => {
          hapticTap();
          toggleEnabled();
        }}
        aria-label={enabled ? 'Sagalee cufi' : 'Sagalee bani'}
        title={enabled ? 'Sagalee: ON' : 'Sagalee: OFF'}
        className={`min-h-[34px] ${
          compact ? 'min-w-[34px] px-2' : 'px-3'
        } rounded-xl border inline-flex items-center justify-center gap-1.5 text-[11px] font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
          enabled
            ? speaking
              ? 'bg-[#F0C65C] text-[#030F0A] border-[#FBE28E] shadow-[0_0_16px_rgba(240,198,92,0.55)]'
              : needsGestureUnlock
                ? 'bg-[#F0C65C]/90 text-[#030F0A] border-[#FBE28E] animate-pulse shadow-[0_0_14px_rgba(240,198,92,0.45)]'
                : 'bg-[#0F291E] text-[#FBE28E] border-[#F0C65C]/45 hover:border-[#F0C65C]'
            : 'bg-[#05140D]/80 text-[#8BA697] border-[#A7F3D0]/15 hover:text-[#FAF9F3]'
        }`}
      >
        {enabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
        {!compact && <span>{enabled ? 'ON' : 'OFF'}</span>}
      </button>
    </div>
  );
}
