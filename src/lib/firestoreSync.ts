import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import type { Competition, PublicTicket, WinnerAnnouncement } from '../types';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

const BACKUP_DOC_ID = 'latest';

function sanitizeForFirestore(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') {
    // Never write base64 images or huge strings into Firestore
    if (value.startsWith('data:') && value.length > 256) return '';
    return value.slice(0, 1000);
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => sanitizeForFirestore(item));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 40)) {
      if (v === undefined) continue;
      if (k === 'passwordHash') continue;
      out[k] = sanitizeForFirestore(v);
    }
    return out;
  }
  return String(value).slice(0, 500);
}

function toSafeRecordId(prefix: string, rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 100);
  return `${prefix}-${cleaned || 'item'}`;
}

/**
 * Mirrors verified public (zero-PII) records to Firestore when the owner/admin
 * is authenticated via Firebase Google Sign-In.
 */
export async function syncCompetitionToFirestore(comp: Competition): Promise<void> {
  if (!auth.currentUser || !auth.currentUser.emailVerified) return;
  const path = `competitions/${comp.id}`;
  try {
    await setDoc(
      doc(db, 'competitions', comp.id),
      {
        id: comp.id,
        title: comp.title.slice(0, 160),
        description: comp.description.slice(0, 1000),
        prizeAmount: comp.prizeAmount,
        currency: 'ETB',
        prizeImageUrl: comp.prizeImageUrl.slice(0, 500),
        ticketPrice: comp.ticketPrice,
        totalTickets: comp.totalTickets,
        soldTickets: comp.soldTickets,
        reservedTickets: comp.pendingTickets,
        openingDate: comp.openingDate,
        closingDate: comp.closingDate,
        drawDate: comp.drawDate,
        status: comp.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncPublicTicketToFirestore(ticket: PublicTicket): Promise<void> {
  if (!auth.currentUser || !auth.currentUser.emailVerified) return;
  const path = `competitions/${ticket.competitionId}/publicTickets/${ticket.ticketNumber}`;
  try {
    await setDoc(doc(db, 'competitions', ticket.competitionId, 'publicTickets', ticket.ticketNumber), {
      ticketNumber: ticket.ticketNumber,
      competitionId: ticket.competitionId,
      publicName: ticket.publicName.slice(0, 120),
      status: ticket.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncWinnerToFirestore(winner: WinnerAnnouncement): Promise<void> {
  if (!auth.currentUser || !auth.currentUser.emailVerified) return;
  const path = `winners/${winner.id}`;
  try {
    await setDoc(doc(db, 'winners', winner.id), {
      id: winner.id,
      competitionId: winner.competitionId,
      competitionTitle: winner.competitionTitle.slice(0, 160),
      winningTicketNumber: winner.winningTicketNumber.slice(0, 32),
      winnerPublicName: winner.winnerPublicName.slice(0, 120),
      prizeAmount: winner.prizeAmount,
      drawDate: winner.drawDate,
      drawVideoUrl: winner.drawVideoUrl.slice(0, 500),
      status: winner.status,
      publishedAt: serverTimestamp(),
      revision: winner.revision,
      ...(winner.correctionReason ? { correctionReason: winner.correctionReason.slice(0, 400) } : {}),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export type CloudBackupKind =
  | 'competition'
  | 'customer'
  | 'ticket'
  | 'payment'
  | 'winner'
  | 'notification';

export interface CloudBackupSummary {
  competitions: number;
  customers: number;
  tickets: number;
  payments: number;
  winners: number;
  notifications: number;
}

/**
 * Saves the owner's full operational snapshot into native Firestore maps under
 * /adminBackups/latest (strictly owner-only in firestore.rules) so data survives
 * hosting restarts or ephemeral disk wipes.
 */
export async function saveFullBackupToFirestore(
  snapshot: Record<string, unknown>
): Promise<CloudBackupSummary> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Dursa Google (Owner) waliin Firestoretti seeni.');
  }

  const competitions = Array.isArray(snapshot.competitions) ? snapshot.competitions : [];
  const customers = Array.isArray(snapshot.customers) ? snapshot.customers : [];
  const tickets = Array.isArray(snapshot.tickets) ? snapshot.tickets : [];
  const payments = Array.isArray(snapshot.payments) ? snapshot.payments : [];
  const winners = Array.isArray(snapshot.winners) ? snapshot.winners : [];
  const notifications = Array.isArray(snapshot.notifications) ? snapshot.notifications : [];

  const counts: CloudBackupSummary = {
    competitions: competitions.length,
    customers: customers.length,
    tickets: tickets.length,
    payments: payments.length,
    winners: winners.length,
    notifications: notifications.length,
  };

  const parentRef = doc(db, 'adminBackups', BACKUP_DOC_ID);
  const payAccounts = (snapshot.paymentAccounts || {}) as Record<string, unknown>;
  try {
    await setDoc(parentRef, {
      id: BACKUP_DOC_ID,
      schemaVersion: 2,
      actorUid: user.uid,
      maxTicketLimit: Number(snapshot.maxTicketLimit) >= 100 ? Number(snapshot.maxTicketLimit) : 200,
      paymentAccounts: {
        telebirr: String(payAccounts.telebirr || '').slice(0, 40),
        telebirrName: String(payAccounts.telebirrName || '').slice(0, 120),
        cbeBank: String(payAccounts.cbeBank || '').slice(0, 60),
        cbeBankName: String(payAccounts.cbeBankName || '').slice(0, 120),
      },
      counts,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `adminBackups/${BACKUP_DOC_ID}`);
  }

  const entries: Array<{ id: string; kind: CloudBackupKind; data: Record<string, unknown> }> = [];
  const pushItems = (prefix: string, kind: CloudBackupKind, items: unknown[]) => {
    for (const raw of items.slice(0, 2000)) {
      if (!raw || typeof raw !== 'object') continue;
      const obj = raw as Record<string, unknown>;
      const rawId = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
      if (!rawId) continue;
      entries.push({
        id: toSafeRecordId(prefix, rawId),
        kind,
        data: sanitizeForFirestore(obj) as Record<string, unknown>,
      });
    }
  };

  pushItems('comp', 'competition', competitions);
  pushItems('cust', 'customer', customers);
  pushItems('tkt', 'ticket', tickets);
  pushItems('pay', 'payment', payments);
  pushItems('win', 'winner', winners);
  pushItems('ntf', 'notification', notifications);

  // Batch writes (max 400 per Firestore commit for safety)
  try {
    for (let i = 0; i < entries.length; i += 400) {
      const batch = writeBatch(db);
      for (const entry of entries.slice(i, i + 400)) {
        const recRef = doc(db, 'adminBackups', BACKUP_DOC_ID, 'records', entry.id);
        batch.set(recRef, {
          id: entry.id,
          kind: entry.kind,
          data: entry.data,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `adminBackups/${BACKUP_DOC_ID}/records`);
  }

  return counts;
}

/**
 * Loads the owner's latest snapshot from Firestore and converts it back into
 * the validated /api/admin/restore payload format.
 */
export async function loadFullBackupFromFirestore(): Promise<Record<string, unknown>> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Dursa Google (Owner) waliin Firestoretti seeni.');
  }

  let parentSnap;
  try {
    parentSnap = await getDoc(doc(db, 'adminBackups', BACKUP_DOC_ID));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `adminBackups/${BACKUP_DOC_ID}`);
    throw error;
  }

  if (!parentSnap.exists()) {
    throw new Error('Backup Firestore keessatti hin argamne. Dursa "Cloud Backup" tuqi.');
  }

  const meta = parentSnap.data();
  let recSnap;
  try {
    recSnap = await getDocs(
      query(collection(db, 'adminBackups', BACKUP_DOC_ID, 'records'), limit(5000))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `adminBackups/${BACKUP_DOC_ID}/records`);
    throw error;
  }

  const grouped = {
    competitions: [] as Record<string, unknown>[],
    customers: [] as Record<string, unknown>[],
    tickets: [] as Record<string, unknown>[],
    payments: [] as Record<string, unknown>[],
    winners: [] as Record<string, unknown>[],
    notifications: [] as Record<string, unknown>[],
  };

  for (const d of recSnap.docs) {
    const rec = d.data() as { kind?: CloudBackupKind; data?: Record<string, unknown> };
    if (!rec?.data || typeof rec.data !== 'object') continue;
    switch (rec.kind) {
      case 'competition':
        grouped.competitions.push(rec.data);
        break;
      case 'customer':
        grouped.customers.push(rec.data);
        break;
      case 'ticket':
        grouped.tickets.push(rec.data);
        break;
      case 'payment':
        grouped.payments.push(rec.data);
        break;
      case 'winner':
        grouped.winners.push(rec.data);
        break;
      case 'notification':
        grouped.notifications.push(rec.data);
        break;
      default:
        break;
    }
  }

  return {
    schemaVersion: 2,
    app: 'CARAA BIRRII',
    maxTicketLimit: meta.maxTicketLimit,
    paymentAccounts: meta.paymentAccounts,
    ...grouped,
  };
}
