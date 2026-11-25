/**
 * SecureDocs MV3 Background Service Worker
 * Ephemeral lifecycle: Coordinates downloads and extension tab opening.
 * Strict rule: Never holds persistent document state, passwords, or keys.
 */

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    // Optionally open the welcome / studio tab upon install
    chrome.tabs.create({ url: chrome.runtime.getURL("studio.html") });
  }
});

// Listener for messages from popup or studio
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "OPEN_STUDIO") {
    chrome.tabs.create({ url: chrome.runtime.getURL("studio.html") });
    sendResponse({ ok: true });
    return true;
  }
  if (message.type === "OPEN_OPTIONS") {
    chrome.runtime.openOptionsPage();
    sendResponse({ ok: true });
    return true;
  }
  return false;
});
