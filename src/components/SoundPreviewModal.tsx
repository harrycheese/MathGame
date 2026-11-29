import { motion, AnimatePresence } from 'framer-motion';
import { sound } from '../utils/sound';

interface SoundPreviewModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export const SoundPreviewModal = ({ isOpen, onClose }: SoundPreviewModalProps) => {
    if (!isOpen) return null;

    const previewButtons = [
        { label: '🔘 Tile Tap', desc: 'Thick, crunchy rubber/wood pop + sub punch', action: () => sound.playTileTap() },
        { label: '➕ Addition Match', desc: 'Joyful double pop-chime with warm body', action: () => sound.playMatch('+') },
        { label: '➖ Subtraction Match', desc: 'Snappy resolved slide-and-snap', action: () => sound.playMatch('-') },
        { label: '✖️ Multiplication Match', desc: 'Explosive 4-note coin-spill cascade', action: () => sound.playMatch('×') },
        { label: '➗ Division Match', desc: 'Resonant octave power split', action: () => sound.playMatch('÷') },
        { label: '⚡ Combo 1x', desc: '3-note triumphant fanfare burst', action: () => sound.playCombo(1) },
        { label: '⚡ Combo 3x', desc: '4-note pitch-escalated fanfare', action: () => sound.playCombo(3) },
        { label: '🔥 5X ULTRA COMBO!', desc: 'Multi-octave brass ascent + fireworks blast', action: () => sound.playMegaCombo(5) },
        { label: '💥 Wrong Pair', desc: 'Dramatic 808 sub-bass drop (190Hz -> 38Hz)', action: () => sound.playWrong() },
        { label: '💡 Hint Power-Up', desc: 'Super Insight Energy Surge (Mario Star vibe)', action: () => sound.playPowerUp('hint') },
        { label: '✂️ 50/50 Slice', desc: 'Laser Split Surge + Sub Punch', action: () => sound.playPowerUp('fiftyFifty') },
        { label: '🔄 Shuffle Whirlwind', desc: 'Cyclone Spin Surge arpeggio', action: () => sound.playPowerUp('shuffle') },
        { label: '🎲 Reroll Jackpot', desc: 'Jackpot Energy Surge flourish', action: () => sound.playPowerUp('reroll') },
        { label: '⏱️ 3-2-1 Countdown', desc: 'Chunky arcade punch-tick', action: () => sound.playCountdown(3) },
        { label: '🚀 GO! Starting Blast', desc: 'Radiant chord blast with sub impact', action: () => sound.playCountdown(0) },
        { label: '🌟 Six-7 Signature Easter Egg', desc: 'Catchy 2-part title hook ("Six... SEVEN!") + 808 drop + golden shimmer', action: () => sound.playEasterEgg('meme') },
        { label: '🤖 Prime Easter Egg', desc: 'Robotic 8-bit laser sequence', action: () => sound.playEasterEgg('prime') },
        { label: '🧊 Square Easter Egg', desc: 'Geometric 4-Corner Holographic Lock', action: () => sound.playEasterEgg('square') },
        { label: '📳 Mobile Haptic Pulse', desc: 'Direct vibration motor test ([60, 40, 100] ms pattern)', action: () => sound.triggerDirectHaptic([60, 40, 100]) },
        { label: '💀 Game Over', desc: 'Melancholic descent + sub-bass landing', action: () => sound.playGameOver() },
    ];

    return (
        <AnimatePresence>
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
                onClick={onClose}
            >
                <motion.div
                    initial={{ scale: 0.92, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.92, opacity: 0 }}
                    onClick={e => e.stopPropagation()}
                    className="w-full max-w-lg bg-[#11111a] border border-white/10 rounded-3xl p-6 shadow-2xl flex flex-col max-h-[85vh] overflow-hidden"
                >
                    {/* Header */}
                    <div className="flex items-center justify-between pb-4 border-b border-white/10 mb-4">
                        <div>
                            <h2 className="text-xl font-black text-white tracking-wide flex items-center gap-2">
                                <span>⚡</span>
                                <span>Juicy &amp; Hyper-Satisfying Sound Lab</span>
                            </h2>
                            <p className="text-xs text-yellow-400 font-bold mt-0.5">
                                Crunchy pops • Dopamine rewards • 808 Sub-bass drops
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-gray-400 hover:text-white transition-all text-sm font-bold"
                        >
                            ✕
                        </button>
                    </div>

                    {/* Scrollable Sound Grid */}
                    <div className="overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                        {previewButtons.map((btn, i) => (
                            <button
                                key={i}
                                type="button"
                                onClick={() => btn.action()}
                                className="w-full p-3 bg-white/5 hover:bg-yellow-500/10 active:scale-[0.98] border border-white/5 hover:border-yellow-500/30 rounded-2xl flex items-center justify-between transition-all text-left group"
                            >
                                <div>
                                    <div className="text-sm font-black text-white group-hover:text-yellow-400 transition-colors">
                                        {btn.label}
                                    </div>
                                    <div className="text-[11px] text-gray-400 font-medium">
                                        {btn.desc}
                                    </div>
                                </div>
                                <div className="w-8 h-8 rounded-xl bg-yellow-500/10 group-hover:bg-yellow-500/20 border border-yellow-500/20 flex items-center justify-center text-yellow-400 text-xs font-bold">
                                    ▶
                                </div>
                            </button>
                        ))}
                    </div>

                    {/* Footer */}
                    <div className="pt-4 border-t border-white/10 mt-4 flex items-center justify-between">
                        <span className="text-[11px] text-gray-500">
                            0 KB • Native Saturated Physical Synthesis
                        </span>
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-5 py-2 bg-yellow-400 hover:bg-yellow-300 text-gray-950 rounded-xl text-xs font-black tracking-wider uppercase transition-all"
                        >
                            Done
                        </button>
                    </div>
                </motion.div>
            </motion.div>
        </AnimatePresence>
    );
};
