// Installability, updates, icon badge and keeping the screen on while playing.
import { $ } from '../ui/hud.js';

export function createPwa({ hud, save, persist }) {
  const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;
  const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
  let promptEvent = null, badged = false, lock = null, playing = false;

  // ---- install
  const showInstall = () => { $('#rowInstall').hidden = standalone || !(promptEvent || iOS); };
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); promptEvent = e; showInstall(); });
  addEventListener('appinstalled', () => { promptEvent = null; showInstall(); hud.toast(`${save.name} moved onto your home screen 🏡`); });
  $('#bInstall').onclick = async () => {
    if (!promptEvent) { hud.toast('Tap Share, then “Add to Home Screen”'); return; }
    promptEvent.prompt(); await promptEvent.userChoice; promptEvent = null; showInstall();
  };
  showInstall();

  // ---- updates: tell the player, never reload under them
  let workers = null;
  try { workers = navigator.serviceWorker; } catch { /* embedded page */ }
  if (workers && location.protocol === 'https:') {
    let refreshing = false;
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !refreshing) { refreshing = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js').then((reg) => {
      const offer = (worker) => { if (!worker || !navigator.serviceWorker.controller) return; $('#update').hidden = false; $('#bUpdate').onclick = () => { persist(); worker.postMessage('activate'); }; };
      offer(reg.waiting);
      reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); }); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
  }

  // ---- screen stays on while he is out playing
  async function keepAwake() { if (!playing || document.hidden || !navigator.wakeLock) return; try { lock = await navigator.wakeLock.request('screen'); } catch { lock = null; } }
  document.addEventListener('visibilitychange', keepAwake);

  return {
    onStart() {
      playing = true; keepAwake();
      navigator.storage?.persist?.().catch(() => {}); // ask the browser not to evict his memories
      save.visits = (save.visits || 0) + 1;
      if (save.visits === 2 && !$('#rowInstall').hidden) setTimeout(() => hud.toast('Tip: install him from the Hub to play offline'), 9000);
    },
    /** Dot on the app icon when he needs something (installed app only). */
    badge(on) {
      if (on === badged) return; badged = on;
      (on ? navigator.setAppBadge?.() : navigator.clearAppBadge?.())?.catch?.(() => {});
    },
  };
}
