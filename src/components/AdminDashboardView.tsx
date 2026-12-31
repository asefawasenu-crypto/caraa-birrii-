import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  Eye,
  Lock,
  LogOut,
  MessageSquare,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { api, fileToDataUrl, formatDateOm, formatEtb } from '../lib/api';
import { auth, signInAdminWithGoogle, signOutFirebase } from '../lib/firebase';
import {
  loadFullBackupFromFirestore,
  saveFullBackupToFirestore,
  syncCompetitionToFirestore,
  syncWinnerToFirestore,
} from '../lib/firestoreSync';
import { ProfileAvatar } from './ProfileAvatar';
import {
  DEFAULT_PRIZE_IMAGE,
  type AdminDashboardPayload,
  type AdminRole,
  type AdminStatusPayload,
  type Competition,
  type SmsDispatchInfo,
  type WinnerAdminView,
} from '../types';

interface AdminDashboardViewProps {
  adminToken: string | null;
  onAdminAuthenticated: (token: string) => void;
  onAdminLogout: () => void;
  onPublicDataChanged: () => Promise<void>;
}

type AdminTab = 'competitions' | 'payments' | 'customers' | 'draw' | 'admins' | 'audit';

const ROLE_LABELS: Record<AdminRole, string> = {
  SUPER_ADMIN: 'SUPER ADMIN — To\'annoo Guutuu',
  ADMIN: 'ADMIN — Tikeetii fi Kaffaltii',
  PAYMENT_ADMIN: 'PAYMENT ADMIN — Mirkaneessa Kaffaltii',
  VIDEO_ADMIN: 'VIDEO ADMIN — Viidiyoo fi Mo\'attoota',
};

export function AdminDashboardView({
  adminToken,
  onAdminAuthenticated,
  onAdminLogout,
  onPublicDataChanged,
}: AdminDashboardViewProps) {
  const [status, setStatus] = useState<AdminStatusPayload | null>(null);
  const [loginUsername, setLoginUsername] = useState('');
  const [ownerFullName, setOwnerFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<AdminTab>('competitions');
  const [dashboard, setDashboard] = useState<AdminDashboardPayload | null>(null);
  const [loadingDash, setLoadingDash] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [bannerErr, setBannerErr] = useState<string | null>(null);
  const [lastSms, setLastSms] = useState<SmsDispatchInfo | null>(null);
  const [smsCopied, setSmsCopied] = useState(false);
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'all' | 'pending' | 'verified' | 'cancelled'>('all');
  const [paymentSearch, setPaymentSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [firebaseEmail, setFirebaseEmail] = useState<string | null>(auth.currentUser?.email || null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<{
    source: 'json' | 'firestore';
    label: string;
    payload: Record<string, unknown>;
  } | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);

  // Competition & ticket range form state
  const [editingCompId, setEditingCompId] = useState<string | null>(null);
  const [cTitle, setCTitle] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cPrize1, setCPrize1] = useState('10000');
  const [cPrize2, setCPrize2] = useState('1000');
  const [cPrize3, setCPrize3] = useState('200');
  const [cPrice, setCPrice] = useState('200');
  const [cStartNum, setCStartNum] = useState('1');
  const [cEndNum, setCEndNum] = useState('100');
  const [cImage, setCImage] = useState(DEFAULT_PRIZE_IMAGE);
  const [cOpen, setCOpen] = useState('');
  const [cClose, setCClose] = useState('');
  const [cDraw, setCDraw] = useState('');
  const [cStatus, setCStatus] = useState('open');
  const [uploadingImage, setUploadingImage] = useState(false);

  // SUPER_ADMIN global settings
  const [limitInput, setLimitInput] = useState('200');
  const [telebirrInput, setTelebirrInput] = useState('0910030367');
  const [telebirrNameInput, setTelebirrNameInput] = useState('Ashenafi Zeleke');
  const [cbeInput, setCbeInput] = useState('1000709048191');
  const [cbeNameInput, setCbeNameInput] = useState('Ashenafi Zeleke');
  const [copiedLink, setCopiedLink] = useState(false);

  // ADD ADMIN state (SUPER_ADMIN only)
  const [newAdmName, setNewAdmName] = useState('');
  const [newAdmUser, setNewAdmUser] = useState('');
  const [newAdmPass, setNewAdmPass] = useState('');
  const [newAdmRole, setNewAdmRole] = useState<AdminRole>('PAYMENT_ADMIN');

  // Audit filter by admin
  const [auditFilterActor, setAuditFilterActor] = useState<string>('all');

  // Physical Draw Recorder state
  const [drawCompId, setDrawCompId] = useState('');
  const [drawPrizeRank, setDrawPrizeRank] = useState<1 | 2 | 3>(1);
  const [drawTicketNum, setDrawTicketNum] = useState('');
  const [lookedUp, setLookedUp] = useState<{
    eligible: boolean;
    owner: { fullName: string; publicDisplayName: string; phone: string };
    prizeAmount: number;
    ticketNumber: string;
  } | null>(null);
  const [drawWinnerName, setDrawWinnerName] = useState('');
  const [drawPrizeAmount, setDrawPrizeAmount] = useState('');
  const [drawDate, setDrawDate] = useState('');
  const [drawVideoUrl, setDrawVideoUrl] = useState('');
  const [uploadingVideo, setUploadingVideo] = useState(false);

  // Audited correction state
  const [correctingWinner, setCorrectingWinner] = useState<WinnerAdminView | null>(null);
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionVideoUrl, setCorrectionVideoUrl] = useState('');

  // Receipt screenshot preview modal
  const [viewingPayment, setViewingPayment] = useState<
    (AdminDashboardPayload['payments'][number]) | null
  >(null);

  useEffect(() => {
    api.getAdminStatus().then(setStatus).catch(() => {});
  }, []);

  const loadDashboard = async (token: string, silent = false) => {
    if (!silent) setLoadingDash(true);
    try {
      const data = await api.getAdminDashboard(token);
      setDashboard(data);
      if (!silent) {
        setLimitInput(String(data.maxTicketLimit));
        setTelebirrInput(data.paymentAccounts.telebirr);
        setTelebirrNameInput(data.paymentAccounts.telebirrName);
        setCbeInput(data.paymentAccounts.cbeBank);
        setCbeNameInput(data.paymentAccounts.cbeBankName);

        if (!drawCompId && data.competitions.length > 0) {
          setDrawCompId(data.competitions[0].id);
          setDrawPrizeAmount(
            String(data.competitions[0].prizeTiers?.[0]?.amount || data.competitions[0].prizeAmount)
          );
        }

        // Default tab to first allowed tab for this admin's role
        const role = data.currentAdmin.role;
        if (role === 'PAYMENT_ADMIN') setTab('payments');
        else if (role === 'VIDEO_ADMIN') setTab('draw');
      }
    } catch (err) {
      if (!silent) {
        setBannerErr(err instanceof Error ? err.message : 'Daataa bulchaa fe\'uu hin dandeenye.');
      }
    } finally {
      if (!silent) setLoadingDash(false);
    }
  };

  useEffect(() => {
    if (!adminToken) return;
    void loadDashboard(adminToken, false);
    const syncAdmin = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void loadDashboard(adminToken, true);
    };
    const interval = window.setInterval(syncAdmin, 15000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncAdmin();
    };
    window.addEventListener('focus', syncAdmin);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', syncAdmin);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [adminToken]);

  const toDatetimeLocal = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const resetCompForm = () => {
    setEditingCompId(null);
    setCTitle('');
    setCDesc('');
    setCPrize1('10000');
    setCPrize2('1000');
    setCPrize3('200');
    setCPrice('200');
    setCStartNum('1');
    setCEndNum('100');
    setCImage(DEFAULT_PRIZE_IMAGE);
    const now = new Date();
    setCOpen(toDatetimeLocal(now.toISOString()));
    setCClose(toDatetimeLocal(new Date(now.getTime() + 14 * 86400000).toISOString()));
    setCDraw(toDatetimeLocal(new Date(now.getTime() + 15 * 86400000).toISOString()));
    setCStatus('open');
  };

  useEffect(() => {
    if (!cOpen) resetCompForm();
  }, []);

  const populateEditComp = (c: Competition) => {
    setEditingCompId(c.id);
    setCTitle(c.title);
    setCDesc(c.description);
    setCPrize1(String(c.prizeTiers?.[0]?.amount ?? c.prizeAmount));
    setCPrize2(String(c.prizeTiers?.[1]?.amount ?? 0));
    setCPrize3(String(c.prizeTiers?.[2]?.amount ?? 0));
    setCPrice(String(c.ticketPrice));
    setCStartNum(String(c.startNumber));
    setCEndNum(String(c.endNumber));
    setCImage(c.prizeImageUrl);
    setCOpen(toDatetimeLocal(c.openingDate));
    setCClose(toDatetimeLocal(c.closingDate));
    setCDraw(toDatetimeLocal(c.drawDate));
    setCStatus(c.status);
    setBannerMsg(null);
    setBannerErr(null);
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setAuthError('Jecha darbii lamaan wal hin siman.');
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await api.setupAdmin(password, ownerFullName.trim() || undefined);
      setPassword('');
      setConfirmPassword('');
      onAdminAuthenticated(res.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Qopheessuu hin dandeenye.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await api.loginAdmin(password, loginUsername);
      setPassword('');
      onAdminAuthenticated(res.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Seenuu hin dandeenye.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePrizeImageUpload = async (file: File | undefined) => {
    if (!file || !adminToken) return;
    setUploadingImage(true);
    setBannerErr(null);
    try {
      const dataUrl = await fileToDataUrl(file);
      const uploaded = await api.uploadMedia(adminToken, dataUrl);
      setCImage(uploaded.url);
      setBannerMsg('Suuraan badhaasaa milkaa\'inaan ol-ka\'ameera.');
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Suuraa ol-kaa\'uu hin dandeenye.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleDrawVideoUpload = async (file: File | undefined) => {
    if (!file || !adminToken) return;
    setUploadingVideo(true);
    setBannerErr(null);
    try {
      const dataUrl = await fileToDataUrl(file);
      const uploaded = await api.uploadMedia(adminToken, dataUrl);
      setDrawVideoUrl(uploaded.url);
      setBannerMsg('Viidiyoon carraa milkaa\'inaan ol-ka\'ameera.');
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Viidiyoo ol-kaa\'uu hin dandeenye.');
    } finally {
      setUploadingVideo(false);
    }
  };

  const handleSaveCompetition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setBannerErr(null);
    setBannerMsg(null);
    try {
      const prizeTiers = [
        { rank: 1 as const, label: 'Badhaasa 1ffaa (Guddaa)', amount: Number(cPrize1) || 0 },
        { rank: 2 as const, label: 'Badhaasa 2ffaa', amount: Number(cPrize2) || 0 },
        { rank: 3 as const, label: 'Badhaasa 3ffaa', amount: Number(cPrize3) || 0 },
      ];
      const payload = {
        title: cTitle,
        description: cDesc,
        prizeAmount: Number(cPrize1),
        prizeTiers,
        prizeImageUrl: cImage,
        ticketPrice: Number(cPrice),
        startNumber: Number(cStartNum),
        endNumber: Number(cEndNum),
        openingDate: cOpen,
        closingDate: cClose,
        drawDate: cDraw,
        status: cStatus,
      };
      const res = editingCompId
        ? await api.updateCompetition(adminToken, editingCompId, payload)
        : await api.createCompetition(adminToken, payload);
      setBannerMsg(editingCompId ? 'Dorgommii fi lakkoofsi tikeetii fooyya\'eera.' : 'Dorgommii haaraan uumameera.');
      void syncCompetitionToFirestore(res.competition).catch(() => {});
      resetCompForm();
      await Promise.all([loadDashboard(adminToken), onPublicDataChanged()]);
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Dorgommii ol-kaa\'uu hin dandeenye.');
    }
  };

  const handleQuickAddTickets = async (comp: Competition, addCount: number) => {
    if (!adminToken) return;
    setBannerErr(null);
    setBannerMsg(null);
    try {
      await api.updateCompetition(adminToken, comp.id, {
        startNumber: comp.startNumber,
        endNumber: comp.endNumber + addCount,
      });
      setBannerMsg(`Tikeetii dabalataa ${addCount} dabalamera (${comp.startNumber}–${comp.endNumber + addCount}).`);
      await Promise.all([loadDashboard(adminToken), onPublicDataChanged()]);
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Tikeetii dabaluu hin dandeenye.');
    }
  };

  const handleQuickCloseComp = async (id: string) => {
    if (!adminToken) return;
    try {
      await api.updateCompetition(adminToken, id, { status: 'closed' });
      setBannerMsg('Gurgurtaan tikeetii cufameera.');
      await Promise.all([loadDashboard(adminToken), onPublicDataChanged()]);
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Cufuu hin dandeenye.');
    }
  };

  const handleUpdateLimit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setBannerErr(null);
    setBannerMsg(null);
    try {
      const res = await api.updateMaxTicketLimit(adminToken, Number(limitInput));
      setBannerMsg(`Daangaan tikeetii olaanaan gara ${res.maxTicketLimit}tti ol-guddifameera.`);
      await loadDashboard(adminToken);
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Daangaa jijjiiruu hin dandeenye.');
    }
  };

  const handleUpdatePaymentAccounts = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setBannerErr(null);
    setBannerMsg(null);
    try {
      await api.updatePaymentAccounts(adminToken, {
        telebirr: telebirrInput,
        telebirrName: telebirrNameInput,
        cbeBank: cbeInput,
        cbeBankName: cbeNameInput,
      });
      setBannerMsg('Lakkoofsi akkaawuntii Telebirr / CBE haaromfameera.');
      await Promise.all([loadDashboard(adminToken), onPublicDataChanged()]);
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Akkaawuntii haaromsuu hin dandeenye.');
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setBannerErr(null);
    setBannerMsg(null);
    try {
      const res = await api.createAdminAccount(adminToken, {
        fullName: newAdmName,
        username: newAdmUser,
        password: newAdmPass,
        role: newAdmRole,
      });
      setBannerMsg(`Bulchaa haaraan ${res.admin.fullName} (@${res.admin.username} · ${res.admin.role}) dabalameera.`);
      setNewAdmName('');
      setNewAdmUser('');
      setNewAdmPass('');
      await loadDashboard(adminToken);
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Bulchaa dabaluu hin dandeenye.');
    }
  };

  const handleToggleAdmin = async (id: string, active: boolean) => {
    if (!adminToken) return;
    setBannerErr(null);
    try {
      await api.updateAdminAccount(adminToken, id, { active });
      setBannerMsg(active ? 'Bulchaan deebi\'ee banameera (Active).' : 'Bulchaan dhaabameera (Deactivated).');
      await loadDashboard(adminToken);
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Fooyyessuu hin dandeenye.');
    }
  };

  const handleChangeAdminRole = async (id: string, role: AdminRole) => {
    if (!adminToken) return;
    setBannerErr(null);
    try {
      await api.updateAdminAccount(adminToken, id, { role });
      setBannerMsg(`Gaheen bulchaa gara ${role}tti jijjiirameera.`);
      await loadDashboard(adminToken);
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Gahee jijjiiruu hin dandeenye.');
    }
  };

  const handleRemoveAdmin = async (id: string, name: string) => {
    if (!adminToken) return;
    setBannerErr(null);
    try {
      await api.deleteAdminAccount(adminToken, id);
      setBannerMsg(`Hayyamni bulchaa ${name} haqameera.`);
      await loadDashboard(adminToken);
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Haquu hin dandeenye.');
    }
  };

  const handleVerifyPayment = async (paymentId: string, decision: 'verified' | 'cancelled') => {
    if (!adminToken) return;
    setBannerErr(null);
    setBannerMsg(null);
    try {
      const res = await api.verifyPayment(adminToken, paymentId, decision);
      setBannerMsg(
        decision === 'verified'
          ? 'Kaffaltiin mirkanaa\'eera (Approved).'
          : 'Kaffaltiin haqameera (Rejected).'
      );
      if (res.sms) {
        setLastSms(res.sms);
        setSmsCopied(false);
      }
      await Promise.all([loadDashboard(adminToken), onPublicDataChanged()]);
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Mirkaneessuu hin dandeenye.');
    }
  };

  const handleLookupTicket = async () => {
    if (!adminToken || !drawCompId || !drawTicketNum.trim()) return;
    setBannerErr(null);
    setLookedUp(null);
    try {
      const res = await api.lookupTicket(adminToken, drawCompId, drawTicketNum.trim());
      setLookedUp({
        eligible: res.eligible,
        owner: res.owner,
        prizeAmount: res.prizeAmount,
        ticketNumber: res.ticket.ticketNumber,
      });
      setDrawWinnerName(res.owner.fullName);
      const comp = dashboard?.competitions.find((c) => c.id === drawCompId);
      const tier = comp?.prizeTiers?.find((t) => t.rank === drawPrizeRank);
      setDrawPrizeAmount(String(tier?.amount || res.prizeAmount));
      if (!drawDate) setDrawDate(toDatetimeLocal(new Date().toISOString()));
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Tikeetii barbaaduu hin dandeenye.');
    }
  };

  const handlePublishWinner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !lookedUp || !lookedUp.eligible) {
      setBannerErr('Dura tikeetii kaffalame (Approved) mirkaneessi.');
      return;
    }
    setBannerErr(null);
    setBannerMsg(null);
    try {
      const comp = dashboard?.competitions.find((c) => c.id === drawCompId);
      const tier = comp?.prizeTiers?.find((t) => t.rank === drawPrizeRank);
      const res = await api.publishWinner(adminToken, {
        competitionId: drawCompId,
        winningTicketNumber: lookedUp.ticketNumber,
        winnerName: drawWinnerName,
        prizeAmount: Number(drawPrizeAmount),
        prizeRank: drawPrizeRank,
        prizeLabel: tier?.label || `Badhaasa ${drawPrizeRank}ffaa`,
        drawDate: drawDate || new Date().toISOString(),
        drawVideoUrl,
      });
      setBannerMsg('CARAAWWAN BAHAN irratti milkaa\'inaan maxxanfameera!');
      if (res.sms) {
        setLastSms(res.sms);
        setSmsCopied(false);
      }
      void syncWinnerToFirestore({
        id: res.winner.id,
        competitionId: res.winner.competitionId,
        competitionTitle: res.winner.competitionTitle,
        winningTicketNumber: res.winner.winningTicketNumber,
        winnerPublicName: res.winner.winnerPublicName,
        prizeAmount: res.winner.prizeAmount,
        drawDate: res.winner.drawDate,
        drawVideoUrl: res.winner.drawVideoUrl,
        status: res.winner.status,
        publishedAt: res.winner.publishedAt,
        revision: res.winner.revision,
      }).catch(() => {});
      setLookedUp(null);
      setDrawTicketNum('');
      setDrawVideoUrl('');
      await Promise.all([loadDashboard(adminToken), onPublicDataChanged()]);
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Maxxansuu hin dandeenye.');
    }
  };

  const handleCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !correctingWinner) return;
    setBannerErr(null);
    setBannerMsg(null);
    try {
      await api.correctWinner(adminToken, correctingWinner.id, {
        correctionReason,
        drawVideoUrl: correctionVideoUrl || undefined,
      });
      setBannerMsg('Sirreeffamni sababa isaa waliin galmee auditii keessatti galmaa\'eera.');
      setCorrectingWinner(null);
      setCorrectionReason('');
      setCorrectionVideoUrl('');
      await Promise.all([loadDashboard(adminToken), onPublicDataChanged()]);
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Sirreessuu hin dandeenye.');
    }
  };

  const handleDownloadBackup = async () => {
    if (!adminToken) return;
    try {
      const res = await fetch('/api/admin/backup', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Backup download hin dandeenye.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `caraa-birrii-backup-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Backup buusuu hin dandeenye.');
    }
  };

  const handleGoogleCloudSync = async () => {
    try {
      if (firebaseEmail) {
        await signOutFirebase();
        setFirebaseEmail(null);
      } else {
        const cred = await signInAdminWithGoogle();
        setFirebaseEmail(cred.user.email || 'Google');
        setBannerMsg('Firebase Cloud sync qophaa\'eera.');
      }
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Google Sign-In hin milkoofne.');
    }
  };

  const handleCloudBackup = async () => {
    if (!adminToken) return;
    setBannerErr(null);
    setBannerMsg(null);
    setCloudBusy(true);
    try {
      let email = firebaseEmail;
      if (!auth.currentUser) {
        const cred = await signInAdminWithGoogle();
        email = cred.user.email || 'Google';
        setFirebaseEmail(email);
      }
      const snapshot = await api.getBackupSnapshot(adminToken);
      const counts = await saveFullBackupToFirestore(snapshot);
      setBannerMsg(
        `Backup Firestore Cloud keessatti olkaa'ameera: dorgommii ${counts.competitions}, maamila ${counts.customers}, tikeetii ${counts.tickets}, kaffaltii ${counts.payments}, mo'ataa ${counts.winners}.`
      );
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Backup Firestore hin milkoofne.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handlePrepareCloudRestore = async () => {
    if (!adminToken) return;
    setBannerErr(null);
    setBannerMsg(null);
    setCloudBusy(true);
    try {
      if (!auth.currentUser) {
        const cred = await signInAdminWithGoogle();
        setFirebaseEmail(cred.user.email || 'Google');
      }
      const payload = await loadFullBackupFromFirestore();
      setPendingRestore({
        source: 'firestore',
        label: 'Firestore Cloud Backup',
        payload,
      });
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Firestore irraa dubbisuu hin dandeenye.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleBackupFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBannerErr(null);
    setBannerMsg(null);
    try {
      if (file.size > 25 * 1024 * 1024) {
        throw new Error('Faayilli backup 25MB caaluu hin qabu.');
      }
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        !Array.isArray(parsed.competitions) ||
        !Array.isArray(parsed.customers) ||
        !Array.isArray(parsed.tickets) ||
        !Array.isArray(parsed.payments) ||
        !Array.isArray(parsed.winners)
      ) {
        throw new Error('Faayilli JSON kun backup CARAA BIRRII sirrii miti.');
      }
      setPendingRestore({
        source: 'json',
        label: file.name,
        payload: parsed,
      });
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Faayila backup dubbisuu hin dandeenye.');
    }
  };

  const handleConfirmRestore = async () => {
    if (!adminToken || !pendingRestore) return;
    setRestoreBusy(true);
    setBannerErr(null);
    setBannerMsg(null);
    try {
      const res = await api.restoreBackup(adminToken, pendingRestore.payload);
      setBannerMsg(
        `Daataan "${pendingRestore.label}" irraa deebifameera: dorgommii ${res.restored.competitions}, maamila ${res.restored.customers}, tikeetii ${res.restored.tickets}, kaffaltii ${res.restored.payments}, mo'ataa ${res.restored.winners}.`
      );
      setPendingRestore(null);
      await Promise.all([loadDashboard(adminToken), onPublicDataChanged()]);
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Daataa deebisuu hin dandeenye.');
    } finally {
      setRestoreBusy(false);
    }
  };

  // --- Admin Login / First-Run Owner Setup Gate ---
  if (!adminToken) {
    return (
      <section className="max-w-md mx-auto px-4 sm:px-6 py-14 pb-24">
        <div className="bg-[#0B1F16] border border-[#F0C65C]/25 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-[#F0C65C]">
              <Lock className="w-4 h-4" />
              <span>Bulchiinsa Hayyamame Qofa</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-[#FAF9F3]">
              {status?.needsSetup ? 'Abbaa Sirnaa (SUPER ADMIN) Qopheessi' : 'Gara Bulchiinsaa Seeni'}
            </h1>
            <p className="text-xs text-[#C6D4CC] leading-relaxed">
              {status?.needsSetup
                ? 'Yeroo jalqabaaf jecha darbii cimaa SUPER ADMIN qopheeffadhu. Sana booda bulchoota biroo (ADMIN, PAYMENT ADMIN, VIDEO ADMIN) dabaluu dandeessa.'
                : 'Abbaan sirnaa "owner" ykn duwwaa dhiisee seena; bulchoonni dabalataa maqaa fayyadamaa (username) fi jecha darbii mataasaanii fayyadamu.'}
            </p>
          </div>

          {authError && (
            <div className="p-3 rounded-xl bg-red-950/50 border border-red-500/40 text-xs text-red-200">
              {authError}
            </div>
          )}

          {status?.needsSetup ? (
            <form onSubmit={handleSetup} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="setup-name" className="block text-xs text-[#C6D4CC]">
                  Maqaa Abbaa Sirnaa (dirqama miti)
                </label>
                <input
                  id="setup-name"
                  type="text"
                  value={ownerFullName}
                  onChange={(e) => setOwnerFullName(e.target.value)}
                  placeholder="Abbaa Sirnaa (SUPER ADMIN)"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-sm text-[#FAF9F3] focus:outline-none focus:border-[#F0C65C]"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="setup-pw" className="block text-xs text-[#C6D4CC]">
                  Jecha Darbii SUPER ADMIN (8+)
                </label>
                <input
                  id="setup-pw"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-sm text-[#FAF9F3] focus:outline-none focus:border-[#F0C65C]"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="setup-pw2" className="block text-xs text-[#C6D4CC]">
                  Irra Deebiin Mirkaneessi
                </label>
                <input
                  id="setup-pw2"
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-sm text-[#FAF9F3] focus:outline-none focus:border-[#F0C65C]"
                />
              </div>
              <button
                type="submit"
                disabled={authBusy}
                className="w-full min-h-[48px] rounded-xl bg-[#F0C65C] text-[#06160F] text-sm font-semibold hover:bg-[#F7D774] disabled:opacity-50 cursor-pointer"
              >
                {authBusy ? 'Qophaa\'aa jira...' : 'Qopheessiitii Seeni'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="admin-user" className="block text-xs text-[#C6D4CC]">
                  Maqaa Fayyadamaa / Username (Abbaa Sirnaaf duwwaa dhiisi)
                </label>
                <input
                  id="admin-user"
                  type="text"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="owner"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-sm text-[#FAF9F3] focus:outline-none focus:border-[#F0C65C]"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="admin-pw" className="block text-xs text-[#C6D4CC]">
                  Jecha Darbii
                </label>
                <input
                  id="admin-pw"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-sm text-[#FAF9F3] focus:outline-none focus:border-[#F0C65C]"
                />
              </div>
              <button
                type="submit"
                disabled={authBusy}
                className="w-full min-h-[48px] rounded-xl bg-[#F0C65C] text-[#06160F] text-sm font-semibold hover:bg-[#F7D774] disabled:opacity-50 cursor-pointer"
              >
                {authBusy ? 'Seenaa jira...' : 'Seeni'}
              </button>
            </form>
          )}
        </div>
      </section>
    );
  }

  const role = dashboard?.currentAdmin.role || 'ADMIN';
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const canManageTickets = role === 'SUPER_ADMIN' || role === 'ADMIN';
  const canManagePayments = role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'PAYMENT_ADMIN';
  const canManageVideo = role === 'SUPER_ADMIN' || role === 'VIDEO_ADMIN';

  const allowedTabs: { id: AdminTab; label: string }[] = [
    ...(canManageTickets ? [{ id: 'competitions' as const, label: 'Dorgommii & Tikeetii' }] : []),
    ...(canManagePayments
      ? [{ id: 'payments' as const, label: `Kaffaltii (${dashboard?.payments.filter((p) => p.status === 'pending').length || 0})` }]
      : []),
    ...(canManagePayments
      ? [{ id: 'customers' as const, label: `Maamiltoota (${dashboard?.customers.length || 0})` }]
      : []),
    ...(canManageVideo ? [{ id: 'draw' as const, label: 'Filannoo & Viidiyoo' }] : []),
    ...(isSuperAdmin ? [{ id: 'admins' as const, label: `Add Admin (${dashboard?.admins.length || 0})` }] : []),
    { id: 'audit' as const, label: 'Auditii' },
  ];

  const selectedDrawComp = dashboard?.competitions.find((c) => c.id === drawCompId);
  const eligibleTickets = (dashboard?.tickets || []).filter(
    (t) => t.competitionId === drawCompId && t.status === 'verified'
  );
  const filteredLogs = (dashboard?.auditLogs || []).filter(
    (l) => auditFilterActor === 'all' || l.actor === auditFilterActor
  );
  const rangeCount = Math.max(0, Number(cEndNum) - Number(cStartNum) + 1);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6 pb-24">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#A7F3D0]/12 pb-5">
        <div>
          <div className="text-xs text-[#F0C65C] tabular-nums">
            {dashboard?.currentAdmin.fullName} · {role}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#FAF9F3]">
            Daashboordii CARAA BIRRII
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const customerUrl = `${window.location.origin}/`;
              void navigator.clipboard?.writeText(customerUrl).catch(() => {});
              setCopiedLink(true);
              setBannerMsg(`Linkiin maamilaa koppii ta'eera: ${customerUrl}`);
              window.setTimeout(() => setCopiedLink(false), 2500);
            }}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#F0C65C] text-[#030F0A] text-xs font-bold hover:bg-[#F7D774] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedLink ? 'Koppii Ta\'e' : 'Linkii Maamilaa'}</span>
          </button>
          {isSuperAdmin && (
            <>
              <button
                type="button"
                onClick={handleGoogleCloudSync}
                className="min-h-[40px] px-3.5 rounded-xl border border-[#F0C65C]/35 text-xs text-[#F0C65C] hover:bg-[#102A1F] cursor-pointer whitespace-nowrap"
              >
                {firebaseEmail ? `Firestore: ${firebaseEmail}` : 'Firestore Sync'}
              </button>
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="min-h-[40px] px-3.5 rounded-xl border border-[#A7F3D0]/18 text-xs text-[#FAF9F3] hover:bg-[#102A1F] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Backup JSON</span>
              </button>
              <label className="min-h-[40px] px-3.5 rounded-xl border border-[#A7F3D0]/18 text-xs text-[#FAF9F3] hover:bg-[#102A1F] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                <span>Restore JSON</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleBackupFileSelect}
                  className="hidden"
                />
              </label>
            </>
          )}
          <button
            type="button"
            onClick={onAdminLogout}
            className="min-h-[40px] px-3.5 rounded-xl border border-[#A7F3D0]/18 text-xs text-[#C6D4CC] hover:text-[#FAF9F3] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Ba&apos;i</span>
          </button>
        </div>
      </div>

      {/* Role-scoped Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#0B1F16] rounded-xl border border-[#A7F3D0]/12 overflow-x-auto">
        {allowedTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              setBannerMsg(null);
              setBannerErr(null);
            }}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === t.id ? 'bg-[#F0C65C] text-[#06160F]' : 'text-[#C6D4CC] hover:text-[#FAF9F3]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {bannerErr && (
        <div className="p-3.5 rounded-xl bg-red-950/50 border border-red-500/40 text-xs text-red-200">{bannerErr}</div>
      )}
      {bannerMsg && (
        <div className="p-3.5 rounded-xl bg-[#0B3D28]/40 border border-[#10B981]/50 text-xs text-[#A7F3D0]">
          {bannerMsg}
        </div>
      )}

      {lastSms && (
        <div className="p-4 rounded-2xl bg-[#0B1F16] border border-[#F0C65C]/45 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#FBE28E]">
              <MessageSquare className="w-4 h-4 text-[#F0C65C] shrink-0" />
              <span>
                {lastSms.sent
                  ? 'SMS ergameera ✓'
                  : "SMS qophaa'eera — qabduu tuqaatii ergaa"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setLastSms(null)}
              aria-label="Cufi"
              className="w-7 h-7 rounded-lg border border-[#A7F3D0]/15 text-[#C6D4CC] hover:text-[#FAF9F3] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="font-mono text-xs text-[#34D399] tabular-nums">{lastSms.phone}</div>
          <div className="p-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/12 text-xs text-[#FAF9F3] leading-relaxed select-all">
            {lastSms.text}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={lastSms.smsLink}
              className="min-h-[40px] px-4 rounded-xl bg-[#F0C65C] text-[#030F0A] text-xs font-extrabold hover:bg-[#F7D774] inline-flex items-center gap-1.5"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>SMS Ergi</span>
            </a>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(lastSms.text).catch(() => {});
                setSmsCopied(true);
                window.setTimeout(() => setSmsCopied(false), 2000);
              }}
              className="min-h-[40px] px-4 rounded-xl border border-[#F0C65C]/40 text-xs font-bold text-[#FBE28E] hover:bg-[#102A1F] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {smsCopied ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{smsCopied ? "Koppii Ta'e" : 'Koppii'}</span>
            </button>
          </div>
        </div>
      )}

      {loadingDash && !dashboard ? (
        <div className="py-12 text-center text-sm text-[#8BA697]">Daataan fe'amaa jira...</div>
      ) : null}

      {/* TAB 1: COMPETITIONS, 3 PRIZE LEVELS & TICKET NUMBERING LIMIT */}
      {tab === 'competitions' && dashboard && canManageTickets && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveCompetition}
            className="lg:col-span-5 bg-[#0B1F16] border border-[#F0C65C]/25 rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#FAF9F3] flex items-center gap-2">
                <Plus className="w-4 h-4 text-[#F0C65C]" />
                <span>{editingCompId ? 'Dorgommii & Tikeetii Fooyyessi' : 'Dorgommii Haaraa Uumi'}</span>
              </h2>
              {editingCompId && (
                <button type="button" onClick={resetCompForm} className="text-xs text-[#F0C65C] hover:underline cursor-pointer">
                  Haaraa
                </button>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-xs text-[#C6D4CC]">Maqaa Dorgommii</label>
              <input
                type="text"
                required
                value={cTitle}
                onChange={(e) => setCTitle(e.target.value)}
                placeholder="CARAA BIRRII — Marsaa 2ffaa"
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-sm text-[#FAF9F3]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs text-[#C6D4CC]">Ibsa</label>
              <textarea
                rows={2}
                value={cDesc}
                onChange={(e) => setCDesc(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-sm text-[#FAF9F3]"
              />
            </div>

            {/* 3 Prize Levels */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] text-[#F0C65C]">Badhaasa 1ffaa</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={cPrize1}
                  onChange={(e) => setCPrize1(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#06160F] border border-[#F0C65C]/30 text-xs font-mono text-[#FAF9F3]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-[#C6D4CC]">Badhaasa 2ffaa</label>
                <input
                  type="number"
                  min={0}
                  value={cPrize2}
                  onChange={(e) => setCPrize2(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs font-mono text-[#FAF9F3]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-[#C6D4CC]">Badhaasa 3ffaa</label>
                <input
                  type="number"
                  min={0}
                  value={cPrize3}
                  onChange={(e) => setCPrize3(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs font-mono text-[#FAF9F3]"
                />
              </div>
            </div>

            {/* Ticket Start / End Numbering Range */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] text-[#C6D4CC]">Gatii (Birrii)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={cPrice}
                  onChange={(e) => setCPrice(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs font-mono text-[#FAF9F3]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-[#C6D4CC]">Jalqaba (#)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={cStartNum}
                  onChange={(e) => setCStartNum(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs font-mono text-[#FAF9F3]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-[#C6D4CC]">Xumura (#)</label>
                <input
                  type="number"
                  required
                  min={Number(cStartNum) || 1}
                  value={cEndNum}
                  onChange={(e) => setCEndNum(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs font-mono text-[#FAF9F3]"
                />
              </div>
            </div>
            <div className="text-[11px] text-[#C6D4CC] tabular-nums">
              Waliigala tikeetii: <strong className="text-[#FAF9F3]">{rangeCount}</strong> · Daangaa olaanaa ammaa:{' '}
              <strong className="text-[#F0C65C]">{dashboard.maxTicketLimit}</strong>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[#C6D4CC]">Suuraa Badhaasaa (Birrii Itoophiyaa)</label>
              <div className="flex gap-2 items-center">
                <input
                  type="text"
                  value={cImage}
                  onChange={(e) => setCImage(e.target.value)}
                  className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs text-[#FAF9F3]"
                />
                <label className="min-h-[40px] px-3 rounded-xl border border-[#F0C65C]/40 text-xs text-[#F0C65C] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap hover:bg-[#102A1F]">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingImage ? '...' : 'Ol-kaa\'i'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => void handlePrizeImageUpload(e.target.files?.[0])}
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-[#C6D4CC]">Guyyaa Banamiinsaa</label>
                <input
                  type="datetime-local"
                  required
                  value={cOpen}
                  onChange={(e) => setCOpen(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs text-[#FAF9F3]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#C6D4CC]">Guyyaa Cufiinsaa</label>
                <input
                  type="datetime-local"
                  required
                  value={cClose}
                  onChange={(e) => setCClose(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs text-[#FAF9F3]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-[#C6D4CC]">Guyyaa Carraa</label>
                <input
                  type="datetime-local"
                  required
                  value={cDraw}
                  onChange={(e) => setCDraw(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs text-[#FAF9F3]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#C6D4CC]">Haala</label>
                <select
                  value={cStatus}
                  onChange={(e) => setCStatus(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs text-[#FAF9F3]"
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="open">Open</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              className="w-full min-h-[46px] rounded-xl bg-[#F0C65C] text-[#06160F] text-sm font-semibold hover:bg-[#F7D774] cursor-pointer"
            >
              {editingCompId ? 'Fooyya\'iinsa Ol-kaa\'i' : 'Dorgommii Uumi'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-5">
            {dashboard.competitions.map((c) => {
              const padW = Math.max(3, String(c.endNumber).length);
              const rangeStr = `${String(c.startNumber).padStart(padW, '0')}–${String(c.endNumber).padStart(padW, '0')}`;
              return (
                <div key={c.id} className="bg-[#0B1F16] border border-[#A7F3D0]/12 rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-[#F0C65C] tabular-nums">
                        {c.status.toUpperCase()} · Lakkoofsa {rangeStr} · Carraa: {formatDateOm(c.drawDate)}
                      </div>
                      <h3 className="font-display text-lg font-bold text-[#FAF9F3] mt-0.5">{c.title}</h3>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => populateEditComp(c)}
                        className="min-h-[34px] px-3 rounded-lg border border-[#A7F3D0]/18 text-xs text-[#FAF9F3] hover:bg-[#102A1F] cursor-pointer"
                      >
                        Gulaali
                      </button>
                      {c.status === 'open' && (
                        <button
                          type="button"
                          onClick={() => handleQuickCloseComp(c.id)}
                          className="min-h-[34px] px-3 rounded-lg border border-red-500/40 text-xs text-red-300 hover:bg-red-950/40 cursor-pointer"
                        >
                          Cufi
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Available / Sold / Reserved / Remaining */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2 border-t border-[#A7F3D0]/12 tabular-nums">
                    <div>
                      <span className="text-[#8BA697]">Waliigala</span>
                      <div className="font-mono font-bold text-[#FAF9F3]">{c.totalTickets}</div>
                    </div>
                    <div>
                      <span className="text-[#8BA697]">Gurgurame (Approved)</span>
                      <div className="font-mono font-bold text-[#10B981]">{c.soldTickets} ({c.percentSold}%)</div>
                    </div>
                    <div>
                      <span className="text-[#8BA697]">Qabame (Reserved)</span>
                      <div className="font-mono font-bold text-[#F7D774]">{c.pendingTickets}</div>
                    </div>
                    <div>
                      <span className="text-[#8BA697]">Kan Hafe (Available)</span>
                      <div className="font-mono font-bold text-[#F0C65C]">{c.remainingTickets} ({c.percentRemaining}%)</div>
                    </div>
                  </div>

                  {/* Quick Add Tickets controls */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#A7F3D0]/12 text-xs">
                    <span className="text-[#8BA697]">Tikeetii dabali:</span>
                    {[10, 25, 50].map((step) => (
                      <button
                        key={step}
                        type="button"
                        disabled={c.totalTickets + step > dashboard.maxTicketLimit}
                        onClick={() => handleQuickAddTickets(c, step)}
                        className="min-h-[32px] px-3 rounded-lg border border-[#F0C65C]/35 text-[#F0C65C] hover:bg-[#102A1F] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                      >
                        +{step}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}

            {/* SUPER_ADMIN Global Limits & Official Payment Accounts */}
            {isSuperAdmin && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <form
                  onSubmit={handleUpdateLimit}
                  className="bg-[#0B1F16] border border-[#F0C65C]/25 rounded-2xl p-5 space-y-3"
                >
                  <div className="text-xs font-semibold text-[#F0C65C]">Daangaa Tikeetii (SUPER ADMIN)</div>
                  <p className="text-[11px] text-[#C6D4CC]">
                    Bulchaan jalqabaa hanga daangaa kanaatti qofa tikeetii dabaluu danda'a (jalqaba: 200).
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={100}
                      max={50000}
                      value={limitInput}
                      onChange={(e) => setLimitInput(e.target.value)}
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 font-mono text-sm text-[#FAF9F3]"
                    />
                    <button
                      type="submit"
                      className="min-h-[40px] px-4 rounded-xl bg-[#F0C65C] text-[#06160F] text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Ol-guddisi
                    </button>
                  </div>
                </form>

                <form
                  onSubmit={handleUpdatePaymentAccounts}
                  className="bg-[#0B1F16] border border-[#F0C65C]/25 rounded-2xl p-5 space-y-2.5"
                >
                  <div className="text-xs font-semibold text-[#F0C65C]">Akkaawuntii Kaffaltii (Telebirr &amp; CBE)</div>
                  <input
                    type="text"
                    value={telebirrNameInput}
                    onChange={(e) => setTelebirrNameInput(e.target.value)}
                    placeholder="Maqaa Telebirr"
                    className="w-full min-h-[38px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs text-[#FAF9F3]"
                  />
                  <input
                    type="text"
                    value={telebirrInput}
                    onChange={(e) => setTelebirrInput(e.target.value)}
                    placeholder="Telebirr"
                    className="w-full min-h-[38px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 font-mono text-xs text-[#FAF9F3]"
                  />
                  <input
                    type="text"
                    value={cbeNameInput}
                    onChange={(e) => setCbeNameInput(e.target.value)}
                    placeholder="Maqaa CBE Bank"
                    className="w-full min-h-[38px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs text-[#FAF9F3]"
                  />
                  <input
                    type="text"
                    value={cbeInput}
                    onChange={(e) => setCbeInput(e.target.value)}
                    placeholder="CBE Bank"
                    className="w-full min-h-[38px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 font-mono text-xs text-[#FAF9F3]"
                  />
                  <button
                    type="submit"
                    className="w-full min-h-[38px] rounded-xl border border-[#F0C65C]/40 text-[#F0C65C] text-xs font-semibold hover:bg-[#102A1F] cursor-pointer"
                  >
                    Akkaawuntii Ol-kaa&apos;i
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PAYMENT VERIFICATION (Screenshot + Approved / Rejected) */}
      {tab === 'payments' && dashboard && canManagePayments && (() => {
        const pendingPayments = dashboard.payments.filter((p) => p.status === 'pending');
        const verifiedPayments = dashboard.payments.filter((p) => p.status === 'verified');
        const rejectedPayments = dashboard.payments.filter((p) => p.status === 'cancelled');
        const approvedRevenue = verifiedPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
        const pendingRevenue = pendingPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
        const qPay = paymentSearch.trim().toLowerCase().replace(/^#/, '');
        const visiblePayments = dashboard.payments.filter((p) => {
          if (paymentStatusFilter !== 'all' && p.status !== paymentStatusFilter) return false;
          if (!qPay) return true;
          return (
            p.customerFullName.toLowerCase().includes(qPay) ||
            p.customerPhone.toLowerCase().includes(qPay) ||
            p.reference.toLowerCase().includes(qPay) ||
            (p.receiptCheck?.detectedRef || '').toLowerCase().includes(qPay) ||
            p.ticketNumbers.some((n) => n.toLowerCase().includes(qPay))
          );
        });

        return (
        <div className="bg-[#0B1F16] border border-[#A7F3D0]/12 rounded-2xl p-5 space-y-4">
          {/* Revenue Summary */}
          <div className="grid grid-cols-2 gap-3 tabular-nums">
            <div className="rounded-xl bg-[#06160F] border border-[#10B981]/35 p-3.5">
              <div className="text-[11px] text-[#8BA697]">Galii Mirkanaa&apos;e (Approved)</div>
              <div className="font-mono text-lg sm:text-xl font-extrabold text-[#34D399] mt-0.5">
                {formatEtb(approvedRevenue)}
              </div>
            </div>
            <div className="rounded-xl bg-[#06160F] border border-[#F0C65C]/30 p-3.5">
              <div className="text-[11px] text-[#8BA697]">Mirkaneessa Eegaa (Pending)</div>
              <div className="font-mono text-lg sm:text-xl font-extrabold text-[#FBE28E] mt-0.5">
                {formatEtb(pendingRevenue)}
              </div>
            </div>
          </div>

          {/* Clickable Status Filter Counters */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center tabular-nums">
            {[
              { id: 'all' as const, label: 'Hunda', val: dashboard.payments.length, color: 'text-[#FAF9F3]', border: 'border-[#A7F3D0]/20' },
              { id: 'pending' as const, label: 'Pending', val: pendingPayments.length, color: 'text-[#F7D774]', border: 'border-[#F0C65C]/30' },
              { id: 'verified' as const, label: 'Approved', val: verifiedPayments.length, color: 'text-[#34D399]', border: 'border-[#10B981]/35' },
              { id: 'cancelled' as const, label: 'Rejected', val: rejectedPayments.length, color: 'text-red-400', border: 'border-red-500/35' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPaymentStatusFilter(item.id)}
                className={`rounded-xl bg-[#06160F] border p-2.5 transition-all cursor-pointer ${
                  paymentStatusFilter === item.id
                    ? 'border-[#F0C65C] ring-1 ring-[#F0C65C]/60'
                    : item.border
                }`}
              >
                <div className={`font-mono text-xl font-bold ${item.color}`}>{item.val}</div>
                <div className="text-[11px] text-[#8BA697]">{item.label}</div>
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#8BA697] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={paymentSearch}
              onChange={(e) => setPaymentSearch(e.target.value)}
              placeholder="Maqaa, bilbila, #tikeetii, ykn ref barbaadi..."
              className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs text-[#FAF9F3] placeholder-[#8BA697] focus:outline-none focus:border-[#F0C65C]"
            />
          </div>

          <div className="overflow-x-auto">
            {visiblePayments.length === 0 ? (
              <p className="text-sm text-[#C6D4CC] py-6 text-center">Galmeen kaffaltii hin jiru.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="text-[#8BA697] border-b border-[#A7F3D0]/12">
                  <tr>
                    <th className="py-2.5 pr-4">Maamila &amp; Bilbila</th>
                    <th className="py-2.5 pr-4">Tikeetii</th>
                    <th className="py-2.5 pr-4">Hanga</th>
                    <th className="py-2.5 pr-4">Screenshot / Mala</th>
                    <th className="py-2.5 pr-4">Haala</th>
                    <th className="py-2.5">Tarkaanfii</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#A7F3D0]/8 tabular-nums">
                  {visiblePayments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 pr-4">
                        <div className="font-medium text-[#FAF9F3]">{p.customerFullName}</div>
                        <div className="font-mono text-[#F0C65C]">{p.customerPhone}</div>
                      </td>
                      <td className="py-3 pr-4 font-mono text-[#FAF9F3]">
                        {p.ticketNumbers.map((n) => `#${n}`).join(', ')}
                      </td>
                      <td className="py-3 pr-4 font-semibold text-[#FAF9F3]">{formatEtb(p.amount)}</td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2.5">
                          {p.screenshotUrl ? (
                            <button
                              type="button"
                              onClick={() => setViewingPayment(p)}
                              className="group relative w-12 h-12 rounded-lg overflow-hidden border border-[#F0C65C]/40 bg-black shrink-0 cursor-pointer"
                              title="Screenshot guddisii ilaali"
                            >
                              <img
                                src={p.screenshotUrl}
                                alt={`Receipt ${p.id}`}
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                <Eye className="w-4 h-4 text-[#FBE28E]" />
                              </span>
                            </button>
                          ) : null}
                          <div className="font-mono text-[11px] text-[#C6D4CC]">
                            <div>{p.method.toUpperCase()}</div>
                            <div className="text-[#8BA697]">{p.reference}</div>
                            {p.receiptCheck && (
                              <div className="mt-0.5 text-[10px] text-[#6EE7B7]">
                                ✓ {p.receiptCheck.provider.toUpperCase()} · Birrii {p.receiptCheck.detectedAmount}
                                {p.receiptCheck.detectedRecipient ? ` · ${p.receiptCheck.detectedRecipient}` : ''}
                                {p.receiptCheck.detectedRef ? ` · ${p.receiptCheck.detectedRef}` : ''}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-4 font-medium">
                        {p.status === 'verified' ? (
                          <span className="text-[#34D399] font-semibold">Approved (Mirkanaa&apos;e)</span>
                        ) : p.status === 'cancelled' ? (
                          <span className="text-red-400 font-semibold">Rejected (Haqame)</span>
                        ) : (
                          <span className="text-[#F7D774] font-semibold">Pending (Eegaa jira)</span>
                        )}
                      </td>
                      <td className="py-3">
                        <div className="flex gap-2">
                          {p.status !== 'verified' && (
                            <button
                              type="button"
                              onClick={() => handleVerifyPayment(p.id, 'verified')}
                              className="min-h-[34px] px-2.5 rounded-lg bg-[#10B981]/20 border border-[#10B981]/50 text-[#6EE7B7] hover:bg-[#10B981]/30 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Approve</span>
                            </button>
                          )}
                          {p.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => handleVerifyPayment(p.id, 'cancelled')}
                              className="min-h-[34px] px-2.5 rounded-lg bg-red-950/50 border border-red-500/40 text-red-300 hover:bg-red-950/80 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Reject</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Full-screen Receipt Screenshot Lightbox */}
          {viewingPayment && viewingPayment.screenshotUrl && (
            <div
              className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
              onClick={() => setViewingPayment(null)}
            >
              <div
                className="max-w-lg w-full bg-[#0B1F16] border border-[#F0C65C]/40 rounded-2xl overflow-hidden shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-4 py-3 border-b border-[#A7F3D0]/12 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#FAF9F3] truncate">
                      {viewingPayment.customerFullName} · {formatEtb(viewingPayment.amount)}
                    </div>
                    <div className="font-mono text-xs text-[#F0C65C]">
                      {viewingPayment.customerPhone} · {viewingPayment.ticketNumbers.map((n) => `#${n}`).join(', ')}
                    </div>
                    {viewingPayment.receiptCheck && (
                      <div className="font-mono text-[11px] text-[#6EE7B7] mt-0.5">
                        ✓ {viewingPayment.receiptCheck.provider.toUpperCase()} · Birrii {viewingPayment.receiptCheck.detectedAmount}
                        {viewingPayment.receiptCheck.detectedRecipient ? ` · ${viewingPayment.receiptCheck.detectedRecipient}` : ''}
                        {viewingPayment.receiptCheck.detectedRef ? ` · ${viewingPayment.receiptCheck.detectedRef}` : ''}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewingPayment(null)}
                    className="w-9 h-9 rounded-xl border border-[#A7F3D0]/18 text-[#FAF9F3] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-3 bg-black flex items-center justify-center max-h-[65vh] overflow-auto">
                  <img
                    src={viewingPayment.screenshotUrl}
                    alt={`Screenshot ${viewingPayment.id}`}
                    className="max-h-[62vh] w-auto object-contain rounded-lg"
                  />
                </div>
                <div className="p-4 flex items-center gap-3 border-t border-[#A7F3D0]/12">
                  <button
                    type="button"
                    onClick={async () => {
                      await handleVerifyPayment(viewingPayment.id, 'verified');
                      setViewingPayment(null);
                    }}
                    className="flex-1 min-h-[44px] rounded-xl bg-[#10B981] text-[#030F0A] text-sm font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#34D399] cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await handleVerifyPayment(viewingPayment.id, 'cancelled');
                      setViewingPayment(null);
                    }}
                    className="flex-1 min-h-[44px] rounded-xl bg-red-600/90 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 hover:bg-red-500 cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
        );
      })()}

      {/* TAB 3: PRIVATE CUSTOMERS */}
      {tab === 'customers' && dashboard && canManagePayments && (() => {
        const qCust = customerSearch.trim().toLowerCase().replace(/^#/, '');
        const visibleCustomers = dashboard.customers.filter((c) => {
          if (!qCust) return true;
          return (
            c.fullName.toLowerCase().includes(qCust) ||
            c.publicDisplayName.toLowerCase().includes(qCust) ||
            c.phone.toLowerCase().includes(qCust) ||
            (c.telegramUsername || '').toLowerCase().includes(qCust) ||
            c.ticketNumbers.some((n) => n.toLowerCase().includes(qCust))
          );
        });

        const safeCsvCell = (raw: unknown): string => {
          const str = String(raw ?? '');
          const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
          return `"${neutralized.replace(/"/g, '""')}"`;
        };

        const exportCustomersCsv = () => {
          const header = ['Maqaa Guutuu', 'Maqaa Uummataa', 'Bilbila', 'Tikeetiiwwan', 'Baasii (Birrii)', 'Guyyaa Galmee'];
          const rows = visibleCustomers.map((c) => [
            safeCsvCell(c.fullName),
            safeCsvCell(c.publicDisplayName),
            safeCsvCell(c.phone),
            safeCsvCell(c.ticketNumbers.join(' ')),
            safeCsvCell(c.totalSpent),
            safeCsvCell(formatDateOm(c.createdAt)),
          ]);
          const csv = [header.map(safeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `caraa-birrii-maamiltoota-${Date.now()}.csv`;
          a.click();
          URL.revokeObjectURL(url);
        };

        return (
        <div className="bg-[#0B1F16] border border-[#A7F3D0]/12 rounded-2xl p-5 overflow-x-auto space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="text-xs text-[#F0C65C]">
              Ilaalcha Iccitii Bulchaa — Lakkoofsi bilbilaa kun uummata duratti matumaa hin mul&apos;atu.
            </div>
            <button
              type="button"
              onClick={exportCustomersCsv}
              disabled={visibleCustomers.length === 0}
              className="min-h-[36px] px-3.5 rounded-xl border border-[#F0C65C]/40 text-xs font-bold text-[#FBE28E] hover:bg-[#102A1F] inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV Buusi</span>
            </button>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#8BA697] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              placeholder="Maqaa, bilbila, ykn #tikeetii barbaadi..."
              className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs text-[#FAF9F3] placeholder-[#8BA697] focus:outline-none focus:border-[#F0C65C]"
            />
          </div>
          {visibleCustomers.length === 0 ? (
            <p className="text-sm text-[#C6D4CC] py-6 text-center">Maamilli hin argamne.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="text-[#8BA697] border-b border-[#A7F3D0]/12">
                <tr>
                  <th className="py-2.5 pr-4">Maqaa Guutuu</th>
                  <th className="py-2.5 pr-4">Maqaa Uummataa</th>
                  <th className="py-2.5 pr-4">Bilbila (OTP)</th>
                  <th className="py-2.5 pr-4">Tikeetiiwwan</th>
                  <th className="py-2.5 pr-4">Baasii (Approved)</th>
                  <th className="py-2.5">Guyyaa Galmee</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#A7F3D0]/8 tabular-nums">
                {visibleCustomers.map((c) => (
                  <tr key={c.id}>
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ProfileAvatar src={c.avatarUrl} name={c.fullName} size="sm" />
                        <div className="min-w-0">
                          <div className="font-semibold text-[#FAF9F3] truncate">{c.fullName}</div>
                          {c.telegramUsername && (
                            <div className="font-mono text-[10px] text-[#8BA697] truncate">
                              @{c.telegramUsername}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-[#C6D4CC]">{c.publicDisplayName}</td>
                    <td className="py-3 pr-4 font-mono text-[#F0C65C]">{c.phone}</td>
                    <td className="py-3 pr-4 font-mono text-[#FAF9F3]">
                      {c.ticketNumbers.length > 0 ? c.ticketNumbers.join(', ') : '—'}
                    </td>
                    <td className="py-3 pr-4 text-[#10B981]">{formatEtb(c.totalSpent)}</td>
                    <td className="py-3 text-[#8BA697]">{formatDateOm(c.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        );
      })()}

      {/* TAB 4: PHYSICAL WINNER SELECTION & VIDEO ANNOUNCEMENTS */}
      {tab === 'draw' && dashboard && canManageVideo && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handlePublishWinner}
            className="lg:col-span-7 bg-[#0B1F16] border border-[#F0C65C]/25 rounded-2xl p-6 space-y-5"
          >
            <div className="space-y-1">
              <div className="text-xs text-[#10B981] font-medium flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                <span>Filannoo Qaamaan (Kompiitara Malee)</span>
              </div>
              <h2 className="font-display text-xl font-bold text-[#FAF9F3]">
                Bu'aa Carraa Qaamaan Ba'e Galmeessi
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-[#C6D4CC]">1. Dorgommii</label>
                <select
                  value={drawCompId}
                  onChange={(e) => {
                    setDrawCompId(e.target.value);
                    setLookedUp(null);
                    const found = dashboard.competitions.find((c) => c.id === e.target.value);
                    const tier = found?.prizeTiers?.find((t) => t.rank === drawPrizeRank);
                    if (found) setDrawPrizeAmount(String(tier?.amount || found.prizeAmount));
                  }}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs text-[#FAF9F3]"
                >
                  {dashboard.competitions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.soldTickets} Approved)
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#C6D4CC]">2. Sadarkaa Badhaasaa</label>
                <select
                  value={drawPrizeRank}
                  onChange={(e) => {
                    const nextRank = Number(e.target.value) as 1 | 2 | 3;
                    setDrawPrizeRank(nextRank);
                    const tier = selectedDrawComp?.prizeTiers?.find((t) => t.rank === nextRank);
                    if (tier) setDrawPrizeAmount(String(tier.amount));
                  }}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs text-[#FAF9F3]"
                >
                  <option value={1}>Badhaasa 1ffaa (Guddaa)</option>
                  <option value={2}>Badhaasa 2ffaa</option>
                  <option value={3}>Badhaasa 3ffaa</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[#C6D4CC]">3. Lakkoofsa Tikeetii Qaamaan Ba'e</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={drawTicketNum}
                  onChange={(e) => setDrawTicketNum(e.target.value)}
                  placeholder="fak. 042"
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 font-mono text-sm text-[#FAF9F3]"
                />
                <button
                  type="button"
                  onClick={handleLookupTicket}
                  className="min-h-[44px] px-4 rounded-xl bg-[#102A1F] border border-[#F0C65C]/40 text-[#F0C65C] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Search className="w-4 h-4" />
                  <span>Abbaa Mirkaneessi</span>
                </button>
              </div>
            </div>

            {lookedUp && (
              <div
                className={`p-4 rounded-xl border text-xs space-y-1 ${
                  lookedUp.eligible
                    ? 'bg-[#0B3D28]/30 border-[#10B981]/50 text-[#A7F3D0]'
                    : 'bg-red-950/50 border-red-500/40 text-red-200'
                }`}
              >
                <div className="font-bold">
                  Tikeetii #{lookedUp.ticketNumber} —{' '}
                  {lookedUp.eligible ? 'Approved (Ulaagaa Guuta)' : 'Pending / Hin Mirkanaa\'in'}
                </div>
                <div>Maqaa Guutuu: {lookedUp.owner.fullName} ({lookedUp.owner.publicDisplayName})</div>
                {lookedUp.owner.phone && <div className="font-mono">Bilbila: {lookedUp.owner.phone}</div>}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-[#C6D4CC]">Maqaa Mo'ataa</label>
                <input
                  type="text"
                  required
                  value={drawWinnerName}
                  onChange={(e) => setDrawWinnerName(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-sm text-[#FAF9F3]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#C6D4CC]">Hanga Badhaasaa (Birrii)</label>
                <input
                  type="number"
                  required
                  value={drawPrizeAmount}
                  onChange={(e) => setDrawPrizeAmount(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-sm font-mono text-[#FAF9F3]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-[#C6D4CC]">Guyyaa fi Sa'aatii Carraa</label>
              <input
                type="datetime-local"
                required
                value={drawDate}
                onChange={(e) => setDrawDate(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs text-[#FAF9F3]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[#C6D4CC]">Viidiyoo Carraa Jalqabaa</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={drawVideoUrl}
                  onChange={(e) => setDrawVideoUrl(e.target.value)}
                  placeholder="https://youtube.com/... ykn ol-kaa\'i"
                  className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs text-[#FAF9F3]"
                />
                <label className="min-h-[42px] px-3 rounded-xl border border-[#F0C65C]/40 text-xs text-[#F0C65C] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap hover:bg-[#102A1F]">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingVideo ? '...' : 'Viidiyoo'}</span>
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    className="hidden"
                    onChange={(e) => void handleDrawVideoUpload(e.target.files?.[0])}
                  />
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={!lookedUp || !lookedUp.eligible}
              className="w-full min-h-[48px] rounded-xl bg-[#F0C65C] text-[#06160F] text-sm font-semibold hover:bg-[#F7D774] disabled:opacity-40 cursor-pointer"
            >
              CARAAWWAN BAHAN Irratti Maxxansi
            </button>
          </form>

          <div className="lg:col-span-5 space-y-5">
            <div className="bg-[#0B1F16] border border-[#A7F3D0]/12 rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-[#FAF9F3]">
                Tikeetiiwwan Approved ({eligibleTickets.length})
              </h3>
              {eligibleTickets.length === 0 ? (
                <p className="text-xs text-[#8BA697]">Dorgommii kana keessatti tikeetiin mirkanaa'e hin jiru.</p>
              ) : (
                <div className="max-h-56 overflow-y-auto divide-y divide-[#A7F3D0]/8 text-xs">
                  {eligibleTickets.map((t) => (
                    <div key={t.id} className="py-2 flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#F0C65C]">#{t.ticketNumber}</span>
                      <span className="text-[#FAF9F3] truncate flex-1">{t.customerFullName}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[#0B1F16] border border-[#A7F3D0]/12 rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-[#FAF9F3]">
                Mo'attoota Maxxanfaman ({dashboard.winners.length})
              </h3>
              {dashboard.winners.length === 0 ? (
                <p className="text-xs text-[#8BA697]">Mo'ataan maxxanfame hin jiru.</p>
              ) : (
                <div className="space-y-3">
                  {dashboard.winners.map((w) => (
                    <div key={w.id} className="p-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/12 text-xs space-y-1.5">
                      <div className="flex justify-between">
                        <span className="font-mono font-bold text-[#F0C65C]">
                          #{w.winningTicketNumber} · {w.prizeLabel || `Badhaasa ${w.prizeRank || 1}ffaa`}
                        </span>
                        <span className="text-[#8BA697]">Rev {w.revision}</span>
                      </div>
                      <div className="font-medium text-[#FAF9F3]">{w.competitionTitle}</div>
                      <div className="text-[#C6D4CC]">{w.winnerPublicName} · {formatEtb(w.prizeAmount)}</div>
                      <button
                        type="button"
                        onClick={() => {
                          setCorrectingWinner(w);
                          setCorrectionVideoUrl(w.drawVideoUrl);
                          setCorrectionReason('');
                        }}
                        className="text-[#F0C65C] hover:underline cursor-pointer"
                      >
                        Sirreeffama Auditii Galmeessi
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {correctingWinner && (
              <form
                onSubmit={handleCorrection}
                className="bg-[#102A1F] border border-[#F0C65C]/40 rounded-2xl p-5 space-y-3"
              >
                <div className="text-xs font-bold text-[#F0C65C]">
                  Sirreeffama Galmee: #{correctingWinner.winningTicketNumber}
                </div>
                <textarea
                  required
                  minLength={10}
                  rows={2}
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  placeholder="Sababa sirreeffamaa ifatti barreessi (qubee 10+)..."
                  className="w-full px-3 py-2 rounded-xl bg-[#06160F] border border-[#A7F3D0]/18 text-xs text-[#FAF9F3]"
                />
                <input
                  type="text"
                  value={correctionVideoUrl}
                  onChange={(e) => setCorrectionVideoUrl(e.target.value)}
                  placeholder="Linkii viidiyoo haaraa (dirqama miti)"
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/18 text-xs text-[#FAF9F3]"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="flex-1 min-h-[38px] rounded-lg bg-[#F0C65C] text-[#06160F] text-xs font-semibold cursor-pointer"
                  >
                    Auditii Waliin Sirreessi
                  </button>
                  <button
                    type="button"
                    onClick={() => setCorrectingWinner(null)}
                    className="min-h-[38px] px-3 rounded-lg border border-[#A7F3D0]/18 text-xs text-[#C6D4CC] cursor-pointer"
                  >
                    Dhiisi
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: ADD ADMIN & RBAC MANAGEMENT (SUPER_ADMIN ONLY) */}
      {tab === 'admins' && dashboard && isSuperAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateAdmin}
            className="lg:col-span-5 bg-[#0B1F16] border border-[#F0C65C]/25 rounded-2xl p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-[#FAF9F3] flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-[#F0C65C]" />
              <span>Bulchaa Haaraa Dabali (ADD ADMIN)</span>
            </h2>
            <p className="text-xs text-[#C6D4CC]">
              SUPER ADMIN qofaatu bulchoota dabalataa uumuu, gahee kennuu, dhaabuu ykn haquu danda'a.
            </p>

            <div className="space-y-1">
              <label className="text-xs text-[#C6D4CC]">Maqaa Guutuu</label>
              <input
                type="text"
                required
                value={newAdmName}
                onChange={(e) => setNewAdmName(e.target.value)}
                placeholder="fak. Caaltuu Gemechuu"
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-sm text-[#FAF9F3]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs text-[#C6D4CC]">Maqaa Fayyadamaa (Username)</label>
              <input
                type="text"
                required
                value={newAdmUser}
                onChange={(e) => setNewAdmUser(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                placeholder="fak. caaltuu.pay"
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 font-mono text-sm text-[#FAF9F3]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs text-[#C6D4CC]">Jecha Darbii (8+)</label>
              <input
                type="password"
                required
                minLength={8}
                value={newAdmPass}
                onChange={(e) => setNewAdmPass(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-sm text-[#FAF9F3]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs text-[#C6D4CC]">Gahee fi Hayyama (Role)</label>
              <select
                value={newAdmRole}
                onChange={(e) => setNewAdmRole(e.target.value as AdminRole)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#06160F] border border-[#A7F3D0]/15 text-xs text-[#FAF9F3]"
              >
                <option value="PAYMENT_ADMIN">{ROLE_LABELS.PAYMENT_ADMIN}</option>
                <option value="VIDEO_ADMIN">{ROLE_LABELS.VIDEO_ADMIN}</option>
                <option value="ADMIN">{ROLE_LABELS.ADMIN}</option>
                <option value="SUPER_ADMIN">{ROLE_LABELS.SUPER_ADMIN}</option>
              </select>
            </div>

            <button
              type="submit"
              className="w-full min-h-[46px] rounded-xl bg-[#F0C65C] text-[#06160F] text-sm font-semibold hover:bg-[#F7D774] cursor-pointer"
            >
              Bulchaa Uumi
            </button>
          </form>

          <div className="lg:col-span-7 bg-[#0B1F16] border border-[#A7F3D0]/12 rounded-2xl p-5 space-y-4">
            <h3 className="font-display text-lg font-bold text-[#FAF9F3]">
              Tarree Bulchootaa ({dashboard.admins.length})
            </h3>
            {dashboard.admins.length === 0 ? (
              <p className="text-xs text-[#C6D4CC] py-6 text-center">
                Bulchaan dabalataa hin jiru. Formii bitaa irra jiruun ADMIN, PAYMENT ADMIN ykn VIDEO ADMIN dabali.
              </p>
            ) : (
              <div className="divide-y divide-[#A7F3D0]/12">
                {dashboard.admins.map((a) => (
                  <div key={a.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="font-semibold text-sm text-[#FAF9F3]">
                        {a.fullName} <span className="font-mono text-xs text-[#F0C65C]">@{a.username}</span>
                      </div>
                      <div className="text-[11px] text-[#8BA697] tabular-nums">
                        {a.active ? (
                          <span className="text-[#10B981]">Active</span>
                        ) : (
                          <span className="text-red-400">Deactivated</span>
                        )}
                        {' · '}
                        Uumame: {formatDateOm(a.createdAt)}
                        {a.lastLoginAt ? ` · Seensa dhumaa: ${formatDateOm(a.lastLoginAt)}` : ''}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={a.role}
                        onChange={(e) => handleChangeAdminRole(a.id, e.target.value as AdminRole)}
                        className="min-h-[34px] px-2 rounded-lg bg-[#06160F] border border-[#A7F3D0]/18 text-[11px] text-[#FAF9F3]"
                      >
                        <option value="PAYMENT_ADMIN">PAYMENT_ADMIN</option>
                        <option value="VIDEO_ADMIN">VIDEO_ADMIN</option>
                        <option value="ADMIN">ADMIN</option>
                        <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleToggleAdmin(a.id, !a.active)}
                        className={`min-h-[34px] px-3 rounded-lg border text-[11px] font-medium cursor-pointer ${
                          a.active
                            ? 'border-[#F0C65C]/40 text-[#F7D774] hover:bg-[#102A1F]'
                            : 'border-[#10B981]/50 text-[#6EE7B7] hover:bg-[#0B3D28]/30'
                        }`}
                      >
                        {a.active ? 'Dhaabi' : 'Bani'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAuditFilterActor(a.id);
                          setTab('audit');
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg border border-[#A7F3D0]/18 text-[11px] text-[#C6D4CC] hover:text-[#FAF9F3] cursor-pointer"
                      >
                        Sochii
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveAdmin(a.id, a.fullName)}
                        aria-label={`Remove ${a.fullName}`}
                        className="min-h-[34px] px-2.5 rounded-lg border border-red-500/40 text-red-300 hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Inline Restore Confirmation (no browser confirm popups) */}
      {isSuperAdmin && pendingRestore && (
        <div className="bg-[#102A1F] border border-[#F0C65C]/45 rounded-2xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h3 className="font-display text-base font-bold text-[#F0C65C]">
                Daataa Backup Deebisuu Mirkaneessi
              </h3>
              <p className="text-xs text-[#C6D4CC]">
                Madda: <span className="text-[#FAF9F3] font-semibold">{pendingRestore.label}</span>.
                Daataan ammaa bakka kanatti ni jijjiirama (jechi darbii bulchaa hin badu).
              </p>
              <div className="flex flex-wrap gap-3 pt-1 text-xs text-[#A7F3D0] tabular-nums">
                <span>Dorgommii: {Array.isArray(pendingRestore.payload.competitions) ? pendingRestore.payload.competitions.length : 0}</span>
                <span>Maamila: {Array.isArray(pendingRestore.payload.customers) ? pendingRestore.payload.customers.length : 0}</span>
                <span>Tikeetii: {Array.isArray(pendingRestore.payload.tickets) ? pendingRestore.payload.tickets.length : 0}</span>
                <span>Kaffaltii: {Array.isArray(pendingRestore.payload.payments) ? pendingRestore.payload.payments.length : 0}</span>
                <span>Mo&apos;ataa: {Array.isArray(pendingRestore.payload.winners) ? pendingRestore.payload.winners.length : 0}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPendingRestore(null)}
              className="p-1.5 rounded-lg text-[#C6D4CC] hover:text-[#FAF9F3] cursor-pointer"
              aria-label="Cufi"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={restoreBusy}
              onClick={handleConfirmRestore}
              className="min-h-[40px] px-4 rounded-xl bg-[#F0C65C] text-[#030F0A] text-xs font-bold hover:bg-[#F7D774] disabled:opacity-60 cursor-pointer"
            >
              {restoreBusy ? 'Deebisamaa jira...' : 'Eeyyee, Deebisi'}
            </button>
            <button
              type="button"
              disabled={restoreBusy}
              onClick={() => setPendingRestore(null)}
              className="min-h-[40px] px-4 rounded-xl border border-[#A7F3D0]/18 text-xs text-[#C6D4CC] hover:text-[#FAF9F3] cursor-pointer"
            >
              Dhiisi
            </button>
          </div>
        </div>
      )}

      {/* TAB 6: AUDIT LOGS & ADMIN ACTIVITY REVIEW */}
      {tab === 'audit' && dashboard && (
        <div className="space-y-5">
          {isSuperAdmin && (
            <div className="bg-[#0B1F16] border border-[#F0C65C]/25 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-base font-bold text-[#FAF9F3]">
                  Kuusaa Cloud &amp; Backup (Firestore)
                </h2>
                <p className="text-xs text-[#C6D4CC] max-w-xl">
                  Daataa maamilaa, tikeetii, kaffaltii fi mo&apos;attoota Firestore keessatti akka hin badne olkaa&apos;i ykn yeroo barbaadde deebisi.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={handleCloudBackup}
                  className="min-h-[40px] px-4 rounded-xl bg-[#10B981] text-[#030F0A] text-xs font-bold hover:bg-[#34D399] disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <CloudUpload className="w-4 h-4" />
                  <span>{cloudBusy ? 'Hojjechaa jira...' : 'Cloud Backup'}</span>
                </button>
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={handlePrepareCloudRestore}
                  className="min-h-[40px] px-4 rounded-xl border border-[#F0C65C]/40 text-[#F0C65C] text-xs font-semibold hover:bg-[#102A1F] disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <CloudDownload className="w-4 h-4" />
                  <span>Cloud Restore</span>
                </button>
              </div>
            </div>
          )}

          <div className="bg-[#0B1F16] border border-[#A7F3D0]/12 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-[#FAF9F3]">
                Galmee Auditii &amp; Sochii Bulchootaa
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                {isSuperAdmin && (
                  <select
                    value={auditFilterActor}
                    onChange={(e) => setAuditFilterActor(e.target.value)}
                    className="min-h-[36px] px-3 rounded-lg bg-[#06160F] border border-[#A7F3D0]/18 text-xs text-[#FAF9F3]"
                  >
                    <option value="all">Bulchoota Hunda</option>
                    <option value="admin-owner">Owner (SUPER ADMIN)</option>
                    {dashboard.admins.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.fullName} ({a.role})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
            <div className="divide-y divide-[#A7F3D0]/8 text-xs">
              {filteredLogs.length === 0 ? (
                <p className="py-6 text-center text-[#8BA697]">Sochiin galmaa'e hin jiru.</p>
              ) : (
                filteredLogs.map((log) => (
                  <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <span className="font-mono text-[#F0C65C] mr-2">{log.action}</span>
                      {log.actorName && (
                        <span className="text-[#10B981] mr-2">
                          [{log.actorName}{log.actorRole ? ` · ${log.actorRole}` : ''}]
                        </span>
                      )}
                      <span className="text-[#FAF9F3]">{log.summary}</span>
                    </div>
                    <span className="text-[#8BA697] tabular-nums whitespace-nowrap">{formatDateOm(log.createdAt)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
