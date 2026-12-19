import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/space-grotesk';
import '@fontsource/space-mono/400.css';
import '@fontsource/space-mono/700.css';
import './styles.css';
import { createRoot } from 'react-dom/client';
import App from './App';
import { unlockAudio } from './lib/sound';
import { markUserGesture } from './lib/haptics';
import { applySafeAreaFix } from './lib/safeArea';
import { installTypingMode } from './lib/typingMode';

// While a text field is focused, let the landing page flow/scroll behind the soft keyboard.
installTypingMode();

// Clamp bogus env(safe-area-inset-*) values from edge-to-edge in-app shells before first paint.
applySafeAreaFix();
let safeAreaRaf = 0;
window.addEventListener(
  'resize',
  () => {
    cancelAnimationFrame(safeAreaRaf);
    safeAreaRaf = requestAnimationFrame(applySafeAreaFix);
  },
  { passive: true },
);
window.addEventListener('orientationchange', () => window.setTimeout(applySafeAreaFix, 120));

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
