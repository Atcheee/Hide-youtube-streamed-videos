(() => {
  "use strict";

  // MAIN world: YouTube's player API (setPlaybackRate and friends) lives on page
  // objects the isolated world cannot see. Expose only one fixed command: one
  // step slower, mirroring the native Shift+> step.
  if (window.__playbackPlusYouTubeSpeedBridgeV1) return;
  window.__playbackPlusYouTubeSpeedBridgeV1 = true;

  const REQUEST = "playback-plus-youtube-slower-request-v1";
  const FALLBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  // YouTube's native slow-down bezel icon (two left-pointing triangles).
  const SLOWER_ICON = "M 26.00 13.37 c .00 -1.12 -1.15 -1.77 -1.98 -1.11 L 17.66 17.33 V 13.37 c .00 -1.12 -1.15 -1.77 -1.98 -1.11 L 8.50 18.00 l 7.18 5.73 c .82 .65 1.98 .01 1.98 -1.11 v -3.96 l 6.34 5.06 c .82 .66 1.98 .01 1.98 -1.10 V 13.37 Z";
  const mac = /mac/i.test(navigator.userAgentData?.platform || navigator.platform || "");
  const handledKeys = new Set();

  function isSlowerShortcut(event) {
    // Ctrl, not Cmd: macOS takes Cmd+Shift+< for "Move focus to next window" on
    // Swedish/ISO layouts, so the page never receives it.
    if (!event.ctrlKey || !event.shiftKey || event.metaKey || event.altKey || event.isComposing) return false;
    // Swedish/ISO "<>" key reports ">" with Shift (code Backquote or IntlBackslash);
    // US Ctrl+Shift+, reports "<". Ctrl+Shift+. also reports ">", so leave it alone.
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

  // Replay YouTube's own Shift+< (keyCode 188) so the player steps down and
  // shows its native speed bezel. It has no Ctrl, so this listener ignores it.
  function nativeSlower(player) {
    const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, shiftKey: true, key: "<", code: "Comma" });
    for (const name of ["keyCode", "which"]) Object.defineProperty(event, name, { get: () => 188 });
    player.dispatchEvent(event);
  }

  // Fallback when YouTube ignores the replayed key: fill the player's own bezel
  // with the new speed and the slow-down icon, then hide it like YouTube does.
  let bezelTimer;
  function showBezel(player, rate) {
    const root = player.querySelector(".ytp-bezel-text-wrapper")?.parentElement;
    const bezel = root?.querySelector(".ytp-bezel");
    const text = root?.querySelector(".ytp-bezel-text");
    const icon = root?.querySelector(".ytp-bezel-icon");
    if (!root || !bezel || !text || !icon) return;
    const label = Number(rate.toFixed(2));
    text.textContent = `${label}x`;
    bezel.setAttribute("aria-label", `Speed is ${label}`);
    // Build the SVG with DOM calls: YouTube enforces Trusted Types for innerHTML.
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [name, value] of [["fill", "currentColor"], ["height", "100%"], ["viewBox", "0 0 36 36"], ["width", "100%"]]) svg.setAttribute(name, value);
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", SLOWER_ICON);
    svg.append(path);
    icon.replaceChildren(svg);
    root.style.display = "";
    clearTimeout(bezelTimer);
    bezelTimer = setTimeout(() => { root.style.display = "none"; }, 1000);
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
    const before = Number(player.getPlaybackRate());
    nativeSlower(player);
    if (Math.abs(Number(player.getPlaybackRate()) - before) > 0.001) return;
    const rate = slowerRate(player);
    if (rate !== null) player.setPlaybackRate(rate);
    showBezel(player, Number(player.getPlaybackRate()));
  }, true);
  window.addEventListener("keyup", event => {
    if (!handledKeys.delete(event.code || event.key)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  window.addEventListener("blur", () => handledKeys.clear());
})();
