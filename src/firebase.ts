
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getAnalytics, logEvent } from 'firebase/analytics';

// Your web app's Firebase configuration
const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID
};

// Initialize Firebase
import { doc, setDoc, getDoc, updateDoc, increment, initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager, collection, addDoc, serverTimestamp, getDocs, query, orderBy, limit } from 'firebase/firestore';
import { type LevelResult, type UserProgress, type GameSession, type UserAnalytics, type LeaderboardEntry, type DailyStreak } from './types/game';

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const analytics = getAnalytics(app);

// Modern Persistence Setup with robust error fallback
let dbInstance;
try {
    dbInstance = initializeFirestore(app, {
        localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager()
        }),
        experimentalForceLongPolling: true,
    });
} catch {
    // If persistent cache fails (e.g. IndexedDB locked after force kill), fallback to standard getFirestore
    try {
        dbInstance = getFirestore(app);
    } catch {
        dbInstance = null as any;
    }
}
export const db = dbInstance;

// Persistence Helpers
export const saveLevelProgress = async (userId: string, level: number, result: LevelResult) => {
    const userRef = doc(db, 'users', userId);

    try {
        const userSnap = await getDoc(userRef);

        if (!userSnap.exists()) {
            // Create new user profile if not exists
            const initialData: UserProgress = {
                currentLevel: level === 1 && result.stars > 0 ? 2 : 1,
                totalStars: result.stars,
                levelStats: { [level]: result },
                unlockedOperators: ['+']
            };
            await setDoc(userRef, initialData);
        } else {
            // Update existing
            const key = `levelStats.${level}`;
            const data = userSnap.data() as UserProgress;

            // Check if we improved the score/stars for this level
            const oldResult = data.levelStats?.[level];
            const isImprovement = !oldResult || result.score > oldResult.score || result.stars > oldResult.stars;

            if (isImprovement) {
                const updates: any = {
                    [key]: result
                };

                // Unlock next level if this was the latest level
                if (level >= (data.currentLevel || 1) && result.stars > 0) {
                    updates.currentLevel = level + 1;
                }

                // Update total stars diff
                const starDiff = result.stars - (oldResult?.stars || 0);
                if (starDiff > 0) {
                    updates.totalStars = increment(starDiff);
                }

                await updateDoc(userRef, updates);
            }
        }
    } catch {
        // Error saving progress - silent fail for offline support
    }
};

export const getUserProgress = async (userId: string): Promise<UserProgress | null> => {
    try {
        const userRef = doc(db, 'users', userId);
        const snap = await getDoc(userRef);
        if (snap.exists()) return snap.data() as UserProgress;
        return null;
    } catch {
        // Error loading progress (likely offline)
        return null;
    }
};

export const computeNextDailyStreak = (
    prev: DailyStreak | undefined,
    nowMs: number = Date.now()
): DailyStreak => {
    const today = new Date(nowMs).toISOString().slice(0, 10);
    const yesterday = new Date(nowMs - 86_400_000).toISOString().slice(0, 10);

    if (!prev || !prev.lastPlayedDay) {
        return {
            current: 1,
            longest: Math.max(prev?.longest || 0, 1),
            lastPlayedDay: today,
            totalDaysPlayed: (prev?.totalDaysPlayed || 0) + 1,
        };
    }

    if (prev.lastPlayedDay === today) {
        return prev;
    }

    const nextCurrent = prev.lastPlayedDay === yesterday ? (prev.current || 0) + 1 : 1;
    return {
        current: nextCurrent,
        longest: Math.max(prev.longest || 0, nextCurrent),
        lastPlayedDay: today,
        totalDaysPlayed: (prev.totalDaysPlayed || 0) + 1,
    };
};

const logTerminalGameEvent = (session: GameSession) => {
    const eventName =
        session.result === 'win'
            ? 'level_complete'
            : session.result === 'loss'
              ? 'game_over'
              : 'session_abandoned';
    logEvent(analytics, eventName, {
        level: session.level,
        score: session.score,
        time_taken: session.activePlayTimeSeconds ?? session.timeTaken,
        mode: session.mode,
        result: session.result,
        end_reason: session.endReason || session.result,
    });
};

const buildNonAdditiveAggregateUpdates = (
    existing: Partial<UserAnalytics> | undefined,
    session: GameSession,
    addedSolved: number,
    addedComplexity: number,
    addedSolveMs: number,
    addedTimedMatches: number,
    isFinal: boolean
): Record<string, unknown> => {
    const updates: Record<string, unknown> = {
        'analytics.schemaVersion': 2,
    };
    const nowMs = session.completedAt || Date.now();

    if (!existing?.firstPlayedAt) {
        updates['analytics.firstPlayedAt'] = nowMs;
    }

    const nextMaxCombo = Math.max(existing?.maxComboStreak || 0, session.analytics.maxComboStreak || 0);
    if (nextMaxCombo > (existing?.maxComboStreak || 0)) {
        updates['analytics.maxComboStreak'] = nextMaxCombo;
    }

    const nextMaxComplexity = Math.max(existing?.maxComplexityScore || 0, session.analytics.maxComplexityScore || 0);
    if (nextMaxComplexity > (existing?.maxComplexityScore || 0)) {
        updates['analytics.maxComplexityScore'] = nextMaxComplexity;
    }

    const nextHighestTarget = Math.max(existing?.highestTargetSolved || 0, session.analytics.highestTargetSolved || 0);
    if (nextHighestTarget > (existing?.highestTargetSolved || 0)) {
        updates['analytics.highestTargetSolved'] = nextHighestTarget;
    }

    const sessionFastest = session.analytics.fastestMatchMs;
    if (typeof sessionFastest === 'number' && sessionFastest >= 0) {
        const prevFastest = existing?.fastestMatchMs;
        if (prevFastest === null || prevFastest === undefined || sessionFastest < prevFastest) {
            updates['analytics.fastestMatchMs'] = sessionFastest;
        }
    }

    if (session.mode === 'survival' && session.score > (existing?.bestScore || 0)) {
        updates['analytics.bestScore'] = session.score;
    }

    const existingModeBest = existing?.bestScoreByMode?.[session.mode] || 0;
    if (session.score > existingModeBest) {
        updates[`analytics.bestScoreByMode.${session.mode}`] = session.score;
    }

    const newTotalSolved = (existing?.totalEquationsSolved || 0) + addedSolved;
    const newTotalComplexity = (existing?.totalComplexityScore || 0) + addedComplexity;
    if (newTotalSolved > 0) {
        updates['analytics.averageComplexityScore'] = Number((newTotalComplexity / newTotalSolved).toFixed(2));
    }

    const newTotalSolveMs = (existing?.totalSolveTimeMs || 0) + addedSolveMs;
    const newTimedMatches = (existing?.timedMatchesCount || 0) + addedTimedMatches;
    if (newTimedMatches > 0) {
        updates['analytics.averageSolveTime'] = Number((newTotalSolveMs / newTimedMatches / 1000).toFixed(3));
    }

    const nextStreak = computeNextDailyStreak(existing?.dailyStreak, nowMs);
    if (
        !existing?.dailyStreak ||
        nextStreak.lastPlayedDay !== existing.dailyStreak.lastPlayedDay ||
        nextStreak.current !== existing.dailyStreak.current
    ) {
        updates['analytics.dailyStreak'] = nextStreak;
    }

    if (session.context) {
        updates['analytics.lastAppMode'] = session.context.appMode;
        updates['analytics.lastPlatform'] = session.context.platform;
    }

    if (isFinal && session.mode === 'survival') {
        const prevRecent = Array.isArray(existing?.recentSurvivalScores) ? existing.recentSurvivalScores : [];
        updates['analytics.recentSurvivalScores'] = [...prevRecent, session.score].slice(-20);
    }

    return updates;
};

// Ensure user document exists (call on auth)
// Uses getDoc check - will NOT overwrite existing data
export const ensureUserDocument = async (userId: string) => {
    try {
        const userRef = doc(db, 'users', userId);
        const userSnap = await getDoc(userRef);

        if (!userSnap.exists()) {
            // Create fresh user document with defaults
            await setDoc(userRef, {
                currentLevel: 1,
                totalStars: 0,
                unlockedOperators: ['+'],
                tutorialCompleted: false,
                createdAt: Date.now(),
                analytics: {
                    schemaVersion: 2,
                    totalEquationsSolved: 0,
                    totalTimePlayed: 0,
                    averageSolveTime: 0,
                    averageComplexityScore: 0,
                    maxComplexityScore: 0,
                    totalComplexityScore: 0,
                    sessionsPlayed: 0,
                    lastPlayed: null,
                    firstPlayedAt: null,
                    operatorUsage: { add: 0, subtract: 0, multiply: 0, divide: 0 },
                    helperUsage: { hint: 0, fiftyFifty: 0, resetTarget: 0, shuffle: 0 },
                    easterEggsTriggered: { meme67: 0, square: 0, prime: 0 },
                    totalCorrectMatches: 0,
                    totalWrongAttempts: 0,
                    totalCombos: 0,
                    maxComboStreak: 0,
                    bestScore: 0,
                    sessionsByMode: { survival: 0, campaign: 0, zen: 0 },
                    resultsByType: { win: 0, loss: 0, abandoned: 0 },
                    recentSurvivalScores: [],
                    dailyStreak: { current: 0, longest: 0, lastPlayedDay: null, totalDaysPlayed: 0 }
                }
            });
        }
        // If doc exists, do nothing - preserve existing data
    } catch (e) {
        console.error("Error ensuring user document:", e);
    }
};

export const saveSessionAnalytics = async (
    userId: string,
    session: GameSession,
    options?: { isFinal?: boolean }
): Promise<string | null> => {
    const isFinal = Boolean(options?.isFinal);
    try {
        const userRef = doc(db, 'users', userId);
        const sessionsRef = collection(userRef, 'sessions');

        // 1. Ensure user doc exists BEFORE incrementing aggregates
        await ensureUserDocument(userId);

        // 2. Save detailed history (History Collection)
        const docRef = await addDoc(sessionsRef, {
            ...session,
            savedAt: serverTimestamp() // Server-side timestamp for accuracy
        });

        // 3. Google Analytics Logging (terminal save only — avoid premature 30s autosave 'game_over')
        if (isFinal) {
            logTerminalGameEvent(session);
        }

        // 4. Update Aggregates (Atomic Increments + bounded non-additive fields)
        const totalSolved = (session.analytics.operatorCounts.add || 0) +
            (session.analytics.operatorCounts.subtract || 0) +
            (session.analytics.operatorCounts.multiply || 0) +
            (session.analytics.operatorCounts.divide || 0);
        const activeSeconds = session.activePlayTimeSeconds ?? session.timeTaken;
        const helpers = session.analytics.helperUsage;
        const eggs = session.analytics.easterEggs;
        const opTiming = session.analytics.operatorTiming;

        const updates: Record<string, unknown> = {
            'analytics.totalEquationsSolved': increment(totalSolved),
            'analytics.totalTimePlayed': increment(activeSeconds),
            'analytics.sessionsPlayed': increment(1),
            'analytics.lastPlayed': session.completedAt || Date.now(),

            // Operator Usage
            'analytics.operatorUsage.add': increment(session.analytics.operatorCounts.add || 0),
            'analytics.operatorUsage.subtract': increment(session.analytics.operatorCounts.subtract || 0),
            'analytics.operatorUsage.multiply': increment(session.analytics.operatorCounts.multiply || 0),
            'analytics.operatorUsage.divide': increment(session.analytics.operatorCounts.divide || 0),

            // Combos & Complexity
            'analytics.totalCombos': increment(session.analytics.combos || 0),
            'analytics.totalComplexityScore': increment(session.analytics.complexityScore || 0),

            // Mode count
            [`analytics.sessionsByMode.${session.mode}`]: increment(1),
        };

        if (isFinal) {
            updates[`analytics.resultsByType.${session.result}`] = increment(1);
            if (session.analytics.cleanRun) {
                updates['analytics.cleanRunsCount'] = increment(1);
            }
        }
        if (session.analytics.correctMatches) updates['analytics.totalCorrectMatches'] = increment(session.analytics.correctMatches);
        if (session.analytics.wrongAttempts) updates['analytics.totalWrongAttempts'] = increment(session.analytics.wrongAttempts);
        if (session.analytics.totalSolveTimeMs) updates['analytics.totalSolveTimeMs'] = increment(session.analytics.totalSolveTimeMs);
        if (session.analytics.timedMatchesCount) updates['analytics.timedMatchesCount'] = increment(session.analytics.timedMatchesCount);
        if (session.analytics.totalTimeBonusEarned) updates['analytics.totalTimeBonusEarned'] = increment(session.analytics.totalTimeBonusEarned);
        if (session.analytics.totalTimePenaltySeconds) updates['analytics.totalTimePenaltySeconds'] = increment(session.analytics.totalTimePenaltySeconds);
        if (session.analytics.multiDigitMatches) updates['analytics.multiDigitMatches'] = increment(session.analytics.multiDigitMatches);
        if (session.analytics.comboBurst5Count) updates['analytics.comboBurst5Count'] = increment(session.analytics.comboBurst5Count);
        if (session.analytics.fullBoardRegens) updates['analytics.fullBoardRegens'] = increment(session.analytics.fullBoardRegens);
        if (session.analytics.coachingHelpClicks) updates['analytics.coachingHelpClicks'] = increment(session.analytics.coachingHelpClicks);
        if (session.analytics.lockedOperatorAttempts) updates['analytics.lockedOperatorAttempts'] = increment(session.analytics.lockedOperatorAttempts);

        if (helpers) {
            if (helpers.hint) updates['analytics.helperUsage.hint'] = increment(helpers.hint);
            if (helpers.fiftyFifty) updates['analytics.helperUsage.fiftyFifty'] = increment(helpers.fiftyFifty);
            if (helpers.resetTarget) updates['analytics.helperUsage.resetTarget'] = increment(helpers.resetTarget);
            if (helpers.shuffle) updates['analytics.helperUsage.shuffle'] = increment(helpers.shuffle);
        }

        if (eggs) {
            if (eggs.meme67) updates['analytics.easterEggsTriggered.meme67'] = increment(eggs.meme67);
            if (eggs.square) updates['analytics.easterEggsTriggered.square'] = increment(eggs.square);
            if (eggs.prime) updates['analytics.easterEggsTriggered.prime'] = increment(eggs.prime);
        }

        if (opTiming) {
            (['add', 'subtract', 'multiply', 'divide'] as const).forEach((op) => {
                if (opTiming[op]?.count) updates[`analytics.operatorTiming.${op}.count`] = increment(opTiming[op].count);
                if (opTiming[op]?.totalMs) updates[`analytics.operatorTiming.${op}.totalMs`] = increment(opTiming[op].totalMs);
            });
        }

        const userSnap = await getDoc(userRef);
        const existingAnalytics = userSnap.exists() ? (userSnap.data()?.analytics as Partial<UserAnalytics> | undefined) : undefined;
        Object.assign(
            updates,
            buildNonAdditiveAggregateUpdates(
                existingAnalytics,
                session,
                totalSolved,
                session.analytics.complexityScore || 0,
                session.analytics.totalSolveTimeMs || 0,
                session.analytics.timedMatchesCount || 0,
                isFinal
            )
        );

        await updateDoc(userRef, updates);

        return docRef.id; // Return ID so we can update it later

    } catch (e) {
        console.error("Error saving analytics:", e);
        return null;
    }
};

// Update an existing session (autosave / final save after autosave)
export const updateSessionAnalytics = async (
    userId: string,
    sessionId: string,
    session: GameSession,
    deltas: UserAnalytics,
    options?: { isFinal?: boolean }
) => {
    const isFinal = Boolean(options?.isFinal);
    try {
        const userRef = doc(db, 'users', userId);
        const sessionRef = doc(db, 'users', userId, 'sessions', sessionId);

        // 1. Update Session Doc (Overwrite with latest snapshot)
        await setDoc(sessionRef, {
            ...session,
            updatedAt: serverTimestamp()
        }, { merge: true });

        // 2. Fire terminal GA4 event once when game ends
        if (isFinal) {
            logTerminalGameEvent(session);
        }

        // 3. Update Aggregates (Atomic Increments using DELTAS)
        const hasDelta =
            deltas.totalEquationsSolved > 0 ||
            deltas.totalTimePlayed > 0 ||
            deltas.totalCombos > 0 ||
            (deltas.totalWrongAttempts || 0) > 0 ||
            isFinal;

        if (hasDelta) {
            const updates: Record<string, unknown> = {
                'analytics.lastPlayed': session.completedAt || Date.now(),
            };

            if (deltas.totalEquationsSolved > 0) updates['analytics.totalEquationsSolved'] = increment(deltas.totalEquationsSolved);
            if (deltas.totalTimePlayed > 0) updates['analytics.totalTimePlayed'] = increment(deltas.totalTimePlayed);
            if (deltas.sessionsPlayed > 0) updates['analytics.sessionsPlayed'] = increment(deltas.sessionsPlayed);

            if (deltas.operatorUsage.add > 0) updates['analytics.operatorUsage.add'] = increment(deltas.operatorUsage.add);
            if (deltas.operatorUsage.subtract > 0) updates['analytics.operatorUsage.subtract'] = increment(deltas.operatorUsage.subtract);
            if (deltas.operatorUsage.multiply > 0) updates['analytics.operatorUsage.multiply'] = increment(deltas.operatorUsage.multiply);
            if (deltas.operatorUsage.divide > 0) updates['analytics.operatorUsage.divide'] = increment(deltas.operatorUsage.divide);

            if (deltas.totalCombos > 0) updates['analytics.totalCombos'] = increment(deltas.totalCombos);
            if (deltas.totalComplexityScore && deltas.totalComplexityScore > 0) updates['analytics.totalComplexityScore'] = increment(deltas.totalComplexityScore);
            if (deltas.totalCorrectMatches && deltas.totalCorrectMatches > 0) updates['analytics.totalCorrectMatches'] = increment(deltas.totalCorrectMatches);
            if (deltas.totalWrongAttempts && deltas.totalWrongAttempts > 0) updates['analytics.totalWrongAttempts'] = increment(deltas.totalWrongAttempts);
            if (deltas.totalSolveTimeMs && deltas.totalSolveTimeMs > 0) updates['analytics.totalSolveTimeMs'] = increment(deltas.totalSolveTimeMs);
            if (deltas.timedMatchesCount && deltas.timedMatchesCount > 0) updates['analytics.timedMatchesCount'] = increment(deltas.timedMatchesCount);
            if (deltas.totalTimeBonusEarned && deltas.totalTimeBonusEarned > 0) updates['analytics.totalTimeBonusEarned'] = increment(deltas.totalTimeBonusEarned);
            if (deltas.totalTimePenaltySeconds && deltas.totalTimePenaltySeconds > 0) updates['analytics.totalTimePenaltySeconds'] = increment(deltas.totalTimePenaltySeconds);
            if (deltas.multiDigitMatches && deltas.multiDigitMatches > 0) updates['analytics.multiDigitMatches'] = increment(deltas.multiDigitMatches);
            if (deltas.comboBurst5Count && deltas.comboBurst5Count > 0) updates['analytics.comboBurst5Count'] = increment(deltas.comboBurst5Count);
            if (deltas.fullBoardRegens && deltas.fullBoardRegens > 0) updates['analytics.fullBoardRegens'] = increment(deltas.fullBoardRegens);
            if (deltas.coachingHelpClicks && deltas.coachingHelpClicks > 0) updates['analytics.coachingHelpClicks'] = increment(deltas.coachingHelpClicks);
            if (deltas.lockedOperatorAttempts && deltas.lockedOperatorAttempts > 0) updates['analytics.lockedOperatorAttempts'] = increment(deltas.lockedOperatorAttempts);

            if (deltas.helperUsage) {
                if (deltas.helperUsage.hint > 0) updates['analytics.helperUsage.hint'] = increment(deltas.helperUsage.hint);
                if (deltas.helperUsage.fiftyFifty > 0) updates['analytics.helperUsage.fiftyFifty'] = increment(deltas.helperUsage.fiftyFifty);
                if (deltas.helperUsage.resetTarget > 0) updates['analytics.helperUsage.resetTarget'] = increment(deltas.helperUsage.resetTarget);
                if (deltas.helperUsage.shuffle > 0) updates['analytics.helperUsage.shuffle'] = increment(deltas.helperUsage.shuffle);
            }

            if (deltas.easterEggsTriggered) {
                if (deltas.easterEggsTriggered.meme67 > 0) updates['analytics.easterEggsTriggered.meme67'] = increment(deltas.easterEggsTriggered.meme67);
                if (deltas.easterEggsTriggered.square > 0) updates['analytics.easterEggsTriggered.square'] = increment(deltas.easterEggsTriggered.square);
                if (deltas.easterEggsTriggered.prime > 0) updates['analytics.easterEggsTriggered.prime'] = increment(deltas.easterEggsTriggered.prime);
            }

            if (deltas.operatorTiming) {
                (['add', 'subtract', 'multiply', 'divide'] as const).forEach((op) => {
                    if (deltas.operatorTiming![op]?.count > 0) {
                        updates[`analytics.operatorTiming.${op}.count`] = increment(deltas.operatorTiming![op].count);
                    }
                    if (deltas.operatorTiming![op]?.totalMs > 0) {
                        updates[`analytics.operatorTiming.${op}.totalMs`] = increment(deltas.operatorTiming![op].totalMs);
                    }
                });
            }

            if (isFinal) {
                updates[`analytics.resultsByType.${session.result}`] = increment(1);
                if (session.analytics.cleanRun) {
                    updates['analytics.cleanRunsCount'] = increment(1);
                }

                const userSnap = await getDoc(userRef);
                const existingAnalytics = userSnap.exists() ? (userSnap.data()?.analytics as Partial<UserAnalytics> | undefined) : undefined;
                Object.assign(
                    updates,
                    buildNonAdditiveAggregateUpdates(
                        existingAnalytics,
                        session,
                        deltas.totalEquationsSolved,
                        deltas.totalComplexityScore || 0,
                        deltas.totalSolveTimeMs || 0,
                        deltas.timedMatchesCount || 0,
                        true
                    )
                );
            }

            await updateDoc(userRef, updates);
        }

    } catch (e) {
        console.error("Error updating analytics:", e);
    }
};

// Mark the first-run interactive gameplay walkthrough as completed in Firestore
export const markTutorialCompleted = async (userId: string): Promise<void> => {
    try {
        const userRef = doc(db, 'users', userId);
        await setDoc(userRef, { tutorialCompleted: true }, { merge: true });
    } catch {
        // Silent fail for offline support (localStorage caches fallback)
    }
};

// Fetch game sessions for a user, filtered by mode (defaults to Time Challenge / 'survival') and sorted by highest score first
export const getUserSessions = async (
    userId: string,
    modeFilter: GameSession['mode'] | 'all' = 'survival'
): Promise<GameSession[]> => {
    try {
        const sessionsRef = collection(db, 'users', userId, 'sessions');
        const snap = await getDocs(sessionsRef);
        const sessions: GameSession[] = snap.docs
            .map((d) => ({
                id: d.id,
                ...(d.data() as Omit<GameSession, 'id'>),
            }))
            .filter((s) => (modeFilter === 'all' || s.mode === modeFilter) && (s.score || 0) > 0);
        return sessions.sort((a, b) => (b.score || 0) - (a.score || 0));
    } catch {
        return [];
    }
};

// Sync a user's best score & display name to the public global leaderboard collection
export const syncLeaderboardEntry = async (
    userId: string,
    displayName: string,
    scoreCandidate: number,
    stats?: { sessionsPlayed?: number; totalEquationsSolved?: number }
): Promise<void> => {
    try {
        const lbRef = doc(db, 'leaderboard', userId);
        const snap = await getDoc(lbRef);
        const existingBest = snap.exists() ? Number(snap.data()?.bestScore || 0) : 0;
        const bestScore = Math.max(existingBest, scoreCandidate);

        await setDoc(
            lbRef,
            {
                userId,
                displayName: (displayName || 'Player').slice(0, 50),
                bestScore,
                sessionsPlayed: stats?.sessionsPlayed ?? (snap.exists() ? Number(snap.data()?.sessionsPlayed || 0) : 0),
                totalEquationsSolved:
                    stats?.totalEquationsSolved ?? (snap.exists() ? Number(snap.data()?.totalEquationsSolved || 0) : 0),
                updatedAt: Date.now(),
            },
            { merge: true }
        );
    } catch {
        // Silent fail for offline support
    }
};

// Fetch global leaderboard entries sorted by highest score descending
export const getGlobalLeaderboard = async (maxEntries = 50): Promise<LeaderboardEntry[]> => {
    try {
        const lbRef = collection(db, 'leaderboard');
        const q = query(lbRef, orderBy('bestScore', 'desc'), limit(maxEntries));
        const snap = await getDocs(q);
        return snap.docs.map((d) => d.data() as LeaderboardEntry);
    } catch {
        return [];
    }
};

// Save FCM token & notification opt-in status to user profile
export const saveUserNotificationSettings = async (
    userId: string,
    settings: { notificationsEnabled: boolean; fcmToken?: string | null }
): Promise<void> => {
    try {
        const userRef = doc(db, 'users', userId);
        const payload: Record<string, unknown> = {
            notificationsEnabled: settings.notificationsEnabled,
        };
        if (settings.fcmToken !== undefined) {
            payload.fcmToken = settings.fcmToken;
        }
        await setDoc(userRef, payload, { merge: true });
    } catch {
        // Silent fail for offline support
    }
};
