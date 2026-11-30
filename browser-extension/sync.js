(async () => {
  const ACCESS = "auth_token";
  const REFRESH = "refresh_token";
  const EXPIRY = "token_expires_at";

  async function fingerprint(value) {
    const bytes = new TextEncoder().encode(value);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
  }

  function jwtExpiry(access) {
    try {
      const payload = access.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      const json = JSON.parse(atob(payload + "=".repeat((4 - payload.length % 4) % 4)));
      return json.exp || "";
    } catch { return ""; }
  }

  async function sync() {
    const access = localStorage.getItem(ACCESS);
    const refresh = localStorage.getItem(REFRESH);
    if (!access || !refresh) return;
    const expires = localStorage.getItem(EXPIRY) || jwtExpiry(access);
    const signature = await fingerprint(`${access}\n${refresh}\n${expires}`);
    const stored = await chrome.storage.local.get("lastTokenFingerprint");
    if (stored.lastTokenFingerprint === signature) return;
    try {
      const result = await chrome.runtime.sendMessage({ type: "tokens", access_token: access, refresh_token: refresh, token_expires_at: expires });
      if (result?.ok) await chrome.storage.local.set({ lastTokenFingerprint: signature });
    } catch {}
  }

  await sync();
  setInterval(sync, 30000);
})();
