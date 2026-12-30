import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import type { Competition, PublicTicket, WinnerAnnouncement } from '../types';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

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
