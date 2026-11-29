const ENDPOINT = "http://127.0.0.1:17321/tokens";

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "tokens") return;
  fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      access_token: message.access_token,
      refresh_token: message.refresh_token,
    }),
  }).then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
  return true;
});
