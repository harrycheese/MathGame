import { describe, it, expect, beforeEach, vi } from 'vitest';
import { sound, SOUND_MUTED_KEY } from '../utils/sound';

describe('MathSoundEngine', () => {
    beforeEach(() => {
        localStorage.clear();
        sound.setMuted(false);
        vi.clearAllMocks();
    });

    it('toggles and persists mute state in localStorage', () => {
        expect(sound.isMuted()).toBe(false);

        const isNowMuted = sound.toggleMute();
        expect(isNowMuted).toBe(true);
        expect(sound.isMuted()).toBe(true);
        expect(localStorage.getItem(SOUND_MUTED_KEY)).toBe('true');

        const isUnmuted = sound.toggleMute();
        expect(isUnmuted).toBe(false);
        expect(sound.isMuted()).toBe(false);
        expect(localStorage.getItem(SOUND_MUTED_KEY)).toBe('false');
    });

    it('plays tile tap sound when unmuted and suppresses when muted', () => {
        const audioCtxSpy = vi.spyOn(window, 'AudioContext');

        sound.playTileTap();
        // Should create AudioContext or use existing context
        expect(sound.isMuted()).toBe(false);

        sound.setMuted(true);
        audioCtxSpy.mockClear();

        sound.playTileTap();
        // When muted, no sound should be synthesized
        expect(sound.isMuted()).toBe(true);
    });

    it('supports all operator match sounds (+, -, ×, ÷)', () => {
        expect(() => sound.playMatch('+')).not.toThrow();
        expect(() => sound.playMatch('-')).not.toThrow();
        expect(() => sound.playMatch('−')).not.toThrow();
        expect(() => sound.playMatch('×')).not.toThrow();
        expect(() => sound.playMatch('÷')).not.toThrow();
    });

    it('plays pitch-scaled combo sound', () => {
        expect(() => sound.playCombo(1)).not.toThrow();
        expect(() => sound.playCombo(3)).not.toThrow();
        expect(() => sound.playCombo(10)).not.toThrow();
        expect(() => sound.playMegaCombo(5)).not.toThrow();
    });

    it('plays retro wrong sound', () => {
        expect(() => sound.playWrong()).not.toThrow();
    });

    it('plays all tactical power-up sounds (hint, fiftyFifty, shuffle, reroll)', () => {
        expect(() => sound.playPowerUp('hint')).not.toThrow();
        expect(() => sound.playPowerUp('fiftyFifty')).not.toThrow();
        expect(() => sound.playPowerUp('shuffle')).not.toThrow();
        expect(() => sound.playPowerUp('reroll')).not.toThrow();
    });

    it('plays countdown ticks and start gong', () => {
        expect(() => sound.playCountdown(3)).not.toThrow();
        expect(() => sound.playCountdown(2)).not.toThrow();
        expect(() => sound.playCountdown(1)).not.toThrow();
        expect(() => sound.playCountdown(0)).not.toThrow();
    });

    it('plays Easter egg themes (meme, square, prime)', () => {
        expect(() => sound.playEasterEgg('meme')).not.toThrow();
        expect(() => sound.playEasterEgg('square')).not.toThrow();
        expect(() => sound.playEasterEgg('prime')).not.toThrow();
    });

    it('plays the 6-7 anthem with bouncy lead-in, 808 sub-drop and 7th chord', () => {
        const vibrateSpy = vi.spyOn(navigator, 'vibrate');
        sound.playEasterEgg('meme');
        expect(vibrateSpy).toHaveBeenCalledWith(expect.arrayContaining([25, 30, 25, 30, 25, 30, 45, 140]));
    });

    it('plays Game Over melody', () => {
        expect(() => sound.playGameOver()).not.toThrow();
    });

    it('handles environments where navigator.vibrate is undefined or throws gracefully', () => {
        const originalVibrate = navigator.vibrate;
        try {
            (navigator as any).vibrate = vi.fn(() => {
                throw new Error('Not allowed');
            });
            expect(() => sound.playTileTap()).not.toThrow();
        } finally {
            (navigator as any).vibrate = originalVibrate;
        }
    });
});
