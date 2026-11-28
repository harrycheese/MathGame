import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

export interface HowToPlayModalProps {
    isOpen: boolean;
    onClose: () => void;
}

interface TutorialStep {
    badge: string;
    title: string;
    subtitle: string;
    description: string;
    highlightZone: 'rings' | 'standard-match' | 'combo-match' | 'hud' | 'powerups';
}

const TUTORIAL_STEPS: TutorialStep[] = [
    {
        badge: 'STEP 1 OF 5 • THE GOAL',
        title: 'BEAT THE 60s CLOCK',
        subtitle: 'Tap Any 2 Tiles to Hit the Target',
        description:
            'Look at the TARGET number, then tap ANY TWO tiles on the board that combine using +, −, ×, or ÷ to equal it. No need to press an operator button—Six-7 auto-detects your math equation!',
        highlightZone: 'rings',
    },
    {
        badge: 'STEP 2 OF 5 • STANDARD MATCH',
        title: 'EARN +3s TIME BONUS',
        subtitle: 'Every Solved Equation Banks Time',
        description:
            'Each valid pair you match adds +3 seconds to your countdown clock and awards base score points. Keep matching pairs so your timer never hits zero!',
        highlightZone: 'standard-match',
    },
    {
        badge: 'STEP 3 OF 5 • SPEED COMBOS',
        title: 'CHAIN +5s SPEED COMBOS',
        subtitle: 'Match Under 3.5 Seconds for Massive Boosts',
        description:
            'Solve your next match within 3.5 seconds of your last match to ignite a SPEED COMBO! Your time reward upgrades from +3s to +5s AND your score multiplier climbs (1.1x → 1.2x → 1.5x+).',
        highlightZone: 'combo-match',
    },
    {
        badge: 'STEP 4 OF 5 • SCORING & BONUSES',
        title: 'OPERATOR MASTERY & SECRETS',
        subtitle: 'Multiply, Divide & Unlock 6-7 Easter Eggs',
        description:
            'Multiplication (×) creates a 2x score boost and Division (÷) gives a 3x boost! Plus, keep an eye out for hidden bonus celebrations when you match 6 & 7, Perfect Squares, or Primes.',
        highlightZone: 'hud',
    },
    {
        badge: 'STEP 5 OF 5 • 4 POWER-UPS',
        title: 'TACTICAL POWER-UPS',
        subtitle: 'Stuck on a Target? Use Your Dock (-3s each)',
        description:
            'Use Remix to shuffle the grid, Smart Hint to highlight a winning tile + its operator bubble (+, −, ×, ÷), 50/50 Gravity to clear half the board once per game, or Reroll for a fresh Target!',
        highlightZone: 'powerups',
    },
];

export const HowToPlayModal = ({ isOpen, onClose }: HowToPlayModalProps) => {
    const [stepIndex, setStepIndex] = useState(0);

    if (!isOpen) return null;

    const step = TUTORIAL_STEPS[stepIndex];
    const isLastStep = stepIndex === TUTORIAL_STEPS.length - 1;

    const handleNext = () => {
        if (isLastStep) {
            setStepIndex(0);
            onClose();
        } else {
            setStepIndex((prev) => prev + 1);
        }
    };

    const handleBack = () => {
        setStepIndex((prev) => Math.max(0, prev - 1));
    };

    const handleClose = () => {
        setStepIndex(0);
        onClose();
    };

    return (
        <AnimatePresence>
            <motion.div
                key="how-to-play-modal-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                data-testid="how-to-play-modal"
                className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 select-none"
            >
                <motion.div
                    key={stepIndex}
                    initial={{ scale: 0.92, opacity: 0, y: 12 }}
                    animate={{ scale: 1, opacity: 1, y: 0 }}
                    exit={{ scale: 0.92, opacity: 0, y: -12 }}
                    transition={{ duration: 0.2 }}
                    className="w-full max-w-sm bg-[#12131f] border border-white/15 rounded-3xl p-6 shadow-[0_0_50px_rgba(250,204,21,0.2)] flex flex-col items-center text-center relative overflow-hidden"
                >
                    {/* Top ambient glow */}
                    <div className="absolute -top-16 left-1/2 -translate-x-1/2 w-64 h-32 bg-gradient-to-b from-yellow-500/20 via-blue-500/10 to-transparent blur-2xl pointer-events-none" />

                    {/* Top Row: Step Badge & Close */}
                    <div className="w-full flex items-center justify-between mb-4 relative z-10">
                        <span className="px-3 py-1 rounded-full bg-yellow-400/15 border border-yellow-400/30 text-[10px] font-black tracking-widest text-yellow-300 uppercase">
                            {step.badge}
                        </span>
                        <button
                            onClick={handleClose}
                            aria-label="Close How to Play"
                            className="text-xs font-bold text-gray-400 hover:text-white transition-colors px-2 py-1"
                        >
                            Skip
                        </button>
                    </div>

                    {/* Interactive Visual Demo Box */}
                    <div className="w-full bg-[#0a0a0f] border border-white/10 rounded-2xl p-4 mb-5 relative overflow-hidden min-h-[168px] flex flex-col items-center justify-center">
                        {step.highlightZone === 'rings' && (
                            <div className="flex flex-col items-center gap-3 w-full">
                                <div className="flex items-center justify-center gap-5">
                                    <div className="w-20 h-20 rounded-full bg-[#12131f] border-2 border-indigo-400/60 shadow-[0_0_20px_rgba(99,102,241,0.3)] flex flex-col items-center justify-center">
                                        <span className="text-[9px] text-gray-400 font-bold tracking-widest">TARGET</span>
                                        <span className="text-2xl font-black text-white italic">12</span>
                                    </div>
                                    <div className="w-20 h-20 rounded-full bg-[#12131f] border-4 border-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.3)] flex flex-col items-center justify-center">
                                        <span className="text-[9px] text-gray-400 font-bold tracking-widest">TIME</span>
                                        <span className="text-xl font-black text-emerald-400 italic">1:00</span>
                                    </div>
                                </div>
                                <span className="text-[11px] font-bold text-yellow-400 bg-yellow-400/10 border border-yellow-400/20 px-3 py-1 rounded-full">
                                    Auto-detects + , − , × , or ÷
                                </span>
                            </div>
                        )}

                        {step.highlightZone === 'standard-match' && (
                            <div className="flex flex-col items-center gap-3 w-full">
                                <div className="flex items-center justify-center gap-3">
                                    <div className="w-14 h-14 rounded-xl bg-blue-600/30 border-2 border-blue-400 text-white font-black text-2xl flex items-center justify-center shadow-[0_0_15px_rgba(59,130,246,0.5)]">
                                        8
                                    </div>
                                    <span className="text-lg font-black text-gray-400">+</span>
                                    <div className="w-14 h-14 rounded-xl bg-blue-600/30 border-2 border-blue-400 text-white font-black text-2xl flex items-center justify-center shadow-[0_0_15px_rgba(59,130,246,0.5)]">
                                        4
                                    </div>
                                    <span className="text-lg font-black text-gray-400">=</span>
                                    <div className="px-3 py-2 rounded-xl bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 font-black text-xl">
                                        12
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-black text-xs shadow-[0_0_15px_rgba(16,185,129,0.25)]">
                                    <span>⏱️ Standard Match:</span>
                                    <span className="text-emerald-400 text-sm font-black">+3s Time Bonus</span>
                                </div>
                            </div>
                        )}

                        {step.highlightZone === 'combo-match' && (
                            <div className="flex flex-col items-center gap-3 w-full">
                                <div className="flex items-center justify-center gap-2">
                                    <div className="w-12 h-12 rounded-xl bg-amber-500/30 border-2 border-amber-400 text-white font-black text-xl flex items-center justify-center shadow-[0_0_15px_rgba(251,191,36,0.5)]">
                                        6
                                    </div>
                                    <span className="text-base font-black text-amber-400">×</span>
                                    <div className="w-12 h-12 rounded-xl bg-amber-500/30 border-2 border-amber-400 text-white font-black text-xl flex items-center justify-center shadow-[0_0_15px_rgba(251,191,36,0.5)]">
                                        7
                                    </div>
                                    <span className="text-base font-black text-gray-400">=</span>
                                    <div className="px-2.5 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 font-black text-lg">
                                        42
                                    </div>
                                </div>
                                <div className="flex flex-col items-center gap-1">
                                    <div className="px-3.5 py-1 rounded-full bg-gradient-to-r from-amber-500/30 to-emerald-500/30 border border-amber-400/50 text-amber-300 font-black text-xs">
                                        🔥 Solved in &lt; 3.5s → +5s SPEED COMBO!
                                    </div>
                                    <span className="text-[11px] text-emerald-300 font-bold">
                                        +3s (Normal) vs +5s &amp; Scaling Multipliers
                                    </span>
                                </div>
                            </div>
                        )}

                        {step.highlightZone === 'hud' && (
                            <div className="flex flex-col items-center gap-3 w-full">
                                <div className="grid grid-cols-4 gap-2 w-full">
                                    <div className="bg-[#12131f] border border-white/10 rounded-xl p-2 flex flex-col items-center">
                                        <span className="text-base font-black text-emerald-400">+</span>
                                        <span className="text-[10px] text-gray-400 font-bold">1.0x</span>
                                    </div>
                                    <div className="bg-[#12131f] border border-white/10 rounded-xl p-2 flex flex-col items-center">
                                        <span className="text-base font-black text-blue-400">−</span>
                                        <span className="text-[10px] text-gray-400 font-bold">1.2x</span>
                                    </div>
                                    <div className="bg-[#12131f] border border-purple-500/40 rounded-xl p-2 flex flex-col items-center">
                                        <span className="text-base font-black text-purple-400">×</span>
                                        <span className="text-[10px] text-purple-300 font-bold">2.0x</span>
                                    </div>
                                    <div className="bg-[#12131f] border border-amber-500/40 rounded-xl p-2 flex flex-col items-center">
                                        <span className="text-base font-black text-amber-400">÷</span>
                                        <span className="text-[10px] text-amber-300 font-bold">3.0x</span>
                                    </div>
                                </div>
                                <div className="px-3 py-1 rounded-full bg-yellow-500/15 border border-yellow-400/30 text-yellow-300 text-[11px] font-bold">
                                    ⚡ Match 6 &amp; 7 for a Secret Bonus!
                                </div>
                            </div>
                        )}

                        {step.highlightZone === 'powerups' && (
                            <div className="grid grid-cols-2 gap-2.5 w-full text-left">
                                <div className="bg-[#12131f] border border-blue-500/30 rounded-xl p-2.5 flex items-center gap-2.5">
                                    <span className="text-lg">🔄</span>
                                    <div>
                                        <div className="text-xs font-black text-blue-300">Remix (-3s)</div>
                                        <div className="text-[10px] text-gray-400">Shuffle all tiles</div>
                                    </div>
                                </div>
                                <div className="bg-[#12131f] border border-amber-500/30 rounded-xl p-2.5 flex items-center gap-2.5">
                                    <span className="text-lg">💡</span>
                                    <div>
                                        <div className="text-xs font-black text-amber-300">Hint (-3s)</div>
                                        <div className="text-[10px] text-gray-400">Shows tile + op</div>
                                    </div>
                                </div>
                                <div className="bg-[#12131f] border border-violet-500/30 rounded-xl p-2.5 flex items-center gap-2.5">
                                    <span className="text-lg">✂️</span>
                                    <div>
                                        <div className="text-xs font-black text-violet-300">50/50 (-3s)</div>
                                        <div className="text-[10px] text-gray-400">Halve board 1×</div>
                                    </div>
                                </div>
                                <div className="bg-[#12131f] border border-rose-500/30 rounded-xl p-2.5 flex items-center gap-2.5">
                                    <span className="text-lg">🎲</span>
                                    <div>
                                        <div className="text-xs font-black text-rose-300">Reroll (-3s)</div>
                                        <div className="text-[10px] text-gray-400">New Target #</div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Title & Description */}
                    <h2 className="text-2xl font-black text-white italic tracking-tight mb-1">
                        {step.title}
                    </h2>
                    <p className="text-xs font-bold text-yellow-400 uppercase tracking-wider mb-3">
                        {step.subtitle}
                    </p>
                    <p className="text-xs text-gray-300 leading-relaxed mb-6">
                        {step.description}
                    </p>

                    {/* Progress Dots */}
                    <div className="flex items-center justify-center gap-2 mb-5">
                        {TUTORIAL_STEPS.map((_, idx) => (
                            <button
                                key={idx}
                                onClick={() => setStepIndex(idx)}
                                aria-label={`Go to step ${idx + 1}`}
                                className={`h-2 rounded-full transition-all ${
                                    idx === stepIndex
                                        ? 'w-6 bg-yellow-400'
                                        : 'w-2 bg-white/20 hover:bg-white/40'
                                }`}
                            />
                        ))}
                    </div>

                    {/* Navigation Buttons */}
                    <div className="flex items-center gap-3 w-full">
                        {stepIndex > 0 && (
                            <button
                                onClick={handleBack}
                                className="py-3.5 px-5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-2xl font-bold text-sm text-gray-300 transition-colors"
                            >
                                Back
                            </button>
                        )}
                        <button
                            onClick={handleNext}
                            className="flex-1 py-3.5 bg-yellow-400 hover:bg-yellow-300 active:scale-95 text-gray-950 rounded-2xl font-black text-sm tracking-wider uppercase shadow-[0_0_25px_rgba(250,204,21,0.3)] transition-all"
                        >
                            {isLastStep ? "Got It — Let's Play!" : 'Next'}
                        </button>
                    </div>
                </motion.div>
            </motion.div>
        </AnimatePresence>
    );
};
