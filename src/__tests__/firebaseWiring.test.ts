import { describe, it, expect, beforeEach, vi } from 'vitest';

// These tests load the REAL src/firebase.ts (the global setup replaces it with a fake).
// Only the Firebase SDK packages underneath are mocked, so we can see how the app wires them up.
const AUTH = { sentinel: 'auth-instance' };
const initializeAuth = vi.fn(() => ({ sentinel: 'custom-auth' }));

vi.mock('firebase/auth', () => ({
    getAuth: vi.fn(() => AUTH),
    initializeAuth,
    indexedDBLocalPersistence: {},
    browserLocalPersistence: {},
}));

const loadReal = async () => {
    vi.resetModules();
    return vi.importActual<typeof import('../firebase')>('../firebase');
};

describe('real firebase.ts wiring', () => {
    beforeEach(() => {
        initializeAuth.mockClear();
    });

    it('exports the standard getAuth(app) instance (custom initializeAuth persistence broke sign-in/up)', async () => {
        const { getAuth } = await import('firebase/auth');
        const { initializeApp } = await import('firebase/app');
        const mod = await loadReal();

        expect(initializeApp).toHaveBeenCalled();
        expect(getAuth).toHaveBeenCalledWith(vi.mocked(initializeApp).mock.results.at(-1)!.value);
        expect(mod.auth).toBe(AUTH);
        expect(initializeAuth).not.toHaveBeenCalled();
    });

    it('does not crash at import if Firestore persistence fails to initialise', async () => {
        const fs = await import('firebase/firestore');
        vi.mocked(fs.initializeFirestore).mockImplementationOnce(() => { throw new Error('IndexedDB locked'); });
        const mod = await loadReal();
        expect(fs.getFirestore).toHaveBeenCalled();
        expect(mod.db).toBeDefined();
    });
});

describe('real firebase.ts data helpers', () => {
    it('ensureUserDocument creates a doc only when none exists', async () => {
        const fs = await import('firebase/firestore');
        const { ensureUserDocument } = await loadReal();

        vi.mocked(fs.setDoc).mockClear();
        vi.mocked(fs.getDoc).mockResolvedValueOnce({ exists: () => true } as never);
        await ensureUserDocument('u1');
        expect(fs.setDoc).not.toHaveBeenCalled(); // never overwrite existing progress

        vi.mocked(fs.getDoc).mockResolvedValueOnce({ exists: () => false } as never);
        await ensureUserDocument('u1');
        expect(fs.setDoc).toHaveBeenCalledWith(
            undefined,
            expect.objectContaining({ currentLevel: 1, totalStars: 0, tutorialCompleted: false })
        );
    });

    it('markTutorialCompleted persists tutorialCompleted: true in Firestore with merge: true', async () => {
        const fs = await import('firebase/firestore');
        const { markTutorialCompleted } = await loadReal();

        vi.mocked(fs.setDoc).mockClear();
        await markTutorialCompleted('u1');
        expect(fs.setDoc).toHaveBeenCalledWith(
            undefined,
            { tutorialCompleted: true },
            { merge: true }
        );
    });

    it('getUserProgress returns null when offline instead of throwing', async () => {
        const fs = await import('firebase/firestore');
        const { getUserProgress } = await loadReal();
        vi.mocked(fs.getDoc).mockRejectedValueOnce(new Error('offline'));
        await expect(getUserProgress('u1')).resolves.toBeNull();
    });

    it('saveLevelProgress unlocks the next level only on a new best of the latest level', async () => {
        const fs = await import('firebase/firestore');
        const { saveLevelProgress } = await loadReal();
        vi.mocked(fs.updateDoc).mockClear();

        vi.mocked(fs.getDoc).mockResolvedValueOnce({
            exists: () => true,
            data: () => ({ currentLevel: 3, levelStats: { 3: { score: 100, stars: 1 } } }),
        } as never);
        await saveLevelProgress('u1', 3, { score: 200, stars: 2, completedAt: 1 });
        expect(fs.updateDoc).toHaveBeenCalledWith(undefined, expect.objectContaining({ currentLevel: 4 }));

        vi.mocked(fs.updateDoc).mockClear();
        vi.mocked(fs.getDoc).mockResolvedValueOnce({
            exists: () => true,
            data: () => ({ currentLevel: 3, levelStats: { 3: { score: 300, stars: 3 } } }),
        } as never);
        await saveLevelProgress('u1', 3, { score: 50, stars: 1, completedAt: 2 }); // worse run
        expect(fs.updateDoc).not.toHaveBeenCalled();
    });

    it('getUserSessions returns Time Challenge (survival) sessions with score > 0 sorted by highest score first', async () => {
        const fs = await import('firebase/firestore');
        const { getUserSessions } = await loadReal();

        vi.mocked(fs.getDocs).mockResolvedValueOnce({
            empty: false,
            docs: [
                { id: 's1', data: () => ({ mode: 'survival', score: 120, timeTaken: 45, completedAt: 1000, result: 'loss', analytics: { operatorCounts: { add: 2, subtract: 0, multiply: 0, divide: 0 }, combos: 1, complexityScore: 10 } }) },
                { id: 's2', data: () => ({ mode: 'survival', score: 450, timeTaken: 90, completedAt: 2000, result: 'loss', analytics: { operatorCounts: { add: 5, subtract: 2, multiply: 1, divide: 0 }, combos: 3, complexityScore: 30 } }) },
                { id: 's3', data: () => ({ mode: 'zen', score: 250, timeTaken: 60, completedAt: 3000, result: 'abandoned', analytics: { operatorCounts: { add: 3, subtract: 1, multiply: 0, divide: 0 }, combos: 0, complexityScore: 15 } }) },
                { id: 's4', data: () => ({ mode: 'survival', score: 0, timeTaken: 3, completedAt: 4000, result: 'abandoned', analytics: { operatorCounts: { add: 0, subtract: 0, multiply: 0, divide: 0 }, combos: 0, complexityScore: 0 } }) },
            ],
        } as never);

        const sessions = await getUserSessions('u1');
        expect(sessions.map((s) => s.score)).toEqual([450, 120]);
        expect(sessions.map((s) => s.id)).toEqual(['s2', 's1']);
    });

    it('syncLeaderboardEntry preserves the higher bestScore and writes to leaderboard', async () => {
        const fs = await import('firebase/firestore');
        const { syncLeaderboardEntry } = await loadReal();

        vi.mocked(fs.setDoc).mockClear();
        vi.mocked(fs.getDoc).mockResolvedValueOnce({
            exists: () => true,
            data: () => ({ bestScore: 600, sessionsPlayed: 5, totalEquationsSolved: 40 }),
        } as never);

        await syncLeaderboardEntry('u1', 'gGherkiNn', 350);
        expect(fs.setDoc).toHaveBeenCalledWith(
            undefined,
            expect.objectContaining({
                userId: 'u1',
                displayName: 'gGherkiNn',
                bestScore: 600,
                sessionsPlayed: 5,
                totalEquationsSolved: 40,
            }),
            { merge: true }
        );
    });

    it('saveUserNotificationSettings persists opt-in state and fcmToken', async () => {
        const fs = await import('firebase/firestore');
        const { saveUserNotificationSettings } = await loadReal();

        vi.mocked(fs.setDoc).mockClear();
        await saveUserNotificationSettings('u1', { notificationsEnabled: true, fcmToken: 'tok-123' });
        expect(fs.setDoc).toHaveBeenCalledWith(
            undefined,
            { notificationsEnabled: true, fcmToken: 'tok-123' },
            { merge: true }
        );
    });

    it('computeNextDailyStreak increments consecutive days, preserves same day, and resets after gap', async () => {
        const { computeNextDailyStreak } = await loadReal();
        const day1 = Date.UTC(2026, 11, 10, 12, 0, 0);
        const sameDayLater = Date.UTC(2026, 11, 10, 20, 0, 0);
        const day2 = Date.UTC(2026, 11, 11, 9, 0, 0);
        const day4 = Date.UTC(2026, 11, 13, 9, 0, 0);

        const s1 = computeNextDailyStreak(undefined, day1);
        expect(s1).toEqual({ current: 1, longest: 1, lastPlayedDay: '2026-12-10', totalDaysPlayed: 1 });

        const sSame = computeNextDailyStreak(s1, sameDayLater);
        expect(sSame).toEqual(s1);

        const s2 = computeNextDailyStreak(sSame, day2);
        expect(s2).toEqual({ current: 2, longest: 2, lastPlayedDay: '2026-12-11', totalDaysPlayed: 2 });

        const s4 = computeNextDailyStreak(s2, day4);
        expect(s4).toEqual({ current: 1, longest: 2, lastPlayedDay: '2026-12-13', totalDaysPlayed: 3 });
    });

    it('saveSessionAnalytics only logs GA4 event when isFinal is true and persists P0+P1 career aggregates', async () => {
        const fs = await import('firebase/firestore');
        const ga = await import('firebase/analytics');
        const { saveSessionAnalytics } = await loadReal();

        vi.mocked(ga.logEvent).mockClear();
        vi.mocked(fs.updateDoc).mockClear();

        const sampleSession = {
            schemaVersion: 2,
            mode: 'survival' as const,
            level: null,
            score: 850,
            timeTaken: 40,
            activePlayTimeSeconds: 32,
            completedAt: Date.UTC(2026, 11, 18, 12, 0, 0),
            result: 'loss' as const,
            endReason: 'timeout' as const,
            analytics: {
                operatorCounts: { add: 5, subtract: 2, multiply: 1, divide: 0 },
                combos: 3,
                maxComboStreak: 2,
                complexityScore: 64,
                maxComplexityScore: 18,
                helperUsage: { hint: 1, fiftyFifty: 0, resetTarget: 0, shuffle: 0 },
                correctMatches: 8,
                wrongAttempts: 2,
                fastestMatchMs: 1100,
                totalSolveTimeMs: 9000,
                timedMatchesCount: 7,
                totalTimeBonusEarned: 28,
                totalTimePenaltySeconds: 3,
                easterEggs: { meme67: 1, square: 0, prime: 0 },
                highestTargetSolved: 15,
                cleanRun: false,
            },
        };

        // Intermediate autosave: should NOT log GA4 game_over prematurely
        vi.mocked(fs.getDoc)
            .mockResolvedValueOnce({ exists: () => true } as never) // ensureUserDocument
            .mockResolvedValueOnce({ exists: () => true, data: () => ({ analytics: { bestScore: 500, totalEquationsSolved: 10, totalComplexityScore: 80 } }) } as never);

        await saveSessionAnalytics('u1', sampleSession, { isFinal: false });
        expect(ga.logEvent).not.toHaveBeenCalled();

        // Final save: logs GA4 event and updates P0+P1 fields
        vi.mocked(fs.getDoc)
            .mockResolvedValueOnce({ exists: () => true } as never)
            .mockResolvedValueOnce({ exists: () => true, data: () => ({ analytics: { bestScore: 500, totalEquationsSolved: 10, totalComplexityScore: 80 } }) } as never);

        await saveSessionAnalytics('u1', sampleSession, { isFinal: true });
        expect(ga.logEvent).toHaveBeenCalledWith(
            expect.anything(),
            'game_over',
            expect.objectContaining({ score: 850, time_taken: 32, mode: 'survival' })
        );
        expect(fs.updateDoc).toHaveBeenCalledWith(
            undefined,
            expect.objectContaining({
                'analytics.bestScore': 850,
                'analytics.maxComboStreak': 2,
                'analytics.maxComplexityScore': 18,
                'analytics.fastestMatchMs': 1100,
                'analytics.highestTargetSolved': 15,
            })
        );
    });
});
