/**
 * Safe-area guard.
 *
 * Some edge-to-edge mobile shells / in-app browsers report an absurd
 * env(safe-area-inset-top) (100px+), which shoves a 100dvh app header most of
 * the way down the screen. Real notches top out around ~62 CSS px and home
 * indicators around ~34 px, so anything beyond those bounds is treated as
 * bogus and replaced with a small fixed pad. Sane insets are kept (slightly
 * capped) so notched phones still clear their status bars.
 */
const MAX_LEGIT_TOP = 64;
const MAX_LEGIT_BOTTOM = 48;
const TOP_CAP = 56;
const BOTTOM_CAP = 34;
const BOGUS_TOP = 10;
const BOGUS_BOTTOM = 6;

export function sanitizeInset(raw: number, maxLegit: number, cap: number, fallback: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  if (raw > maxLegit) return fallback;
  return Math.min(raw, cap);
}

function readInset(kind: 'top' | 'bottom'): number {
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText =
    'position:fixed;top:0;left:0;width:1px;height:1px;visibility:hidden;pointer-events:none;box-sizing:content-box;' +
    `padding-${kind}:env(safe-area-inset-${kind},0px);`;
  document.body.appendChild(probe);
  const value = Number.parseFloat(window.getComputedStyle(probe)[kind === 'top' ? 'paddingTop' : 'paddingBottom']) || 0;
  probe.remove();
  return value;
}

/**
 * Tracks the real visible webview height.
 *
 * In some in-app browsers / Safari sheets the CSS `100dvh` unit resolves to the
 * full screen while the actual webview is shorter (toolbars / host chrome
 * overlap it), which pushes game controls under the bottom bar. innerHeight /
 * visualViewport.height describe the truly visible viewport, so the shell sizes
 * itself from `--app-height` instead of trusting 100dvh alone.
 */
export function measureAppHeight(): number {
  const vv = window.visualViewport;
  const vvH = vv && Number.isFinite(vv.height) && vv.height > 0 ? vv.height : 0;
  const inner = window.innerHeight || document.documentElement.clientHeight || 0;
  const h = vvH > 0 && inner > 0 ? Math.min(vvH, inner) : vvH || inner;
  return Math.round(h);
}

export function applyViewportHeight(): void {
  if (typeof document === 'undefined') return;
  const h = measureAppHeight();
  if (h <= 0) return;
  const root = document.documentElement;
  root.style.setProperty('--app-height', `${h}px`);
  // Height media queries use the CSS viewport, which in some in-app browsers is
  // taller than the visible webview. Drive compaction from the measured height too.
  root.classList.toggle('vp-compact', h <= 820);
}

/** Reads the raw env() insets once and writes sanitized values to :root. */
export function applySafeAreaFix(): void {
  if (typeof document === 'undefined' || !document.body) return;
  const top = sanitizeInset(readInset('top'), MAX_LEGIT_TOP, TOP_CAP, BOGUS_TOP);
  const bottom = sanitizeInset(readInset('bottom'), MAX_LEGIT_BOTTOM, BOTTOM_CAP, BOGUS_BOTTOM);
  const root = document.documentElement.style;
  root.setProperty('--safe-top', `${top}px`);
  root.setProperty('--safe-bottom', `${bottom}px`);
}
