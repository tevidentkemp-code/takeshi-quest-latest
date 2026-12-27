import '../tv-mode.js';
import { drawQR } from '../secondary-scorer.js';
window.sqDrawQR = drawQR;
import '../postgame-flow.mjs';
import '../postgame-hotfix.mjs';
import '../xp-breakdown.mjs';
import '../postgame-release-guard.mjs';
import '../finish/controller.mjs';
import '../bull-colours.mjs';
import { detectExistingBackend, install } from './controller.mjs';
import { createMotionSafeBackend } from './motion.mjs';
import { installCommentary } from './commentary.mjs';

const MAX_ATTEMPTS = 120;
const RETRY_MS = 50;
let attempts = 0;
let timer = null;

if (!window.__sqDmdCommentary) installCommentary(window);

function backendReady(host) {
  return !!(
    host &&
    typeof host.sqDmdShowZones === 'function' &&
    typeof host.__sqDmdShowTransientZones === 'function' &&
    typeof host.__sqDmdCancelTransientScenes === 'function' &&
    typeof host.sqDmdSetIdle === 'function'
  );
}

function boot() {
  if (window.__sqDmdV2) return true;

  if (!backendReady(window)) {
    attempts += 1;
    if (attempts >= MAX_ATTEMPTS) {
      console.warn('[SC-030] DMD V2 bootstrap skipped: existing DMD backend was not ready.');
      return false;
    }
    timer = window.setTimeout(boot, RETRY_MS);
    return false;
  }

  if (timer != null) {
    window.clearTimeout(timer);
    timer = null;
  }

  const backend = createMotionSafeBackend(detectExistingBackend(window), window);
  window.__sqDmdV2 = install({
    host: window,
    document,
    backend,
    maxQueue: 2,
    hapticsEnabled: false,
  });
  window.__sqDmdV2Ready = true;
  return true;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}

export { backendReady, boot };

// Optional presentation layer. The scorer remains usable on a failed load.
if (typeof document !== 'undefined') {
  window.__sqWalkOnLayout = import('../walk-on/live.mjs')
    .then(module => module.layoutReady)
    .catch(error => console.warn('[Walk-On] Scorecard retained.', error));
}
