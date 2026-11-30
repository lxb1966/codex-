const ENDPOINT = "http://127.0.0.1:17321/tokens";

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "tokens") return;
  if (!sender.url || new URL(sender.url).origin !== "https://apiclaude.cc") {
    sendResponse({ ok: false });
    return;
  }
  if (typeof message.access_token !== "string" || typeof message.refresh_token !== "string" || message.access_token.length > 8192 || message.refresh_token.length > 8192) {
    sendResponse({ ok: false });
    return;
  }
  fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      access_token: message.access_token,
      refresh_token: message.refresh_token,
      token_expires_at: message.token_expires_at || null,
    }),
  }).then(async (response) => {
    let body = {};
    try { body = await response.json(); } catch {}
    sendResponse({ ok: response.ok, accepted: body.accepted === true });
  }).catch(() => sendResponse({ ok: false, accepted: false }));
  return true;
});
