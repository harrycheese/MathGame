export interface TileData {
    id: string; // Unique ID for React keys and animation
    value: number;
    row: number;
    col: number;
    status: 'idle' | 'selected' | 'matched' | 'wrong';
}

export interface LevelResult {
    score: number;
    stars: number;
    completedAt: number; // Timestamp
}

export interface OperatorStats {
    add: number;
    subtract: number;
    multiply: number;
    divide: number;
}

export interface HelperUsage {
    hint: number;
    fiftyFifty: number;
    resetTarget: number;
    shuffle: number;
}

export interface EasterEggCounts {
    meme67: number;
    square: number;
    prime: number;
}

export interface OperatorTimingBucket {
    count: number;
    totalMs: number;
}

export interface OperatorTimingStats {
    add: OperatorTimingBucket;
    subtract: OperatorTimingBucket;
    multiply: OperatorTimingBucket;
    divide: OperatorTimingBucket;
}

export interface DailyStreak {
    current: number;
    longest: number;
    lastPlayedDay: string | null; // YYYY-MM-DD (UTC)
    totalDaysPlayed: number;
}

export interface SessionContext {
    appMode: 'standalone' | 'full';
    platform: 'twa' | 'pwa_standalone' | 'mobile_web' | 'desktop_web';
    appVersion?: string;
}

export type SessionEndReason =
    | 'victory'
    | 'timeout'
    | 'abandoned_manual'
    | 'abandoned_background'
    | 'in_progress';

export interface UserAnalytics {
    schemaVersion?: number;

    totalEquationsSolved: number;
    totalTimePlayed: number; // active play seconds
    averageSolveTime: number; // derived weighted avg in seconds

    // Operator Usage
    operatorUsage: OperatorStats;

    // Helper / Power-up Usage
    helperUsage?: HelperUsage;

    // Complexity Tracking
    averageComplexityScore: number; // derived weighted avg
    maxComplexityScore: number;
    totalComplexityScore?: number;

    // Accuracy & Timing
    totalCorrectMatches?: number;
    totalWrongAttempts?: number;
    fastestMatchMs?: number | null;
    totalSolveTimeMs?: number;
    timedMatchesCount?: number;
    operatorTiming?: OperatorTimingStats;

    // Survival & Skill Depth
    totalCombos: number;
    maxComboStreak: number;
    comboBurst5Count?: number;
    bestScore?: number;
    bestScoreByMode?: { survival: number; campaign: number; zen: number };
    highestTargetSolved?: number;
    multiDigitMatches?: number;
    cleanRunsCount?: number;
    fullBoardRegens?: number;
    coachingHelpClicks?: number;
    lockedOperatorAttempts?: number;
    totalTimeBonusEarned?: number;
    totalTimePenaltySeconds?: number;
    easterEggsTriggered?: EasterEggCounts;

    // Activity & Retention
    lastPlayed: number | null; // Timestamp
    firstPlayedAt?: number | null;
    sessionsPlayed: number;
    sessionsByMode?: { survival: number; campaign: number; zen: number };
    resultsByType?: { win: number; loss: number; abandoned: number };
    recentSurvivalScores?: number[];
    dailyStreak?: DailyStreak;
    lastAppMode?: 'standalone' | 'full';
    lastPlatform?: 'twa' | 'pwa_standalone' | 'mobile_web' | 'desktop_web';
    authType?: 'email' | 'google' | 'anonymous';
}

export interface GameSession {
    id?: string;
    schemaVersion?: number;
    mode: 'campaign' | 'survival' | 'zen';
    level?: number | null; // null for non-campaign modes (Firestore doesn't allow undefined)
    score: number;
    timeTaken: number; // wall-clock seconds
    activePlayTimeSeconds?: number; // excludes countdown, tutorial, pauses
    completedAt: number; // timestamp
    result: 'win' | 'loss' | 'abandoned';
    endReason?: SessionEndReason;
    wasTutorialActive?: boolean;
    starsEarned?: number;
    context?: SessionContext;
    analytics: {
        operatorCounts: OperatorStats;
        combos: number;
        maxComboStreak?: number;
        complexityScore: number; // cumulative complexity sum for session
        maxComplexityScore?: number;
        helperUsage?: HelperUsage;
        correctMatches?: number;
        wrongAttempts?: number;
        fastestMatchMs?: number | null;
        totalSolveTimeMs?: number;
        timedMatchesCount?: number;
        operatorTiming?: OperatorTimingStats;
        totalTimeBonusEarned?: number;
        totalTimePenaltySeconds?: number;
        easterEggs?: EasterEggCounts;
        highestTargetSolved?: number;
        multiDigitMatches?: number;
        comboBurst5Count?: number;
        fullBoardRegens?: number;
        coachingHelpClicks?: number;
        lockedOperatorAttempts?: number;
        cleanRun?: boolean;
    };
}

export interface LeaderboardEntry {
    userId: string;
    displayName: string;
    bestScore: number;
    sessionsPlayed: number;
    totalEquationsSolved: number;
    updatedAt: number;
}

export interface UserProgress {
    currentLevel: number;
    totalStars: number;
    levelStats: Record<string, LevelResult>; // Key is level number (as string for Firestore)
    unlockedOperators: string[];
    tutorialCompleted?: boolean; // Tracked in Firebase Firestore so first-run walkthrough only runs once per account
    createdAt?: number;
    analytics?: UserAnalytics; // Optional for backward compatibility with existing users
    fcmToken?: string;
    notificationsEnabled?: boolean;
}
