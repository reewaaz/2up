/**
 * Soft-keyboard mode.
 *
 * The app is a fixed 100dvh shell with page scrolling locked. When a text field
 * (player name / room code) is focused the on-screen keyboard shrinks the
 * visual viewport dramatically; keeping overflow hidden there clips the form
 * and leaves a blank page behind the keyboard. While a text entry is focused we
 * add `html.is-typing`, which releases the landing screen back into normal
 * document flow so the browser can pan/scroll the focused field into view.
 * Blur restores the fixed one-screen layout and resets the scroll position.
 */
function isTextEntry(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) {
    const type = (el.getAttribute('type') ?? 'text').toLowerCase();
    return !['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'].includes(type);
  }
  return (el as HTMLElement).isContentEditable === true;
}

export function installTypingMode(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  let blurTimer = 0;

  const apply = (): void => {
    const typing = isTextEntry(document.activeElement);
    const active = root.classList.contains('is-typing');
    if (typing === active) return;
    root.classList.toggle('is-typing', typing);
    if (!typing) {
      window.scrollTo(0, 0);
      window.setTimeout(() => {
        if (!root.classList.contains('is-typing')) window.scrollTo(0, 0);
      }, 140);
    }
  };

  document.addEventListener(
    'focusin',
    () => {
      window.clearTimeout(blurTimer);
      requestAnimationFrame(apply);
    },
    true,
  );
  document.addEventListener(
    'focusout',
    () => {
      window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(apply, 60);
    },
    true,
  );
}
