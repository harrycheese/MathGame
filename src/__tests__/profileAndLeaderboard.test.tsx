import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ProfileScreen } from '../screens/ProfileScreen';
import { IntroScreen } from '../screens/IntroScreen';
import * as firebaseMod from '../firebase';
import {
    ABSENCE_THRESHOLD_MS,
    NUDGE_DISMISSED_AT_KEY,
    getWelcomeBackNudge,
} from '../utils/notifications';

const mockUser = {
    uid: 'user-123',
    displayName: 'gGherkiNn',
    email: 'ggherkin@example.com',
    isAnonymous: false,
    providerData: [{ providerId: 'password' }],
};

let mockProgressData: Record<string, unknown> = {
    currentLevel: 1,
    totalStars: 0,
    levelStats: {},
    unlockedOperators: ['+'],
    tutorialCompleted: true,
    notificationsEnabled: false,
    analytics: {
        totalEquationsSolved: 42,
        totalTimePlayed: 300,
        sessionsPlayed: 3,
        operatorUsage: { add: 20, subtract: 10, multiply: 8, divide: 4 },
        totalCombos: 6,
        lastPlayed: Date.now(),
    },
};

vi.mock('../contexts/AuthContext', () => ({
    useAuth: () => ({
        currentUser: mockUser,
        loading: false,
    }),
}));

vi.mock('../hooks/useUserProgress', () => ({
    useUserProgress: () => ({
        progress: mockProgressData,
        loading: false,
        saveLevel: vi.fn(),
        completeTutorial: vi.fn(),
        refetch: vi.fn(() => Promise.resolve()),
    }),
}));

vi.mock('../contexts/UserProgressContext', () => ({
    useOptionalUserProgressContext: () => ({
        progress: mockProgressData,
        loading: false,
    }),
}));

describe('ProfileScreen Analytics, Match History, Leaderboard & Share', () => {
    const shareMock = vi.fn(() => Promise.resolve());

    beforeEach(() => {
        localStorage.clear();
        vi.clearAllMocks();
        Object.defineProperty(navigator, 'share', {
            value: shareMock,
            configurable: true,
            writable: true,
        });

        vi.mocked(firebaseMod.getUserSessions).mockResolvedValue([
            {
                id: 's-top',
                mode: 'survival',
                score: 920,
                timeTaken: 85,
                completedAt: 1700000000000,
                result: 'loss',
                analytics: {
                    operatorCounts: { add: 8, subtract: 4, multiply: 3, divide: 2 },
                    combos: 5,
                    complexityScore: 44,
                    helperUsage: { hint: 2, fiftyFifty: 1, resetTarget: 1, shuffle: 0 },
                },
            },
            {
                id: 's-low',
                mode: 'survival',
                score: 310,
                timeTaken: 60,
                completedAt: 1699900000000,
                result: 'loss',
                analytics: {
                    operatorCounts: { add: 4, subtract: 2, multiply: 0, divide: 0 },
                    combos: 1,
                    complexityScore: 12,
                    helperUsage: { hint: 0, fiftyFifty: 0, resetTarget: 0, shuffle: 1 },
                },
            },
        ]);

        vi.mocked(firebaseMod.getGlobalLeaderboard).mockResolvedValue([
            {
                userId: 'other-1',
                displayName: 'MathWizard',
                bestScore: 1500,
                sessionsPlayed: 12,
                totalEquationsSolved: 200,
                updatedAt: 1700000000000,
            },
            {
                userId: 'user-123',
                displayName: 'gGherkiNn',
                bestScore: 920,
                sessionsPlayed: 3,
                totalEquationsSolved: 42,
                updatedAt: 1700000000000,
            },
        ]);
    });

    it('renders Match History sorted by highest score first with operator & helper details and share buttons', async () => {
        render(
            <MemoryRouter initialEntries={['/profile']}>
                <ProfileScreen />
            </MemoryRouter>
        );

        // Career tab share button works
        fireEvent.click(screen.getByTestId('share-career-button'));
        await waitFor(() => {
            expect(shareMock).toHaveBeenCalledWith(
                expect.objectContaining({ title: expect.stringContaining('Career Stats') })
            );
        });

        // Switch to History tab
        fireEvent.click(screen.getByTestId('profile-tab-history'));

        await waitFor(() => {
            expect(screen.getByTestId('history-item-0')).toHaveTextContent('920');
            expect(screen.getByTestId('history-item-1')).toHaveTextContent('310');
        });

        // Share directly from collapsed row (without expanding)
        fireEvent.click(screen.getByTestId('share-session-row-button-0'));
        await waitFor(() => {
            expect(shareMock).toHaveBeenCalledWith(
                expect.objectContaining({ title: expect.stringContaining('920') })
            );
        });
        expect(screen.queryByTestId('history-details-0')).not.toBeInTheDocument();

        // Expand top game to inspect operator & helper counts
        fireEvent.click(screen.getByTestId('history-item-0').querySelector('[role="button"]')!);
        const details = screen.getByTestId('history-details-0');
        expect(details).toHaveTextContent('Operators Used');
        expect(details).toHaveTextContent('Helpers Used');
        expect(details).toHaveTextContent('Hint');
        expect(details).toHaveTextContent('50/50');
        expect(details).toHaveTextContent('Reroll');
        expect(details).toHaveTextContent('Shuffle');

        // Share individual match from expanded drawer
        fireEvent.click(screen.getByTestId('share-session-button'));
        await waitFor(() => {
            expect(shareMock).toHaveBeenCalledWith(
                expect.objectContaining({ title: expect.stringContaining('920') })
            );
        });

        expect(screen.getByTestId('history-play-cta')).toHaveTextContent(/Beat Your Best — Play Now/i);
    });

    it('opens Global Leaderboard via /leaderboard route, shows player rank, and shares rank', async () => {
        render(
            <MemoryRouter initialEntries={['/leaderboard']}>
                <Routes>
                    <Route path="/leaderboard" element={<ProfileScreen initialTab="leaderboard" />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByTestId('leaderboard-row-0')).toHaveTextContent('MathWizard');
            expect(screen.getByTestId('leaderboard-row-1')).toHaveTextContent('gGherkiNn');
            expect(screen.getByTestId('leaderboard-row-1')).toHaveTextContent('YOU');
        });

        // Never expose email PII
        expect(screen.queryByText(/ggherkin@example\.com/i)).not.toBeInTheDocument();

        // Rival chase banner & Play CTA (forward-looking, no duplicate rank)
        expect(screen.getByTestId('rival-chase-banner')).toHaveTextContent(/580 pts to pass #1 \(MathWizard\)/i);
        expect(screen.getByTestId('leaderboard-play-cta')).toHaveTextContent(/Beat #1 — Play Now/i);

        // Settings modal opens from gear button
        fireEvent.click(screen.getByTestId('settings-button'));
        expect(screen.getByTestId('settings-modal')).toBeInTheDocument();
        expect(screen.getByTestId('settings-modal')).toHaveTextContent(/ID: user-123/i);
        fireEvent.click(screen.getByLabelText('Close Settings'));

        fireEvent.click(screen.getByTestId('share-leaderboard-button'));
        await waitFor(() => {
            expect(shareMock).toHaveBeenCalledWith(
                expect.objectContaining({
                    title: expect.stringContaining('Global Leaderboard'),
                    text: expect.stringContaining('Ranked #2 globally'),
                })
            );
        });
    });
});

describe('Welcome-Back Nudge & Absence Notifications', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it('returns null for recent play and returns a nudge after 3+ days of absence with 24h dismiss cooldown', () => {
        const now = 1_700_000_000_000;
        expect(getWelcomeBackNudge(now - 60_000, now)).toBeNull();

        const fourDaysAgo = now - (ABSENCE_THRESHOLD_MS + 24 * 60 * 60 * 1000);
        const nudge = getWelcomeBackNudge(fourDaysAgo, now);
        expect(nudge).not.toBeNull();
        expect(nudge?.daysAway).toBe(4);

        localStorage.setItem(NUDGE_DISMISSED_AT_KEY, String(now));
        expect(getWelcomeBackNudge(fourDaysAgo, now + 60_000)).toBeNull();
    });

    it('renders the welcome-back nudge banner on IntroScreen when user returns after long absence and allows dismissing it', () => {
        mockProgressData = {
            ...mockProgressData,
            analytics: {
                ...(mockProgressData.analytics as Record<string, unknown>),
                lastPlayed: Date.now() - (ABSENCE_THRESHOLD_MS + 2 * 24 * 60 * 60 * 1000),
            },
        };

        render(
            <MemoryRouter>
                <IntroScreen />
            </MemoryRouter>
        );

        const banner = screen.getByTestId('welcome-back-nudge');
        expect(banner).toBeInTheDocument();
        expect(banner).toHaveTextContent(/days/i);

        fireEvent.click(screen.getByLabelText('Dismiss welcome back reminder'));
        expect(screen.queryByTestId('welcome-back-nudge')).not.toBeInTheDocument();
    });
});
