(() => {
  'use strict';

  const LAUNCHER_DOWNLOAD_URL =
    'https://github.com/mbotirov872-png/hyper_donat/releases/download/v1.0.1/Hyper.Launcher.Setup.1.0.1.exe';

  const S = {
    config: { botConfigured: false, paymentConfigured: false, devLogin: false, downloadReady: true },
    catalog: null,
    token: localStorage.getItem('hy_token') || '',
    user: null,
    orders: [],
    payment: { configured: false },
    login: null, // { code, deepLink, botConfigured }
    pollTimer: null,
    activeOrderId: null
  };

  const view = document.getElementById('view');
  const toastEl = document.getElementById('toast');

  // ---------- yordamchilar ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtUzs = (n) => `${Number(n || 0).toLocaleString('en-US').replace(/,/g, ' ')} so'm`;
  const fmtDate = (ms) => new Date(ms).toLocaleString('uz-UZ', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const fmtDay = (ms) => new Date(ms).toLocaleDateString('uz-UZ', { day: '2-digit', month: '2-digit', year: 'numeric' });

  const STATUS = { PENDING: "To'lov kutilmoqda", REVIEW: 'Tekshirilmoqda', PAID: "To'langan", REJECTED: 'Rad etilgan', CANCELLED: 'Bekor qilingan' };

  let toastTimer;
  function toast(msg, isErr) {
    toastEl.textContent = msg;
    toastEl.className = 'toast' + (isErr ? ' err' : '');
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastEl.hidden = true), 4500);
  }

  async function api(path, { method = 'GET', body, auth = false } = {}) {
    const headers = { Accept: 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    if (auth && S.token) headers.Authorization = `Bearer ${S.token}`; let res; try { res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined }); } catch { throw new Error("Serverga ulanib bo'lmadi. Internetni tekshiring."); } let data = {}; try { data = await res.json(); } catch (_) {} if (res.status === 401 && auth) { setToken(''); S.user = null; } if (!res.ok) throw new Error(data.error \vert{}\vert{} `Xatolik (${res.status})`);
    return data;
  }

  function setToken(t) {
    S.token = t;
    if (t) localStorage.setItem('hy_token', t);
    else localStorage.removeItem('hy_token');
  }

  // Piksel buyumlar (scene.js chizadi): olmos, zumrad, oltin quyma, tanga
  function icon(name) {
    return `<span class="slot" aria-
