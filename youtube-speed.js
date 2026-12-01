(() => {
  "use strict";

  const settingsContext = PlaybackPlusSettings;
  if (settingsContext.install && !settingsContext.install("youtube-speed")) return;

  // The MAIN-world bridge asks before handling Ctrl+Shift+< so the popup toggle
  // and the master switches decide whether the shortcut is intercepted.
  let enabled = false;
  settingsContext.subscribe(settings => {
    enabled = settings.extensionEnabled && settings.youtubeEnabled && settings.youtubeSlowerShortcutEnabled;
  });
  document.addEventListener("playback-plus-youtube-slower-request-v1", request => {
    if (enabled && settingsContext.isActive?.() !== false) request.preventDefault();
  });
})();
