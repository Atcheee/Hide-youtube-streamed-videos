const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { JSDOM } = require("jsdom");
const installSettings = require("../test-support/settings.cjs");
const read = name => readFileSync(join(__dirname, "..", name), "utf8");
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

const bezelMarkup = `<div style="display: none;"><div class="ytp-bezel-text-wrapper"><div class="ytp-bezel-text"></div></div>
  <div class="ytp-bezel" role="status"><div class="ytp-bezel-icon"></div></div></div>`;

async function setup(t, { settings = {}, platform = "MacIntel", rates, nativeShortcut = false } = {}) {
  const dom = new JSDOM(`<div id="movie_player" class="html5-video-player"><video></video>${bezelMarkup}</div><input id="search">`,
    { url: "https://www.youtube.com/watch?v=video", runScripts: "outside-only" });
  t.after(() => dom.window.close());
  const { window } = dom;
  Object.defineProperty(window.navigator, "platform", { value: platform });
  const player = window.document.getElementById("movie_player");
  const youtubeKeys = [];
  let rate = 2;
  player.getPlaybackRate = () => rate;
  player.setPlaybackRate = value => { rate = value; };
  player.getAvailablePlaybackRates = () => rates || [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  const nativeSteps = [];
  window.document.addEventListener("keydown", event => {
    youtubeKeys.push(event.key);
    // Stand-in for YouTube's hotkey handler: Shift+< (keyCode 188) steps down.
    if (nativeShortcut && event.shiftKey && !event.ctrlKey && event.keyCode === 188) {
      nativeSteps.push(rate);
      rate = Math.max(0.25, rate - 0.25);
      event.preventDefault();
    }
  });
  window.eval(read("youtube-speed-bridge.js"));
  const change = installSettings(window, settings);
  window.eval(read("youtube-speed.js"));
  await flush();
  const press = (init, target = window.document.body) => target.dispatchEvent(new window.KeyboardEvent("keydown",
    { bubbles: true, cancelable: true, ctrlKey: true, shiftKey: true, key: ">", code: "Backquote", ...init }));
  return { window, player, youtubeKeys, nativeSteps, press, change, rate: () => rate, setRate: value => { rate = value; } };
}

test("Ctrl+Shift+< on a Swedish Mac keyboard lowers speed one native step and hides the key from YouTube", async t => {
  const page = await setup(t);
  assert.equal(page.press(), false);
  assert.equal(page.rate(), 1.75);
  page.press();
  page.press({ key: "<", code: "IntlBackslash" });
  assert.equal(page.rate(), 1.25);
  // Only the replayed native Shift+< reaches YouTube, never the Ctrl chord itself.
  assert.deepEqual(page.youtubeKeys, ["<", "<", "<"]);
});

test("YouTube's native slow-down runs when it accepts the replayed key, without a second step", async t => {
  const page = await setup(t, { nativeShortcut: true });
  page.press();
  assert.deepEqual(page.nativeSteps, [2]);
  assert.equal(page.rate(), 1.75);
  const bezel = page.window.document.querySelector(".ytp-bezel-text-wrapper").parentElement;
  assert.equal(bezel.style.display, "none");
});

test("the fallback shows YouTube's speed bezel with the new speed and the slow-down icon", async t => {
  const page = await setup(t);
  page.press();
  const { document } = page.window;
  const bezel = document.querySelector(".ytp-bezel-text-wrapper").parentElement;
  assert.equal(bezel.style.display, "");
  assert.equal(document.querySelector(".ytp-bezel-text").textContent, "1.75x");
  assert.equal(document.querySelector(".ytp-bezel").getAttribute("aria-label"), "Speed is 1.75");
  assert.match(document.querySelector(".ytp-bezel-icon path").getAttribute("d"), /^M 26\.00 13\.37/);
  await new Promise(resolve => setTimeout(resolve, 1050));
  assert.equal(bezel.style.display, "none");
});

test("US Ctrl+Shift+, lowers speed while Ctrl+Shift+. is left alone", async t => {
  const page = await setup(t);
  page.press({ key: "<", code: "Comma" });
  assert.equal(page.rate(), 1.75);
  assert.equal(page.press({ key: ">", code: "Period" }), true);
  assert.equal(page.rate(), 1.75);
});

test("custom speeds step to the next lower available rate and stop at the minimum", async t => {
  const page = await setup(t);
  page.setRate(1.3);
  page.press();
  assert.equal(page.rate(), 1.25);
  page.setRate(0.25);
  page.press();
  assert.equal(page.rate(), 0.25);
});

test("plain Shift+> stays YouTube's native speed-up shortcut", async t => {
  const page = await setup(t);
  assert.equal(page.press({ ctrlKey: false }), true);
  assert.equal(page.rate(), 2);
  assert.deepEqual(page.youtubeKeys, [">"]);
});

test("Cmd+Shift+< and Ctrl+Cmd+Shift+< are not the slow-down shortcut", async t => {
  const page = await setup(t);
  assert.equal(page.press({ ctrlKey: false, metaKey: true }), true);
  assert.equal(page.press({ metaKey: true }), true);
  assert.equal(page.rate(), 2);
});

test("the shortcut follows its toggle and the YouTube switch", async t => {
  const page = await setup(t, { settings: { youtubeSlowerShortcutEnabled: false } });
  assert.equal(page.press(), true);
  assert.equal(page.rate(), 2);
  page.change({ youtubeSlowerShortcutEnabled: true });
  page.press();
  assert.equal(page.rate(), 1.75);
  page.change({ youtubeEnabled: false });
  page.press();
  assert.equal(page.rate(), 1.75);
});

test("text fields and non-Mac platforms keep the key", async t => {
  const page = await setup(t);
  assert.equal(page.press({}, page.window.document.getElementById("search")), true);
  assert.equal(page.rate(), 2);

  const windows = await setup(t, { platform: "Win32" });
  assert.equal(windows.press(), true);
  assert.equal(windows.rate(), 2);
});
