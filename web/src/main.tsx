import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/space-grotesk';
import '@fontsource/space-mono/400.css';
import '@fontsource/space-mono/700.css';
import './styles.css';
import { createRoot } from 'react-dom/client';
import App from './App';
import { unlockAudio } from './lib/sound';
import { markUserGesture } from './lib/haptics';
import { applySafeAreaFix, applyViewportHeight } from './lib/safeArea';
import { installTypingMode } from './lib/typingMode';

// While a text field is focused, let the landing page flow/scroll behind the soft keyboard.
installTypingMode();

const syncViewport = (): void => {
  // Clamp bogus env(safe-area-inset-*) values from edge-to-edge in-app shells.
  applySafeAreaFix();
  // Size the 100%-height app shell from the truly visible viewport (not 100dvh).
  applyViewportHeight();
};
syncViewport();
let safeAreaRaf = 0;
const scheduleViewportSync = (): void => {
  cancelAnimationFrame(safeAreaRaf);
  safeAreaRaf = requestAnimationFrame(syncViewport);
};
window.addEventListener('resize', scheduleViewportSync, { passive: true });
window.addEventListener('orientationchange', () => window.setTimeout(syncViewport, 120));
window.visualViewport?.addEventListener('resize', scheduleViewportSync, { passive: true });

// Browsers only allow audio/vibration after a user gesture — arm both on first touch/key.
function armOnFirstGesture() {
  unlockAudio();
  markUserGesture();
  window.removeEventListener('pointerdown', armOnFirstGesture);
  window.removeEventListener('keydown', armOnFirstGesture);
}
window.addEventListener('pointerdown', armOnFirstGesture, { passive: true });
window.addEventListener('keydown', armOnFirstGesture);

createRoot(document.getElementById('root')!).render(<App />);
