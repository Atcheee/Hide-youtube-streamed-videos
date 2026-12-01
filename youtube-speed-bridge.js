(() => {
  "use strict";

  // MAIN world: YouTube's player API (setPlaybackRate and friends) lives on page
  // objects the isolated world cannot see. Expose only one fixed command: one
  // step slower, mirroring the native Shift+> step.
  if (window.__playbackPlusYouTubeSpeedBridgeV1) return;
  window.__playbackPlusYouTubeSpeedBridgeV1 = true;

  const REQUEST = "playback-plus-youtube-slower-request-v1";
  const FALLBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  const mac = /mac/i.test(navigator.userAgentData?.platform || navigator.platform || "");
  const handledKeys = new Set();

  function isSlowerShortcut(event) {
    if (!event.metaKey || !event.shiftKey || event.ctrlKey || event.altKey || event.isComposing) return false;
    // Swedish/ISO "<>" key reports ">" with Shift; US Cmd+Shift+, reports "<".
    // Cmd+Shift+. also reports ">", so leave that combination alone.
    if (event.key === "<") return true;
    if (event.key === ">") return event.code !== "Period";
    return event.code === "IntlBackslash";
  }

  function editable(target) {
    return target instanceof Element && Boolean(target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])"));
  }

  function activePlayer() {
    const players = [...document.querySelectorAll(".html5-video-player")].filter(player =>
      typeof player.setPlaybackRate === "function" && typeof player.getPlaybackRate === "function" && player.querySelector("video"));
    return players.find(player => !player.querySelector("video").paused) ||
      players.find(player => player.getClientRects().length > 0) || players[0];
  }

  function slowerRate(player) {
    const current = Number(player.getPlaybackRate());
    let rates = [];
    try { rates = (player.getAvailablePlaybackRates?.() || []).map(Number).filter(Number.isFinite); } catch {}
    if (!rates.length) rates = FALLBACK_RATES;
    const lower = rates.filter(rate => rate < current - 0.001);
    return lower.length ? Math.max(...lower) : null;
  }

  window.addEventListener("keydown", event => {
    if (!mac || event.defaultPrevented || !isSlowerShortcut(event)) return;
    const target = event.composedPath().find(node => node instanceof Element);
    if (editable(target)) return;
    const player = activePlayer();
    if (!player) return;
    // The isolated script cancels the request when the setting is on and the
    // extension context is still valid. Otherwise the key falls through untouched.
    const request = new CustomEvent(REQUEST, { cancelable: true });
    if (document.dispatchEvent(request)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    handledKeys.add(event.code || event.key);
    const rate = slowerRate(player);
    if (rate !== null) player.setPlaybackRate(rate);
  }, true);
  window.addEventListener("keyup", event => {
    if (!handledKeys.delete(event.code || event.key)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  window.addEventListener("blur", () => handledKeys.clear());
})();
