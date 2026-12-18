import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// ---- External module mocks (no network, deterministic) ----
vi.mock('canvas-confetti', () => ({ default: vi.fn() }));

vi.mock('firebase/app', () => ({
    initializeApp: vi.fn(() => ({})),
}));

vi.mock('firebase/analytics', () => ({
    getAnalytics: vi.fn(() => ({})),
    logEvent: vi.fn(),
}));

vi.mock('firebase/auth', () => {
    class GoogleAuthProvider { }
    return {
        getAuth: vi.fn(() => ({ currentUser: null })),
        onAuthStateChanged: vi.fn(() => () => { }),
        signInWithEmailAndPassword: vi.fn(() => Promise.resolve({})),
        createUserWithEmailAndPassword: vi.fn(() => Promise.resolve({ user: {} })),
        signInWithPopup: vi.fn(() => Promise.resolve({})),
        signOut: vi.fn(() => Promise.resolve()),
        updateProfile: vi.fn(() => Promise.resolve()),
        GoogleAuthProvider,
    };
});

vi.mock('firebase/firestore', () => ({
    doc: vi.fn(),
    collection: vi.fn(),
    setDoc: vi.fn(() => Promise.resolve()),
    getDoc: vi.fn(() => Promise.resolve({ exists: () => false, data: () => undefined })),
    updateDoc: vi.fn(() => Promise.resolve()),
    addDoc: vi.fn(() => Promise.resolve({ id: 'session-id' })),
    getDocs: vi.fn(() => Promise.resolve({ empty: true, docs: [] })),
    query: vi.fn(),
    orderBy: vi.fn(),
    limit: vi.fn(),
    deleteDoc: vi.fn(() => Promise.resolve()),
    writeBatch: vi.fn(() => ({ delete: vi.fn(), commit: vi.fn(() => Promise.resolve()) })),
    increment: vi.fn((n: number) => n),
    serverTimestamp: vi.fn(() => 0),
    initializeFirestore: vi.fn(() => ({})),
    getFirestore: vi.fn(() => ({})),
    persistentLocalCache: vi.fn(() => ({})),
    persistentMultipleTabManager: vi.fn(() => ({})),
}));

// App's own firebase wrapper (keeps firebase.ts from initialising anything)
vi.mock('../firebase', () => ({
    auth: { currentUser: null },
    db: {},
    analytics: {},
    saveLevelProgress: vi.fn(() => Promise.resolve()),
    getUserProgress: vi.fn(() => Promise.resolve(null)),
    ensureUserDocument: vi.fn(() => Promise.resolve()),
    markTutorialCompleted: vi.fn(() => Promise.resolve()),
    saveSessionAnalytics: vi.fn(() => Promise.resolve('session-id')),
    updateSessionAnalytics: vi.fn(() => Promise.resolve()),
    getUserSessions: vi.fn(() => Promise.resolve([])),
    syncLeaderboardEntry: vi.fn(() => Promise.resolve()),
    getGlobalLeaderboard: vi.fn(() => Promise.resolve([])),
    saveUserNotificationSettings: vi.fn(() => Promise.resolve()),
}));

// ---- JSDOM gaps ----
class MockAudioNode {
    connect = vi.fn();
    disconnect = vi.fn();
}

class MockAudioParam {
    value = 0;
    setValueAtTime = vi.fn();
    linearRampToValueAtTime = vi.fn();
    exponentialRampToValueAtTime = vi.fn();
}

class MockOscillatorNode extends MockAudioNode {
    type = 'sine';
    frequency = new MockAudioParam();
    start = vi.fn();
    stop = vi.fn();
}

class MockGainNode extends MockAudioNode {
    gain = new MockAudioParam();
}

class MockBiquadFilterNode extends MockAudioNode {
    frequency = new MockAudioParam();
    Q = new MockAudioParam();
    gain = new MockAudioParam();
    type = 'lowpass';
}

class MockWaveShaperNode extends MockAudioNode {
    curve: Float32Array | null = null;
    oversample = 'none';
}

class MockAudioContext {
    currentTime = 0;
    state = 'running';
    destination = new MockAudioNode();
    createOscillator = vi.fn(() => new MockOscillatorNode());
    createGain = vi.fn(() => new MockGainNode());
    createBiquadFilter = vi.fn(() => new MockBiquadFilterNode());
    createWaveShaper = vi.fn(() => new MockWaveShaperNode());
    resume = vi.fn(() => Promise.resolve());
}

(window as any).AudioContext = MockAudioContext;
(window as any).webkitAudioContext = MockAudioContext;
if (!navigator.vibrate) {
    (navigator as any).vibrate = vi.fn();
}

if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: (query: string) => ({
            matches: false,
            media: query,
            onchange: null,
            addListener: () => { },
            removeListener: () => { },
            addEventListener: () => { },
            removeEventListener: () => { },
            dispatchEvent: () => false,
        }),
    });
}

if (!(window as any).IntersectionObserver) {
    (window as any).IntersectionObserver = class IntersectionObserver {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
        takeRecords = vi.fn(() => []);
        root = null;
        rootMargin = '';
        thresholds = [];
    };
}

afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks(); // restores Math.random spies etc.
});
