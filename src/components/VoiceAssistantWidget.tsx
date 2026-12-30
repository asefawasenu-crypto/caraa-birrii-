import { useEffect, useRef, useState } from 'react';
import { Mic, Send, Square, Volume2, X } from 'lucide-react';
import { hapticTap } from '../lib/telegram';
import { useVoiceGuide, VOICE_LANG_META, type VoiceLang } from '../lib/voiceGuide';

interface VoiceAssistantWidgetProps {
  currentView: string;
}

const QUICK_PROMPTS: Record<VoiceLang, { label: string; question: string }[]> = {
  om: [
    { label: 'Maal godhu?', question: 'Amma maal godhu? Tarkaaffii itti aanu guutuutti naaf himi.' },
    { label: 'Gatii tikeetii?', question: 'Gatiin tikeetii tokkoo qarshii meeqa?' },
    { label: 'Akkaawuntii?', question: 'Akkaawuntiin Telebirr fi Baankii CBE eenyu irratti ergama?' },
    { label: 'Guyyaa carraa?', question: 'Carraan yoom baha? Tikeetiin meeqatu banaa ta\'ee hafe?' },
  ],
  am: [
    { label: 'ምን ላድርግ?', question: 'አሁን ምን ላድርግ? ቀጣዩን እርምጃ በሙሉ ንገረኝ።' },
    { label: 'ዋጋው ስንት?', question: 'የአንድ ቲኬት ዋጋ ስንት ብር ነው?' },
    { label: 'አካውንት?', question: 'የቴሌብር እና የሲቢኢ ባንክ አካውንት ማን ነው?' },
    { label: 'ዕጣው መቼ?', question: 'ዕጣው መቼ ይወጣል? ስንት ክፍት ቲኬት ቀረ?' },
  ],
  en: [
    { label: 'Next step?', question: 'What exact step should I take right now?' },
    { label: 'Ticket price?', question: 'How much does one ticket cost?' },
    { label: 'Accounts?', question: 'What are the official Telebirr and CBE Bank accounts?' },
    { label: 'Draw date?', question: 'When is the draw date and how many tickets remain?' },
  ],
};

const MIC_COPY: Record<
  VoiceLang,
  {
    recording: string;
    sending: string;
    denied: string;
    empty: string;
    failed: string;
    tapToTalk: string;
  }
> = {
  om: {
    recording: 'Sagalee keessan dhaggeeffachaa jira. Xumuruuf tuqaa.',
    sending: 'Sagalee keessan dubbisaa jira...',
    denied: 'Maaloo hayyama maaykiroofoonii banaa, yookaan iddoo gadi jiru irratti barreessaa.',
    empty: 'Sagaleen sirriitti hin dhagahamne. Maaloo irra deebii ol-kaasaatii dubbadhaa.',
    failed: 'Sagalee erguun hin danda\'amne. Maaloo irra deebii yaalaa.',
    tapToTalk: 'Dubbachuuf maaykii tuqaa',
  },
  am: {
    recording: 'ድምፅዎን እያዳመጥኩ ነው። ለማቆም ይጫኑ።',
    sending: 'ድምፅዎን እያነበብኩ ነው...',
    denied: 'እባክዎን የማይክሮፎን ፍቃድ ይስጡ ወይም ከታች ይጻፉ።',
    empty: 'ድምፅዎ በግልጽ አልተሰማም። እባክዎን እንደገና ከፍ አድርገው ይናገሩ።',
    failed: 'ድምፅ መላክ አልተቻለም። እባክዎን እንደገና ይሞክሩ።',
    tapToTalk: 'ለመናገር ማይክሮፎን ይጫኑ',
  },
  en: {
    recording: 'Listening to your voice. Tap to stop.',
    sending: 'Transcribing your voice...',
    denied: 'Please allow microphone access, or type your question below.',
    empty: 'No clear speech was detected. Please speak louder and try again.',
    failed: 'Could not process your audio right now. Please try again.',
    tapToTalk: 'Tap microphone to speak',
  },
};

interface SpeechRecLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecLike;
    webkitSpeechRecognition?: new () => SpeechRecLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to encode audio'));
    };
    reader.onerror = () => reject(new Error('Failed to read audio'));
    reader.readAsDataURL(blob);
  });
}

export function VoiceAssistantWidget({ currentView }: VoiceAssistantWidgetProps) {
  const { lang, speaking, speak, speakKey, stop } = useVoiceGuide();
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [lastTranscript, setLastTranscript] = useState<string | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const recRef = useRef<SpeechRecLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const autoStopRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const copy = MIC_COPY[lang];

  const clearTimers = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (autoStopRef.current !== null) {
      window.clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
  };

  const releaseStream = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimers();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      if (recRef.current) {
        try {
          recRef.current.stop();
        } catch {
          // Ignore
        }
      }
      releaseStream();
    };
  }, []);

  const ask = async (rawQ: string) => {
    const clean = rawQ.trim();
    if (!clean || busy) return;
    hapticTap();
    setBusy(true);
    setMicError(null);
    setReply(null);
    setLastTranscript(clean);
    setQuestion(clean);
    try {
      const res = await fetch('/api/voice-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lang,
          question: clean,
          view: currentView,
        }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      const text = (data.reply || data.error || '').trim();
      if (text && mountedRef.current) {
        setReply(text);
        speak(text, lang, true);
      }
    } catch {
      const fallbackMsg =
        lang === 'am'
          ? 'ይቅርታ፣ እንደገና ይሞክሩ።'
          : lang === 'en'
            ? 'Sorry, please try again.'
            : 'Irra deebii yaalaa.';
      if (mountedRef.current) {
        setReply(fallbackMsg);
        speak(fallbackMsg, lang, true);
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const sendAudioBlob = async (blob: Blob) => {
    if (!blob || blob.size < 400) {
      if (mountedRef.current) {
        setMicError(copy.empty);
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    setMicError(null);
    setReply(null);
    try {
      const audioDataUrl = await blobToDataUrl(blob);
      const res = await fetch('/api/voice-assistant/audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lang,
          view: currentView,
          audioDataUrl,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        transcript?: string;
        reply?: string;
        error?: string;
      };
      if (!res.ok) {
        const errMsg = data.error || copy.failed;
        if (mountedRef.current) {
          setMicError(errMsg);
          speak(errMsg, lang, true);
        }
        return;
      }
      if (mountedRef.current) {
        if (data.transcript) {
          setLastTranscript(data.transcript);
          setQuestion(data.transcript);
        }
        const answerText = (data.reply || '').trim();
        if (answerText) {
          setReply(answerText);
          speak(answerText, lang, true);
        }
      }
    } catch {
      if (mountedRef.current) {
        setMicError(copy.failed);
        speak(copy.failed, lang, true);
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const stopRecording = () => {
    clearTimers();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        releaseStream();
        setListening(false);
      }
      return;
    }
    if (recRef.current) {
      try {
        recRef.current.stop();
      } catch {
        // Ignore
      }
      recRef.current = null;
    }
    releaseStream();
    setListening(false);
  };

  const startSpeechRecFallback = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMicError(copy.denied);
      speak(copy.denied, lang, true);
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = VOICE_LANG_META[lang].speechLocale;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript || '';
        setListening(false);
        if (transcript.trim()) {
          void ask(transcript.trim());
        } else {
          setMicError(copy.empty);
        }
      };
      rec.onerror = () => {
        setListening(false);
        setMicError(copy.denied);
      };
      rec.onend = () => {
        setListening(false);
        recRef.current = null;
      };
      recRef.current = rec;
      setMicError(null);
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setMicError(copy.denied);
    }
  };

  const toggleMic = async () => {
    hapticTap();
    if (listening) {
      stopRecording();
      return;
    }
    if (busy) return;

    // Pause any active speaker playback before recording user's voice
    stop();
    setMicError(null);

    const canRecord =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined';

    if (!canRecord) {
      startSpeechRecFallback();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;
      chunksRef.current = [];
      const mimeType = pickSupportedAudioMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        clearTimers();
        releaseStream();
        mediaRecorderRef.current = null;
        if (mountedRef.current) {
          setListening(false);
          setMicError(copy.failed);
        }
      };

      recorder.onstop = () => {
        clearTimers();
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        mediaRecorderRef.current = null;
        releaseStream();
        if (mountedRef.current) {
          setListening(false);
          setRecordSeconds(0);
          void sendAudioBlob(blob);
        }
      };

      recorder.start();
      setRecordSeconds(0);
      setListening(true);

      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);

      // Cap single voice note at 15 seconds so payload stays small and snappy
      autoStopRef.current = window.setTimeout(() => {
        stopRecording();
      }, 15_000);
    } catch {
      releaseStream();
      setListening(false);
      // Try browser SpeechRecognition as secondary fallback if getUserMedia fails
      if (getSpeechRecognitionCtor()) {
        startSpeechRecFallback();
      } else {
        setMicError(copy.denied);
        speak(copy.denied, lang, true);
      }
    }
  };

  const handleOpen = () => {
    hapticTap();
    if (open && listening) {
      stopRecording();
    }
    const next = !open;
    setOpen(next);
    if (next && !reply) {
      speakKey('assistantReady', lang, true);
    }
  };

  return (
    <>
      {/* Sleek Floating Voice Guide Orb (above mobile bottom nav) */}
      <button
        type="button"
        onClick={handleOpen}
        aria-label="Gargaaraa Sagalee"
        className={`fixed bottom-[72px] md:bottom-6 right-4 z-50 w-12 h-12 rounded-full btn-gold flex items-center justify-center shadow-[0_8px_24px_rgba(240,198,92,0.45)] transition-transform active:scale-95 cursor-pointer ${
          speaking || listening ? 'ring-4 ring-[#FBE28E]/55' : ''
        }`}
      >
        {open ? <X className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
      </button>

      {/* Compact Live AI Voice Conversation Sheet */}
      {open && (
        <div className="fixed bottom-[132px] md:bottom-20 right-4 left-4 sm:left-auto sm:w-[348px] z-50 card-caraa-gold rounded-3xl p-4 space-y-3 shadow-2xl border border-[#F0C65C]/40">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-sm font-extrabold text-[#FBE28E]">
              {lang === 'am' ? 'የድምፅ መሪ' : lang === 'en' ? 'Voice Guide' : 'Gargaaraa Sagalee'}
            </span>
            <span className="font-mono text-[10px] text-[#34D399] font-bold">
              {VOICE_LANG_META[lang].short}
            </span>
          </div>

          {/* 1-Tap Quick Prompts */}
          <div className="grid grid-cols-2 gap-1.5">
            {QUICK_PROMPTS[lang].map((p) => (
              <button
                key={p.label}
                type="button"
                disabled={busy || listening}
                onClick={() => void ask(p.question)}
                className="min-h-[38px] px-2.5 rounded-xl bg-[#05140D] border border-[#F0C65C]/25 text-xs font-bold text-[#FAF9F3] hover:border-[#F0C65C] transition-colors truncate cursor-pointer disabled:opacity-50"
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Live Recording Banner */}
          {listening && (
            <button
              type="button"
              onClick={stopRecording}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-red-950/75 border border-red-400/60 flex items-center justify-between gap-2 text-xs font-bold text-red-100 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <span className="w-2.5 h-2.5 rounded-full bg-red-400 animate-pulse shrink-0" />
                <span className="truncate">{copy.recording}</span>
              </span>
              <span className="font-mono tabular-nums shrink-0">0:{String(recordSeconds).padStart(2, '0')}</span>
            </button>
          )}

          {/* Error Feedback */}
          {micError && !listening && (
            <div className="px-3 py-2 rounded-xl bg-red-950/60 border border-red-500/40 text-xs text-red-200">
              {micError}
            </div>
          )}

          {/* Transcribed User Question + Spoken Reply */}
          {(busy || reply) && !listening && (
            <div className="p-3 rounded-2xl bg-[#05140D] border border-[#10B981]/30 space-y-2">
              {lastTranscript && (
                <div className="text-[11px] text-[#8BA697] leading-snug border-b border-[#A7F3D0]/10 pb-1.5">
                  &ldquo;{lastTranscript}&rdquo;
                </div>
              )}
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs leading-relaxed text-[#FAF9F3]">
                  {busy ? copy.sending : reply}
                </p>
                {reply && !busy && (
                  <button
                    type="button"
                    onClick={() => speak(reply, lang, true)}
                    aria-label="Irra deebii dubbisi"
                    className="w-7 h-7 rounded-lg bg-[#0F291E] text-[#F0C65C] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Voice Mic (MediaRecorder -> /api/voice-assistant/audio) + Short Text Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask(question);
            }}
            className="flex items-center gap-1.5"
          >
            <button
              type="button"
              disabled={busy}
              onClick={() => void toggleMic()}
              aria-label={listening ? 'Dhaabi' : copy.tapToTalk}
              title={listening ? 'Dhaabi' : copy.tapToTalk}
              className={`min-h-[42px] min-w-[42px] rounded-xl border flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45 transition-colors ${
                listening
                  ? 'bg-red-600 border-red-400 text-white animate-pulse'
                  : 'bg-[#0F291E] border-[#F0C65C]/45 text-[#F0C65C] hover:border-[#F0C65C]'
              }`}
            >
              {listening ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              value={question}
              disabled={listening}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={lang === 'am' ? 'ጥያቄ...' : lang === 'en' ? 'Ask...' : 'Gaafadhu...'}
              className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#05140D] border border-[#A7F3D0]/18 text-xs text-[#FAF9F3] placeholder-[#8BA697] focus:outline-none focus:border-[#F0C65C] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={busy || listening || !question.trim()}
              aria-label="Ergi"
              className="min-h-[42px] min-w-[42px] rounded-xl btn-gold flex items-center justify-center shrink-0 disabled:opacity-45 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
