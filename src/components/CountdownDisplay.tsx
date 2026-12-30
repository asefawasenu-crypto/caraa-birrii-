import { useEffect, useState } from 'react';
import { formatDateOm } from '../lib/api';

interface CountdownDisplayProps {
  openingDate: string;
  closingDate: string;
  drawDate: string;
  status: string;
  compact?: boolean;
}

interface TimeRemaining {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  phase: 'upcoming' | 'open' | 'closed';
}

function calcRemaining(openingDate: string, closingDate: string, status: string): TimeRemaining {
  const now = Date.now();
  const openMs = Date.parse(openingDate);
  const closeMs = Date.parse(closingDate);

  if (status === 'closed' || status === 'drawn' || status === 'published') {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, phase: 'closed' };
  }

  if (!Number.isNaN(openMs) && now < openMs) {
    const diff = Math.max(0, openMs - now);
    return {
      days: Math.floor(diff / 86400000),
      hours: Math.floor((diff % 86400000) / 3600000),
      minutes: Math.floor((diff % 3600000) / 60000),
      seconds: Math.floor((diff % 60000) / 1000),
      phase: 'upcoming',
    };
  }

  if (!Number.isNaN(closeMs) && now < closeMs) {
    const diff = Math.max(0, closeMs - now);
    return {
      days: Math.floor(diff / 86400000),
      hours: Math.floor((diff % 86400000) / 3600000),
      minutes: Math.floor((diff % 3600000) / 60000),
      seconds: Math.floor((diff % 60000) / 1000),
      phase: 'open',
    };
  }

  return { days: 0, hours: 0, minutes: 0, seconds: 0, phase: 'closed' };
}

export function CountdownDisplay({
  openingDate,
  closingDate,
  drawDate,
  status,
  compact = false,
}: CountdownDisplayProps) {
  const [time, setTime] = useState<TimeRemaining>(() => calcRemaining(openingDate, closingDate, status));

  useEffect(() => {
    setTime(calcRemaining(openingDate, closingDate, status));
    const timer = window.setInterval(() => {
      setTime(calcRemaining(openingDate, closingDate, status));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [openingDate, closingDate, status]);

  const pad = (n: number) => String(n).padStart(2, '0');

  const phaseLabel =
    time.phase === 'upcoming' ? 'Banama' : time.phase === 'open' ? 'Yeroo Hafe' : 'Cufameera';

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-4'}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[#F0C65C]">{phaseLabel}</span>
        <span className="font-mono text-[#C6D4CC] tabular-nums text-[11px]">{formatDateOm(drawDate)}</span>
      </div>

      <div className="grid grid-cols-4 gap-2.5">
        {[
          { label: 'G', value: pad(time.days), full: 'Guyyaa' },
          { label: 'S', value: pad(time.hours), full: "Sa'aatii" },
          { label: 'D', value: pad(time.minutes), full: 'Daqiiqaa' },
          { label: 'SK', value: pad(time.seconds), full: 'Sekondii' },
        ].map((unit) => (
          <div
            key={unit.full}
            className="digital-tile rounded-2xl px-2 py-3 text-center"
          >
            <div className="font-mono text-2xl sm:text-3xl font-bold text-[#FBE28E] tabular-nums leading-none tracking-tight">
              {unit.value}
            </div>
            <div className="mt-1.5 text-[10px] font-medium text-[#8BA697]">
              {compact ? unit.label : unit.full}
            </div>
          </div>
        ))}
      </div>

      {!compact && (
        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#A7F3D0]/10 text-[11px] tabular-nums">
          <div>
            <div className="text-[#8BA697]">Cufiinsa</div>
            <div className="mt-0.5 font-mono text-[#FAF9F3]">{formatDateOm(closingDate)}</div>
          </div>
          <div className="text-right">
            <div className="text-[#8BA697]">Carraa</div>
            <div className="mt-0.5 font-mono text-[#F0C65C] font-semibold">{formatDateOm(drawDate)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
