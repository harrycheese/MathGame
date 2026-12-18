import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
    signOut,
    deleteUser,
    EmailAuthProvider,
    GoogleAuthProvider,
    reauthenticateWithCredential,
    reauthenticateWithPopup,
} from 'firebase/auth';
import {
    auth,
    getUserSessions,
    getGlobalLeaderboard,
    syncLeaderboardEntry,
} from '../firebase';
import { useState, useEffect, useMemo } from 'react';
import { useUserProgress } from '../hooks/useUserProgress';
import { shareContent } from '../utils/share';
import {
    isPushSupported,
    requestPushOptIn,
    disablePushOptIn,
} from '../utils/notifications';
import type { GameSession, LeaderboardEntry } from '../types/game';
import { Share2, Trophy, History, BarChart3, Bell, BellOff, ChevronDown, ChevronUp, Settings, X, Play, Zap, Flame } from 'lucide-react';

export type ProfileTab = 'career' | 'history' | 'leaderboard';

interface ProfileScreenProps {
    initialTab?: ProfileTab;
}

export const ProfileScreen = ({ initialTab = 'career' }: ProfileScreenProps) => {
    const navigate = useNavigate();
    const location = useLocation();
    const isStandalone = import.meta.env.VITE_APP_MODE === 'standalone';
    const { currentUser } = useAuth();
    const { progress, refetch } = useUserProgress();

    const [activeTab, setActiveTab] = useState<ProfileTab>(() =>
        location.pathname === '/leaderboard' ? 'leaderboard' : initialTab
    );
    const [sessions, setSessions] = useState<GameSession[]>([]);
    const [sessionsLoading, setSessionsLoading] = useState(false);
    const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);

    const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
    const [leaderboardLoading, setLeaderboardLoading] = useState(false);
    const [leaderboardVersion, setLeaderboardVersion] = useState(0);

    const [shareFeedback, setShareFeedback] = useState<string | null>(null);
    const [pushEnabled, setPushEnabled] = useState<boolean>(
        Boolean(progress?.notificationsEnabled)
    );
    const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);
    const [pushLoading, setPushLoading] = useState(false);

    useEffect(() => {
        if (location.pathname === '/leaderboard') {
            setActiveTab('leaderboard');
        }
    }, [location.pathname]);

    useEffect(() => {
        setPushEnabled(Boolean(progress?.notificationsEnabled));
    }, [progress?.notificationsEnabled]);

    // Refetch stats on mount to ensure fresh data
    useEffect(() => {
        refetch();
    }, [refetch]);

    // Load user sessions & backfill leaderboard entry if needed
    useEffect(() => {
        if (!currentUser?.uid) return;
        let cancelled = false;
        setSessionsLoading(true);
        getUserSessions(currentUser.uid, 'survival')
            .then((data) => {
                if (cancelled) return;
                setSessions(data);
                if (data.length > 0 && !currentUser.isAnonymous) {
                    const topScore = data[0]?.score || 0;
                    if (topScore > 0) {
                        syncLeaderboardEntry(
                            currentUser.uid,
                            currentUser.displayName || 'Player',
                            topScore,
                            {
                                sessionsPlayed: progress?.analytics?.sessionsPlayed ?? data.length,
                                totalEquationsSolved: progress?.analytics?.totalEquationsSolved ?? 0,
                            }
                        )
                            .then(() => {
                                if (!cancelled) setLeaderboardVersion((v) => v + 1);
                            })
                            .catch(() => {});
                    }
                }
            })
            .finally(() => {
                if (!cancelled) setSessionsLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [currentUser?.uid, currentUser?.displayName, currentUser?.email, currentUser?.isAnonymous, progress?.analytics?.sessionsPlayed, progress?.analytics?.totalEquationsSolved]);

    // Load global leaderboard when viewing leaderboard tab
    useEffect(() => {
        if (activeTab !== 'leaderboard') return;
        let cancelled = false;
        setLeaderboardLoading(true);
        getGlobalLeaderboard(50)
            .then((entries) => {
                if (!cancelled) setLeaderboard(entries);
            })
            .finally(() => {
                if (!cancelled) setLeaderboardLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [activeTab, leaderboardVersion]);

    // Modal states
    const [showSettingsModal, setShowSettingsModal] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [deletePassword, setDeletePassword] = useState('');
    const [deleteConfirmText, setDeleteConfirmText] = useState('');
    const [deleteError, setDeleteError] = useState('');
    const [deleteLoading, setDeleteLoading] = useState(false);

    // Determine user info & auth provider (never expose email PII in UI)
    const name = currentUser?.displayName || 'Player';
    const shortUid = currentUser?.uid ? currentUser.uid.slice(0, 8) : 'guest';
    const hasPasswordProvider = Boolean(
        currentUser?.providerData.some((p) => p.providerId === 'password')
    );
    const hasGoogleProvider = Boolean(
        currentUser?.providerData.some((p) => p.providerId === 'google.com')
    );

    const handleSignOut = async () => {
        try {
            localStorage.removeItem('mathGame_progress');
            if (currentUser?.uid) {
                localStorage.removeItem(`mathGame_progress_${currentUser.uid}`);
            }
            localStorage.removeItem('six7_tutorial_completed_v1');
            await signOut(auth);
            navigate('/');
        } catch {
            // Sign out error - silent
        }
    };

    const handleDeleteAccount = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!currentUser) return;

        if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
            setDeleteError('Please type DELETE to confirm.');
            return;
        }

        setDeleteError('');
        setDeleteLoading(true);

        try {
            // 1. Re-authenticate BEFORE deleting Firestore data so deleteUser cannot fail with auth/requires-recent-login
            if (hasPasswordProvider && currentUser.email) {
                if (!deletePassword) {
                    setDeleteError('Please enter your password to confirm deletion.');
                    setDeleteLoading(false);
                    return;
                }
                const credential = EmailAuthProvider.credential(currentUser.email, deletePassword);
                await reauthenticateWithCredential(currentUser, credential);
            } else if (hasGoogleProvider) {
                const provider = new GoogleAuthProvider();
                await reauthenticateWithPopup(currentUser, provider);
            }

            // 2. Delete Firestore sessions subcollection, leaderboard entry & user document
            const { doc, deleteDoc, collection, getDocs, writeBatch } = await import('firebase/firestore');
            const { db } = await import('../firebase');

            const userRef = doc(db, 'users', currentUser.uid);
            const sessionsRef = collection(userRef, 'sessions');
            const sessionsSnap = await getDocs(sessionsRef);

            if (!sessionsSnap.empty) {
                const batch = writeBatch(db);
                sessionsSnap.docs.forEach((sessionDoc) => {
                    batch.delete(sessionDoc.ref);
                });
                await batch.commit();
            }

            await deleteDoc(doc(db, 'leaderboard', currentUser.uid)).catch(() => {});
            await deleteDoc(userRef);

            // 3. Clear local cache and delete Firebase Auth account
            localStorage.removeItem('mathGame_progress');
            await deleteUser(currentUser);

            navigate('/');
        } catch (err: unknown) {
            const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
            const message = err instanceof Error ? err.message : '';
            if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
                setDeleteError('Incorrect password. Please try again.');
            } else if (code === 'auth/popup-closed-by-user') {
                setDeleteError('Google verification was cancelled.');
            } else if (code === 'auth/requires-recent-login') {
                setDeleteError('Please sign out, sign back in, and try deleting your account again.');
            } else {
                setDeleteError(message || 'Failed to delete account. Please try again.');
            }
        }
        setDeleteLoading(false);
    };

    const stats = progress?.analytics || {
        totalEquationsSolved: 0,
        totalTimePlayed: 0,
        sessionsPlayed: 0,
        operatorUsage: { add: 0, subtract: 0, multiply: 0, divide: 0 },
        totalCombos: 0
    };

    const formatTime = (seconds: number) => {
        const rounded = Math.max(0, Math.round(seconds));
        const h = Math.floor(rounded / 3600);
        const m = Math.floor((rounded % 3600) / 60);
        const s = rounded % 60;
        if (h > 0) return `${h}h ${m}m`;
        if (m > 0) return `${m}m ${s}s`;
        return `${s}s`;
    };

    const bestScore = useMemo(() => {
        if (sessions.length === 0) return 0;
        return sessions[0].score || 0;
    }, [sessions]);

    const myRank = useMemo(() => {
        if (!currentUser?.uid) return null;
        const idx = leaderboard.findIndex((entry) => entry.userId === currentUser.uid);
        return idx >= 0 ? idx + 1 : null;
    }, [leaderboard, currentUser?.uid]);

    const triggerShare = async (title: string, text: string) => {
        const feedback = await shareContent(title, text);
        if (feedback) {
            setShareFeedback(feedback);
            setTimeout(() => setShareFeedback(null), 3000);
        }
    };

    const handleShareCareer = () => {
        triggerShare(
            `SIX-7 Career Stats — ${name}`,
            `I've solved ${stats.totalEquationsSolved} math equations across ${stats.sessionsPlayed} games in SIX-7 with a high score of ${bestScore.toLocaleString()}! Think you can beat me?`
        );
    };

    const handleShareSession = (session: GameSession) => {
        const ops = session.analytics?.operatorCounts || { add: 0, subtract: 0, multiply: 0, divide: 0 };
        const helpers = session.analytics?.helperUsage || { hint: 0, fiftyFifty: 0, resetTarget: 0, shuffle: 0 };
        const totalHelpers = helpers.hint + helpers.fiftyFifty + helpers.resetTarget + helpers.shuffle;
        triggerShare(
            `SIX-7 Match Score: ${session.score.toLocaleString()}`,
            `Scored ${session.score.toLocaleString()} in ${session.mode.toUpperCase()} (${formatTime(session.timeTaken)})! Ops: +${ops.add} -${ops.subtract} ×${ops.multiply} ÷${ops.divide} | Helpers used: ${totalHelpers}. Beat my score!`
        );
    };

    const handleShareLeaderboard = () => {
        const rankText = myRank ? `Ranked #${myRank} globally` : 'Climbing the global ranks';
        triggerShare(
            `SIX-7 Global Leaderboard — ${name}`,
            `${rankText} in SIX-7 Speed Math with a high score of ${bestScore.toLocaleString()}! Join and see where you stand!`
        );
    };

    const handleTogglePush = async () => {
        if (!currentUser?.uid || pushLoading) return;
        setPushLoading(true);
        setPushStatusMsg(null);
        try {
            if (pushEnabled) {
                await disablePushOptIn(currentUser.uid);
                setPushEnabled(false);
                setPushStatusMsg('Comeback reminders turned off.');
            } else {
                const res = await requestPushOptIn(currentUser.uid);
                if (res.granted) {
                    setPushEnabled(true);
                    setPushStatusMsg(
                        res.token
                            ? 'Comeback reminders enabled!'
                            : 'Reminders enabled! (Add VAPID key for background push)'
                    );
                } else {
                    setPushEnabled(false);
                    setPushStatusMsg(
                        res.reason === 'denied'
                            ? 'Notification permission was denied in browser settings.'
                            : 'Push notifications are not supported on this browser.'
                    );
                }
            }
        } finally {
            setPushLoading(false);
        }
    };

    // --- DATA RESET (For Beta Testing) ---
    const handleResetStats = async () => {
        if (!currentUser || !window.confirm("Are you sure? This will WIPEOUT all your career stats, sessions, and progress. This cannot be undone.")) return;

        try {
            const { doc, deleteDoc, collection, getDocs, writeBatch } = await import('firebase/firestore');
            const { db, ensureUserDocument } = await import('../firebase');

            const userRef = doc(db, 'users', currentUser.uid);
            const sessionsRef = collection(userRef, 'sessions');

            // 1. Delete all session documents
            const sessionsSnap = await getDocs(sessionsRef);
            if (!sessionsSnap.empty) {
                const batch = writeBatch(db);
                sessionsSnap.docs.forEach(sessionDoc => {
                    batch.delete(sessionDoc.ref);
                });
                await batch.commit();
            }

            // 2. Delete the entire user document (removes ALL fields including corrupted ones)
            await deleteDoc(userRef);

            // 3. Recreate a fresh user document with defaults & clear local tutorial cache
            await ensureUserDocument(currentUser.uid);
            localStorage.removeItem('six7_tutorial_completed_v1');
            localStorage.removeItem('mathGame_progress');

            alert("Reset complete! Your data has been wiped.");
            window.location.reload();
        } catch (e) {
            console.error("Reset failed", e);
            alert("Failed to reset stats: " + (e instanceof Error ? e.message : String(e)));
        }
    };

    return (
        <div className="h-screen bg-[#0a0a0f] text-white font-sans overflow-hidden flex flex-col">
            <div className="flex-1 overflow-y-auto p-6 scrollbar-hide">
                <div className="max-w-md mx-auto pb-20">
                    <div className="flex items-center justify-between gap-3 mb-5">
                        <div className="flex items-center gap-3">
                            <button
                                onClick={() => navigate(isStandalone ? '/' : '/modes')}
                                aria-label="Back"
                                className="p-2 -ml-2 hover:bg-white/10 rounded-xl transition-colors"
                            >
                                <svg className="w-6 h-6 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                                </svg>
                            </button>
                            <h1 className="text-xl font-black italic">
                                {activeTab === 'leaderboard' ? 'LEADERBOARD' : activeTab === 'history' ? 'MATCH HISTORY' : 'PROFILE'}
                            </h1>
                        </div>
                        <div className="flex items-center gap-2">
                            {shareFeedback && (
                                <span
                                    data-testid="profile-share-feedback"
                                    className="text-xs font-bold text-yellow-300 bg-yellow-400/10 border border-yellow-400/30 px-2.5 py-1 rounded-full"
                                >
                                    {shareFeedback}
                                </span>
                            )}
                            <button
                                type="button"
                                data-testid="settings-button"
                                aria-label="Account Settings"
                                onClick={() => setShowSettingsModal(true)}
                                className="p-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-gray-300 hover:text-white transition-colors"
                            >
                                <Settings className="w-5 h-5" />
                            </button>
                        </div>
                    </div>

                    {activeTab !== 'leaderboard' && (
                        <div className="bg-white/5 border border-white/10 rounded-2xl p-4 mb-5 flex items-center gap-4">
                            <div className="w-12 h-12 bg-gradient-to-br from-purple-500 to-blue-500 rounded-full flex items-center justify-center text-lg font-bold shadow-lg ring-2 ring-white/10 shrink-0">
                                {name[0].toUpperCase()}
                            </div>
                            <div className="min-w-0 flex-1">
                                <h2 className="text-base font-bold truncate">{name}</h2>
                                <p className="text-xs text-gray-400 truncate">
                                    {myRank ? `Global #${myRank} • ` : ''}
                                    {sessions.length} {sessions.length === 1 ? 'Run' : 'Runs'}
                                </p>
                            </div>
                            <div className="text-right shrink-0">
                                <div className="text-[10px] text-yellow-400/80 font-bold uppercase tracking-wider">Best Run</div>
                                <div className="text-lg font-black text-yellow-400">{bestScore.toLocaleString()}</div>
                            </div>
                        </div>
                    )}

                    {/* Tab Navigation */}
                    <div className="grid grid-cols-3 gap-2 bg-[#12131f] p-1.5 rounded-2xl border border-white/10 mb-6" role="tablist">
                        {[
                            { id: 'career' as const, label: 'Career', icon: BarChart3 },
                            { id: 'history' as const, label: 'History', icon: History },
                            { id: 'leaderboard' as const, label: 'Ranks', icon: Trophy },
                        ].map((tab) => {
                            const Icon = tab.icon;
                            const isActive = activeTab === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={isActive}
                                    data-testid={`profile-tab-${tab.id}`}
                                    onClick={() => setActiveTab(tab.id)}
                                    className={`py-2.5 px-3 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
                                        isActive
                                            ? 'bg-yellow-400 text-gray-950 shadow-md'
                                            : 'text-gray-400 hover:text-white hover:bg-white/5'
                                    }`}
                                >
                                    <Icon className="w-3.5 h-3.5" />
                                    <span>{tab.label}</span>
                                </button>
                            );
                        })}
                    </div>

                    {/* CAREER TAB */}
                    {activeTab === 'career' && (
                        <div className="space-y-4">
                            <div className="flex items-center justify-between pl-2">
                                <h3 className="text-gray-500 font-bold text-xs uppercase tracking-widest">Career Stats</h3>
                                <button
                                    type="button"
                                    data-testid="share-career-button"
                                    onClick={handleShareCareer}
                                    className="flex items-center gap-1.5 text-xs font-bold text-yellow-300 hover:text-yellow-200 bg-yellow-400/10 hover:bg-yellow-400/20 border border-yellow-400/25 px-3 py-1.5 rounded-xl transition-colors"
                                >
                                    <Share2 className="w-3.5 h-3.5" />
                                    <span>Share Stats</span>
                                </button>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="bg-[#12131f] border border-white/10 rounded-2xl p-4 flex flex-col items-center">
                                    <span className="text-2xl font-black text-white">{stats.totalEquationsSolved}</span>
                                    <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Solved</span>
                                </div>
                                <div className="bg-[#12131f] border border-white/10 rounded-2xl p-4 flex flex-col items-center">
                                    <span className="text-2xl font-black text-white">{formatTime(stats.totalTimePlayed)}</span>
                                    <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Time Played</span>
                                </div>
                                <div className="bg-[#12131f] border border-white/10 rounded-2xl p-4 flex flex-col items-center">
                                    <span className="text-2xl font-black text-yellow-400">{stats.totalCombos || 0}</span>
                                    <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Speed Combos</span>
                                </div>
                                <div className="bg-[#12131f] border border-white/10 rounded-2xl p-4 flex flex-col items-center">
                                    <span className="text-2xl font-black text-blue-400">{stats.sessionsPlayed}</span>
                                    <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Sessions</span>
                                </div>
                            </div>

                            <h3 className="text-gray-500 font-bold text-xs uppercase tracking-widest pl-2 mt-6">Operator Mastery</h3>
                            <div className="bg-[#12131f] border border-white/10 rounded-2xl p-5">
                                {[
                                    { key: 'add', label: '+', color: 'bg-emerald-500' },
                                    { key: 'subtract', label: '-', color: 'bg-blue-500' },
                                    { key: 'multiply', label: '×', color: 'bg-purple-500' },
                                    { key: 'divide', label: '÷', color: 'bg-amber-500' },
                                ].map(op => {
                                    const val = stats.operatorUsage[op.key as keyof typeof stats.operatorUsage] || 0;
                                    const max = Math.max(1, Math.max(...Object.values(stats.operatorUsage)));
                                    const pct = max > 0 ? (val / max) * 100 : 0;

                                    return (
                                        <div key={op.key} className="flex items-center gap-3 mb-3 last:mb-0">
                                            <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center font-black text-gray-300">
                                                {op.label}
                                            </div>
                                            <div className="flex-1">
                                                <div className="h-2 bg-gray-800 rounded-full overflow-hidden">
                                                    <motion.div
                                                        initial={{ width: 0 }}
                                                        whileInView={{ width: `${pct}%` }}
                                                        className={`h-full ${op.color}`}
                                                    />
                                                </div>
                                            </div>
                                            <div className="w-12 text-right font-bold text-sm text-gray-400">
                                                {val}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Comeback Reminders Opt-In */}
                            <h3 className="text-gray-500 font-bold text-xs uppercase tracking-widest pl-2 mt-6">Reminders</h3>
                            <div className="bg-[#12131f] border border-white/10 rounded-2xl p-4 flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-10 h-10 rounded-xl bg-blue-500/15 text-blue-300 flex items-center justify-center shrink-0">
                                        {pushEnabled ? <Bell className="w-5 h-5" /> : <BellOff className="w-5 h-5 text-gray-500" />}
                                    </div>
                                    <div className="min-w-0">
                                        <div className="text-sm font-bold text-white">Comeback Nudges</div>
                                        <div className="text-xs text-gray-400">
                                            {isPushSupported()
                                                ? 'Occasional reminder if you are away for 3+ days'
                                                : 'In-app welcome-back reminders active'}
                                        </div>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    data-testid="push-toggle-button"
                                    disabled={pushLoading}
                                    onClick={handleTogglePush}
                                    className={`px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider shrink-0 transition-colors ${
                                        pushEnabled
                                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30'
                                            : 'bg-white/10 text-gray-200 border border-white/10 hover:bg-white/15'
                                    }`}
                                >
                                    {pushLoading ? '...' : pushEnabled ? 'On' : 'Enable'}
                                </button>
                            </div>
                            {pushStatusMsg && (
                                <p data-testid="push-status-msg" className="text-xs text-gray-400 px-2">
                                    {pushStatusMsg}
                                </p>
                            )}
                        </div>
                    )}

                    {/* MATCH HISTORY TAB */}
                    {activeTab === 'history' && (
                        <div className="space-y-3" data-testid="match-history-list">
                            <div className="flex items-center justify-between pl-2">
                                <h3 className="text-gray-500 font-bold text-xs uppercase tracking-widest">
                                    Your Runs • Highest First
                                </h3>
                            </div>

                            {sessionsLoading ? (
                                <div className="py-10 text-center text-sm text-gray-400">Loading match history...</div>
                            ) : sessions.length === 0 ? (
                                <div className="bg-[#12131f] border border-white/10 rounded-2xl p-6 text-center text-sm text-gray-400">
                                    No games recorded yet. Play a round to see your match analytics!
                                </div>
                            ) : (
                                sessions.map((session, index) => {
                                    const sessionKey = session.id || `${session.completedAt}-${index}`;
                                    const isExpanded = expandedSessionId === sessionKey;
                                    const ops = session.analytics?.operatorCounts || { add: 0, subtract: 0, multiply: 0, divide: 0 };
                                    const helpers = session.analytics?.helperUsage || { hint: 0, fiftyFifty: 0, resetTarget: 0, shuffle: 0 };
                                    const totalHelpers = helpers.hint + helpers.fiftyFifty + helpers.resetTarget + helpers.shuffle;

                                    return (
                                        <div
                                            key={sessionKey}
                                            data-testid={`history-item-${index}`}
                                            className="bg-[#12131f] border border-white/10 rounded-2xl overflow-hidden"
                                        >
                                            <div
                                                onClick={() => setExpandedSessionId(isExpanded ? null : sessionKey)}
                                                role="button"
                                                tabIndex={0}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                        e.preventDefault();
                                                        setExpandedSessionId(isExpanded ? null : sessionKey);
                                                    }
                                                }}
                                                className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-white/5 transition-colors cursor-pointer"
                                            >
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <span className={`px-2 h-8 min-w-[2.25rem] rounded-xl flex items-center justify-center text-[11px] font-black shrink-0 ${
                                                        index === 0 ? 'bg-yellow-400 text-gray-950' : 'bg-white/5 text-gray-400'
                                                    }`}>
                                                        {index === 0 ? 'BEST' : `#${index + 1}`}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-lg font-black text-white">
                                                                {session.score.toLocaleString()}
                                                            </span>
                                                            {!isStandalone && (
                                                                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-white/10 text-gray-300">
                                                                    Time Challenge
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="text-xs text-gray-400">
                                                            {formatTime(session.timeTaken)} • {new Date(session.completedAt).toLocaleDateString()}
                                                            {session.analytics?.helperUsage ? ` • ${totalHelpers} helpers` : ''}
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0 text-gray-400">
                                                    <button
                                                        type="button"
                                                        data-testid={`share-session-row-button-${index}`}
                                                        aria-label="Share this match"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleShareSession(session);
                                                        }}
                                                        className="p-2 rounded-xl bg-yellow-400/10 hover:bg-yellow-400/20 border border-yellow-400/25 text-yellow-300 hover:text-yellow-200 transition-colors"
                                                    >
                                                        <Share2 className="w-3.5 h-3.5" />
                                                    </button>
                                                    {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                                </div>
                                            </div>

                                            {isExpanded && (
                                                <div
                                                    data-testid={`history-details-${index}`}
                                                    className="px-4 pb-4 pt-2 border-t border-white/5 space-y-3 bg-black/20"
                                                >
                                                    <div>
                                                        <div className="text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                                            Operators Used
                                                        </div>
                                                        <div className="grid grid-cols-4 gap-2 text-center">
                                                            <div className="bg-white/5 rounded-xl py-2">
                                                                <div className="text-xs font-black text-emerald-400">+</div>
                                                                <div className="text-sm font-bold text-white">{ops.add || 0}</div>
                                                            </div>
                                                            <div className="bg-white/5 rounded-xl py-2">
                                                                <div className="text-xs font-black text-blue-400">−</div>
                                                                <div className="text-sm font-bold text-white">{ops.subtract || 0}</div>
                                                            </div>
                                                            <div className="bg-white/5 rounded-xl py-2">
                                                                <div className="text-xs font-black text-purple-400">×</div>
                                                                <div className="text-sm font-bold text-white">{ops.multiply || 0}</div>
                                                            </div>
                                                            <div className="bg-white/5 rounded-xl py-2">
                                                                <div className="text-xs font-black text-amber-400">÷</div>
                                                                <div className="text-sm font-bold text-white">{ops.divide || 0}</div>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div>
                                                        <div className="text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                                            Helpers Used
                                                        </div>
                                                        <div className="grid grid-cols-4 gap-2 text-center">
                                                            <div className="bg-white/5 rounded-xl py-2">
                                                                <div className="text-[10px] text-gray-400">Hint</div>
                                                                <div className="text-sm font-bold text-white">{helpers.hint || 0}</div>
                                                            </div>
                                                            <div className="bg-white/5 rounded-xl py-2">
                                                                <div className="text-[10px] text-gray-400">50/50</div>
                                                                <div className="text-sm font-bold text-white">{helpers.fiftyFifty || 0}</div>
                                                            </div>
                                                            <div className="bg-white/5 rounded-xl py-2">
                                                                <div className="text-[10px] text-gray-400">Reroll</div>
                                                                <div className="text-sm font-bold text-white">{helpers.resetTarget || 0}</div>
                                                            </div>
                                                            <div className="bg-white/5 rounded-xl py-2">
                                                                <div className="text-[10px] text-gray-400">Shuffle</div>
                                                                <div className="text-sm font-bold text-white">{helpers.shuffle || 0}</div>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center justify-between pt-1">
                                                        <span className="text-xs text-gray-400">
                                                            Combos: <strong className="text-yellow-400">{session.analytics?.combos || 0}</strong>
                                                        </span>
                                                        <button
                                                            type="button"
                                                            data-testid="share-session-button"
                                                            onClick={() => handleShareSession(session)}
                                                            className="flex items-center gap-1.5 text-xs font-bold text-yellow-300 hover:text-yellow-200 bg-yellow-400/10 hover:bg-yellow-400/20 border border-yellow-400/25 px-3 py-1.5 rounded-xl transition-colors"
                                                        >
                                                            <Share2 className="w-3.5 h-3.5" />
                                                            <span>Share Match</span>
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })
                            )}

                            {/* Sticky Play CTA on History */}
                            <div className="sticky bottom-0 bg-gradient-to-t from-[#0a0a0f] via-[#0a0a0f]/95 to-transparent pt-4 pb-2">
                                <button
                                    type="button"
                                    data-testid="history-play-cta"
                                    onClick={() => navigate('/play', { state: { mode: 'survival', level: 1 } })}
                                    className="w-full py-3.5 rounded-2xl bg-yellow-400 hover:bg-yellow-300 text-gray-950 font-black text-sm uppercase tracking-wider shadow-[0_0_24px_rgba(250,204,21,0.3)] flex items-center justify-center gap-2 transition-colors"
                                >
                                    <Play className="w-4 h-4 fill-current" />
                                    <span>{bestScore > 0 ? 'Beat Your Best — Play Now' : 'Play Now'}</span>
                                </button>
                            </div>
                        </div>
                    )}

                    {/* GLOBAL LEADERBOARD TAB */}
                    {activeTab === 'leaderboard' && (
                        <div className="space-y-3" data-testid="global-leaderboard-list">
                            <div className="flex items-center justify-between gap-2 pl-1">
                                <div className="flex items-center gap-2">
                                    <h3 className="text-gray-400 font-bold text-xs uppercase tracking-widest">
                                        Global Top 10
                                    </h3>
                                    <span className="text-[10px] font-bold uppercase tracking-wider bg-white/5 border border-white/10 text-gray-400 px-2 py-0.5 rounded-full">
                                        Best Single Run
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    data-testid="share-leaderboard-button"
                                    onClick={handleShareLeaderboard}
                                    className="flex items-center gap-1.5 text-xs font-bold text-yellow-300 hover:text-yellow-200 bg-yellow-400/10 hover:bg-yellow-400/20 border border-yellow-400/25 px-3 py-1.5 rounded-xl transition-colors shrink-0"
                                >
                                    <Share2 className="w-3.5 h-3.5" />
                                    <span>Share Rank</span>
                                </button>
                            </div>

                            {leaderboardLoading ? (
                                <div className="py-10 text-center text-sm text-gray-400">Loading global leaderboard...</div>
                            ) : leaderboard.length === 0 ? (
                                <div className="bg-[#12131f] border border-white/10 rounded-2xl p-6 text-center text-sm text-gray-400">
                                    No leaderboard entries yet. Finish a game to claim #1!
                                </div>
                            ) : (
                                <>
                                    {/* Top-3 Arcade Podium (#2 left, #1 center tallest, #3 right) */}
                                    <div className="grid grid-cols-3 items-end gap-2 pt-2">
                                        {[1, 0, 2].map((podiumIdx) => {
                                            const entry = leaderboard[podiumIdx];
                                            if (!entry) {
                                                return <div key={`empty-${podiumIdx}`} className="h-24" />;
                                            }
                                            const isMe = entry.userId === currentUser?.uid;
                                            const isFirst = podiumIdx === 0;
                                            const isSecond = podiumIdx === 1;
                                            const heightClass = isFirst ? 'min-h-[146px]' : isSecond ? 'min-h-[126px]' : 'min-h-[114px]';
                                            const cardStyle = isFirst
                                                ? 'bg-gradient-to-b from-yellow-400/20 to-[#12131f] border-yellow-400/60 shadow-[0_0_24px_rgba(250,204,21,0.18)]'
                                                : isMe
                                                  ? 'bg-gradient-to-b from-blue-500/20 to-[#12131f] border-blue-400/50'
                                                  : 'bg-[#12131f] border-white/10';
                                            const badgeStyle = isFirst
                                                ? 'bg-yellow-400 text-gray-950 shadow-[0_0_16px_rgba(250,204,21,0.45)]'
                                                : isSecond
                                                  ? 'bg-slate-200 text-gray-950'
                                                  : 'bg-amber-600 text-white';

                                            return (
                                                <div
                                                    key={entry.userId}
                                                    data-testid={`leaderboard-row-${podiumIdx}`}
                                                    className={`rounded-2xl p-3 border flex flex-col items-center justify-between text-center ${heightClass} ${cardStyle}`}
                                                >
                                                    <div className="flex flex-col items-center">
                                                        {isFirst && <span className="text-sm leading-none mb-0.5">👑</span>}
                                                        <div className={`w-11 h-11 rounded-2xl flex items-center justify-center text-base font-black ${badgeStyle}`}>
                                                            #{podiumIdx + 1}
                                                        </div>
                                                    </div>

                                                    <div className="w-full min-w-0 my-1">
                                                        <div className="text-xs font-bold text-white truncate flex items-center justify-center gap-1">
                                                            <span className="truncate">{entry.displayName}</span>
                                                            {isMe && (
                                                                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-blue-500 text-white shrink-0">
                                                                    YOU
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className={`text-sm font-black mt-0.5 ${isFirst ? 'text-yellow-400' : 'text-white'}`}>
                                                            {(entry.bestScore || 0).toLocaleString()}
                                                        </div>
                                                        <div className="text-[9px] text-gray-400 uppercase tracking-wider font-bold">
                                                            Best Run
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {/* Rival Chase Strip (forward-looking only, no duplicate rank) */}
                                    <div
                                        data-testid="rival-chase-banner"
                                        className="bg-blue-500/10 border border-blue-400/25 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-2"
                                    >
                                        <span className="text-xs font-bold text-blue-100">
                                            {myRank === 1 && leaderboard[1]
                                                ? `👑 +${(bestScore - leaderboard[1].bestScore).toLocaleString()} pts ahead of #2`
                                                : myRank && myRank > 1 && leaderboard[myRank - 2]
                                                  ? `🎯 ${(leaderboard[myRank - 2].bestScore - bestScore).toLocaleString()} pts to pass #${myRank - 1} (${leaderboard[myRank - 2].displayName})`
                                                  : myRank
                                                    ? `Rank #${myRank} of ${leaderboard.length}`
                                                    : 'Finish 1 run to claim a global rank!'}
                                        </span>
                                    </div>

                                    {/* Ranks #4 to #10 */}
                                    {leaderboard.slice(3, 10).map((entry, offset) => {
                                        const idx = offset + 3;
                                        const isMe = entry.userId === currentUser?.uid;

                                        return (
                                            <div
                                                key={entry.userId}
                                                data-testid={`leaderboard-row-${idx}`}
                                                className={`rounded-2xl p-3.5 border flex items-center justify-between gap-3 ${
                                                    isMe
                                                        ? 'bg-blue-500/15 border-blue-400/40'
                                                        : 'bg-[#12131f] border-white/10'
                                                }`}
                                            >
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <span className="w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black shrink-0 bg-white/5 text-gray-300">
                                                        #{idx + 1}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <div className="text-sm font-bold text-white truncate">
                                                            {entry.displayName}{' '}
                                                            {isMe && <span className="text-blue-300 text-xs">(You)</span>}
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="text-right shrink-0">
                                                    <div className="text-base font-black text-white">
                                                        {(entry.bestScore || 0).toLocaleString()}
                                                    </div>
                                                    <div className="text-[9px] text-gray-500 uppercase tracking-wider font-bold">
                                                        Best Run
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}

                                    {/* Pinned Row if user is #11+ */}
                                    {myRank && myRank > 10 && leaderboard[myRank - 1] && (
                                        <div
                                            data-testid="leaderboard-self-outside-top10"
                                            className="mt-2 pt-2 border-t border-white/10"
                                        >
                                            <div className="rounded-2xl p-3.5 border bg-blue-500/15 border-blue-400/40 flex items-center justify-between gap-3">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <span className="w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black shrink-0 bg-blue-500/30 text-blue-200">
                                                        #{myRank}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <div className="text-sm font-bold text-white truncate">
                                                            {leaderboard[myRank - 1].displayName}{' '}
                                                            <span className="text-blue-300 text-xs">(You)</span>
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="text-right shrink-0">
                                                    <div className="text-base font-black text-white">
                                                        {(leaderboard[myRank - 1].bestScore || 0).toLocaleString()}
                                                    </div>
                                                    <div className="text-[9px] text-gray-400 uppercase tracking-wider font-bold">
                                                        Best Run
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}

                            {/* Sticky Play CTA on Leaderboard */}
                            <div className="sticky bottom-0 bg-gradient-to-t from-[#0a0a0f] via-[#0a0a0f]/95 to-transparent pt-4 pb-2">
                                <button
                                    type="button"
                                    data-testid="leaderboard-play-cta"
                                    onClick={() => navigate('/play', { state: { mode: 'survival', level: 1 } })}
                                    className="w-full py-3.5 rounded-2xl bg-yellow-400 hover:bg-yellow-300 text-gray-950 font-black text-sm uppercase tracking-wider shadow-[0_0_24px_rgba(250,204,21,0.3)] flex items-center justify-center gap-2 transition-colors"
                                >
                                    {myRank === 1 ? (
                                        <>
                                            <Flame className="w-4 h-4" />
                                            <span>Defend #1 — Play Again</span>
                                        </>
                                    ) : myRank && myRank > 1 ? (
                                        <>
                                            <Zap className="w-4 h-4 fill-current" />
                                            <span>Beat #{myRank - 1} — Play Now</span>
                                        </>
                                    ) : (
                                        <>
                                            <Play className="w-4 h-4 fill-current" />
                                            <span>Play Now</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Account Settings Modal (keeps Sign Out / Delete Account out of competitive tabs) */}
            <AnimatePresence>
                {showSettingsModal && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
                    >
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            data-testid="settings-modal"
                            className="w-full max-w-md bg-[#12121a] border border-white/15 rounded-3xl p-6 shadow-2xl space-y-4"
                        >
                            <div className="flex items-center justify-between">
                                <div>
                                    <h3 className="text-lg font-black text-white">Account Settings</h3>
                                    <p className="text-xs text-gray-400 font-mono">ID: {shortUid}...</p>
                                </div>
                                <button
                                    type="button"
                                    aria-label="Close Settings"
                                    onClick={() => setShowSettingsModal(false)}
                                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>

                            <button
                                type="button"
                                onClick={handleSignOut}
                                className="w-full py-3.5 bg-white/5 border border-white/10 text-gray-200 font-bold rounded-xl hover:bg-white/10 transition-all"
                            >
                                Sign Out
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    setShowSettingsModal(false);
                                    setDeleteError('');
                                    setDeletePassword('');
                                    setDeleteConfirmText('');
                                    setShowDeleteModal(true);
                                }}
                                className="w-full py-3.5 bg-red-500/10 border border-red-500/20 text-red-400 font-bold text-sm rounded-xl hover:bg-red-500/20 transition-all"
                            >
                                Delete Account
                            </button>

                            <div className="pt-2 text-center">
                                <a
                                    href="/privacy.html"
                                    className="text-xs text-gray-500 hover:text-gray-300 underline underline-offset-4 transition-colors"
                                >
                                    Privacy Policy
                                </a>
                            </div>

                            {import.meta.env.DEV && (
                                <div className="pt-2 text-center border-t border-white/5">
                                    <button
                                        type="button"
                                        onClick={handleResetStats}
                                        className="text-[10px] text-red-500/40 hover:text-red-500 font-bold uppercase tracking-widest transition-colors"
                                    >
                                        [Debug] Reset All Data
                                    </button>
                                </div>
                            )}
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Delete Account Confirmation Modal */}
            <AnimatePresence>
                {showDeleteModal && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
                    >
                        <motion.form
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            onSubmit={handleDeleteAccount}
                            className="w-full max-w-md bg-[#12121a] border border-red-500/30 rounded-3xl p-6 shadow-2xl"
                        >
                            <h3 className="text-xl font-black text-red-400 mb-2">Delete Account</h3>
                            <p className="text-sm text-gray-400 mb-4 leading-relaxed">
                                This permanently deletes your Six-7 account, career stats, and session history. This action cannot be undone.
                            </p>

                            {deleteError && (
                                <div className="bg-red-500/10 border border-red-500/40 text-red-400 px-3 py-2.5 rounded-xl mb-4 text-xs text-center">
                                    {deleteError}
                                </div>
                            )}

                            <div className="space-y-3 mb-5">
                                {hasPasswordProvider && (
                                    <div>
                                        <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">
                                            Current Password
                                        </label>
                                        <input
                                            type="password"
                                            required
                                            autoComplete="current-password"
                                            value={deletePassword}
                                            onChange={(e) => setDeletePassword(e.target.value)}
                                            className="w-full bg-black/30 border border-white/10 rounded-xl px-3.5 py-2.5 text-white text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                                            placeholder="Enter your password"
                                        />
                                    </div>
                                )}

                                <div>
                                    <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">
                                        Type DELETE to confirm
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        value={deleteConfirmText}
                                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                                        className="w-full bg-black/30 border border-white/10 rounded-xl px-3.5 py-2.5 text-white text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                                        placeholder="DELETE"
                                    />
                                </div>
                            </div>

                            <div className="flex gap-3">
                                <button
                                    type="button"
                                    disabled={deleteLoading}
                                    onClick={() => setShowDeleteModal(false)}
                                    className="flex-1 py-3 bg-white/10 hover:bg-white/15 text-gray-300 font-bold text-sm rounded-xl transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={deleteLoading}
                                    className="flex-1 py-3 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-bold text-sm rounded-xl transition-colors"
                                >
                                    {deleteLoading
                                        ? 'Deleting...'
                                        : hasGoogleProvider && !hasPasswordProvider
                                            ? 'Verify & Delete'
                                            : 'Delete Forever'}
                                </button>
                            </div>
                        </motion.form>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};
