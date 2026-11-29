import { motion, AnimatePresence } from 'framer-motion';

interface UltraComboOverlayProps {
    comboStreak: number | null;
}

export const UltraComboOverlay = ({ comboStreak }: UltraComboOverlayProps) => {
    if (!comboStreak) return null;

    return (
        <AnimatePresence>
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center overflow-hidden"
            >
                {/* Screen-Edge Burning Vignette Flash */}
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: [0, 0.7, 0.4] }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.4 }}
                    className="absolute inset-0 bg-[radial-gradient(circle_at_center,_transparent_30%,_rgba(245,158,11,0.35)_75%,_rgba(239,68,68,0.5)_100%)]"
                />

                {/* Central Burst Plaque */}
                <motion.div
                    initial={{ scale: 0.3, y: 50, rotate: -6 }}
                    animate={{
                        scale: [0.3, 1.15, 1],
                        y: [50, -10, 0],
                        rotate: [-6, 3, 0]
                    }}
                    exit={{ scale: 1.25, opacity: 0, filter: 'blur(10px)' }}
                    transition={{ type: 'spring', stiffness: 350, damping: 20 }}
                    className="flex flex-col items-center text-center p-6 rounded-3xl relative"
                >
                    {/* Glowing Backlight Disc */}
                    <div className="absolute -inset-8 bg-gradient-to-r from-amber-500/40 via-orange-500/50 to-red-500/40 rounded-full blur-3xl animate-pulse" />

                    {/* Flaming Lightning Badge */}
                    <motion.div
                        animate={{ rotate: [0, -10, 10, -5, 0], scale: [1, 1.2, 1] }}
                        transition={{ duration: 0.6, repeat: Infinity, repeatDelay: 0.2 }}
                        className="text-5xl mb-2 filter drop-shadow-[0_0_20px_rgba(245,158,11,0.8)]"
                    >
                        ⚡🔥⚡
                    </motion.div>

                    {/* Main Title */}
                    <h1 className="text-6xl sm:text-7xl font-black italic tracking-tighter text-transparent bg-clip-text bg-gradient-to-b from-yellow-200 via-amber-400 to-red-500 drop-shadow-[0_0_35px_rgba(245,158,11,0.9)] uppercase select-none">
                        {comboStreak}X COMBO!
                    </h1>

                    {/* Subtitle Badge */}
                    <motion.div
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: 0.15 }}
                        className="mt-3 px-5 py-1.5 rounded-full bg-red-600/80 border border-yellow-400/80 shadow-[0_0_25px_rgba(239,68,68,0.6)] backdrop-blur text-xs sm:text-sm font-black text-yellow-100 tracking-widest uppercase flex items-center gap-2"
                    >
                        <span>🔥</span>
                        <span>ON FIRE • MAXIMUM MULTIPLIER</span>
                        <span>🔥</span>
                    </motion.div>

                    {/* Time Bonus Pill */}
                    <motion.div
                        initial={{ opacity: 0, y: 15 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.25 }}
                        className="mt-2 text-yellow-300 font-extrabold text-sm tracking-wider uppercase drop-shadow-[0_0_10px_rgba(250,204,21,0.8)]"
                    >
                        +5s SPEED SURGE
                    </motion.div>
                </motion.div>
            </motion.div>
        </AnimatePresence>
    );
};
