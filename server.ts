import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  AdminAccount,
  AdminRole,
  AdminSessionInfo,
  AuditLog,
  Competition,
  CompetitionStatus,
  PaymentAccounts,
  PaymentMethod,
  PaymentRecord,
  PrizeTier,
  TicketRecord,
  TicketStatus,
  WinnerAnnouncement,
} from './src/types';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = process.env.DATA_DIR?.trim()
  ? path.resolve(process.env.DATA_DIR.trim())
  : path.resolve(__dirname, 'data');
const DB_FILE = process.env.DB_FILE?.trim()
  ? path.resolve(process.env.DB_FILE.trim())
  : path.join(DATA_DIR, 'caraa-birrii.json');
const UPLOADS_DIR = process.env.UPLOADS_DIR?.trim()
  ? path.resolve(process.env.UPLOADS_DIR.trim())
  : process.env.DATA_DIR?.trim()
    ? path.join(DATA_DIR, 'uploads')
    : path.resolve(__dirname, 'public', 'uploads');
const TTS_CACHE_DIR = path.join(DATA_DIR, 'tts-cache');

// Shared server-side Gemini client for fast live-context voice assistant answers
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for Gemini 3.8 TTS (audio generation requires v1beta)
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const inFlightTts = new Map<string, Promise<Buffer>>();
const ttsRateBuckets = new Map<string, { count: number; resetAt: number }>();
let ttsCooldownUntil = 0;

function parseRetryMs(err: unknown): number {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  // Match e.g. "retry in 21h32m27s", "retry in 5m10s", or "retry in 45s"
  const match = msg.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i);
  if (match && (match[1] || match[2] || match[3])) {
    const h = Number(match[1] || 0);
    const m = Number(match[2] || 0);
    const s = Number(match[3] || 0);
    const totalMs = (h * 3600 + m * 60 + s) * 1000;
    if (totalMs > 0) return Math.min(totalMs, 24 * 3600_000);
  }
  return 60 * 60_000;
}

function isRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const status = (err as { status?: number; statusCode?: number } | null)?.status ??
    (err as { statusCode?: number } | null)?.statusCode;
  return status === 429 || /429|rate limit|too_many_requests|resource_exhausted/i.test(msg);
}

function checkTtsRateLimit(ip: string): boolean {
  const now = Date.now();
  const bucket = ttsRateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    ttsRateBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= 60) return false;
  bucket.count += 1;
  return true;
}

const TTS_STYLE_BY_LANG: Record<'om' | 'am' | 'en', string> = {
  om: 'Speak VERY SLOWLY, calmly, and with studio-grade clarity at a relaxed teaching pace (around 105 to 115 words per minute) with a clear half-second pause at every period and a short breath at every comma. Use ONLY a deep, warm, resonant, loud, mature adult male baritone voice — NEVER female, soft, whispered, robotic, or rushed. Pronounce pure standard Qubee Afaan Oromo accurately word by word: sustain long double vowels (aa, ee, ii, oo, uu) clearly, articulate dh, ny, ch, ph, sh, q, x, and glottal stops distinctly, and finish every single word cleanly.',
  am: 'Speak VERY SLOWLY, calmly, and with studio-grade clarity at a relaxed teaching pace (around 105 to 115 words per minute) with clear pauses at every period and comma. Use ONLY a deep, warm, resonant, loud, mature adult male baritone voice — NEVER female, soft, whispered, or rushed. Pronounce pure Amharic (አማርኛ) crisply word by word.',
  en: 'Speak VERY SLOWLY, calmly, and with studio-grade clarity at a relaxed teaching pace (around 105 to 115 words per minute) with clear pauses at every period and comma. Use ONLY a deep, warm, resonant, loud, mature adult male baritone voice — NEVER female, soft, whispered, or rushed. Pronounce every English word crisply from start to finish.',
};

const LEGACY_WHITE_BIRR_IMAGE =
  '/assets/aistudio/7s_fzqwHASNooEGfOYxgtaUb-paIVT-onqN-T7qfBnEJQC_JVjFPenIqv4ebp9pVG9-zdimNn_E8zr5xzZnyIr69UP3SWcHvXGuLuBHwu7AuPzOfRKb1-sTZ45we4lqZa2IuqoAAlCDzNGDQJQNZHcmoZLvZ33T-weHPsaFQCRrL29nxnXK4IZiN2hqSKtMt_b27810d1.jpeg';
const DEFAULT_PRIZE_IMAGE = '/assets/birr-hero-dark.jpg';

const DEFAULT_PAYMENT_ACCOUNTS: PaymentAccounts = {
  telebirr: '0910030367',
  telebirrName: 'Ashenafi Zeleke',
  cbeBank: '1000709048191',
  cbeBankName: 'Ashenafi Zeleke',
};

const DEFAULT_PRIZE_TIERS: PrizeTier[] = [
  { rank: 1, label: 'Badhaasa 1ffaa (Guddaa)', amount: 10000 },
  { rank: 2, label: 'Badhaasa 2ffaa', amount: 1000 },
  { rank: 3, label: 'Badhaasa 3ffaa', amount: 200 },
];

// Signing secret from environment, or persisted privately on disk so returning Mini App sessions survive restarts
function loadOrCreateSessionSecret(): string {
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv) return fromEnv;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const secretFile = path.join(DATA_DIR, '.session-secret');
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf-8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET = loadOrCreateSessionSecret();

function sanitizeHttpsUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500 || !/^https:\/\//i.test(trimmed)) return undefined;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

function verifyTelegramInitData(initData: string): {
  id: string;
  username?: string;
  photoUrl?: string;
} | null {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken || !initData) return null;
  try {
    const params = new URLSearchParams(initData);
    const receivedHash = params.get('hash');
    if (!receivedHash) return null;
    params.delete('hash');
    const dataCheckString = Array.from(params.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');
    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
    const a = Buffer.from(receivedHash, 'hex');
    const b = Buffer.from(computedHash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    // Reject stale initData older than 24 hours to prevent replay attacks
    const authDateSec = Number(params.get('auth_date') || '0');
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(authDateSec) || authDateSec <= 0 || Math.abs(nowSec - authDateSec) > 86400) {
      return null;
    }
    const rawUser = params.get('user');
    if (!rawUser) return null;
    const user = JSON.parse(rawUser) as { id?: number | string; username?: string; photo_url?: string };
    if (!user?.id) return null;
    return {
      id: String(user.id),
      username: typeof user.username === 'string' && user.username.trim() ? user.username.trim().slice(0, 64) : undefined,
      photoUrl: sanitizeHttpsUrl(user.photo_url),
    };
  } catch {
    return null;
  }
}

interface StoredCustomer {
  id: string;
  fullName: string;
  publicDisplayName: string;
  phone: string;
  phoneVerified: boolean;
  telegramUserId?: string;
  telegramUsername?: string;
  avatarUrl?: string;
  passwordHash: string;
  createdAt: string;
}

interface StoredAdmin {
  id: string;
  username: string;
  fullName: string;
  role: AdminRole;
  passwordHash: string;
  active: boolean;
  createdAt: string;
  createdBy: string;
  lastLoginAt?: string;
}

interface StoredOtp {
  phone: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
}

interface StoredWinner {
  id: string;
  competitionId: string;
  competitionTitle: string;
  winningTicketNumber: string;
  ticketId: string;
  winnerPublicName: string;
  winnerFullName: string;
  winnerPhone: string;
  prizeAmount: number;
  prizeRank?: 1 | 2 | 3;
  prizeLabel?: string;
  drawDate: string;
  drawVideoUrl: string;
  status: 'published' | 'corrected';
  publishedAt: string;
  revision: number;
  correctionReason?: string;
}

interface StoredCompetition {
  id: string;
  title: string;
  description: string;
  prizeAmount: number;
  prizeTiers: PrizeTier[];
  currency: 'ETB';
  prizeImageUrl: string;
  ticketPrice: number;
  startNumber: number;
  endNumber: number;
  totalTickets: number;
  openingDate: string;
  closingDate: string;
  drawDate: string;
  status: CompetitionStatus;
  createdAt: string;
  updatedAt: string;
}

interface StoredNotification {
  id: string;
  customerId: string;
  type: 'payment_approved' | 'payment_rejected' | 'winner';
  title: string;
  message: string;
  smsText: string;
  ticketNumbers: string[];
  amount?: number;
  read: boolean;
  createdAt: string;
}

interface DatabaseSchema {
  adminPasswordHash: string | null;
  ownerFullName: string;
  maxTicketLimit: number;
  paymentAccounts: PaymentAccounts;
  admins: StoredAdmin[];
  competitions: StoredCompetition[];
  customers: StoredCustomer[];
  tickets: TicketRecord[];
  payments: PaymentRecord[];
  winners: StoredWinner[];
  auditLogs: AuditLog[];
  notifications: StoredNotification[];
  otps: Record<string, StoredOtp>;
}

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function createInitialDb(): DatabaseSchema {
  const now = new Date();
  const opening = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const closing = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const draw = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000).toISOString();

  return {
    adminPasswordHash: null,
    ownerFullName: 'Abbaa Sirnaa (SUPER ADMIN)',
    maxTicketLimit: 200,
    paymentAccounts: { ...DEFAULT_PAYMENT_ACCOUNTS },
    admins: [],
    competitions: [
      {
        id: 'comp-birrii-500k',
        title: 'CARAA BIRRII — Badhaasa Guddaa Marsaa 1ffaa',
        description:
          'Dorgommii badhaasa Birrii Itoophiyaa sadarkaa sadii qabu. Tikeetii 001 hanga 100 keessaa lakkoofsa kee filadhu. Filannoon mo\'ataa qaamaan uummata duratti taasifamee viidiyoo guutuu isaan waltajjii CARAAWWAN BAHAN irratti beeksifama.',
        prizeAmount: 10000,
        prizeTiers: DEFAULT_PRIZE_TIERS.map((t) => ({ ...t })),
        currency: 'ETB',
        prizeImageUrl: DEFAULT_PRIZE_IMAGE,
        ticketPrice: 200,
        startNumber: 1,
        endNumber: 100,
        totalTickets: 100,
        openingDate: opening,
        closingDate: closing,
        drawDate: draw,
        status: 'open',
        createdAt: opening,
        updatedAt: opening,
      },
    ],
    customers: [],
    tickets: [],
    payments: [],
    winners: [],
    auditLogs: [
      {
        id: `log-${crypto.randomUUID().slice(0, 8)}`,
        action: 'SYSTEM_READY',
        actor: 'system',
        actorName: 'System',
        actorRole: 'system',
        targetType: 'competition',
        targetId: 'comp-birrii-500k',
        summary: 'Dorgommii CARAA BIRRII Marsaa 1ffaa (Tikeetii 001–100, sadarkaa badhaasaa 3) qophaa\'ee banameera.',
        createdAt: now.toISOString(),
      },
    ],
    notifications: [],
    otps: {},
  };
}

function normalizeCompetition(raw: Partial<StoredCompetition> & { id: string; title: string }): StoredCompetition {
  const startNumber = Number.isInteger(raw.startNumber) && (raw.startNumber as number) >= 1 ? (raw.startNumber as number) : 1;
  const fallbackTotal =
    Number.isInteger(raw.totalTickets) && (raw.totalTickets as number) >= 1 ? (raw.totalTickets as number) : 100;
  const endNumber =
    Number.isInteger(raw.endNumber) && (raw.endNumber as number) >= startNumber
      ? (raw.endNumber as number)
      : startNumber + fallbackTotal - 1;
  const totalTickets = endNumber - startNumber + 1;
  const prizeAmount = Number.isFinite(raw.prizeAmount) && (raw.prizeAmount as number) > 0 ? (raw.prizeAmount as number) : 10000;
  const prizeTiers: PrizeTier[] =
    Array.isArray(raw.prizeTiers) && raw.prizeTiers.length === 3
      ? raw.prizeTiers.map((t, idx) => ({
          rank: (idx + 1) as 1 | 2 | 3,
          label: typeof t.label === 'string' && t.label.trim() ? t.label.trim() : `Badhaasa ${idx + 1}ffaa`,
          amount: Number.isFinite(Number(t.amount)) && Number(t.amount) >= 0 ? Number(t.amount) : 0,
        }))
      : [
          { rank: 1, label: 'Badhaasa 1ffaa (Guddaa)', amount: prizeAmount },
          { rank: 2, label: 'Badhaasa 2ffaa', amount: Math.round(prizeAmount * 0.2) },
          { rank: 3, label: 'Badhaasa 3ffaa', amount: Math.round(prizeAmount * 0.1) },
        ];

  return {
    id: raw.id,
    title: raw.title,
    description: typeof raw.description === 'string' ? raw.description : '',
    prizeAmount: prizeTiers[0].amount || prizeAmount,
    prizeTiers,
    currency: 'ETB',
    prizeImageUrl:
      typeof raw.prizeImageUrl === 'string' && raw.prizeImageUrl && raw.prizeImageUrl !== LEGACY_WHITE_BIRR_IMAGE
        ? raw.prizeImageUrl
        : DEFAULT_PRIZE_IMAGE,
    ticketPrice: Number.isFinite(raw.ticketPrice) && (raw.ticketPrice as number) > 0 ? (raw.ticketPrice as number) : 200,
    startNumber,
    endNumber,
    totalTickets,
    openingDate: typeof raw.openingDate === 'string' ? raw.openingDate : new Date().toISOString(),
    closingDate: typeof raw.closingDate === 'string' ? raw.closingDate : new Date().toISOString(),
    drawDate: typeof raw.drawDate === 'string' ? raw.drawDate : new Date().toISOString(),
    status: raw.status || 'open',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  };
}

function loadDb(): DatabaseSchema {
  ensureDirs();
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDb();
    saveDb(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
    const rawComps = Array.isArray(parsed.competitions) ? parsed.competitions : [];
    const maxTicketLimit =
      Number.isInteger(parsed.maxTicketLimit) && (parsed.maxTicketLimit as number) >= 100
        ? (parsed.maxTicketLimit as number)
        : 200;
    const paymentAccounts: PaymentAccounts = {
      telebirr: parsed.paymentAccounts?.telebirr?.trim() || DEFAULT_PAYMENT_ACCOUNTS.telebirr,
      telebirrName: parsed.paymentAccounts?.telebirrName?.trim() || DEFAULT_PAYMENT_ACCOUNTS.telebirrName,
      cbeBank: parsed.paymentAccounts?.cbeBank?.trim() || DEFAULT_PAYMENT_ACCOUNTS.cbeBank,
      cbeBankName: parsed.paymentAccounts?.cbeBankName?.trim() || DEFAULT_PAYMENT_ACCOUNTS.cbeBankName,
    };

    return {
      adminPasswordHash: typeof parsed.adminPasswordHash === 'string' ? parsed.adminPasswordHash : null,
      ownerFullName:
        typeof parsed.ownerFullName === 'string' && parsed.ownerFullName.trim()
          ? parsed.ownerFullName.trim()
          : 'Abbaa Sirnaa (SUPER ADMIN)',
      maxTicketLimit,
      paymentAccounts,
      admins: Array.isArray(parsed.admins) ? parsed.admins : [],
      competitions: rawComps.map((c) => normalizeCompetition(c)),
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      winners: Array.isArray(parsed.winners) ? parsed.winners : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      otps: parsed.otps && typeof parsed.otps === 'object' ? parsed.otps : {},
    };
  } catch {
    const fallback = createInitialDb();
    saveDb(fallback);
    return fallback;
  }
}

function saveDb(db: DatabaseSchema) {
  ensureDirs();
  const tempPath = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tempPath, DB_FILE);
}

// --- Security Helpers ---

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function hashSha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function safeEqualString(a: string, b: string): boolean {
  const aHash = crypto.createHash('sha256').update(a).digest();
  const bHash = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(aHash, bHash);
}

interface TokenPayload {
  sub: string;
  role: 'customer' | 'admin' | 'otp_verified';
  adminRole?: AdminRole;
  username?: string;
  fullName?: string;
  phone?: string;
  exp: number;
}

function signToken(payload: Omit<TokenPayload, 'exp'>, ttlSeconds: number): string {
  const full: TokenPayload = { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds };
  const body = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  if (!safeEqualString(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8')) as TokenPayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function normalizeEthiopianPhone(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-()]/g, '');
  if (/^\+251[79]\d{8}$/.test(cleaned)) return cleaned;
  if (/^251[79]\d{8}$/.test(cleaned)) return `+${cleaned}`;
  if (/^0[79]\d{8}$/.test(cleaned)) return `+251${cleaned.slice(1)}`;
  if (/^[79]\d{8}$/.test(cleaned)) return `+251${cleaned}`;
  return null;
}

function maskPublicName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Hirmaataa';
  if (parts.length === 1) return parts[0].slice(0, 20);
  const first = parts[0];
  const lastInitial = parts[parts.length - 1][0]?.toUpperCase() || '';
  return `${first} ${lastInitial}.`;
}

function getTicketPadWidth(endNumber: number): number {
  return Math.max(3, String(endNumber).length);
}

function formatTicketNum(n: number, endNumber: number): string {
  return String(n).padStart(getTicketPadWidth(endNumber), '0');
}

function sanitizeTicketNumber(raw: string, startNumber: number, endNumber: number): string | null {
  const digits = raw.trim().replace(/^#/, '');
  if (!/^\d+$/.test(digits)) return null;
  const num = Number.parseInt(digits, 10);
  if (!Number.isInteger(num) || num < startNumber || num > endNumber) return null;
  return formatTicketNum(num, endNumber);
}

function isValidAdminRole(value: unknown): value is AdminRole {
  return value === 'SUPER_ADMIN' || value === 'ADMIN' || value === 'PAYMENT_ADMIN' || value === 'VIDEO_ADMIN';
}

function isSafeUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/assets/') || url.startsWith('/uploads/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function computeCompetitionView(comp: StoredCompetition, tickets: TicketRecord[]): Competition {
  const totalTickets = comp.endNumber - comp.startNumber + 1;
  const compTickets = tickets.filter((t) => t.competitionId === comp.id);
  const soldTickets = compTickets.filter((t) => t.status === 'verified').length;
  const pendingTickets = compTickets.filter((t) => t.status === 'pending').length;
  const remainingTickets = Math.max(0, totalTickets - soldTickets - pendingTickets);
  const percentSold = totalTickets > 0 ? Number(((soldTickets / totalTickets) * 100).toFixed(1)) : 0;
  const percentRemaining = totalTickets > 0 ? Number(((remainingTickets / totalTickets) * 100).toFixed(1)) : 0;

  const now = Date.now();
  const openMs = Date.parse(comp.openingDate);
  const closeMs = Date.parse(comp.closingDate);
  const withinWindow = !Number.isNaN(openMs) && !Number.isNaN(closeMs) && now >= openMs && now < closeMs;
  const isOpenForPurchase = comp.status === 'open' && withinWindow && remainingTickets > 0;

  return {
    ...comp,
    totalTickets,
    soldTickets,
    pendingTickets,
    remainingTickets,
    percentSold,
    percentRemaining,
    isOpenForPurchase,
  };
}

function sanitizePrizeTiers(raw: unknown, fallbackPrizeAmount: number): PrizeTier[] {
  if (Array.isArray(raw) && raw.length >= 1) {
    const tiers: PrizeTier[] = [1, 2, 3].map((rank) => {
      const found = raw.find((item) => item && typeof item === 'object' && Number((item as PrizeTier).rank) === rank) as
        | Partial<PrizeTier>
        | undefined;
      const defaultAmt =
        rank === 1 ? fallbackPrizeAmount : rank === 2 ? Math.round(fallbackPrizeAmount * 0.2) : Math.round(fallbackPrizeAmount * 0.1);
      const amt = found?.amount !== undefined ? Number(found.amount) : defaultAmt;
      const lbl =
        typeof found?.label === 'string' && found.label.trim()
          ? found.label.trim().slice(0, 80)
          : rank === 1
            ? 'Badhaasa 1ffaa (Guddaa)'
            : `Badhaasa ${rank}ffaa`;
      return {
        rank: rank as 1 | 2 | 3,
        label: lbl,
        amount: Number.isFinite(amt) && amt >= 0 ? amt : defaultAmt,
      };
    });
    return tiers;
  }
  return [
    { rank: 1, label: 'Badhaasa 1ffaa (Guddaa)', amount: fallbackPrizeAmount },
    { rank: 2, label: 'Badhaasa 2ffaa', amount: Math.round(fallbackPrizeAmount * 0.2) },
    { rank: 3, label: 'Badhaasa 3ffaa', amount: Math.round(fallbackPrizeAmount * 0.1) },
  ];
}

function addAuditLog(
  db: DatabaseSchema,
  entry: {
    action: string;
    actor: string;
    actorName?: string;
    actorRole?: AdminRole | 'customer' | 'system';
    targetType: string;
    targetId: string;
    summary: string;
    previousSnapshot?: Record<string, unknown>;
  }
) {
  db.auditLogs.unshift({
    id: `log-${crypto.randomUUID().slice(0, 12)}`,
    ...entry,
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 800) {
    db.auditLogs = db.auditLogs.slice(0, 800);
  }
}

function toAdminAccountView(a: StoredAdmin): AdminAccount {
  return {
    id: a.id,
    username: a.username,
    fullName: a.fullName,
    role: a.role,
    active: a.active,
    createdAt: a.createdAt,
    createdBy: a.createdBy,
    lastLoginAt: a.lastLoginAt,
  };
}

// --- Express Auth Middlewares ---

interface AuthRequest extends Request {
  customer?: StoredCustomer;
  adminSession?: AdminSessionInfo;
}

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function requireCustomer(req: AuthRequest, res: Response, next: NextFunction) {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'Maaloo dura seeni (Authentication barbaachisa).' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'customer') {
    res.status(401).json({ error: 'Seensi kee xumurameera. Irra deebiin seeni.' });
    return;
  }
  const db = loadDb();
  const customer = db.customers.find((c) => c.id === payload.sub);
  if (!customer) {
    res.status(401).json({ error: 'Herregni kun hin argamne.' });
    return;
  }
  req.customer = customer;
  next();
}

function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'Hayyama bulchaa barbaachisa.' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'admin') {
    res.status(403).json({ error: 'Kutaan kun bulchaa hayyamame qofaaf banaadha.' });
    return;
  }

  const db = loadDb();
  // Owner session (env or claimed)
  if (payload.sub === 'admin-env' || payload.sub === 'admin-owner') {
    req.adminSession = {
      id: payload.sub,
      username: 'owner',
      fullName: db.ownerFullName,
      role: 'SUPER_ADMIN',
    };
    next();
    return;
  }

  // Secondary admin account — always verify active status & current role from DB!
  const stored = db.admins.find((a) => a.id === payload.sub);
  if (!stored) {
    res.status(401).json({ error: 'Herregni bulchaa kun haqameera.' });
    return;
  }
  if (!stored.active) {
    res.status(403).json({ error: 'Herregni bulchaa keetii yeroof dhaabameera (Deactivated).' });
    return;
  }
  req.adminSession = {
    id: stored.id,
    username: stored.username,
    fullName: stored.fullName,
    role: stored.role,
  };
  next();
}

function requireAdminRoles(allowed: AdminRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    requireAdmin(req, res, () => {
      const session = req.adminSession;
      if (!session || !allowed.includes(session.role)) {
        res.status(403).json({
          error: `Gaheen keessan (${session?.role || 'NONE'}) tarkaanfii kanaaf hayyama hin qabu.`,
        });
        return;
      }
      next();
    });
  };
}

async function sendLiveSmsMessage(phone: string, message: string): Promise<boolean> {
  const token = process.env.AFROMESSAGE_TOKEN?.trim();
  if (!token || !phone) return false;
  const sender = process.env.SMS_SENDER_NAME?.trim() || 'CARAA BIRRII';

  try {
    const endpoint = new URL('https://api.afromessage.com/api/send');
    endpoint.searchParams.set('to', phone);
    endpoint.searchParams.set('message', message);
    endpoint.searchParams.set('sender', sender);
    const resp = await fetch(endpoint.toString(), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });
    return resp.ok;
  } catch {
    return false;
  }
}

async function sendLiveSmsOtp(phone: string, code: string): Promise<boolean> {
  const message = `CARAA BIRRII koodiin mirkaneessa keessan: ${code}. Daqiiqaa 5 keessatti fayyadamaa. Namoota birootti hin qoodinaa.`;
  return sendLiveSmsMessage(phone, message);
}

function buildSmsLink(phone: string, text: string): string {
  const cleanPhone = phone.replace(/[^\d+]/g, '');
  return `sms:${cleanPhone}?body=${encodeURIComponent(text)}`;
}

async function startServer() {
  ensureDirs();
  loadDb();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '50mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '7d' }));

  // --- PUBLIC ROUTES (strictly zero phone numbers, emails, or passwords) ---

  app.get('/api/public/overview', (_req, res) => {
    const db = loadDb();
    const competitions = db.competitions.map((c) => computeCompetitionView(c, db.tickets));
    const winners: WinnerAnnouncement[] = db.winners.map((w) => ({
      id: w.id,
      competitionId: w.competitionId,
      competitionTitle: w.competitionTitle,
      winningTicketNumber: w.winningTicketNumber,
      winnerPublicName: w.winnerPublicName,
      prizeAmount: w.prizeAmount,
      prizeRank: w.prizeRank,
      prizeLabel: w.prizeLabel,
      drawDate: w.drawDate,
      drawVideoUrl: w.drawVideoUrl,
      status: w.status,
      publishedAt: w.publishedAt,
      revision: w.revision,
      correctionReason: w.correctionReason,
    }));
    const publicAuditLogs = db.auditLogs
      .filter((l) =>
        ['WINNER_PUBLISHED', 'WINNER_CORRECTED', 'COMPETITION_CREATED', 'COMPETITION_CLOSED', 'TICKET_RANGE_UPDATED'].includes(
          l.action
        )
      )
      .slice(0, 25)
      .map((l) => ({
        id: l.id,
        action: l.action,
        targetId: l.targetId,
        summary: l.summary,
        createdAt: l.createdAt,
      }));

    res.json({
      competitions,
      winners,
      paymentAccounts: db.paymentAccounts,
      publicAuditLogs,
    });
  });

  app.get('/api/public/competitions/:id', (req, res) => {
    const db = loadDb();
    const comp = db.competitions.find((c) => c.id === req.params.id);
    if (!comp) {
      res.status(404).json({ error: 'Dorgommiin kun hin argamne.' });
      return;
    }
    const competition = computeCompetitionView(comp, db.tickets);
    const publicTickets = db.tickets
      .filter((t) => t.competitionId === comp.id && t.status !== 'cancelled')
      .map((t) => ({
        ticketNumber: t.ticketNumber,
        competitionId: t.competitionId,
        publicName: t.customerPublicName,
        status: t.status,
        updatedAt: t.updatedAt,
      }));

    res.json({ competition, publicTickets });
  });

  app.get('/api/public/winners', (_req, res) => {
    const db = loadDb();
    const winners: WinnerAnnouncement[] = db.winners.map((w) => ({
      id: w.id,
      competitionId: w.competitionId,
      competitionTitle: w.competitionTitle,
      winningTicketNumber: w.winningTicketNumber,
      winnerPublicName: w.winnerPublicName,
      prizeAmount: w.prizeAmount,
      prizeRank: w.prizeRank,
      prizeLabel: w.prizeLabel,
      drawDate: w.drawDate,
      drawVideoUrl: w.drawVideoUrl,
      status: w.status,
      publishedAt: w.publishedAt,
      revision: w.revision,
      correctionReason: w.correctionReason,
    }));
    res.json({ winners });
  });

  // --- CUSTOMER OTP, REGISTRATION & LOGIN ---

  app.post('/api/auth/request-otp', async (req, res) => {
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const phone = normalizeEthiopianPhone(rawPhone);
    if (!phone) {
      res.status(400).json({ error: 'Lakkoofsa bilbila Itoophiyaa sirrii galchi (fak. 0912345678 ykn +251912345678).' });
      return;
    }

    const db = loadDb();
    const existingOtp = db.otps[phone];
    const now = Date.now();
    if (existingOtp && now - existingOtp.lastSentAt < 25_000) {
      res.status(429).json({ error: 'Maaloo sekondii 25 eegii irra deebiin OTP gaafadhu.' });
      return;
    }

    if (db.customers.some((c) => c.phone === phone)) {
      res.status(409).json({ error: 'Lakkoofsi bilbila kun dura galmaa\'eera. Maaloo seeni.' });
      return;
    }

    const code = String(crypto.randomInt(100000, 999999));
    db.otps[phone] = {
      phone,
      codeHash: hashSha256(code),
      expiresAt: now + 5 * 60 * 1000,
      attempts: 0,
      lastSentAt: now,
    };
    saveDb(db);

    const smsSent = await sendLiveSmsOtp(phone, code);
    res.json({
      ok: true,
      phone,
      deliveryMode: smsSent ? 'sms' : 'preview',
      previewCode: smsSent ? undefined : code,
      expiresInSeconds: 300,
      message: smsSent
        ? 'Koodiin mirkaneessaa (OTP) ergaa SMS tiin gara bilbila keetii ergameera.'
        : 'Koodiin mirkaneessaa (OTP) qophaa\'eera. Lakkoofsa armaan gadii galchii mirkaneessi.',
    });
  });

  app.post('/api/auth/verify-otp', (req, res) => {
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const phone = normalizeEthiopianPhone(rawPhone);
    if (!phone || !/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'Lakkoofsa bilbilaa fi koodii OTP dijiitii 6 sirrii galchi.' });
      return;
    }

    const db = loadDb();
    const record = db.otps[phone];
    if (!record) {
      res.status(400).json({ error: 'Dura koodii OTP gaafadhu.' });
      return;
    }
    if (Date.now() > record.expiresAt) {
      delete db.otps[phone];
      saveDb(db);
      res.status(400).json({ error: 'Koodiin OTP yeroon isaa darbeera. Irra deebiin gaafadhu.' });
      return;
    }
    if (record.attempts >= 5) {
      delete db.otps[phone];
      saveDb(db);
      res.status(429).json({ error: 'Yaaliin dogoggoraa baay\'ateera. Koodii OTP haaraa gaafadhu.' });
      return;
    }

    if (!safeEqualString(hashSha256(code), record.codeHash)) {
      record.attempts += 1;
      saveDb(db);
      res.status(400).json({ error: 'Koodiin OTP galchite sirrii miti.' });
      return;
    }

    delete db.otps[phone];
    saveDb(db);

    const verificationToken = signToken({ sub: phone, role: 'otp_verified', phone }, 600);
    res.json({ ok: true, phone, verificationToken });
  });

  app.post('/api/auth/register', (req, res) => {
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const rawDisplay = typeof req.body?.publicDisplayName === 'string' ? req.body.publicDisplayName.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const verificationToken =
      typeof req.body?.verificationToken === 'string' ? req.body.verificationToken.trim() : '';

    if (fullName.length < 3 || fullName.length > 100) {
      res.status(400).json({ error: 'Maaloo maqaa guutuu sirrii galchi (qubee 3 ol).' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Jecha darbii yoo xiqqaate qubee fi lakkoofsa 8 qabaachuu qaba.' });
      return;
    }

    const verified = verifyToken(verificationToken);
    if (!verified || verified.role !== 'otp_verified' || !verified.phone) {
      res.status(400).json({ error: 'Dura lakkoofsa bilbila keetii koodii OTP tiin mirkaneessi.' });
      return;
    }

    const db = loadDb();
    if (db.customers.some((c) => c.phone === verified.phone)) {
      res.status(409).json({ error: 'Lakkoofsi bilbila kun dura galmaa\'eera.' });
      return;
    }

    const customer: StoredCustomer = {
      id: `cust-${crypto.randomUUID().slice(0, 12)}`,
      fullName,
      publicDisplayName: rawDisplay.length >= 2 && rawDisplay.length <= 40 ? rawDisplay : maskPublicName(fullName),
      phone: verified.phone,
      phoneVerified: true,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };
    db.customers.push(customer);
    addAuditLog(db, {
      action: 'CUSTOMER_REGISTERED',
      actor: customer.id,
      actorName: customer.publicDisplayName,
      actorRole: 'customer',
      targetType: 'customer',
      targetId: customer.id,
      summary: `Maamila haaraan ${customer.publicDisplayName} bilbila OTP mirkanaa'een galmaa'eera.`,
    });
    saveDb(db);

    const token = signToken({ sub: customer.id, role: 'customer' }, 60 * 60 * 24 * 7);
    res.status(201).json({
      token,
      customer: {
        id: customer.id,
        fullName: customer.fullName,
        publicDisplayName: customer.publicDisplayName,
        phone: customer.phone,
        phoneVerified: customer.phoneVerified,
        createdAt: customer.createdAt,
      },
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const phone = normalizeEthiopianPhone(rawPhone);
    if (!phone || !password) {
      res.status(400).json({ error: 'Lakkoofsa bilbilaa fi jecha darbii galchi.' });
      return;
    }

    const db = loadDb();
    const customer = db.customers.find((c) => c.phone === phone);
    if (!customer || !verifyPassword(password, customer.passwordHash)) {
      res.status(401).json({ error: 'Lakkoofsi bilbilaa ykn jechi darbii sirrii miti.' });
      return;
    }

    const token = signToken({ sub: customer.id, role: 'customer' }, 60 * 60 * 24 * 7);
    res.json({
      token,
      customer: {
        id: customer.id,
        fullName: customer.fullName,
        publicDisplayName: customer.publicDisplayName,
        phone: customer.phone,
        phoneVerified: customer.phoneVerified,
        createdAt: customer.createdAt,
      },
    });
  });

  // Passwordless Telegram Mini App entry: Full Name + Ethiopian Phone ONLY
  app.post('/api/auth/telegram-enter', (req, res) => {
    const rawName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const rawInitData = typeof req.body?.initData === 'string' ? req.body.initData.trim() : '';
    const rawClientTgId = typeof req.body?.telegramUserId === 'string' ? req.body.telegramUserId.trim() : '';
    const rawClientUsername = typeof req.body?.telegramUsername === 'string' ? req.body.telegramUsername.trim().slice(0, 64) : '';
    const rawClientPhoto = sanitizeHttpsUrl(req.body?.telegramPhotoUrl);

    const fullName = rawName.replace(/\s+/g, ' ');
    if (fullName.length < 2 || fullName.length > 100) {
      res.status(400).json({ error: 'Maaloo maqaa kee sirrii galchi.' });
      return;
    }

    const phone = normalizeEthiopianPhone(rawPhone);
    if (!phone) {
      res.status(400).json({ error: 'Lakkoofsa bilbila sirrii galchi (fak. 0912345678).' });
      return;
    }

    // Prefer HMAC-verified Telegram profile if TELEGRAM_BOT_TOKEN is configured; otherwise sanitize client hints
    const verifiedTg = verifyTelegramInitData(rawInitData);
    const tgId = verifiedTg?.id || (/^\d{4,20}$/.test(rawClientTgId) ? rawClientTgId : undefined);
    const tgUsername = verifiedTg?.username || (rawClientUsername ? rawClientUsername.replace(/^@/, '') : undefined);
    const tgPhotoUrl = verifiedTg?.photoUrl || rawClientPhoto;

    const db = loadDb();
    let customer = db.customers.find((c) => c.phone === phone);
    let isNew = false;

    if (customer) {
      // Returning user — refresh name & Telegram profile photo/username automatically
      customer.fullName = fullName;
      customer.publicDisplayName = maskPublicName(fullName);
      if (tgId && !customer.telegramUserId) customer.telegramUserId = tgId;
      if (tgUsername) customer.telegramUsername = tgUsername;
      if (tgPhotoUrl) customer.avatarUrl = tgPhotoUrl;
      saveDb(db);
    } else {
      isNew = true;
      customer = {
        id: `cust-${crypto.randomUUID().slice(0, 12)}`,
        fullName,
        publicDisplayName: maskPublicName(fullName),
        phone,
        phoneVerified: false,
        telegramUserId: tgId,
        telegramUsername: tgUsername,
        avatarUrl: tgPhotoUrl,
        // Random unusable hash placeholder since Mini App entry requires no password
        passwordHash: hashPassword(crypto.randomBytes(32).toString('hex')),
        createdAt: new Date().toISOString(),
      };
      db.customers.push(customer);
      addAuditLog(db, {
        action: 'CUSTOMER_REGISTERED',
        actor: customer.id,
        actorName: customer.publicDisplayName,
        actorRole: 'customer',
        targetType: 'customer',
        targetId: customer.id,
        summary: `Maamila haaraan ${customer.publicDisplayName} karaa Telegram Mini App galmaa'eera.`,
      });
      saveDb(db);
    }

    const token = signToken({ sub: customer.id, role: 'customer' }, 60 * 60 * 24 * 365);
    res.status(isNew ? 201 : 200).json({
      token,
      isNew,
      telegramVerified: Boolean(verifiedTg),
      customer: {
        id: customer.id,
        fullName: customer.fullName,
        publicDisplayName: customer.publicDisplayName,
        phone: customer.phone,
        phoneVerified: customer.phoneVerified,
        telegramUserId: customer.telegramUserId,
        telegramUsername: customer.telegramUsername,
        avatarUrl: customer.avatarUrl,
        createdAt: customer.createdAt,
      },
    });
  });

  // --- AUTHENTICATED CUSTOMER ROUTES ---

  app.get('/api/customer/me', requireCustomer, (req: AuthRequest, res) => {
    const customer = req.customer!;
    const db = loadDb();
    const tickets = db.tickets
      .filter((t) => t.customerId === customer.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const payments = db.payments
      .filter((p) => p.customerId === customer.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const notifications = db.notifications
      .filter((n) => n.customerId === customer.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 40);

    res.json({
      customer: {
        id: customer.id,
        fullName: customer.fullName,
        publicDisplayName: customer.publicDisplayName,
        phone: customer.phone,
        phoneVerified: customer.phoneVerified,
        telegramUserId: customer.telegramUserId,
        telegramUsername: customer.telegramUsername,
        avatarUrl: customer.avatarUrl,
        createdAt: customer.createdAt,
      },
      tickets,
      payments,
      notifications,
    });
  });

  app.post('/api/customer/notifications/read', requireCustomer, (req: AuthRequest, res) => {
    const customer = req.customer!;
    const db = loadDb();
    let changed = false;
    for (const n of db.notifications) {
      if (n.customerId === customer.id && !n.read) {
        n.read = true;
        changed = true;
      }
    }
    if (changed) saveDb(db);
    res.json({ ok: true });
  });

  // --- STRICT AI PAYMENT RECEIPT VERIFICATION ---

  interface VerifiedReceiptMeta {
    url: string;
    hash: string;
    provider: string;
    detectedAmount: number;
    detectedRecipient: string;
    detectedRef?: string;
    statusText: string;
    verifiedAt: string;
    uploadedBy: string;
  }

  const RECEIPT_META_FILE = path.join(DATA_DIR, 'verified-receipts.json');

  function loadVerifiedReceipts(): Record<string, VerifiedReceiptMeta> {
    try {
      if (!fs.existsSync(RECEIPT_META_FILE)) return {};
      const raw = JSON.parse(fs.readFileSync(RECEIPT_META_FILE, 'utf-8'));
      return raw && typeof raw === 'object' ? (raw as Record<string, VerifiedReceiptMeta>) : {};
    } catch {
      return {};
    }
  }

  function saveVerifiedReceipts(map: Record<string, VerifiedReceiptMeta>): void {
    ensureDirs();
    const tmp = `${RECEIPT_META_FILE}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(map, null, 2), 'utf-8');
    fs.renameSync(tmp, RECEIPT_META_FILE);
  }

  function extractJsonObject(raw: string): Record<string, unknown> | null {
    const trimmed = raw.trim();
    const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
    const candidate = fenced ? fenced[1].trim() : trimmed;
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) return null;
    try {
      const parsed = JSON.parse(candidate.slice(start, end + 1));
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }

  function recipientMatchesAccounts(
    detectedRecipient: string,
    detectedAccountDigits: string,
    rawExtractedText: string,
    accounts: PaymentAccounts
  ): boolean {
    const haystackText = `${detectedRecipient} ${rawExtractedText}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
    const haystackDigits = `${detectedAccountDigits} ${detectedRecipient} ${rawExtractedText}`.replace(/\D+/g, '');

    const telebirrDigits = accounts.telebirr.replace(/\D+/g, '');
    const telebirrTail = telebirrDigits.length >= 9 ? telebirrDigits.slice(-9) : telebirrDigits;
    const cbeDigits = accounts.cbeBank.replace(/\D+/g, '');
    const cbeTail = cbeDigits.length >= 6 ? cbeDigits.slice(-6) : cbeDigits;

    if (telebirrTail && telebirrTail.length >= 8 && haystackDigits.includes(telebirrTail)) return true;
    if (cbeTail && cbeTail.length >= 6 && haystackDigits.includes(cbeTail)) return true;

    const nameTokens = Array.from(
      new Set(
        `${accounts.telebirrName} ${accounts.cbeBankName}`
          .toLowerCase()
          .split(/[^a-z]+/)
          .filter((w) => w.length >= 4)
      )
    );
    if (nameTokens.length >= 2) {
      const matchedCount = nameTokens.filter((tok) => haystackText.includes(tok)).length;
      if (matchedCount >= 2) return true;
      // Accept strong first-name match only when partial account digits (>=4) also match (handles masked CBE names)
      const firstMatch = nameTokens[0] && haystackText.includes(nameTokens[0]);
      const cbeLast4 = cbeDigits.length >= 4 ? cbeDigits.slice(-4) : '';
      const tbLast4 = telebirrDigits.length >= 4 ? telebirrDigits.slice(-4) : '';
      if (firstMatch && ((cbeLast4 && haystackDigits.includes(cbeLast4)) || (tbLast4 && haystackDigits.includes(tbLast4)))) {
        return true;
      }
    } else if (nameTokens.length === 1 && haystackText.includes(nameTokens[0])) {
      return true;
    }

    return false;
  }

  // Customer payment receipt screenshot upload — STRICTLY inspected before saving!
  app.post('/api/payments/upload-screenshot', requireCustomer, async (req: AuthRequest, res: Response) => {
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    const rawExpectedAmount = Number(req.body?.expectedAmount);
    const expectedAmount =
      Number.isFinite(rawExpectedAmount) && rawExpectedAmount > 0 ? rawExpectedAmount : null;

    const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Suuraa (JPG, PNG, WEBP) qofa fe\'uu dandeessu.' });
      return;
    }
    const mime = match[1];
    const base64Data = match[2];
    const buffer = Buffer.from(base64Data, 'base64');
    if (buffer.length < 16 || buffer.length > 8 * 1024 * 1024) {
      res.status(400).json({ error: 'Hammi suuraa 8MB caaluu hin qabu.' });
      return;
    }

    // Verify file magic bytes match claimed image MIME type
    const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng =
      buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    const isWebp =
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';

    if (
      (mime === 'image/jpeg' && !isJpeg) ||
      (mime === 'image/png' && !isPng) ||
      (mime === 'image/webp' && !isWebp)
    ) {
      res.status(400).json({ error: 'Faayilli kun suuraa sirrii miti. Suuraa ragaa kaffaltii sirrii ol-fe\'aa.' });
      return;
    }

    const screenshotHash = crypto.createHash('sha256').update(buffer).digest('hex');
    const db = loadDb();

    // Block exact duplicate screenshot reuse across active/approved payments
    if (
      db.payments.some(
        (p) => p.status !== 'cancelled' && (p as PaymentRecord & { screenshotHash?: string }).screenshotHash === screenshotHash
      )
    ) {
      res.status(409).json({
        error: 'Suuraan ragaa kaffaltii kun kanaan dura fayyadameera. Maaloo suuraa kaffaltii haaraa ol-fe\'aa.',
      });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Tajaajilli ragaa kaffaltii mirkaneessuu yeroof hin qophoofne. Maaloo booda irra deebii yaalaa.',
      });
      return;
    }

    const accounts = db.paymentAccounts || DEFAULT_PAYMENT_ACCOUNTS;
    const inspectPrompt = [
      'Strictly inspect this image to verify whether it is a REAL, COMPLETED Ethiopian payment receipt screenshot (Telebirr, CBE Bank / Commercial Bank of Ethiopia, CBE Birr, or other Ethiopian bank transfer receipt).',
      'Return ONLY a single JSON object (no markdown, no explanation outside JSON) with these exact fields:',
      '{',
      '  "isReceipt": boolean (true ONLY if this is genuinely a payment/transfer receipt screenshot or bank transaction slip; false for selfies, people, cars, landscapes, memes, blank screens, chat messages, balance-only screens, or edited fake text),',
      '  "isCompletedSuccess": boolean (true ONLY if the transfer status clearly shows success/completed/transferred/paid; false for failed, insufficient balance, pending, cancelled, or confirmation-before-pay screen),',
      '  "provider": string ("telebirr" | "cbe" | "cbe_birr" | "bank" | "other"),',
      '  "detectedAmount": number or null (exact transferred amount in Birr as a plain number, ignoring commas/currency labels),',
      '  "detectedRecipient": string (receiver full name exactly as shown on the receipt, or empty string),',
      '  "detectedAccountDigits": string (receiver phone/account number digits shown on the receipt, or empty string),',
      '  "detectedRef": string (transaction ID / reference / FT number shown on the receipt, or empty string),',
      '  "statusText": string (exact short status text shown, e.g. "Successful"),',
      '  "rawRecipientSnippet": string (exact snippet containing receiver name and account/phone lines)',
      '}',
      `Expected official recipient accounts for reference: Name "${accounts.telebirrName}", Telebirr "${accounts.telebirr}", CBE "${accounts.cbeBank}". Be strict and never invent values that are not visibly printed in the image.`,
    ].join('\n');

    let parsed: Record<string, unknown> | null = null;
    try {
      const inspection = await Promise.race([
        ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: [
            {
              type: 'image',
              data: base64Data,
              mime_type: mime,
            },
            {
              type: 'text',
              text: inspectPrompt,
            },
          ],
          store: false,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('receipt inspection timeout')), 30_000)
        ),
      ]);
      parsed = extractJsonObject(inspection.output_text || '');
    } catch (err) {
      console.warn('Receipt inspection failed:', err instanceof Error ? err.message : String(err));
      res.status(503).json({
        error: 'Suuraa ragaa kaffaltii yeroo ammaa mirkaneessuun hin danda\'amne. Maaloo irra deebii yaalaa.',
      });
      return;
    }

    if (!parsed) {
      res.status(422).json({
        error: 'Suuraan kun sirriitti hin dubbifamne. Maaloo suuraa ragaa kaffaltii qulqulluu ol-fe\'aa.',
      });
      return;
    }

    const isReceipt = parsed.isReceipt === true;
    const isCompletedSuccess = parsed.isCompletedSuccess === true;
    const provider = typeof parsed.provider === 'string' ? parsed.provider.slice(0, 32) : 'other';
    const rawAmt = typeof parsed.detectedAmount === 'number'
      ? parsed.detectedAmount
      : typeof parsed.detectedAmount === 'string'
        ? Number(parsed.detectedAmount.replace(/,/g, '').trim())
        : NaN;
    const detectedAmount = Number.isFinite(rawAmt) && rawAmt > 0 ? Math.round(rawAmt * 100) / 100 : null;
    const detectedRecipient = typeof parsed.detectedRecipient === 'string' ? parsed.detectedRecipient.trim().slice(0, 120) : '';
    const detectedAccountDigits = typeof parsed.detectedAccountDigits === 'string' ? parsed.detectedAccountDigits.trim().slice(0, 64) : '';
    const rawRef = typeof parsed.detectedRef === 'string' ? parsed.detectedRef.trim().replace(/\s+/g, '').slice(0, 64) : '';
    const statusText = typeof parsed.statusText === 'string' ? parsed.statusText.trim().slice(0, 80) : '';
    const rawSnippet = typeof parsed.rawRecipientSnippet === 'string' ? parsed.rawRecipientSnippet.trim().slice(0, 260) : '';

    // Rule A: Must be a genuine payment receipt screenshot
    if (!isReceipt) {
      res.status(422).json({
        error: 'Suuraan kun ragaa kaffaltii baankii yookaan Telebirr miti. Maaloo suuraa ragaa kaffaltii sirrii qofa ol-fe\'aa.',
      });
      return;
    }

    // Rule B: Must be a completed/successful transfer
    if (!isCompletedSuccess) {
      res.status(422).json({
        error: 'Kaffaltiin suuraa kana irra jiru hin xumuramne yookaan kufaateera. Maaloo ragaa kaffaltii milkaa\'e ol-fe\'aa.',
      });
      return;
    }

    // Rule C: Recipient must match the real configured account (Ashenafi Zeleke / 0910030367 / 1000709048191)
    if (!recipientMatchesAccounts(detectedRecipient, detectedAccountDigits, rawSnippet, accounts)) {
      res.status(422).json({
        error: `Suuraan kun kaffaltii gara ${accounts.telebirrName} (Telebirr ${accounts.telebirr} yookaan CBE ${accounts.cbeBank}) ergame hin agarsiisu.`,
      });
      return;
    }

    // Rule D: Amount must be readable and >= expected ticket total
    if (!detectedAmount) {
      res.status(422).json({
        error: 'Hangi birrii suuraa kana irra jiru sirriitti hin mul\'atu. Maaloo ragaa kaffaltii qulqulluu ol-fe\'aa.',
      });
      return;
    }
    if (expectedAmount !== null && detectedAmount + 0.01 < expectedAmount) {
      res.status(422).json({
        error: `Hangi birrii suuraa irra jiru (Birrii ${detectedAmount}) kaffaltii barbaachisu (Birrii ${expectedAmount}) gadi dha. Maaloo kaffaltii guutuu ergaa.`,
      });
      return;
    }

    // Rule E: Duplicate extracted transaction reference check
    const cleanRefKey = rawRef.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    if (cleanRefKey.length >= 6) {
      const refAlreadyUsed = db.payments.some((p) => {
        if (p.status === 'cancelled') return false;
        const pRef = (p.reference || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
        const checkRef = ((p as PaymentRecord & { receiptCheck?: { detectedRef?: string } }).receiptCheck?.detectedRef || '')
          .replace(/[^a-zA-Z0-9]/g, '')
          .toLowerCase();
        return pRef === cleanRefKey || checkRef === cleanRefKey;
      });
      if (refAlreadyUsed) {
        res.status(409).json({
          error: `Lakkoofsi ragaa kaffaltii (${rawRef}) kun kanaan dura fayyadameera. Suuraa kaffaltii haaraa ol-fe'aa.`,
        });
        return;
      }
    }

    // All strict verification checks PASSED -> save image + verified metadata sidecar
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const fileName = `receipt-${crypto.randomUUID()}.${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, fileName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Daandiin faayilaa sirrii miti.' });
      return;
    }

    ensureDirs();
    fs.writeFileSync(targetPath, buffer);
    const url = `/uploads/${fileName}`;
    const verifiedAt = new Date().toISOString();
    const meta: VerifiedReceiptMeta = {
      url,
      hash: screenshotHash,
      provider,
      detectedAmount,
      detectedRecipient: detectedRecipient || accounts.telebirrName,
      detectedRef: rawRef || undefined,
      statusText: statusText || 'Successful',
      verifiedAt,
      uploadedBy: req.customer!.id,
    };

    const allMeta = loadVerifiedReceipts();
    allMeta[url] = meta;
    saveVerifiedReceipts(allMeta);

    res.status(201).json({
      url,
      mime,
      size: buffer.length,
      receiptCheck: {
        provider: meta.provider,
        detectedAmount: meta.detectedAmount,
        detectedRecipient: meta.detectedRecipient,
        detectedRef: meta.detectedRef,
        statusText: meta.statusText,
        verifiedAt: meta.verifiedAt,
      },
    });
  });

  app.post('/api/tickets/purchase', requireCustomer, (req: AuthRequest, res) => {
    const customer = req.customer!;
    const competitionId = typeof req.body?.competitionId === 'string' ? req.body.competitionId.trim() : '';
    const rawNumbers: unknown[] = Array.isArray(req.body?.ticketNumbers) ? req.body.ticketNumbers : [];
    const rawMethod = typeof req.body?.method === 'string' ? req.body.method : '';
    const rawReference = typeof req.body?.reference === 'string' ? req.body.reference.trim() : '';
    const rawScreenshotUrl = typeof req.body?.screenshotUrl === 'string' ? req.body.screenshotUrl.trim() : '';

    if (
      rawMethod !== 'telebirr' &&
      rawMethod !== 'cbe_birr' &&
      rawMethod !== 'bank_transfer' &&
      rawMethod !== 'chapa'
    ) {
      res.status(400).json({ error: 'Mala kaffaltii sirrii filadhu.' });
      return;
    }
    const method: PaymentMethod = rawMethod;

    // Require a genuinely verified receipt screenshot confined to /uploads/receipt-*
    if (!rawScreenshotUrl || !/^\/uploads\/receipt-[a-zA-Z0-9-]+\.(jpg|png|webp)$/.test(rawScreenshotUrl)) {
      res.status(400).json({ error: 'Maaloo suuraa ragaa kaffaltii mirkanaa\'e ol-fe\'aa.' });
      return;
    }
    const diskPath = path.resolve(UPLOADS_DIR, path.basename(rawScreenshotUrl));
    if (!diskPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(diskPath)) {
      res.status(400).json({ error: 'Suuraan ragaa kaffaltii hin argamne. Irra deebiin fe\'aa.' });
      return;
    }

    const allMeta = loadVerifiedReceipts();
    const receiptMeta = allMeta[rawScreenshotUrl];
    if (!receiptMeta || receiptMeta.uploadedBy !== customer.id) {
      res.status(422).json({
        error: 'Suuraan kun karaa sirna mirkaneessaa hin darbine. Maaloo irra deebii ol-fe\'aa.',
      });
      return;
    }
    const screenshotUrl = rawScreenshotUrl;

    const reference =
      receiptMeta.detectedRef && receiptMeta.detectedRef.length >= 4
        ? receiptMeta.detectedRef
        : rawReference.length >= 4 && rawReference.length <= 80
          ? rawReference
          : `SCR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    if (rawNumbers.length === 0 || rawNumbers.length > 20) {
      res.status(400).json({ error: 'Yeroo tokkotti tikeetii 1 hanga 20 filachuu dandeessu.' });
      return;
    }

    const db = loadDb();
    const comp = db.competitions.find((c) => c.id === competitionId);
    if (!comp) {
      res.status(404).json({ error: 'Dorgommiin kun hin argamne.' });
      return;
    }

    const compView = computeCompetitionView(comp, db.tickets);
    if (!compView.isOpenForPurchase) {
      res.status(400).json({ error: 'Dorgommiin kun yeroo ammaa tikeetii hin gurguru (cufameera ykn xumurameera).' });
      return;
    }

    const normalizedSet = new Set<string>();
    for (const item of rawNumbers) {
      const cleaned = sanitizeTicketNumber(String(item), comp.startNumber, comp.endNumber);
      if (!cleaned) {
        res.status(400).json({
          error: `Lakkoofsi tikeetii "${String(item)}" daangaa ${formatTicketNum(comp.startNumber, comp.endNumber)}–${formatTicketNum(comp.endNumber, comp.endNumber)} ala jira.`,
        });
        return;
      }
      normalizedSet.add(cleaned);
    }
    const ticketNumbers = Array.from(normalizedSet).sort((a, b) => Number(a) - Number(b));

    const serverAmount = ticketNumbers.length * comp.ticketPrice;
    // Re-verify receipt amount matches total ticket cost (prevents swapping 1-ticket receipt for multiple tickets)
    if (receiptMeta.detectedAmount + 0.01 < serverAmount) {
      res.status(422).json({
        error: `Hangi birrii suuraa irra jiru (Birrii ${receiptMeta.detectedAmount}) gatii tikeetiiwwan filattanii (Birrii ${serverAmount}) gadi dha.`,
      });
      return;
    }

    const taken = db.tickets
      .filter((t) => t.competitionId === comp.id && t.status !== 'cancelled' && ticketNumbers.includes(t.ticketNumber))
      .map((t) => t.ticketNumber);

    if (taken.length > 0) {
      res.status(409).json({
        error: `Tikeetiiwwan kunneen dura qabamaniiru: #${taken.join(', #')}. Maaloo kan biroo filadhaa.`,
        takenTickets: taken,
      });
      return;
    }

    const cleanRefKey = reference.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    const dupFound = db.payments.some((p) => {
      if (p.status === 'cancelled') return false;
      const pRef = (p.reference || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      const pHash = (p as PaymentRecord & { screenshotHash?: string }).screenshotHash;
      return (pHash && pHash === receiptMeta.hash) || (cleanRefKey.length >= 6 && pRef === cleanRefKey);
    });
    if (dupFound) {
      res.status(409).json({ error: 'Suuraan yookaan lakkoofsi ragaa kaffaltii kun kanaan dura fayyadameera.' });
      return;
    }

    const now = new Date().toISOString();
    const paymentId = `PAY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const payment: PaymentRecord & { screenshotHash?: string; receiptCheck?: Record<string, unknown> } = {
      id: paymentId,
      competitionId: comp.id,
      competitionTitle: comp.title,
      customerId: customer.id,
      ticketNumbers,
      amount: serverAmount,
      method,
      reference,
      screenshotUrl,
      screenshotHash: receiptMeta.hash,
      receiptCheck: {
        provider: receiptMeta.provider,
        detectedAmount: receiptMeta.detectedAmount,
        detectedRecipient: receiptMeta.detectedRecipient,
        detectedRef: receiptMeta.detectedRef,
        statusText: receiptMeta.statusText,
        verifiedAt: receiptMeta.verifiedAt,
      },
      status: 'pending',
      createdAt: now,
    };

    const createdTickets: TicketRecord[] = ticketNumbers.map((num) => ({
      id: `TKT-${comp.id.slice(-4).toUpperCase()}-${num}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      competitionId: comp.id,
      competitionTitle: comp.title,
      ticketNumber: num,
      customerId: customer.id,
      customerPublicName: customer.publicDisplayName,
      paymentId,
      price: comp.ticketPrice,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    }));

    db.payments.unshift(payment);
    db.tickets.push(...createdTickets);
    addAuditLog(db, {
      action: 'TICKET_RESERVED',
      actor: customer.id,
      actorName: customer.publicDisplayName,
      actorRole: 'customer',
      targetType: 'payment',
      targetId: paymentId,
      summary: `Tikeetii ${ticketNumbers.map((n) => `#${n}`).join(', ')} (Birrii ${serverAmount}, ${receiptMeta.provider.toUpperCase()} ragaa mirkanaa'e) qabameera (Pending).`,
    });
    saveDb(db);

    res.status(201).json({
      payment,
      tickets: createdTickets,
      message: 'Gaaffiin bitannaa tikeetii kee galmaa\'eera! Erga kaffaltiin mirkanaa\'ee (Approved) booda tikeetichi maqaa keetiin ni ragga\'a.',
    });
  });

  // --- ADMIN AUTHENTICATION (env passcode OR first-run owner claim OR secondary admin accounts) ---

  app.get('/api/admin/status', (_req, res) => {
    const db = loadDb();
    const envConfigured = Boolean(process.env.ADMIN_PASSCODE?.trim());
    res.json({
      configuredViaEnv: envConfigured,
      needsSetup: !envConfigured && !db.adminPasswordHash,
    });
  });

  app.post('/api/admin/setup', (req, res) => {
    const envConfigured = Boolean(process.env.ADMIN_PASSCODE?.trim());
    if (envConfigured) {
      res.status(409).json({ error: 'Jecha darbii bulchaa naannoo (ADMIN_PASSCODE) irratti dura qophaa\'eera.' });
      return;
    }
    const db = loadDb();
    if (db.adminPasswordHash) {
      res.status(409).json({ error: 'Jecha darbii bulchaa dura qabameera.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Jecha darbii bulchaa yoo xiqqaate qubee fi lakkoofsa 8 ta\'uu qaba.' });
      return;
    }

    db.adminPasswordHash = hashPassword(password);
    if (fullName.length >= 2) {
      db.ownerFullName = fullName.slice(0, 100);
    }
    addAuditLog(db, {
      action: 'ADMIN_INITIALIZED',
      actor: 'admin-owner',
      actorName: db.ownerFullName,
      actorRole: 'SUPER_ADMIN',
      targetType: 'system',
      targetId: 'admin-owner',
      summary: 'Abbaan sirnaa (SUPER ADMIN) jalqabaa jecha darbii nageenya qabu qopheeffateera.',
    });
    saveDb(db);

    const adminInfo: AdminSessionInfo = {
      id: 'admin-owner',
      username: 'owner',
      fullName: db.ownerFullName,
      role: 'SUPER_ADMIN',
    };
    const token = signToken(
      { sub: adminInfo.id, role: 'admin', adminRole: 'SUPER_ADMIN', username: 'owner', fullName: db.ownerFullName },
      60 * 60 * 12
    );
    res.status(201).json({ token, mode: 'claimed', admin: adminInfo });
  });

  app.post('/api/admin/login', (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Jecha darbii bulchaa galchi.' });
      return;
    }

    const db = loadDb();

    // Secondary admin login by username
    if (username && username !== 'owner' && username !== 'superadmin') {
      const admin = db.admins.find((a) => a.username.toLowerCase() === username);
      if (!admin || !verifyPassword(password, admin.passwordHash)) {
        res.status(401).json({ error: 'Maqaan fayyadamaa ykn jechi darbii sirrii miti.' });
        return;
      }
      if (!admin.active) {
        res.status(403).json({ error: 'Herregni bulchaa keetii yeroof dhaabameera (Deactivated).' });
        return;
      }
      admin.lastLoginAt = new Date().toISOString();
      addAuditLog(db, {
        action: 'ADMIN_LOGIN',
        actor: admin.id,
        actorName: admin.fullName,
        actorRole: admin.role,
        targetType: 'admin',
        targetId: admin.id,
        summary: `Bulchaan ${admin.fullName} (${admin.role}) seenaniiru.`,
      });
      saveDb(db);

      const adminInfo: AdminSessionInfo = {
        id: admin.id,
        username: admin.username,
        fullName: admin.fullName,
        role: admin.role,
      };
      const token = signToken(
        { sub: admin.id, role: 'admin', adminRole: admin.role, username: admin.username, fullName: admin.fullName },
        60 * 60 * 12
      );
      res.json({ token, mode: 'claimed', admin: adminInfo });
      return;
    }

    // Owner login (env or claimed)
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      if (!safeEqualString(password, envPasscode)) {
        res.status(401).json({ error: 'Jecha darbii bulchaa sirrii miti.' });
        return;
      }
      const adminInfo: AdminSessionInfo = {
        id: 'admin-env',
        username: 'owner',
        fullName: db.ownerFullName,
        role: 'SUPER_ADMIN',
      };
      const token = signToken(
        { sub: 'admin-env', role: 'admin', adminRole: 'SUPER_ADMIN', username: 'owner', fullName: db.ownerFullName },
        60 * 60 * 12
      );
      res.json({ token, mode: 'env', admin: adminInfo });
      return;
    }

    if (!db.adminPasswordHash) {
      res.status(409).json({ error: 'Dura jecha darbii bulchaa qopheessi.' });
      return;
    }
    if (!verifyPassword(password, db.adminPasswordHash)) {
      res.status(401).json({ error: 'Jecha darbii bulchaa sirrii miti.' });
      return;
    }

    const adminInfo: AdminSessionInfo = {
      id: 'admin-owner',
      username: 'owner',
      fullName: db.ownerFullName,
      role: 'SUPER_ADMIN',
    };
    const token = signToken(
      { sub: 'admin-owner', role: 'admin', adminRole: 'SUPER_ADMIN', username: 'owner', fullName: db.ownerFullName },
      60 * 60 * 12
    );
    res.json({ token, mode: 'claimed', admin: adminInfo });
  });

  // --- ADMIN PROTECTED ROUTES (STRICT ROLE-BASED PERMISSIONS) ---

  app.get('/api/admin/dashboard', requireAdmin, (req: AuthRequest, res) => {
    const db = loadDb();
    const session = req.adminSession!;
    const customerMap = new Map(db.customers.map((c) => [c.id, c]));

    const competitions = db.competitions.map((c) => computeCompetitionView(c, db.tickets));

    const canViewCustomers = ['SUPER_ADMIN', 'ADMIN', 'PAYMENT_ADMIN'].includes(session.role);
    const customers = canViewCustomers
      ? db.customers.map((c) => {
          const custTickets = db.tickets.filter((t) => t.customerId === c.id && t.status !== 'cancelled');
          const verifiedCount = custTickets.filter((t) => t.status === 'verified').length;
          const totalSpent = db.payments
            .filter((p) => p.customerId === c.id && p.status === 'verified')
            .reduce((acc, p) => acc + p.amount, 0);
          return {
            id: c.id,
            fullName: c.fullName,
            publicDisplayName: c.publicDisplayName,
            phone: c.phone,
            phoneVerified: c.phoneVerified,
            telegramUserId: c.telegramUserId,
            telegramUsername: c.telegramUsername,
            avatarUrl: c.avatarUrl,
            createdAt: c.createdAt,
            ticketNumbers: custTickets.map((t) => `#${t.ticketNumber}`),
            verifiedTicketCount: verifiedCount,
            totalSpent,
          };
        })
      : [];

    const canViewPayments = ['SUPER_ADMIN', 'ADMIN', 'PAYMENT_ADMIN'].includes(session.role);
    const payments = canViewPayments
      ? db.payments.map((p) => {
          const c = customerMap.get(p.customerId);
          return {
            ...p,
            customerFullName: c?.fullName || 'Maamila',
            customerPhone: c?.phone || '',
          };
        })
      : [];

    const tickets = db.tickets
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((t) => {
        const c = customerMap.get(t.customerId);
        return {
          ...t,
          customerFullName: c?.fullName || t.customerPublicName,
          customerPhone: canViewCustomers ? c?.phone || '' : 'Iccitii',
        };
      });

    const admins = session.role === 'SUPER_ADMIN' ? db.admins.map(toAdminAccountView) : [];

    res.json({
      currentAdmin: session,
      admins,
      maxTicketLimit: db.maxTicketLimit,
      paymentAccounts: db.paymentAccounts,
      competitions,
      customers,
      payments,
      tickets,
      winners: db.winners,
      auditLogs: session.role === 'SUPER_ADMIN' ? db.auditLogs.slice(0, 300) : db.auditLogs.slice(0, 60),
      smsConfigured: Boolean(process.env.AFROMESSAGE_TOKEN?.trim()),
      adminAuthMode: process.env.ADMIN_PASSCODE?.trim() ? 'env' : 'claimed',
    });
  });

  // --- SUPER_ADMIN ONLY: MANAGE ADDITIONAL ADMINISTRATORS ---

  app.post('/api/admin/admins', requireAdminRoles(['SUPER_ADMIN']), (req: AuthRequest, res) => {
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const role = req.body?.role;

    if (fullName.length < 2 || fullName.length > 100) {
      res.status(400).json({ error: 'Maqaa guutuu bulchaa sirrii galchi.' });
      return;
    }
    if (!/^[a-z0-9._-]{3,32}$/.test(username) || username === 'owner' || username === 'superadmin') {
      res.status(400).json({
        error: 'Maqaan fayyadamaa (username) qubee xiqqaa, lakkoofsa ykn ._- qabaachuu qaba (3–32, "owner" hin ta\'in).',
      });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Jecha darbii yoo xiqqaate qubee fi lakkoofsa 8 ta\'uu qaba.' });
      return;
    }
    if (!isValidAdminRole(role)) {
      res.status(400).json({ error: 'Gahee (Role) bulchaa sirrii filadhu.' });
      return;
    }

    const db = loadDb();
    if (db.admins.some((a) => a.username.toLowerCase() === username)) {
      res.status(409).json({ error: 'Maqaan fayyadamaa kun dura qabameera.' });
      return;
    }

    const newAdmin: StoredAdmin = {
      id: `adm-${crypto.randomUUID().slice(0, 10)}`,
      username,
      fullName,
      role,
      passwordHash: hashPassword(password),
      active: true,
      createdAt: new Date().toISOString(),
      createdBy: req.adminSession!.fullName,
    };
    db.admins.push(newAdmin);
    addAuditLog(db, {
      action: 'ADMIN_ADDED',
      actor: req.adminSession!.id,
      actorName: req.adminSession!.fullName,
      actorRole: req.adminSession!.role,
      targetType: 'admin',
      targetId: newAdmin.id,
      summary: `Bulchaa haaraan ${newAdmin.fullName} (@${newAdmin.username}) gahee ${newAdmin.role} tiin dabalameera.`,
    });
    saveDb(db);

    res.status(201).json({ admin: toAdminAccountView(newAdmin) });
  });

  app.patch('/api/admin/admins/:id', requireAdminRoles(['SUPER_ADMIN']), (req: AuthRequest, res) => {
    const db = loadDb();
    const admin = db.admins.find((a) => a.id === req.params.id);
    if (!admin) {
      res.status(404).json({ error: 'Bulchaan kun hin argamne.' });
      return;
    }

    const changes: string[] = [];
    if (typeof req.body?.fullName === 'string' && req.body.fullName.trim().length >= 2) {
      admin.fullName = req.body.fullName.trim().slice(0, 100);
      changes.push('maqaa');
    }
    if (isValidAdminRole(req.body?.role) && req.body.role !== admin.role) {
      changes.push(`gahee: ${admin.role} -> ${req.body.role}`);
      admin.role = req.body.role;
    }
    if (typeof req.body?.active === 'boolean' && req.body.active !== admin.active) {
      admin.active = req.body.active;
      changes.push(admin.active ? 'baname (Active)' : 'dhaabame (Deactivated)');
    }
    if (typeof req.body?.password === 'string' && req.body.password.length >= 8) {
      admin.passwordHash = hashPassword(req.body.password);
      changes.push('jecha darbii haaromfame');
    }

    addAuditLog(db, {
      action: 'ADMIN_UPDATED',
      actor: req.adminSession!.id,
      actorName: req.adminSession!.fullName,
      actorRole: req.adminSession!.role,
      targetType: 'admin',
      targetId: admin.id,
      summary: `Bulchaan ${admin.fullName} (@${admin.username}) fooyya'eera: ${changes.join(', ') || 'hin jijjiiramne'}.`,
    });
    saveDb(db);

    res.json({ admin: toAdminAccountView(admin) });
  });

  app.delete('/api/admin/admins/:id', requireAdminRoles(['SUPER_ADMIN']), (req: AuthRequest, res) => {
    const db = loadDb();
    const idx = db.admins.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Bulchaan kun hin argamne.' });
      return;
    }
    const [removed] = db.admins.splice(idx, 1);
    addAuditLog(db, {
      action: 'ADMIN_REMOVED',
      actor: req.adminSession!.id,
      actorName: req.adminSession!.fullName,
      actorRole: req.adminSession!.role,
      targetType: 'admin',
      targetId: removed.id,
      summary: `Hayyamni bulchaa ${removed.fullName} (@${removed.username}, ${removed.role}) haqameera.`,
    });
    saveDb(db);

    res.json({ ok: true });
  });

  // --- SUPER_ADMIN ONLY: SYSTEM SETTINGS (Ticket Limit & Payment Accounts) ---

  app.patch('/api/admin/settings/ticket-limit', requireAdminRoles(['SUPER_ADMIN']), (req: AuthRequest, res) => {
    const maxTicketLimit = Number.parseInt(String(req.body?.maxTicketLimit), 10);
    if (!Number.isInteger(maxTicketLimit) || maxTicketLimit < 100 || maxTicketLimit > 50000) {
      res.status(400).json({ error: 'Daangaan tikeetii olaanaan 100 hanga 50,000 gidduu ta\'uu qaba.' });
      return;
    }

    const db = loadDb();
    const prev = db.maxTicketLimit;
    db.maxTicketLimit = maxTicketLimit;
    addAuditLog(db, {
      action: 'TICKET_LIMIT_UPDATED',
      actor: req.adminSession!.id,
      actorName: req.adminSession!.fullName,
      actorRole: req.adminSession!.role,
      targetType: 'system',
      targetId: 'maxTicketLimit',
      summary: `Daangaan baay'ina tikeetii olaanaan ${prev} irraa gara ${maxTicketLimit}tti ol-guddifameera.`,
      previousSnapshot: { maxTicketLimit: prev },
    });
    saveDb(db);

    res.json({ maxTicketLimit: db.maxTicketLimit });
  });

  app.patch('/api/admin/settings/payment-accounts', requireAdminRoles(['SUPER_ADMIN']), (req: AuthRequest, res) => {
    const db = loadDb();
    if (typeof req.body?.telebirr === 'string' && req.body.telebirr.trim().length >= 9) {
      db.paymentAccounts.telebirr = req.body.telebirr.trim().slice(0, 40);
    }
    if (typeof req.body?.telebirrName === 'string' && req.body.telebirrName.trim().length >= 2) {
      db.paymentAccounts.telebirrName = req.body.telebirrName.trim().slice(0, 80);
    }
    if (typeof req.body?.cbeBank === 'string' && req.body.cbeBank.trim().length >= 8) {
      db.paymentAccounts.cbeBank = req.body.cbeBank.trim().slice(0, 40);
    }
    if (typeof req.body?.cbeBankName === 'string' && req.body.cbeBankName.trim().length >= 2) {
      db.paymentAccounts.cbeBankName = req.body.cbeBankName.trim().slice(0, 80);
    }
    addAuditLog(db, {
      action: 'PAYMENT_ACCOUNTS_UPDATED',
      actor: req.adminSession!.id,
      actorName: req.adminSession!.fullName,
      actorRole: req.adminSession!.role,
      targetType: 'system',
      targetId: 'paymentAccounts',
      summary: `Lakkoofsi akkaawuntii kaffaltii (Telebirr / CBE) haaromfameera.`,
    });
    saveDb(db);

    res.json({ paymentAccounts: db.paymentAccounts });
  });

  // --- MEDIA UPLOAD (SUPER_ADMIN, ADMIN, VIDEO_ADMIN) ---

  app.post('/api/admin/upload', requireAdminRoles(['SUPER_ADMIN', 'ADMIN', 'VIDEO_ADMIN']), (req, res) => {
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    const match = /^data:(image\/(?:jpeg|png|webp)|video\/(?:mp4|webm|quicktime));base64,([A-Za-z0-9+/=\s]+)$/.exec(
      dataUrl
    );
    if (!match) {
      res.status(400).json({ error: 'Gosa faayilaa hin hayyamamne (JPG, PNG, WEBP, MP4, WEBM, MOV qofa).' });
      return;
    }

    const mime = match[1];
    const base64Body = match[2].replace(/\s+/g, '');
    const buffer = Buffer.from(base64Body, 'base64');
    const isVideo = mime.startsWith('video/');
    const maxBytes = isVideo ? 35 * 1024 * 1024 : 6 * 1024 * 1024;
    if (buffer.length === 0 || buffer.length > maxBytes) {
      res.status(400).json({
        error: isVideo ? 'Viidiyoon 35MB caaluu hin qabu.' : 'Suuraan 6MB caaluu hin qabu.',
      });
      return;
    }

    const extMap: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'video/mp4': '.mp4',
      'video/webm': '.webm',
      'video/quicktime': '.mov',
    };
    const ext = extMap[mime] || '.bin';
    const filename = `${isVideo ? 'draw' : 'prize'}-${crypto.randomUUID()}${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, filename);

    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Daandiin faayilaa sirrii miti.' });
      return;
    }

    fs.writeFileSync(targetPath, buffer);
    res.status(201).json({ url: `/uploads/${filename}`, mime, size: buffer.length });
  });

  // --- COMPETITIONS & TICKET RANGE MANAGEMENT (SUPER_ADMIN, ADMIN) ---

  app.post('/api/admin/competitions', requireAdminRoles(['SUPER_ADMIN', 'ADMIN']), (req: AuthRequest, res) => {
    const db = loadDb();
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const prizeAmount = Number(req.body?.prizeAmount);
    const ticketPrice = Number(req.body?.ticketPrice);

    const startNumber =
      req.body?.startNumber !== undefined ? Number.parseInt(String(req.body.startNumber), 10) : 1;
    const endNumber =
      req.body?.endNumber !== undefined
        ? Number.parseInt(String(req.body.endNumber), 10)
        : req.body?.totalTickets !== undefined
          ? startNumber + Number.parseInt(String(req.body.totalTickets), 10) - 1
          : 100;

    const prizeImageUrl =
      typeof req.body?.prizeImageUrl === 'string' && req.body.prizeImageUrl.trim()
        ? req.body.prizeImageUrl.trim()
        : DEFAULT_PRIZE_IMAGE;
    const openingDate = typeof req.body?.openingDate === 'string' ? req.body.openingDate : '';
    const closingDate = typeof req.body?.closingDate === 'string' ? req.body.closingDate : '';
    const drawDate = typeof req.body?.drawDate === 'string' ? req.body.drawDate : '';
    const status = (req.body?.status as CompetitionStatus) || 'open';

    if (title.length < 3 || title.length > 160) {
      res.status(400).json({ error: 'Maqaan dorgommii qubee 3 hanga 160 ta\'uu qaba.' });
      return;
    }
    if (!Number.isFinite(prizeAmount) || prizeAmount <= 0) {
      res.status(400).json({ error: 'Hanga badhaasaa (ETB) sirrii galchi.' });
      return;
    }
    if (!Number.isFinite(ticketPrice) || ticketPrice <= 0) {
      res.status(400).json({ error: 'Gatii tikeetii sirrii galchi.' });
      return;
    }
    if (!Number.isInteger(startNumber) || startNumber < 1 || !Number.isInteger(endNumber) || endNumber < startNumber) {
      res.status(400).json({ error: 'Lakkoofsi jalqabaa fi xumuraa sirrii miti.' });
      return;
    }
    const totalTickets = endNumber - startNumber + 1;
    if (totalTickets > db.maxTicketLimit) {
      res.status(400).json({
        error: `Baay'inni tikeetii (${totalTickets}) daangaa hayyamame (${db.maxTicketLimit}) caaleera. SUPER ADMIN qofaatu daangaa kana ol-guddisuu danda'a.`,
      });
      return;
    }
    if (!isSafeUrl(prizeImageUrl)) {
      res.status(400).json({ error: 'Daandiin suuraa badhaasaa sirrii miti.' });
      return;
    }
    if (Number.isNaN(Date.parse(openingDate)) || Number.isNaN(Date.parse(closingDate)) || Number.isNaN(Date.parse(drawDate))) {
      res.status(400).json({ error: 'Guyyaa banamiinsaa, cufiinsaa fi carraa baasuu sirriitti filadhu.' });
      return;
    }

    const prizeTiers = sanitizePrizeTiers(req.body?.prizeTiers, prizeAmount);
    const now = new Date().toISOString();
    const comp: StoredCompetition = {
      id: `comp-${crypto.randomBytes(4).toString('hex')}`,
      title,
      description,
      prizeAmount: prizeTiers[0].amount || prizeAmount,
      prizeTiers,
      currency: 'ETB',
      prizeImageUrl,
      ticketPrice,
      startNumber,
      endNumber,
      totalTickets,
      openingDate: new Date(openingDate).toISOString(),
      closingDate: new Date(closingDate).toISOString(),
      drawDate: new Date(drawDate).toISOString(),
      status: ['upcoming', 'open', 'closed'].includes(status) ? status : 'open',
      createdAt: now,
      updatedAt: now,
    };

    db.competitions.unshift(comp);
    addAuditLog(db, {
      action: 'COMPETITION_CREATED',
      actor: req.adminSession!.id,
      actorName: req.adminSession!.fullName,
      actorRole: req.adminSession!.role,
      targetType: 'competition',
      targetId: comp.id,
      summary: `Dorgommiin "${comp.title}" (Tikeetii ${formatTicketNum(startNumber, endNumber)}–${formatTicketNum(endNumber, endNumber)}, Badhaasa 1ffaa: ${comp.prizeAmount.toLocaleString()} ETB) uumameera.`,
    });
    saveDb(db);

    res.status(201).json({ competition: computeCompetitionView(comp, db.tickets) });
  });

  app.patch('/api/admin/competitions/:id', requireAdminRoles(['SUPER_ADMIN', 'ADMIN']), (req: AuthRequest, res) => {
    const db = loadDb();
    const comp = db.competitions.find((c) => c.id === req.params.id);
    if (!comp) {
      res.status(404).json({ error: 'Dorgommiin kun hin argamne.' });
      return;
    }

    const prev = { ...comp };
    let rangeChanged = false;

    if (typeof req.body?.title === 'string' && req.body.title.trim().length >= 3) {
      comp.title = req.body.title.trim().slice(0, 160);
    }
    if (typeof req.body?.description === 'string') {
      comp.description = req.body.description.trim().slice(0, 1000);
    }
    if (req.body?.prizeAmount !== undefined) {
      const val = Number(req.body.prizeAmount);
      if (Number.isFinite(val) && val > 0) comp.prizeAmount = val;
    }
    if (req.body?.prizeTiers !== undefined) {
      comp.prizeTiers = sanitizePrizeTiers(req.body.prizeTiers, comp.prizeAmount);
      comp.prizeAmount = comp.prizeTiers[0].amount || comp.prizeAmount;
    }
    if (typeof req.body?.prizeImageUrl === 'string' && isSafeUrl(req.body.prizeImageUrl.trim())) {
      comp.prizeImageUrl = req.body.prizeImageUrl.trim() || DEFAULT_PRIZE_IMAGE;
    }
    if (req.body?.ticketPrice !== undefined) {
      const val = Number(req.body.ticketPrice);
      if (Number.isFinite(val) && val > 0) comp.ticketPrice = val;
    }

    // Update ticket numbering range (startNumber .. endNumber) safely
    if (req.body?.startNumber !== undefined || req.body?.endNumber !== undefined || req.body?.totalTickets !== undefined) {
      const nextStart =
        req.body?.startNumber !== undefined ? Number.parseInt(String(req.body.startNumber), 10) : comp.startNumber;
      const nextEnd =
        req.body?.endNumber !== undefined
          ? Number.parseInt(String(req.body.endNumber), 10)
          : req.body?.totalTickets !== undefined
            ? nextStart + Number.parseInt(String(req.body.totalTickets), 10) - 1
            : comp.endNumber;

      if (!Number.isInteger(nextStart) || nextStart < 1 || !Number.isInteger(nextEnd) || nextEnd < nextStart) {
        res.status(400).json({ error: 'Lakkoofsi jalqabaa fi xumuraa sirrii miti.' });
        return;
      }
      const nextTotal = nextEnd - nextStart + 1;
      if (nextTotal > db.maxTicketLimit) {
        res.status(400).json({
          error: `Baay'inni tikeetii (${nextTotal}) daangaa hayyamame (${db.maxTicketLimit}) caaleera. Dura SUPER ADMIN daangaa haa ol-guddisu.`,
        });
        return;
      }

      // Ensure no existing active (pending/verified) ticket falls outside the new range
      const outOfRange = db.tickets.filter(
        (t) =>
          t.competitionId === comp.id &&
          t.status !== 'cancelled' &&
          (Number(t.ticketNumber) < nextStart || Number(t.ticketNumber) > nextEnd)
      );
      if (outOfRange.length > 0) {
        res.status(409).json({
          error: `Tikeetiiwwan gurguraman/qabaman (${outOfRange.map((t) => `#${t.ticketNumber}`).slice(0, 5).join(', ')}) daangaa haaraa ala jiru. Daangaa gurguramaa gadi hin xiqqeessin.`,
        });
        return;
      }

      if (nextStart !== comp.startNumber || nextEnd !== comp.endNumber) {
        comp.startNumber = nextStart;
        comp.endNumber = nextEnd;
        comp.totalTickets = nextTotal;
        rangeChanged = true;
      }
    }

    for (const dateKey of ['openingDate', 'closingDate', 'drawDate'] as const) {
      if (typeof req.body?.[dateKey] === 'string' && !Number.isNaN(Date.parse(req.body[dateKey]))) {
        comp[dateKey] = new Date(req.body[dateKey]).toISOString();
      }
    }
    if (
      typeof req.body?.status === 'string' &&
      ['upcoming', 'open', 'closed', 'drawn', 'published'].includes(req.body.status)
    ) {
      comp.status = req.body.status as CompetitionStatus;
    }

    comp.updatedAt = new Date().toISOString();
    addAuditLog(db, {
      action:
        comp.status === 'closed' && prev.status !== 'closed'
          ? 'COMPETITION_CLOSED'
          : rangeChanged
            ? 'TICKET_RANGE_UPDATED'
            : 'COMPETITION_UPDATED',
      actor: req.adminSession!.id,
      actorName: req.adminSession!.fullName,
      actorRole: req.adminSession!.role,
      targetType: 'competition',
      targetId: comp.id,
      summary: rangeChanged
        ? `Daangaan tikeetii "${comp.title}" gara ${formatTicketNum(comp.startNumber, comp.endNumber)}–${formatTicketNum(comp.endNumber, comp.endNumber)} (waliigala ${comp.totalTickets}) jijjiirameera.`
        : `Dorgommiin "${comp.title}" fooyya'eera (haala: ${comp.status}).`,
      previousSnapshot: {
        status: prev.status,
        startNumber: prev.startNumber,
        endNumber: prev.endNumber,
        totalTickets: prev.totalTickets,
        prizeAmount: prev.prizeAmount,
      },
    });
    saveDb(db);

    res.json({ competition: computeCompetitionView(comp, db.tickets) });
  });

  // --- PAYMENT VERIFICATION (SUPER_ADMIN, ADMIN, PAYMENT_ADMIN) ---

  app.post(
    '/api/admin/payments/:paymentId/verify',
    requireAdminRoles(['SUPER_ADMIN', 'ADMIN', 'PAYMENT_ADMIN']),
    async (req: AuthRequest, res) => {
      const decision = req.body?.decision as 'verified' | 'cancelled';
      const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 300) : '';
      if (decision !== 'verified' && decision !== 'cancelled') {
        res.status(400).json({ error: 'Murteen "verified" (Approved) ykn "cancelled" (Rejected) ta\'uu qaba.' });
        return;
      }

      const db = loadDb();
      const payment = db.payments.find((p) => p.id === req.params.paymentId);
      if (!payment) {
        res.status(404).json({ error: 'Galmeen kaffaltii hin argamne.' });
        return;
      }

      const prevStatus: TicketStatus = payment.status;
      if (prevStatus === decision) {
        res.json({ payment });
        return;
      }

      // Guard against double-selling if re-approving a previously rejected payment
      if (decision === 'verified' && prevStatus === 'cancelled') {
        const conflicting = db.tickets
          .filter(
            (t) =>
              t.competitionId === payment.competitionId &&
              t.paymentId !== payment.id &&
              t.status !== 'cancelled' &&
              payment.ticketNumbers.includes(t.ticketNumber)
          )
          .map((t) => `#${t.ticketNumber}`);
        if (conflicting.length > 0) {
          res.status(409).json({
            error: `Tikeetiiwwan kunneen amma nama birootiin qabamaniiru: ${conflicting.join(', ')}.`,
          });
          return;
        }
      }

      const now = new Date().toISOString();
      payment.status = decision;
      payment.verifiedAt = now;
      payment.verifiedBy = `${req.adminSession!.fullName} (${req.adminSession!.role})`;
      if (note) payment.note = note;

      for (const ticket of db.tickets) {
        if (ticket.paymentId === payment.id) {
          ticket.status = decision;
          ticket.updatedAt = now;
        }
      }

      const customer = db.customers.find((c) => c.id === payment.customerId);
      const ticketListStr = payment.ticketNumbers.map((n) => `#${n}`).join(', ');
      const amountFmt = Math.round(payment.amount).toLocaleString('en-US');
      const smsText =
        decision === 'verified'
          ? `CARAA BIRRII: Baga gammaddan ${customer?.fullName || ''}! Kaffaltiin keessan Birrii ${amountFmt} mirkanaa'eera. Lakkoofsi tikeetii keessanii: ${ticketListStr}. Carraa gaarii!`
          : `CARAA BIRRII: Kabajamoo ${customer?.fullName || ''}, kaffaltiin Birrii ${amountFmt} tikeetii ${ticketListStr} mirkanaa'uu hin dandeenye.${note ? ` Sababa: ${note}` : ''} Maaloo ragaa sirrii ergaa.`;

      const notification: StoredNotification = {
        id: `ntf-${crypto.randomBytes(4).toString('hex')}`,
        customerId: payment.customerId,
        type: decision === 'verified' ? 'payment_approved' : 'payment_rejected',
        title:
          decision === 'verified'
            ? `Kaffaltiin Mirkanaa'eera (${ticketListStr})`
            : `Kaffaltiin Kufaa Ta'eera (${ticketListStr})`,
        message:
          decision === 'verified'
            ? `Birrii ${amountFmt} mirkanaa'ee tikeetiin keessan ${ticketListStr} maqaa keessaniin qabameera.`
            : `Kaffaltiin Birrii ${amountFmt} (${ticketListStr}) hin mirkanoofne. Maaloo ragaa sirrii irra deebii ol-fe'aa.`,
        smsText,
        ticketNumbers: payment.ticketNumbers,
        amount: payment.amount,
        read: false,
        createdAt: now,
      };
      db.notifications.unshift(notification);

      addAuditLog(db, {
        action: decision === 'verified' ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED',
        actor: req.adminSession!.id,
        actorName: req.adminSession!.fullName,
        actorRole: req.adminSession!.role,
        targetType: 'payment',
        targetId: payment.id,
        summary:
          decision === 'verified'
            ? `Kaffaltiin ${payment.id} (Birrii ${amountFmt}, tikeetii ${ticketListStr}) mirkanaa'eera (Approved).`
            : `Kaffaltiin ${payment.id} (${ticketListStr}) kufaa ta'eera (Rejected).`,
        previousSnapshot: { status: prevStatus },
      });
      saveDb(db);

      const phone = customer?.phone || '';
      const smsSent = phone ? await sendLiveSmsMessage(phone, smsText) : false;

      res.json({
        payment,
        notification,
        sms: {
          phone,
          text: smsText,
          smsLink: buildSmsLink(phone, smsText),
          sent: smsSent,
          mode: smsSent ? 'afromessage' : 'manual_ready',
        },
      });
    }
  );

  // --- TICKET LOOKUP FOR PHYSICAL DRAW (SUPER_ADMIN, ADMIN, VIDEO_ADMIN) ---

  app.post('/api/admin/tickets/lookup', requireAdminRoles(['SUPER_ADMIN', 'ADMIN', 'VIDEO_ADMIN']), (req, res) => {
    const competitionId = typeof req.body?.competitionId === 'string' ? req.body.competitionId.trim() : '';
    const rawTicket = typeof req.body?.ticketNumber === 'string' ? req.body.ticketNumber.trim() : '';
    const db = loadDb();
    const comp = db.competitions.find((c) => c.id === competitionId);
    if (!comp) {
      res.status(404).json({ error: 'Dorgommiin kun hin argamne.' });
      return;
    }
    const num = sanitizeTicketNumber(rawTicket, comp.startNumber, comp.endNumber);
    if (!num) {
      res.status(400).json({ error: 'Lakkoofsi tikeetii daangaa dorgommii keessa hin jiru.' });
      return;
    }
    const ticket = db.tickets.find(
      (t) => t.competitionId === comp.id && t.ticketNumber === num && t.status !== 'cancelled'
    );
    if (!ticket) {
      res.status(404).json({ error: `Tikeetiin #${num} dorgommii kana keessatti hin gurguramne.` });
      return;
    }
    const customer = db.customers.find((c) => c.id === ticket.customerId);
    res.json({
      ticket,
      eligible: ticket.status === 'verified',
      owner: {
        fullName: customer?.fullName || ticket.customerPublicName,
        publicDisplayName: customer?.publicDisplayName || ticket.customerPublicName,
        phone: customer?.phone || '',
      },
      prizeAmount: comp.prizeAmount,
    });
  });

  // --- PHYSICAL WINNER SELECTION & VIDEO ANNOUNCEMENTS (SUPER_ADMIN, VIDEO_ADMIN) ---

  app.post('/api/admin/winners/publish', requireAdminRoles(['SUPER_ADMIN', 'VIDEO_ADMIN']), async (req: AuthRequest, res) => {
    const competitionId = typeof req.body?.competitionId === 'string' ? req.body.competitionId.trim() : '';
    const rawTicket = typeof req.body?.winningTicketNumber === 'string' ? req.body.winningTicketNumber.trim() : '';
    const winnerNameOverride = typeof req.body?.winnerName === 'string' ? req.body.winnerName.trim() : '';
    const prizeAmount = Number(req.body?.prizeAmount);
    const rawRank = Number(req.body?.prizeRank || 1);
    const prizeRank: 1 | 2 | 3 = rawRank === 2 ? 2 : rawRank === 3 ? 3 : 1;
    const drawDate = typeof req.body?.drawDate === 'string' ? req.body.drawDate : new Date().toISOString();
    const drawVideoUrl = typeof req.body?.drawVideoUrl === 'string' ? req.body.drawVideoUrl.trim() : '';

    if (!isSafeUrl(drawVideoUrl)) {
      res.status(400).json({ error: 'Daandiin viidiyoo carraa sirrii miti.' });
      return;
    }

    const db = loadDb();
    const comp = db.competitions.find((c) => c.id === competitionId);
    if (!comp) {
      res.status(404).json({ error: 'Dorgommiin kun hin argamne.' });
      return;
    }
    if (db.winners.some((w) => w.competitionId === comp.id && (w.prizeRank || 1) === prizeRank)) {
      res.status(409).json({
        error: `Bu'aan sadarkaa ${prizeRank}ffaa dorgommii kanaa dura maxxanfameera. Sirreeffamaaf kutaa auditii fayyadami.`,
      });
      return;
    }

    const ticketNumber = sanitizeTicketNumber(rawTicket, comp.startNumber, comp.endNumber);
    if (!ticketNumber) {
      res.status(400).json({ error: 'Lakkoofsi tikeetii mo\'ate sirrii miti.' });
      return;
    }

    const ticket = db.tickets.find(
      (t) => t.competitionId === comp.id && t.ticketNumber === ticketNumber && t.status === 'verified'
    );
    if (!ticket) {
      res.status(400).json({
        error: `Tikeetiin #${ticketNumber} tikeetii kaffaltiin isaa mirkanaa'e (Approved) miti.`,
      });
      return;
    }

    const tier = comp.prizeTiers.find((t) => t.rank === prizeRank);
    const customer = db.customers.find((c) => c.id === ticket.customerId);
    const winnerFullName = winnerNameOverride || customer?.fullName || ticket.customerPublicName;
    const winnerPublicName = customer?.publicDisplayName || maskPublicName(winnerFullName);
    const prizeLabel =
      typeof req.body?.prizeLabel === 'string' && req.body.prizeLabel.trim()
        ? req.body.prizeLabel.trim().slice(0, 80)
        : tier?.label || `Badhaasa ${prizeRank}ffaa`;
    const now = new Date().toISOString();

    const winner: StoredWinner = {
      id: `win-${crypto.randomBytes(4).toString('hex')}`,
      competitionId: comp.id,
      competitionTitle: comp.title,
      winningTicketNumber: ticketNumber,
      ticketId: ticket.id,
      winnerPublicName,
      winnerFullName,
      winnerPhone: customer?.phone || '',
      prizeAmount: Number.isFinite(prizeAmount) && prizeAmount > 0 ? prizeAmount : tier?.amount || comp.prizeAmount,
      prizeRank,
      prizeLabel,
      drawDate: Number.isNaN(Date.parse(drawDate)) ? now : new Date(drawDate).toISOString(),
      drawVideoUrl,
      status: 'published',
      publishedAt: now,
      revision: 1,
    };

    const prizeFmt = Math.round(winner.prizeAmount).toLocaleString('en-US');
    const smsText = `CARAA BIRRII: BAGA GAMMADDAN ${winnerFullName}! Tikeetiin keessan #${ticketNumber} badhaasa ${prizeLabel} (Birrii ${prizeFmt}) moo'ateera! Bulchaa waliin quunnamaa.`;
    const notification: StoredNotification = {
      id: `ntf-${crypto.randomBytes(4).toString('hex')}`,
      customerId: ticket.customerId,
      type: 'winner',
      title: `BAGA GAMMADDAN! #${ticketNumber} Moo'ateera`,
      message: `Tikeetiin keessan #${ticketNumber} ${prizeLabel} — Birrii ${prizeFmt} moo'ateera!`,
      smsText,
      ticketNumbers: [ticketNumber],
      amount: winner.prizeAmount,
      read: false,
      createdAt: now,
    };
    db.notifications.unshift(notification);

    if (prizeRank === 1) {
      comp.status = 'published';
      comp.updatedAt = now;
    }
    db.winners.unshift(winner);
    addAuditLog(db, {
      action: 'WINNER_PUBLISHED',
      actor: req.adminSession!.id,
      actorName: req.adminSession!.fullName,
      actorRole: req.adminSession!.role,
      targetType: 'winner',
      targetId: winner.id,
      summary: `CARAAWWAN BAHAN: "${comp.title}" (${prizeLabel}) — Tikeetiin #${ticketNumber} (${winnerPublicName}) badhaasa Birrii ${prizeFmt} moo'ateera.`,
    });
    saveDb(db);

    const phone = winner.winnerPhone || '';
    const smsSent = phone ? await sendLiveSmsMessage(phone, smsText) : false;

    res.status(201).json({
      winner,
      notification,
      sms: {
        phone,
        text: smsText,
        smsLink: buildSmsLink(phone, smsText),
        sent: smsSent,
        mode: smsSent ? 'afromessage' : 'manual_ready',
      },
    });
  });

  app.patch(
    '/api/admin/winners/:winnerId/correct',
    requireAdminRoles(['SUPER_ADMIN', 'VIDEO_ADMIN']),
    (req: AuthRequest, res) => {
      const correctionReason = typeof req.body?.correctionReason === 'string' ? req.body.correctionReason.trim() : '';
      if (correctionReason.length < 10 || correctionReason.length > 400) {
        res.status(400).json({ error: 'Sababni sirreeffamaa ifa ta\'ee qubee 10 ol barreeffamuu qaba.' });
        return;
      }

      const db = loadDb();
      const winner = db.winners.find((w) => w.id === req.params.winnerId);
      if (!winner) {
        res.status(404).json({ error: 'Galmeen mo\'ataa kun hin argamne.' });
        return;
      }

      const previousSnapshot = {
        winningTicketNumber: winner.winningTicketNumber,
        winnerPublicName: winner.winnerPublicName,
        prizeAmount: winner.prizeAmount,
        drawVideoUrl: winner.drawVideoUrl,
        drawDate: winner.drawDate,
        revision: winner.revision,
      };

      if (typeof req.body?.drawVideoUrl === 'string' && isSafeUrl(req.body.drawVideoUrl.trim())) {
        winner.drawVideoUrl = req.body.drawVideoUrl.trim();
      }
      if (typeof req.body?.drawDate === 'string' && !Number.isNaN(Date.parse(req.body.drawDate))) {
        winner.drawDate = new Date(req.body.drawDate).toISOString();
      }
      if (req.body?.prizeAmount !== undefined) {
        const val = Number(req.body.prizeAmount);
        if (Number.isFinite(val) && val > 0) winner.prizeAmount = val;
      }
      winner.revision += 1;
      winner.status = 'corrected';
      winner.correctionReason = correctionReason;

      addAuditLog(db, {
        action: 'WINNER_CORRECTED',
        actor: req.adminSession!.id,
        actorName: req.adminSession!.fullName,
        actorRole: req.adminSession!.role,
        targetType: 'winner',
        targetId: winner.id,
        summary: `Bu'aan mo'ataa "${winner.competitionTitle}" (Rev ${winner.revision}) sirreeffameera. Sababa: ${correctionReason}`,
        previousSnapshot,
      });
      saveDb(db);

      res.json({ winner });
    }
  );

  // --- SUPER_ADMIN ONLY: DATABASE BACKUP & RESTORE ---

  app.get('/api/admin/backup', requireAdminRoles(['SUPER_ADMIN']), (_req, res) => {
    const db = loadDb();
    const sanitized = {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      app: 'CARAA BIRRII',
      maxTicketLimit: db.maxTicketLimit,
      paymentAccounts: db.paymentAccounts,
      admins: db.admins.map(toAdminAccountView),
      competitions: db.competitions,
      customers: db.customers.map(({ passwordHash: _omit, ...rest }) => rest),
      tickets: db.tickets,
      payments: db.payments,
      winners: db.winners,
      notifications: db.notifications,
      auditLogs: db.auditLogs,
    };
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="caraa-birrii-backup-${Date.now()}.json"`);
    res.send(JSON.stringify(sanitized, null, 2));
  });

  app.post('/api/admin/restore', requireAdminRoles(['SUPER_ADMIN']), (req: AuthRequest, res) => {
    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Faayila backup sirrii hin taane.' });
      return;
    }

    if (
      !Array.isArray(body.competitions) ||
      !Array.isArray(body.customers) ||
      !Array.isArray(body.tickets) ||
      !Array.isArray(body.payments) ||
      !Array.isArray(body.winners)
    ) {
      res.status(400).json({
        error: 'Faayilli backup kun tarree competitions, customers, tickets, payments fi winners qabaachuu qaba.',
      });
      return;
    }

    const safeStr = (v: unknown, max: number, fallback = ''): string =>
      typeof v === 'string' ? v.trim().slice(0, max) : fallback;
    const safeId = (v: unknown): string => {
      const s = safeStr(v, 128);
      return /^[a-zA-Z0-9_\-]+$/.test(s) ? s : '';
    };
    const safeIso = (v: unknown): string => {
      const s = safeStr(v, 64);
      if (!s) return new Date().toISOString();
      return Number.isNaN(new Date(s).getTime()) ? new Date().toISOString() : s;
    };
    const safeNum = (v: unknown, fallback = 0, min = 0, max = 100_000_000): number => {
      const n = Number(v);
      if (!Number.isFinite(n)) return fallback;
      return Math.min(max, Math.max(min, n));
    };
    const safeImageUrl = (v: unknown): string => {
      const s = safeStr(v, 500);
      if (!s) return '';
      if (isSafeUrl(s)) return s;
      return '';
    };

    const currentDb = loadDb();

    const maxTicketLimit = Math.round(safeNum(body.maxTicketLimit, currentDb.maxTicketLimit, 100, 10000));
    const rawPayAcc = (body.paymentAccounts || {}) as Record<string, unknown>;
    const paymentAccounts: PaymentAccounts = {
      telebirr: safeStr(rawPayAcc.telebirr, 40, currentDb.paymentAccounts.telebirr),
      telebirrName: safeStr(rawPayAcc.telebirrName, 120, currentDb.paymentAccounts.telebirrName),
      cbeBank: safeStr(rawPayAcc.cbeBank, 60, currentDb.paymentAccounts.cbeBank),
      cbeBankName: safeStr(rawPayAcc.cbeBankName, 120, currentDb.paymentAccounts.cbeBankName),
    };

    const allowedCompStatuses = new Set<CompetitionStatus>(['upcoming', 'open', 'closed', 'drawn', 'published']);
    const restoredCompetitions: StoredCompetition[] = body.competitions
      .slice(0, 200)
      .map((item) => {
        const c = (item || {}) as Record<string, unknown>;
        const id = safeId(c.id);
        if (!id) return null;
        const statusRaw = safeStr(c.status, 32, 'open') as CompetitionStatus;
        return normalizeCompetition({
          id,
          title: safeStr(c.title, 160, 'Dorgommii'),
          description: safeStr(c.description, 1000, ''),
          prizeAmount: safeNum(c.prizeAmount, 10000, 0),
          prizeTiers: Array.isArray(c.prizeTiers) ? (c.prizeTiers as PrizeTier[]).slice(0, 3) : undefined,
          currency: 'ETB',
          prizeImageUrl: safeImageUrl(c.prizeImageUrl),
          ticketPrice: safeNum(c.ticketPrice, 200, 1),
          startNumber: Math.round(safeNum(c.startNumber, 1, 1, 100000)),
          endNumber: Math.round(safeNum(c.endNumber, 100, 1, 100000)),
          totalTickets: Math.round(safeNum(c.totalTickets, 100, 1, 100000)),
          openingDate: safeIso(c.openingDate),
          closingDate: safeIso(c.closingDate),
          drawDate: safeIso(c.drawDate),
          status: allowedCompStatuses.has(statusRaw) ? statusRaw : 'open',
          createdAt: safeIso(c.createdAt),
          updatedAt: safeIso(c.updatedAt),
        });
      })
      .filter((x): x is StoredCompetition => Boolean(x));

    const existingCustomerHashes = new Map(currentDb.customers.map((c) => [c.id, c.passwordHash]));
    const restoredCustomers: StoredCustomer[] = [];
    for (const item of body.customers.slice(0, 5000)) {
      const c = (item || {}) as Record<string, unknown>;
      const id = safeId(c.id);
      const phone = normalizeEthiopianPhone(safeStr(c.phone, 30)) || safeStr(c.phone, 30);
      const fullName = safeStr(c.fullName, 120);
      if (!id || !phone || !fullName) continue;
      restoredCustomers.push({
        id,
        fullName,
        publicDisplayName: safeStr(c.publicDisplayName, 120) || maskPublicName(fullName),
        phone,
        phoneVerified: Boolean(c.phoneVerified),
        telegramUserId: safeStr(c.telegramUserId, 32) || undefined,
        telegramUsername: safeStr(c.telegramUsername, 64) || undefined,
        avatarUrl: sanitizeHttpsUrl(c.avatarUrl),
        passwordHash: existingCustomerHashes.get(id) || hashPassword(crypto.randomBytes(32).toString('hex')),
        createdAt: safeIso(c.createdAt),
      });
    }

    const allowedTicketStatuses = new Set<TicketStatus>(['pending', 'verified', 'cancelled']);
    const restoredTickets: TicketRecord[] = [];
    for (const item of body.tickets.slice(0, 20000)) {
      const t = (item || {}) as Record<string, unknown>;
      const id = safeId(t.id);
      const competitionId = safeId(t.competitionId);
      const customerId = safeId(t.customerId);
      const ticketNumber = safeStr(t.ticketNumber, 32);
      if (!id || !competitionId || !customerId || !/^[a-zA-Z0-9_\-]+$/.test(ticketNumber)) continue;
      const st = safeStr(t.status, 32, 'pending') as TicketStatus;
      restoredTickets.push({
        id,
        competitionId,
        competitionTitle: safeStr(t.competitionTitle, 160, 'CARAA BIRRII'),
        ticketNumber,
        customerId,
        customerPublicName: safeStr(t.customerPublicName, 120) || safeStr(t.publicName, 120, 'Maamila'),
        paymentId: safeId(t.paymentId) || safeStr(t.paymentId, 128),
        price: safeNum(t.price, 200, 1),
        status: allowedTicketStatuses.has(st) ? st : 'pending',
        createdAt: safeIso(t.createdAt),
        updatedAt: safeIso(t.updatedAt),
      });
    }

    const allowedPayMethods = new Set<PaymentMethod>(['telebirr', 'cbe_birr', 'bank_transfer', 'chapa']);
    const restoredPayments: PaymentRecord[] = [];
    for (const item of body.payments.slice(0, 10000)) {
      const p = (item || {}) as Record<string, unknown>;
      const id = safeId(p.id);
      const competitionId = safeId(p.competitionId);
      const customerId = safeId(p.customerId);
      if (!id || !competitionId || !customerId) continue;
      const rawMethod = safeStr(p.method, 32, 'telebirr') as PaymentMethod;
      const st = safeStr(p.status, 32, 'pending') as TicketStatus;
      const ticketNumbers = Array.isArray(p.ticketNumbers)
        ? p.ticketNumbers.slice(0, 50).map((n) => safeStr(n, 32)).filter(Boolean)
        : [];
      const rawCheck = p.receiptCheck && typeof p.receiptCheck === 'object'
        ? (p.receiptCheck as Record<string, unknown>)
        : null;
      restoredPayments.push({
        id,
        competitionId,
        competitionTitle: safeStr(p.competitionTitle, 160, 'CARAA BIRRII'),
        customerId,
        ticketNumbers,
        amount: safeNum(p.amount, 0, 0),
        method: allowedPayMethods.has(rawMethod) ? rawMethod : 'telebirr',
        reference: safeStr(p.reference, 120, ''),
        screenshotUrl: safeImageUrl(p.screenshotUrl) || undefined,
        screenshotHash: safeStr(p.screenshotHash, 128) || undefined,
        receiptCheck: rawCheck
          ? {
              provider: safeStr(rawCheck.provider, 80, ''),
              detectedAmount: safeNum(rawCheck.detectedAmount, 0, 0),
              detectedRecipient: safeStr(rawCheck.detectedRecipient, 120, ''),
              detectedRef: safeStr(rawCheck.detectedRef, 120) || undefined,
              statusText: safeStr(rawCheck.statusText, 120, ''),
              verifiedAt: safeIso(rawCheck.verifiedAt),
            }
          : undefined,
        status: allowedTicketStatuses.has(st) ? st : 'pending',
        createdAt: safeIso(p.createdAt),
        verifiedAt: typeof p.verifiedAt === 'string' && p.verifiedAt ? safeIso(p.verifiedAt) : undefined,
        verifiedBy: safeStr(p.verifiedBy, 120) || undefined,
        note: safeStr(p.note, 500) || undefined,
      });
    }

    const restoredWinners: StoredWinner[] = [];
    for (const item of body.winners.slice(0, 500)) {
      const w = (item || {}) as Record<string, unknown>;
      const id = safeId(w.id);
      const competitionId = safeId(w.competitionId);
      if (!id || !competitionId) continue;
      const status: StoredWinner['status'] = safeStr(w.status, 24) === 'corrected' ? 'corrected' : 'published';
      const rankRaw = Number(w.prizeRank);
      const prizeRank = rankRaw === 1 || rankRaw === 2 || rankRaw === 3 ? (rankRaw as 1 | 2 | 3) : undefined;
      restoredWinners.push({
        id,
        competitionId,
        competitionTitle: safeStr(w.competitionTitle, 160, 'CARAA BIRRII'),
        winningTicketNumber: safeStr(w.winningTicketNumber, 32, '001'),
        ticketId: safeStr(w.ticketId, 128, ''),
        winnerPublicName: safeStr(w.winnerPublicName, 120, 'Mo\'ataa'),
        winnerFullName: safeStr(w.winnerFullName, 120, 'Mo\'ataa'),
        winnerPhone: safeStr(w.winnerPhone, 30, ''),
        prizeAmount: safeNum(w.prizeAmount, 0, 0),
        prizeRank,
        prizeLabel: safeStr(w.prizeLabel, 80) || undefined,
        drawDate: safeIso(w.drawDate),
        drawVideoUrl: safeImageUrl(w.drawVideoUrl),
        status,
        publishedAt: safeIso(w.publishedAt),
        revision: Math.max(1, Math.round(safeNum(w.revision, 1, 1, 1000))),
        correctionReason: safeStr(w.correctionReason, 400) || undefined,
      });
    }

    const restoredNotifications: StoredNotification[] = [];
    if (Array.isArray(body.notifications)) {
      for (const item of body.notifications.slice(0, 5000)) {
        const n = (item || {}) as Record<string, unknown>;
        const id = safeId(n.id);
        const customerId = safeId(n.customerId);
        if (!id || !customerId) continue;
        const tRaw = safeStr(n.type, 32);
        const type: StoredNotification['type'] =
          tRaw === 'winner' || tRaw === 'payment_rejected' ? tRaw : 'payment_approved';
        restoredNotifications.push({
          id,
          customerId,
          type,
          title: safeStr(n.title, 160, 'Beeksisa'),
          message: safeStr(n.message, 600, ''),
          smsText: safeStr(n.smsText, 600, ''),
          ticketNumbers: Array.isArray(n.ticketNumbers)
            ? n.ticketNumbers.slice(0, 50).map((t) => safeStr(t, 32)).filter(Boolean)
            : [],
          amount: typeof n.amount === 'number' ? safeNum(n.amount, 0, 0) : undefined,
          read: Boolean(n.read),
          createdAt: safeIso(n.createdAt),
        });
      }
    } else {
      restoredNotifications.push(...currentDb.notifications);
    }

    const allowedActorRoles = new Set<NonNullable<AuditLog['actorRole']>>([
      'SUPER_ADMIN',
      'ADMIN',
      'PAYMENT_ADMIN',
      'VIDEO_ADMIN',
      'customer',
      'system',
    ]);
    const restoredAuditLogs: AuditLog[] = [];
    if (Array.isArray(body.auditLogs)) {
      for (const item of body.auditLogs.slice(0, 2000)) {
        const l = (item || {}) as Record<string, unknown>;
        const id = safeId(l.id);
        if (!id) continue;
        const roleRaw = safeStr(l.actorRole, 40) as NonNullable<AuditLog['actorRole']>;
        restoredAuditLogs.push({
          id,
          action: safeStr(l.action, 80, 'RESTORED_EVENT'),
          actor: safeStr(l.actor, 128, 'system'),
          actorName: safeStr(l.actorName, 120) || undefined,
          actorRole: allowedActorRoles.has(roleRaw) ? roleRaw : undefined,
          targetType: safeStr(l.targetType, 64, 'system'),
          targetId: safeStr(l.targetId, 128, ''),
          summary: safeStr(l.summary, 500, ''),
          createdAt: safeIso(l.createdAt),
        });
      }
    } else {
      restoredAuditLogs.push(...currentDb.auditLogs);
    }

    // Never drop owner auth or existing admin password hashes during restore
    const nextDb: DatabaseSchema = {
      adminPasswordHash: currentDb.adminPasswordHash,
      ownerFullName: currentDb.ownerFullName,
      maxTicketLimit,
      paymentAccounts,
      admins: currentDb.admins,
      competitions: restoredCompetitions,
      customers: restoredCustomers,
      tickets: restoredTickets,
      payments: restoredPayments,
      winners: restoredWinners,
      notifications: restoredNotifications,
      auditLogs: restoredAuditLogs,
      otps: currentDb.otps,
    };

    addAuditLog(nextDb, {
      action: 'DATABASE_RESTORED',
      actor: req.adminSession!.id,
      actorName: req.adminSession!.fullName,
      actorRole: req.adminSession!.role,
      targetType: 'system',
      targetId: 'database',
      summary: `Backup deebifameera: dorgommii ${restoredCompetitions.length}, maamila ${restoredCustomers.length}, tikeetii ${restoredTickets.length}, kaffaltii ${restoredPayments.length}, mo'ataa ${restoredWinners.length}.`,
    });

    saveDb(nextDb);

    res.json({
      ok: true,
      restored: {
        competitions: restoredCompetitions.length,
        customers: restoredCustomers.length,
        tickets: restoredTickets.length,
        payments: restoredPayments.length,
        winners: restoredWinners.length,
        notifications: restoredNotifications.length,
      },
    });
  });

  // --- CACHED GEMINI TTS VOICE GUIDANCE (Afaan Oromoo / Amharic / English) ---

  app.post('/api/tts', async (req: Request, res: Response) => {
    const clientIp = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
    if (!checkTtsRateLimit(clientIp)) {
      res.status(429).json({ error: 'Yeroo gabaabaa keessatti gaaffiin baay\'ateera.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Sagaleen yeroof hin qophoofne.' });
      return;
    }

    const rawLang = typeof req.body?.lang === 'string' ? req.body.lang.trim().toLowerCase() : 'om';
    const lang: 'om' | 'am' | 'en' = rawLang === 'am' ? 'am' : rawLang === 'en' ? 'en' : 'om';
    const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
    const text = rawText.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();

    if (!text || text.length > 520) {
      res.status(400).json({ error: 'Barreeffamni sagalee dheerina sirrii ta\'uu qaba.' });
      return;
    }

    const cacheKey = crypto.createHash('sha256').update(`v4|charon_slow|${lang}|${text}`).digest('hex');
    const cacheFile = path.join(TTS_CACHE_DIR, `${cacheKey}.wav`);

    try {
      fs.mkdirSync(TTS_CACHE_DIR, { recursive: true });
      if (fs.existsSync(cacheFile)) {
        const cached = fs.readFileSync(cacheFile);
        if (cached.length > 44) {
          res.setHeader('Content-Type', 'audio/wav');
          res.setHeader('Cache-Control', 'public, max-age=604800');
          res.send(cached);
          return;
        }
      }

      // Skip upstream call while inside Free Tier rate-limit cooldown
      if (Date.now() < ttsCooldownUntil) {
        res.status(429).json({
          error: 'quota_cooldown',
          fallback: 'browser',
          retryAfterSeconds: Math.max(1, Math.ceil((ttsCooldownUntil - Date.now()) / 1000)),
        });
        return;
      }

      let pending = inFlightTts.get(cacheKey);
      if (!pending) {
        pending = (async () => {
          const interaction = await audioAi.interactions.create({
            model: 'gemini-3.8-flash-tts',
            input: [
              {
                type: 'text',
                text,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: TTS_STYLE_BY_LANG[lang],
                  },
                ],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [
                {
                  ...(lang === 'en' ? { language: 'en-US' } : {}),
                  // Charon = deep, bold, authoritative mature adult male voice
                  voice: 'Charon',
                },
              ],
            },
            store: false,
          });
          const data = interaction.output_audio?.data;
          if (!data) {
            throw new Error('No audio data returned');
          }
          const wavBuffer = Buffer.from(data, 'base64');
          const tmpFile = `${cacheFile}.${crypto.randomUUID()}.tmp`;
          fs.writeFileSync(tmpFile, wavBuffer);
          fs.renameSync(tmpFile, cacheFile);
          return wavBuffer;
        })();
        inFlightTts.set(cacheKey, pending);
      }

      const wav = await pending;
      inFlightTts.delete(cacheKey);
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.send(wav);
    } catch (err) {
      inFlightTts.delete(cacheKey);
      if (isRateLimitError(err)) {
        const delayMs = parseRetryMs(err);
        ttsCooldownUntil = Date.now() + delayMs;
        console.warn(`TTS quota limit reached; using cached clips + browser speech fallback for ~${Math.round(delayMs / 60000)}m.`);
        res.status(429).json({
          error: 'quota_exceeded',
          fallback: 'browser',
          retryAfterSeconds: Math.max(1, Math.ceil(delayMs / 1000)),
        });
        return;
      }
      console.warn('TTS generation skipped:', err instanceof Error ? err.message : String(err));
      res.status(502).json({ error: 'Sagalee qopheessuun hin danda\'amne.', fallback: 'browser' });
    }
  });

  // --- LIVE-CONTEXT AI VOICE ASSISTANT (Text + Real Mic Audio Transcription) ---

  function buildQuickLiveFallback(
    lang: 'om' | 'am' | 'en',
    question: string,
    compView: ReturnType<typeof computeCompetitionView> | null,
    accounts: PaymentAccounts,
    currentView = 'home'
  ): string {
    const q = question.toLowerCase();
    const price = compView?.ticketPrice ?? 200;
    const rem = compView?.remainingTickets ?? 100;
    const total = compView?.totalTickets ?? 100;
    const drawDate = compView?.drawDate?.slice(0, 10) || '';
    const prize1 = compView?.prizeTiers?.[0]?.amount ?? compView?.prizeAmount ?? 10000;

    const asksPrice = /gatii|qarshii|meeqa|birrii|ዋጋ|ስንት|price|cost|much/i.test(q);
    const asksAccount = /telebirr|cbe|bank|baankii|akkaawunt|kaffalt|account|pay|አካውንት|ቴሌብር|ሲቢኢ|ክፍያ/i.test(q);
    const asksDate = /yoom|guyyaa|hafe|yeroo|date|draw|left|መቼ|ቀን|ቀረ/i.test(q);
    const asksPrize = /badhaas|prize|mo'at|win|ሽልማት/i.test(q);
    const asksScreenshot = /screenshot|iskireenshuut|suuraa|ragaa|ስክሪንሾት|receipt/i.test(q);

    if (lang === 'am') {
      if (asksAccount) {
        return `ክፍያዎን በ ${accounts.telebirrName} ስም መላክ ይችላሉ። ቴሌብር ${accounts.telebirr} ወይም ሲቢኢ ባንክ ${accounts.cbeBank} ነው። ክፍያ ከፈጸሙ በኋላ የክፍያውን ስክሪንሾት በማስገባት ላክ የሚለውን ቁልፍ ይጫኑ።`;
      }
      if (asksPrize) {
        return `የመጀመሪያው ሽልማት ${prize1.toLocaleString('en-US')} ብር፣ ሁለተኛው ሽልማት 1,000 ብር፣ ሶስተኛው ሽልማት ደግሞ 200 ብር ነው። እያንዳንዱ ቲኬት ${price} ብር ብቻ ነው።`;
      }
      if (asksPrice) {
        return `የአንድ ቲኬት ዋጋ ${price} ብር ብቻ ነው። የሚፈልጉትን ቁጥር ከመረጡ በኋላ ገንዘቡን በቴሌብር ወይም በሲቢኢ ልከው ስክሪንሾት በማስገባት ማረጋገጥ ይችላሉ።`;
      }
      if (asksDate) {
        return `በአሁኑ ጊዜ ከ ${total} ቲኬቶች መካከል ${rem} ቲኬቶች ብቻ ቀርተዋል። የዕጣው መውጫ ቀን ${drawDate} ነው። ቲኬትዎን ሳያመልጥዎ አሁኑኑ ይምረጡ።`;
      }
      if (asksScreenshot) {
        return `ገንዘቡን በቴሌብር ወይም በሲቢኢ ከላኩ በኋላ የደረሰኝ ስክሪንሾት ያንሱ። ከዚያ የስክሪንሾት መጫኛውን ቦታ ተጭነው ፎቶውን በማስገባት ላክ የሚለውን ቁልፍ ይጫኑ።`;
      }
      if (currentView === 'welcome') {
        return `እንኳን ወደ ጫራ ብር በደህና መጡ። ለመግባት መጀመሪያ ሙሉ ስምዎን እና ትክክለኛ ስልክ ቁጥርዎን ይሙሉ። ከዚያ ግባ የሚለውን ቁልፍ በመጫን ወደ ቲኬቶች መግባት ይችላሉ።`;
      }
      return `ለመሳተፍ መጀመሪያ ቲኬት የሚለውን ቁልፍ ተጭነው የሚወዱትን ቁጥር ይምረጡ። ከዚያ ለአንድ ቲኬት ${price} ብር በቴሌብር ${accounts.telebirr} ወይም በሲቢኢ ${accounts.cbeBank} ልከው ስክሪንሾት በማስገባት ላክ ይበሉ።`;
    }

    if (lang === 'en') {
      if (asksAccount) {
        return `Please send your payment to ${accounts.telebirrName}. You can use Telebirr ${accounts.telebirr} or CBE Bank ${accounts.cbeBank}. After paying, upload your payment screenshot and tap the Send button.`;
      }
      if (asksPrize) {
        return `First prize is ${prize1.toLocaleString('en-US')} Birr, second prize is 1,000 Birr, and third prize is 200 Birr. Each ticket costs ${price} Birr.`;
      }
      if (asksPrice) {
        return `One competition ticket costs ${price} Birr. Pick your lucky number, send the total amount to the official account, and upload your receipt screenshot to finish.`;
      }
      if (asksDate) {
        return `There are currently ${rem} open tickets remaining out of ${total}. The draw date is scheduled for ${drawDate}. Pick your numbers early before they are taken.`;
      }
      if (asksScreenshot) {
        return `After sending the money via Telebirr or CBE Bank, take a clear screenshot of your receipt. Tap the screenshot upload box below the account numbers, select the image, and press Send.`;
      }
      if (currentView === 'welcome') {
        return `Welcome to Caraa Birrii. Please enter your full name and your active phone number first. Then tap the Enter button to open the main competition page.`;
      }
      return `To buy a ticket, first tap the Ticket button and pick an available number. Next, transfer ${price} Birr per ticket to ${accounts.telebirrName} using Telebirr ${accounts.telebirr} or CBE ${accounts.cbeBank}. Finally, upload your payment screenshot and tap Send.`;
    }

    // Pure, accurate, slow-friendly step-by-step Afaan Oromo (NEVER uses ETB, ALWAYS uses "qabduu" for button)
    if (asksAccount) {
      return `Kaffaltii keessan maqaa ${accounts.telebirrName} irratti erguu dandeessu. Lakkoofsi Telebirr ${accounts.telebirr}, lakkoofsi Baankii Daldala Itoophiyaa CBE immoo ${accounts.cbeBank} dha. Qarshii erga ergitanii booda, suuraa ragaa kaffaltii ol-fe'aatii, qabduu Ergi jedhu tuqaa.`;
    }
    if (asksPrize) {
      return `Badhaasni tokkoffaa birrii kuma kudhan. Badhaasni lammaffaa birrii kuma tokko. Badhaasni sadaffaa immoo birrii dhibba lama dha. Gatiin tikeetii tokkoo birrii ${price} qofa waan ta'eef, amma lakkoofsa isinitti tolu filadhaa.`;
    }
    if (asksPrice) {
      return `Gatiin tikeetii tokkoo birrii ${price} qofa dha. Tarkaaffii tokkoffaa, lakkoofsa banaa ta'e filadhaa. Sana booda birrii ${price} karaa Telebirr yookaan Baankii CBE ergaatii, suuraa ragaa kaffaltii ol-fe'aa.`;
    }
    if (asksDate) {
      const availabilityLine =
        rem >= total
          ? `Yeroo ammaa tikeetiiwwan ${total} hundi banaa ta'anii jiru.`
          : `Yeroo ammaa tikeetiiwwan waliigalaa ${total} keessaa ${rem} qofatu banaa ta'ee hafeera.`;
      return `${availabilityLine} Guyyaan carraan itti bahu ${drawDate} dha. Osoo hin dhumiin, amma qabduu Tikeetii jedhu tuqaatii lakkoofsa keessan qabadhaa.`;
    }
    if (asksScreenshot) {
      return `Qarshii erga karaa Telebirr yookaan Baankii CBE ergitanii booda, suuraa ragaa kaffaltii sirrii kaasaa. Sana booda bakka suuraa itti ol-fe'amu tuqaatii galchaatii, qabduu Ergi jedhu tuqaa.`;
    }
    if (currentView === 'welcome') {
      return `Baga gara Caraa Birrii nagaan dhuftan. Jalqaba maqaa guutuu keessan barreessaa. Itti aansuun lakkoofsa bilbila keessanii galchaa. Dhumarratti qabduu Seeni jedhu tuqaatii gara tikeetiiwwanii darbaa.`;
    }
    if (currentView === 'winners') {
      return `Fuula kana irratti viidiyoowwan carraa bahaniifi maqaa mo'attootaa ilaaluu dandeessu. Tikeetii bitachuudhaaf qabduu Tikeetii jedhu tuqaatii lakkoofsa filadhaa.`;
    }
    if (currentView === 'account') {
      return `Fuula kana irratti odeeffannoo herrega keessanii, tikeetiiwwan qabattanii fi haala kaffaltii keessanii ilaaluu dandeessu. Tikeetii dabalataa qabachuuf qabduu Tikeetii jedhu tuqaa.`;
    }
    return `Tikeetii qabachuudhaaf tarkaa tarkaan hordofaa. Tokkoffaa, qabduu Tikeetii jedhu tuqaatii lakkoofsa banaa ta'e filadhaa. Lammaffaa, tikeetii tokkoof birrii ${price} maqaa ${accounts.telebirrName} irratti, Telebirr ${accounts.telebirr} yookaan CBE ${accounts.cbeBank} tiin ergaa. Sadaffaa, suuraa ragaa kaffaltii ol-fe'aatii, qabduu Ergi jedhu tuqaa.`;
  }

  function cleanSpokenCurrency(text: string, lang: 'om' | 'am' | 'en'): string {
    let out = text.replace(/\s+/g, ' ').trim();
    if (lang === 'am') {
      out = out.replace(/\bETB\b/gi, 'ብር').replace(/ብር\s+ብር/g, 'ብር');
    } else if (lang === 'en') {
      out = out.replace(/\bETB\b/gi, 'Birr').replace(/\bBirr\s+Birr\b/gi, 'Birr');
    } else {
      out = out
        .replace(/\bETB\b/gi, '')
        .replace(/\b(birrii|birr)\s+(\d[\d,]*)\s+(birrii|birr)\b/gi, 'birrii $2')
        .replace(/\b(qarshii)\s+(\d[\d,]*)\s+(birrii|birr)\b/gi, 'qarshii $2')
        .replace(/\b(\d[\d,]*)\s+(birrii|birr)\b/gi, 'birrii $1')
        .replace(/\s{2,}/g, ' ')
        .trim();
    }
    return out;
  }

  async function answerVoiceQuestion(
    lang: 'om' | 'am' | 'en',
    question: string,
    currentView: string,
    selectedCount: number,
    hasScreenshot: boolean
  ): Promise<string> {
    const db = loadDb();
    const activeComp = db.competitions.find((c) => c.status === 'open') || db.competitions[0] || null;
    const compView = activeComp ? computeCompetitionView(activeComp, db.tickets) : null;
    const accounts = db.paymentAccounts || DEFAULT_PAYMENT_ACCOUNTS;

    if (!process.env.GEMINI_API_KEY) {
      return cleanSpokenCurrency(buildQuickLiveFallback(lang, question, compView, accounts, currentView), lang);
    }

    const langInstruction =
      lang === 'am'
        ? 'Reply strictly in pure, respectful, crystal-clear, natural Amharic (አማርኛ) using short complete sentences. Always say "ብር" and NEVER write or say "ETB".'
        : lang === 'en'
          ? 'Reply strictly in clear, natural, respectful English using short complete sentences. Always say "Birr" and NEVER write or say "ETB".'
          : 'Reply strictly in pure, standard, respectful Qubee Afaan Oromo (Oromo language) using short, calm, grammatically correct complete sentences with clear punctuation so it can be read slowly aloud. ALWAYS use "qabduu" for button (NEVER say "qulqulluu" for button). NEVER write or say "ETB" — ALWAYS say "birrii" (e.g. "birrii dhibba lama", "birrii kuma tokko", "birrii kuma kudhan"). Never invent numbers or facts outside LIVE APP FACTS.';

    const systemInstruction = [
      'You are the built-in calm, slow, ultra-clear adult male spoken voice guide for the CARAA BIRRII Telegram Mini App.',
      langInstruction,
      'Your answer will be read VERY SLOWLY ALOUD to a real customer. Write 2 to 3 SHORT, natural, crystal-clear COMPLETE sentences (about 25 to 42 words) with NO markdown, NO bullet points, and NO emojis.',
      'STRICT ACCURACY RULE: ONLY state verified facts from LIVE APP FACTS below. Never guess dates, never invent winners, never promise guaranteed winning, and never confuse buttons ("qabduu"). Finish by stating the exact next step clearly.',
      'LIVE APP FACTS:',
      compView
        ? [
            `- Competition: ${compView.title} (${compView.status})`,
            `- Ticket Range: ${String(compView.startNumber).padStart(3, '0')} to ${String(compView.endNumber).padStart(3, '0')}`,
            `- Ticket Price: ${compView.ticketPrice} Birr per ticket (say "birrii dhibba lama" in Oromo, never "ETB")`,
            `- Remaining Tickets: ${compView.remainingTickets} out of ${compView.totalTickets} (Sold: ${compView.soldTickets}, Pending: ${compView.pendingTickets})`,
            `- Prizes: ${(compView.prizeTiers || []).map((t) => `${t.rank}st=${t.amount} Birr`).join(', ')}`,
            `- Closing Date: ${compView.closingDate.slice(0, 10)}, Draw Date: ${compView.drawDate.slice(0, 10)}`,
          ].join('\n')
        : '- No active competition.',
      `- Official Payment Accounts (${accounts.telebirrName}): Telebirr ${accounts.telebirr}, CBE Bank ${accounts.cbeBank}.`,
      `- Complete Steps: Enter Full Name and Phone -> Tap Tikeetii -> Pick open ticket number(s) -> Send ${compView?.ticketPrice ?? 200} Birr per ticket -> Upload clear payment screenshot -> Tap Ergi.`,
      `- Current Screen: ${currentView}. Selected Tickets: ${selectedCount}. Screenshot Uploaded: ${hasScreenshot ? 'yes' : 'no'}.`,
    ].join('\n');

    try {
      const interaction = await Promise.race([
        ai.interactions.create({
          model: 'gemini-helium',
          input: question,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'minimal' },
          store: false,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('assistant timeout')), 12_000)
        ),
      ]);
      const reply = (interaction.output_text || '').replace(/\s+/g, ' ').trim();
      return cleanSpokenCurrency(reply || buildQuickLiveFallback(lang, question, compView, accounts, currentView), lang);
    } catch (err) {
      console.warn('Voice assistant fast-fallback:', err instanceof Error ? err.message : String(err));
      return cleanSpokenCurrency(buildQuickLiveFallback(lang, question, compView, accounts, currentView), lang);
    }
  }

  app.post('/api/voice-assistant', async (req: Request, res: Response) => {
    const clientIp = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
    if (!checkTtsRateLimit(clientIp)) {
      res.status(429).json({ error: 'Yeroo gabaabaa keessatti gaaffiin baay\'ateera.' });
      return;
    }

    const rawLang = typeof req.body?.lang === 'string' ? req.body.lang.trim().toLowerCase() : 'om';
    const lang: 'om' | 'am' | 'en' = rawLang === 'am' ? 'am' : rawLang === 'en' ? 'en' : 'om';
    const rawQuestion = typeof req.body?.question === 'string' ? req.body.question : '';
    const question = rawQuestion.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
    const currentView = typeof req.body?.view === 'string' ? req.body.view.trim().slice(0, 32) : 'home';
    const selectedCount = Number.isFinite(Number(req.body?.selectedCount)) ? Math.max(0, Math.min(20, Number(req.body.selectedCount))) : 0;
    const hasScreenshot = Boolean(req.body?.hasScreenshot);

    if (!question) {
      res.status(400).json({ error: 'Gaaffii barreessi ykn dubbadhu.' });
      return;
    }

    const reply = await answerVoiceQuestion(lang, question, currentView, selectedCount, hasScreenshot);
    res.json({ reply, lang });
  });

  // Real microphone audio transcription (gemini-3.5-transcribe) + live AI reply
  app.post('/api/voice-assistant/audio', async (req: Request, res: Response) => {
    const clientIp = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
    if (!checkTtsRateLimit(clientIp)) {
      res.status(429).json({ error: 'Yeroo gabaabaa keessatti gaaffiin baay\'ateera.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Maaykiin yeroof hin qophoofne.' });
      return;
    }

    const rawLang = typeof req.body?.lang === 'string' ? req.body.lang.trim().toLowerCase() : 'om';
    const lang: 'om' | 'am' | 'en' = rawLang === 'am' ? 'am' : rawLang === 'en' ? 'en' : 'om';
    const currentView = typeof req.body?.view === 'string' ? req.body.view.trim().slice(0, 32) : 'home';
    const audioDataUrl = typeof req.body?.audioDataUrl === 'string' ? req.body.audioDataUrl : '';
    const match = /^data:(audio\/[a-zA-Z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=]+)$/.exec(audioDataUrl);
    if (!match) {
      res.status(400).json({ error: 'Sagaleen hin argamne. Irra deebii dubbadhaa.' });
      return;
    }

    const mimeType = match[1].toLowerCase();
    const base64Audio = match[2];
    if (base64Audio.length > 5_500_000) {
      res.status(413).json({ error: 'Sagaleen baay\'ee dheeraadha.' });
      return;
    }

    try {
      const transcribe = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: base64Audio,
            mime_type: mimeType,
          },
          {
            type: 'text',
            text:
              lang === 'am'
                ? 'Transcribe this short Amharic voice question accurately. Return only the spoken words.'
                : lang === 'en'
                  ? 'Transcribe this short English voice question accurately. Return only the spoken words.'
                  : 'Transcribe this short Afaan Oromo (Oromo language) voice question accurately. Return only the spoken words.',
          },
        ],
        store: false,
      });
      const transcript = (transcribe.output_text || '').replace(/\s+/g, ' ').trim();
      if (!transcript) {
        res.status(400).json({ error: 'Sagaleen sirriitti hin dhagahamne. Irra deebii dubbadhaa.' });
        return;
      }

      const reply = await answerVoiceQuestion(lang, transcript, currentView, 0, false);
      res.json({ transcript, reply, lang });
    } catch (err) {
      console.warn('Voice audio transcription skipped:', err instanceof Error ? err.message : String(err));
      res.status(502).json({ error: 'Sagalee dubbisuun hin danda\'amne. Qulqulluu gadii tuqaa.' });
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : undefined,
        watch: process.env.DISABLE_HMR === 'true' ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      '/audio',
      express.static(path.join(distPath, 'audio'), { maxAge: '30d', immutable: true })
    );
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), { maxAge: '30d', immutable: true })
    );
    app.use(express.static(distPath, { index: false, maxAge: '1h' }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const readCliFlag = (flag: string): string | undefined => {
    const args = process.argv.slice(2);
    for (let i = 0; i < args.length; i++) {
      if (args[i] === flag && args[i + 1]) return args[i + 1];
      if (args[i].startsWith(`${flag}=`)) return args[i].slice(flag.length + 1);
    }
    return undefined;
  };

  const cliPort = readCliFlag('--port');
  const cliHost = readCliFlag('--host');
  const PORT = Number(cliPort || process.env.PORT || 3000);
  const HOST = cliHost || '0.0.0.0';

  const httpServer = app.listen(PORT, HOST, () => {
    console.log(`CARAA BIRRII server listening on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);

    // Gentle built-in keep-alive ping on Render Free (runs only in production when a public URL is present)
    const keepAliveBase = (process.env.KEEP_ALIVE_URL || process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, '');
    if (process.env.NODE_ENV === 'production' && /^https:\/\//.test(keepAliveBase)) {
      const pingUrl = `${keepAliveBase}/api/health`;
      const interval = setInterval(() => {
        void fetch(pingUrl, {
          method: 'GET',
          signal: AbortSignal.timeout(15000),
        }).catch(() => {});
      }, 10 * 60 * 1000);
      interval.unref?.();
    }
  });
  httpServer.on('error', (err) => {
    console.error('Failed to bind CARAA BIRRII server:', err);
    process.exit(1);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CARAA BIRRII server:', err);
  process.exit(1);
});
