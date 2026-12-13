const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// DB fayli joyi: PORTAL_DATA_DIR (serverda doimiy xotira/Volume ulanganda) yoki web-portal/data
function dataDir() {
  return process.env.PORTAL_DATA_DIR || path.join(__dirname, 'data');
}
function dbPath() {
  return path.join(dataDir(), 'portal-db.json');
}

const EMPTY_DB = () => ({
  users: {}, // tgId -> user
  sessions: {}, // sha256(token) -> { tgId, kind, createdAt }
  codes: {}, // code -> { kind, status, tgId, expiresAt, tokenIssued }
  orders: [] // topup va xarid yozuvlari
});

function readDb() {
  fs.mkdirSync(dataDir(), { recursive: true });
  const file = dbPath();
  if (!fs.existsSync(file)) return EMPTY_DB();
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    // Eski (Minecraft nik bo'yicha) format: xavfsizlik uchun ishlatilmaydi, nusxasi saqlanadi
    if (parsed && parsed.linkCodes !== undefined) {
      fs.copyFileSync(file, `${file}.old-format-${Date.now()}`);
      return EMPTY_DB();
    }
    return { ...EMPTY_DB(), ...parsed };
  } catch (err) {
    // Buzilgan faylni yo'qotmaslik uchun nusxa saqlaymiz
    try {
      fs.copyFileSync(file, `${file}.broken-${Date.now()}`);
    } catch (_) {}
    return EMPTY_DB();
  }
}

// Yozish: avval vaqtinchalik faylga, keyin almashtirish (elektr o'chsa ham fayl buzilmaydi)
function writeDb(db) {
  fs.mkdirSync(dataDir(), { recursive: true });
  const file = dbPath();
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function sha256(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex');
}

function getOrCreateUser(db, tg) {
  const id = String(tg.id);
  if (!db.users[id]) {
    db.users[id] = {
      tgId: id,
      username: tg.username || null,
      firstName: tg.firstName || 'Player',
      balanceUzs: 0,
      coins: 0,
      proPlan: null, // 'monthly' | 'yearly' | 'lifetime'
      proExpiresAt: null, // ms; umrbod uchun null
      ownedCosmetics: [],
      createdAt: Date.now()
    };
  } else {
    if (tg.username) db.users[id].username = tg.username;
    if (tg.firstName) db.users[id].firstName = tg.firstName;
  }
  return db.users[id];
}

function isProActive(user, now = Date.now()) {
  if (!user || !user.proPlan) return false;
  if (user.proPlan === 'lifetime') return true;
  return Boolean(user.proExpiresAt && user.proExpiresAt > now);
}

function publicUser(user) {
  const active = isProActive(user);
  return {
    tgId: user.tgId,
    username: user.username,
    firstName: user.firstName,
    balanceUzs: user.balanceUzs,
    coins: user.coins,
    isPro: active,
    proPlan: active ? user.proPlan : null,
    proExpiresAt: active && user.proPlan !== 'lifetime' ? user.proExpiresAt : null,
    ownedCosmetics: user.ownedCosmetics || []
  };
}

function cleanupExpired(db, now = Date.now()) {
  for (const [code, entry] of Object.entries(db.codes)) {
    if (entry.expiresAt < now - 60 * 1000) delete db.codes[code];
  }
  const maxAge = 90 * 24 * 3600 * 1000;
  for (const [key, s] of Object.entries(db.sessions)) {
    if (s.createdAt < now - maxAge) delete db.sessions[key];
  }
}

module.exports = {
  dataDir,
  dbPath,
  readDb,
  writeDb,
  sha256,
  getOrCreateUser,
  isProActive,
  publicUser,
  cleanupExpired
};
