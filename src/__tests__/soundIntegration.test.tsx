import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { IntroScreen } from '../screens/IntroScreen';
import { sound, SOUND_MUTED_KEY } from '../utils/sound';

describe('Sound UI Integration', () => {
    beforeEach(() => {
        localStorage.clear();
        sound.setMuted(false);
        vi.clearAllMocks();
    });

    it('renders sound toggle button on IntroScreen and toggles mute state', () => {
        render(
            <MemoryRouter>
                <IntroScreen />
            </MemoryRouter>
        );

        const soundToggle = screen.getByTestId('intro-sound-toggle');
        expect(soundToggle).toBeInTheDocument();
        expect(soundToggle.textContent).toContain('🔊');
        expect(sound.isMuted()).toBe(false);

        // Click to mute
        fireEvent.click(soundToggle);
        expect(soundToggle.textContent).toContain('🔇');
        expect(sound.isMuted()).toBe(true);
        expect(localStorage.getItem(SOUND_MUTED_KEY)).toBe('true');

        // Click to unmute
        fireEvent.click(soundToggle);
        expect(soundToggle.textContent).toContain('🔊');
        expect(sound.isMuted()).toBe(false);
        expect(localStorage.getItem(SOUND_MUTED_KEY)).toBe('false');
    });
});
