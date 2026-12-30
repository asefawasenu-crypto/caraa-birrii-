import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ImagePlus,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Ticket,
  Volume2,
  X,
} from 'lucide-react';
import { api, formatEtb } from '../lib/api';
import { hapticSuccess, hapticTap } from '../lib/telegram';
import { useVoiceGuide } from '../lib/voiceGuide';
import type {
  Competition,
  CustomerPrivate,
  PaymentAccounts,
  PaymentMethod,
  PublicTicket,
  ReceiptCheckInfo,
} from '../types';
import { CountdownDisplay } from './CountdownDisplay';

interface TicketPurchaseViewProps {
  competition: Competition | null;
  paymentAccounts: PaymentAccounts;
  customer: CustomerPrivate | null;
  customerToken: string | null;
  onRequireLogin: () => void;
  onRefreshData: () => Promise<void>;
}

const PAYMENT_METHODS: { id: PaymentMethod; label: string }[] = [
  { id: 'telebirr', label: 'Telebirr' },
  { id: 'bank_transfer', label: 'CBE Bank' },
];

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error("Suuraa dubbisuu hin dandeenye."));
    reader.readAsDataURL(file);
  });
}

export function TicketPurchaseView({
  competition,
  paymentAccounts,
  customer,
  customerToken,
  onRequireLogin,
  onRefreshData,
}: TicketPurchaseViewProps) {
  const { lang, speak, speakKey, ui } = useVoiceGuide();
  const [publicTickets, setPublicTickets] = useState<PublicTicket[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState<'all' | 'available' | 'taken'>('all');
  const [takenFilter, setTakenFilter] = useState<'all' | 'verified' | 'pending'>('all');
  const [inspectedTicket, setInspectedTicket] = useState<PublicTicket | null>(null);
  const [searchNum, setSearchNum] = useState('');
  const [showDate, setShowDate] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>('telebirr');
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const [receiptCheck, setReceiptCheck] = useState<ReceiptCheckInfo | null>(null);
  const [uploadingScreenshot, setUploadingScreenshot] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'telebirr' | 'cbe' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const paymentPanelRef = useRef<HTMLFormElement | null>(null);
  const gridPanelRef = useRef<HTMLDivElement | null>(null);
  const selectedRef = useRef<string[]>([]);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  const competitionId = competition?.id || null;

  const loadTickets = useCallback(
    async (silent = false) => {
      if (!competitionId) return;
      if (!silent) setLoading(true);
      try {
        const data = await api.getCompetitionDetail(competitionId);
        setPublicTickets(data.publicTickets);
        const takenSet = new Set(data.publicTickets.map((t) => t.ticketNumber));
        const currentSelected = selectedRef.current;
        const dropped = currentSelected.filter((num) => takenSet.has(num));
        if (dropped.length > 0) {
          setSelected((prev) => prev.filter((num) => !takenSet.has(num)));
          setError(
            `Lakkoofsi ${dropped.map((n) => `#${n}`).join(', ')} amma nama biraatiin qabameera. Maaloo lakkoofsa banaa biraa filadhaa.`
          );
        }
      } catch {
        // Quiet fallback
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [competitionId]
  );

  useEffect(() => {
    setSelected([]);
    setError(null);
    setSuccess(null);
    void loadTickets(false);
  }, [loadTickets]);

  // Quiet live auto-refresh so newly taken/approved tickets appear automatically for everyone
  useEffect(() => {
    if (!competitionId) return;
    const syncLive = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void loadTickets(true);
    };
    const interval = window.setInterval(syncLive, 10000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncLive();
    };
    window.addEventListener('focus', syncLive);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', syncLive);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [competitionId, loadTickets]);

  const ticketMap = useMemo(() => {
    const map = new Map<string, PublicTicket>();
    for (const t of publicTickets) {
      map.set(t.ticketNumber, t);
    }
    return map;
  }, [publicTickets]);

  const padWidth = useMemo(() => {
    if (!competition) return 3;
    return Math.max(3, String(competition.endNumber).length);
  }, [competition]);

  const allNumbers = useMemo(() => {
    if (!competition) return [];
    const list: string[] = [];
    for (let i = competition.startNumber; i <= competition.endNumber; i++) {
      list.push(String(i).padStart(padWidth, '0'));
    }
    return list;
  }, [competition, padWidth]);

  const filteredNumbers = useMemo(() => {
    const q = searchNum.trim().toLowerCase().replace(/^#/, '');
    return allNumbers.filter((num) => {
      const entry = ticketMap.get(num);
      if (q) {
        const matchesNum = num.includes(q);
        const matchesName = entry ? entry.publicName.toLowerCase().includes(q) : false;
        if (!matchesNum && !matchesName) return false;
      }
      if (filter === 'available') return !entry;
      if (filter === 'taken') return Boolean(entry);
      return true;
    });
  }, [allNumbers, ticketMap, filter, searchNum]);

  const takenTickets = useMemo(() => {
    return publicTickets
      .filter((t) => t.status === 'verified' || t.status === 'pending')
      .sort((a, b) => Number(a.ticketNumber) - Number(b.ticketNumber));
  }, [publicTickets]);

  const verifiedCount = useMemo(
    () => takenTickets.filter((t) => t.status === 'verified').length,
    [takenTickets]
  );
  const pendingCount = useMemo(
    () => takenTickets.filter((t) => t.status === 'pending').length,
    [takenTickets]
  );

  const visibleTakenTickets = useMemo(() => {
    const q = searchNum.trim().toLowerCase().replace(/^#/, '');
    return takenTickets.filter((t) => {
      if (takenFilter !== 'all' && t.status !== takenFilter) return false;
      if (q && !t.ticketNumber.includes(q) && !t.publicName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [takenTickets, takenFilter, searchNum]);

  if (!competition) {
    return <div className="py-20 text-center font-mono text-sm text-[#8BA697]">0</div>;
  }

  const copyAccount = async (key: 'telebirr' | 'cbe', value: string) => {
    hapticTap();
    speakKey(key === 'telebirr' ? 'copyTelebirr' : 'copyCbe');
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Quiet fallback
    }
  };

  const toggleTicket = (num: string) => {
    const existing = ticketMap.get(num);
    if (existing) {
      hapticTap();
      setInspectedTicket(existing);
      return;
    }
    if (!competition.isOpenForPurchase) return;
    hapticTap();
    setInspectedTicket(null);
    setError(null);
    setSuccess(null);

    if (selected.includes(num)) {
      const nextRemoved = selected.filter((x) => x !== num);
      setSelected(nextRemoved);
      if (lang === 'am') {
        speak(`ቁጥር ${num} ከምርጫዎ ተሰርዟል።`);
      } else if (lang === 'en') {
        speak(`Ticket number ${num} has been removed from your selection.`);
      } else {
        speakKey('ticketRemoved');
      }
      return;
    }

    if (selected.length >= 20) {
      setError('Max: 20');
      speak(
        lang === 'am'
          ? 'በአንድ ጊዜ ከሃያ ቲኬት በላይ መምረጥ አይቻልም።'
          : lang === 'en'
            ? 'You can select up to twenty tickets at one time.'
            : 'Yeroo tokkootti tikeetii digdama caalaa filachuu hin dandeessan.'
      );
      return;
    }

    const wasEmpty = selected.length === 0;
    const next = [...selected, num].sort((a, b) => Number(a) - Number(b));
    setSelected(next);
    if (wasEmpty) {
      window.setTimeout(() => {
        paymentPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
    const newTotal = next.length * competition.ticketPrice;
    if (receiptCheck && newTotal > receiptCheck.detectedAmount) {
      setScreenshotUrl(null);
      setScreenshotPreview(null);
      setReceiptCheck(null);
      const resetMsg =
        lang === 'am'
          ? `ጠቅላላ ክፍያዎ ${newTotal} ብር ሆኗል። ከዚህ በፊት የላኩት ደረሰኝ ${receiptCheck.detectedAmount} ብር ብቻ ስለሆነ እባክዎ የ ${newTotal} ብር ደረሰኝ ያስገቡ።`
          : lang === 'en'
            ? `Your new total is ${newTotal} Birr, which exceeds your uploaded receipt of ${receiptCheck.detectedAmount} Birr. Please upload a receipt for ${newTotal} Birr.`
            : `Waliigalli kaffaltii keessanii qarshii ${newTotal} ta'eera. Ragaan duraan ol-feetan qarshii ${receiptCheck.detectedAmount} qofa waan ta'eef, maaloo ragaa kaffaltii qarshii ${newTotal} ol-fe'aa.`;
      setError(resetMsg);
      speak(resetMsg, lang, true);
      return;
    }
    const acctName = paymentAccounts.telebirrName || 'Ashenafi Zeleke';
    if (lang === 'am') {
      speak(
        `ቁጥር ${num} መርጠዋል። ጠቅላላ ክፍያዎ ${newTotal} ብር ነው። አሁን ወደ ${acctName} አካውንት ልከው ስክሪንሾት ያስገቡ።`
      );
    } else if (lang === 'en') {
      speak(
        `You selected number ${num}. Your total is ${newTotal} Birr. Now send payment to ${acctName}, then upload your receipt screenshot.`
      );
    } else {
      speakKey('ticketSelectedFirst');
    }
  };

  const handleScreenshotSelected = async (file: File | undefined) => {
    if (!file) return;
    if (!customer || !customerToken) {
      onRequireLogin();
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('JPG, PNG, WEBP qofa');
      speakKey('errUploadScreenshot');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('Max: 8MB');
      return;
    }
    hapticTap();
    setError(null);
    setSuccess(null);
    setReceiptCheck(null);
    setUploadingScreenshot(true);
    const expectedTotal = selected.length * competition.ticketPrice;
    try {
      const dataUrl = await fileToDataUrl(file);
      setScreenshotPreview(dataUrl);
      const uploaded = await api.uploadPaymentScreenshot(
        customerToken,
        dataUrl,
        expectedTotal > 0 ? expectedTotal : undefined
      );
      setScreenshotUrl(uploaded.url);
      setReceiptCheck(uploaded.receiptCheck);
      hapticSuccess();
      const providerLabel = uploaded.receiptCheck.provider.toUpperCase();
      const amountNum = uploaded.receiptCheck.detectedAmount;
      if (lang === 'am') {
        speak(
          `የ ${providerLabel} ${amountNum} ብር ደረሰኝ ተረጋግጧል። አሁን ቁልፉን ተጭነው ይላኩ።`,
          lang,
          true
        );
      } else if (lang === 'en') {
        speak(
          `Your ${providerLabel} receipt of ${amountNum} Birr has been verified. Press submit to send your order.`,
          lang,
          true
        );
      } else {
        speakKey('screenshotUploaded', 'om', true);
      }
    } catch (err) {
      setScreenshotPreview(null);
      setScreenshotUrl(null);
      setReceiptCheck(null);
      const errMsg =
        err instanceof Error
          ? err.message
          : "Suuraan kun ragaa kaffaltii sirrii miti. Maaloo iskireenshutii Telebirr yookiin CBE sirrii ol-fe'aa.";
      setError(errMsg);
      speak(errMsg, lang, true);
    } finally {
      setUploadingScreenshot(false);
    }
  };

  const clearScreenshot = () => {
    hapticTap();
    setScreenshotUrl(null);
    setScreenshotPreview(null);
    setReceiptCheck(null);
    speakKey('screenshotRemoved');
  };

  const totalAmount = selected.length * competition.ticketPrice;

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    hapticTap();
    setError(null);
    setSuccess(null);

    if (!customer || !customerToken) {
      onRequireLogin();
      return;
    }
    if (selected.length === 0) {
      setError(ui.pickHint);
      speakKey('errSelectTicket');
      return;
    }
    if (!screenshotUrl) {
      setError(ui.screenshotLabel);
      speakKey('errUploadScreenshot');
      return;
    }

    setSubmitting(true);
    try {
      await api.purchaseTickets(customerToken, {
        competitionId: competition.id,
        ticketNumbers: selected,
        method,
        screenshotUrl,
      });
      hapticSuccess();
      speakKey('checkoutSuccess');
      setSuccess(`✓ ${selected.map((n) => `#${n}`).join(' ')}`);
      setSelected([]);
      setScreenshotUrl(null);
      setScreenshotPreview(null);
      setReceiptCheck(null);
      await Promise.all([loadTickets(), onRefreshData()]);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Irra deebii yaali';
      setError(errMsg);
      speak(errMsg, lang, true);
    } finally {
      setSubmitting(false);
    }
  };

  const toggleDate = () => {
    hapticTap();
    const next = !showDate;
    setShowDate(next);
    speakKey(next ? 'dateShown' : 'dateHidden');
  };

  const hasSelection = selected.length > 0;

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-4 pb-36 lg:pb-24">
      {/* Minimal Top Bar: Voice guide button + OPTIONAL hidden Date toggle */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            hapticTap();
            speakKey(hasSelection ? 'ticketSelectedFirst' : 'ticketsOpen', undefined, true);
          }}
          className="inline-flex items-center gap-2 text-left cursor-pointer"
        >
          <span className="w-8 h-8 rounded-xl digital-tile flex items-center justify-center text-[#F0C65C] shrink-0">
            <Volume2 className="w-4 h-4" />
          </span>
          <span className="text-sm sm:text-base font-extrabold text-[#FAF9F3]">
            {hasSelection ? selected.map((n) => `#${n}`).join(' ') : ui.pickHint}
          </span>
        </button>

        <button
          type="button"
          onClick={toggleDate}
          aria-expanded={showDate}
          className="min-h-[38px] px-3 rounded-xl card-caraa border-[#F0C65C]/25 text-xs font-bold text-[#C6D4CC] hover:text-[#FAF9F3] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Calendar className="w-3.5 h-3.5 text-[#F0C65C]" />
          <span>{showDate ? ui.hideDate : ui.dateToggle}</span>
          {showDate ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Collapsible Countdown & Date — HIDDEN by default on Page 2 */}
      {showDate && (
        <div className="card-caraa-gold rounded-2xl p-4">
          <CountdownDisplay
            openingDate={competition.openingDate}
            closingDate={competition.closingDate}
            drawDate={competition.drawDate}
            status={competition.status}
            compact
          />
        </div>
      )}

      {/* Confirmation Banner after successful submission */}
      {success && !hasSelection && (
        <div className="p-3.5 rounded-2xl bg-[#0B3D28]/75 border border-[#10B981]/50 text-xs sm:text-sm text-[#A7F3D0] text-center font-mono font-bold">
          {success} · {formatEtb(competition.ticketPrice)}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Clean Numbered Ticket Grid — moves below payment panel on mobile when a ticket is selected */}
        <div
          ref={gridPanelRef}
          className={`order-2 lg:order-1 scroll-mt-20 ${hasSelection ? 'lg:col-span-7' : 'lg:col-span-12'} card-caraa rounded-3xl p-4 sm:p-5 space-y-4 transition-all`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#05140D] rounded-xl border border-[#A7F3D0]/12">
              {[
                { id: 'all', label: `${ui.all} ${competition.totalTickets}` },
                { id: 'available', label: `${ui.open} ${competition.remainingTickets}` },
                { id: 'taken', label: `${ui.taken} ${competition.soldTickets + competition.pendingTickets}` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    hapticTap();
                    const next = tab.id as 'all' | 'available' | 'taken';
                    setFilter(next);
                    speakKey(
                      next === 'all' ? 'filterAll' : next === 'available' ? 'filterOpen' : 'filterTaken'
                    );
                  }}
                  className={`min-h-[36px] px-2.5 rounded-lg font-mono text-[11px] font-bold transition-all whitespace-nowrap cursor-pointer ${
                    filter === tab.id ? 'btn-gold' : 'text-[#C6D4CC]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-48">
                <Search className="w-3.5 h-3.5 text-[#8BA697] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchNum}
                  onChange={(e) => setSearchNum(e.target.value)}
                  onFocus={() => speakKey('searchTicket')}
                  placeholder="#001 ykn maqaa..."
                  aria-label="Lakkoofsa ykn maqaa barbaadi"
                  className="w-full min-h-[38px] pl-8 pr-3 rounded-xl bg-[#05140D] border border-[#A7F3D0]/15 text-xs sm:text-sm text-[#FAF9F3] placeholder-[#8BA697] focus:outline-none focus:border-[#F0C65C]"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  hapticTap();
                  void loadTickets();
                  void onRefreshData();
                }}
                aria-label="Haaromsi"
                title="Haaromsi"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-[#05140D] border border-[#A7F3D0]/15 text-[#F0C65C] hover:border-[#F0C65C]/60 inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Clear Status Legend so users instantly recognize open vs reserved vs approved */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] font-semibold px-1 tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-[#C6D4CC]">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#05140D] border border-[#A7F3D0]/35" />
              <span>Banaa ({competition.remainingTickets})</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#FBE28E]">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#F0C65C]" />
              <span>Filatame ({selected.length})</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#F0C65C]">
              <Clock className="w-3 h-3" />
              <span>Qabame ({pendingCount})</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#34D399]">
              <CheckCircle2 className="w-3 h-3" />
              <span>Mirkanaa&apos;e ({verifiedCount})</span>
            </span>
          </div>

          {/* Tapped Taken Ticket Detail Banner (especially helpful on mobile) */}
          {inspectedTicket && (
            <div
              className={`rounded-2xl px-3.5 py-2.5 border flex items-center justify-between gap-3 text-xs ${
                inspectedTicket.status === 'verified'
                  ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#FAF9F3]'
                  : 'bg-[#F0C65C]/14 border-[#F0C65C]/50 text-[#FAF9F3]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Lock
                  className={`w-4 h-4 shrink-0 ${
                    inspectedTicket.status === 'verified' ? 'text-[#34D399]' : 'text-[#F0C65C]'
                  }`}
                />
                <div className="min-w-0">
                  <div className="font-bold truncate">
                    <span className="font-mono text-[#FBE28E] mr-1.5">
                      #{inspectedTicket.ticketNumber}
                    </span>
                    <span>{inspectedTicket.publicName}</span>
                  </div>
                  <div
                    className={`text-[11px] font-semibold ${
                      inspectedTicket.status === 'verified' ? 'text-[#6EE7B7]' : 'text-[#FBE28E]'
                    }`}
                  >
                    {inspectedTicket.status === 'verified'
                      ? "Guca: Mirkanaa'e — kaffaltiin mirkanaa'eera, hin filatamu."
                      : 'Guca: Qabame — mirkaneessa eegaa jira, hin filatamu.'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectedTicket(null)}
                aria-label="Cufi"
                className="w-7 h-7 rounded-lg text-[#C6D4CC] hover:text-[#FAF9F3] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {loading ? (
            <div className="py-14 text-center font-mono text-xs text-[#8BA697]">...</div>
          ) : filteredNumbers.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#8BA697]">
              Lakkoofsi ykn maqaan barbaadame hin argamne.
            </div>
          ) : (
            <div
              className={`grid gap-2 max-h-[540px] overflow-y-auto pr-0.5 ${
                hasSelection
                  ? 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5'
                  : 'grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8'
              }`}
            >
              {filteredNumbers.map((num) => {
                const entry = ticketMap.get(num);
                const isSelected = selected.includes(num);
                const isVerified = entry?.status === 'verified';
                const isPending = entry?.status === 'pending';

                return (
                  <button
                    key={num}
                    type="button"
                    aria-disabled={Boolean(entry) || !competition.isOpenForPurchase}
                    onClick={() => toggleTicket(num)}
                    title={
                      entry
                        ? `#${num} · ${entry.publicName} · ${isVerified ? "Mirkanaa'e" : 'Qabame'}`
                        : `#${num} · Banaa`
                    }
                    className={`min-h-[78px] px-2 py-2 rounded-2xl border transition-all flex flex-col items-center justify-between text-center gap-1 overflow-hidden ${
                      isSelected
                        ? 'btn-gold border-[#FBE28E] scale-[1.02] cursor-pointer'
                        : isVerified
                          ? 'bg-[#10B981]/16 text-[#6EE7B7] border-[#10B981]/55 cursor-not-allowed'
                          : isPending
                            ? 'bg-[#F0C65C]/14 text-[#FBE28E] border-[#F0C65C]/55 cursor-not-allowed'
                            : 'bg-[#05140D] text-[#FAF9F3] border-[#A7F3D0]/16 hover:border-[#F0C65C]/80 cursor-pointer'
                    }`}
                  >
                    <div className="w-full flex items-center justify-center gap-1">
                      <span className="font-mono text-xs sm:text-sm font-extrabold tabular-nums leading-none">
                        #{num}
                      </span>
                      {isVerified && <CheckCircle2 className="w-3 h-3 text-[#34D399] shrink-0" />}
                      {isPending && <Clock className="w-3 h-3 text-[#F0C65C] shrink-0" />}
                      {isSelected && <Check className="w-3 h-3 shrink-0" />}
                    </div>

                    {entry ? (
                      <>
                        <span className="font-sans text-[11px] font-bold leading-tight text-[#FAF9F3] line-clamp-2 break-words w-full">
                          {entry.publicName}
                        </span>
                        <span
                          className={`font-sans text-[9px] font-extrabold leading-none px-1.5 py-0.5 rounded-md ${
                            isVerified
                              ? 'bg-[#10B981]/25 text-[#6EE7B7]'
                              : 'bg-[#F0C65C]/20 text-[#FBE28E]'
                          }`}
                        >
                          {isVerified ? "Mirkanaa'e" : 'Qabame'}
                        </span>
                      </>
                    ) : (
                      <span
                        className={`font-sans text-[10px] font-semibold leading-none ${
                          isSelected ? 'text-[#030F0A]/80' : 'text-[#8BA697]'
                        }`}
                      >
                        {isSelected ? 'Filatame' : 'Banaa'}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* REAL Payment Accounts & Screenshot Upload — FRONT & TOP on mobile when user picks a ticket */}
        {hasSelection && (
          <form
            ref={paymentPanelRef}
            onSubmit={handleCheckout}
            className="order-1 lg:order-2 scroll-mt-20 lg:col-span-5 card-caraa-gold digital-glow rounded-3xl p-4 sm:p-5 space-y-4 border-[#F0C65C]/65 lg:sticky lg:top-20"
          >
            {/* Top Header: Clear title + add more numbers + close */}
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#F0C65C]/20">
              <div className="text-xs font-extrabold tracking-wide text-[#FBE28E] uppercase">
                {lang === 'am' ? 'ክፍያ ያስገቡ' : lang === 'en' ? 'Payment & Receipt' : 'Kaffaltii Galchi'}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    hapticTap();
                    gridPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="min-h-[30px] px-2.5 rounded-lg bg-[#05140D] border border-[#F0C65C]/30 text-[10px] font-bold text-[#F0C65C] hover:border-[#F0C65C] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" />
                  <span>{lang === 'am' ? 'ተጨማሪ' : lang === 'en' ? 'Add more' : 'Dabali'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    hapticTap();
                    setSelected([]);
                    setError(null);
                  }}
                  aria-label="Haqi"
                  className="w-7 h-7 rounded-lg bg-[#05140D] border border-[#A7F3D0]/15 text-[#C6D4CC] hover:text-[#FAF9F3] inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Exact Selected Numbers & Real Calculated Total */}
            <div className="flex items-end justify-between border-b border-[#A7F3D0]/12 pb-3 tabular-nums">
              <div className="space-y-0.5 min-w-0">
                <div className="text-[11px] text-[#8BA697] font-mono">
                  {selected.length} × Birrii {competition.ticketPrice}
                </div>
                <div className="font-mono text-xs font-bold text-[#F0C65C] truncate max-w-[200px]">
                  {selected.map((n) => `#${n}`).join(' ')}
                </div>
              </div>
              <div className="font-mono text-2xl font-extrabold text-[#FBE28E] shrink-0">
                {formatEtb(totalAmount)}
              </div>
            </div>

            {/* Method Picker */}
            <div className="grid grid-cols-2 gap-1.5">
              {PAYMENT_METHODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    hapticTap();
                    setMethod(m.id);
                    speakKey(m.id === 'telebirr' ? 'methodTelebirr' : 'methodCbe');
                  }}
                  className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    method === m.id
                      ? 'bg-[#0F291E] border-[#F0C65C] text-[#FBE28E]'
                      : 'bg-[#05140D] border-[#A7F3D0]/12 text-[#C6D4CC]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Real Official Payment Accounts (Telebirr & CBE Bank — Ashenafi Zeleke) */}
            <div className="space-y-2 digital-tile rounded-2xl p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] text-[#8BA697] truncate">
                    Telebirr · <span className="text-[#F0C65C] font-semibold">{paymentAccounts.telebirrName}</span>
                  </div>
                  <div className="font-mono text-sm sm:text-base font-bold text-[#FAF9F3] tabular-nums select-all">
                    {paymentAccounts.telebirr}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void copyAccount('telebirr', paymentAccounts.telebirr)}
                  aria-label="Koppii Telebirr"
                  className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl border border-[#F0C65C]/35 text-[#F0C65C] hover:bg-[#0F291E] inline-flex items-center justify-center cursor-pointer"
                >
                  {copiedKey === 'telebirr' ? (
                    <Check className="w-4 h-4 text-[#34D399]" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#A7F3D0]/10">
                <div className="min-w-0">
                  <div className="text-[10px] text-[#8BA697] truncate">
                    CBE Bank · <span className="text-[#F0C65C] font-semibold">{paymentAccounts.cbeBankName}</span>
                  </div>
                  <div className="font-mono text-sm sm:text-base font-bold text-[#FAF9F3] tabular-nums select-all">
                    {paymentAccounts.cbeBank}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void copyAccount('cbe', paymentAccounts.cbeBank)}
                  aria-label="Koppii CBE"
                  className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl border border-[#F0C65C]/35 text-[#F0C65C] hover:bg-[#0F291E] inline-flex items-center justify-center cursor-pointer"
                >
                  {copiedKey === 'cbe' ? (
                    <Check className="w-4 h-4 text-[#34D399]" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Real Screenshot Upload ONLY */}
            {screenshotPreview ? (
              <div className="relative rounded-2xl overflow-hidden border border-[#F0C65C]/45 bg-[#05140D]">
                <img
                  src={screenshotPreview}
                  alt="Screenshot kaffaltii"
                  className="w-full max-h-52 object-contain bg-black/40"
                />
                <button
                  type="button"
                  onClick={clearScreenshot}
                  aria-label="Screenshot haqi"
                  className="absolute top-2 right-2 w-8 h-8 rounded-full bg-[#030F0A]/85 border border-[#F0C65C]/40 text-[#FAF9F3] flex items-center justify-center hover:bg-red-950/90 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
                <div className="px-3 py-2 bg-[#0B3D28]/85 text-[11px] font-semibold text-[#A7F3D0] flex items-center justify-between gap-2">
                  <div className="min-w-0 truncate">
                    {uploadingScreenshot ? (
                      <span>{lang === 'en' ? 'Checking receipt...' : lang === 'am' ? 'ደረሰኝ እየተረጋገጠ ነው...' : 'Ragaa ilaalaa jira...'}</span>
                    ) : receiptCheck ? (
                      <span className="font-mono">
                        ✓ {receiptCheck.provider.toUpperCase()} · Birrii {receiptCheck.detectedAmount}
                        {receiptCheck.detectedRef ? ` · ${receiptCheck.detectedRef}` : ''}
                      </span>
                    ) : (
                      <span>✓ Screenshot</span>
                    )}
                  </div>
                  <label className="text-[#FBE28E] underline cursor-pointer shrink-0">
                    {ui.change}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        void handleScreenshotSelected(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>
            ) : (
              <label
                onClick={() => speakKey('screenshotTap')}
                className="w-full min-h-[92px] rounded-2xl border-2 border-dashed border-[#F0C65C]/45 bg-[#05140D] hover:border-[#F0C65C] hover:bg-[#0A1E15] transition-all flex flex-col items-center justify-center gap-1.5 px-4 py-3 cursor-pointer"
              >
                <ImagePlus className="w-6 h-6 text-[#F0C65C]" />
                <span className="text-xs font-bold text-[#FAF9F3] text-center">
                  {uploadingScreenshot
                    ? lang === 'en'
                      ? 'Checking receipt...'
                      : lang === 'am'
                        ? 'ደረሰኝ እየተረጋገጠ ነው...'
                        : 'Ragaa ilaalaa jira...'
                    : ui.screenshotLabel}
                </span>
                <span className="font-mono text-[10px] text-[#8BA697]">JPG / PNG / WEBP</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  disabled={uploadingScreenshot}
                  onChange={(e) => {
                    void handleScreenshotSelected(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            )}

            {error && (
              <div className="p-2.5 rounded-xl bg-red-950/55 border border-red-500/40 text-xs text-red-200 text-center">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={
                submitting ||
                uploadingScreenshot ||
                !screenshotUrl ||
                !competition.isOpenForPurchase
              }
              className="w-full min-h-[52px] rounded-2xl btn-gold text-sm font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-45 active:scale-[0.98] transition-all cursor-pointer"
            >
              <Ticket className="w-4 h-4" />
              <span>{submitting ? '...' : `${ui.send} · ${formatEtb(totalAmount)}`}</span>
            </button>
          </form>
        )}
      </div>

      {/* Public Reserved & Approved Ticket List — clearly shows ticket #, holder name, and status */}
      {takenTickets.length > 0 && (
        <div className="card-caraa rounded-3xl p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#F0C65C]" />
              <h2 className="font-display text-sm sm:text-base font-extrabold text-[#FAF9F3]">
                Lakkoofsota Qabaman ({takenTickets.length})
              </h2>
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#05140D] rounded-xl border border-[#A7F3D0]/12">
              {[
                { id: 'all' as const, label: `Hunda ${takenTickets.length}` },
                { id: 'verified' as const, label: `Mirkanaa'e ${verifiedCount}` },
                { id: 'pending' as const, label: `Qabame ${pendingCount}` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    hapticTap();
                    setTakenFilter(t.id);
                  }}
                  className={`min-h-[32px] px-2.5 rounded-lg text-[10px] sm:text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    takenFilter === t.id ? 'bg-[#F0C65C] text-[#030F0A]' : 'text-[#C6D4CC]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {visibleTakenTickets.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#8BA697]">
              Ramaddii kana keessatti lakkoofsi qabame hin jiru.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-separate border-spacing-y-1.5 text-xs">
                <thead>
                  <tr className="text-[10px] uppercase tracking-wider text-[#8BA697]">
                    <th className="px-3 py-1 font-semibold">Lakkoofsa</th>
                    <th className="px-3 py-1 font-semibold">Maqaa</th>
                    <th className="px-3 py-1 font-semibold text-right">Guca / Haala</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleTakenTickets.map((t) => {
                    const isVerified = t.status === 'verified';
                    return (
                      <tr
                        key={t.ticketNumber}
                        className={isVerified ? 'bg-[#10B981]/12' : 'bg-[#F0C65C]/10'}
                      >
                        <td
                          className={`px-3 py-2.5 rounded-l-xl font-mono font-extrabold tabular-nums border-y border-l ${
                            isVerified
                              ? 'text-[#6EE7B7] border-[#10B981]/35'
                              : 'text-[#FBE28E] border-[#F0C65C]/35'
                          }`}
                        >
                          #{t.ticketNumber}
                        </td>
                        <td
                          className={`px-3 py-2.5 font-semibold text-[#FAF9F3] border-y ${
                            isVerified ? 'border-[#10B981]/35' : 'border-[#F0C65C]/35'
                          }`}
                        >
                          {t.publicName}
                        </td>
                        <td
                          className={`px-3 py-2.5 rounded-r-xl text-right border-y border-r whitespace-nowrap ${
                            isVerified ? 'border-[#10B981]/35' : 'border-[#F0C65C]/35'
                          }`}
                        >
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                              isVerified
                                ? 'bg-[#10B981]/25 text-[#6EE7B7]'
                                : 'bg-[#F0C65C]/20 text-[#FBE28E]'
                            }`}
                          >
                            {isVerified ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <Clock className="w-3 h-3" />
                            )}
                            <span>{isVerified ? "Mirkanaa'e" : 'Qabame'}</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      {/* Quick Mobile Jump Bar to Payment Panel (when scrolling down to pick more tickets) */}
      {hasSelection && (
        <div className="lg:hidden fixed bottom-[64px] inset-x-3 z-30">
          <button
            type="button"
            onClick={() => {
              hapticTap();
              paymentPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="w-full min-h-[48px] px-4 rounded-2xl btn-gold border border-[#FFF0B3]/60 shadow-[0_14px_30px_-8px_rgba(0,0,0,0.85)] flex items-center justify-between gap-3 text-xs font-extrabold cursor-pointer"
          >
            <span className="font-mono truncate tabular-nums">
              {selected.map((n) => `#${n}`).join(' ')} · {formatEtb(totalAmount)}
            </span>
            <span className="inline-flex items-center gap-1 shrink-0">
              <span>{lang === 'am' ? 'ክፍያ' : lang === 'en' ? 'Pay' : 'Kaffaltii'}</span>
              <ArrowUp className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
      )}
    </section>
  );
}
