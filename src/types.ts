export type CompetitionStatus = 'upcoming' | 'open' | 'closed' | 'drawn' | 'published';

export type TicketStatus = 'pending' | 'verified' | 'cancelled';

export type PaymentMethod = 'telebirr' | 'cbe_birr' | 'bank_transfer' | 'chapa';

export type WinnerStatus = 'published' | 'corrected';

export type AdminRole = 'SUPER_ADMIN' | 'ADMIN' | 'PAYMENT_ADMIN' | 'VIDEO_ADMIN';

export interface PrizeTier {
  rank: 1 | 2 | 3;
  label: string;
  amount: number;
}

export interface PaymentAccounts {
  telebirr: string;
  telebirrName: string;
  cbeBank: string;
  cbeBankName: string;
}

export interface AdminSessionInfo {
  id: string;
  username: string;
  fullName: string;
  role: AdminRole;
}

export interface AdminAccount {
  id: string;
  username: string;
  fullName: string;
  role: AdminRole;
  active: boolean;
  createdAt: string;
  createdBy: string;
  lastLoginAt?: string;
}

export interface Competition {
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
  // Server-computed dynamic progress fields
  soldTickets: number;
  pendingTickets: number;
  remainingTickets: number;
  percentSold: number;
  percentRemaining: number;
  isOpenForPurchase: boolean;
}

export interface PublicTicket {
  ticketNumber: string;
  competitionId: string;
  publicName: string;
  status: TicketStatus;
  updatedAt: string;
}

export interface TicketRecord {
  id: string;
  competitionId: string;
  competitionTitle: string;
  ticketNumber: string;
  customerId: string;
  customerPublicName: string;
  paymentId: string;
  price: number;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptCheckInfo {
  provider: string;
  detectedAmount: number;
  detectedRecipient: string;
  detectedRef?: string;
  statusText: string;
  verifiedAt: string;
}

export interface PaymentRecord {
  id: string;
  competitionId: string;
  competitionTitle: string;
  customerId: string;
  ticketNumbers: string[];
  amount: number;
  method: PaymentMethod;
  reference: string;
  screenshotUrl?: string;
  screenshotHash?: string;
  receiptCheck?: ReceiptCheckInfo;
  status: TicketStatus;
  createdAt: string;
  verifiedAt?: string;
  verifiedBy?: string;
  note?: string;
}

export interface CustomerPublic {
  id: string;
  publicDisplayName: string;
}

export interface CustomerPrivate {
  id: string;
  fullName: string;
  publicDisplayName: string;
  phone: string;
  phoneVerified: boolean;
  telegramUserId?: string;
  telegramUsername?: string;
  avatarUrl?: string;
  createdAt: string;
}

export interface CustomerAdminView extends CustomerPrivate {
  ticketNumbers: string[];
  verifiedTicketCount: number;
  totalSpent: number;
}

export interface WinnerAnnouncement {
  id: string;
  competitionId: string;
  competitionTitle: string;
  winningTicketNumber: string;
  winnerPublicName: string;
  prizeAmount: number;
  prizeRank?: 1 | 2 | 3;
  prizeLabel?: string;
  drawDate: string;
  drawVideoUrl: string;
  status: WinnerStatus;
  publishedAt: string;
  revision: number;
  correctionReason?: string;
}

export interface WinnerAdminView extends WinnerAnnouncement {
  winnerFullName: string;
  winnerPhone: string;
  ticketId: string;
}

export interface AuditLog {
  id: string;
  action: string;
  actor: string;
  actorName?: string;
  actorRole?: AdminRole | 'customer' | 'system';
  targetType: string;
  targetId: string;
  summary: string;
  previousSnapshot?: Record<string, unknown>;
  createdAt: string;
}

export interface AdminDashboardPayload {
  currentAdmin: AdminSessionInfo;
  admins: AdminAccount[];
  maxTicketLimit: number;
  paymentAccounts: PaymentAccounts;
  competitions: Competition[];
  customers: CustomerAdminView[];
  payments: (PaymentRecord & { customerFullName: string; customerPhone: string })[];
  tickets: (TicketRecord & { customerFullName: string; customerPhone: string })[];
  winners: WinnerAdminView[];
  auditLogs: AuditLog[];
  smsConfigured: boolean;
  adminAuthMode: 'env' | 'claimed';
}

export interface CustomerNotification {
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

export interface SmsDispatchInfo {
  phone: string;
  text: string;
  smsLink: string;
  sent: boolean;
  mode: 'afromessage' | 'manual_ready';
}

export interface AdminStatusPayload {
  needsSetup: boolean;
  configuredViaEnv: boolean;
}

export type AppView = 'home' | 'tickets' | 'winners' | 'history' | 'account' | 'admin';

export const DEFAULT_PAYMENT_ACCOUNTS: PaymentAccounts = {
  telebirr: '0910030367',
  telebirrName: 'Ashenafi Zeleke',
  cbeBank: '1000709048191',
  cbeBankName: 'Ashenafi Zeleke',
};

export const DEFAULT_PRIZE_IMAGE = '/assets/birr-hero-dark.jpg';
export const DEFAULT_BACKDROP_IMAGE = '/assets/birr-backdrop-dark.jpg';
export const DEFAULT_LOGO_IMAGE = '/assets/birr-200-logo.jpg';
