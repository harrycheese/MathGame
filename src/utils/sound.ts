/**
 * Six-7 Sound FX Engine — "Juicy & Hyper-Satisfying" Arcade Architecture
 *
 * Sonic Character:
 * - Thick, crunchy pops on tile tap (fast pitch dive + sub-bass body + soft saturation)
 * - Juicy, dopamine-releasing arcade reward chimes on match (+, −, ×, ÷)
 * - Triumphant ascending fanfare on speed combos (escalating brassy chord bursts)
 * - Dramatic 808 sub-bass drop on wrong pair
 * - Cinematic arcade power-up sweeps
 *
 * 100% native Web Audio API (0 KB download, zero latency, offline).
 */

export const SOUND_MUTED_KEY = 'six7_sound_muted_v1';

class MathSoundEngine {
    private ctx: AudioContext | null = null;
    private muted: boolean = false;
    private distortionCurve: Float32Array | null = null;

    constructor() {
        if (typeof window !== 'undefined') {
            const saved = localStorage.getItem(SOUND_MUTED_KEY);
            this.muted = saved === 'true';
        }
    }

    private getContext(): AudioContext | null {
        if (typeof window === 'undefined') return null;
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            if (AudioCtx) {
                this.ctx = new AudioCtx();
            }
        }
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
        }
        return this.ctx;
    }

    private getDistortionCurve(): Float32Array {
        if (!this.distortionCurve) {
            const n_samples = 512;
            const curve = new Float32Array(n_samples);
            const k = 15; // Soft tape saturation
            for (let i = 0; i < n_samples; ++i) {
                const x = (i * 2) / n_samples - 1;
                curve[i] = Math.tanh(k * x * 0.15);
            }
            this.distortionCurve = curve;
        }
        return this.distortionCurve;
    }

    public isMuted(): boolean {
        return this.muted;
    }

    public setMuted(muted: boolean): void {
        this.muted = muted;
        if (typeof window !== 'undefined') {
            localStorage.setItem(SOUND_MUTED_KEY, String(muted));
        }
    }

    public toggleMute(): boolean {
        this.setMuted(!this.muted);
        if (!this.muted) {
            this.playTileTap();
        }
        return this.muted;
    }

    private triggerHaptic(pattern: number | number[] = 45): void {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            try {
                // Wrap in array pattern to bypass Chromium Android bug #436751434 where single integers <= 1000ms are ignored
                // Also ensures duration is >= 35ms so Android ERM/LRA motors have physical spin-up time to actuate
                const p = Array.isArray(pattern) ? pattern : [pattern];
                navigator.vibrate(p);
            } catch {
                // Silently ignore if haptics unavailable
            }
        }
    }

    /**
     * Direct haptic trigger for testing or explicit tactile feedback
     */
    public triggerDirectHaptic(pattern: number | number[] = [60, 40, 100]): boolean {
        this.triggerHaptic(pattern);
        return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
    }

    /**
     * Thick, Crunchy Pop on Tap:
     * Combines an exponential downward frequency chirp with a punchy 70Hz sub-thump
     * and subtle harmonic saturation for a tactile, chunky, rubbery arcade pop.
     */
    public playTileTap(): void {
        this.triggerHaptic([45]);
        if (this.muted) return;
        const ctx = this.getContext();
        if (!ctx) return;

        const now = ctx.currentTime;

        // Layer 1: Crunchy pitch-dive snap (750Hz -> 65Hz)
        const snapOsc = ctx.createOscillator();
        const snapGain = ctx.createGain();
        snapOsc.type = 'triangle';
        snapOsc.frequency.setValueAtTime(820, now);
        snapOsc.frequency.exponentialRampToValueAtTime(70, now + 0.035);

        snapGain.gain.setValueAtTime(0.24, now);
        snapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);

        // Saturation shaper for extra crunch
        const shaper = ctx.createWaveShaper();
        shaper.curve = this.getDistortionCurve() as Float32Array<ArrayBuffer>;
        shaper.oversample = '2x';

        snapOsc.connect(snapGain);
        snapGain.connect(shaper);
        shaper.connect(ctx.destination);

        snapOsc.start(now);
        snapOsc.stop(now + 0.04);

        // Layer 2: Sub-bass punch (gives the tap physical weight in the hand)
        const subOsc = ctx.createOscillator();
        const subGain = ctx.createGain();
        subOsc.type = 'sine';
        subOsc.frequency.setValueAtTime(95, now);
        subOsc.frequency.exponentialRampToValueAtTime(45, now + 0.03);

        subGain.gain.setValueAtTime(0.28, now);
        subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);

        subOsc.connect(subGain);
        subGain.connect(ctx.destination);

        subOsc.start(now);
        subOsc.stop(now + 0.04);
    }

    /**
     * Juicy Arcade Chime Generator:
     * Blends a crunchy click impact with a lush, saturated harmonic reward tone.
     */
    private playJuicyTone(
        ctx: AudioContext,
        freq: number,
        startTime: number,
        duration: number = 0.35,
        gainVal: number = 0.22,
        type: OscillatorType = 'triangle'
    ): void {
        const now = startTime;

        // Fundamental warm body
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);

        // Micro-pitch rise on attack (gives the note that juicy spring/pop)
        osc.frequency.exponentialRampToValueAtTime(freq * 1.015, now + 0.012);
        osc.frequency.setValueAtTime(freq, now + 0.025);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(gainVal, now + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

        // Harmonic overtone layer (octave up bell sparkle)
        const bellOsc = ctx.createOscillator();
        const bellGain = ctx.createGain();
        bellOsc.type = 'sine';
        bellOsc.frequency.setValueAtTime(freq * 2, now);

        bellGain.gain.setValueAtTime(0.001, now);
        bellGain.gain.linearRampToValueAtTime(gainVal * 0.45, now + 0.006);
        bellGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.65);

        osc.connect(gain);
        gain.connect(ctx.destination);

        bellOsc.connect(bellGain);
        bellGain.connect(ctx.destination);

        osc.start(now);
        osc.stop(now + duration);
        bellOsc.start(now);
        bellOsc.stop(now + duration * 0.7);
    }

    /**
     * Juicy Arcade Match Rewards (+3s):
     * - + (Addition): Joyful, buoyant double pop-chime (F5 -> C6)
     * - − (Subtraction): Crisp resolved slide (A5 -> F5)
     * - × (Multiplication): Explosive coin-cascade triad (F5 -> A5 -> C6 -> F6)
     * - ÷ (Division): Resonant octave split blast (C5 + G5 + C6)
     */
    public playMatch(operator: string = '+'): void {
        this.triggerHaptic([45, 40, 50]);
        if (this.muted) return;
        const ctx = this.getContext();
        if (!ctx) return;

        const now = ctx.currentTime;

        // Crunch impact first
        this.playTileTap();

        switch (operator) {
            case '×':
                // Explosive coin-spill cascade: rapid 4-note ascending arcade jackpot
                this.playJuicyTone(ctx, 698.46, now + 0.02, 0.28, 0.20); // F5
                this.playJuicyTone(ctx, 880.00, now + 0.06, 0.32, 0.22); // A5
                this.playJuicyTone(ctx, 1046.50, now + 0.10, 0.38, 0.24); // C6
                this.playJuicyTone(ctx, 1396.91, now + 0.15, 0.55, 0.28); // F6
                break;
            case '÷':
                // Power harmonic split: C5 fundamental + full chord bloom
                this.playJuicyTone(ctx, 523.25, now + 0.02, 0.45, 0.25); // C5
                this.playJuicyTone(ctx, 783.99, now + 0.05, 0.45, 0.22); // G5
                this.playJuicyTone(ctx, 1046.50, now + 0.08, 0.55, 0.24); // C6
                break;
            case '-':
            case '−':
                // Snappy resolved drop: A5 -> F5
                this.playJuicyTone(ctx, 880.00, now + 0.02, 0.25, 0.22);
                this.playJuicyTone(ctx, 698.46, now + 0.07, 0.45, 0.26);
                break;
            case '+':
            default:
                // Joyful ascending fifth: F5 -> C6 with punchy body
                this.playJuicyTone(ctx, 698.46, now + 0.02, 0.28, 0.23);
                this.playJuicyTone(ctx, 1046.50, now + 0.07, 0.48, 0.26);
                break;
        }
    }

    /**
     * Ascending Triumphant Fanfare on Speed Combos (+5s):
     * Rich, energetic, euphoric pentatonic brass/bell fanfare.
     * Escalates dramatically in both pitch and note count as the streak increases!
     */
    public playCombo(streak: number = 1): void {
        this.triggerHaptic([35, 30, 45, 30, 60]);
        if (this.muted) return;
        const ctx = this.getContext();
        if (!ctx) return;

        const now = ctx.currentTime;

        // Base frequency scales upward with combo level
        const pitchStep = 1 + Math.min(streak, 6) * 0.10;
        const root = 523.25 * pitchStep; // Scaled C5

        // Triumphant Fanfare intervals: Root -> Major 3rd -> 5th -> Octave -> High 3rd
        const fanfareRatios = [1.0, 1.25, 1.5, 2.0, 2.5];
        const notesToPlay = Math.min(3 + Math.floor(streak / 2), 5); // 3 to 5 notes

        for (let i = 0; i < notesToPlay; i++) {
            const freq = root * fanfareRatios[i];
            const start = now + i * 0.045;
            const duration = 0.35 + i * 0.05;
            const vol = 0.20 + (i * 0.03);
            this.playJuicyTone(ctx, freq, start, duration, vol, 'triangle');
        }
    }

    /**
     * 5X ULTRA COMBO Mega Fanfare:
     * Escalated celebratory arcade explosion with sub-bass impact,
     * multi-octave brass ascent, and shimmering fireworks overtones.
     */
    public playMegaCombo(_streak: number = 5): void {
        this.triggerHaptic([50, 30, 50, 30, 100]);
        if (this.muted) return;
        const ctx = this.getContext();
        if (!ctx) return;

        const now = ctx.currentTime;

        // Sub-bass impact slam
        const subOsc = ctx.createOscillator();
        const subGain = ctx.createGain();
        subOsc.type = 'sine';
        subOsc.frequency.setValueAtTime(140, now);
        subOsc.frequency.exponentialRampToValueAtTime(45, now + 0.35);
        subGain.gain.setValueAtTime(0.35, now);
        subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.40);
        subOsc.connect(subGain);
        subGain.connect(ctx.destination);
        subOsc.start(now);
        subOsc.stop(now + 0.42);

        // Escalating multi-octave triumphant brass arpeggio: C5 -> E5 -> G5 -> C6 -> E6 -> G6!
        const notes = [523.25, 659.25, 783.99, 1046.50, 1318.51, 1567.98];
        notes.forEach((freq, idx) => {
            const start = now + idx * 0.055;
            const isFinal = idx >= notes.length - 2;
            const duration = isFinal ? 0.70 : 0.30;
            const vol = 0.22 + idx * 0.02;
            this.playJuicyTone(ctx, freq, start, duration, vol, 'triangle');
        });

        // High shimmer fireworks sparkle
        [1760, 2093, 2637].forEach((freq, idx) => {
            const start = now + 0.35 + idx * 0.06;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, start);
            gain.gain.setValueAtTime(0.16, start);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(start);
            osc.stop(start + 0.36);
        });
    }

    /**
     * Dramatic 808 Sub-Bass Drop on Error:
     * A deep, weighty downward pitch-dive (190Hz -> 38Hz) with saturated sub rumble.
     * Conveys high stakes and immediate feedback without a grating electronic buzzer.
     */
    public playWrong(): void {
        this.triggerHaptic([70, 40, 80]);
        if (this.muted) return;
        const ctx = this.getContext();
        if (!ctx) return;

        const now = ctx.currentTime;

        // Layer 1: Dramatic 808 pitch dive (190Hz -> 38Hz)
        const bassOsc = ctx.createOscillator();
        const bassGain = ctx.createGain();
        bassOsc.type = 'sawtooth';
        bassOsc.frequency.setValueAtTime(190, now);
        bassOsc.frequency.exponentialRampToValueAtTime(38, now + 0.32);

        // Low-pass filter to keep it heavy and warm, eliminating harsh screech
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(450, now);
        filter.frequency.exponentialRampToValueAtTime(120, now + 0.32);

        bassGain.gain.setValueAtTime(0.01, now);
        bassGain.gain.linearRampToValueAtTime(0.30, now + 0.015);
        bassGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

        bassOsc.connect(filter);
        filter.connect(bassGain);
        bassGain.connect(ctx.destination);

        bassOsc.start(now);
        bassOsc.stop(now + 0.38);

        // Layer 2: Sub-rumble weight (70Hz -> 30Hz)
        const subOsc = ctx.createOscillator();
        const subGain = ctx.createGain();
        subOsc.type = 'sine';
        subOsc.frequency.setValueAtTime(75, now);
        subOsc.frequency.exponentialRampToValueAtTime(32, now + 0.30);

        subGain.gain.setValueAtTime(0.35, now);
        subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

        subOsc.connect(subGain);
        subGain.connect(ctx.destination);

        subOsc.start(now);
        subOsc.stop(now + 0.36);
    }

    /**
     * Power-Up Energy Surges:
     * Designed to deliver an invigorating burst of energy (like a Mario power-up or star surge):
     * - Hint: "Super Insight Surge" — Rapid ascending 4-note sparkle surge into a radiant crown chime
     * - 50/50: "Laser Split Surge" — Energetic charge-up into an electric laser slice + sub punch
     * - Shuffle: "Cyclone Spin Surge" — Accelerating spiraling whirlwind arpeggio
     * - Reroll: "Jackpot Surge" — Rapid mechanical tumbler surge into a bright jackpot flourish
     */
    public playPowerUp(type: 'hint' | 'shuffle' | 'fiftyFifty' | 'reroll'): void {
        this.triggerHaptic([40, 30, 55]);
        if (this.muted) return;
        const ctx = this.getContext();
        if (!ctx) return;

        const now = ctx.currentTime;

        switch (type) {
            case 'hint': {
                // "Super Insight Surge" — Uplifting 4-note ascending power surge into a golden chime (C5 -> E5 -> G5 -> C6)
                const notes = [523.25, 659.25, 783.99, 1046.50];
                notes.forEach((freq, idx) => {
                    const t = now + idx * 0.045;
                    const duration = idx === 3 ? 0.55 : 0.22;
                    const vol = 0.20 + idx * 0.03;
                    this.playJuicyTone(ctx, freq, t, duration, vol, 'triangle');
                });

                // Shimmering apex bell sparkle
                const sparkle = ctx.createOscillator();
                const sparkleGain = ctx.createGain();
                sparkle.type = 'sine';
                sparkle.frequency.setValueAtTime(2093.00, now + 0.16); // C7
                sparkleGain.gain.setValueAtTime(0.18, now + 0.16);
                sparkleGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.50);
                sparkle.connect(sparkleGain);
                sparkleGain.connect(ctx.destination);
                sparkle.start(now + 0.16);
                sparkle.stop(now + 0.52);
                break;
            }
            case 'fiftyFifty': {
                // "Laser Split Surge" — Energy charge rising into a razor-sharp electric slice with sub thump
                const chargeOsc = ctx.createOscillator();
                const chargeGain = ctx.createGain();
                chargeOsc.type = 'sawtooth';
                chargeOsc.frequency.setValueAtTime(350, now);
                chargeOsc.frequency.exponentialRampToValueAtTime(1400, now + 0.12);

                chargeGain.gain.setValueAtTime(0.01, now);
                chargeGain.gain.linearRampToValueAtTime(0.24, now + 0.10);
                chargeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

                chargeOsc.connect(chargeGain);
                chargeGain.connect(ctx.destination);
                chargeOsc.start(now);
                chargeOsc.stop(now + 0.15);

                // High razor impact + resolution chime
                this.playJuicyTone(ctx, 1174.66, now + 0.10, 0.40, 0.26, 'triangle'); // D6
                this.playJuicyTone(ctx, 1760.00, now + 0.14, 0.45, 0.22, 'sine'); // A6

                // Sub punch on slice
                const sub = ctx.createOscillator();
                const subG = ctx.createGain();
                sub.type = 'sine';
                sub.frequency.setValueAtTime(120, now + 0.10);
                sub.frequency.exponentialRampToValueAtTime(45, now + 0.25);
                subG.gain.setValueAtTime(0.28, now + 0.10);
                subG.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
                sub.connect(subG);
                subG.connect(ctx.destination);
                sub.start(now + 0.10);
                sub.stop(now + 0.30);
                break;
            }
            case 'shuffle': {
                // "Cyclone Spin Surge" — Rapid accelerating whirlwind arpeggio (D5 -> F#5 -> A5 -> D6 -> F#6)
                const spinNotes = [587.33, 739.99, 880.00, 1174.66, 1479.98];
                spinNotes.forEach((freq, idx) => {
                    const t = now + idx * 0.038;
                    const duration = idx === 4 ? 0.48 : 0.18;
                    const vol = 0.18 + idx * 0.02;
                    this.playJuicyTone(ctx, freq, t, duration, vol, 'triangle');
                });
                break;
            }
            case 'reroll': {
                // "Jackpot Surge" — Rapid mechanical dice chatter accelerating into a radiant 3-note jackpot chime (E5 -> G#5 -> B5 -> E6)
                [300, 380, 480].forEach((f, i) => {
                    const t = now + i * 0.03;
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'triangle';
                    osc.frequency.setValueAtTime(f, t);
                    gain.gain.setValueAtTime(0.20, t);
                    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(t);
                    osc.stop(t + 0.04);
                });

                // Rising jackpot chime bloom
                const jackpotNotes = [659.25, 830.61, 987.77, 1318.51];
                jackpotNotes.forEach((freq, idx) => {
                    const t = now + 0.09 + idx * 0.045;
                    const duration = idx === 3 ? 0.50 : 0.24;
                    this.playJuicyTone(ctx, freq, t, duration, 0.24, 'triangle');
                });
                break;
            }
        }
    }

    /**
     * 3-2-1 Countdown & GO:
     * 3, 2, 1: Chunky woodblock/arcade punch-tick
     * GO!: Deep sub-impact into a glorious starting chord blast!
     */
    public playCountdown(count: number): void {
        if (count > 0) {
            this.triggerHaptic([35]);
        } else {
            this.triggerHaptic([50, 35, 90]);
        }

        if (this.muted) return;
        const ctx = this.getContext();
        if (!ctx) return;

        const now = ctx.currentTime;

        if (count > 0) {
            // Chunky arcade punch-tick
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(650, now);
            osc.frequency.exponentialRampToValueAtTime(200, now + 0.05);
            gain.gain.setValueAtTime(0.22, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.07);
        } else {
            // GO! Radiant starting chord blast with sub-bass drop
            this.playJuicyTone(ctx, 440.00, now, 0.65, 0.25); // A4
            this.playJuicyTone(ctx, 659.25, now + 0.02, 0.65, 0.25); // E5
            this.playJuicyTone(ctx, 880.00, now + 0.04, 0.75, 0.28); // A5
        }
    }

    /**
     * Easter Egg Fanfare:
     * - Prime: Robotic 8-bit arcade arpeggio
     * - Square: Full stereo harmonic chord blast
     * - 6 & 7: "Six-7 Anthem" Catchy 2-Part Title Hook ("Six... SEVEN!") + 808 sub-bass drop + "Lucky 7" dominant 7th power chord + firework sparkles
     */
    public playEasterEgg(type: 'meme' | 'square' | 'prime'): void {
        if (type === 'prime') {
            this.triggerHaptic([35, 25, 35, 25, 35]);
        } else if (type === 'square') {
            this.triggerHaptic([35, 30, 35, 30, 70]);
        } else {
            this.triggerHaptic([25, 30, 25, 30, 25, 30, 45, 140]);
        }

        if (this.muted) return;
        const ctx = this.getContext();
        if (!ctx) return;

        const now = ctx.currentTime;

        if (type === 'prime') {
            // Robotic 8-bit laser sequence
            [523.25, 659.25, 783.99, 1046.50, 1318.51].forEach((freq, idx) => {
                const t = now + idx * 0.045;
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'square';
                osc.frequency.setValueAtTime(freq, t);
                gain.gain.setValueAtTime(0.14, t);
                gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(t);
                osc.stop(t + 0.055);
            });
        } else if (type === 'square') {
            this.triggerHaptic([20, 20, 20, 20, 45]);
            // "Geometric 4-Corner Holographic Lock" (completely distinct from GO start chord)
            // 4 fast geometric laser pings around the 4 corners of the square:
            const cornerFreqs = [329.63, 493.88, 659.25, 987.77]; // E4 -> B4 -> E5 -> B5
            cornerFreqs.forEach((freq, idx) => {
                const t = now + idx * 0.035;
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(freq, t);
                gain.gain.setValueAtTime(0.20, t);
                gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(t);
                osc.stop(t + 0.045);
            });

            // Resonant holographic square lock-in chord
            this.playJuicyTone(ctx, 587.33, now + 0.14, 0.55, 0.25, 'triangle'); // D5
            this.playJuicyTone(ctx, 1174.66, now + 0.16, 0.60, 0.22, 'sine'); // D6
        } else {
            // "Six-7 Anthem" — Catchy 2-Part Title Hook:
            // Part 1: "Siiiiix..." — 6 playful syncopated bounce notes with funky vocal pitch scoop
            // Part 2: "...SEVENNN!" — Big 808 sub-bass drop + "Lucky 7" dominant 7th power chord + golden firework shimmer!

            // Funky vocal talk-box scoop ("Siiiiix...")
            const vocalOsc = ctx.createOscillator();
            const vocalGain = ctx.createGain();
            const vocalFilter = ctx.createBiquadFilter();
            vocalOsc.type = 'sawtooth';
            vocalFilter.type = 'bandpass';
            vocalFilter.Q.setValueAtTime(3.5, now);
            vocalFilter.frequency.setValueAtTime(350, now);
            vocalFilter.frequency.exponentialRampToValueAtTime(750, now + 0.28);

            vocalOsc.frequency.setValueAtTime(293.66, now); // D4
            vocalOsc.frequency.exponentialRampToValueAtTime(587.33, now + 0.28); // D5 scoop
            vocalGain.gain.setValueAtTime(0.001, now);
            vocalGain.gain.linearRampToValueAtTime(0.18, now + 0.04);
            vocalGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.30);

            vocalOsc.connect(vocalFilter);
            vocalFilter.connect(vocalGain);
            vocalGain.connect(ctx.destination);
            vocalOsc.start(now);
            vocalOsc.stop(now + 0.32);

            // 6 energetic syncopated bounce notes (The "Six" phrase)
            const sixNotes = [392.00, 440.00, 523.25, 587.33, 659.25, 783.99]; // G4 -> A4 -> C5 -> D5 -> E5 -> G5
            sixNotes.forEach((freq, idx) => {
                const t = now + idx * 0.045;
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(freq, t);
                osc.frequency.exponentialRampToValueAtTime(freq * 1.04, t + 0.015); // springy pop
                gain.gain.setValueAtTime(0.20, t);
                gain.gain.exponentialRampToValueAtTime(0.001, t + 0.042);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(t);
                osc.stop(t + 0.045);
            });

            // Suspense breath at ~0.30s ... then THE DROP at now + 0.34s!
            const dropTime = now + 0.34;

            // 808 Sub-Bass Impact Boom ("SEVEN!")
            const sub = ctx.createOscillator();
            const subGain = ctx.createGain();
            sub.type = 'sine';
            sub.frequency.setValueAtTime(115, dropTime);
            sub.frequency.exponentialRampToValueAtTime(42, dropTime + 0.38);
            subGain.gain.setValueAtTime(0.38, dropTime);
            subGain.gain.exponentialRampToValueAtTime(0.0001, dropTime + 0.45);
            sub.connect(subGain);
            subGain.connect(ctx.destination);
            sub.start(dropTime);
            sub.stop(dropTime + 0.48);

            // "Lucky 7" Dominant 7th Chord Blast (G5 + B5 + D6 + F6)
            const chord = [783.99, 987.77, 1174.66, 1396.91];
            chord.forEach((freq, i) => {
                this.playJuicyTone(ctx, freq, dropTime + i * 0.012, 0.65, 0.22, 'triangle');
            });

            // High fireworks golden confetti shimmer
            const sparkles = [1760.00, 2093.00, 2489.02, 2793.83, 3135.96];
            sparkles.forEach((freq, idx) => {
                const t = dropTime + 0.08 + idx * 0.032;
                const sOsc = ctx.createOscillator();
                const sGain = ctx.createGain();
                sOsc.type = 'sine';
                sOsc.frequency.setValueAtTime(freq, t);
                sGain.gain.setValueAtTime(0.001, t);
                sGain.gain.linearRampToValueAtTime(0.12, t + 0.005);
                sGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
                sOsc.connect(sGain);
                sGain.connect(ctx.destination);
                sOsc.start(t);
                sOsc.stop(t + 0.08);
            });
        }
    }

    /**
     * Game Over: Dramatic melancholic resolution with sub-bass drop
     */
    public playGameOver(): void {
        this.triggerHaptic([60, 50, 90]);
        if (this.muted) return;
        const ctx = this.getContext();
        if (!ctx) return;

        const now = ctx.currentTime;

        // Melodic step descent
        [659.25, 587.33, 523.25, 440.00].forEach((freq, idx) => {
            this.playJuicyTone(ctx, freq, now + idx * 0.13, 0.50, 0.22);
        });

        // Sub bass landing
        const sub = ctx.createOscillator();
        const subGain = ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(90, now + 0.45);
        sub.frequency.exponentialRampToValueAtTime(35, now + 0.9);
        subGain.gain.setValueAtTime(0.32, now + 0.45);
        subGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.0);
        sub.connect(subGain);
        subGain.connect(ctx.destination);
        sub.start(now + 0.45);
        sub.stop(now + 1.05);
    }
}

export const sound = new MathSoundEngine();
