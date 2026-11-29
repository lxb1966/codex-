(async () => {
  const ACCESS = "auth_token";
  const REFRESH = "refresh_token";

  async function sync() {
    const access = localStorage.getItem(ACCESS);
    const refresh = localStorage.getItem(REFRESH);
    if (!access || !refresh) return;
    try { await chrome.runtime.sendMessage({ type: "tokens", access_token: access, refresh_token: refresh }); } catch {}
  }

  await sync();
  setInterval(sync, 30000);
})();
