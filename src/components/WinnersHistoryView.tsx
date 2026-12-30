import { Calendar, Trophy, Video, Volume2 } from 'lucide-react';
import { formatDateOm, formatEtb } from '../lib/api';
import { useVoiceGuide } from '../lib/voiceGuide';
import type { Competition, WinnerAnnouncement } from '../types';

interface WinnersHistoryViewProps {
  mode: 'winners' | 'history';
  winners: WinnerAnnouncement[];
  competitions: Competition[];
}

function getEmbeddableUrl(raw: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw, window.location.origin);
    if (parsed.hostname.includes('youtube.com') || parsed.hostname.includes('youtu.be')) {
      const id =
        parsed.hostname.includes('youtu.be')
          ? parsed.pathname.slice(1)
          : parsed.searchParams.get('v');
      if (id) return `https://www.youtube.com/embed/${encodeURIComponent(id)}`;
    }
    return null;
  } catch {
    return null;
  }
}

function WinnerVideoPlayer({ url, title }: { url: string; title: string }) {
  if (!url) {
    return (
      <div className="aspect-video w-full rounded-2xl bg-[#05140D] border border-[#A7F3D0]/12 flex items-center justify-center text-[#F0C65C]/65">
        <Video className="w-9 h-9" />
      </div>
    );
  }

  const embed = getEmbeddableUrl(url);
  if (embed) {
    return (
      <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black border border-[#F0C65C]/28">
        <iframe
          src={embed}
          title={title}
          className="w-full h-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
    );
  }

  return (
    <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black border border-[#F0C65C]/28">
      <video src={url} controls preload="metadata" className="w-full h-full object-contain bg-black" />
    </div>
  );
}

export function WinnersHistoryView({ mode, winners, competitions }: WinnersHistoryViewProps) {
  const { lang, speak, speakKey } = useVoiceGuide();
  const closedCompetitions = competitions.filter((c) => ['closed', 'drawn', 'published'].includes(c.status));
  const winnerByComp = new Map(winners.map((w) => [w.competitionId, w]));

  const speakWinner = (w: WinnerAnnouncement) => {
    const amount = Math.round(w.prizeAmount).toLocaleString('en-US');
    if (lang === 'am') {
      speak(`ቲኬት ቁጥር ${w.winningTicketNumber} ያሸነፈው ${w.winnerPublicName} ሲሆን ሽልማቱ ${amount} ብር ነው።`, 'am', true);
      return;
    }
    if (lang === 'en') {
      speak(`Ticket number ${w.winningTicketNumber} won ${amount} Ethiopian Birr, awarded to ${w.winnerPublicName}.`, 'en', true);
      return;
    }
    speak(
      `Lakkoofsi tikeetii ${w.winningTicketNumber} kan mo'ate ${w.winnerPublicName} yoo ta'u badhaasni isaa qarshii ${amount} dha.`,
      'om',
      true
    );
  };

  if (mode === 'winners') {
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-5 pb-24">
        <div className="flex items-center justify-between border-b border-[#A7F3D0]/10 pb-3">
          <button
            type="button"
            onClick={() => speakKey('videosOpen', undefined, true)}
            className="inline-flex items-center gap-2 font-display text-2xl sm:text-3xl font-extrabold text-[#FAF9F3] cursor-pointer"
          >
            <span>CARAAWWAN BAHAN</span>
            <Volume2 className="w-5 h-5 text-[#F0C65C]" />
          </button>
          <span className="font-mono text-sm font-bold text-[#F0C65C] tabular-nums">{winners.length}</span>
        </div>

        {winners.length === 0 ? (
          <div className="card-caraa rounded-3xl p-12 text-center">
            <Trophy className="w-10 h-10 text-[#F0C65C]/65 mx-auto" />
          </div>
        ) : (
          <div className="space-y-5">
            {winners.map((w) => (
              <article
                key={w.id}
                className="card-caraa-gold rounded-3xl p-4 sm:p-5 space-y-4"
              >
                <WinnerVideoPlayer url={w.drawVideoUrl} title={w.competitionTitle} />
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => speakWinner(w)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') speakWinner(w);
                  }}
                  className="flex items-center justify-between gap-3 flex-wrap tabular-nums cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="digital-tile rounded-xl px-3 py-1.5 font-mono text-xl font-bold text-[#FBE28E]">
                      #{w.winningTicketNumber}
                    </div>
                    <div>
                      <div className="text-sm font-bold text-[#FAF9F3]">{w.winnerPublicName}</div>
                      <div className="font-mono text-[11px] text-[#8BA697]">{formatDateOm(w.drawDate)}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-lg font-extrabold text-[#34D399]">
                      {formatEtb(w.prizeAmount)}
                    </div>
                    {w.prizeLabel && <div className="text-[10px] text-[#F0C65C]">{w.prizeLabel}</div>}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-5 pb-24">
      <div className="flex items-center justify-between border-b border-[#A7F3D0]/10 pb-3">
        <button
          type="button"
          onClick={() => speakKey('historyOpen', undefined, true)}
          className="inline-flex items-center gap-2 font-display text-2xl sm:text-3xl font-extrabold text-[#FAF9F3] cursor-pointer"
        >
          <span>Seenaa</span>
          <Volume2 className="w-5 h-5 text-[#F0C65C]" />
        </button>
        <span className="font-mono text-sm font-bold text-[#F0C65C] tabular-nums">
          {winners.length || closedCompetitions.length}
        </span>
      </div>

      {closedCompetitions.length === 0 && winners.length === 0 ? (
        <div className="card-caraa rounded-3xl p-12 text-center">
          <Calendar className="w-9 h-9 text-[#F0C65C]/65 mx-auto" />
        </div>
      ) : (
        <div className="space-y-3">
          {(winners.length > 0 ? winners : closedCompetitions.map((c) => winnerByComp.get(c.id)).filter(Boolean)).map(
            (w) =>
              w ? (
                <div
                  key={w.id}
                  className="card-caraa rounded-2xl p-4 flex items-center justify-between gap-3 tabular-nums"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-base font-bold text-[#F0C65C] shrink-0">
                      #{w.winningTicketNumber}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#FAF9F3] truncate">{w.winnerPublicName}</div>
                      <div className="font-mono text-[10px] text-[#8BA697]">{formatDateOm(w.drawDate)}</div>
                    </div>
                  </div>
                  <div className="font-mono text-sm font-bold text-[#34D399] shrink-0">
                    {formatEtb(w.prizeAmount)}
                  </div>
                </div>
              ) : null
          )}
        </div>
      )}
    </section>
  );
}
