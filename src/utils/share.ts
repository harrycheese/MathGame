import { PLAY_STORE_URL } from '../screens/IntroScreen';

/**
 * Share text using the native Web Share API when available,
 * falling back to clipboard copy on desktop/unsupported browsers.
 */
export const shareContent = async (
    title: string,
    text: string,
    url: string = PLAY_STORE_URL
): Promise<string> => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
            await navigator.share({ title, text, url });
            return 'Shared!';
        } catch (err) {
            if (err instanceof Error && err.name === 'AbortError') {
                return '';
            }
        }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(`${title}\n\n${text}\n\n${url}`);
            return 'Copied to clipboard!';
        } catch {
            // Clipboard permission denied
        }
    }

    return 'Ready to share!';
};
