(() => {
  'use strict';

  const LAUNCHER_DOWNLOAD_URL =
    'https://github.com/mbotirov872-png/hyper_donat/releases/download/v1.0.0/Hyper.Launcher.Setup.1.0.0.exe';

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
    if (auth && S.token) headers.Authorization = `Bearer ${S.token}`;
    let res;
    try {
      res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    } catch {
      throw new Error("Serverga ulanib bo'lmadi. Internetni tekshiring.");
    }
    let data = {};
    try {
      data = await res.json();
    } catch (_) {}
    if (res.status === 401 && auth) {
      setToken('');
      S.user = null;
    }
    if (!res.ok) throw new Error(data.error || `Xatolik (${res.status})`);
    return data;
  }

  function setToken(t) {
    S.token = t;
    if (t) localStorage.setItem('hy_token', t);
    else localStorage.removeItem('hy_token');
  }

  // Piksel buyumlar (scene.js chizadi): olmos, zumrad, oltin quyma, tanga
  function icon(name) {
    return `<span class="slot" aria-hidden="true"><img class="sprite" data-sprite="${name}" alt="" width="40" height="40"></span>`;
  }
  const PLAN_ICON = { monthly: 'gold-ingot', yearly: 'diamond', lifetime: 'emerald' };

  // ---------- ma'lumot yuklash ----------
  async function loadPublic() {
    try {
      const [config, catalog] = await Promise.all([api('/api/config'), api('/api/catalog')]);
      S.config = config;
      S.catalog = catalog;
    } catch (err) {
      toast(err.message, true);
    }
    const dl = document.getElementById('nav-download');
    if (dl) {
      dl.textContent = 'Yuklab olish (.exe)';
      dl.removeAttribute('aria-disabled');
      dl.classList.remove('btn-ghost');
      dl.classList.add('btn-primary');
      dl.setAttribute('href', LAUNCHER_DOWNLOAD_URL);
      dl.setAttribute('target', '_blank');
      dl.setAttribute('rel', 'noopener noreferrer');
    }
    const tg = document.getElementById('footer-telegram');
    if (S.config.telegramChannel) {
      tg.href = S.config.telegramChannel;
      tg.hidden = false;
    }
  }

  async function loadAccount() {
    if (!S.token) return;
    try {
      const [me, orders] = await Promise.all([api('/api/me', { auth: true }), api('/api/orders', { auth: true })]);
      S.user = me.user;
      S.orders = orders.orders;
      S.payment = orders.payment;
    } catch (err) {
      if (S.token) toast(err.message, true);
    }
  }

  // ---------- sahifalar ----------
  function downloadButton(cls = 'btn btn-primary') {
    const label = cls.includes('btn-lg') ? 'Windows uchun yuklab olish (.exe)' : 'Yuklab olish (.exe)';
    return `<a class="${cls}" href="${esc(LAUNCHER_DOWNLOAD_URL)}" target="_blank" rel="noopener noreferrer" download>${label}</a>`;
  }

  function homePage() {
    const plans = S.catalog ? S.catalog.pro : [];
    const hotbar = plans
      .map(
        (p) => `<a class="hb-slot mc-tip" href="#/store" data-tip="${esc(p.name)}&#10;${esc(p.duration)}&#10;${fmtUzs(p.priceUzs)}" aria-label="${esc(p.name)}, ${fmtUzs(p.priceUzs)}">
          <img class="sprite" data-sprite="${PLAN_ICON[p.id]}" alt="" width="40" height="40"></a>`
      )
      .join('');
    const priceCols = plans
      .map((p) => `<div><div class="pc-name">${esc(p.name)}</div><div class="pc-price">${fmtUzs(p.priceUzs)}</div><div class="muted small">${esc(p.duration)}</div></div>`)
      .join('');
    return `
      <section class="stage" aria-label="Hyper Launcher">
        <div class="sky"></div>
        <div class="stars" aria-hidden="true"></div>
        <div class="sun" aria-hidden="true"></div>
        <div class="clouds" aria-hidden="true"><i class="c1"></i><i class="c2"></i><i class="c3"></i></div>
        <canvas id="hills-far" class="hills far" data-depth="10" aria-hidden="true"></canvas>
        <canvas id="hills-near" class="hills near" data-depth="22" aria-hidden="true"></canvas>
        <div class="fireflies" aria-hidden="true"></div>
        <div class="wrap stage-inner">
          <div class="stage-copy">
            <span class="pill">Minecraft Java Edition</span>
            <h1>Minecraft uchun <span class="hl">launcher</span></h1>
            <p class="lead">Versiyalar, modlar, skinlar va hamkor serverlar bitta oynada. PRO imkoniyatlarni Telegram akkauntingiz orqali oching.</p>
            <div class="hero-actions">
              ${downloadButton('btn btn-primary btn-lg')}
              <a class="btn btn-glass btn-lg" href="#/store">Narxlarni ko'rish</a>
            </div>
            <p class="hero-note">Windows 10 va undan yangisi. Minecraft 1.21 uchun Java 21 kerak.</p>
          </div>
          <div class="cube-stage" data-depth="-14" aria-hidden="true">
            <div class="cube-glow"></div>
            <div class="cube-float">
              <div class="cube-wrap"><div class="cube"><i class="f top"></i><i class="f bottom"></i><i class="f front"></i><i class="f back"></i><i class="f left"></i><i class="f right"></i></div></div>
              <div class="cube-shadow"></div>
            </div>
            <img class="float-item fi1" data-sprite="diamond" alt="" width="46" height="46">
            <img class="float-item fi2" data-sprite="emerald" alt="" width="38" height="38">
            <img class="float-item fi3" data-sprite="gold-ingot" alt="" width="44" height="44">
          </div>
        </div>
      </section>

      <section class="section reveal">
        <div class="section-head"><h2>Launcher nimalarni beradi</h2></div>
        <div class="features">
          <div class="feature"><img class="iso" data-block="diamond" alt="" width="64" height="64"><h3>Modlar va versiyalar</h3><p>Modrinth'dan mod, shader va resurs-paklarni bir bosishda o'rnating. Har bir profil uchun alohida papka.</p></div>
          <div class="feature"><img class="iso" data-block="grass" alt="" width="64" height="64"><h3>Skin va kosmetika</h3><p>Skinni 3D ko'rinishda aylantirib ko'ring va o'yinga qo'ying. Plash, qanot va toj Coin yoki PRO orqali olinadi.</p></div>
          <div class="feature"><img class="iso" data-block="planks" alt="" width="64" height="64"><h3>Hamkor serverlar</h3><p>Serverning onlayn o'yinchilar soni va pingini ko'ring, bir tugma bilan to'g'ridan-to'g'ri kiring.</p></div>
        </div>
      </section>

      <section class="section reveal">
        <div class="section-head">
          <h2>PRO obuna</h2>
          <p>Animatsiyali fonlar va PRO kosmetika. Sichqonchani buyumlar ustiga olib boring.</p>
        </div>
        <div class="hotbar">${hotbar}</div>
        <div class="price-cols">${priceCols}</div>
        <div style="margin-top:26px"><a class="btn btn-gold" href="#/account">Kabinetga kirish</a></div>
      </section>

      <section class="section reveal">
        <div class="section-head">
          <h2>Qanday ishlaydi</h2>
          <p>Hisob Telegram bilan bog'lanadi, shuning uchun parol yoki ro'yxatdan o'tish formasi yo'q.</p>
        </div>
        <ol class="steps">
          <li><span class="step-n">1</span><h3>Kirish</h3><p>Kabinetda Telegram orqali kod oling va botga yuboring.</p></li>
          <li><span class="step-n">2</span><h3>Balans</h3><p>Balansni kartaga o'tkazma bilan to'ldiring. Admin tasdiqlagach pul hisobingizga tushadi.</p></li>
          <li><span class="step-n">3</span><h3>Xarid</h3><p>PRO yoki Coin sotib oling. Launcherda shu akkaunt bilan kirsangiz, hammasi ochiladi.</p></li>
        </ol>
      </section>`;
  }

  function storePage() {
    if (!S.catalog) return '<p class="muted">Narxlar yuklanmadi. Sahifani yangilang.</p>';
    const balance = S.user ? `<p class="muted">Balansingiz: <strong>${fmtUzs(S.user.balanceUzs)}</strong>. Xarid balansdan yechiladi.</p>` : `<p class="muted">Xarid qilish uchun avval <a href="#/account">kabinetga kiring</a>. Xarid balansdan yechiladi.</p>`;
    const plans = S.catalog.pro
      .map(
        (p) => `<article class="panel plan reveal ${p.popular ? 'popular' : ''}" data-tilt>
          <div class="row">${icon(PLAN_ICON[p.id])}<h3>${esc(p.name)}</h3></div>
          <div class="price">${fmtUzs(p.priceUzs)} <small>/ ${esc(p.duration)}</small></div>
          <ul>
            <li>Animatsiyali PRO fonlar</li>
            <li>PRO plash, qanot, toj va aura</li>
            <li>+${p.bonusCoins} Coin sovg'a</li>
            ${p.id === 'lifetime' ? '<li>Muddati yo\'q, bir marta to\'lanadi</li>' : '<li>Muddat tugamasdan olsangiz, kunlar qo\'shiladi</li>'}
          </ul>
          <button class="btn ${p.popular ? 'btn-gold' : 'btn-ghost'}" data-action="buy" data-kind="pro" data-id="${p.id}">Sotib olish</button>
        </article>`
      )
      .join('');
    const packs = S.catalog.coins
      .map(
        (c) => `<article class="panel flat pack reveal" data-tilt>
          <div class="row">${icon('coin')}<div class="amount">${(c.coins + c.bonus).toLocaleString('en-US')} Coin</div></div>
          <div class="muted small">${c.bonus ? `${c.coins} + ${c.bonus} bonus` : 'Bonussiz'}</div>
          <div><strong>${fmtUzs(c.priceUzs)}</strong></div>
          <button class="btn btn-ghost btn-sm" data-action="buy" data-kind="coins" data-id="${c.id}">Sotib olish</button>
        </article>`
      )
      .join('');
    return `
      <div class="section-head"><h1 style="font-size:2.4rem">Do'kon</h1>${balance}</div>
      <div class="plans">${plans}</div>
      <section class="section">
        <div class="section-head"><h2>Coin</h2><p>Coin bilan launcherdagi kosmetikani (plash, qanot, toj, aura) sotib olasiz.</p></div>
        <div class="packs">${packs}</div>
      </section>`;
  }

  function loginPanel() {
    const L = S.login;
    if (!L) {
      return `<div class="panel" style="max-width:560px">
        <h2>Telegram orqali kiring</h2>
        <p class="muted" style="margin:10px 0 20px">Parol kerak emas. Bot sizga kod so'raydi, shu bilan akkauntingiz tasdiqlanadi.</p>
        <button class="btn btn-primary" data-action="login-start">Telegram orqali kirish</button>
      </div>`;
    }
    return `<div class="panel" style="max-width:560px">
      <h2>Kodni botga yuboring</h2>
      <p class="muted" style="margin:10px 0 16px">${L.botConfigured ? "Telegram'da botni oching va shu kodni yuboring. Tasdiqlangach bu sahifa o'zi yangilanadi." : "Telegram bot hali ulanmagan. Bot ulangach kod shu yerda tasdiqlanadi."}</p>
      <div class="code-box">${esc(L.code)}</div>
      <div class="row" style="margin-top:18px">
        ${L.deepLink ? `<a class="btn btn-primary" href="${esc(L.deepLink)}" target="_blank" rel="noopener">Botni ochish</a>` : ''}
        ${S.config.devLogin ? '<button class="btn btn-ghost" data-action="dev-verify">Sinov: botsiz tasdiqlash</button>' : ''}
        <button class="btn-link" data-action="login-cancel">Bekor qilish</button>
      </div>
    </div>`;
  }

  function accountPage(query) {
    if (!S.token || !S.user) return `<div class="section-head"><h1 style="font-size:2.4rem">Kabinet</h1></div>${loginPanel()}`;
    const u = S.user;
    const pro = u.isPro ? (u.proPlan === 'lifetime' ? 'Umrbod' : `${fmtDay(u.proExpiresAt)} gacha`) : "Yo'q";

    const presets = (S.catalog?.topup?.presets || [10000, 30000, 50000, 100000]).map((v) => `<button class="chip" data-action="preset" data-v="${v}">${fmtUzs(v)}</button>`).join('');
    const prefill = Number(query.get('topup')) || '';

    const active = S.orders.find((o) => o.type === 'topup' && o.id === S.activeOrderId && o.status === 'PENDING') || S.orders.find((o) => o.type === 'topup' && o.status === 'PENDING');
    const payBox = active ? paymentBox(active) : '';

    const hist = S.orders.length
      ? `<div class="scroll-x"><table><thead><tr><th>Sana</th><th>Buyurtma</th><th>Summa</th><th>Holat</th></tr></thead><tbody>${S.orders
          .map(
            (o) => `<tr><td>${fmtDate(o.createdAt)}</td><td>${o.type === 'topup' ? "Balans to'ldirish" : esc(o.title || 'Xarid')} <span class="muted mono small">${esc(o.id)}</span></td><td>${o.type === 'purchase' ? '\u2212' : '+'}${fmtUzs(o.amountUzs)}</td><td><span class="status ${esc(o.status)}">${STATUS[o.status] || esc(o.status)}</span></td></tr>`
          )
          .join('')}</tbody></table></div>`
      : '<p class="muted">Hozircha buyurtmalar yo\'q.</p>';

    return `
      <div class="row" style="justify-content:space-between">
        <div><h1 style="font-size:2.4rem">Kabinet</h1><p class="muted">${u.username ? '@' + esc(u.username) : esc(u.firstName)}</p></div>
        <button class="btn btn-ghost btn-sm" data-action="logout">Chiqish</button>
      </div>
      <div class="stats">
        <div class="stat"><div class="k">Balans</div><div class="v">${fmtUzs(u.balanceUzs)}</div></div>
        <div class="stat"><div class="k"><img class="sprite" data-sprite="coin" alt="" width="22" height="22">Coin</div><div class="v">${u.coins.toLocaleString('en-US')}</div></div>
        <div class="stat"><div class="k"><img class="sprite" data-sprite="diamond" alt="" width="22" height="22">PRO</div><div class="v" style="color:${u.isPro ? 'var(--gold)' : 'inherit'}">${pro}</div></div>
      </div>

      <div class="grid-2">
        <section class="panel">
          <h2>Balansni to'ldirish</h2>
          <p class="muted" style="margin:8px 0 14px">Summani tanlang, kartaga o'tkazing, so'ng "To'ladim" tugmasini bosing. Admin tekshirib tasdiqlaydi.</p>
          ${!S.payment?.configured ? '<div class="notice" style="margin-bottom:14px">To\'lov rekvizitlari hali sozlanmagan (.env: PAYMENT_CARD). Sinov rejimida buyurtma yaratish mumkin.</div>' : ''}
          <div class="chips" style="margin-bottom:12px">${presets}</div>
          <label class="field">Boshqa summa (so'm)
            <input id="amount" type="number" inputmode="numeric" min="${S.catalog?.topup?.minUzs || 5000}" step="1000" value="${prefill}" placeholder="Masalan: 50000" />
          </label>
          <div style="margin-top:14px"><button class="btn btn-primary" data-action="topup-create">Buyurtma yaratish</button></div>
          ${payBox}
        </section>

        <section class="panel">
          <h2>Balansdan xarid</h2>
          <p class="muted" style="margin:8px 0 14px">PRO va Coin ni do'kondan sotib oling. Pul balansdan yechiladi.</p>
          <a class="btn btn-gold" href="#/store">Do'konga o'tish</a>
          <div class="notice ok" style="margin-top:18px">Launcherda shu Telegram akkaunt bilan kiring: PRO va Coin avtomatik ochiladi.</div>
        </section>
      </div>

      <section class="section"><h2 style="margin-bottom:12px">Buyurtmalar tarixi</h2>${hist}</section>`;
  }

  function paymentBox(order) {
    const p = S.payment || {};
    return `<div class="pay-box" style="margin-top:20px" id="pay-box">
      <div><strong>${fmtUzs(order.amountUzs)}</strong> o'tkazing</div>
      ${p.configured ? `<div class="big">${esc(p.card)}</div><div class="muted small">${esc(p.holder || '')}</div>` : '<div class="muted">Karta raqami sozlanmagan.</div>'}
      <div class="notice">O'tkazma izohiga buyurtma kodini yozing: <strong class="mono">${esc(order.id)}</strong></div>
      <label class="field">Chek raqami yoki izoh (ixtiyoriy)
        <textarea id="receipt-note" rows="2" maxlength="300" placeholder="Masalan: tranzaksiya ID yoki ism"></textarea>
      </label>
      <div class="row">
        <button class="btn btn-primary" data-action="receipt" data-id="${esc(order.id)}">To'ladim</button>
        <button class="btn-link" data-action="topup-cancel" data-id="${esc(order.id)}">Bekor qilish</button>
      </div>
      <p class="muted small">Chek rasmini Telegram botga ham yuborishingiz mumkin (rasm izohiga ${esc(order.id)} deb yozing).</p>
    </div>`;
  }

  const LEGAL_NOTE = '<p class="notice" style="margin-top:24px">Bu matn namuna. Sayt egasi uni o\'z shartlariga moslab tekshirib chiqishi kerak.</p>';

  function rulesPage() {
    return `<article class="prose"><h1 style="font-size:2.4rem">Foydalanish qoidalari</h1>
      <h2>Xizmat haqida</h2><p>Hyper Launcher Minecraft Java Edition uchun mustaqil launcher. U Mojang Studios yoki Microsoft bilan bog'liq emas va ularning mahsuloti emas. O'yinning o'zi uchun litsenziya sizda bo'lishi kerak.</p>
      <h2>Akkaunt</h2><p>Akkaunt Telegram profilingizga bog'lanadi. Akkauntga kirish kodini boshqalarga bermang. Balans, Coin va PRO shu akkauntga tegishli va boshqasiga o'tkazilmaydi.</p>
      <h2>Balans, PRO va Coin</h2><ul>
        <li>Balans kartaga o'tkazma orqali to'ldiriladi va admin tasdiqlagandan keyin hisobga tushadi.</li>
        <li>PRO va Coin faqat balansdan sotib olinadi.</li>
        <li>Coin faqat launcherdagi kosmetika uchun ishlatiladi va pulga almashtirilmaydi.</li>
        <li>PRO muddati tugagach, PRO imkoniyatlar yopiladi. Sotib olingan Coin saqlanadi.</li>
      </ul>
      <h2>Taqiqlangan harakatlar</h2><p>Launcher yoki saytni buzish, balans, PRO yoki Coin ni soxtalashtirishga urinish, to'lov chekini soxtalashtirish akkauntni bloklashga olib keladi.</p>
      ${LEGAL_NOTE}</article>`;
  }
  function refundPage() {
    return `<article class="prose"><h1 style="font-size:2.4rem">Qaytarish siyosati</h1>
      <h2>Umumiy qoida</h2><p>Raqamli xizmat (PRO, Coin) sotib olingach, u darhol faollashadi, shuning uchun pul odatda qaytarilmaydi.</p>
      <h2>Qaytarish mumkin bo'lgan holatlar</h2><ul>
        <li>Pul o'tkazilgan, lekin balans 24 soat ichida to'ldirilmagan.</li>
        <li>Xizmat texnik xatolik sababli faollashmagan.</li>
        <li>Bir xil to'lov ikki marta o'tkazilgan.</li>
      </ul>
      <h2>Murojaat</h2><p>Buyurtma kodi va to'lov chekini yordam xizmatiga yuboring. Ko'rib chiqish muddati ish kunlarida bir necha soat.</p>
      ${LEGAL_NOTE}</article>`;
  }
  function privacyPage() {
    return `<article class="prose"><h1 style="font-size:2.4rem">Maxfiylik</h1>
      <h2>Qanday ma'lumot saqlanadi</h2><p>Telegram ID, username va ism, balans, Coin, PRO holati hamda buyurtmalar tarixi. Parol yoki bank karta ma'lumotlaringiz saqlanmaydi.</p>
      <h2>Nima uchun</h2><p>Xaridlaringizni akkauntga bog'lash va launcherda PRO imkoniyatlarni ochish uchun.</p>
      <h2>Uchinchi tomonlar</h2><p>Ma'lumotlar sotilmaydi. Kirish va xabarlar Telegram orqali amalga oshadi.</p>
      <h2>O'chirish</h2><p>Akkauntni o'chirish uchun yordam xizmatiga yozing.</p>
      ${LEGAL_NOTE}</article>`;
  }

  // ---------- router ----------
  const ROUTES = {
    '': { title: 'Hyper Launcher — Minecraft launcher', render: homePage },
    store: { title: "Do'kon — Hyper Launcher", render: storePage },
    account: { title: 'Kabinet — Hyper Launcher', render: accountPage },
    rules: { title: 'Foydalanish qoidalari — Hyper Launcher', render: rulesPage },
    refund: { title: 'Qaytarish siyosati — Hyper Launcher', render: refundPage },
    privacy: { title: 'Maxfiylik — Hyper Launcher', render: privacyPage }
  };

  function currentRoute() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [name, qs] = raw.split('?');
    return { name: ROUTES[name] ? name : '', query: new URLSearchParams(qs || '') };
  }

  function render() {
    const { name, query } = currentRoute();
    const route = ROUTES[name];
    document.title = route.title;
    const scene = window.HyperScene;
    if (scene) scene.unmountHero();
    view.innerHTML = route.render(query);
    view.classList.remove('view-enter');
    void view.offsetWidth;
    view.classList.add('view-enter');
    document.body.classList.toggle('is-home', name === '');
    document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === name));
    if (scene) {
      scene.hydrate(view);
      scene.reveal(view);
      if (name === '') scene.mountHero();
    }
  }

  async function navigate() {
    const { name } = currentRoute();
    if (name === 'account' || name === 'store') await loadAccount();
    render();
    window.scrollTo(0, 0);
  }

  // ---------- amallar ----------
  function stopPolling() {
    clearInterval(S.pollTimer);
    S.pollTimer = null;
  }

  async function startLogin() {
    try {
      const res = await api('/api/auth/start', { method: 'POST', body: { kind: 'web' } });
      S.login = res;
      render();
      stopPolling();
      S.pollTimer = setInterval(async () => {
        try {
          const p = await api(`/api/auth/poll?code=${encodeURIComponent(res.code)}`);
          if (p.status === 'verified') {
            stopPolling();
            setToken(p.token);
            S.login = null;
            await loadAccount();
            toast('Kirdingiz');
            render();
          } else if (p.status === 'expired') {
            stopPolling();
            S.login = null;
            toast('Kod muddati tugadi. Qaytadan urinib ko\'ring.', true);
            render();
          }
        } catch (_) {}
      }, 2000);
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function handle(action, el) {
    try {
      switch (action) {
        case 'login-start':
          return startLogin();
        case 'login-cancel':
          stopPolling();
          S.login = null;
          return render();
        case 'dev-verify':
          await api('/api/auth/dev-verify', { method: 'POST', body: { code: S.login.code, username: 'dev_player' } });
          return;
        case 'logout':
          await api('/api/me/logout', { method: 'POST', auth: true }).catch(() => {});
          setToken('');
          S.user = null;
          S.orders = [];
          return render();
        case 'preset':
          document.getElementById('amount').value = el.dataset.v;
          document.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === el));
          return;
        case 'topup-create': {
          const amount = Number(document.getElementById('amount').value);
          const res = await api('/api/topup/create', { method: 'POST', auth: true, body: { amountUzs: amount } });
          S.activeOrderId = res.order.id;
          await loadAccount();
          render();
          document.getElementById('pay-box')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        case 'receipt': {
          const note = document.getElementById('receipt-note').value;
          await api('/api/topup/receipt', { method: 'POST', auth: true, body: { orderId: el.dataset.id, note } });
          S.activeOrderId = null;
          await loadAccount();
          render();
          return toast("Qabul qilindi. Admin tekshirgach balans to'ldiriladi.");
        }
        case 'topup-cancel':
          await api('/api/topup/cancel', { method: 'POST', auth: true, body: { orderId: el.dataset.id } });
          S.activeOrderId = null;
          await loadAccount();
          return render();
        case 'buy': {
          if (!S.token || !S.user) {
            location.hash = '#/account';
            return toast('Xarid qilish uchun avval kiring', true);
          }
          const list = el.dataset.kind === 'pro' ? S.catalog.pro : S.catalog.coins;
          const item = list.find((i) => i.id === el.dataset.id);
          const title = item.name || `${item.coins + item.bonus} Coin`;
          if (S.user.balanceUzs < item.priceUzs) {
            const need = item.priceUzs - S.user.balanceUzs;
            toast(`Balans yetarli emas. Yana ${fmtUzs(need)} kerak.`, true);
            location.hash = `#/account?topup=${Math.ceil(need / 1000) * 1000}`;
            return;
          }
          if (!confirm(`${title}: ${fmtUzs(item.priceUzs)} balansdan yechiladi. Davom etasizmi?`)) return;
          const res = await api('/api/buy', { method: 'POST', auth: true, body: { kind: el.dataset.kind, itemId: el.dataset.id } });
          S.user = res.user;
          await loadAccount();
          render();
          return toast(`${title} faollashtirildi`);
        }
      }
    } catch (err) {
      toast(err.message, true);
    }
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (el) {
      e.preventDefault();
      handle(el.dataset.action, el);
    }
  });
  window.addEventListener('hashchange', navigate);

  (async () => {
    await loadPublic();
    await navigate();
  })();
})();
