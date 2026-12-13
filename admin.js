(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => `${Number(n).toLocaleString('en-US').replace(/,/g, ' ')} so'm`;
  const STATUS = { PENDING: "To'lov kutilmoqda", REVIEW: 'Tekshirilmoqda', PAID: "To'langan", REJECTED: 'Rad etilgan', CANCELLED: 'Bekor qilingan' };

  $('key').value = sessionStorage.getItem('hy_admin_key') || '';

  function show(msg, cls) {
    const el = $('msg');
    el.textContent = msg;
    el.className = 'notice ' + (cls || '');
    el.hidden = !msg;
  }

  async function call(path, method) {
    const res = await fetch(path, { method: method || 'GET', headers: { 'X-Admin-Key': $('key').value } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Xatolik (${res.status})`);
    return data;
  }

  async function load() {
    show('');
    try {
      const status = $('filter').value;
      const { orders } = await call(`/api/admin/orders${status ? '?status=' + status : ''}`);
      sessionStorage.setItem('hy_admin_key', $('key').value);
      $('tbl').hidden = false;
      $('rows').innerHTML = orders.length
        ? orders
            .map(
              (o) => `<tr>
          <td>${new Date(o.createdAt).toLocaleString('uz-UZ')}</td>
          <td class="mono">${esc(o.id)}</td>
          <td>${o.username ? '@' + esc(o.username) : esc(o.tgId)}</td>
          <td><strong>${fmt(o.amountUzs)}</strong></td>
          <td>${esc(o.note || '')}</td>
          <td><span class="status ${esc(o.status)}">${STATUS[o.status] || esc(o.status)}</span></td>
          <td>${['PENDING', 'REVIEW'].includes(o.status) ? `<button class="btn btn-primary btn-sm" data-do="approve" data-id="${esc(o.id)}">Tasdiqlash</button> <button class="btn btn-ghost btn-sm" data-do="reject" data-id="${esc(o.id)}">Rad etish</button>` : ''}</td>
        </tr>`
            )
            .join('')
        : '<tr><td colspan="7" class="muted">Buyurtmalar yo\'q</td></tr>';
    } catch (err) {
      $('tbl').hidden = true;
      show(err.message, 'err');
    }
  }

  $('load').addEventListener('click', load);
  $('filter').addEventListener('change', load);
  $('rows').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-do]');
    if (!b) return;
    const verb = b.dataset.do === 'approve' ? 'tasdiqlash' : 'rad etish';
    if (!confirm(`Buyurtma ${b.dataset.id} ni ${verb}ni xohlaysizmi?`)) return;
    try {
      await call(`/api/admin/orders/${b.dataset.id}/${b.dataset.do}`, 'POST');
      show(`Buyurtma ${b.dataset.id}: bajarildi`, 'ok');
      load();
    } catch (err) {
      show(err.message, 'err');
    }
  });
  if ($('key').value) load();
})();
