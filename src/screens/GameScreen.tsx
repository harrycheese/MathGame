import { useLocation, useNavigate } from 'react-router-dom';
import { useGameEngine } from '../hooks/useGameEngine';
import { GameHUD } from '../components/GameHUD';
import { GameBoard } from '../components/GameBoard';
import { GameControls } from '../components/GameControls';
import { TargetCircle } from '../components/TargetCircle';
import { TimerCircle } from '../components/TimerCircle';
import { motion, AnimatePresence } from 'framer-motion';
import { useState, useEffect, useRef, useMemo } from 'react';
import { useUserProgress } from '../hooks/useUserProgress';
import { saveSessionAnalytics, updateSessionAnalytics, syncLeaderboardEntry, auth } from '../firebase';
import type { OperatorStats, TileData } from '../types/game';
import { TutorialOverlay, TUTORIAL_STORAGE_KEY, WALKTHROUGH_PHASES, type WalkthroughPhase } from '../components/TutorialOverlay';
import { HowToPlayModal } from '../components/HowToPlayModal';
import { UltraComboOverlay } from '../components/UltraComboOverlay';
import { PLAY_STORE_URL } from './IntroScreen';
import { sound } from '../utils/sound';

export const BEST_SCORE_STORAGE_KEY = 'six7_best_survival_score_v1';
export const RATE_DISMISSED_STORAGE_KEY = 'six7_rate_prompt_dismissed_v1';

export const GameScreen = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const { progress, loading: progressLoading, saveLevel, completeTutorial } = useUserProgress();
    const savedSessionRef = useRef(false); // Prevent double-save on re-renders (Final Save)

    // Autosave Refs (Zen Mode & incremental updates)
    const currentSessionIdRef = useRef<string | null>(null);
    const wasTutorialActiveRef = useRef<boolean>(false);
    const [coachingHelpClicks, setCoachingHelpClicks] = useState(0);
    const lastSavedAnalyticsRef = useRef({
        score: 0,
        activeTime: 0,
        operatorCounts: { add: 0, subtract: 0, multiply: 0, divide: 0 },
        helperUsage: { hint: 0, fiftyFifty: 0, resetTarget: 0, shuffle: 0 },
        easterEggs: { meme67: 0, square: 0, prime: 0 },
        operatorTiming: {
            add: { count: 0, totalMs: 0 },
            subtract: { count: 0, totalMs: 0 },
            multiply: { count: 0, totalMs: 0 },
            divide: { count: 0, totalMs: 0 },
        },
        combos: 0,
        complexityScore: 0,
        correctMatches: 0,
        wrongAttempts: 0,
        totalSolveTimeMs: 0,
        timedMatchesCount: 0,
        totalTimeBonusEarned: 0,
        totalTimePenaltySeconds: 0,
        multiDigitMatches: 0,
        comboBurst5Count: 0,
        fullBoardRegens: 0,
        coachingHelpClicks: 0,
        lockedOperatorAttempts: 0,
    });

    // Read params passed from LevelSelect or GameModes
    const modeParam = location.state?.mode;
    const mode: 'campaign' | 'survival' | 'zen' =
        modeParam === 'campaign' ? 'campaign' :
            modeParam === 'zen' ? 'zen' : 'survival';
    const initialLevel = location.state?.level || 1;

    const {
        grid, target, score, level, isLevelComplete,
        lastOperator, operatorCounts,
        handleTileClick, shuffleBoard, memeState, config, feedbackMessage, stars,
        timeRemaining, isGameOver, timeBonus, INITIAL_TIME, countdown,
        // Pause tools
        isGamePaused, pauseGame, resumeGame, armComboWindow,
        // Power-up tools
        useHint, useFiftyFifty, resetTargetNumber,
        hintState, isShuffling, isResettingTarget, isGridHalved,
        squareState, primeState, comboBurstState, // Easter egg & combo states
        sessionAnalytics,
        startTime
    } = useGameEngine(mode, initialLevel);

    const [resumeCountdown, setResumeCountdown] = useState<number | null>(null);
    const [showHelp, setShowHelp] = useState<boolean>(false);
    const [showHowToPlayModal, setShowHowToPlayModal] = useState<boolean>(false);
    const [isMuted, setIsMuted] = useState<boolean>(() => sound.isMuted());
    const [showTutorial, setShowTutorial] = useState<boolean>(() => {
        if (location.state?.showFirstRunTutorial) return true;
        const localFlag = localStorage.getItem(TUTORIAL_STORAGE_KEY);
        if (localFlag === 'false') return true;
        if (!progressLoading && progress && progress.tutorialCompleted !== true) return true;
        return false;
    });
    const [shareFeedback, setShareFeedback] = useState<string | null>(null);
    const [isNewPersonalBest, setIsNewPersonalBest] = useState<boolean>(false);
    const [showRatePrompt, setShowRatePrompt] = useState<boolean>(false);
    const [walkthroughPhase, setWalkthroughPhase] = useState<WalkthroughPhase>('target-intro');
    const [walkthroughLastOp, setWalkthroughLastOp] = useState<string | null>(null);
    const prevSolvedTotalRef = useRef<number>(0);

    // Find a valid pair on the real board to spotlight during 'tap-first-pair' and 'tap-combo-pair'
    const guidedPair = useMemo(() => {
        if (!showTutorial) return null;
        const activeTiles = grid.flat().filter((t: TileData) => t.value > 0 && t.status !== 'matched' && t.status !== 'wrong');
        const ops = config.ops;
        for (let i = 0; i < activeTiles.length; i++) {
            for (let j = i + 1; j < activeTiles.length; j++) {
                const a = activeTiles[i];
                const b = activeTiles[j];
                if (ops.includes('+') && a.value + b.value === target) {
                    return { tileA: a, tileB: b, valA: a.value, valB: b.value, op: '+' };
                }
                if (ops.includes('-') && Math.abs(a.value - b.value) === target) {
                    return { tileA: a, tileB: b, valA: Math.max(a.value, b.value), valB: Math.min(a.value, b.value), op: '−' };
                }
                if (ops.includes('×') && a.value * b.value === target) {
                    return { tileA: a, tileB: b, valA: a.value, valB: b.value, op: '×' };
                }
                if (ops.includes('÷') && ((b.value !== 0 && a.value / b.value === target) || (a.value !== 0 && b.value / a.value === target))) {
                    return { tileA: a, tileB: b, valA: Math.max(a.value, b.value), valB: Math.min(a.value, b.value), op: '÷' };
                }
            }
        }
        return null;
    }, [showTutorial, grid, target, config.ops]);

    const selectedOnBoardCount = useMemo(
        () => grid.flat().filter((t: TileData) => t.status === 'selected').length,
        [grid]
    );

    const totalEquationsSolvedInSession =
        (operatorCounts['+'] || 0) +
        (operatorCounts['-'] || 0) +
        (operatorCounts['×'] || 0) +
        (operatorCounts['÷'] || 0);

    // Auto-advance walkthrough when player solves the highlighted pair on the real board
    useEffect(() => {
        if (!showTutorial) {
            prevSolvedTotalRef.current = totalEquationsSolvedInSession;
            return;
        }
        if (totalEquationsSolvedInSession > prevSolvedTotalRef.current) {
            prevSolvedTotalRef.current = totalEquationsSolvedInSession;
            if (lastOperator) {
                setWalkthroughLastOp(lastOperator);
            }
            if (walkthroughPhase === 'tap-first-pair') {
                setWalkthroughPhase('operator-and-time');
            } else if (walkthroughPhase === 'tap-combo-pair') {
                setWalkthroughPhase('try-powerup');
            }
        }
    }, [totalEquationsSolvedInSession, showTutorial, walkthroughPhase, lastOperator]);

    // Auto-advance from 'try-powerup' to 'ready' as soon as the player taps Hint (or any power-up)
    useEffect(() => {
        if (!showTutorial) return;
        if (walkthroughPhase === 'try-powerup' && (hintState || isGridHalved || isShuffling || isResettingTarget)) {
            setWalkthroughPhase('ready');
        }
    }, [showTutorial, walkthroughPhase, hintState, isGridHalved, isShuffling, isResettingTarget]);

    // Auto-trigger first-run interactive gameplay walkthrough when localStorage is 'false' or Firebase reports tutorialCompleted !== true
    useEffect(() => {
        const localFlag = localStorage.getItem(TUTORIAL_STORAGE_KEY);
        if (localFlag === 'false') {
            setWalkthroughPhase('target-intro');
            setShowTutorial(true);
            return;
        }

        if (!progressLoading && progress) {
            if (progress.tutorialCompleted !== true) {
                setWalkthroughPhase('target-intro');
                setShowTutorial(true);
            }
            return;
        }
    }, [progress, progressLoading]);

    // Pause game timer/countdown while first-run tutorial is active
    useEffect(() => {
        if (showTutorial) {
            wasTutorialActiveRef.current = true;
            pauseGame();
        }
    }, [showTutorial, pauseGame]);

    // Audio cue on Game Over
    useEffect(() => {
        if (isGameOver) {
            sound.playGameOver();
        }
    }, [isGameOver]);

    const handleNextWalkthroughPhase = () => {
        const idx = WALKTHROUGH_PHASES.indexOf(walkthroughPhase);
        if (idx >= 0 && idx < WALKTHROUGH_PHASES.length - 1) {
            const nextPhase = WALKTHROUGH_PHASES[idx + 1];
            if (nextPhase === 'tap-combo-pair' && typeof armComboWindow === 'function') {
                armComboWindow();
            }
            setWalkthroughPhase(nextPhase);
        } else {
            handleTutorialComplete();
        }
    };

    // Keep the 3.5s combo window fresh during the guided combo step so tapping the second tile always triggers the +5s Speed Combo animation!
    const handleGuidedTileClick = (row: number, col: number) => {
        if (showTutorial) {
            if (!isWalkthroughTileStep) return;
            const clickedTile = grid[row]?.[col];
            if (
                guidedPair &&
                clickedTile &&
                clickedTile.id !== guidedPair.tileA.id &&
                clickedTile.id !== guidedPair.tileB.id
            ) {
                return; // Keep player focused on the 2 spotlighted tiles during walkthrough
            }
            if (walkthroughPhase === 'tap-combo-pair' && typeof armComboWindow === 'function') {
                armComboWindow();
            }
        }
        handleTileClick(row, col);
    };

    const handleTutorialComplete = () => {
        localStorage.setItem(TUTORIAL_STORAGE_KEY, 'true');
        setShowTutorial(false);
        setWalkthroughPhase('target-intro');
        if (typeof completeTutorial === 'function') {
            completeTutorial().catch(() => {});
        }
        resumeGame();
    };

    // During walkthrough, selectively enable ONLY the real board or power-up dock for the active step!
    const isWalkthroughTileStep = showTutorial && (walkthroughPhase === 'tap-first-pair' || walkthroughPhase === 'tap-combo-pair');
    const isWalkthroughPowerupStep = showTutorial && walkthroughPhase === 'try-powerup';

    // Disable all board and power-up interactions during countdown, pause, unpause countdown, or completion
    const isInteractionsDisabled = (countdown !== null && countdown >= 0 && !showTutorial) || (isGamePaused && !showTutorial) || resumeCountdown !== null || isGameOver || isLevelComplete;
    const isBoardDisabled = showTutorial ? !isWalkthroughTileStep : isInteractionsDisabled;
    const isControlsDisabled = showTutorial ? !isWalkthroughPowerupStep : isInteractionsDisabled;

    // Intercept Android Back Button (Hardware / Gesture)
    const hasPushedGuardRef = useRef(false);
    const isLeavingRef = useRef(false);

    useEffect(() => {
        // Push a dummy history state once per GameScreen mount to intercept the back action
        if (!hasPushedGuardRef.current) {
            hasPushedGuardRef.current = true;
            window.history.pushState({ modal: 'game-active' }, '');
        }

        const handlePopState = () => {
            if (isLeavingRef.current) return;
            if (!isGameOver && !isLevelComplete) {
                // Keep the route on /play and trigger the pause modal
                window.history.pushState({ modal: 'game-active' }, '');
                pauseGame();
            }
        };

        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, [isGameOver, isLevelComplete, pauseGame]);

    // Auto-pause if app goes to background / tab is switched
    useEffect(() => {
        const handleVisibilityChange = () => {
            if (document.visibilityState === 'hidden' && !isGameOver && !isLevelComplete) {
                pauseGame();
            }
        };
        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
    }, [isGameOver, isLevelComplete, pauseGame]);

    // Handle resume with a clean 3-2-1 unpause countdown
    const handleResumeClick = () => {
        setResumeCountdown(3);
    };

    useEffect(() => {
        if (resumeCountdown === null) return;
        if (resumeCountdown > 0) {
            const timer = setTimeout(() => setResumeCountdown(resumeCountdown - 1), 1000);
            return () => clearTimeout(timer);
        } else {
            setResumeCountdown(null);
            resumeGame();
        }
    }, [resumeCountdown, resumeGame]);

    // Helper to map UI operators to Schema operators
    const getMappedOperatorStats = (ops: Record<string, number>): OperatorStats => ({
        add: ops['+'] || 0,
        subtract: ops['-'] || 0,
        multiply: ops['×'] || 0,
        divide: ops['÷'] || 0
    });



    const detectPlatform = (): 'twa' | 'pwa_standalone' | 'mobile_web' | 'desktop_web' => {
        if (typeof document !== 'undefined' && document.referrer.includes('android-app://')) {
            return 'twa';
        }
        if (
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            (window.matchMedia('(display-mode: standalone)').matches ||
                window.matchMedia('(display-mode: fullscreen)').matches)
        ) {
            return 'pwa_standalone';
        }
        if (typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
            return 'mobile_web';
        }
        return 'desktop_web';
    };

    // --- UNIVERSAL AUTOSAVE & SAVING LOGIC ---
    const saveProgress = async (
        finalResult?: 'win' | 'loss' | 'abandoned',
        overrideTime?: number,
        endReasonOverride?: 'victory' | 'timeout' | 'abandoned_manual' | 'abandoned_background' | 'in_progress'
    ) => {
        if (!auth.currentUser) return;

        const now = Date.now();
        const currentTimeTaken = overrideTime !== undefined ? overrideTime : ((now - startTime) / 1000);
        const currentActiveTime = sessionAnalytics.activePlayTimeSeconds ?? 0;
        const currentMappedOps = getMappedOperatorStats(sessionAnalytics.operatorCounts);
        const totalSolvedNow =
            currentMappedOps.add +
            currentMappedOps.subtract +
            currentMappedOps.multiply +
            currentMappedOps.divide;
        const curHelpers = sessionAnalytics.helperUsage || { hint: 0, fiftyFifty: 0, resetTarget: 0, shuffle: 0 };
        const curEggs = sessionAnalytics.easterEggs || { meme67: 0, square: 0, prime: 0 };
        const curOpTiming = sessionAnalytics.operatorTiming || {
            add: { count: 0, totalMs: 0 },
            subtract: { count: 0, totalMs: 0 },
            multiply: { count: 0, totalMs: 0 },
            divide: { count: 0, totalMs: 0 },
        };

        // Never create empty 0-solve sessions on backgrounding/autosave or empty quick-exits
        if (totalSolvedNow === 0 && (sessionAnalytics.wrongAttempts || 0) === 0 && (!finalResult || finalResult === 'abandoned')) {
            return;
        }

        // Calculate DELTAS (Change since last save)
        const last = lastSavedAnalyticsRef.current;
        const opDeltas = {
            add: Math.max(0, currentMappedOps.add - last.operatorCounts.add),
            subtract: Math.max(0, currentMappedOps.subtract - last.operatorCounts.subtract),
            multiply: Math.max(0, currentMappedOps.multiply - last.operatorCounts.multiply),
            divide: Math.max(0, currentMappedOps.divide - last.operatorCounts.divide),
        };
        const solvedDelta = opDeltas.add + opDeltas.subtract + opDeltas.multiply + opDeltas.divide;
        const activeTimeDelta = Math.max(0, currentActiveTime - last.activeTime);
        const wrongDelta = Math.max(0, (sessionAnalytics.wrongAttempts || 0) - last.wrongAttempts);
        const combosDelta = Math.max(0, sessionAnalytics.totalCombos - last.combos);

        // Skip intermediate autosave if nothing changed
        if (!finalResult && solvedDelta === 0 && wrongDelta === 0 && activeTimeDelta < 1) return;

        const deltas = {
            totalEquationsSolved: solvedDelta,
            totalTimePlayed: activeTimeDelta,
            averageSolveTime: 0,
            operatorUsage: opDeltas,
            helperUsage: {
                hint: Math.max(0, curHelpers.hint - last.helperUsage.hint),
                fiftyFifty: Math.max(0, curHelpers.fiftyFifty - last.helperUsage.fiftyFifty),
                resetTarget: Math.max(0, curHelpers.resetTarget - last.helperUsage.resetTarget),
                shuffle: Math.max(0, curHelpers.shuffle - last.helperUsage.shuffle),
            },
            easterEggsTriggered: {
                meme67: Math.max(0, curEggs.meme67 - last.easterEggs.meme67),
                square: Math.max(0, curEggs.square - last.easterEggs.square),
                prime: Math.max(0, curEggs.prime - last.easterEggs.prime),
            },
            operatorTiming: {
                add: {
                    count: Math.max(0, curOpTiming.add.count - last.operatorTiming.add.count),
                    totalMs: Math.max(0, curOpTiming.add.totalMs - last.operatorTiming.add.totalMs),
                },
                subtract: {
                    count: Math.max(0, curOpTiming.subtract.count - last.operatorTiming.subtract.count),
                    totalMs: Math.max(0, curOpTiming.subtract.totalMs - last.operatorTiming.subtract.totalMs),
                },
                multiply: {
                    count: Math.max(0, curOpTiming.multiply.count - last.operatorTiming.multiply.count),
                    totalMs: Math.max(0, curOpTiming.multiply.totalMs - last.operatorTiming.multiply.totalMs),
                },
                divide: {
                    count: Math.max(0, curOpTiming.divide.count - last.operatorTiming.divide.count),
                    totalMs: Math.max(0, curOpTiming.divide.totalMs - last.operatorTiming.divide.totalMs),
                },
            },
            averageComplexityScore: 0,
            maxComplexityScore: sessionAnalytics.maxComplexityScore || 0,
            totalComplexityScore: Math.max(0, sessionAnalytics.totalComplexity - last.complexityScore),
            totalCorrectMatches: Math.max(0, (sessionAnalytics.correctMatches || 0) - last.correctMatches),
            totalWrongAttempts: wrongDelta,
            totalSolveTimeMs: Math.max(0, (sessionAnalytics.totalSolveTimeMs || 0) - last.totalSolveTimeMs),
            timedMatchesCount: Math.max(0, (sessionAnalytics.timedMatchesCount || 0) - last.timedMatchesCount),
            totalTimeBonusEarned: Math.max(0, (sessionAnalytics.totalTimeBonusEarned || 0) - last.totalTimeBonusEarned),
            totalTimePenaltySeconds: Math.max(0, (sessionAnalytics.totalTimePenaltySeconds || 0) - last.totalTimePenaltySeconds),
            multiDigitMatches: Math.max(0, (sessionAnalytics.multiDigitMatches || 0) - last.multiDigitMatches),
            comboBurst5Count: Math.max(0, (sessionAnalytics.comboBurst5Count || 0) - last.comboBurst5Count),
            fullBoardRegens: Math.max(0, (sessionAnalytics.fullBoardRegens || 0) - last.fullBoardRegens),
            coachingHelpClicks: Math.max(0, coachingHelpClicks - last.coachingHelpClicks),
            lockedOperatorAttempts: Math.max(0, (sessionAnalytics.lockedOperatorAttempts || 0) - last.lockedOperatorAttempts),
            totalCombos: combosDelta,
            maxComboStreak: sessionAnalytics.maxComboStreak || 0,
            lastPlayed: now,
            sessionsPlayed: 0
        };

        const totalHelpersUsed = curHelpers.hint + curHelpers.fiftyFifty + curHelpers.resetTarget + curHelpers.shuffle;
        const resolvedEndReason =
            endReasonOverride ||
            (finalResult === 'win'
                ? 'victory'
                : finalResult === 'loss'
                  ? 'timeout'
                  : finalResult === 'abandoned'
                    ? 'abandoned_manual'
                    : 'in_progress');

        const sessionData = {
            schemaVersion: 2,
            mode: mode,
            level: mode === 'campaign' ? level : null, // null is valid in Firestore, undefined is not
            score,
            timeTaken: currentTimeTaken,
            activePlayTimeSeconds: currentActiveTime,
            completedAt: now,
            result: finalResult || ('abandoned' as const),
            endReason: resolvedEndReason,
            wasTutorialActive: wasTutorialActiveRef.current,
            ...(mode === 'campaign' && finalResult === 'win' ? { starsEarned: stars } : {}),
            context: {
                appMode: (import.meta.env.VITE_APP_MODE === 'standalone' ? 'standalone' : 'full') as 'standalone' | 'full',
                platform: detectPlatform(),
            },
            analytics: {
                operatorCounts: currentMappedOps,
                combos: sessionAnalytics.totalCombos,
                maxComboStreak: sessionAnalytics.maxComboStreak || 0,
                complexityScore: sessionAnalytics.totalComplexity,
                maxComplexityScore: sessionAnalytics.maxComplexityScore || 0,
                helperUsage: curHelpers,
                correctMatches: sessionAnalytics.correctMatches || 0,
                wrongAttempts: sessionAnalytics.wrongAttempts || 0,
                fastestMatchMs: sessionAnalytics.fastestMatchMs ?? null,
                totalSolveTimeMs: sessionAnalytics.totalSolveTimeMs || 0,
                timedMatchesCount: sessionAnalytics.timedMatchesCount || 0,
                operatorTiming: curOpTiming,
                totalTimeBonusEarned: sessionAnalytics.totalTimeBonusEarned || 0,
                totalTimePenaltySeconds: sessionAnalytics.totalTimePenaltySeconds || 0,
                easterEggs: curEggs,
                highestTargetSolved: sessionAnalytics.highestTargetSolved || 0,
                multiDigitMatches: sessionAnalytics.multiDigitMatches || 0,
                comboBurst5Count: sessionAnalytics.comboBurst5Count || 0,
                fullBoardRegens: sessionAnalytics.fullBoardRegens || 0,
                coachingHelpClicks,
                lockedOperatorAttempts: sessionAnalytics.lockedOperatorAttempts || 0,
                cleanRun: totalHelpersUsed === 0 && (sessionAnalytics.correctMatches || 0) > 0,
            }
        };

        const isFinal = Boolean(finalResult);
        if (!currentSessionIdRef.current) {
            // First Save -> Create Session
            const newId = await saveSessionAnalytics(auth.currentUser.uid, sessionData, { isFinal });
            if (newId) currentSessionIdRef.current = newId;
        } else {
            // Subsequent Save -> Update Session + Increment Delta
            await updateSessionAnalytics(auth.currentUser.uid, currentSessionIdRef.current, sessionData, deltas as any, { isFinal });
        }

        if (isFinal && mode === 'survival' && score > 0 && !auth.currentUser.isAnonymous) {
            syncLeaderboardEntry(
                auth.currentUser.uid,
                auth.currentUser.displayName || 'Player',
                score,
                {
                    sessionsPlayed: (progress?.analytics?.sessionsPlayed || 0) + (currentSessionIdRef.current ? 0 : 1),
                    totalEquationsSolved: (progress?.analytics?.totalEquationsSolved || 0) + solvedDelta,
                }
            ).catch(() => {});
        }

        // Update Snapshot
        lastSavedAnalyticsRef.current = {
            score,
            activeTime: currentActiveTime,
            operatorCounts: { ...currentMappedOps },
            helperUsage: { ...curHelpers },
            easterEggs: { ...curEggs },
            operatorTiming: {
                add: { ...curOpTiming.add },
                subtract: { ...curOpTiming.subtract },
                multiply: { ...curOpTiming.multiply },
                divide: { ...curOpTiming.divide },
            },
            combos: sessionAnalytics.totalCombos,
            complexityScore: sessionAnalytics.totalComplexity,
            correctMatches: sessionAnalytics.correctMatches || 0,
            wrongAttempts: sessionAnalytics.wrongAttempts || 0,
            totalSolveTimeMs: sessionAnalytics.totalSolveTimeMs || 0,
            timedMatchesCount: sessionAnalytics.timedMatchesCount || 0,
            totalTimeBonusEarned: sessionAnalytics.totalTimeBonusEarned || 0,
            totalTimePenaltySeconds: sessionAnalytics.totalTimePenaltySeconds || 0,
            multiDigitMatches: sessionAnalytics.multiDigitMatches || 0,
            comboBurst5Count: sessionAnalytics.comboBurst5Count || 0,
            fullBoardRegens: sessionAnalytics.fullBoardRegens || 0,
            coachingHelpClicks,
            lockedOperatorAttempts: sessionAnalytics.lockedOperatorAttempts || 0,
        };
    };

    // Keep a ref to the latest saveProgress function to avoid stale closures in intervals
    const saveProgressRef = useRef(saveProgress);
    useEffect(() => {
        saveProgressRef.current = saveProgress;
    });

    // Periodic Autosave Interval (30s) - Runs for ALL modes now
    useEffect(() => {
        if (isLevelComplete || isGameOver) return; // Stop autosaving if finished

        const interval = setInterval(() => {
            // Periodic autosave triggered
            saveProgressRef.current(); // Use ref to get latest function
        }, 30000);

        return () => clearInterval(interval);
    }, [isLevelComplete, isGameOver]); // Only re-setup when game ends

    // Save on Visibility Change (Tab Switch/Close)
    useEffect(() => {
        if (isLevelComplete || isGameOver) return;
        const handleVisibilityChange = () => {
            if (document.visibilityState === 'hidden') {
                // Autosave on tab hide
                saveProgressRef.current();
            }
        };
        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
    }, [isLevelComplete, isGameOver]);


    // Auto-save when Level Complete (CAMPAIGN)
    useEffect(() => {
        if (isLevelComplete && mode === 'campaign' && !savedSessionRef.current) {
            savedSessionRef.current = true;
            const now = Date.now();

            // 1. Save Progress (Unlock next level etc)
            saveLevel(level, {
                score,
                stars,
                completedAt: now
            });

            // 2. Save Final Analytics (Win)
            saveProgress('win', (now - startTime) / 1000);
        }
    }, [isLevelComplete, mode, level, score, stars, saveLevel, sessionAnalytics, startTime]);

    // Auto-save on Game Over (SURVIVAL) + Check Personal Best for Rate Prompt
    useEffect(() => {
        if (isGameOver && mode === 'survival' && !savedSessionRef.current) {
            savedSessionRef.current = true;
            // 1. Check Personal Best across localStorage + Firestore career best
            const prevBest = Math.max(
                Number(localStorage.getItem(BEST_SCORE_STORAGE_KEY) || '0'),
                progress?.analytics?.bestScore || 0
            );
            if (score > 0 && score > prevBest) {
                localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(score));
                setIsNewPersonalBest(true);
                const rateDismissed = localStorage.getItem(RATE_DISMISSED_STORAGE_KEY) === 'true';
                if (!rateDismissed) {
                    setShowRatePrompt(true);
                }
            }
            // 2. Save Final Analytics (Loss)
            saveProgress('loss', (Date.now() - startTime) / 1000, 'timeout');
        }
    }, [isGameOver, mode, score, sessionAnalytics, startTime]);

    const handleShareScore = async () => {
        const maxStreak = sessionAnalytics.maxComboStreak || 0;
        const streakPart = maxStreak > 1 ? ` with a ${maxStreak}x Speed Combo` : '';
        const shareTitle = isNewPersonalBest
            ? `🔥 New High Score! Can you beat my ${score} on Six-7 Math?`
            : score > 0
                ? `Beat my score of ${score} on Six-7 Math! ⚡`
                : `Can you beat my score on Six-7 Math? ⚡`;

        const shareBody = score > 0
            ? `I just scored ${score}${streakPart} in Six-7: Speed Math Puzzle! 🧠⚡\n\nThink your mental math is faster? Download the app and beat my high score:\n${PLAY_STORE_URL}`
            : `I'm playing Six-7: Speed Math Puzzle! 🧠⚡\n\nCan you beat the 60-second mental math clock? Download the app and challenge me:\n${PLAY_STORE_URL}`;

        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
            try {
                // Do NOT pass `url` separately when sharing: on Android Chrome, passing `url` alongside
                // `text` causes apps like Gmail to discard the `title` (subject) and `text` (body)
                // and insert only the raw URL into the email body.
                await navigator.share({
                    title: shareTitle,
                    text: shareBody,
                });
                setShareFeedback('Shared!');
                return;
            } catch {
                // Fall back to clipboard if user cancels or share fails
            }
        }

        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            try {
                await navigator.clipboard.writeText(`${shareTitle}\n\n${shareBody}`);
                setShareFeedback('Challenge copied to clipboard!');
                setTimeout(() => setShareFeedback(null), 3000);
                return;
            } catch {
                // Fallback message
            }
        }
        setShareFeedback('Challenge ready to share!');
    };

    const handleRateNow = () => {
        localStorage.setItem(RATE_DISMISSED_STORAGE_KEY, 'true');
        setShowRatePrompt(false);
        window.open(PLAY_STORE_URL, '_blank', 'noopener,noreferrer');
    };

    const handleDismissRate = () => {
        localStorage.setItem(RATE_DISMISSED_STORAGE_KEY, 'true');
        setShowRatePrompt(false);
    };

    const leaveToMenu = () => {
        isLeavingRef.current = true;
        if (hasPushedGuardRef.current && window.history.state?.modal === 'game-active') {
            let navigated = false;
            const finish = () => {
                if (navigated) return;
                navigated = true;
                navigate('/', { replace: true });
            };
            window.addEventListener('popstate', finish, { once: true });
            window.history.back();
            setTimeout(finish, 50);
            return;
        }
        navigate('/', { replace: true });
    };

    const handleExit = () => {
        // Trigger pause modal instead of instantly dropping game
        if (!isLevelComplete && !isGameOver) {
            pauseGame();
            return;
        }
        leaveToMenu();
    };

    const handleConfirmAbandon = async () => {
        if (!isLevelComplete && !isGameOver && !savedSessionRef.current) {
            savedSessionRef.current = true;
            await saveProgress('abandoned', undefined, 'abandoned_manual');
        }
        leaveToMenu();
    };

    return (
        <div className="min-h-screen bg-[#0a0a0f] flex flex-col items-center px-4 pt-2 relative overflow-hidden select-none touch-none">
            {/* Background elements */}
            <div className="fixed inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-blue-900/20 via-[#0a0a0f] to-[#0a0a0f] z-0" />

            <div className="z-10 w-full max-w-md flex flex-col items-center h-full">
                {/* 1. Dashboard (HUD) - Header row with operators, score, level */}
                <div className={`w-full transition-all duration-300 ${showTutorial && walkthroughPhase === 'operator-and-time' ? 'relative z-30 ring-2 ring-yellow-400 rounded-2xl p-1 bg-[#12131f]/90 shadow-[0_0_30px_rgba(250,204,21,0.35)]' : showTutorial ? 'opacity-40' : ''}`}>
                    <GameHUD
                        target={target}
                        score={score}
                        level={mode === 'campaign' ? level : undefined}
                        operatorCounts={operatorCounts}
                        lastOperator={walkthroughLastOp || lastOperator}
                        memeState={memeState}
                        squareState={squareState}
                        primeState={primeState}
                        allowedOps={config.ops}
                        requiredOps={mode === 'campaign' ? config.requiredOps : undefined}
                        showTarget={mode !== 'survival'} // Hide target in HUD for survival (shown separately)
                        isResettingTarget={isResettingTarget}
                        onExit={handleExit}
                    />
                </div>

                {/* SURVIVAL MODE: Target + Timer Side by Side */}
                {mode === 'survival' && (
                    <div className="flex items-center justify-center gap-6 py-2 mb-2">
                        <div className={`transition-all duration-300 rounded-full ${showTutorial && (walkthroughPhase === 'target-intro' || isWalkthroughTileStep) ? 'relative z-30 ring-4 ring-yellow-400 shadow-[0_0_35px_rgba(250,204,21,0.5)]' : showTutorial ? 'opacity-40' : ''}`}>
                            <TargetCircle target={target} memeState={memeState} squareState={squareState} primeState={primeState} isResettingTarget={isResettingTarget} />
                        </div>
                        <div className={`transition-all duration-300 rounded-full ${showTutorial && (walkthroughPhase === 'operator-and-time' || walkthroughPhase === 'tap-combo-pair' || walkthroughPhase === 'try-powerup') ? 'relative z-30 ring-4 ring-emerald-400 shadow-[0_0_35px_rgba(16,185,129,0.5)]' : showTutorial ? 'opacity-40' : ''}`}>
                            <TimerCircle
                                timeRemaining={timeRemaining}
                                maxTime={INITIAL_TIME}
                                timeBonus={timeBonus}
                                countdown={countdown}
                                hideCountdown={showTutorial}
                            />
                        </div>
                    </div>
                )}

                {/* INSTRUCTION / FEEDBACK */}
                <div className="h-8 flex items-center justify-center mb-2 gap-2">
                    <AnimatePresence>
                        {feedbackMessage ? (
                            <motion.div
                                key="feedback"
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -10 }}
                                className="px-4 py-1.5 bg-red-500/20 text-red-200 border border-red-500/30 rounded-full text-xs font-bold uppercase tracking-wider backdrop-blur"
                            >
                                {feedbackMessage}
                            </motion.div>
                        ) : showHelp ? (
                            <motion.div
                                key="help"
                                initial={{ opacity: 0, scale: 0.9 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.9 }}
                                className="px-4 py-1.5 bg-blue-500/20 text-blue-200 border border-blue-500/30 rounded-full text-xs font-bold tracking-wide backdrop-blur text-center"
                            >
                                {(() => {
                                    // Handle corner case: Target is 0
                                    if (target === 0) {
                                        return "Find identical numbers and subtract them: A − B = 0";
                                    }

                                    // Survival & Zen Modes: All 4 operations are active
                                    if (mode === 'survival' || mode === 'zen') {
                                        return `Match ${target} using +, −, ×, or ÷ with any two tiles!`;
                                    }

                                    // Campaign Mode: Level quests
                                    const quests = config.requiredOps || {};
                                    if (quests['-']) return `Find pairs that equal ${target}. Try Subtraction!`;
                                    if (quests['×']) return `Find pairs that equal ${target}. Try Multiplication!`;
                                    if (quests['÷']) return `Find pairs that equal ${target}. Try Division!`;

                                    // Single-op early levels
                                    if (config.ops.length === 1 && config.ops[0] === '+') {
                                        return `Find two tiles that add up to ${target}`;
                                    }

                                    return `Match ${target} using +, −, ×, or ÷ with any two tiles!`;
                                })()}
                            </motion.div>
                        ) : (
                            <motion.div
                                key="instruction"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                className="flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/5 border border-white/5"
                            >
                                <span className="text-xs text-gray-400 font-bold uppercase tracking-widest">
                                    {config.description}
                                </span>
                                {/* In-game Coaching Help Trigger (?) */}
                                <button
                                    type="button"
                                    data-testid="hud-coaching-help-button"
                                    title="Help"
                                    aria-label="Help"
                                    disabled={isInteractionsDisabled}
                                    onClick={() => {
                                        setCoachingHelpClicks(c => c + 1);
                                        setShowHelp(true);
                                        setTimeout(() => setShowHelp(false), 3000);
                                    }}
                                    className="w-5 h-5 rounded-full bg-yellow-400/15 border border-yellow-400/30 text-[11px] font-black text-yellow-400 flex items-center justify-center hover:bg-yellow-400/25 hover:border-yellow-400/50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                    ?
                                </button>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>

                {/* Campaign Progress Bar */}
                {mode === 'campaign' && (
                    <div className="w-full max-w-md mt-2 flex flex-col gap-1">
                        {/* Objectives Header */}
                        <div className="flex items-end justify-between px-1">
                            <div className="flex items-baseline gap-2">
                                <span className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">
                                    Progress
                                </span>
                                <span className="text-xs font-black text-white tracking-wider">
                                    {score} <span className="text-gray-600">/</span> {config.targetScore}
                                </span>
                            </div>


                        </div>

                        <div className="w-full h-1.5 bg-gray-800 rounded-full overflow-hidden relative border border-white/5">
                            <motion.div
                                className="h-full bg-blue-500"
                                initial={{ width: 0 }}
                                animate={{ width: `${Math.min(100, (score / config.targetScore) * 100)}%` }}
                            />
                        </div>
                    </div>
                )}

                {/* 2. Work (Grid) */}
                <div className={`flex-1 flex items-center justify-center w-full max-w-md transition-all duration-300 ${isWalkthroughTileStep || (showTutorial && walkthroughPhase === 'ready') ? 'relative z-30' : isBoardDisabled ? 'pointer-events-none opacity-40' : ''}`}>
                    <GameBoard
                        grid={grid}
                        onTileClick={handleGuidedTileClick}
                        hintState={hintState}
                        walkthroughTargetIds={
                            isWalkthroughTileStep && guidedPair
                                ? [guidedPair.tileA.id, guidedPair.tileB.id]
                                : undefined
                        }
                        walkthroughDimOthers={isWalkthroughTileStep}
                    />
                </div>

                {/* 3. Utilities (Controls) */}
                <div className={`w-full max-w-md pb-8 transition-all duration-300 ${isWalkthroughPowerupStep ? 'relative z-30 ring-2 ring-yellow-400 rounded-2xl shadow-[0_0_35px_rgba(250,204,21,0.4)]' : isControlsDisabled ? 'pointer-events-none opacity-40' : ''}`}>
                    <GameControls
                        onShuffle={shuffleBoard}
                        onHint={useHint}
                        onFiftyFifty={useFiftyFifty}
                        onResetTarget={resetTargetNumber}
                        isGridHalved={isGridHalved}
                        isShuffling={isShuffling}
                        isResettingTarget={isResettingTarget}
                        isSurvivalMode={mode === 'survival'}
                        disabled={isControlsDisabled}
                    />
                </div>
            </div>

            {/* Victory Modal */}
            <AnimatePresence>
                {isLevelComplete && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4"
                    >
                        <motion.div
                            initial={{ scale: 0.9, y: 20 }}
                            animate={{ scale: 1, y: 0 }}
                            className="bg-gray-900 w-full max-w-sm rounded-[32px] p-8 border border-white/10 shadow-2xl relative overflow-hidden"
                        >
                            {/* Background decoration */}
                            <div className="absolute top-0 left-0 right-0 h-32 bg-gradient-to-b from-blue-500/20 to-transparent pointer-events-none" />

                            <div className="relative z-10 flex flex-col items-center text-center">
                                {/* Trophy / Header */}
                                <div className="mb-2 uppercase tracking-widest text-xs font-bold text-blue-400">Mission Accomplished</div>
                                <h2 className="text-4xl font-black text-white italic tracking-tighter mb-8 drop-shadow-lg">
                                    VICTORY!
                                </h2>

                                {/* STAR RATING */}
                                <div className="flex justify-center gap-4 mb-10">
                                    {[1, 2, 3].map((starIdx) => (
                                        <motion.div
                                            key={starIdx}
                                            initial={{ scale: 0, rotate: -180, opacity: 0 }}
                                            animate={{
                                                scale: starIdx <= stars ? 1 : 0.8,
                                                rotate: 0,
                                                opacity: 1
                                            }}
                                            transition={{
                                                delay: starIdx * 0.2,
                                                type: "spring",
                                                stiffness: 200,
                                                damping: 10
                                            }}
                                            className="relative"
                                        >
                                            {/* Star Glow */}
                                            {starIdx <= stars && (
                                                <div className="absolute inset-0 bg-yellow-500 blur-xl opacity-50" />
                                            )}

                                            <svg className={`relative w-14 h-14 ${starIdx <= stars ? 'text-yellow-400 fill-yellow-400 drop-shadow-md' : 'text-gray-800 fill-gray-800'}`}
                                                viewBox="0 0 24 24"
                                            >
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                                            </svg>
                                        </motion.div>
                                    ))}
                                </div>

                                {/* Stats Summary */}
                                <div className="grid grid-cols-2 gap-4 w-full mb-8">
                                    <div className="bg-white/5 rounded-2xl p-3 flex flex-col items-center">
                                        <span className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">Score</span>
                                        <span className="text-xl font-black text-white">{score}</span>
                                    </div>
                                    <div className="bg-white/5 rounded-2xl p-3 flex flex-col items-center">
                                        <span className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">Level</span>
                                        <span className="text-xl font-black text-white">{level}</span>
                                    </div>
                                </div>

                                <button
                                    onClick={leaveToMenu}
                                    className="w-full py-4 bg-blue-600 hover:bg-blue-500 active:scale-95 text-white rounded-2xl font-black tracking-widest shadow-lg shadow-blue-500/25 transition-all flex items-center justify-center gap-2 group"
                                >
                                    <span>CONTINUE</span>
                                    <svg className="w-5 h-5 group-hover:translate-x-1 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                                    </svg>
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Pause Modal */}
            <AnimatePresence>
                {isGamePaused && !showTutorial && !isGameOver && !isLevelComplete && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
                    >
                        <motion.div
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.9, opacity: 0 }}
                            className="w-full max-w-sm bg-[#12121a] border border-white/10 rounded-3xl p-6 shadow-2xl flex flex-col items-center text-center relative overflow-hidden"
                        >
                            <div className="w-16 h-16 rounded-2xl bg-yellow-500/10 border border-yellow-500/20 flex items-center justify-center text-yellow-400 mb-4 shadow-[0_0_20px_rgba(250,204,21,0.2)]">
                                <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M10 9v6m4-6v6" />
                                </svg>
                            </div>

                            <h2 className="text-3xl font-black text-white italic tracking-wider mb-1">
                                GAME PAUSED
                            </h2>
                            <p className="text-xs text-gray-400 font-medium mb-6">
                                Take a breath. The countdown is frozen.
                            </p>

                            {/* Current Status Preview */}
                            <div className="grid grid-cols-2 gap-3 w-full mb-6">
                                <div className="bg-white/5 border border-white/5 rounded-2xl p-3 flex flex-col items-center">
                                    <span className="text-xl font-black text-white">{score}</span>
                                    <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Score</span>
                                </div>
                                <div className="bg-white/5 border border-white/5 rounded-2xl p-3 flex flex-col items-center">
                                    <span className="text-xl font-black text-yellow-400">{timeRemaining}s</span>
                                    <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Time Left</span>
                                </div>
                            </div>

                            {/* Actions */}
                            <div className="flex flex-col gap-3 w-full">
                                {resumeCountdown !== null ? (
                                    <div className="w-full py-4 bg-yellow-400 text-gray-950 rounded-2xl font-black text-2xl tracking-wider shadow-lg flex items-center justify-center animate-pulse">
                                        {resumeCountdown === 0 ? 'GO!' : resumeCountdown}
                                    </div>
                                ) : (
                                    <button
                                        onClick={handleResumeClick}
                                        className="w-full py-4 bg-yellow-400 hover:bg-yellow-300 active:scale-95 text-gray-950 rounded-2xl font-black text-lg tracking-wider shadow-[0_0_30px_rgba(250,204,21,0.3)] transition-all flex items-center justify-center gap-2"
                                    >
                                        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                                            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />
                                        </svg>
                                        RESUME
                                    </button>
                                )}

                                <button
                                    onClick={() => setShowHowToPlayModal(true)}
                                    disabled={resumeCountdown !== null}
                                    className="w-full py-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-2xl font-bold text-sm text-gray-300 transition-colors"
                                >
                                    How to Play
                                </button>

                                <button
                                    type="button"
                                    data-testid="pause-sound-toggle"
                                    onClick={() => {
                                        const nextMuted = sound.toggleMute();
                                        setIsMuted(nextMuted);
                                    }}
                                    disabled={resumeCountdown !== null}
                                    className="w-full py-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-2xl font-bold text-sm text-gray-300 transition-colors flex items-center justify-center gap-2"
                                >
                                    <span>{isMuted ? '🔇 Sound: OFF' : '🔊 Sound: ON'}</span>
                                </button>
                                
                                <button
                                    onClick={handleConfirmAbandon}
                                    disabled={resumeCountdown !== null}
                                    className="w-full py-3 bg-white/5 hover:bg-red-500/20 hover:text-red-400 border border-white/10 rounded-2xl font-bold text-sm text-gray-400 transition-colors"
                                >
                                    Leave Game
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Visual Card-Based How to Play Modal (Accessible anytime from Pause Menu) */}
            <HowToPlayModal
                isOpen={showHowToPlayModal}
                onClose={() => setShowHowToPlayModal(false)}
            />

            {/* 5X Ultra Speed Combo Overlay Celebration */}
            <UltraComboOverlay comboStreak={comboBurstState} />

            {/* First-Run Interactive Spotlight Walkthrough on the Real Game Screen */}
            <TutorialOverlay
                isOpen={showTutorial}
                onComplete={handleTutorialComplete}
                phase={walkthroughPhase}
                onNextPhase={handleNextWalkthroughPhase}
                targetValue={target}
                guidedPair={guidedPair ? { valA: guidedPair.valA, valB: guidedPair.valB, op: guidedPair.op } : null}
                lastSolvedOp={walkthroughLastOp || lastOperator}
                selectedCount={selectedOnBoardCount}
            />

            {/* Game Over Modal (Survival Mode) */}
            <AnimatePresence>
                {isGameOver && mode === 'survival' && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4"
                    >
                        <motion.div
                            initial={{ scale: 0.9, y: 20 }}
                            animate={{ scale: 1, y: 0 }}
                            className="bg-[#12131f] w-full max-w-sm rounded-3xl p-8 border border-white/10 shadow-2xl relative overflow-hidden"
                        >
                            {/* Background decoration */}
                            <div className="absolute top-0 left-0 right-0 h-32 bg-gradient-to-b from-blue-500/15 to-transparent pointer-events-none" />

                            <div className="relative z-10 flex flex-col items-center text-center">
                                {/* Header */}
                                <div className={`mb-2 uppercase tracking-widest text-xs font-bold ${isNewPersonalBest ? 'text-yellow-400' : 'text-red-400'}`}>
                                    {isNewPersonalBest ? 'New Best' : "Time's Up"}
                                </div>
                                <h2 className="text-4xl font-black text-white italic tracking-tighter mb-6 drop-shadow-lg">
                                    {score === 67 ? (
                                        <motion.span
                                            animate={{
                                                scale: [1, 1.1, 1],
                                                rotate: [-5, 5, -5],
                                                y: [0, -5, 5, 0]
                                            }}
                                            transition={{ duration: 0.5, repeat: Infinity }}
                                            className="text-yellow-400 inline-block"
                                            style={{ textShadow: '0 0 30px rgba(250, 204, 21, 0.8)' }}
                                        >
                                            Siiiix... Seveennn!
                                        </motion.span>
                                    ) : 'GAME OVER'}
                                </h2>

                                {/* Stats Summary */}
                                <div className={`w-full rounded-2xl p-4 mb-4 ${score === 67 ? 'bg-yellow-500/20 border border-yellow-500/30' : 'bg-white/5 border border-white/5'}`}>
                                    <span className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">Final Score</span>
                                    <motion.div
                                        className={`text-4xl font-black ${score === 67 ? 'text-yellow-400' : 'text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-400'}`}
                                        animate={score === 67 ? { scale: [1, 1.05, 1] } : {}}
                                        transition={{ duration: 0.5, repeat: score === 67 ? Infinity : 0 }}
                                        style={score === 67 ? { textShadow: '0 0 20px rgba(250, 204, 21, 0.5)' } : {}}
                                    >
                                        {score}
                                    </motion.div>
                                </div>

                                {/* Share Score Button */}
                                <button
                                    onClick={handleShareScore}
                                    data-testid="share-score-button"
                                    className="w-full py-3.5 mb-3 bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 rounded-2xl font-bold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2"
                                >
                                    <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                                    </svg>
                                    <span>Share Score</span>
                                </button>
                                {shareFeedback && (
                                    <p data-testid="share-feedback" className="text-xs font-bold text-gray-400 mb-3">
                                        {shareFeedback}
                                    </p>
                                )}

                                {/* Subtle Rate Prompt (Only shown on new Personal Best) */}
                                {showRatePrompt && (
                                    <div
                                        data-testid="rate-play-store-prompt"
                                        className="w-full rounded-2xl px-4 py-3 mb-4 bg-white/5 border border-white/10 flex items-center justify-between gap-3"
                                    >
                                        <span className="text-xs font-medium text-gray-300">
                                            Enjoying Six-7?
                                        </span>
                                        <div className="flex items-center gap-3">
                                            <button
                                                onClick={handleRateNow}
                                                className="text-xs font-bold text-yellow-400 hover:text-yellow-300 transition-colors"
                                            >
                                                Rate App
                                            </button>
                                            <button
                                                onClick={handleDismissRate}
                                                className="text-xs font-medium text-gray-500 hover:text-gray-300 transition-colors"
                                            >
                                                Not now
                                            </button>
                                        </div>
                                    </div>
                                )}

                                <div className="flex gap-3 w-full">
                                    <button
                                        onClick={leaveToMenu}
                                        className="flex-1 py-4 bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 rounded-2xl font-bold tracking-wider uppercase transition-all"
                                    >
                                        EXIT
                                    </button>
                                    <button
                                        onClick={() => window.location.reload()}
                                        className="flex-1 py-4 bg-yellow-400 hover:bg-yellow-300 active:scale-95 text-gray-950 rounded-2xl font-black tracking-widest uppercase shadow-[0_0_25px_rgba(250,204,21,0.3)] transition-all flex items-center justify-center gap-2"
                                    >
                                        <span>RETRY</span>
                                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                        </svg>
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};
