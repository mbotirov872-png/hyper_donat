const https = require('https');

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function fmtUzs(n) {
  return `${Number(n || 0).toLocaleString('en-US').replace(/,/g, ' ')} so'm`;
}

// Telegram Bot API ga oddiy so'rov. Testlarda bu funksiya almashtiriladi.
function createTelegramApi(botToken) {
  return function api(method, payload = {}, timeoutMs = 30000) {
    return new Promise((resolve) => {
      const body = JSON.stringify(payload);
      const req = https.request(
        `https://api.telegram.org/bot${botToken}/${method}`,
        { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, timeout: timeoutMs },
        (res) => {
          let raw = '';
          res.setEncoding('utf8');
          res.on('data', (c) => (raw += c));
          res.on('end', () => {
            try {
              resolve(JSON.parse(raw));
            } catch {
              resolve({ ok: false, result: null });
            }
          });
        }
      );
      req.on('error', () => resolve({ ok: false, result: null }));
      req.on('timeout', () => req.destroy());
      req.write(body);
      req.end();
    });
  };
}

function createBot({ api, adminIds = [], readDb, writeDb, logic, siteUrl = '' }) {
  const admins = new Set(adminIds.map(String));
  let stopped = false;

  const say = (chatId, text, extra = {}) => api('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra });

  function reviewKeyboard(orderId) {
    return {
      inline_keyboard: [
        [
          { text: '✅ Tasdiqlash', callback_data: `ok:${orderId}` },
          { text: '❌ Rad etish', callback_data: `no:${orderId}` }
        ]
      ]
    };
  }

  // To'lov cheki tekshiruvga tushganda adminlarga xabar
  async function notifyAdminsReview(order) {
    const text =
      `🧾 <b>Yangi to'lov tekshiruvi</b>\n\n` +
      `Buyurtma: <code>${escapeHtml(order.id)}</code>\n` +
      `Foydalanuvchi: ${order.username ? '@' + escapeHtml(order.username) : escapeHtml(order.tgId)} (<code>${escapeHtml(order.tgId)}</code>)\n` +
      `Summa: <b>${fmtUzs(order.amountUzs)}</b>\n` +
      `Izoh: ${escapeHtml(order.note || '—')}`;
    for (const id of admins) await say(id, text, { reply_markup: reviewKeyboard(order.id) });
  }

  async function notifyUser(tgId, text) {
    return say(tgId, text);
  }

  async function handleLoginCode(msg, code) {
    const from = msg.from || {};
    try {
      const db = readDb();
      const user = logic.verifyLoginCode(db, code, { id: from.id, username: from.username, firstName: from.first_name });
      writeDb(db);
      await say(
        msg.chat.id,
        `✅ <b>Tasdiqlandi!</b>\nTelegram akkauntingiz Hyper Launcher bilan bog'landi${user.username ? ' (@' + escapeHtml(user.username) + ')' : ''}.\nEndi sayt yoki launcherga qaytishingiz mumkin.`
      );
    } catch (err) {
      await say(msg.chat.id, `❌ ${escapeHtml(err.message)}\nSaytdan yoki launcherdan yangi kod oling.`);
    }
  }

  async function handleReceiptPhoto(msg) {
    const caption = String(msg.caption || '').trim().toUpperCase();
    const match = caption.match(/HY-[A-Z0-9]{6}/);
    if (!match) {
      return say(msg.chat.id, "Chekni yuborayotganda rasm izohiga buyurtma kodini yozing. Masalan: <code>HY-AB12CD</code>");
    }
    const db = readDb();
    const order = db.orders.find((o) => o.id === match[0] && o.tgId === String(msg.from.id));
    if (!order || order.type !== 'topup') return say(msg.chat.id, "Bu kod bilan sizning buyurtmangiz topilmadi.");
    try {
      const user = db.users[order.tgId];
      logic.submitReceipt(db, user, order.id, 'Chek rasmi botga yuborildi');
      writeDb(db);
    } catch (err) {
      return say(msg.chat.id, `❌ ${escapeHtml(err.message)}`);
    }
    for (const id of admins) await api('forwardMessage', { chat_id: id, from_chat_id: msg.chat.id, message_id: msg.message_id });
    await notifyAdminsReview({ ...order, note: 'Chek rasmi botga yuborildi' });
    return say(msg.chat.id, `🕒 Chek qabul qilindi. Buyurtma <code>${escapeHtml(order.id)}</code> tekshirilmoqda. Tasdiqlangach xabar keladi.`);
  }

  async function handleCallback(cb) {
    const from = cb.from || {};
    if (!admins.has(String(from.id))) {
      return api('answerCallbackQuery', { callback_query_id: cb.id, text: "Sizda ruxsat yo'q", show_alert: true });
    }
    const [action, orderId] = String(cb.data || '').split(':');
    const db = readDb();
    try {
      if (action === 'ok') {
        const { order, user, already } = logic.approveTopup(db, orderId, `tg:${from.id}`);
        writeDb(db);
        await api('answerCallbackQuery', { callback_query_id: cb.id, text: already ? 'Allaqachon tasdiqlangan' : 'Tasdiqlandi' });
        if (!already) await notifyUser(order.tgId, `✅ Balansingiz <b>${fmtUzs(order.amountUzs)}</b> ga to'ldirildi.\nJoriy balans: <b>${fmtUzs(user.balanceUzs)}</b>`);
        if (cb.message) await api('editMessageReplyMarkup', { chat_id: cb.message.chat.id, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } });
      } else if (action === 'no') {
        const { order } = logic.rejectTopup(db, orderId, `tg:${from.id}`);
        writeDb(db);
        await api('answerCallbackQuery', { callback_query_id: cb.id, text: 'Rad etildi' });
        await notifyUser(order.tgId, `❌ Buyurtma <code>${escapeHtml(order.id)}</code> rad etildi. Savol bo'lsa, yordam xizmatiga yozing.`);
        if (cb.message) await api('editMessageReplyMarkup', { chat_id: cb.message.chat.id, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } });
      }
    } catch (err) {
      await api('answerCallbackQuery', { callback_query_id: cb.id, text: err.message, show_alert: true });
    }
  }

  async function handleUpdate(upd) {
    if (upd.callback_query) return handleCallback(upd.callback_query);
    const msg = upd.message;
    if (!msg || !msg.from || msg.chat.type !== 'private') return;

    if (msg.photo && msg.photo.length) return handleReceiptPhoto(msg);
    const text = String(msg.text || '').trim();
    if (!text) return;

    const codeMatch = text.toUpperCase().match(/HY-[A-Z0-9]{8}/);
    if (text.startsWith('/start') || codeMatch) {
      if (codeMatch) return handleLoginCode(msg, codeMatch[0]);
      return say(
        msg.chat.id,
        `Assalomu alaykum! <b>Hyper Launcher</b> botiga xush kelibsiz.\n\nAkkauntni bog'lash uchun saytdagi yoki launcherdagi kodni yuboring (masalan: <code>HY-AB12CD34</code>).\n\n/balans — balans va PRO holati`
      );
    }
    if (text.startsWith('/balans')) {
      const db = readDb();
      const user = db.users[String(msg.from.id)];
      if (!user) return say(msg.chat.id, "Hali akkaunt bog'lanmagan. Saytdan kod oling va shu yerga yuboring.");
      const pub = logic.publicUser(user);
      const pro = pub.isPro ? `👑 PRO: ${pub.proPlan === 'lifetime' ? 'umrbod' : 'faol'}` : 'PRO: yo\'q';
      return say(msg.chat.id, `💰 Balans: <b>${fmtUzs(pub.balanceUzs)}</b>\n🪙 Coin: <b>${pub.coins}</b>\n${pro}`);
    }
  }

  async function startPolling(log = console.log) {
    let offset = 0;
    let backoff = 1000;
    while (!stopped) {
      const data = await api('getUpdates', { timeout: 25, offset, allowed_updates: ['message', 'callback_query'] }, 35000);
      if (!data || !data.ok || !Array.isArray(data.result)) {
        await new Promise((r) => setTimeout(r, backoff));
        backoff = Math.min(backoff * 2, 30000);
        continue;
      }
      backoff = 1000;
      for (const upd of data.result) {
        offset = upd.update_id + 1;
        try {
          await handleUpdate(upd);
        } catch (err) {
          log('Bot xatosi:', err.message);
        }
      }
    }
  }

  return { handleUpdate, startPolling, stop: () => (stopped = true), notifyAdminsReview, notifyUser };
}

module.exports = { createBot, createTelegramApi, escapeHtml, fmtUzs };
