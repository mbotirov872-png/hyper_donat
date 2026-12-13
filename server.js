const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// .env faylini (web-portal/.env) o'qiymiz — tashqi kutubxonasiz
(function loadEnv() {
  const file = path.join(__dirname, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
})();

const { readDb, writeDb, cleanupExpired } = require('./db');
const logic = require('./logic');
const { createBot, createTelegramApi } = require('./telegramBot');

const PORT = Number(process.env.PORTAL_PORT || process.env.PORT || 4000);
const cfg = () => ({
  botToken: process.env.TELEGRAM_BOT_TOKEN || '',
  botUsername: (process.env.TELEGRAM_BOT_USERNAME || '').replace(/^@/, ''),
  adminKey: process.env.ADMIN_KEY || '',
  adminTgIds: (process.env.ADMIN_TG_IDS || '').split(',').map((s) => s.trim()).filter(Boolean),
  card: process.env.PAYMENT_CARD || '',
  cardHolder: process.env.PAYMENT_HOLDER || '',
  downloadUrl: process.env.LAUNCHER_DOWNLOAD_URL || '',
  telegramChannel: process.env.TELEGRAM_CHANNEL_URL || '',
  support: process.env.SUPPORT_TELEGRAM_URL || '',
  trustProxy: process.env.TRUST_PROXY === '1',
  dev: process.env.PORTAL_DEV !== '0'
});

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
};

function sendJson(res, status, payload) {
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let tooBig = false;
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > limit) {
        tooBig = true;
        raw = '';
      }
    });
    req.on('end', () => {
      if (tooBig) return reject(new logic.PortalError(413, "So'rov juda katta"));
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new logic.PortalError(400, "Noto'g'ri JSON"));
      }
    });
    req.on('error', reject);
  });
}

// Oddiy xotiradagi tezlik cheklovi: (IP + guruh) bo'yicha
const hits = new Map();
function rateLimited(key, max, windowMs) {
  const now = Date.now();
  const entry = hits.get(key) || [];
  const fresh = entry.filter((t) => now - t < windowMs);
  fresh.push(now);
  hits.set(key, fresh);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > windowMs) hits.delete(k);
  return fresh.length > max;
}

function clientIp(req) {
  if (cfg().trustProxy && req.headers['x-forwarded-for']) return String(req.headers['x-forwarded-for']).split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function bearer(req) {
  const h = String(req.headers['authorization'] || '');
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}

function isLocalRequest(req) {
  const ip = (req.socket && req.socket.remoteAddress) || '';
  const host = String(req.headers.host || '').split(':')[0];
  const local = ip === '::1' || ip === '127.0.0.1' || ip === '::ffff:127.0.0.1';
  return local && (host === 'localhost' || host === '127.0.0.1') && !req.headers['x-forwarded-for'];
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function createServer({ bot: injectedBot } = {}) {
  const publicDir = path.join(__dirname, 'public');
  let bot = injectedBot || null;

  function getBot() {
    if (bot) return bot;
    const c = cfg();
    if (!c.botToken) return null;
    bot = createBot({ api: createTelegramApi(c.botToken), adminIds: c.adminTgIds, readDb, writeDb, logic });
    return bot;
  }

  function authUser(req, db) {
    const user = logic.authFromToken(db, bearer(req));
    if (!user) throw new logic.PortalError(401, 'Kirish talab qilinadi');
    return user;
  }

  function serveStatic(req, res, pathname) {
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const full = path.resolve(publicDir, rel);
    if (full.startsWith(publicDir + path.sep) && fs.existsSync(full) && fs.statSync(full).isFile()) {
      res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream' });
      return fs.createReadStream(full).pipe(res);
    }
    if (path.extname(pathname)) {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Topilmadi');
    }
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': MIME['.html'] });
    return fs.createReadStream(path.join(publicDir, 'index.html')).pipe(res);
  }

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;
    const ip = clientIp(req);
    const c = cfg();

    try {
      // ---------- Ochiq ma'lumotlar ----------
      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, service: 'Hyper Launcher Portal', botConfigured: Boolean(c.botToken) });
      }

      if (pathname === '/api/config' && req.method === 'GET') {
        let downloadReady = Boolean(c.downloadUrl);
        if (!downloadReady) {
          const dist = path.join(__dirname, '..', 'dist-electron');
          downloadReady = fs.existsSync(dist) && fs.readdirSync(dist).some((f) => f.toLowerCase().endsWith('.exe'));
        }
        return sendJson(res, 200, {
          botConfigured: Boolean(c.botToken),
          botUsername: c.botUsername,
          paymentConfigured: Boolean(c.card),
          devLogin: !c.botToken && c.dev && isLocalRequest(req),
          downloadReady,
          telegramChannel: c.telegramChannel,
          support: c.support
        });
      }

      if (pathname === '/api/catalog' && req.method === 'GET') {
        return sendJson(res, 200, logic.CATALOG);
      }

      // ---------- Yuklab olish ----------
      if (pathname === '/download/launcher' && req.method === 'GET') {
        if (c.downloadUrl && /^https:\/\//i.test(c.downloadUrl)) {
          res.writeHead(302, { Location: c.downloadUrl });
          return res.end();
        }
        const dist = path.join(__dirname, '..', 'dist-electron');
        if (fs.existsSync(dist)) {
          const exe = fs
            .readdirSync(dist)
            .filter((f) => f.toLowerCase().endsWith('.exe'))
            .sort((a, b) => Number(b.toLowerCase().includes('setup')) - Number(a.toLowerCase().includes('setup')))[0];
          if (exe) {
            const full = path.join(dist, exe);
            res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': fs.statSync(full).size, 'Content-Disposition': `attachment; filename="${exe}"` });
            return fs.createReadStream(full).pipe(res);
          }
        }
        res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end("Launcher fayli hali yuklanmagan. Tez orada qo'shiladi.");
      }

      // ---------- Kirish (Telegram bot kodi) ----------
      if (pathname === '/api/auth/start' && req.method === 'POST') {
        if (rateLimited(`start:${ip}`, 20, 10 * 60 * 1000)) throw new logic.PortalError(429, "Juda ko'p urinish. Bir ozdan keyin qayta urinib ko'ring.");
        const body = await readBody(req);
        const db = readDb();
        cleanupExpired(db);
        const { code, expiresInSec } = logic.createLoginCode(db, body.kind);
        writeDb(db);
        return sendJson(res, 200, {
          code,
          expiresInSec,
          botUsername: c.botUsername,
          botConfigured: Boolean(c.botToken),
          deepLink: c.botUsername ? `https://t.me/${c.botUsername}?start=${code}` : null
        });
      }

      if (pathname === '/api/auth/poll' && req.method === 'GET') {
        if (rateLimited(`poll:${ip}`, 200, 10 * 60 * 1000)) throw new logic.PortalError(429, "Juda ko'p so'rov");
        const db = readDb();
        const result = logic.pollLogin(db, url.searchParams.get('code'));
        if (result.status === 'verified') writeDb(db);
        return sendJson(res, 200, result);
      }

      // Faqat bot TOKENI YO'Q va faqat shu kompyuterdan: lokal sinov uchun
      if (pathname === '/api/auth/dev-verify' && req.method === 'POST') {
        if (c.botToken || !c.dev || !isLocalRequest(req)) throw new logic.PortalError(403, 'Bu imkoniyat o‘chirilgan');
        const body = await readBody(req);
        const name = String(body.username || 'dev_player').replace(/[^A-Za-z0-9_]/g, '').slice(0, 32) || 'dev_player';
        const id = `dev-${name.toLowerCase()}`;
        const db = readDb();
        logic.verifyLoginCode(db, body.code, { id, username: name, firstName: name });
        writeDb(db);
        return sendJson(res, 200, { ok: true });
      }

      // ---------- Akkaunt ----------
      if (pathname === '/api/me' && req.method === 'GET') {
        const db = readDb();
        const user = authUser(req, db);
        return sendJson(res, 200, { user: logic.publicUser(user) });
      }

      if (pathname === '/api/me/logout' && req.method === 'POST') {
        const db = readDb();
        logic.logout(db, bearer(req));
        writeDb(db);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/orders' && req.method === 'GET') {
        const db = readDb();
        const user = authUser(req, db);
        return sendJson(res, 200, {
          orders: logic.userOrders(db, user),
          payment: { configured: Boolean(c.card), card: c.card, holder: c.cardHolder }
        });
      }

      // ---------- Balans to'ldirish ----------
      if (pathname === '/api/topup/create' && req.method === 'POST') {
        const body = await readBody(req);
        const db = readDb();
        const user = authUser(req, db);
        const order = logic.createTopup(db, user, body.amountUzs);
        writeDb(db);
        return sendJson(res, 200, {
          order,
          payment: { configured: Boolean(c.card), card: c.card, holder: c.cardHolder, reference: order.id, amountUzs: order.amountUzs }
        });
      }

      if (pathname === '/api/topup/receipt' && req.method === 'POST') {
        if (rateLimited(`receipt:${ip}`, 30, 60 * 60 * 1000)) throw new logic.PortalError(429, "Juda ko'p so'rov");
        const body = await readBody(req);
        const db = readDb();
        const user = authUser(req, db);
        const order = logic.submitReceipt(db, user, String(body.orderId || ''), body.note);
        writeDb(db);
        const b = getBot();
        if (b) b.notifyAdminsReview(order).catch(() => {});
        return sendJson(res, 200, { order });
      }

      if (pathname === '/api/topup/cancel' && req.method === 'POST') {
        const body = await readBody(req);
        const db = readDb();
        const user = authUser(req, db);
        const order = logic.cancelTopup(db, user, String(body.orderId || ''));
        writeDb(db);
        return sendJson(res, 200, { order });
      }

      // ---------- Xarid (balansdan) ----------
      if (pathname === '/api/buy' && req.method === 'POST') {
        const body = await readBody(req);
        const db = readDb();
        const user = authUser(req, db);
        const order = logic.buy(db, user, body.kind, body.itemId);
        writeDb(db);
        return sendJson(res, 200, { order, user: logic.publicUser(user) });
      }

      if (pathname === '/api/me/cosmetic' && req.method === 'POST') {
        const body = await readBody(req);
        const db = readDb();
        const user = authUser(req, db);
        const result = logic.buyCosmetic(db, user, String(body.itemId || ''));
        writeDb(db);
        return sendJson(res, 200, { ...result, user: logic.publicUser(user) });
      }

      // ---------- Admin ----------
      if (pathname.startsWith('/api/admin/')) {
        if (rateLimited(`admin:${ip}`, 120, 10 * 60 * 1000)) throw new logic.PortalError(429, "Juda ko'p so'rov");
        if (c.adminKey.length < 12) throw new logic.PortalError(503, "Admin paneli o'chirilgan: .env ga kamida 12 belgili ADMIN_KEY yozing");
        if (!safeEqual(req.headers['x-admin-key'] || '', c.adminKey)) throw new logic.PortalError(401, "Admin kaliti noto'g'ri");

        if (pathname === '/api/admin/orders' && req.method === 'GET') {
          const db = readDb();
          const status = url.searchParams.get('status');
          const list = db.orders.filter((o) => o.type === 'topup' && (!status || o.status === status)).slice(-100).reverse();
          return sendJson(res, 200, { orders: list });
        }
        const m = pathname.match(/^\/api\/admin\/orders\/([A-Z0-9-]+)\/(approve|reject)$/);
        if (m && req.method === 'POST') {
          const db = readDb();
          const fn = m[2] === 'approve' ? logic.approveTopup : logic.rejectTopup;
          const result = fn(db, m[1], 'admin-panel');
          writeDb(db);
          const b = getBot();
          if (b && !result.already) {
            const text =
              m[2] === 'approve'
                ? `✅ Balansingiz ${result.order.amountUzs.toLocaleString('en-US')} so'm ga to'ldirildi.`
                : `❌ Buyurtma ${result.order.id} rad etildi.`;
            b.notifyUser(result.order.tgId, text).catch(() => {});
          }
          return sendJson(res, 200, { order: result.order });
        }
        throw new logic.PortalError(404, 'Topilmadi');
      }

      if (pathname.startsWith('/api/')) throw new logic.PortalError(404, 'Topilmadi');
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new logic.PortalError(405, 'Metod ruxsat etilmagan');

      return serveStatic(req, res, pathname);
    } catch (err) {
      const status = err instanceof logic.PortalError ? err.status : 500;
      if (status === 500) console.error('Server xatoligi:', err);
      return sendJson(res, status, { error: status === 500 ? 'Ichki server xatoligi' : err.message });
    }
  });
}

if (require.main === module) {
  const server = createServer();
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') console.error(`Port ${PORT} band! Sayt allaqachon ishlayotgan bo'lishi mumkin: http://localhost:${PORT}`);
    else console.error('Server xatoligi:', err.message);
  });
  server.listen(PORT, () => {
    const c = cfg();
    console.log(`Hyper Launcher sayti: http://localhost:${PORT}`);
    if (c.botToken) {
      const b = createBot({ api: createTelegramApi(c.botToken), adminIds: c.adminTgIds, readDb, writeDb, logic });
      b.startPolling();
      console.log(`Telegram bot ishga tushdi (@${c.botUsername || '?'}). Adminlar: ${c.adminTgIds.length}`);
    } else {
      console.log("Telegram bot tokeni yo'q: lokal sinov rejimi (faqat shu kompyuterdan botsiz kirish mumkin).");
    }
    if (c.adminKey.length < 12) console.log("Eslatma: admin paneli o'chiq. Yoqish uchun web-portal/.env ga ADMIN_KEY=<kamida 12 belgi> yozing.");
  });
}

module.exports = { createServer };
