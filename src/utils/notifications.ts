import { saveUserNotificationSettings } from '../firebase';

export const ABSENCE_THRESHOLD_DAYS = 3;
export const ABSENCE_THRESHOLD_MS = ABSENCE_THRESHOLD_DAYS * 24 * 60 * 60 * 1000;
export const NUDGE_DISMISSED_AT_KEY = 'six7_nudge_dismissed_at_v1';
export const NUDGE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export interface WelcomeBackNudge {
    daysAway: number;
    message: string;
}

/**
 * Returns a gentle welcome-back nudge when a returning player has been absent
 * for at least ABSENCE_THRESHOLD_DAYS and hasn't dismissed a nudge recently.
 */
export const getWelcomeBackNudge = (
    lastPlayed?: number | null,
    now: number = Date.now()
): WelcomeBackNudge | null => {
    if (!lastPlayed || lastPlayed <= 0) return null;

    const elapsed = now - lastPlayed;
    if (elapsed < ABSENCE_THRESHOLD_MS) return null;

    const dismissedAt = Number(localStorage.getItem(NUDGE_DISMISSED_AT_KEY) || '0');
    if (dismissedAt > 0 && now - dismissedAt < NUDGE_COOLDOWN_MS) {
        return null;
    }

    const daysAway = Math.floor(elapsed / (24 * 60 * 60 * 1000));
    return {
        daysAway,
        message:
            daysAway >= 7
                ? `Welcome back! It's been ${daysAway} days — ready to beat your high score?`
                : `Missed you! ${daysAway} days away — warm up with a quick 60s round!`,
    };
};

export const dismissWelcomeBackNudge = (now: number = Date.now()): void => {
    localStorage.setItem(NUDGE_DISMISSED_AT_KEY, String(now));
};

export const isPushSupported = (): boolean => {
    return (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        typeof navigator !== 'undefined' &&
        'serviceWorker' in navigator
    );
};

export interface PushOptInResult {
    granted: boolean;
    token: string | null;
    reason?: 'unsupported' | 'denied' | 'missing_vapid_key';
}

/**
 * Requests browser/TWA Notification permission and registers an FCM token when
 * VITE_FIREBASE_VAPID_KEY is configured.
 */
export const requestPushOptIn = async (userId: string): Promise<PushOptInResult> => {
    if (!isPushSupported()) {
        return { granted: false, token: null, reason: 'unsupported' };
    }

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
        await saveUserNotificationSettings(userId, { notificationsEnabled: false, fcmToken: null });
        return { granted: false, token: null, reason: 'denied' };
    }

    const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
    if (!vapidKey) {
        await saveUserNotificationSettings(userId, { notificationsEnabled: true });
        return { granted: true, token: null, reason: 'missing_vapid_key' };
    }

    try {
        const [{ getMessaging, getToken, isSupported }, { default: firebaseApp }] = await Promise.all([
            import('firebase/messaging'),
            Promise.resolve({ default: undefined }),
        ]);
        void firebaseApp;
        const messagingSupported = await isSupported();
        if (!messagingSupported) {
            await saveUserNotificationSettings(userId, { notificationsEnabled: true });
            return { granted: true, token: null, reason: 'unsupported' };
        }

        const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
        const { getApp } = await import('firebase/app');
        const messaging = getMessaging(getApp());
        const token = await getToken(messaging, {
            vapidKey,
            serviceWorkerRegistration: registration,
        });

        await saveUserNotificationSettings(userId, {
            notificationsEnabled: true,
            fcmToken: token || null,
        });

        return { granted: true, token: token || null };
    } catch {
        await saveUserNotificationSettings(userId, { notificationsEnabled: true });
        return { granted: true, token: null };
    }
};

export const disablePushOptIn = async (userId: string): Promise<void> => {
    await saveUserNotificationSettings(userId, { notificationsEnabled: false, fcmToken: null });
};
