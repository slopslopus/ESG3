'use strict';

const API = '';
const LS = { access: 'vp_access', refresh: 'vp_refresh', user: 'vp_user' };

function loadStoredUser() {
  try {
    const raw = localStorage.getItem(LS.user);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (_) {
    // Corrupt localStorage (e.g. half-written JSON) must not brick boot: self-heal.
    try { localStorage.removeItem(LS.user); } catch (_) {}
    try { localStorage.removeItem(LS.access); } catch (_) {}
    try { localStorage.removeItem(LS.refresh); } catch (_) {}
    return null;
  }
}
const state = {
  user: loadStoredUser(),
  reqPage: 0, usersPage: 0, auditPage: 0,
  lastReqFilter: null,
  currentReqId: null,
  employees: [],
  permanentDeleteEnabled: false,
  reqTotal: 1, usersTotal: 1, auditTotal: 1,
  mustChangePassword: false,
  reqSeq: 0, usersSeq: 0, auditSeq: 0,
};
let refreshPromise = null;

function roles() { return (state.user && state.user.roles) || []; }
function isAdmin() { return roles().includes('ADMIN'); }
function canEdit() { return roles().includes('OPERATOR') || isAdmin(); }

function show(screen) {
  // Role gate: unauthorized screens redirect to requests (never render admin UI to non-admin).
  if ((screen === 'users' || screen === 'audit') && !isAdmin()) screen = state.user ? 'requests' : 'login';
  if (screen === 'csv' && state.user && !canEdit()) screen = 'requests';
  if (screen !== 'login' && !state.user && !localStorage.getItem(LS.access)) screen = 'login';
  // Leaving users screen clears the one-time temporary password from the display.
  if (screen !== 'users') {
    const tp = document.getElementById('usersTempPw');
    if (tp) tp.textContent = '';
  }
  document.querySelectorAll('.screen').forEach(s => s.hidden = true);
  const el = document.getElementById('screen-' + screen);
  if (el) el.hidden = false;
  document.querySelectorAll('#tabs [data-screen]').forEach(b => {
    b.classList.toggle('active', b.dataset.screen === screen);
  });
}

function applyRoleVisibility() {
  const admin = isAdmin(), edit = canEdit();
  document.querySelectorAll('[data-role="ADMIN"]').forEach(el => {
    el.style.display = admin ? '' : 'none';
  });
  document.querySelectorAll('[data-role-op]').forEach(el => {
    el.hidden = !edit;
  });
  document.querySelectorAll('#tabs [data-screen]').forEach(b => {
    if (b.dataset.role === 'ADMIN' && !admin) b.style.display = 'none';
    else b.style.display = '';
  });
  applyDeletePermVisibility();
}

async function refreshConfig() {
  try {
    const res = await api('/api/config');
    const data = await jsonOrThrow(res, 'Конфиг');
    state.permanentDeleteEnabled = data.permanentDeleteEnabled === true;
  } catch (_) {
    state.permanentDeleteEnabled = false;
  }
  applyDeletePermVisibility();
}

function applyDeletePermVisibility() {
  const btn = document.getElementById('cardDeletePerm');
  if (btn) btn.style.display = (isAdmin() && state.permanentDeleteEnabled) ? '' : 'none';
}

function withSubmitLock(form, fn) {
  return async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      await fn(e);
    } finally {
      if (btn) btn.disabled = false;
    }
  };
}
function setLoggedIn(user) {
  state.user = user;
  localStorage.setItem(LS.user, JSON.stringify(user));
  document.getElementById('tabs').hidden = false;
  document.getElementById('logoutBtn').hidden = false;
  document.getElementById('changePwBtn').hidden = false;
  document.getElementById('userbox').hidden = false;
  document.getElementById('username').textContent = user.name || user.email || '';
  document.getElementById('userrole').textContent = '(' + roles().join(',') + ')';
  applyRoleVisibility();
  refreshConfig();
}

function logoutLocal() {
  Object.values(LS).forEach(k => localStorage.removeItem(k));
  state.user = null;
  state.mustChangePassword = false;
  state.reqPage = 0; state.usersPage = 0; state.auditPage = 0;
  state.lastReqFilter = null;
  state.currentReqId = null;
  state.employees = [];
  refreshPromise = null;
  document.getElementById('tabs').hidden = true;
  document.getElementById('logoutBtn').hidden = true;
  document.getElementById('changePwBtn').hidden = true;
  document.getElementById('changePwOverlay').hidden = true;
  document.getElementById('userbox').hidden = true;
  try { document.getElementById('usersTempPw').textContent = ''; } catch (_) {}
  for (const id of ['loginForm', 'reqFilters', 'reqForm', 'noteForm', 'empForm', 'userForm', 'csvPreviewForm', 'csvApplyForm', 'auditFilters']) {
    try { document.getElementById(id).reset(); } catch (_) {}
  }
  for (const sel of ['#reqTable tbody', '#empTable tbody', '#usersTable tbody', '#auditTable tbody', '#notesList']) {
    try { document.querySelector(sel).innerHTML = ''; } catch (_) {}
  }
  for (const id of ['loginError', 'reqError', 'reqInfo', 'cardError', 'cardInfo', 'empError', 'csvApplyInfo', 'csvPreviewInfo', 'anError', 'usersError', 'auditError']) {
    try { document.getElementById(id).textContent = ''; } catch (_) {}
  }
  show('login');
}

function needPasswordChange() {
  document.getElementById('mustChangeBox').hidden = false;
  document.getElementById('tabs').hidden = true;
  document.getElementById('userbox').hidden = true;
  show('login');
}

function genCorrelationId() {
  try {
    if (crypto.randomUUID) return crypto.randomUUID();
  } catch (_) {}
  try {
    if (crypto.getRandomValues) {
      const b = new Uint8Array(16);
      crypto.getRandomValues(b);
      b[6] = (b[6] & 0x0f) | 0x40;
      b[8] = (b[8] & 0x3f) | 0x80;
      const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
      return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
    }
  } catch (_) {}
  return 'cid-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e9).toString(36);
}
function parseJwt(token) {
  try {
    const part = String(token).split('.')[1];
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(b64));
  } catch (_) { return null; }
}
function syncMcpIdentity() {
  // mcp identity is carried explicitly in state (decoded from the JWT claim), not inferred.
  const t = localStorage.getItem(LS.access);
  const claims = t ? parseJwt(t) : null;
  state.mustChangePassword = !!(claims && claims.mcp === true);
  return state.mustChangePassword;
}
async function api(path, opts = {}, retried = false) {
  const headers = Object.assign({}, opts.headers || {});
  const token = localStorage.getItem(LS.access);
  if (token) headers['Authorization'] = 'Bearer ' + token;
  if (opts.body !== undefined && !(opts.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  headers['X-Correlation-ID'] = genCorrelationId();
  const { _retried, ...rest } = opts;
  const retriedFlag = retried || _retried === true;
  let res = await fetch(API + path, Object.assign({}, rest, { headers }));
  if (res.status === 403) {
    let msg = '';
    try { msg = (await res.clone().json()).message || ''; } catch (_) {}
    if (msg === 'Password change required') {
      syncMcpIdentity();
      needPasswordChange();
      // Dedicated error: callers display ex.message verbatim, so no ctx prefix here (no double message).
      throw new Error('Требуется смена пароля');
    }
  }
  if (res.status === 401 && !retriedFlag && !path.startsWith('/api/auth/')) {
    const ok = await tryRefresh();
    if (ok) {
      return api(path, rest, true);
    } else {
      logoutLocal();
      throw new Error('Сессия истекла, войдите заново');
    }
  }
  return res;
}

async function tryRefresh() {
  // Single-flight: concurrent 401s share one refresh promise.
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const rt = localStorage.getItem(LS.refresh);
    if (!rt) return false;
    const res = await fetch(API + '/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: rt }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    localStorage.setItem(LS.access, data.accessToken);
    localStorage.setItem(LS.refresh, data.refreshToken);
    syncMcpIdentity();
    return true;
  })();
  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

async function jsonOrThrow(res, ctx) {
  if (!res.ok) {
    let msg = 'HTTP ' + res.status;
    try { const e = await res.json(); msg = e.message || msg; } catch (_) {}
    if (res.status === 409) msg = 'Конфликт версий, обновите карточку: ' + msg;
    if (ctx) msg = ctx + ': ' + msg;
    throw new Error(msg);
  }
  if (res.status === 204) return null;
  const ct = res.headers.get('content-type') || '';
  return ct.includes('json') ? res.json() : res.text();
}

document.getElementById('loginForm').addEventListener('submit', withSubmitLock(document.getElementById('loginForm'), async (e) => {
  const fd = new FormData(e.target);
  const err = document.getElementById('loginError');
  err.textContent = '';
  err.className = 'error';
  try {
    const res = await fetch(API + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: fd.get('email'), password: fd.get('password') }),
    });
    const data = await jsonOrThrow(res, 'Вход');
    localStorage.setItem(LS.access, data.accessToken);
    localStorage.setItem(LS.refresh, data.refreshToken);
    if (data.mustChangePassword) {
      needPasswordChange();
    } else {
      setLoggedIn(data.user);
      document.getElementById('mustChangeBox').hidden = true;
      show('requests');
      loadRequests();
    }
  } catch (ex) { err.textContent = ex.message; }
}));

document.getElementById('changePwForm').addEventListener('submit', withSubmitLock(document.getElementById('changePwForm'), async (e) => {
  const fd = new FormData(e.target);
  const err = document.getElementById('changePwError');
  err.textContent = '';
  try {
    const res = await api('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ oldPassword: fd.get('oldPassword'), newPassword: fd.get('newPassword') }),
    });
    await jsonOrThrow(res, 'Смена пароля');
    document.getElementById('mustChangeBox').hidden = true;
    e.target.reset();
    const relogin = await fetch(API + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: document.querySelector('#loginForm [name="email"]').value,
        password: fd.get('newPassword'),
      }),
    });
    const loginData = await jsonOrThrow(relogin, 'Вход');
    localStorage.setItem(LS.access, loginData.accessToken);
    localStorage.setItem(LS.refresh, loginData.refreshToken);
    const me = await api('/api/auth/me').then(r => jsonOrThrow(r, 'Профиль'));
    setLoggedIn(me);
    show('requests');
    loadRequests();
  } catch (ex) { err.textContent = ex.message; }
}));

document.getElementById('logoutBtn').addEventListener('click', async () => {
  try {
    await api('/api/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: localStorage.getItem(LS.refresh) }),
    });
  } catch (_) {}
  logoutLocal();
});

document.getElementById('changePwBtn').addEventListener('click', () => {
  document.getElementById('changePwOverlay').hidden = false;
  document.getElementById('changePwLoggedMsg').textContent = '';
});
document.getElementById('changePwCancel').addEventListener('click', () => {
  document.getElementById('changePwOverlay').hidden = true;
});
document.getElementById('changePwOverlay').addEventListener('click', (e) => {
  if (e.target.id === 'changePwOverlay') e.target.hidden = true;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const ov = document.getElementById('changePwOverlay');
    if (ov && !ov.hidden) ov.hidden = true;
  }
});
document.getElementById('changePwBtn').addEventListener('click', () => {
  setTimeout(() => {
    const inp = document.querySelector('#changePwLoggedForm [name="oldPassword"]');
    if (inp) inp.focus();
  }, 0);
});
document.getElementById('changePwLoggedForm').addEventListener('submit', withSubmitLock(document.getElementById('changePwLoggedForm'), async (e) => {
  const fd = new FormData(e.target);
  const msg = document.getElementById('changePwLoggedMsg');
  msg.textContent = '';
  msg.className = '';
  try {
    const res = await api('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ oldPassword: fd.get('oldPassword'), newPassword: fd.get('newPassword') }),
    });
    await jsonOrThrow(res, 'Смена пароля');
    e.target.reset();
    logoutLocal();
    const le = document.getElementById('loginError');
    le.className = 'ok';
    le.textContent = 'Пароль сменён, войдите заново';
  } catch (ex) { msg.textContent = ex.message; msg.className = 'error'; }
}));

document.querySelectorAll('#tabs [data-screen]').forEach(b => {
  b.addEventListener('click', () => {
    const s = b.dataset.screen;
    show(s);
    if (s === 'requests') loadRequests();
    if (s === 'employees') loadEmployees();
    if (s === 'analytics') loadAnalytics();
    if (s === 'users') loadUsers();
    if (s === 'audit') loadAudit();
  });
});

async function refreshEmployeeCache() {
  try {
    const res = await api('/api/employees?active=true');
    const list = await jsonOrThrow(res, 'Сотрудники');
    state.employees = Array.isArray(list) ? list : [];
  } catch (_) { state.employees = []; }
}

function fillEmployeeSelects(selectedHostId) {
  const host = document.getElementById('reqHostSelect');
  const prev = selectedHostId !== undefined ? selectedHostId : host.value;
  host.innerHTML = '';
  const empty = document.createElement('option');
  empty.value = '';
  empty.textContent = '\u2014 \u0432\u044b\u0431\u0435\u0440\u0438\u0442\u0435 \u2014';
  host.appendChild(empty);
  for (const m of state.employees) {
    const o = document.createElement('option');
    o.value = m.id;
    o.textContent = m.fullName + ' (' + m.department + ')' + (m.active === false ? ' [\u043d\u0435\u0430\u043a\u0442\u0438\u0432\u0435\u043d]' : '');
    host.appendChild(o);
  }
  if (prev) {
    let found = [...host.options].some(o => o.value === prev);
    if (!found) {
      // Inactive host fallback: keep the card's host selectable even when filtered out of active cache.
      const fb = document.createElement('option');
      fb.value = prev;
      fb.textContent = prev + ' (\u043d\u0435\u0430\u043a\u0442\u0438\u0432\u0435\u043d/\u043d\u0435 \u0432 \u0441\u043f\u0438\u0441\u043a\u0435)';
      host.appendChild(fb);
    }
    host.value = prev;
  } else {
    host.value = '';
  }
  const filt = document.getElementById('reqEmployeeFilter');
  const keep = filt.value;
  filt.innerHTML = '<option value="">Сотрудник: все</option>';
  for (const m of state.employees) {
    const o = document.createElement('option');
    o.value = m.id;
    o.textContent = m.fullName;
    filt.appendChild(o);
  }
  filt.value = keep || '';
}

function currentReqQuery(page) {
  const fd = new FormData(document.getElementById('reqFilters'));
  const p = new URLSearchParams();
  for (const k of ['q', 'employeeId', 'status', 'escort', 'risk', 'tag', 'archived',
      'minGuests', 'maxGuests', 'sort', 'dir', 'size']) {
    const v = (fd.get(k) || '').toString().trim();
    if (v) p.set(k, v);
  }
  p.set('page', String(page));
  return p.toString();
}

async function loadRequests() {
  const my = ++state.reqSeq;
  const err = document.getElementById('reqError');
  err.textContent = '';
  try {
    await refreshEmployeeCache();
    if (my !== state.reqSeq) return;
    fillEmployeeSelects();
    const q = currentReqQuery(state.reqPage);
    state.lastReqFilter = q;
    const res = await api('/api/requests?' + q);
    const data = await jsonOrThrow(res, 'Заявки');
    state.reqTotal = data.totalPages || 1;
    if (state.reqPage > 0 && state.reqPage >= state.reqTotal) {
      state.reqPage = state.reqTotal - 1;
      loadRequests();
      return;
    }
    const list = data.content || [];
    const tb = document.querySelector('#reqTable tbody');
    tb.innerHTML = '';
    for (const r of list) {
      const tr = document.createElement('tr');
      if (r.archived) tr.classList.add('archived');
      const host = (r.host && (r.host.fullName || r.host.id)) || '';
      const visitor = (r.visitor && r.visitor.fullName) || '';
      const mark = r.archived ? ' <span class="badge">ARCHIVED</span>' : '';
      tr.innerHTML = '<td><input type="checkbox" data-id="' + esc(r.id) + '"></td>' +
        '<td>' + esc(r.requestCode) + mark + '</td><td>' + esc(visitor) + '</td>' +
        '<td>' + esc(host) + '</td><td>' + esc(r.visitDate) + '</td>' +
        '<td>' + esc(r.status) + '</td><td>' + esc(r.guestCount) + '</td>' +
        '<td>' + esc(r.risk || '') + '</td><td><button>Открыть</button></td>';
      tr.querySelector('button').addEventListener('click', () => openCard(r.id));
      tb.appendChild(tr);
    }
    if (my !== state.reqSeq) return;
    const bulkAll = document.getElementById('bulkAll');
    if (bulkAll) bulkAll.checked = false;
    document.getElementById('reqPageInfo').textContent =
      'стр. ' + (state.reqPage + 1) +
      (data.totalPages ? ' из ' + data.totalPages : '') +
      (data.totalElements != null ? ' (всего ' + data.totalElements + ')' : '');
  } catch (ex) { if (my === state.reqSeq) err.textContent = ex.message; }
}

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function el(f, n) { return f.elements.namedItem(n); }

document.getElementById('reqFilters').addEventListener('submit', (e) => {
  e.preventDefault();
  state.reqPage = 0;
  loadRequests();
});
for (const n of ['size', 'sort', 'dir']) {
  const sel = document.querySelector('#reqFilters [name="' + n + '"]');
  if (sel) sel.addEventListener('change', () => { state.reqPage = 0; loadRequests(); });
}
for (const n of ['size', 'sort', 'dir']) {
  const sel = document.querySelector('#auditFilters [name="' + n + '"]');
  if (sel) sel.addEventListener('change', () => { state.auditPage = 0; loadAudit(); });
}
document.getElementById('reqPrev').addEventListener('click', () => {
  if (state.reqPage > 0) { state.reqPage--; loadRequests(); }
});
document.getElementById('reqNext').addEventListener('click', () => {
  if (state.reqPage + 1 < state.reqTotal) { state.reqPage++; loadRequests(); }
});
document.getElementById('reqExportBtn').addEventListener('click', downloadExport);
document.getElementById('csvExportBtn').addEventListener('click', downloadExport);

async function downloadExport() {
  // Export errors surface on the CSV screen when it is visible, else on requests.
  const csvVisible = !document.getElementById('screen-csv').hidden;
  const err = document.getElementById(csvVisible ? 'csvApplyInfo' : 'reqError');
  err.textContent = '';
  try {
    // Build from the live filter form, minus paging (export is not paged).
    const p = new URLSearchParams(currentReqQuery(0));
    p.delete('page');
    const q = p.toString();
    state.lastReqFilter = currentReqQuery(state.reqPage);
    const res = await api('/api/requests/export?' + q);
    if (!res.ok) {
      let msg = 'HTTP ' + res.status;
      try { const e = await res.clone().json(); msg = e.message || msg; } catch (_) {}
      throw new Error(msg);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'requests.csv';
    document.body.appendChild(a);
    // Safari-safe: dispatched MouseEvent works where bare .click() is ignored.
    a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    setTimeout(() => { try { document.body.removeChild(a); } catch (_) {} URL.revokeObjectURL(url); }, 100);
  } catch (ex) { err.textContent = ex.message; }
}

function selectedIds() {
  return [...document.querySelectorAll('#reqTable tbody input[type=checkbox]:checked')]
    .map(c => c.dataset.id);
}
document.getElementById('bulkAll').addEventListener('change', (e) => {
  document.querySelectorAll('#reqTable tbody input[type=checkbox]')
    .forEach(c => { c.checked = e.target.checked; });
});

function bulkResultText(data) {
  const ok = (data.succeeded || []).length;
  const fails = data.failed || [];
  let s = 'OK: ' + ok + ', ошибок: ' + fails.length;
  if (fails.length) s += '\n' + fails.map(f => f.id + ': ' + f.error).join('\n');
  return s;
}

const KNOWN_STATUSES = ['SUBMITTED', 'ISSUED', 'COMPLETED', 'CANCELLED'];
document.querySelectorAll('#bulkBar [data-bulk]').forEach(b => {
  b.addEventListener('click', async () => {
    if (b.disabled) return;
    b.disabled = true;
    const err = document.getElementById('reqError');
    const info = document.getElementById('reqInfo');
    err.textContent = '';
    if (info) info.textContent = '';
    try {
      const ids = selectedIds();
      if (!ids.length) return;
      const res = await api('/api/requests/bulk', {
        method: 'POST',
        body: JSON.stringify({ ids, operation: b.dataset.bulk }),
      });
      const data = await jsonOrThrow(res, 'Bulk');
      if (info) info.textContent = bulkResultText(data);
      loadRequests();
    } catch (ex) { err.textContent = ex.message; }
    finally { b.disabled = false; }
  });
});
document.getElementById('bulkStatusBtn').addEventListener('click', async () => {
  const btn = document.getElementById('bulkStatusBtn');
  if (btn.disabled) return;
  btn.disabled = true;
  const err = document.getElementById('reqError');
  err.textContent = '';
  try {
    const ids = selectedIds();
    if (!ids.length) return;
    const raw = prompt('Новый статус (SUBMITTED/ISSUED/COMPLETED/CANCELLED):');
    if (raw == null) return;
    const status = raw.trim().toUpperCase();
    if (!KNOWN_STATUSES.includes(status)) {
      err.textContent = 'Неизвестный статус: "' + raw.trim() + '". Допустимо: ' + KNOWN_STATUSES.join('/');
      return;
    }
    await api('/api/requests/bulk', {
      method: 'POST',
      body: JSON.stringify({ ids, operation: 'SET_STATUS', status }),
    }).then(r => jsonOrThrow(r, 'Bulk'));
    const info = document.getElementById('reqInfo');
    if (info) info.textContent = 'Статус сменён: ' + status + ' (' + ids.length + ')';
    loadRequests();
  } catch (ex) { err.textContent = ex.message; }
  finally { btn.disabled = false; }
});
async function bulkTag(op) {
  const btn = document.getElementById(op === 'ADD_TAG' ? 'bulkTagAddBtn' : 'bulkTagRemoveBtn');
  if (btn && btn.disabled) return;
  if (btn) btn.disabled = true;
  const err = document.getElementById('reqError');
  err.textContent = '';
  try {
    const ids = selectedIds();
    if (!ids.length) return;
    const raw = prompt(op === 'ADD_TAG' ? 'Тег для добавления:' : 'Тег для удаления:');
    if (raw == null) return;
    const tag = raw.trim().toLowerCase();
    if (!tag) { err.textContent = 'Пустой тег'; return; }
    if (!confirm((op === 'ADD_TAG' ? 'Добавить' : 'Убрать') + ' тег "' + tag + '" для ' + ids.length + ' заявок?')) return;
    await api('/api/requests/bulk', {
      method: 'POST', body: JSON.stringify({ ids, operation: op, tag }),
    }).then(r => jsonOrThrow(r, 'Bulk'));
    const info = document.getElementById('reqInfo');
    if (info) info.textContent = (op === 'ADD_TAG' ? 'Тег добавлен: ' : 'Тег убран: ') + tag + ' (' + ids.length + ')';
    loadRequests();
  } catch (ex) { err.textContent = ex.message; }
  finally { if (btn) btn.disabled = false; }
}
const _tagAdd = document.getElementById('bulkTagAddBtn');
if (_tagAdd) _tagAdd.addEventListener('click', () => bulkTag('ADD_TAG'));
const _tagDel = document.getElementById('bulkTagRemoveBtn');
if (_tagDel) _tagDel.addEventListener('click', () => bulkTag('REMOVE_TAG'));
const _tagLegacy = document.getElementById('bulkTagBtn');
if (_tagLegacy) _tagLegacy.addEventListener('click', () => bulkTag('ADD_TAG'));

document.getElementById('newReqBtn').addEventListener('click', () => {
  document.getElementById('reqForm').reset();
  fillEmployeeSelects('');
  document.querySelector('#reqForm [name=id]').value = '';
  document.querySelector('#reqForm [name=version]').value = '';
  document.getElementById('cardTitle').textContent = 'Новая заявка';
  document.getElementById('cardMeta').innerHTML = '';
  document.getElementById('notesList').innerHTML = '';
  state.currentReqId = null;
  document.getElementById('cardTitle').textContent = 'Новая заявка';
  document.getElementById('cardMeta').innerHTML = '';
  const nl = document.getElementById('notesList');
  if (nl) nl.innerHTML = '';
  const ce = document.getElementById('cardError');
  if (ce) ce.textContent = '';
  const ci = document.getElementById('cardInfo');
  if (ci) ci.textContent = '';
  const arch = { archived: false };
  toggleArchiveButtons(arch);
  show('request-card');
  setTimeout(() => {
    const inp = document.querySelector('#reqForm [name="visitorFullName"]');
    if (inp) inp.focus();
  }, 0);
});
document.getElementById('cardBack').addEventListener('click', () => {
  show('requests');
  loadRequests();
});

function renderCardMeta(r) {
  const meta = document.getElementById('cardMeta');
  const parts = [];
  if (r.archived) parts.push('<span class="badge">ARCHIVED</span>');
  if (r.requestCode) parts.push('Код: ' + esc(r.requestCode));
  if (r.passNumber) parts.push('Пропуск: ' + esc(r.passNumber));
  else parts.push('Пропуск: —');
  if (r.arrivedAt) parts.push('Прибыл: ' + esc(r.arrivedAt));
  if (r.leftAt) parts.push('Убыл: ' + esc(r.leftAt));
  meta.innerHTML = parts.join(' · ');
}

function toggleArchiveButtons(r) {
  const a = document.getElementById('cardArchive');
  const rs = document.getElementById('cardRestore');
  if (a) a.hidden = !!r.archived;
  if (rs) rs.hidden = !r.archived;
}
async function openCard(id) {
  const err = document.getElementById('cardError');
  const reqErr = document.getElementById('reqError');
  err.textContent = '';
  try {
    await refreshEmployeeCache();
    const res = await api('/api/requests/' + encodeURIComponent(id));
    const r = await jsonOrThrow(res, 'Карточка');
    fillEmployeeSelects((r.host && r.host.id) || '');
    const f = document.getElementById('reqForm');
    el(f, 'id').value = r.id || id;
    el(f, 'version').value = r.version != null ? r.version : '';
    el(f, 'visitorFullName').value = (r.visitor && r.visitor.fullName) || '';
    el(f, 'visitorDocumentType').value = (r.visitor && r.visitor.documentType) || 'PASSPORT';
    el(f, 'visitorDocumentNumber').value = (r.visitor && r.visitor.documentNumber) || '';
    el(f, 'hostEmployeeId').value = (r.host && r.host.id) || '';
    el(f, 'purpose').value = r.purpose || '';
    el(f, 'visitDate').value = (r.visitDate || '').slice(0, 10);
    el(f, 'timeFrom').value = (r.timeFrom || '').slice(0, 5);
    el(f, 'timeTo').value = (r.timeTo || '').slice(0, 5);
    el(f, 'status').value = r.status || 'SUBMITTED';
    el(f, 'guestCount').value = r.guestCount || 1;
    el(f, 'needsEscort').checked = !!r.needsEscort;
    el(f, 'tags').value = (r.tags || []).join(';');
    document.getElementById('cardTitle').textContent = 'Заявка ' + (r.requestCode || id);
    renderCardMeta(r);
    toggleArchiveButtons(r);
    state.currentReqId = r.id || id;
    // Show the card before notes so a notes failure never blanks the card.
    show('request-card');
    try {
      await loadNotes(state.currentReqId);
    } catch (nex) {
      err.textContent = 'Заметки: ' + nex.message;
    }
  } catch (ex) {
    // Card-level failures surface on the list, and we stay on the list.
    reqErr.textContent = ex.message;
    show('requests');
  }
}

function validateReqForm(f, err) {
  const req = (n) => (el(f, n) && el(f, n).value || '').toString().trim();
  if (!req('visitorFullName')) { err.textContent = 'Укажите ФИО посетителя'; return false; }
  if (!req('visitorDocumentNumber')) { err.textContent = 'Укажите номер документа'; return false; }
  if (!req('hostEmployeeId')) { err.textContent = 'Выберите принимающего сотрудника'; return false; }
  if (!req('purpose')) { err.textContent = 'Укажите цель визита'; return false; }
  if (!req('visitDate')) { err.textContent = 'Укажите дату визита'; return false; }
  // Past dates are NOT blocked: backend allows them.
  const tf = req('timeFrom'), tt = req('timeTo');
  if (!tf || !tt) { err.textContent = 'Укажите время визита (с/по)'; return false; }
  if (tf >= tt) { err.textContent = 'Время окончания должно быть позже начала'; return false; }
  const g = Number(el(f, 'guestCount').value);
  if (!Number.isFinite(g) || g < 1 || g > 50) { err.textContent = 'Гостей: от 1 до 50'; return false; }
  return true;
}
document.getElementById('reqForm').addEventListener('submit', withSubmitLock(document.getElementById('reqForm'), async (e) => {
  const f = e.target;
  const err = document.getElementById('cardError');
  err.textContent = '';
  const info = document.getElementById('cardInfo');
  if (info) info.textContent = '';
  if (!validateReqForm(f, err)) return;
  const payload = {
    visitorFullName: el(f, 'visitorFullName').value,
    visitorDocumentType: el(f, 'visitorDocumentType').value,
    visitorDocumentNumber: el(f, 'visitorDocumentNumber').value,
    hostEmployeeId: el(f, 'hostEmployeeId').value,
    purpose: el(f, 'purpose').value,
    visitDate: el(f, 'visitDate').value,
    timeFrom: el(f, 'timeFrom').value,
    timeTo: el(f, 'timeTo').value,
    status: el(f, 'status').value,
    guestCount: Number(el(f, 'guestCount').value),
    needsEscort: el(f, 'needsEscort').checked,
    tags: el(f, 'tags').value.split(/[;,]/).map(s => s.trim().toLowerCase()).filter(Boolean),
  };
  try {
    let res;
    if (state.currentReqId) {
      payload.version = Number(el(f, 'version').value);
      res = await api('/api/requests/' + encodeURIComponent(state.currentReqId), {
        method: 'PUT', body: JSON.stringify(payload),
      });
    } else {
      res = await api('/api/requests', { method: 'POST', body: JSON.stringify(payload) });
    }
    const saved = await jsonOrThrow(res, 'Сохранение');
    state.currentReqId = saved.id;
    el(f, 'version').value = saved.version != null ? saved.version : '';
    el(f, 'id').value = saved.id || '';
    renderCardMeta(saved);
    toggleArchiveButtons(saved);
    fillEmployeeSelects((saved.host && saved.host.id) || el(f, 'hostEmployeeId').value);
    if (info) info.textContent = 'Сохранено';
  } catch (ex) { err.textContent = ex.message; }
}));

document.getElementById('cardArchive').addEventListener('click', async () => {
  const btn = document.getElementById('cardArchive');
  if (btn.disabled) return;
  btn.disabled = true;
  const err = document.getElementById('cardError');
  try {
    if (!state.currentReqId) return;
    await api('/api/requests/' + encodeURIComponent(state.currentReqId), { method: 'DELETE' })
      .then(r => jsonOrThrow(r, 'Архивирование'));
    const info = document.getElementById('reqInfo');
    show('requests');
    if (info) info.textContent = 'Заявка архивирована';
    loadRequests();
  } catch (ex) { err.textContent = ex.message; }
  finally { btn.disabled = false; }
});
document.getElementById('cardRestore').addEventListener('click', async () => {
  const btn = document.getElementById('cardRestore');
  if (btn.disabled) return;
  btn.disabled = true;
  const err = document.getElementById('cardError');
  try {
    if (!state.currentReqId) return;
    const r = await api('/api/requests/' + encodeURIComponent(state.currentReqId) + '/restore', { method: 'POST' })
      .then(r => jsonOrThrow(r, 'Восстановление'));
    if (r && typeof r === 'object') { renderCardMeta(r); toggleArchiveButtons(r); }
    const info = document.getElementById('cardInfo');
    if (info) info.textContent = 'Заявка восстановлена';
  } catch (ex) { err.textContent = ex.message; }
  finally { btn.disabled = false; }
});
document.getElementById('cardDeletePerm').addEventListener('click', async () => {
  const err = document.getElementById('cardError');
  try {
    if (!state.currentReqId) return;
    if (!confirm('Удалить навсегда? Работает только при PERMANENT_DELETE_ENABLED=true.')) return;
    await api('/api/requests/' + encodeURIComponent(state.currentReqId) + '/permanent', { method: 'DELETE' })
      .then(r => jsonOrThrow(r, 'Удаление'));
    show('requests');
    loadRequests();
  } catch (ex) { err.textContent = ex.message; }
});

async function loadNotes(id) {
  const ul = document.getElementById('notesList');
  ul.innerHTML = '';
  const res = await api('/api/requests/' + encodeURIComponent(id) + '/notes');
  const data = await jsonOrThrow(res, 'Заметки');
  const notes = Array.isArray(data) ? data : (data.content || []);
  for (const n of notes) {
    const li = document.createElement('li');
    li.innerHTML = (n.pinned ? '[PINNED] ' : '') + esc(n.text) +
      ' <small>' + esc(n.authorName || '') + ' ' + esc(n.createdAt || '') + '</small> ';
    if (canEdit()) {
      const editB = document.createElement('button');
      editB.textContent = 'Править';
      editB.addEventListener('click', async () => {
        const err = document.getElementById('cardError');
        try {
          const text = prompt('Текст заметки:', n.text);
          if (text == null) return;
          const pinned = confirm('OK = закрепить, Отмена = открепить');
          await api('/api/requests/notes/' + encodeURIComponent(n.id), {
            method: 'PUT', body: JSON.stringify({ text, pinned }),
          }).then(r => jsonOrThrow(r, 'Заметка'));
          loadNotes(id);
        } catch (ex) { err.textContent = ex.message; }
      });
      const del = document.createElement('button');
      del.textContent = 'Удалить';
      del.addEventListener('click', async () => {
        const err = document.getElementById('cardError');
        try {
          await api('/api/requests/notes/' + encodeURIComponent(n.id), { method: 'DELETE' })
            .then(r => jsonOrThrow(r, 'Заметка'));
          loadNotes(id);
        } catch (ex) { err.textContent = ex.message; }
      });
      li.appendChild(editB);
      li.appendChild(del);
    }
    ul.appendChild(li);
  }
}

document.getElementById('noteForm').addEventListener('submit', withSubmitLock(document.getElementById('noteForm'), async (e) => {
  if (!state.currentReqId) return;
  const err = document.getElementById('cardError');
  err.textContent = '';
  try {
    const fd = new FormData(e.target);
    const text = (fd.get('text') || '').toString().trim();
    if (!text) { err.textContent = 'Текст заметки обязателен'; return; }
    await api('/api/requests/' + encodeURIComponent(state.currentReqId) + '/notes', {
      method: 'POST',
      body: JSON.stringify({ text, pinned: !!fd.get('pinned') }),
    }).then(r => jsonOrThrow(r, 'Заметка'));
    e.target.reset();
    loadNotes(state.currentReqId);
  } catch (ex) { err.textContent = ex.message; }
}));

async function loadEmployees() {
  const err = document.getElementById('empError');
  err.textContent = '';
  try {
    const activeOnly = document.getElementById('empActiveOnly').checked;
    const res = await api('/api/employees' + (activeOnly ? '?active=true' : ''));
    const rows = await jsonOrThrow(res, 'Сотрудники');
    const tb = document.querySelector('#empTable tbody');
    tb.innerHTML = '';
    for (const m of rows) {
      const tr = document.createElement('tr');
      tr.innerHTML = '<td>' + esc(m.id) + '</td><td>' + esc(m.fullName) + '</td>' +
        '<td>' + esc(m.department) + '</td><td>' + esc(m.role) + '</td>' +
        '<td>' + (m.active ? 'да' : 'нет') + '</td>';
      if (isAdmin()) {
        const td = document.createElement('td');
        const editB = document.createElement('button');
        editB.textContent = 'Править';
        editB.addEventListener('click', () => {
          const f = document.getElementById('empForm');
          el(f, 'id').value = m.id;
          el(f, 'fullName').value = m.fullName || '';
          el(f, 'department').value = m.department || '';
          el(f, 'role').value = m.role || 'OTHER';
        });
        const tgl = document.createElement('button');
        tgl.textContent = m.active ? 'Отключить' : 'Включить';
        tgl.addEventListener('click', async () => {
          const err = document.getElementById('empError');
          try {
            const act = m.active ? 'disable' : 'enable';
            await api('/api/employees/' + encodeURIComponent(m.id) + '/' + act,
              { method: 'POST' }).then(r => jsonOrThrow(r, 'Сотрудник'));
            loadEmployees();
          } catch (ex) { err.textContent = ex.message; }
        });
        td.appendChild(editB);
        td.appendChild(tgl);
        tr.appendChild(td);
      }
      tb.appendChild(tr);
    }
  } catch (ex) { err.textContent = ex.message; }
}
document.getElementById('empActiveOnly').addEventListener('change', loadEmployees);
const _empNew = document.getElementById('empNewBtn');
if (_empNew) _empNew.addEventListener('click', () => {
  const f = document.getElementById('empForm');
  f.reset();
  el(f, 'id').value = '';
  document.getElementById('empError').textContent = '';
});
document.getElementById('empForm').addEventListener('submit', withSubmitLock(document.getElementById('empForm'), async (e) => {
  const fd = new FormData(e.target);
  const err = document.getElementById('empError');
  err.textContent = '';
  const payload = {
    fullName: fd.get('fullName'), department: fd.get('department'), role: fd.get('role'),
  };
  try {
    const id = fd.get('id');
    const res = id
      ? await api('/api/employees/' + encodeURIComponent(id), { method: 'PUT', body: JSON.stringify(payload) })
      : await api('/api/employees', { method: 'POST', body: JSON.stringify(payload) });
    await jsonOrThrow(res, 'Сотрудник');
    e.target.reset();
    el(e.target, 'id').value = '';
    loadEmployees();
  } catch (ex) { err.textContent = ex.message; }
}));

document.getElementById('csvPreviewForm').addEventListener('submit', withSubmitLock(document.getElementById('csvPreviewForm'), async (e) => {
  const fd = new FormData(e.target);
  const info = document.getElementById('csvPreviewInfo');
  info.textContent = '';
  try {
    const res = await api('/api/requests/import/preview', { method: 'POST', body: fd });
    const data = await jsonOrThrow(res, 'Preview');
    info.textContent = 'Валидных строк: ' + data.validCount + ', ошибок: ' + (data.errors || []).length;
    const tb = document.querySelector('#csvErrTable tbody');
    tb.innerHTML = '';
    document.getElementById('csvErrTable').hidden = !(data.errors || []).length;
    for (const er of (data.errors || [])) {
      const tr = document.createElement('tr');
      tr.innerHTML = '<td>' + esc(er.row) + '</td><td>' + esc(er.field) + '</td><td>' + esc(er.message) + '</td>';
      tb.appendChild(tr);
    }
  } catch (ex) { info.textContent = ex.message; }
}));
document.getElementById('csvApplyForm').addEventListener('submit', withSubmitLock(document.getElementById('csvApplyForm'), async (e) => {
  const fd = new FormData(e.target);
  const mode = fd.get('mode');
  const info = document.getElementById('csvApplyInfo');
  info.textContent = '';
  try {
    const body = new FormData();
    body.append('file', fd.get('file'));
    const res = await api('/api/requests/import/apply?mode=' + encodeURIComponent(mode),
      { method: 'POST', body });
    const data = await jsonOrThrow(res, 'Import');
    const errs = (data.errors || []).length;
    info.textContent = 'Создано: ' + data.created + ', обновлено: ' + data.updated +
      ', ошибок: ' + errs;
  } catch (ex) { info.textContent = ex.message; }
}));

async function loadAnalytics() {
  const err = document.getElementById('anError');
  err.textContent = '';
  try {
    const res = await api('/api/analytics/summary');
    const a = await jsonOrThrow(res, 'Аналитика');
    const cards = document.getElementById('analyticsCards');
    cards.innerHTML = '';
    for (const [k, v] of Object.entries({
        'Всего': a.total, 'Активных': a.active, 'В архиве': a.archived,
        'С сопровождением': a.escortCount, 'Среднее гостей': a.avgGuestCount,
      })) {
      const d = document.createElement('div');
      d.className = 'card';
      d.innerHTML = '<b>' + esc(v) + '</b><span>' + esc(k) + '</span>';
      cards.appendChild(d);
    }
    const fill = (id, obj) => {
      const tb = document.querySelector('#' + id + ' tbody');
      tb.innerHTML = '';
      for (const [k, v] of Object.entries(obj || {})) {
        const tr = document.createElement('tr');
        tr.innerHTML = '<td>' + esc(k) + '</td><td>' + esc(v) + '</td>';
        tb.appendChild(tr);
      }
    };
    fill('anStatus', a.byStatus);
    fill('anRisk', a.byRisk);
    const et = document.querySelector('#anEmp tbody');
    et.innerHTML = '';
    for (const row of (a.byEmployee || [])) {
      const tr = document.createElement('tr');
      tr.innerHTML = '<td>' + esc(row.employeeName) + ' <small>' + esc(row.employeeId) + '</small></td>' +
        '<td>' + esc(row.count) + '</td>';
      et.appendChild(tr);
    }
  } catch (ex) { err.textContent = ex.message; }
}

function currentUsersSize() {
  const sel = document.getElementById('usersSize');
  const v = sel ? Number(sel.value) : 20;
  return Number.isFinite(v) && v > 0 ? v : 20;
}
async function loadUsers() {
  const my = ++state.usersSeq;
  const err = document.getElementById('usersError');
  err.textContent = '';
  try {
    const res = await api('/api/admin/users?page=' + state.usersPage + '&size=' + currentUsersSize());
    const data = await jsonOrThrow(res, 'Пользователи');
    state.usersTotal = data.totalPages || 1;
    if (state.usersPage > 0 && state.usersPage >= state.usersTotal) {
      state.usersPage = state.usersTotal - 1;
      loadUsers();
      return;
    }
    const list = data.content || [];
    const tb = document.querySelector('#usersTable tbody');
    tb.innerHTML = '';
    for (const u of list) {
      const tr = document.createElement('tr');
      tr.innerHTML = '<td>' + esc(u.id) + '</td><td>' + esc(u.email) + '</td>' +
        '<td>' + esc(u.name) + '</td><td>' + esc((u.roles || []).join(',')) + '</td>' +
        '<td>' + (u.active ? 'да' : 'нет') + '</td>' +
        '<td>' + (u.mustChangePassword ? 'да' : 'нет') + '</td>';
      const td = document.createElement('td');
      const editB = document.createElement('button');
      editB.textContent = 'Править';
      editB.addEventListener('click', () => {
        const f = document.getElementById('userForm');
        el(f, 'id').value = u.id;
        el(f, 'email').value = u.email || '';
        el(f, 'name').value = u.name || '';
        for (const r of ['VIEWER', 'OPERATOR', 'ADMIN']) el(f, r).checked = (u.roles || []).includes(r);
        el(f, 'active').checked = u.active !== false;
      });
      const rst = document.createElement('button');
      rst.textContent = 'Сбросить пароль';
      rst.addEventListener('click', async () => {
        const err = document.getElementById('usersError');
        try {
          const r2 = await api('/api/admin/users/' + encodeURIComponent(u.id) + '/reset-password',
            { method: 'POST' }).then(r => jsonOrThrow(r, 'Сброс пароля'));
          document.getElementById('usersTempPw').textContent =
            'Временный пароль: ' + r2.temporaryPassword;
          loadUsers();
        } catch (ex) { err.textContent = ex.message; }
      });
      td.appendChild(editB);
      td.appendChild(rst);
      tr.appendChild(td);
      tb.appendChild(tr);
    }
    if (my !== state.usersSeq) return;
    document.getElementById('usersPageInfo').textContent =
      'стр. ' + (state.usersPage + 1) +
      (data.totalPages ? ' из ' + data.totalPages : '');
  } catch (ex) { if (my === state.usersSeq) err.textContent = ex.message; }
}
document.getElementById('usersPrev').addEventListener('click', () => {
  if (state.usersPage > 0) { state.usersPage--; loadUsers(); }
});
document.getElementById('usersNext').addEventListener('click', () => {
  if (state.usersPage + 1 < state.usersTotal) { state.usersPage++; loadUsers(); }
});
const _userNew = document.getElementById('userNewBtn');
if (_userNew) _userNew.addEventListener('click', () => {
  const f = document.getElementById('userForm');
  f.reset();
  el(f, 'id').value = '';
  document.getElementById('usersError').textContent = '';
});
const _usersSize = document.getElementById('usersSize');
if (_usersSize) _usersSize.addEventListener('change', () => { state.usersPage = 0; loadUsers(); });
document.getElementById('userForm').addEventListener('submit', withSubmitLock(document.getElementById('userForm'), async (e) => {
  const fd = new FormData(e.target);
  const err = document.getElementById('usersError');
  err.textContent = '';
  const userRoles = ['VIEWER', 'OPERATOR', 'ADMIN'].filter(r => fd.get(r));
  try {
    const id = fd.get('id');
    if (id) {
      await api('/api/admin/users/' + encodeURIComponent(id), {
        method: 'PUT',
        body: JSON.stringify({
          email: fd.get('email'), name: fd.get('name'),
          roles: userRoles, active: !!fd.get('active'),
        }),
      }).then(r => jsonOrThrow(r, 'Пользователь'));
      document.getElementById('usersTempPw').textContent = '';
    } else {
      const res = await api('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({ email: fd.get('email'), name: fd.get('name'), roles: userRoles }),
      });
      const data = await jsonOrThrow(res, 'Пользователь');
      document.getElementById('usersTempPw').textContent =
        'Временный пароль: ' + data.temporaryPassword;
    }
    e.target.reset();
    el(e.target, 'id').value = '';
    loadUsers();
  } catch (ex) { err.textContent = ex.message; }
}));

function currentAuditQuery(page) {
  const fd = new FormData(document.getElementById('auditFilters'));
  const p = new URLSearchParams();
  for (const k of ['q', 'sort', 'dir', 'size']) {
    const v = (fd.get(k) || '').toString().trim();
    if (v) p.set(k, v);
  }
  p.set('page', String(page));
  return p.toString();
}
async function loadAudit() {
  const my = ++state.auditSeq;
  const err = document.getElementById('auditError');
  err.textContent = '';
  try {
    const res = await api('/api/admin/audit?' + currentAuditQuery(state.auditPage));
    const data = await jsonOrThrow(res, 'Аудит');
    state.auditTotal = data.totalPages || 1;
    if (state.auditPage > 0 && state.auditPage >= state.auditTotal) {
      state.auditPage = state.auditTotal - 1;
      loadAudit();
      return;
    }
    const list = data.content || [];
    const tb = document.querySelector('#auditTable tbody');
    tb.innerHTML = '';
    for (const a of list) {
      const tr = document.createElement('tr');
      tr.innerHTML = '<td>' + esc(a.createdAt) + '</td><td>' + esc(a.eventType) + '</td>' +
        '<td>' + esc(a.entityType) + '</td><td>' + esc(a.entityUuid) + '</td>' +
        '<td>' + esc(a.description) + '</td><td>' + esc(a.username) + '</td>' +
        '<td>' + esc(a.correlationId) + '</td>';
      tb.appendChild(tr);
    }
    if (my !== state.auditSeq) return;
    document.getElementById('auditPageInfo').textContent =
      'стр. ' + (state.auditPage + 1) +
      (data.totalPages ? ' из ' + data.totalPages : '');
  } catch (ex) { if (my === state.auditSeq) err.textContent = ex.message; }
}
document.getElementById('auditFilters').addEventListener('submit', (e) => {
  e.preventDefault();
  state.auditPage = 0;
  loadAudit();
});
document.getElementById('auditPrev').addEventListener('click', () => {
  if (state.auditPage > 0) { state.auditPage--; loadAudit(); }
});
document.getElementById('auditNext').addEventListener('click', () => {
  if (state.auditPage + 1 < state.auditTotal) { state.auditPage++; loadAudit(); }
});

syncMcpIdentity();
if (state.user && localStorage.getItem(LS.access)) {
  setLoggedIn(state.user);
  show('requests');
  loadRequests();
} else {
  applyRoleVisibility();
  show('login');
}
