import { useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useOptionalUserProgressContext } from '../contexts/UserProgressContext';
import { getWelcomeBackNudge, dismissWelcomeBackNudge } from '../utils/notifications';
import { sound } from '../utils/sound';
import { SoundPreviewModal } from '../components/SoundPreviewModal';

export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.harrycheese.sixseven&hl=en-US';

export const IntroScreen = () => {
    const navigate = useNavigate();
    const { currentUser } = useAuth();
    const progressCtx = useOptionalUserProgressContext();
    const progress = progressCtx?.progress ?? null;
    const isDev = import.meta.env.DEV;
    const [isMuted, setIsMuted] = useState<boolean>(() => sound.isMuted());
    const [showSoundPreview, setShowSoundPreview] = useState<boolean>(false);
    const [nudgeDismissed, setNudgeDismissed] = useState<boolean>(false);
    const isSignedIn = Boolean(currentUser && !currentUser.isAnonymous);
    const isStandalone = import.meta.env.VITE_APP_MODE === 'standalone';

    const welcomeBackNudge = useMemo(() => {
        if (!isSignedIn || nudgeDismissed) return null;
        return getWelcomeBackNudge(progress?.analytics?.lastPlayed);
    }, [isSignedIn, nudgeDismissed, progress?.analytics?.lastPlayed]);

    // Hide the Play Store download badge if running inside the installed Android TWA or standalone PWA
    const isRunningInInstalledApp =
        typeof window !== 'undefined' &&
        ((typeof window.matchMedia === 'function' &&
            (window.matchMedia('(display-mode: standalone)').matches ||
                window.matchMedia('(display-mode: fullscreen)').matches ||
                window.matchMedia('(display-mode: minimal-ui)').matches)) ||
            (typeof document !== 'undefined' &&
                document.referrer.includes('android-app://')) ||
            (typeof navigator !== 'undefined' &&
                Boolean((navigator as { standalone?: boolean }).standalone)));

    const handleStart = () => {
        if (isStandalone) {
            navigate('/play', { state: { mode: 'survival', level: 1 } });
        } else {
            navigate('/modes');
        }
    };

    return (
        <div className="min-h-screen bg-[#0a0a0f] text-white font-sans flex flex-col items-center justify-center p-4 overflow-hidden relative selection:bg-blue-500/30">
            {/* Top-Right Audio Mute Toggle */}
            <div className="absolute top-4 right-4 z-20">
                <button
                    type="button"
                    data-testid="intro-sound-toggle"
                    onClick={() => {
                        const next = sound.toggleMute();
                        setIsMuted(next);
                    }}
                    title={isMuted ? 'Sound: Muted' : 'Sound: Enabled'}
                    aria-label={isMuted ? 'Sound: Muted' : 'Sound: Enabled'}
                    className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-sm text-gray-300 hover:text-white transition-all backdrop-blur shadow-md active:scale-95"
                >
                    {isMuted ? '🔇' : '🔊'}
                </button>
            </div>

            {/* Ambient Background Glows */}
            <div className="fixed inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-blue-900/20 via-[#0a0a0f] to-[#0a0a0f] pointer-events-none z-0" />
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
                <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl animate-pulse" />
                <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-yellow-600/10 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '2s' }} />
            </div>

            <div className="z-10 flex flex-col items-center text-center max-w-md w-full">
                {/* Hero Title */}
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.8, ease: 'easeOut' }}
                    className="mb-12"
                >
                    <h1 className="text-8xl font-black text-transparent bg-clip-text bg-gradient-to-br from-blue-400 via-yellow-400 to-orange-500 tracking-tighter drop-shadow-[0_0_30px_rgba(250,204,21,0.5)] mb-2 italic">
                        SIX-7
                    </h1>
                    <p className="text-gray-400 text-lg font-bold tracking-widest uppercase mt-4">
                        Speed Math Survival
                    </p>
                </motion.div>

                {isSignedIn ? (
                    <>
                        {/* Gentle Welcome-Back Nudge after long absence */}
                        {welcomeBackNudge && (
                            <motion.div
                                initial={{ opacity: 0, y: -8 }}
                                animate={{ opacity: 1, y: 0 }}
                                data-testid="welcome-back-nudge"
                                className="w-full mb-4 p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/15 to-yellow-500/10 border border-yellow-400/30 flex items-center justify-between gap-3 text-left"
                            >
                                <p className="text-xs font-semibold text-yellow-200 leading-snug">
                                    {welcomeBackNudge.message}
                                </p>
                                <button
                                    type="button"
                                    aria-label="Dismiss welcome back reminder"
                                    onClick={() => {
                                        dismissWelcomeBackNudge();
                                        setNudgeDismissed(true);
                                    }}
                                    className="text-xs text-yellow-300/70 hover:text-white px-2 py-1 rounded-lg hover:bg-white/10 shrink-0"
                                >
                                    ✕
                                </button>
                            </motion.div>
                        )}

                        {/* Signed-in Player Badge */}
                        <motion.p
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: 0.2 }}
                            className="text-sm text-gray-400 mb-6"
                        >
                            Playing as <span className="text-white font-bold">{currentUser?.displayName || 'Player'}</span>
                        </motion.p>

                        {/* Primary Action: Start Game (Unified Gold Arcade CTA) */}
                        <motion.button
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ delay: 0.3, type: 'spring' }}
                            whileHover={{ scale: 1.03 }}
                            whileTap={{ scale: 0.96 }}
                            onClick={handleStart}
                            className="w-full py-5 bg-yellow-400 hover:bg-yellow-300 text-gray-950 rounded-2xl font-black text-2xl tracking-wider uppercase shadow-[0_0_35px_rgba(250,204,21,0.35)] transition-all mb-4"
                        >
                            START
                        </motion.button>

                        {/* Secondary Actions: Profile & Stats + Global Leaderboard */}
                        <div className="w-full grid grid-cols-2 gap-3">
                            <motion.button
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.45 }}
                                onClick={() => navigate('/profile')}
                                className="py-3.5 bg-white/5 border border-white/10 rounded-2xl font-bold text-gray-300 hover:bg-white/10 hover:border-white/20 transition-all tracking-wider uppercase text-xs"
                            >
                                Profile &amp; Stats
                            </motion.button>
                            <motion.button
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.5 }}
                                onClick={() => navigate('/leaderboard')}
                                className="py-3.5 bg-white/5 border border-white/10 rounded-2xl font-bold text-yellow-300 hover:bg-white/10 hover:border-yellow-400/30 transition-all tracking-wider uppercase text-xs"
                            >
                                Leaderboard
                            </motion.button>
                        </div>

                        {/* Local Dev Only: Sound FX Preview Button */}
                        {isDev && (
                            <motion.button
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.55 }}
                                onClick={() => setShowSoundPreview(true)}
                                data-testid="main-test-sounds-button"
                                className="w-full mt-3 py-3.5 bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 rounded-2xl font-bold text-blue-300 hover:text-white transition-all tracking-wider uppercase text-sm flex items-center justify-center gap-2 shadow-lg"
                            >
                                <span>🎵</span>
                                <span>Test Sound Effects (Dev)</span>
                            </motion.button>
                        )}
                    </>
                ) : (
                    <>
                        {/* Primary Action: Sign Up (Unified Gold Arcade CTA) */}
                        <motion.button
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ delay: 0.3, type: 'spring' }}
                            whileHover={{ scale: 1.03 }}
                            whileTap={{ scale: 0.96 }}
                            onClick={() => navigate('/register')}
                            className="w-full py-5 bg-yellow-400 hover:bg-yellow-300 text-gray-950 rounded-2xl font-black text-2xl tracking-wider uppercase shadow-[0_0_35px_rgba(250,204,21,0.35)] transition-all mb-4"
                        >
                            SIGN UP
                        </motion.button>

                        {/* Secondary Action: Sign In */}
                        <motion.button
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.45 }}
                            onClick={() => navigate('/login')}
                            className="w-full py-3.5 bg-white/5 border border-white/10 rounded-2xl font-bold text-gray-300 hover:bg-white/10 hover:border-white/20 transition-all tracking-wider uppercase text-sm"
                        >
                            Sign In
                        </motion.button>

                        {/* Local Dev Only: Sound FX Preview Button */}
                        {isDev && (
                            <motion.button
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.55 }}
                                onClick={() => setShowSoundPreview(true)}
                                className="w-full mt-3 py-3.5 bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 rounded-2xl font-bold text-blue-300 hover:text-white transition-all tracking-wider uppercase text-sm flex items-center justify-center gap-2 shadow-lg"
                            >
                                <span>🎵</span>
                                <span>Test Sound Effects (Dev)</span>
                            </motion.button>
                        )}
                    </>
                )}

                {/* Google Play Store Badge for Web Visitors (hidden when inside installed TWA/PWA) */}
                {!isRunningInInstalledApp && (
                    <motion.a
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.65 }}
                        href={PLAY_STORE_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="play-store-banner"
                        className="mt-6 w-full py-3 px-4 bg-[#12131f] border border-white/10 hover:border-white/20 rounded-2xl flex items-center justify-center gap-2.5 transition-all group"
                    >
                        <svg className="w-4 h-4 text-gray-400 group-hover:text-white transition-colors" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M3 20.5v-17c0-.83.94-1.3 1.6-.8l14 8.5c.6.37.6 1.23 0 1.6l-14 8.5c-.66.5-1.6.03-1.6-.8z" />
                        </svg>
                        <span className="text-xs font-bold text-gray-300 group-hover:text-white tracking-wider uppercase transition-colors">
                            Get it on Google Play
                        </span>
                    </motion.a>
                )}

                {/* Footer Version & Privacy Link */}
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 0.8 }}
                    className="mt-12 flex flex-col items-center gap-2 text-gray-500 text-xs"
                >
                    <p className="font-bold tracking-wider uppercase text-[10px] text-gray-600">v1.0.0 • SIX-7</p>
                    <a
                        href="/privacy.html"
                        className="text-gray-500 hover:text-gray-300 underline underline-offset-4 transition-colors"
                    >
                        Privacy Policy
                    </a>
                </motion.div>
            </div>

            {/* Local Dev Only: Interactive Sound Preview Modal */}
            {isDev && (
                <SoundPreviewModal
                    isOpen={showSoundPreview}
                    onClose={() => setShowSoundPreview(false)}
                />
            )}
        </div>
    );
};
