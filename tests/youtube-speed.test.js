const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { JSDOM } = require("jsdom");
const installSettings = require("../test-support/settings.cjs");
const read = name => readFileSync(join(__dirname, "..", name), "utf8");
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

async function setup(t, { settings = {}, platform = "MacIntel", rates } = {}) {
  const dom = new JSDOM(`<div id="movie_player" class="html5-video-player"><video></video></div><input id="search">`,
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
  window.document.addEventListener("keydown", event => youtubeKeys.push(event.key));
  window.eval(read("youtube-speed-bridge.js"));
  const change = installSettings(window, settings);
  window.eval(read("youtube-speed.js"));
  await flush();
  const press = (init, target = window.document.body) => target.dispatchEvent(new window.KeyboardEvent("keydown",
    { bubbles: true, cancelable: true, metaKey: true, shiftKey: true, key: ">", code: "IntlBackslash", ...init }));
  return { window, player, youtubeKeys, press, change, rate: () => rate, setRate: value => { rate = value; } };
}

test("Cmd+Shift+< on a Swedish Mac keyboard lowers speed one native step and hides the key from YouTube", async t => {
  const page = await setup(t);
  assert.equal(page.press(), false);
  assert.equal(page.rate(), 1.75);
  page.press();
  page.press({ key: "<", code: "Backquote" });
  assert.equal(page.rate(), 1.25);
  assert.deepEqual(page.youtubeKeys, []);
});

test("US Cmd+Shift+, lowers speed while Cmd+Shift+. is left alone", async t => {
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
  assert.equal(page.press({ metaKey: false }), true);
  assert.equal(page.rate(), 2);
  assert.deepEqual(page.youtubeKeys, [">"]);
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
