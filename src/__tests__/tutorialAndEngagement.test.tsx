import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
    GameScreen,
    BEST_SCORE_STORAGE_KEY,
    RATE_DISMISSED_STORAGE_KEY,
} from '../screens/GameScreen';
import { IntroScreen, PLAY_STORE_URL } from '../screens/IntroScreen';
import { TUTORIAL_STORAGE_KEY } from '../components/TutorialOverlay';
import { installRandom } from '../test/engineHarness';

const completeTutorialMock = vi.fn(() => Promise.resolve());
let mockProgressState: any = {
    currentLevel: 1,
    totalStars: 0,
    levelStats: {},
    unlockedOperators: ['+'],
    tutorialCompleted: true,
};

vi.mock('../hooks/useUserProgress', () => ({
    useUserProgress: () => ({
        progress: mockProgressState,
        loading: false,
        saveLevel: vi.fn(),
        completeTutorial: completeTutorialMock,
    }),
}));

vi.mock('../contexts/AuthContext', () => ({
    useAuth: () => ({ currentUser: { uid: 'u1', displayName: 'Harry', isAnonymous: false } }),
}));

const tick = (ms: number) => {
    for (let t = 0; t < ms; t += 1000) act(() => { vi.advanceTimersByTime(1000); });
};

/**
 * Helper to find and click two tiles on the rendered DOM board that equal the displayed Target
 * using +, -, ×, or ÷ so we can deterministically score real points in GameScreen integration tests.
 */
const solveOneMatchInDom = () => {
    const targetNode = screen.queryByTestId('target-value');
    const targetText =
        targetNode?.textContent?.trim() ||
        screen.getByText('TARGET').parentElement?.textContent?.replace('TARGET', '').trim() ||
        '0';
    const targetVal = Number(targetText);

    const tileNodes = Array.from(document.querySelectorAll('.cursor-pointer')).filter((el) =>
        /^\d+$/.test((el.textContent || '').trim())
    );

    for (let i = 0; i < tileNodes.length; i++) {
        for (let j = i + 1; j < tileNodes.length; j++) {
            const a = Number((tileNodes[i].textContent || '').trim());
            const b = Number((tileNodes[j].textContent || '').trim());
            const matches =
                a + b === targetVal ||
                Math.abs(a - b) === targetVal ||
                a * b === targetVal ||
                (b !== 0 && a / b === targetVal) ||
                (a !== 0 && b / a === targetVal);

            if (matches) {
                act(() => {
                    fireEvent.click(tileNodes[i]);
                });
                act(() => {
                    fireEvent.click(tileNodes[j]);
                });
                return { a, b, targetVal };
            }
        }
    }
    throw new Error(`No valid pair found in DOM for target ${targetVal}`);
};

describe('Firebase First-Run Interactive Gameplay Walkthrough & HUD Recall', () => {
    beforeEach(() => {
        localStorage.clear();
        completeTutorialMock.mockClear();
        mockProgressState = {
            currentLevel: 1,
            totalStars: 0,
            levelStats: {},
            unlockedOperators: ['+'],
            tutorialCompleted: true,
        };
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2025-01-01T00:00:00Z'));
        installRandom(42);
    });

    it('auto-triggers the in-place spotlight walkthrough on the real GameScreen when Firebase has tutorialCompleted: false, guiding the user through Target -> Real Tile Tap 1 & 2 -> Operator & +3s Time Highlight -> +5s Speed Combo -> Power-Up Hint -> Play', () => {
        // Simulate first-run user from Firebase Firestore (tutorialCompleted: false)
        mockProgressState = {
            ...mockProgressState,
            tutorialCompleted: false,
        };

        render(
            <MemoryRouter initialEntries={[{ pathname: '/play', state: { mode: 'survival' } }]}>
                <GameScreen />
            </MemoryRouter>
        );

        // Step 1: Spotlights the real TARGET circle with a sleek bottom HUD bar (never covering the Target circle)
        const overlay = screen.getByTestId('tutorial-overlay');
        expect(overlay).toBeInTheDocument();
        expect(overlay.className).toContain('bottom-4');
        expect(overlay.className).not.toContain('top-');
        expect(screen.getByText(/Target is \d+/i)).toBeInTheDocument();

        // Advance 10 seconds while walkthrough is open — pre-game countdown & 60s timer must stay frozen!
        tick(10000);
        expect(screen.getByText('1:00')).toBeInTheDocument();

        // Click "Next" to advance to Step 2 (tap first pair on the REAL game board)
        fireEvent.click(screen.getByText('Next'));
        expect(screen.getByTestId('walkthrough-action-prompt')).toHaveTextContent('0/2');
        expect(screen.getByTestId('tutorial-overlay').className).toContain('bottom-4');

        // Find the 2 real tiles on the GameBoard that have the guided TAP badge and click them one by one!
        const tapBadgesStep2 = screen.getAllByTestId('walkthrough-tap-badge');
        expect(tapBadgesStep2.length).toBe(2);
        const firstRealTile = tapBadgesStep2[0].parentElement as HTMLElement;
        const secondRealTile = tapBadgesStep2[1].parentElement as HTMLElement;

        act(() => { fireEvent.click(firstRealTile); });
        expect(screen.getByTestId('walkthrough-action-prompt')).toHaveTextContent('1/2');

        act(() => { fireEvent.click(secondRealTile); });

        // Solving the first real pair automatically advances to Step 3: +3s Time & Operators highlight!
        expect(screen.getByText('+3s Time Bonus!')).toBeInTheDocument();

        // Let the real board refill (500ms) and any 2s easter egg clear (1600ms -> 2.1s total, which is < 3.5s for a Speed Combo!)
        act(() => { vi.advanceTimersByTime(500); });
        act(() => { vi.advanceTimersByTime(1600); });

        // Simulate player taking 10 seconds to read Step 3 before clicking Next!
        tick(10000);

        // Click "Next" to advance to Step 4
        fireEvent.click(screen.getByText('Next'));
        expect(screen.getByText(/Match under 3\.5s for \+5s Combo!/i)).toBeInTheDocument();

        // Even if the player takes another 6 seconds to read Step 4 before tapping the 2 combo tiles,
        // armComboWindow ensures the guided combo step ALWAYS triggers the golden +5s Speed Combo!
        tick(6000);
        const tapBadgesStep4 = screen.getAllByTestId('walkthrough-tap-badge');
        expect(tapBadgesStep4.length).toBe(2);
        act(() => { fireEvent.click(tapBadgesStep4[0].parentElement as HTMLElement); });
        act(() => { fireEvent.click(tapBadgesStep4[1].parentElement as HTMLElement); });

        // Verify the TimerCircle physically displays "+5s" (not "+3s") and clock jumped from 1:03 to 1:08!
        expect(screen.getByText('+5s')).toBeInTheDocument();

        // Solving the combo pair automatically advances to Step 5: Power-Ups!
        expect(screen.getByText('+5s Speed Combo!')).toBeInTheDocument();
        expect(screen.getByText(/Tap the glowing Hint bulb below/i)).toBeInTheDocument();

        // Let board refill so Hint has fresh tiles, then tap the real Hint power-up button at the bottom of GameScreen!
        act(() => { vi.advanceTimersByTime(500); });
        act(() => { vi.advanceTimersByTime(1600); });
        const realHintBtn = screen.getByTitle('Hint (-3s)');
        expect(realHintBtn).toBeEnabled();
        act(() => { fireEvent.click(realHintBtn); });

        // Tapping the real Hint button highlights a tile + operator bubble and auto-advances to Step 6: Ready!
        expect(screen.getByText('You’re Ready!')).toBeInTheDocument();

        // Finish walkthrough -> persists to Firebase via completeTutorial() and unfreezes game
        fireEvent.click(screen.getByText('Play'));
        expect(screen.queryByTestId('tutorial-overlay')).not.toBeInTheDocument();
        expect(completeTutorialMock).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem(TUTORIAL_STORAGE_KEY)).toBe('true');
    });

    it('auto-opens the walkthrough for a new user (tutorialCompleted: false) even if localStorage has six7_tutorial_completed_v1="true" from a previous user on the same device', () => {
        localStorage.setItem(TUTORIAL_STORAGE_KEY, 'true');
        mockProgressState = {
            ...mockProgressState,
            tutorialCompleted: false,
        };

        render(
            <MemoryRouter initialEntries={[{ pathname: '/play', state: { mode: 'survival' } }]}>
                <GameScreen />
            </MemoryRouter>
        );

        expect(screen.getByTestId('tutorial-overlay')).toBeInTheDocument();
        expect(screen.getByText(/Target is \d+/i)).toBeInTheDocument();
    });

    it('does not auto-open the walkthrough for returning players whose Firebase tutorialCompleted is true, triggers inline coaching help from TIME CHALLENGE (?), and allows recalling walkthrough from Pause Modal', () => {
        mockProgressState = {
            ...mockProgressState,
            tutorialCompleted: true,
        };

        render(
            <MemoryRouter initialEntries={[{ pathname: '/play', state: { mode: 'survival' } }]}>
                <GameScreen />
            </MemoryRouter>
        );

        // Should NOT open automatically
        expect(screen.queryByTestId('tutorial-overlay')).not.toBeInTheDocument();

        tick(3000); // finish countdown

        // 1. Tapping (?) on the TIME CHALLENGE pill triggers the inline coaching popup help (not the walkthrough)
        const hudHelpBtn = screen.getByTestId('hud-coaching-help-button');
        expect(hudHelpBtn).toHaveTextContent('?');
        act(() => {
            fireEvent.click(hudHelpBtn);
        });
        expect(screen.getByText(/Match \d+ using \+, −, ×, or ÷ with any two tiles!/i)).toBeInTheDocument();
        expect(screen.queryByTestId('tutorial-overlay')).not.toBeInTheDocument();

        // Auto-dismisses coaching after 3 seconds and restores the default instruction pill
        tick(3500);
        expect(screen.getByTestId('hud-coaching-help-button')).toBeInTheDocument();

        // 2. Open card-based How to Play Modal from Pause Menu (and verify "Leave Game" label)
        act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
        expect(screen.getByText('GAME PAUSED')).toBeInTheDocument();
        expect(screen.getByText('Leave Game')).toBeInTheDocument();

        fireEvent.click(screen.getByText('How to Play'));
        expect(screen.getByTestId('how-to-play-modal')).toBeInTheDocument();
        expect(screen.getByText('BEAT THE 60s CLOCK')).toBeInTheDocument();

        // Step forward through the visual guides
        fireEvent.click(screen.getByText('Next'));
        expect(screen.getByText('EARN +3s TIME BONUS')).toBeInTheDocument();

        // Skip/Close dismisses the modal
        fireEvent.click(screen.getByLabelText('Close How to Play'));
        expect(screen.queryByTestId('how-to-play-modal')).not.toBeInTheDocument();
    });

    it('auto-opens the walkthrough when localStorage six7_tutorial_completed_v1 is explicitly set to "false" in DevTools even if Firebase has tutorialCompleted: true', () => {
        mockProgressState = {
            ...mockProgressState,
            tutorialCompleted: true,
        };
        localStorage.setItem(TUTORIAL_STORAGE_KEY, 'false');

        render(
            <MemoryRouter initialEntries={[{ pathname: '/play', state: { mode: 'survival' } }]}>
                <GameScreen />
            </MemoryRouter>
        );

        expect(screen.getByTestId('tutorial-overlay')).toBeInTheDocument();
        expect(screen.getByText(/Target is \d+/i)).toBeInTheDocument();
    });

    it('keeps the top GameHUD bar clean and symmetrical (Exit + OperatorTray on left, Score pill on right) with (?) inside the TIME CHALLENGE pill', () => {
        render(
            <MemoryRouter initialEntries={[{ pathname: '/play', state: { mode: 'survival' } }]}>
                <GameScreen />
            </MemoryRouter>
        );

        const scoreLabel = screen.getByText('SCORE');
        const scorePill = scoreLabel.closest('div.rounded-full') as HTMLElement;
        expect(scorePill).toBeInTheDocument();

        // 1. Score pill and Exit button must enforce shrink-0
        expect(scorePill.className).toContain('shrink-0');
        const exitBtn = screen.getByRole('button', { name: /Pause or exit game/i });
        expect(exitBtn.className).toContain('shrink-0');

        // 2. Top HUD row must only contain the left group (Exit + OperatorTray = 2 items) and right Score pill
        const hudHeaderRow = scorePill.parentElement as HTMLElement;
        expect(hudHeaderRow.children.length).toBe(2);
        expect(hudHeaderRow.className).not.toContain('px-4');
        const leftGroup = hudHeaderRow.firstElementChild as HTMLElement;
        expect(leftGroup.children.length).toBe(2);

        // 3. The (?) button lives inside the TIME CHALLENGE pill below the rings
        const howToPlayBtn = screen.getByTestId('hud-coaching-help-button');
        expect(howToPlayBtn).toHaveTextContent('?');
        expect(leftGroup).not.toContainElement(howToPlayBtn);
        expect(howToPlayBtn.parentElement?.textContent).toContain('TIME CHALLENGE');
    });

    it('keeps IntroScreen clean without a How to Play button while showing the Play Store banner to web visitors only', () => {
        const { unmount } = render(
            <MemoryRouter>
                <IntroScreen />
            </MemoryRouter>
        );

        // No How to Play button on IntroScreen
        expect(screen.queryByText(/How to Play/i)).not.toBeInTheDocument();

        // Play Store banner is visible to web browser visitors
        const banner = screen.getByTestId('play-store-banner');
        expect(banner).toBeInTheDocument();
        expect(banner).toHaveAttribute('href', PLAY_STORE_URL);
        unmount();

        // Hidden inside installed Android TWA / PWA standalone window
        vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
            matches: query === '(display-mode: standalone)',
            media: query,
            onchange: null,
            addListener: () => {},
            removeListener: () => {},
            addEventListener: () => {},
            removeEventListener: () => {},
            dispatchEvent: () => false,
        }));

        render(
            <MemoryRouter>
                <IntroScreen />
            </MemoryRouter>
        );
        expect(screen.queryByTestId('play-store-banner')).not.toBeInTheDocument();
    });

    it('also hides the Play Store banner when launched via Android TWA referrer (android-app://com.harrycheese.sixseven)', () => {
        Object.defineProperty(document, 'referrer', {
            configurable: true,
            get: () => 'android-app://com.harrycheese.sixseven/',
        });

        render(
            <MemoryRouter>
                <IntroScreen />
            </MemoryRouter>
        );
        expect(screen.queryByTestId('play-store-banner')).not.toBeInTheDocument();

        Object.defineProperty(document, 'referrer', {
            configurable: true,
            get: () => '',
        });
    });
});

describe('In-App Viral Share & Smart Google Play Rate Prompt', () => {
    beforeEach(() => {
        localStorage.clear();
        mockProgressState = {
            currentLevel: 1,
            totalStars: 0,
            levelStats: {},
            unlockedOperators: ['+'],
            tutorialCompleted: true,
        };
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2025-01-01T00:00:00Z'));
        installRandom(99);
    });

    it('shares exact score and combo streak via navigator.share on Game Over', async () => {
        const shareMock = vi.fn(() => Promise.resolve());
        Object.defineProperty(navigator, 'share', {
            configurable: true,
            writable: true,
            value: shareMock,
        });

        render(
            <MemoryRouter initialEntries={[{ pathname: '/play', state: { mode: 'survival' } }]}>
                <GameScreen />
            </MemoryRouter>
        );

        tick(3000); // finish 3-2-1 countdown

        // Solve 3 matches within < 3.5s each to build a real score AND a 2x combo streak
        solveOneMatchInDom();
        act(() => { vi.advanceTimersByTime(500); });
        act(() => { vi.advanceTimersByTime(1600); });
        solveOneMatchInDom();
        act(() => { vi.advanceTimersByTime(500); });
        act(() => { vi.advanceTimersByTime(1600); });
        solveOneMatchInDom();
        act(() => { vi.advanceTimersByTime(500); });
        act(() => { vi.advanceTimersByTime(1600); });

        tick(80000);

        expect(screen.getByText('GAME OVER')).toBeInTheDocument();
        const shareBtn = screen.getByTestId('share-score-button');

        await act(async () => {
            fireEvent.click(shareBtn);
        });

        expect(shareMock).toHaveBeenCalledTimes(1);
        const sharedPayload = (shareMock.mock.calls[0] as unknown as [{ title: string; text: string; url?: string }])[0];
        expect(sharedPayload.title).toMatch(/Beat my score of \d+ on Six-7 Math! ⚡|New High Score!/);
        expect(sharedPayload.url).toBeUndefined(); // Omitted so Android Gmail/WhatsApp does not discard the message body and subject
        expect(sharedPayload.text).toMatch(/I just scored \d+ with a 2x Speed Combo in Six-7: Speed Math Puzzle! 🧠⚡/);
        expect(sharedPayload.text).toContain(PLAY_STORE_URL);
        expect(screen.getByTestId('share-feedback')).toHaveTextContent('Shared!');
    });

    it('falls back to navigator.clipboard.writeText when navigator.share is unavailable or rejected', async () => {
        Object.defineProperty(navigator, 'share', {
            configurable: true,
            writable: true,
            value: undefined,
        });
        const writeTextMock = vi.fn(() => Promise.resolve());
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            writable: true,
            value: { writeText: writeTextMock },
        });

        render(
            <MemoryRouter initialEntries={[{ pathname: '/play', state: { mode: 'survival' } }]}>
                <GameScreen />
            </MemoryRouter>
        );

        tick(3000);
        solveOneMatchInDom();
        tick(70000);

        expect(screen.getByText('GAME OVER')).toBeInTheDocument();
        const shareBtn = screen.getByTestId('share-score-button');

        await act(async () => {
            fireEvent.click(shareBtn);
        });

        expect(writeTextMock).toHaveBeenCalledTimes(1);
        expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining(PLAY_STORE_URL));
        expect(screen.getByTestId('share-feedback')).toHaveTextContent('Challenge copied to clipboard!');
    });

    it('triggers Rate on Google Play prompt on a New Personal Best, opens Play Store on click, and respects Later dismissal', () => {
        const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
        localStorage.setItem(BEST_SCORE_STORAGE_KEY, '10');

        const { unmount } = render(
            <MemoryRouter initialEntries={[{ pathname: '/play', state: { mode: 'survival' } }]}>
                <GameScreen />
            </MemoryRouter>
        );

        tick(3000);
        solveOneMatchInDom();
        act(() => { vi.advanceTimersByTime(500); });
        act(() => { vi.advanceTimersByTime(1600); });
        solveOneMatchInDom();
        tick(75000);

        expect(screen.getByText('New Best')).toBeInTheDocument();
        expect(screen.getByTestId('rate-play-store-prompt')).toBeInTheDocument();
        expect(Number(localStorage.getItem(BEST_SCORE_STORAGE_KEY))).toBeGreaterThan(10);

        fireEvent.click(screen.getByText('Rate App'));
        expect(openSpy).toHaveBeenCalledWith(PLAY_STORE_URL, '_blank', 'noopener,noreferrer');
        expect(screen.queryByTestId('rate-play-store-prompt')).not.toBeInTheDocument();
        expect(localStorage.getItem(RATE_DISMISSED_STORAGE_KEY)).toBe('true');
        unmount();

        localStorage.removeItem(RATE_DISMISSED_STORAGE_KEY);
        localStorage.setItem(BEST_SCORE_STORAGE_KEY, '5');

        render(
            <MemoryRouter initialEntries={[{ pathname: '/play', state: { mode: 'survival' } }]}>
                <GameScreen />
            </MemoryRouter>
        );
        tick(3000);
        solveOneMatchInDom();
        tick(70000);

        expect(screen.getByTestId('rate-play-store-prompt')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Not now'));
        expect(screen.queryByTestId('rate-play-store-prompt')).not.toBeInTheDocument();
        expect(localStorage.getItem(RATE_DISMISSED_STORAGE_KEY)).toBe('true');
    });

    it('does not show Rate prompt when score is 0 or does not beat existing Personal Best', () => {
        localStorage.setItem(BEST_SCORE_STORAGE_KEY, '9999');

        render(
            <MemoryRouter initialEntries={[{ pathname: '/play', state: { mode: 'survival' } }]}>
                <GameScreen />
            </MemoryRouter>
        );

        tick(3000);
        solveOneMatchInDom();
        tick(70000);

        expect(screen.getByText("Time's Up")).toBeInTheDocument();
        expect(screen.queryByTestId('rate-play-store-prompt')).not.toBeInTheDocument();
    });
});
