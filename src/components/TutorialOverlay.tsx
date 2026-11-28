import { motion, AnimatePresence } from 'framer-motion';

export const TUTORIAL_STORAGE_KEY = 'six7_tutorial_completed_v1';

export type WalkthroughPhase =
    | 'target-intro'      // Step 1: Spotlights TARGET circle
    | 'tap-first-pair'    // Step 2: Tap 2 glowing tiles on board
    | 'operator-and-time' // Step 3: +3s banked & operator lit
    | 'tap-combo-pair'    // Step 4: Tap 2 tiles fast for +5s combo
    | 'try-powerup'       // Step 5: Tap Hint bulb
    | 'ready';            // Step 6: Ready -> Go!

export const WALKTHROUGH_PHASES: WalkthroughPhase[] = [
    'target-intro',
    'tap-first-pair',
    'operator-and-time',
    'tap-combo-pair',
    'try-powerup',
    'ready',
];

interface TutorialOverlayProps {
    isOpen: boolean;
    onComplete: () => void;
    phase?: WalkthroughPhase;
    onNextPhase?: () => void;
    targetValue?: number;
    guidedPair?: { valA: number; valB: number; op: string } | null;
    lastSolvedOp?: string | null;
    selectedCount?: number;
}

export const TutorialOverlay = ({
    isOpen,
    onComplete,
    phase = 'target-intro',
    onNextPhase,
    targetValue = 12,
    guidedPair,
    lastSolvedOp,
    selectedCount = 0,
}: TutorialOverlayProps) => {
    if (!isOpen) return null;

    const stepIdx = WALKTHROUGH_PHASES.indexOf(phase);

    const getStepCopy = () => {
        switch (phase) {
            case 'target-intro':
                return {
                    title: `Target is ${targetValue}`,
                    subtitle: `Match any 2 tiles (+, −, ×, ÷) to make ${targetValue}.`,
                    cta: 'Next',
                    requiresBoardAction: false,
                    dockAbovePowerups: false,
                };
            case 'tap-first-pair': {
                const eq = guidedPair
                    ? `${guidedPair.valA} ${guidedPair.op} ${guidedPair.valB} = ${targetValue}`
                    : `Target ${targetValue}`;
                return {
                    title:
                        selectedCount === 0
                            ? `Tap ${guidedPair?.valA ?? 'Tile 1'} and ${guidedPair?.valB ?? 'Tile 2'}`
                            : `Now tap ${guidedPair?.valB ?? 'Tile 2'}`,
                    subtitle: `${eq} • Operators match automatically.`,
                    cta: null,
                    requiresBoardAction: true,
                    dockAbovePowerups: false,
                };
            }
            case 'operator-and-time':
                return {
                    title: `+3s Time Bonus!`,
                    subtitle: `'${lastSolvedOp || '+'}' lit up at the top & +3s added to your clock.`,
                    cta: 'Next',
                    requiresBoardAction: false,
                    dockAbovePowerups: false,
                };
            case 'tap-combo-pair': {
                const eq = guidedPair
                    ? `${guidedPair.valA} ${guidedPair.op} ${guidedPair.valB} = ${targetValue}`
                    : `Target ${targetValue}`;
                return {
                    title:
                        selectedCount === 0
                            ? `Quick! Tap ${guidedPair?.valA ?? 'Tile 1'} & ${guidedPair?.valB ?? 'Tile 2'}`
                            : `Tap ${guidedPair?.valB ?? 'Tile 2'} for Combo!`,
                    subtitle: `${eq} • Match under 3.5s for +5s Combo!`,
                    cta: null,
                    requiresBoardAction: true,
                    dockAbovePowerups: false,
                };
            }
            case 'try-powerup':
                return {
                    title: '+5s Speed Combo!',
                    subtitle: 'Stuck? Tap the glowing Hint bulb below (-3s).',
                    cta: 'Next',
                    requiresBoardAction: false,
                    dockAbovePowerups: true,
                };
            case 'ready':
            default:
                return {
                    title: 'You’re Ready!',
                    subtitle: 'Hint reveals a tile + its operator. Beat the clock!',
                    cta: 'Play',
                    requiresBoardAction: false,
                    dockAbovePowerups: false,
                };
        }
    };

    const copy = getStepCopy();

    const handlePrimaryAction = () => {
        if (phase === 'ready') {
            onComplete();
        } else if (onNextPhase) {
            onNextPhase();
        } else {
            onComplete();
        }
    };

    return (
        <AnimatePresence>
            <motion.div
                key="tutorial-overlay"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                data-testid="tutorial-overlay"
                className={`fixed inset-x-0 z-40 flex justify-center px-4 pointer-events-none select-none ${
                    copy.dockAbovePowerups ? 'bottom-36' : 'bottom-4'
                }`}
            >
                <div className="pointer-events-auto w-full max-w-sm bg-[#12131f]/95 backdrop-blur-md border border-yellow-400/50 rounded-2xl px-4 py-3 shadow-[0_8px_32px_rgba(0,0,0,0.85)] flex items-center justify-between gap-3">
                    {/* Left: Compact Title, 1-line Subtitle & Progress Dots */}
                    <div className="flex flex-col min-w-0 flex-1 text-left">
                        <div className="flex items-center gap-2 mb-0.5">
                            <span className="text-sm font-black text-white tracking-tight truncate">
                                {copy.title}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                                {WALKTHROUGH_PHASES.map((p, idx) => (
                                    <span
                                        key={p}
                                        className={`h-1.5 rounded-full transition-all ${
                                            idx === stepIdx
                                                ? 'w-3.5 bg-yellow-400'
                                                : idx < stepIdx
                                                  ? 'w-1.5 bg-yellow-400/50'
                                                  : 'w-1.5 bg-white/15'
                                        }`}
                                    />
                                ))}
                            </div>
                        </div>
                        <p className="text-[11px] text-gray-300 leading-snug truncate">
                            {copy.subtitle}
                        </p>
                    </div>

                    {/* Right: Action Pill or Skip */}
                    <div className="flex items-center gap-2 shrink-0">
                        {copy.requiresBoardAction ? (
                            <span
                                data-testid="walkthrough-action-prompt"
                                className="px-2.5 py-1 rounded-lg bg-yellow-400/15 border border-yellow-400/30 text-[11px] font-black text-yellow-400 uppercase tracking-wider"
                            >
                                {selectedCount}/2
                            </span>
                        ) : (
                            <button
                                type="button"
                                onClick={handlePrimaryAction}
                                className="px-3.5 py-1.5 bg-yellow-400 hover:bg-yellow-300 active:scale-95 text-gray-950 rounded-xl font-black text-xs tracking-wider uppercase shadow-[0_0_15px_rgba(250,204,21,0.3)] transition-all"
                            >
                                {copy.cta}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onComplete}
                            className="text-[11px] font-bold text-gray-500 hover:text-gray-300 transition-colors px-1"
                        >
                            Skip
                        </button>
                    </div>
                </div>
            </motion.div>
        </AnimatePresence>
    );
};
