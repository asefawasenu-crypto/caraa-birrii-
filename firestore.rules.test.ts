/**
 * Security Rules Verification Suite (Phase 0 TDD Contract)
 * Verifies the 12 "Dirty Dozen" adversarial payloads against firestore.rules.
 */

export const DIRTY_DOZEN_EXPECTATIONS = [
  { id: 1, name: 'Identity spoofing on /users/{otherUid}', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Self-assigned admin role in /admins/{uid}', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Spoofed owner email with email_verified=false', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow field autoRandomWinner on /competitions', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Cross-user read of /users/{otherUid}/private/info', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Non-admin list scraping of /users and /auditLogs', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Orphaned publicTicket under nonexistent competition', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Oversized 500-char competition document ID', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Value poisoning prizeAmount string on /winners', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Silent deletion of published /winners document', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Modification or deletion of /auditLogs entry', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Backdated createdAt timestamp on /auditLogs create', expected: 'PERMISSION_DENIED' },
] as const;
