/* COCO'S SERVER サイト (旧 ZE GUIDE) */
'use strict';

// ================= 設定 / 共通 =================
const CFG = window.ZG_CONFIG || {};
const SB_URL = CFG.supabaseUrl;
const SB_KEY = CFG.supabaseKey;
const FN_URL = SB_URL + '/functions/v1/zeguide';
const RANK_MIN = CFG.rankMinRounds || 5;

const DIFFS = [
  { k: 'easy', l: 'EASY', c: '#4ade80' },
  { k: 'normal', l: 'NORMAL', c: '#60a5fa' },
  { k: 'hard', l: 'HARD', c: '#facc15' },
  { k: 'very_hard', l: 'VERY HARD', c: '#fb923c' },
  { k: 'extreme', l: 'EXTREME', c: '#c084fc' },
  { k: 'extreme_plus', l: 'EXTREME+', c: '#ff4d8d', legacy: true },
  { k: 'nightmare', l: 'NIGHTMARE', c: '#f87171' },
  { k: 'impossible', l: 'IMPOSSIBLE', c: '#fb7185' }
];
const CATS = [
  { k: 'FF', l: 'FF（ファイナルファンタジー）' },
  { k: 'MG', l: 'MG' },
  { k: 'レーザー', l: 'レーザー' },
  { k: 'item有ディフェンド', l: 'item有ディフェンド' },
  { k: 'ディフェンド', l: 'ディフェンド' },
  { k: 'OBJ/OBF', l: 'OBJ/OBF' }
];
// ZeHud の称号 (ゲームの中と同じ)
const TITLES = [
  ['ボスキラー', 'ボスのとどめを 10 回'], ['最後の砦', '最後の 1 人で生き残ってクリア'],
  ['開拓者', 'サーバーで初めてそのステージをクリアしたメンバー'],
  ['MVP', 'ラウンド MVP を 20 回'], ['鉄壁', 'ゾンビへのダメージ合計 100 万'],
  ['名リーダー', 'リーダーで「よかった」(!good) を 10 回もらう'], ['週間達成', '今週のお題の達成に参加'],
  ['殿堂入り', 'シーズンで 3 位以内'], ['賞金稼ぎ', '賞金首の賞金を 5 回もらう'],
  ['勝負師', 'クリア予想を 10 回当てる'], ['常連', '100 ラウンド遊ぶ']
];
const DEFAULT_ITEM_CATS = ['追尾型', '設置型', 'サポート', 'キーアイテム', 'その他'];
const FONT_LIST = [{ l: 'デフォルト', v: '' }, { l: '明朝', v: '"Noto Serif JP",serif' }, { l: 'ゴシック', v: '"Noto Sans JP",sans-serif' }, { l: '等幅', v: 'monospace' }];
const PRESET_COLORS = ['#ffffff', '#d4d4d4', '#a3a3a3', '#737373', '#404040', '#000000', '#ff5f6d', '#ff9f5a', '#f5c842', '#22d3a0', '#5ee0bb', '#7c6ff7', '#a89df9', '#3b82f6', '#60a5fa', '#f87171', '#fb923c', '#fbbf24', '#34d399', '#2dd4bf', '#818cf8', '#c084fc', '#f472b6', '#38bdf8', '#dc2626', '#ea580c', '#d97706', '#16a34a', '#0891b2', '#4f46e5'];
const EMOJIS = { '基本': ['😀', '😎', '🤔', '😱', '🔥', '💀', '⚡', '🎯', '🎮', '🏆', '💪', '👍', '❤️', '⭐', '✅', '❌'], '戦闘': ['⚔️', '🛡️', '💣', '🔫', '🗡️', '🏹', '🧨', '💥', '🔪', '☠️', '🩸', '🔦'], 'CS2': ['🗺️', '📍', '🏁', '🚩', '🔴', '🟢', '🔵', '💎', '🥇', '📦', '🔑', '💡', '⚠️'] };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => { u = String(u || '').trim(); return /^(https?:\/\/|data:image\/)/i.test(u) ? esc(u) : ''; };
const ss = (v) => (v == null ? '' : String(v));
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 容量オーバーなど */ } };
const lsDel = (k) => { try { localStorage.removeItem(k); } catch (e) { /* */ } };

function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600); }
let loadingN = 0;
function loading(on) { loadingN = Math.max(0, loadingN + (on ? 1 : -1)); $('loading').classList.toggle('on', loadingN > 0); }
function diffMeta(k) { return DIFFS.find((d) => d.k === k) || { k: k || '', l: ss(k).toUpperCase() || '—', c: '#9a9ca5' }; }
function diffRank(k) { const i = DIFFS.findIndex((d) => d.k === k); return i < 0 ? -1 : i; }
function dbadge(k) { const d = diffMeta(k); return `<span class="dbadge" style="background:${d.c}26;color:${d.c}">${esc(d.l)}</span>`; }
function mono(name) {
  const parts = ss(name).replace(/^ze_/i, '').split(/[_\-\s]+/).filter(Boolean);
  const s = parts.length >= 2 ? parts[0][0] + parts[1][0] : ss(parts[0]).slice(0, 2);
  return esc((s || '?').toUpperCase());
}
function fmtMin(m) { m = m | 0; if (m < 60) return m + ' 分'; const h = Math.floor(m / 60); return h + ' 時間' + (m % 60 ? ' ' + (m % 60) + ' 分' : ''); }
function pct(w, r) { return r > 0 ? Math.round((w * 1000) / r) / 10 : 0; }
function itemTeam(it) {
  if (it.team === 'human' || it.team === 'zombie' || it.team === 'common') return it.team;
  const c = ss(it.cat);
  if (/ゾンビ|zombie|zm|感染/i.test(c)) return 'zombie';
  if (/共通|both|common/i.test(c)) return 'common';
  return 'human';
}
const TEAM = { human: { l: 'ヒューマン', i: 'ti-shield' }, zombie: { l: 'ゾンビ', i: 'ti-skull' }, common: { l: '共通', i: 'ti-swords' } };

// ================= 通信 =================
function rest(path) {
  return fetch(SB_URL + '/rest/v1/' + path, { headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY } })
    .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
}
function fn(action, payload) {
  const body = Object.assign({}, payload || {}, { action });
  if (auth.token) body.token = auth.token;
  return fetch(FN_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then((r) => r.json().catch(() => ({})).then((j) => { if (!r.ok || j.error) throw new Error(j.error || 'HTTP ' + r.status); return j; }));
}

// ================= ログイン =================
const auth = { token: lsGet('zg_token', null), steamid: null, admin: false, player: null, prefs: null };

function takeTokenFromHash() {
  const h = location.hash;
  let m = /zg_token=([a-f0-9]{40,128})/.exec(h);
  if (m) { auth.token = m[1]; lsSet('zg_token', auth.token); history.replaceState(null, '', location.pathname + location.search + '#/me'); return; }
  m = /zg_err=(\w+)/.exec(h);
  if (m) { history.replaceState(null, '', location.pathname + location.search + '#/'); setTimeout(() => toast('Steam ログインに失敗しました (' + m[1] + ')'), 300); }
}
// Steam ログイン: 戻り先をこのサイトにする (Steam の画面にこのサイトのアドレスが出る)
function login() {
  const back = location.origin + location.pathname;
  const p = new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.return_to': back,
    'openid.realm': location.origin + '/',
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select'
  });
  location.href = 'https://steamcommunity.com/openid/login?' + p.toString();
}
// Steam から戻ってきた (?openid.mode=id_res ...) → 確かめてもらってトークンをもらう
function takeSteamReturn() {
  const q = new URLSearchParams(location.search);
  if (!q.get('openid.mode')) return Promise.resolve();
  const params = {};
  q.forEach((v, k) => { if (k.indexOf('openid.') === 0) params[k] = v; });
  // ZE アプリと連携する途中で Steam に行ったときは、連携の画面に戻る
  let back = '#/me';
  try { const al = sessionStorage.getItem('zg_applink'); if (al && /^#\/applink\/\d{4,5}\/[a-z0-9]{16,64}$/.test(al)) back = al; sessionStorage.removeItem('zg_applink'); } catch (e) { /* */ }
  history.replaceState(null, '', location.pathname + back);
  if (params['openid.mode'] !== 'id_res') { toast('Steam ログインをやめました'); return Promise.resolve(); }
  loading(true);
  return fn('steamVerify', { params }).then((j) => { auth.token = j.token; lsSet('zg_token', j.token); toast('ログインしました'); })
    .catch((e) => toast('ログインできませんでした: ' + e.message)).finally(() => loading(false));
}
function logout() {
  fn('logout').catch(() => {});
  auth.token = null; auth.steamid = null; auth.admin = false; auth.player = null; auth.prefs = null;
  lsDel('zg_token'); renderAuth(); toast('ログアウトしました'); location.hash = '#/';
}
function loadMe() {
  if (!auth.token) { renderAuth(); return Promise.resolve(); }
  return fn('me').then((j) => {
    if (!j.steamid) { auth.token = null; lsDel('zg_token'); }
    auth.steamid = j.steamid || null; auth.admin = !!j.admin; auth.player = j.player || null; auth.prefs = j.prefs || null;
    renderAuth();
  }).catch(() => renderAuth());
}
function myName() { return (auth.player && auth.player.name) || 'Steam ユーザー'; }
function renderAuth() {
  const on = !!auth.steamid;
  $('loginBtn').classList.toggle('hidden', on);
  $('mvpAdmBtn').classList.toggle('hidden', !auth.admin);
  $('meBtn').classList.toggle('hidden', !on);
  $('adminBtn').classList.toggle('hidden', !auth.admin);
  if (on) {
    $('meName').textContent = myName();
    const av = auth.player && auth.player.avatar;
    $('meAv').src = av && /^https:/.test(av) ? av : 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#2f3037"/><circle cx="16" cy="13" r="6" fill="#9a9ca5"/><path d="M5 29c2-6 7-8 11-8s9 2 11 8" fill="#9a9ca5"/></svg>');
  }
}

// ================= マップデータ =================
let maps = [], proposals = [];
const st = {
  q: '', diffs: new Set(lsGet('zg_fdiff', [])), cats: new Set(lsGet('zg_fcat', [])),
  sort: lsGet('zg_sort2', 'guide'), favOnly: false, favs: lsGet('ze_favs', [])
};

function normMap(r) {
  const m = r.data && typeof r.data === 'object' ? r.data : {};
  m.id = r.id;
  if (!Array.isArray(m.cats) || !m.cats.length) m.cats = DEFAULT_ITEM_CATS.slice();
  ['items', 'stages', 'bgms', 'tips', 'categories'].forEach((k) => { if (!Array.isArray(m[k])) m[k] = []; });
  if (!m.status) m.status = 'approved';
  m.tips = m.tips.map((t) => (typeof t === 'string' ? { text: t } : t || {}));
  return m;
}
// 一覧は軽いビュー (maps_list)。詳細・編集のときだけ全部 (画像込み) を読む
function normList(r) {
  return {
    id: r.id, name: r.name || '', difficulty: r.difficulty || 'normal', theme: r.theme || '', length: r.length || '',
    status: r.status || 'approved', categories: Array.isArray(r.categories) ? r.categories : [], proposalFor: r.proposalFor || '',
    proposalForName: r.proposalForName || '', submitter: r.submitter || '', addedAt: r.addedAt || r.updated_at || '', updatedAt: r.updatedAt || '',
    workshopId: r.workshopId || '', desc: r.desc || '', nStages: r.n_stages | 0, nItems: r.n_items | 0, nTips: r.n_tips | 0, nBgms: r.n_bgms | 0,
    thumbs: Array.isArray(r.thumbs) ? r.thumbs : []
  };
}
function loadAll() {
  loading(true);
  fullCache.clear();
  return rest('maps_list?select=*').then((rows) => {
    const all = (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r.id === 'string' && r.id.indexOf('__') !== 0).map(normList);
    proposals = all.filter((m) => m.proposalFor);
    maps = all.filter((m) => !m.proposalFor);
  }).catch((e) => { toast('データを読めませんでした: ' + e.message); }).finally(() => { loading(false); });
}
const fullCache = new Map();
function getFull(id) {
  if (fullCache.has(id)) return Promise.resolve(fullCache.get(id));
  loading(true);
  return rest('maps?select=*&id=eq.' + encodeURIComponent(id)).then((rows) => {
    const r = Array.isArray(rows) && rows[0];
    const m = r ? normMap(r) : null;
    if (m) fullCache.set(id, m);
    return m;
  }).finally(() => loading(false));
}
// 中身が無く、名前も ze_ / zm_ で始まらない登録 (「ze6」など) は一覧に出さない。管理人にだけ見せる
const guideScore = (m) => m.nStages * 3 + m.nItems + m.nTips * 3 + m.nBgms + (m.desc ? 5 : 0);
const hasGuide = (m) => m.nItems > 0 || m.nTips > 0 || m.nStages > 1 || !!m.desc;
const isStub = (m) => !/^z[em]_/i.test(m.name) && !hasGuide(m);
const pubMaps = () => maps.filter((m) => m.status !== 'pending' && (auth.admin || !isStub(m)));
// 画像: 登録された画像 → 無ければワークショップの画像 (サーバー側で Steam から調べる)
let wsImg = lsGet('zg_wsimg', {});
const wsIdOf = (m) => (/^\d{6,12}$/.test(ss(m.workshopId)) ? ss(m.workshopId) : (window.ZG_WS || {})[ss(m.name).toLowerCase()] || '');
const mapImg = (m) => (m.thumbs || []).map(safeUrl).find(Boolean) || safeUrl(m.imageUrl) || safeUrl(wsImg[wsIdOf(m)]);
function loadWsImages() {
  const ids = Array.from(new Set(pubMaps().filter((m) => !mapImg(m)).map(wsIdOf).filter(Boolean))).slice(0, 100);
  if (!ids.length) return;
  fetch(SB_URL + '/functions/v1/wsimg?ids=' + ids.join(',')).then((r) => (r.ok ? r.json() : null)).then((j) => {
    const g = (j && j.images) || {}; if (!Object.keys(g).length) return;
    wsImg = Object.assign({}, wsImg, g); lsSet('zg_wsimg', wsImg);
    if (route.page === 'home') renderHome(); else if (route.page === 'browse') renderBrowse();
  }).catch(() => {});
}
const findMap = (id) => maps.find((m) => m.id === id) || proposals.find((m) => m.id === id) || null;
const isFav = (id) => st.favs.indexOf(id) >= 0;
function toggleFav(id) {
  st.favs = isFav(id) ? st.favs.filter((x) => x !== id) : st.favs.concat([id]);
  lsSet('ze_favs', st.favs);
}

// ================= 絞り込み =================
function renderFilters() {
  const pub = pubMaps(), dn = {}, cn = {};
  pub.forEach((m) => { dn[m.difficulty] = (dn[m.difficulty] || 0) + 1; m.categories.forEach((c) => { cn[c] = (cn[c] || 0) + 1; }); });
  // 1 件も無い難易度・種類のボタンは出さない (押しても空になるだけなので)
  const pill = (on, attr, label, n, c) => `<button type="button" class="pill ${on ? 'on' : ''}" aria-pressed="${on}" ${attr} ${c ? `style="--d:${c}"` : ''}>${c ? '<span class="sw"></span>' : ''}${esc(label)}<span class="n">${n}</span></button>`;
  $('fDiffList').innerHTML = DIFFS.filter((d) => dn[d.k] || st.diffs.has(d.k)).map((d) => pill(st.diffs.has(d.k), `data-d="${d.k}"`, d.l, dn[d.k] || 0, d.c)).join('');
  $('fCatList').innerHTML = CATS.filter((c) => cn[c.k] || st.cats.has(c.k)).map((c) => pill(st.cats.has(c.k), `data-c="${esc(c.k)}"`, c.k, cn[c.k] || 0, '')).join('');
  $('tileFav').classList.toggle('on', st.favOnly);
  $('tileFav').setAttribute('aria-pressed', st.favOnly ? 'true' : 'false');
  $('tileFav').querySelector('i').className = 'ti ' + (st.favOnly ? 'ti-star-filled' : 'ti-star');
  $('clrAll').classList.toggle('hidden', !(st.diffs.size || st.cats.size || st.favOnly || st.q));
  $('sortSel').value = st.sort;
}
function onFilterChange() {
  lsSet('zg_fdiff', Array.from(st.diffs)); lsSet('zg_fcat', Array.from(st.cats)); lsSet('zg_sort2', st.sort);
  if (route.page !== 'browse') location.hash = '#/maps'; else renderBrowse();
  renderFilters();
}

// ================= 一覧 =================
function filtered() {
  const q = st.q.trim().toLowerCase();
  let list = pubMaps().filter((m) => {
    if (st.favOnly && !isFav(m.id)) return false;
    if (st.diffs.size && !st.diffs.has(m.difficulty)) return false;
    if (st.cats.size && !m.categories.some((c) => st.cats.has(c))) return false;
    if (q) {
      const hay = [m.name, m.name.replace(/_/g, ' '), m.theme, m.desc, m.categories.join(' '), diffMeta(m.difficulty).l].join(' ').toLowerCase();
      if (q.split(/\s+/).some((w) => hay.indexOf(w) < 0)) return false;
    }
    return true;
  });
  const strip = (n) => ss(n).replace(/^ze_/i, '').toLowerCase();
  if (st.sort === 'guide') list.sort((a, b) => guideScore(b) - guideScore(a) || strip(a.name).localeCompare(strip(b.name)));
  else if (st.sort === 'name') list.sort((a, b) => strip(a.name).localeCompare(strip(b.name)));
  else if (st.sort === 'diff') list.sort((a, b) => diffRank(b.difficulty) - diffRank(a.difficulty) || strip(a.name).localeCompare(strip(b.name)));
  else list.sort((a, b) => ss(b.addedAt || b.updatedAt).localeCompare(ss(a.addedAt || a.updatedAt)));
  return list;
}
// 画像の無いマップに敷く名前 (ze_ と版の表記を外す)
function coreName(n) {
  return ss(n).replace(/^z[em]_/i, '').replace(/(_(v\d[\w]*|cs2|p|t|b\d*|fix\w*|final|test))+$/i, '').replace(/_/g, ' ').trim() || ss(n);
}
function kvHtml(img, name) {
  return img ? `<img loading="lazy" src="${img}" alt="">` : `<span class="kv-type" aria-hidden="true">${esc(coreName(name))}</span>`;
}
function specText(m) {
  return [['ステージ', m.nStages], ['アイテム', m.nItems], ['コツ', m.nTips]].filter((x) => x[1] > 0).map((x) => `<span>${x[0]} <b>${x[1]}</b></span>`).join('');
}
function cardHtml(m) {
  const d = diffMeta(m.difficulty), fav = isFav(m.id);
  const sub = m.theme && m.theme !== '—' ? m.theme : m.categories.join(' / ');
  return `<article class="card" data-id="${esc(m.id)}" style="--d:${d.c}">
    <div class="card-kv">${kvHtml(mapImg(m), m.name)}<span class="dtag">${esc(d.l)}</span>
      <button type="button" class="fav ${fav ? 'on' : ''}" data-fav="${esc(m.id)}" aria-label="${fav ? 'お気に入りから外す' : 'お気に入りに追加'}"><i class="ti ${fav ? 'ti-star-filled' : 'ti-star'}"></i></button></div>
    <div class="card-body">
      <a class="card-name" href="#/map/${encodeURIComponent(m.id)}">${esc(m.name)}</a>
      <p class="card-sub">${esc(sub)}</p>
      <p class="card-spec">${specText(m)}</p>
    </div>
  </article>`;
}
function rowHtml(m) {
  const d = diffMeta(m.difficulty);
  return `<a class="mrow2" href="#/map/${encodeURIComponent(m.id)}" style="--d:${d.c}"><span class="th">${kvHtml(mapImg(m), m.name)}</span><span class="nm">${esc(m.name)}</span><span class="df">${esc(d.l)}</span></a>`;
}
function renderBrowse() {
  const list = filtered();
  if (!ready) { $('mapGrid').innerHTML = '<div class="empty-box" style="grid-column:1/-1">読み込み中</div>'; $('browseCnt').textContent = ''; return; }
  $('browseCnt').textContent = list.length + ' マップ';
  const full = list.filter(hasGuide), bare = list.filter((m) => !hasGuide(m));
  $('mapGrid').innerHTML = list.length ? full.map(cardHtml).join('')
    + (bare.length ? `<div class="bare"><h2>攻略がまだないマップ</h2><p>攻略を書いてくれる人を募集しています。マップを開いて「編集を提案」から書けます。</p><div class="rows">${bare.map(rowHtml).join('')}</div></div>` : '')
    : `<div class="empty-box" style="grid-column:1/-1">${maps.length
      ? `<b>条件に合うマップはありません</b>検索の言葉か絞り込みを変えてください。<br><button class="btn" type="button" data-clearall="1">絞り込みを解除</button>`
      : '<b>マップを読み込めませんでした</b>時間をおいて、ページを読み込み直してください。'}</div>`;
}

// ================= ロビー (トップ) =================
let autoList = null, liveSrv = null, songsP = null, songs = [], myProf = null, myProfOf = '';
const one1 = (q) => rest(q).then((r) => (Array.isArray(r) ? r[0] : null)).catch(() => null);
function loadSongs() {
  if (!songsP) songsP = Promise.all([one1('site_kv?select=data&key=eq.mvp'), one1('site_kv?select=data&key=eq.mvp_site')]).then(([c, x]) => (songs = mergeMvpCatalog(c && c.data, x && x.data)));
  return songsP;
}
const priceHtml = (t) => `<span class="sg-pr">${t.price > 0 ? Number(t.price).toLocaleString() + '<small>pt</small>' : '無料'}</span>`;
const reHome = () => { if (route.page === 'home') renderHome(); };
function loadServer() { return one1('site_kv?select=data&key=eq.server').then((r) => { liveSrv = r && r.data; reHome(); }); }
function loadHomeData() {
  if (auth.steamid && myProfOf !== auth.steamid) { myProfOf = auth.steamid; one1('players?select=profile&steamid=eq.' + auth.steamid).then((r) => { myProf = r && r.profile; reHome(); }); }
  if (autoList) return;
  autoList = [];
  rest('map_auto?select=name,data,updated_at&order=updated_at.desc&limit=6').then((r) => { autoList = Array.isArray(r) ? r : []; reHome(); }).catch(() => {});
  loadServer(); loadSongs().then(reHome); loadPlayers().then(reHome);
}
// ロビーを開いている間だけ、サーバーの様子を 1 分ごとに読み直す
setInterval(() => { if (route.page === 'home' && ready && !document.hidden) loadServer(); }, 60000);
// シーズンは 2 か月ごと (1〜2 月 = 1)。ゲームサーバーと同じ数え方で、日本時間の月初めに変わる
function seasonNow() {
  const j = new Date(Date.now() + 324e5), y = j.getUTCFullYear(), n = Math.floor(j.getUTCMonth() / 2);
  return { name: y + ' シーズン' + (n + 1), left: Date.UTC(y, n * 2 + 2, 1) - 324e5 - Date.now() };
}
// 背景: マップの画像を敷く。小さい画像はぼやけて汚いので、横 700 以上のときだけ使う
let bgOf = '', lbLast = '', lbName = '';
function setLobbyBg(m) {
  const key = m ? m.id : '';
  if (bgOf === key) return; bgOf = key;
  const put = (src) => { if (bgOf === key) $('lbBg').innerHTML = `<img src="${src}" alt="">${src === 'lobby.jpg' ? '<span class="lb-cr">背景: ze_evernight</span>' : ''}`; };
  if (!m) { put('lobby.jpg'); return; }
  const tryImg = (u) => new Promise((ok) => { if (!u) { ok(false); return; } const im = new Image(); im.onload = () => { const g = im.naturalWidth >= 700; if (g) put(u); ok(g); }; im.onerror = () => ok(false); im.src = u; });
  rest('maps?select=u:data->>imageUrl&id=eq.' + encodeURIComponent(m.id)).then((r) => safeUrl(r && r[0] && r[0].u)).catch(() => '')
    .then(tryImg).then((g) => g || tryImg(safeUrl(wsImg[wsIdOf(m)]))).then((g) => { if (!g) put('lobby.jpg'); });
}
const byName = (n) => pubMaps().find((m) => m.name.toLowerCase() === ss(n).toLowerCase());
function agoJa(t) {
  const h = (Date.now() - new Date(t).getTime()) / 36e5;
  return h < 1 ? '1 時間以内' : h < 24 ? Math.floor(h) + ' 時間前' : Math.floor(h / 24) + ' 日前';
}
function renderHome() {
  if (!ready) return;
  loadHomeData();
  const pub = pubMaps(), sv = liveSrv && liveSrv.map ? liveSrv : null;
  const on = !!sv && Date.now() - Date.parse(sv.at || '') < 150000;
  const mapName = sv ? ss(sv.map) : '', m = mapName ? byName(mapName) : null, d = m ? diffMeta(m.difficulty) : null;
  setLobbyBg(m);
  const ttl = mapName ? coreName(mapName) : "COCO'S SERVER";
  const addr = /^[\w.-]+:\d{2,5}$/.test(CFG.serverAddress || '') ? CFG.serverAddress : '';
  const main = on && addr ? `<a class="go" href="steam://connect/${addr}"><i class="ti ti-player-play-filled" aria-hidden="true"></i>サーバーに入る</a>`
    : auth.steamid ? '<a class="go" href="#/me">マイページを開く</a>' : '<button class="go" type="button" data-login="1"><i class="ti ti-brand-steam" aria-hidden="true"></i>Steam でログイン</button>';
  // 同じ中身なら書き直さない (演出が何度も出ないように)
  const mainH = `<p class="live ${on ? 'on' : ''}"><i></i>${!sv ? 'CS2 Zombie Escape のサーバー' : on ? `開いています　${sv.players | 0} 人` : 'いまは閉まっています'}</p>
    <h1 class="${ttl.length > 22 ? 'xs' : ttl.length > 12 ? 's' : ''}">${esc(ttl)}</h1>
    ${mapName ? `<p class="lb-sub">${on ? 'いま遊んでいるマップ' : '最後に遊んだマップ'}　${esc(mapName)}${d ? `　<b style="color:${d.c}">${esc(d.l)}</b>` : ''}</p>` : ''}
    <div class="lb-go">${main}${m ? `<a class="go2" href="#/map/${encodeURIComponent(m.id)}">このマップの攻略を見る</a>` : ''}</div>`;
  if (mainH !== lbLast) { const nm = lbName !== ttl; lbLast = mainH; lbName = ttl; $('lbMain').innerHTML = mainH; if (nm) { const lb = document.querySelector('.lobby'); lb.classList.remove('go-in'); void lb.offsetWidth; lb.classList.add('go-in'); } }
  const pn = (t, href, more, body) => `<section class="pn"><h2>${t}${more ? `<a href="${href}">${more}</a>` : ''}</h2>${body}</section>`;
  const se = seasonNow(), ps = myProf && myProf.pass, me = ps && ps.season && ps.season.end > Date.now() ? ps.season : null;
  // 次の大きなごほうび (10 ランクごと)
  const bigT = me ? (Math.floor((me.tier | 0) / 10) + 1) * 10 : 0, bigR = me && Array.isArray(me.rewards) && me.rewards[bigT - 1] ? [bigT, me.rewards[bigT - 1]] : null;
  let r = pn(`${se.name}<small>残り ${spanJa(se.left, true)}</small>`, '', '', me
    ? `<a class="tier" href="#/me/season"><span>ランク</span><b>${me.tier | 0}</b><span>/ ${me.tiers | 0}</span></a><div class="pbar"><span style="width:${me.need ? Math.min(100, Math.floor((me.cur | 0) * 100 / me.need)) : 100}%"></span></div>${bigR ? `<p class="nx"><i class="ti ti-gift" aria-hidden="true"></i><span>ランク ${bigR[0]} で <b>${esc(bigR[1])}</b></span></p>` : ''}`
    : `<p class="pn-t">${auth.steamid ? 'サーバーで遊ぶと、ここに自分のランクが出ます。' : 'ログインすると、自分のランクとごほうびが出ます。'}</p>`);
  const dl = ps && ps.dailyEnd > Date.now() && Array.isArray(ps.daily) ? ps.daily : null;
  if (dl) r += pn('今日のお題', '#/me/season', 'すべて', `<ul class="qs">${dl.map((q) => `<li class="${q.done ? 'done' : ''}">${esc(q.n)}<b>${q.done ? '達成' : Math.floor(Math.min(1, (q.p || 0) / Math.max(1, q.g)) * 100) + '%'}</b></li>`).join('')}</ul>`);
  const top = (players || []).map((p) => Object.assign({ p }, rw(p, 'all'))).filter((x) => x.r >= RANK_MIN).sort((a, b) => pct(b.w, b.r) - pct(a.w, a.r) || b.w - a.w).slice(0, 5);
  if (top.length) r += pn('勝率ランキング', '#/ranking', 'すべて', '<ol class="rk">' + top.map((x, i) => `<li><a href="#/player/${esc(x.p.steamid)}"><i>${i + 1}</i>${avatarHtml(x.p)}<span class="nm">${esc(x.p.name || x.p.steamid)}</span><b>${pct(x.w, x.r)}%</b></a></li>`).join('') + '</ol>');
  if (songs.length) r += pn('MVP の曲', '#/me/shop', 'ショップ', `<div class="lj">${songs.slice(-3).reverse().map((t) => `<button type="button" class="jk" data-lob="${esc(t.id)}" aria-label="${esc(t.name)} を MVP の画面で試す">${artHtml(t)}<b>${esc(t.name)}</b></button>`).join('')}</div>${volHtml()}`);
  if (!mvpAudio) $('lbSide').innerHTML = r;   // 試聴の間は書き直さない (再生中の表示が消えるため)

  const sec = (t, href, more, body) => `<section class="hsec"><div class="hsec-h"><h2>${t}</h2>${href ? `<a href="${href}">${more}</a>` : ''}</div>${body}</section>`;
  const rec = (autoList || []).map((a) => ({ a, m: byName(a.name) })).filter((x) => x.m).slice(0, 6);
  const best = pub.filter((x) => x.nTips > 0 && x.nStages > 0).sort((a, b) => (mapImg(b) ? 1 : 0) - (mapImg(a) ? 1 : 0) || guideScore(b) - guideScore(a)).slice(0, 3);
  $('homeBody').innerHTML = (rec.length ? sec('最近遊ばれたマップ', '', '', '<div class="rec">' + rec.map(({ a, m: x }) => {
    const n = a.data.rounds | 0, w = a.data.wins | 0;
    return `<a href="#/map/${encodeURIComponent(x.id)}" style="--d:${diffMeta(x.difficulty).c}"><span class="th">${kvHtml(mapImg(x), x.name)}</span><span class="tx"><b>${esc(x.name)}</b><span>${agoJa(a.updated_at)}</span></span><span class="cr"><b>${w}</b> / ${n}<span>クリア / 挑戦</span></span></a>`;
  }).join('') + '</div>') : '') + (best.length ? sec('攻略がそろっているマップ', '#/maps', 'マップ図鑑', `<div class="grid three">${best.map(cardHtml).join('')}</div>`) : '');
}

// ================= 検索 (打つと候補が出る) =================
function setupSearch(inp, box) {
  let cur = -1, hits = [];
  const close = () => { box.classList.add('hidden'); cur = -1; };
  const draw = () => {
    const q = inp.value.trim();
    if (!q || route.page === 'browse') { close(); return; }
    hits = searchMaps(q).slice(0, 6);
    box.innerHTML = hits.length ? hits.map((m, i) => `<a href="#/map/${encodeURIComponent(m.id)}" class="${i === cur ? 'cur' : ''}" style="--d:${diffMeta(m.difficulty).c}"><span class="th">${kvHtml(mapImg(m), m.name)}</span><span class="nm">${esc(m.name)}</span><span class="df">${esc(diffMeta(m.difficulty).l)}</span></a>`).join('')
      : '<p>見つかりません。名前の一部だけでも探せます。</p>';
    box.classList.remove('hidden');
  };
  inp.addEventListener('input', () => {
    cur = -1; st.q = inp.value;
    [$('q'), $('qh')].forEach((x) => { if (x !== inp) x.value = inp.value; });
    if (route.page === 'browse') { renderBrowse(); renderFilters(); }
    draw();
  });
  inp.addEventListener('focus', draw);
  inp.addEventListener('keydown', (e) => {
    if (box.classList.contains('hidden')) return;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length) { e.preventDefault(); cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; draw(); }
    else if (e.key === 'Escape') close();
    else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); close(); inp.blur(); location.hash = cur >= 0 || hits.length === 1 ? '#/map/' + encodeURIComponent(hits[Math.max(0, cur)].id) : '#/maps'; }
  });
  box.addEventListener('click', (e) => { if (e.target.closest('a')) { close(); inp.blur(); st.q = ''; $('q').value = ''; $('qh').value = ''; } });
  document.addEventListener('click', (e) => { if (!box.contains(e.target) && e.target !== inp) close(); });
}
function searchMaps(q) {
  const w = q.toLowerCase().split(/\s+/).filter(Boolean);
  return pubMaps().filter((m) => { const h = [m.name, m.name.replace(/_/g, ' '), m.theme, m.categories.join(' '), diffMeta(m.difficulty).l].join(' ').toLowerCase(); return w.every((x) => h.includes(x)); })
    .sort((a, b) => guideScore(b) - guideScore(a));
}

// ================= マップ詳細 =================
function youtubeId(url) {
  if (!url) return null;
  const m = /[?&]v=([\w-]{11})/.exec(url) || /youtu\.be\/([\w-]{11})/.exec(url) || /\/(?:embed|shorts|live)\/([\w-]{11})/.exec(url);
  return m ? m[1] : null;
}
function ytEmbed(url) {
  const id = youtubeId(url); if (!id) return '';
  const ts = /[?&]t=(\d+)/.exec(url);
  return `<div class="yt"><iframe src="https://www.youtube-nocookie.com/embed/${id}?rel=0${ts ? '&start=' + ts[1] : ''}" allow="accelerometer;autoplay;clipboard-write;encrypted-media;gyroscope;picture-in-picture;web-share" allowfullscreen loading="lazy" title="YouTube"></iframe></div>`;
}
// 動画の埋め込み: YouTube (shorts・時間指定も) / Streamable / Twitch のクリップ / mp4・webm の直リンク。ほかは「開く」リンク
function streamableId(url) { const m = /streamable\.com\/(?:e\/|o\/)?([a-z0-9]{4,12})(?:[/?#]|$)/i.exec(url || ''); return m ? m[1] : null; }
function twitchClipId(url) { const m = /clips\.twitch\.tv\/([\w-]{4,100})/i.exec(url || '') || /twitch\.tv\/\w+\/clip\/([\w-]{4,100})/i.exec(url || ''); return m ? m[1] : null; }
function isVideoFile(url) { return /^https:\/\/[^\s]+\.(mp4|webm|mov|m4v)(\?[^\s]*)?$/i.test(url || ''); }
function isVideoUrl(url) { return !!(youtubeId(url) || streamableId(url) || twitchClipId(url) || isVideoFile(url)); }
function mediaEmbed(url) {
  url = ss(url).trim();
  if (!/^https?:\/\//i.test(url)) return '';
  if (youtubeId(url)) return ytEmbed(url);
  const sid = streamableId(url);
  if (sid) return `<div class="yt"><iframe src="https://streamable.com/e/${sid}" allow="fullscreen;autoplay" allowfullscreen loading="lazy" title="Streamable"></iframe></div>`;
  const tid = twitchClipId(url);
  if (tid) return `<div class="yt"><iframe src="https://clips.twitch.tv/embed?clip=${encodeURIComponent(tid)}&parent=${encodeURIComponent(location.hostname)}" allowfullscreen loading="lazy" title="Twitch"></iframe></div>`;
  if (isVideoFile(url)) return `<div class="yt vfile"><video src="${safeUrl(url)}" controls playsinline preload="metadata"></video></div>`;
  return `<a class="btn sm" href="${safeUrl(url)}" target="_blank" rel="noopener"><i class="ti ti-player-play"></i>動画を開く</a>`;
}
function videoThumb(url) {
  const y = youtubeId(url);
  return y ? `<img src="https://i.ytimg.com/vi/${y}/mqdefault.jpg" alt="" referrerpolicy="no-referrer" loading="lazy">` : '<i class="ti ti-player-play"></i>';
}
function detectService(url) {
  if (/open\.spotify\.com/.test(url)) return 'spotify';
  if (/music\.youtube\.com/.test(url)) return 'ytmusic';
  if (/youtu\.be|youtube\.com/.test(url)) return 'youtube';
  if (/music\.apple\.com/.test(url)) return 'apple';
  return url ? 'other' : '';
}
const SVC = { spotify: 'Spotify', youtube: 'YouTube', ytmusic: 'YouTube Music', apple: 'Apple Music', other: 'Music' };
function bgmHtml(b) {
  const url = ss(b.url), svc = b.service || detectService(url);
  const timing = b.timing ? `<div class="bgm-timing">▶ ${esc(b.timing)}</div>` : '';
  if (svc === 'spotify') {
    const m = /open\.spotify\.com\/(track|album|playlist|artist)\/(\w+)/.exec(url);
    if (m) return timing + `<div class="bgm-embed"><iframe src="https://open.spotify.com/embed/${m[1]}/${m[2]}" width="100%" height="152" allow="encrypted-media" loading="lazy" title="Spotify"></iframe></div>`;
  }
  if (svc === 'youtube' && youtubeId(url)) return timing + ytEmbed(url);
  if (!safeUrl(url)) return '';
  const vid = youtubeId(url);
  const thumb = safeUrl(b.thumb) || (vid ? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` : '');
  return timing + `<a class="bgm-card" href="${safeUrl(url)}" target="_blank" rel="noopener">${thumb ? `<img class="th" src="${thumb}" alt="" referrerpolicy="no-referrer">` : '<span class="th"><i class="ti ti-music"></i></span>'}<span class="in"><span class="t">${esc(b.title || SVC[svc] || 'Music')}</span><span class="a">${esc(b.artist || '')} ${esc(SVC[svc] || '')}</span></span><i class="ti ti-external-link" aria-hidden="true"></i></a>`;
}

// Tips の書式 (# 見出し / **太字** / `code` / [img:URL] / [yt:URL] / [color:#hex]文字[/color] / :絵文字:)
let customEmojis = lsGet('ze_cemoji', []);
function inl(s, imgs, cols) {
  s = esc(s);
  s = s.replace(/(^|\s)#([^\s#]+)/g, '$1<span class="tag">#$2</span>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
    .replace(/__([^_]+)__/g, '<u>$1</u>')
    .replace(/\x01I(\d+)\x01/g, (_, i) => { const u = safeUrl(imgs[+i]); return u ? `<img class="emoji-inline" src="${u}" alt="">` : ''; })
    .replace(/\x01C(\d+)\x01/g, (_, i) => { const c = cols[+i]; const col = /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(c.c) ? c.c : 'inherit'; return `<span style="color:${col}">${esc(c.tx)}</span>`; })
    .replace(/:([\w぀-ヿ一-鿿]+):/g, (all, name) => { const ce = customEmojis.find((c) => c.name === name); return ce && safeUrl(ce.dataUrl) ? `<img class="emoji-inline" src="${safeUrl(ce.dataUrl)}" alt=":${esc(name)}:">` : all; });
  return s;
}
function mdHtml(txt, blockImg) {
  if (!txt) return '';
  const imgs = [], yts = [], cols = [];
  const t = ss(txt)
    .replace(/\[yt:([^\]]+)\]/g, (_, u) => { yts.push(u); return '\x01Y' + (yts.length - 1) + '\x01'; })
    .replace(/\[img:([^\]]+)\]/g, (_, u) => { imgs.push(u); return '\x01I' + (imgs.length - 1) + '\x01'; })
    .replace(/\[color:([^\]]+)\]([^\[]*)\[\/color\]/g, (_, c, tx) => { cols.push({ c, tx }); return '\x01C' + (cols.length - 1) + '\x01'; });
  const out = []; let ul = false, ol = false;
  const close = () => { if (ul) { out.push('</ul>'); ul = false; } if (ol) { out.push('</ol>'); ol = false; } };
  t.split('\n').forEach((line) => {
    let m;
    if ((m = /^# (.+)/.exec(line))) { close(); out.push('<h1>' + inl(m[1], imgs, cols) + '</h1>'); }
    else if ((m = /^## (.+)/.exec(line))) { close(); out.push('<h2>' + inl(m[1], imgs, cols) + '</h2>'); }
    else if ((m = /^[-*] (.*)/.exec(line))) { if (ol) { out.push('</ol>'); ol = false; } if (!ul) { out.push('<ul>'); ul = true; } out.push('<li>' + inl(m[1], imgs, cols) + '</li>'); }
    else if ((m = /^\d+\. (.*)/.exec(line))) { if (ul) { out.push('</ul>'); ul = false; } if (!ol) { out.push('<ol>'); ol = true; } out.push('<li>' + inl(m[1], imgs, cols) + '</li>'); }
    else if (!line.trim()) { close(); out.push('<br>'); }
    else if (blockImg && (m = /^\s*\x01I(\d+)\x01\s*$/.exec(line))) { close(); const u = safeUrl(imgs[+m[1]]); if (u) out.push(`<img class="md-img" src="${u}" alt="" loading="lazy">`); }
    else if (/\x01Y\d+\x01/.test(line)) { close(); out.push(line.replace(/\x01Y(\d+)\x01/g, (_, i) => mediaEmbed(yts[+i]) || '')); }
    else { close(); out.push('<p>' + inl(line, imgs, cols) + '</p>'); }
  });
  close();
  return out.join('');
}

function renderMap(id, isProposal) {
  const el = $('pgMap');
  el.innerHTML = '<p class="hint">読み込み中…</p>';
  const want = location.hash;
  getFull(id).then((m) => { if (location.hash === want) drawMap(m, isProposal); }).catch((e) => { el.innerHTML = '<div class="empty-box"><b>読み込めませんでした</b>' + esc(e.message) + '</div>'; });
}
// ---- ステージ (ページ式): 1 ステージに何ページでも。各ページ = タイトル・画像 (何枚でも)・説明・動画
function stagePages(s) {
  if (Array.isArray(s.pages) && s.pages.length) return s.pages.map((p) => ({ title: ss(p.title), images: Array.isArray(p.images) ? p.images.filter((u) => ss(u).trim()) : [], body: ss(p.body), videos: Array.isArray(p.videos) ? p.videos.filter((u) => ss(u).trim()) : [] }));
  // 前の形 (画像 1 枚 + 説明) は 1 ページとして見せる
  return [{ title: '', images: s.imageUrl ? [s.imageUrl] : [], body: ss(s.body), videos: s.videoUrl ? [s.videoUrl] : [] }];
}
function stagePageHtml(i, p, pg, hidden, hasCap) {
  const imgs = pg.images.filter((u) => safeUrl(u)), hasText = pg.title.trim() || pg.body.trim() || pg.videos.length;
  const media = imgs.length ? `<div class="sp-media"><a class="sp-main" href="${safeUrl(imgs[0])}" target="_blank" rel="noopener" id="spm_${i}_${p}"><img src="${safeUrl(imgs[0])}" alt="" loading="lazy"></a>`
    + (imgs.length > 1 ? `<div class="sp-thumbs">${imgs.map((u, g) => `<button type="button" class="${g ? '' : 'on'}" data-spg="${i}:${p}:${g}"><img src="${safeUrl(u)}" alt="" loading="lazy"></button>`).join('')}</div>` : '') + '</div>' : '';
  const text = hasText ? `<div class="sp-text">${pg.title.trim() ? `<h3 class="sp-ttl">${esc(pg.title)}</h3>` : ''}${pg.body.trim() ? `<div class="st-body ttext">${mdHtml(pg.body, true)}</div>` : ''}${pg.videos.map((u) => `<div class="st-vid">${mediaEmbed(u)}</div>`).join('')}</div>` : '';
  return `<div class="spage ${media && text ? 'two' : ''} ${hidden ? 'hidden' : ''}" id="sp_${i}_${p}">${media}${text}${!media && !text && !hasCap ? '<div class="noimg">まだ何も書かれていません</div>' : ''}</div>`;
}
function stageHtml(s, i) {
  const pages = stagePages(s), n = pages.length;
  return `<div class="stage ${i ? 'hidden' : ''}" id="stage_${i}" data-cur="0">`
    + `<div class="st-head"><span class="st-no">STAGE ${i + 1}</span><span class="st-nm">${esc(s.name || '')}</span>${n > 1 ? `<span class="st-pc">${n} ページ</span>` : ''}</div>`
    + (s.caption ? `<div class="cap">${esc(s.caption)}</div>` : '')
    + (n > 1 ? `<div class="sp-tabs">${pages.map((pg, p) => `<button type="button" class="${p ? '' : 'on'}" data-sp="${i}:${p}"><b>${p + 1}</b>${pg.title.trim() ? ' ' + esc(pg.title) : ''}</button>`).join('')}</div>` : '')
    + pages.map((pg, p) => stagePageHtml(i, p, pg, p > 0, !!s.caption)).join('')
    + (n > 1 ? `<div class="sp-nav"><button type="button" class="btn sm" data-spn="${i}:-1"><i class="ti ti-chevron-left"></i>前のページ</button><span id="spc_${i}">1 / ${n}</span><button type="button" class="btn sm" data-spn="${i}:1">次のページ<i class="ti ti-chevron-right"></i></button></div>` : '')
    + '</div>';
}
function stopMedia(box) { box.querySelectorAll('video').forEach((v) => v.pause()); box.querySelectorAll('iframe').forEach((f) => { f.src = f.src; }); }
function showStagePage(i, p) {
  const sg = $('stage_' + i); if (!sg) return;
  const n = sg.querySelectorAll('.spage').length; if (!n) return;
  p = (p + n) % n;
  sg.querySelectorAll('.spage').forEach((x, k) => { if (k !== p && !x.classList.contains('hidden')) stopMedia(x); x.classList.toggle('hidden', k !== p); });
  sg.querySelectorAll('[data-sp]').forEach((b) => b.classList.toggle('on', +b.dataset.sp.split(':')[1] === p));
  sg.dataset.cur = p; const c = $('spc_' + i); if (c) c.textContent = (p + 1) + ' / ' + n;
}
function drawMap(m, isProposal) {
  const el = $('pgMap');
  if (!m) { el.innerHTML = '<button class="back" type="button" onclick="location.hash=\'#/maps\'"><i class="ti ti-arrow-left"></i>マップ一覧</button><div class="empty-box" style="margin-top:24px"><b>このマップは見つかりません</b>削除されたか、URL が変わっています。</div>'; return; }
  const d = diffMeta(m.difficulty), dr = Math.max(0, DIFFS.filter((x) => !x.legacy).findIndex((x) => x.k === m.difficulty));
  const bar = DIFFS.filter((x) => !x.legacy).map((x, i) => `<span style="${i <= dr && diffRank(m.difficulty) >= 0 ? 'background:' + d.c : ''}"></span>`).join('');
  const img = mapImg(m);
  const ws = /^\d{6,12}$/.test(ss(m.workshopId)) ? `<a href="https://steamcommunity.com/sharedfiles/filedetails/?id=${m.workshopId}" target="_blank" rel="noopener">Steam ワークショップで開く</a>` : '';
  const shead = (id, en, ja) => `<h2 class="shead" id="sec-${id}"><span class="ja">${ja}</span></h2>`;
  const toc = [['ov', '概要']];
  let body = '';
  if (m.tips.length) {
    toc.push(['tp', '攻略のコツ']);
    body += '<section class="msec">' + shead('tp', 'TIPS', '攻略のコツ') + '<ul class="tips">' + m.tips.map((t) => {
      // 13px は入力欄の初期値なので、本文の大きさに合わせる
      const fs = t.fontSize | 0, style = (fs && fs !== 13 ? `font-size:${Math.min(24, Math.max(11, fs))}px;` : '') + (/^#[0-9a-f]{3,8}$/i.test(t.textColor || '') ? `color:${t.textColor};` : '');
      return `<li class="tip"><div class="ttext" style="${style}">${mdHtml(t.text)}</div>${safeUrl(t.imageUrl) ? `<img class="timg" src="${safeUrl(t.imageUrl)}" alt="">` : ''}</li>`;
    }).join('') + '</ul></section>';
  }
  if (m.stages.length) {
    toc.push(['st', 'ステージ']);
    body += '<section class="msec">' + shead('st', 'STAGE', 'ステージ');
    if (m.stages.length > 1) body += '<div class="stage-tabs" role="tablist">' + m.stages.map((s, i) => `<button type="button" class="${i ? '' : 'on'}" data-stage="${i}"><b>STAGE ${i + 1}</b><span>${esc(s.name || '')}</span></button>`).join('') + '</div>';
    body += m.stages.map((s, i) => stageHtml(s, i)).join('') + '</section>';
  }
  if (m.items.length) {
    toc.push(['it', 'アイテム']);
    body += '<section class="msec">' + shead('it', 'ITEM', 'アイテム');
    ['human', 'zombie', 'common'].forEach((tk) => {
      const arr = m.items.map((it, ii) => ({ it, ii })).filter((o) => itemTeam(o.it) === tk);
      if (!arr.length) return;
      body += `<h3 class="team-head ${tk}"><span class="sw"></span>${TEAM[tk].l}<span class="n">${arr.length}</span></h3><div class="items">`;
      const hasPh = (o) => safeUrl((o.it.images && o.it.images[0]) || o.it.imageUrl) || (Array.isArray(o.it.videos) && o.it.videos.some((u) => ss(u).trim()));
      const bare = arr.filter((o) => !hasPh(o));
      body += arr.filter(hasPh).map((o) => {
        const first = (o.it.images && o.it.images[0]) || o.it.imageUrl;
        const nv = Array.isArray(o.it.videos) ? o.it.videos.filter((u) => ss(u).trim()).length : 0;
        return `<button type="button" class="item ${tk}" data-ii="${o.ii}"><div class="ph">${safeUrl(first) ? `<img src="${safeUrl(first)}" alt="" loading="lazy">` : (nv ? videoThumb(o.it.videos[0]) : '<i class="ti ti-box"></i>')}${nv ? `<span class="vbadge"><i class="ti ti-player-play-filled"></i>${nv > 1 ? nv : ''}</span>` : ''}</div><div class="nm">${esc(o.it.name)}</div><div class="tg">${esc(o.it.cat || 'その他')}</div></button>`;
      }).join('') + '</div>';
      if (bare.length) body += '<div class="ilist">' + bare.map((o) => `<button type="button" class="${tk}" data-ii="${o.ii}"><b>${esc(o.it.name)}</b><span class="c">${[o.it.cat, o.it.duration && '効果 ' + o.it.duration, o.it.cooldown && 'CD ' + o.it.cooldown].filter(Boolean).map(esc).join('　')}</span>${o.it.desc ? `<span class="ds">${esc(ss(o.it.desc).replace(/\[(img|yt):[^\]]*\]|[*#`_]/g, '').trim())}</span>` : ''}</button>`).join('') + '</div>';
    });
    body += '</section>';
  }
  if (youtubeId(m.videoUrl)) { toc.push(['vid', '動画']); body += '<section class="msec">' + shead('vid', 'MOVIE', '動画') + '<div class="movie">' + ytEmbed(m.videoUrl) + '</div>' + '</section>'; }
  if (m.bgms.length) { toc.push(['bgm', 'BGM']); body += '<section class="msec">' + shead('bgm', 'BGM', '使われている曲') + '<div class="bgm-list">' + m.bgms.map(bgmHtml).join('') + '</div></section>'; }

  let actions;
  if (isProposal) {
    actions = `<div class="ebanner">「${esc(m.proposalForName || m.proposalFor)}」への編集提案のプレビュー${m.submitter ? '（申請: ' + esc(m.submitter) + '）' : ''}</div>
      <div class="actions"><button class="btn danger" type="button" data-act="rejectProp">却下</button><button class="btn acc" type="button" data-act="approveProp">この内容で反映</button></div>`;
  } else {
    actions = `<div class="actions"><button class="btn" type="button" data-act="discord"><i class="ti ti-brand-discord"></i>Discord に共有</button><button class="btn" type="button" data-act="copy"><i class="ti ti-link"></i>URL をコピー</button><a class="btn acc" href="#/edit/${encodeURIComponent(m.id)}"><i class="ti ti-pencil"></i>${auth.admin ? '編集' : '編集を提案'}</a>${auth.admin ? '<button class="btn danger" type="button" data-act="delete"><i class="ti ti-trash"></i>削除</button>' : ''}</div>`;
  }
  const spec = [`<div><dt>難易度</dt><dd>${diffRank(m.difficulty) >= 0 && !d.legacy ? `<span class="gauge" aria-hidden="true">${bar}</span>` : ''}<span class="dname" style="color:${d.c}">${esc(d.l)}</span></dd></div>`];
  if (m.length && m.length !== '—') spec.push(`<div><dt>クリア目安</dt><dd>${esc(m.length)}</dd></div>`);
  if (m.categories.length) spec.push(`<div><dt>カテゴリ</dt><dd>${m.categories.map((c) => `<a class="cat" href="#/maps" data-cat="${esc(c)}" style="display:inline-flex;align-items:center">${esc(c)}</a>`).join('')}</dd></div>`);
  if (ws) spec.push(`<div><dt>配布</dt><dd>${ws}</dd></div>`);
  if (m.author) spec.push(`<div><dt>作者</dt><dd>${esc(m.author)}</dd></div>`);
  el.innerHTML = `<div class="mhero ${img ? '' : 'noimg'}">
      <div class="mhero-kv">${kvHtml(img, m.name)}</div>
      <div class="mhero-in">
        <button class="back" type="button" data-act="back"><i class="ti ti-arrow-left"></i>マップ一覧</button>
        <div class="mhero-txt">
          <span class="dtag" style="--d:${d.c}">${esc(d.l)}</span>
          <h1 class="mname">${esc(m.name)}</h1>
          ${m.theme && m.theme !== '—' ? `<p class="mtheme">${esc(m.theme)}</p>` : ''}
        </div>
      </div>
    </div>
    ${toc.length > 1 ? '<nav class="lnav" aria-label="このページの中"><div class="lnav-in toc">' + toc.map((t) => `<button type="button" data-jump="sec-${t[0]}">${t[1]}</button>`).join('') + '</div></nav>' : ''}
    <section class="msec ovw" id="sec-ov">
      <dl class="spec">${spec.join('')}</dl>
      <p class="mdesc ${m.desc ? '' : 'empty'}">${m.desc ? esc(m.desc) : '概要はまだ書かれていません。'}</p>
    </section>
    ${body}
    <div class="msec" id="autoRec"></div>
    <div class="msec">${actions}</div>`;
  if (!isProposal) loadAutoRec(m);
  el.onclick = (e) => {
    const t = e.target.closest('[data-act],[data-stage],[data-ii],[data-jump],[data-cat],[data-sp],[data-spn],[data-spg]');
    if (!t) return;
    if (t.dataset.jump) { const s = $(t.dataset.jump); if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (t.dataset.cat) { e.preventDefault(); st.cats = new Set([t.dataset.cat]); st.diffs.clear(); st.favOnly = false; onFilterChange(); return; }
    if (t.dataset.stage != null) {
      el.querySelectorAll('[data-stage]').forEach((b) => b.classList.toggle('on', b === t));
      m.stages.forEach((_, i) => {
        const sg = $('stage_' + i), hide = i !== +t.dataset.stage;
        if (hide && !sg.classList.contains('hidden')) stopMedia(sg);
        sg.classList.toggle('hidden', hide);
      });
      return;
    }
    if (t.dataset.sp) { const [i, p] = t.dataset.sp.split(':').map(Number); showStagePage(i, p); return; }
    if (t.dataset.spn) { const [i, d] = t.dataset.spn.split(':').map(Number); showStagePage(i, (+$('stage_' + i).dataset.cur || 0) + d); $('stage_' + i).scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return; }
    if (t.dataset.spg) {
      const [i, p, g] = t.dataset.spg.split(':').map(Number), u = safeUrl(stagePages(m.stages[i])[p].images.filter((x) => safeUrl(x))[g]);
      const a = $('spm_' + i + '_' + p); if (a && u) { a.href = u; a.querySelector('img').src = u; }
      t.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === t)); return;
    }
    if (t.dataset.ii != null) { openItem(m.items[+t.dataset.ii]); return; }
    const a = t.dataset.act;
    if (a === 'back') { if (history.length > 1 && route.prev) history.back(); else location.hash = '#/maps'; }
    else if (a === 'discord') openDiscord(m);
    else if (a === 'copy') copyText(location.href, 'URL をコピーしました');
    else if (a === 'delete') deleteMapUi(m);
    else if (a === 'approveProp') approveProposal(m.id);
    else if (a === 'rejectProp') rejectProposal(m.id);
  };
}
// サーバー (ZE Kit) が自動で記録したもの: ステージのクリア率 / ボス / EntWatch のアイテム
function loadAutoRec(m) {
  const want = location.hash;
  rest('map_auto?select=data,updated_at&name=eq.' + encodeURIComponent(ss(m.name).toLowerCase())).then((rows) => {
    if (location.hash !== want || !rows || !rows[0] || !$('autoRec')) return;
    const a = rows[0].data || {}, at = rows[0].updated_at;
    const ymd = (sec) => { if (!sec) return ''; const d = new Date(sec * 1000); return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate(); };
    let h = `<h2 class="shead" id="sec-auto"><span class="ja">サーバーの記録</span><span class="sub">サーバーが自動で記録しています。最終更新 ${esc(new Date(at).toLocaleString('ja-JP'))}</span></h2>`;
    h += `<div class="stats" style="margin-top:0"><div class="stat"><div class="k">遊ばれたラウンド</div><div class="v">${a.rounds | 0}</div></div><div class="stat"><div class="k">クリア</div><div class="v">${a.wins | 0}</div></div><div class="stat hl"><div class="k">クリア率</div><div class="v">${pct(a.wins | 0, a.rounds | 0)}%</div></div><div class="stat"><div class="k">ボス</div><div class="v">${(a.bosses || []).length}</div></div></div>`;
    const stg = (a.stages || []).filter((x) => x.plays > 0);
    if (stg.length) {
      h += '<h3 class="subh">ステージ別のクリア率</h3><div class="tbl-wrap"><table class="rank"><thead><tr><th>ステージ</th><th>クリア率</th><th>クリア / 挑戦</th><th>サーバー初クリア</th></tr></thead><tbody>' +
        stg.map((x) => { const v = pct(x.wins, x.plays); return `<tr><td style="font-weight:700">${esc(x.name)}</td><td><div class="rate"><div class="b"><span style="width:${v}%"></span></div><span class="v">${v}%</span></div></td><td class="num">${x.wins} / ${x.plays}</td><td style="font-size:12px;color:var(--tx2)">${x.firstClear ? esc(ymd(x.firstClear)) + '　' + esc((x.firstBy || []).slice(0, 4).join(', ')) : '<span style="color:var(--mut)">まだ</span>'}</td></tr>`; }).join('') + '</tbody></table></div>';
    }
    const bs = a.bosses || [];
    if (bs.length) {
      h += '<h3 class="subh">ボス</h3><div class="stats" style="margin-top:0">' +
        bs.map((b) => `<div class="stat"><div class="k">${esc(b.stage || '')}</div><div class="v" style="font-size:17px">${esc(b.name)}</div><div class="s">最大 HP ${Number(b.hp || 0).toLocaleString()}　撃破 ${b.kills | 0} / ${b.fights | 0} 回</div></div>`).join('') + '</div>';
    }
    const its = a.items || [];
    if (its.length) {
      h += `<h3 class="subh">EntWatch のアイテム（${its.length}）</h3><div class="brk">` +
        its.map((it) => { const tk = it.team === 'zombie' ? 'zombie' : it.team === 'human' ? 'human' : ''; return `<div class="r" style="align-items:flex-start;flex-direction:column;gap:4px"><span class="l" style="width:auto">${tk ? `<i class="ti ${TEAM[tk].i}" style="color:var(--${tk})"></i>` : ''}${esc(it.name)}</span>${(it.effects || []).length ? `<span style="font-size:12px;color:var(--mut)">${esc(it.effects.join(' / '))}</span>` : ''}</div>`; }).join('') + '</div>';
    }
    $('autoRec').innerHTML = h;
    const toc = document.querySelector('#pgMap .lnav-in');
    if (toc && !toc.querySelector('[data-jump="sec-auto"]')) toc.insertAdjacentHTML('beforeend', '<button type="button" data-jump="sec-auto">サーバーの記録</button>');
  }).catch(() => {});
}
function copyText(t, msg) { navigator.clipboard.writeText(t).then(() => toast(msg || 'コピーしました')).catch(() => toast('コピーできませんでした')); }
function openItem(it) {
  if (!it) return;
  const imgs = (it.images && it.images.length ? it.images : (it.imageUrl ? [it.imageUrl] : [])).filter((u) => safeUrl(u));
  let pg = 0;
  const draw = () => {
    $('iModalImg').innerHTML = imgs.length ? `<img src="${safeUrl(imgs[pg])}" alt="">` : '<i class="ti ti-box"></i>';
    const p = $('iModalPager');
    p.classList.toggle('hidden', imgs.length < 2);
    p.innerHTML = `<button type="button" aria-label="前" ${pg ? '' : 'disabled'} data-pg="-1"><i class="ti ti-chevron-left"></i></button><span class="num">${pg + 1} / ${imgs.length}</span><button type="button" aria-label="次" ${pg < imgs.length - 1 ? '' : 'disabled'} data-pg="1"><i class="ti ti-chevron-right"></i></button>`;
  };
  $('iModalPager').onclick = (e) => { const b = e.target.closest('[data-pg]'); if (!b) return; pg = Math.max(0, Math.min(imgs.length - 1, pg + +b.dataset.pg)); draw(); };
  draw();
  const hasVid = Array.isArray(it.videos) && it.videos.some((u) => ss(u).trim());
  $('iModalImg').classList.toggle('hidden', !imgs.length && hasVid);   // 動画だけのアイテムは空の画像枠を出さない
  $('iModalName').textContent = it.name || '';
  const tk = itemTeam(it);
  $('iModalCat').innerHTML = `<i class="ti ${TEAM[tk].i}"></i> ${TEAM[tk].l}　${esc(it.cat || '')}`;
  $('iModalDesc').textContent = it.desc || '(説明なし)';
  let sh = '';
  if (ss(it.duration).trim()) sh += `<div class="istat"><div class="k">効果時間</div><div class="v">${esc(it.duration)}</div></div>`;
  if (ss(it.cooldown).trim()) sh += `<div class="istat"><div class="k">クールダウン</div><div class="v">${esc(it.cooldown)}</div></div>`;
  $('iModalStats').innerHTML = sh;
  const vids = (Array.isArray(it.videos) ? it.videos : []).map((u) => ss(u).trim()).filter((u) => /^https?:\/\//i.test(u));
  $('iModalVids').innerHTML = vids.length ? '<div class="flabel"><i class="ti ti-player-play"></i> 動画</div>' + vids.map((u) => `<div class="ivid">${mediaEmbed(u)}</div>`).join('') : '';
  openModal('itemModal');
}
function buildDiscordTxt(m) {
  const L = ['**' + m.name + '** `[' + diffMeta(m.difficulty).l + ']`', ''];
  if (m.categories.length) L.push('カテゴリ: ' + m.categories.join(' / '));
  if (m.theme && m.theme !== '—') L.push('テーマ: ' + m.theme);
  if (m.length && m.length !== '—') L.push('クリア目安: ' + m.length);
  if (m.desc) L.push('', '> ' + m.desc);
  if (m.stages.length) { L.push('', '**ステージ**'); m.stages.forEach((s, i) => L.push((i + 1) + '. ' + (s.name || 'Stage ' + (i + 1)))); }
  if (m.items.length) { L.push('', '**アイテム**'); m.items.forEach((it) => L.push('• [' + (it.cat || 'その他') + '] ' + it.name + (it.desc ? ': ' + it.desc : ''))); }
  L.push('', location.origin + location.pathname + '#/map/' + encodeURIComponent(m.id));
  return L.join('\n');
}
function openDiscord(m) { $('discordCopy').textContent = buildDiscordTxt(m); openModal('discordModal'); }

// ================= 保存 / 削除 / 承認 =================
function saveRow(obj) {
  loading(true);
  const data = Object.assign({}, obj);
  return fn('saveMap', { row: { id: obj.id, data } }).finally(() => loading(false));
}
function deleteMapUi(m) {
  if (!auth.admin) { toast('削除は管理者だけです'); return; }
  if (!confirm('「' + m.name + '」を削除しますか？')) return;
  loading(true);
  fn('deleteMap', { id: m.id }).then(() => { maps = maps.filter((x) => x.id !== m.id); toast('削除しました'); location.hash = '#/maps'; })
    .catch((e) => toast('削除できませんでした: ' + e.message)).finally(() => loading(false));
}
function approvePending(id) {
  getFull(id).then((m) => {
    if (!m) throw new Error('見つかりません');
    return saveRow(Object.assign({}, m, { status: 'approved' }));
  }).then(() => { toast('承認しました'); return loadAll(); }).then(renderAdmin).catch((e) => toast('承認できませんでした: ' + e.message));
}
function rejectPending(id) {
  if (!confirm('この申請を削除しますか？')) return;
  loading(true);
  fn('deleteMap', { id }).then(() => { toast('削除しました'); return loadAll(); }).then(renderAdmin).catch((e) => toast(e.message)).finally(() => loading(false));
}
function approveProposal(id) {
  getFull(id).then((p) => { if (p) approveProposal2(p); }).catch((e) => toast(e.message));
}
function approveProposal2(p) {
  const old = maps.find((x) => x.id === p.proposalFor);
  if (!old && !confirm('元のマップが見つかりません。新しいマップとして公開しますか？')) return;
  const merged = Object.assign({}, p, { id: old ? old.id : p.proposalFor || 'map_' + Date.now(), status: 'approved', stars: old ? old.stars || 3 : 3, addedAt: old ? old.addedAt : new Date().toISOString(), updatedAt: new Date().toISOString() });
  delete merged.proposalFor; delete merged.proposalForName;
  saveRow(merged).then(() => fn('deleteMap', { id: p.id })).then(() => { toast('編集を反映しました'); return loadAll(); })
    .then(() => { renderAdmin(); location.hash = '#/map/' + encodeURIComponent(merged.id); }).catch((e) => toast('反映できませんでした: ' + e.message));
}
function rejectProposal(id) {
  if (!confirm('この編集提案を却下しますか？ (元のマップはそのまま)')) return;
  fn('deleteMap', { id }).then(() => { toast('却下しました'); return loadAll(); }).then(() => { renderAdmin(); location.hash = '#/maps'; }).catch((e) => toast(e.message));
}
function renderAdmin() {
  const pend = maps.filter((m) => m.status === 'pending');
  let h = '';
  h += pend.map((m) => `<div class="pend"><b>${esc(m.name)}</b><div class="mt">新しいマップ　${esc(diffMeta(m.difficulty).l)}${m.submitter ? '　申請: ' + esc(m.submitter) : ''}${m.workshopId ? '　WS ' + esc(m.workshopId) : ''}</div><div class="bt"><button class="btn sm acc" type="button" data-ap="${esc(m.id)}">承認</button><a class="btn sm" href="#/map/${encodeURIComponent(m.id)}" data-closeadmin="1">見る</a><a class="btn sm" href="#/edit/${encodeURIComponent(m.id)}" data-closeadmin="1">編集</a><button class="btn sm danger" type="button" data-rj="${esc(m.id)}">削除</button></div></div>`).join('');
  h += proposals.map((p) => `<div class="pend"><b>${esc(p.name)}</b><div class="mt">編集提案 → ${esc(p.proposalForName || p.proposalFor)}${findMap(p.proposalFor) ? '' : ' (元のマップは削除済み)'}${p.submitter ? '　申請: ' + esc(p.submitter) : ''}</div><div class="bt"><button class="btn sm acc" type="button" data-pap="${esc(p.id)}">反映</button><a class="btn sm" href="#/proposal/${encodeURIComponent(p.id)}" data-closeadmin="1">内容を見る</a><button class="btn sm danger" type="button" data-prj="${esc(p.id)}">却下</button></div></div>`).join('');
  $('adminList').innerHTML = h || '<p class="hint">承認待ちの申請・編集提案はありません。</p>';
}

// ================= 追加 / 編集フォーム =================
let editId = null, imgMode = 'file', imgPending = '';
let tipItems = [], itemItems = [], stageItems = [], bgmItems = [], mapCats = DEFAULT_ITEM_CATS.slice();

function readFile(file, max, cb) {
  if (!file) return;
  if (!/^image\//.test(file.type)) { toast('画像ファイルを選んでください'); return; }
  if (file.size > max) { toast(Math.round(max / 1024 / 1024 * 10) / 10 + 'MB までです'); return; }
  const r = new FileReader(); r.onload = (ev) => cb(ev.target.result); r.readAsDataURL(file);
}
function setImgMode(mode) {
  imgMode = mode;
  $('imgFileSec').classList.toggle('hidden', mode !== 'file'); $('imgUrlSec').classList.toggle('hidden', mode !== 'url');
  $('imgTogFile').classList.toggle('on', mode === 'file'); $('imgTogUrl').classList.toggle('on', mode === 'url');
}
function showImgFilePrev(src) {
  const fp = $('imgFilePrev'); fp.classList.remove('hidden');
  fp.innerHTML = `<img class="tip-iprev" src="${safeUrl(src)}" alt=""><button class="x-btn" type="button" id="rmImg" style="margin-top:6px">× 画像を外す</button>`;
  $('rmImg').onclick = () => { imgPending = ''; fp.classList.add('hidden'); $('imgFileInp').value = ''; };
}
function fillDiffSelect(cur) {
  $('fDiff').innerHTML = DIFFS.filter((d) => !d.legacy || d.k === cur).map((d) => `<option value="${d.k}">${d.l}</option>`).join('');
  $('fDiff').value = DIFFS.some((d) => d.k === cur) ? cur : 'normal';
}
function fillCatPick(sel) {
  $('fCats').innerHTML = CATS.map((c) => `<label><input type="checkbox" value="${esc(c.k)}" ${sel.indexOf(c.k) >= 0 ? 'checked' : ''}>${esc(c.l)}</label>`).join('');
}

function buildStageEditor() {
  const el = $('stageEditor');
  const tb = (k) => `<div class="rte-tb">
      <button class="rte-b" type="button" data-sc="h2" data-ip="${k}" title="見出し">見出し</button><button class="rte-b" type="button" data-sc="bold" data-ip="${k}" title="太字"><b>B</b></button>
      <button class="rte-b" type="button" data-sc="ul" data-ip="${k}" title="箇条書き"><i class="ti ti-list"></i></button><button class="rte-b" type="button" data-sc="ol" data-ip="${k}" title="番号"><i class="ti ti-list-numbers"></i></button>
      <span class="rte-sep"></span>${[['#f87171', '赤'], ['#fbbf24', '黄'], ['#4ade80', '緑'], ['#60a5fa', '青']].map((c) => `<button class="rte-b" type="button" data-scol="${c[0]}" data-ip="${k}" title="選んだ文字を${c[1]}に"><span class="cdot" style="background:${c[0]}"></span></button>`).join('')}
      <span class="rte-sep"></span><button class="rte-b" type="button" data-stpl="${k}" title="ひな形を入れる"><i class="ti ti-template"></i> ひな形</button>
    </div>`;
  el.innerHTML = stageItems.map((sg, i) => `<div class="ecard"><div class="ecard-h"><span class="lbl">STAGE ${i + 1}</span><button class="x-btn" type="button" data-del="${i}">× 削除</button></div><div class="ecard-b">
    <input class="fi" data-f="name" data-i="${i}" placeholder="ステージ名" value="${esc(sg.name)}">
    <input class="fi" data-f="caption" data-i="${i}" placeholder="ステージの要点を一行で" value="${esc(sg.caption)}">
    ${sg.pages.map((pg, p) => { const k = i + ':' + p; return `<div class="pcard">
      <div class="pcard-h"><span class="lbl">ページ ${p + 1}</span><span class="pc-act">${p ? `<button class="rte-b" type="button" data-pup="${k}" title="上へ"><i class="ti ti-arrow-up"></i></button>` : ''}${p < sg.pages.length - 1 ? `<button class="rte-b" type="button" data-pdown="${k}" title="下へ"><i class="ti ti-arrow-down"></i></button>` : ''}${sg.pages.length > 1 ? `<button class="x-btn" type="button" data-pdel="${k}">× ページを削除</button>` : ''}</span></div>
      <input class="fi" data-pf="title" data-ip="${k}" placeholder="ページのタイトル" value="${esc(pg.title)}">
      <div class="flabel">画像 (${pg.images.length} 枚)</div>
      <div class="imgs">${pg.images.map((u, g) => `<div class="im"><img src="${safeUrl(u)}" alt=""><button type="button" data-smdel="sim:${k}:${g}" aria-label="削除">×</button></div>`).join('')}</div>
      ${mediaRow('sim', k)}
      <div class="flabel">説明</div>
      ${tb(k)}
      <textarea class="rte-ta" data-pbody="${k}" placeholder="説明。## で見出し、- で箇条書きになります">${esc(pg.body)}</textarea>
      <div class="rte-prev ttext" id="spv_${i}_${p}">${mdHtml(pg.body, true)}</div>
      <div class="flabel">動画 (${pg.videos.length} 本)</div>
      <div class="imgs">${pg.videos.map((u, g) => `<div class="im vim">${videoThumb(u)}<button type="button" data-smdel="svid:${k}:${g}" aria-label="削除">×</button></div>`).join('')}</div>
      ${mediaRow('svid', k)}
    </div>`; }).join('')}
    <button class="add-btn" type="button" data-padd="${i}">ページを追加</button>
  </div></div>`).join('');
  const at = (k) => { const [i, p] = k.split(':').map(Number); return { i, p, pg: stageItems[i].pages[p] }; };
  el.oninput = (e) => {
    const t = e.target;
    if (t.dataset.pbody != null) { const { i, p, pg } = at(t.dataset.pbody); pg.body = t.value; $('spv_' + i + '_' + p).innerHTML = mdHtml(t.value, true); }
    else if (t.dataset.pf) at(t.dataset.ip).pg[t.dataset.pf] = t.value;
    else if (t.dataset.f) stageItems[+t.dataset.i][t.dataset.f] = t.value;
  };
  el.onclick = (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.del != null) { stageItems.splice(+t.dataset.del, 1); buildStageEditor(); return; }
    if (t.dataset.padd != null) { stageItems[+t.dataset.padd].pages.push(emptyPage()); buildStageEditor(); return; }
    if (t.dataset.pdel) { const { i, p } = at(t.dataset.pdel); if (!confirm('ページ ' + (p + 1) + ' を削除しますか？')) return; stageItems[i].pages.splice(p, 1); buildStageEditor(); return; }
    if (t.dataset.pup || t.dataset.pdown) { const { i, p } = at(t.dataset.pup || t.dataset.pdown), q = t.dataset.pup ? p - 1 : p + 1, a = stageItems[i].pages; [a[p], a[q]] = [a[q], a[p]]; buildStageEditor(); return; }
    if (t.dataset.smdel) { const [kind, i, p, g] = t.dataset.smdel.split(':'); stageItems[+i].pages[+p][kind === 'sim' ? 'images' : 'videos'].splice(+g, 1); buildStageEditor(); return; }
    const k = t.dataset.ip || t.dataset.stpl; if (!k) return;
    const ta = el.querySelector(`[data-pbody="${k}"]`); if (!ta) return;
    const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
    if (t.dataset.sc) insertAt(ta, { h2: '\n## ' + (sel || '見出し') + '\n', bold: '**' + (sel || '太字') + '**', ul: '\n- ' + (sel || '項目'), ol: '\n1. ' + (sel || '項目') }[t.dataset.sc]);
    else if (t.dataset.scol) insertAt(ta, '[color:' + t.dataset.scol + ']' + (sel || '文字') + '[/color]');
    else if (t.dataset.stpl) insertAt(ta, (ta.value.trim() ? '\n' : '') + '## 流れ\n1. \n2. \n## 人間\n- \n## ゾンビ\n- \n## 注意\n- ');
  };
}
function emptyPage() { return { title: '', images: [], body: '', videos: [] }; }

// ---- 画像 / 動画を足す欄: ファイル (参照) / 貼り付け (URL・画像・動画) / ドロップ
// kind: sim = ステージの画像 / svid = ステージの動画 / iimg = アイテムの画像 / ivid = アイテムの動画
function mediaRow(kind, ref) {
  const vid = kind === 'svid' || kind === 'ivid';
  return `<div class="mrow" data-mkind="${kind}" data-mref="${ref}">
    <label class="btn sm"><i class="ti ti-folder-open"></i>ファイル<input type="file" accept="${vid ? 'video/mp4,video/webm,video/quicktime' : 'image/*'}" multiple hidden></label>
    <input class="fi" placeholder="${vid ? 'YouTube・Streamable・mp4 の URL を貼り付け、またはファイルをドロップ' : '画像か画像の URL を貼り付け、またはドロップ'}">
    <button class="btn sm" type="button" data-madd="1">追加</button>
  </div>`;
}
function mediaTarget(kind, ref) {
  const [i, p] = String(ref).split(':').map(Number);
  if (kind === 'sim' || kind === 'svid') { const pg = stageItems[i] && stageItems[i].pages[p]; return pg ? { arr: kind === 'sim' ? pg.images : pg.videos, redraw: buildStageEditor } : null; }
  const it = itemItems[i]; if (!it) return null;
  if (!Array.isArray(it.videos)) it.videos = [];
  return { arr: kind === 'iimg' ? it.images : it.videos, redraw: buildItemEditor };
}
function mediaAddUrl(kind, ref, u) {
  u = ss(u).trim(); if (!u) return false;
  if (!/^https?:\/\//i.test(u)) { toast('URL は https:// から入力します。ファイルは「ファイル」から選べます'); return false; }
  const vid = kind === 'svid' || kind === 'ivid';
  if (vid && !isVideoUrl(u)) toast('YouTube / Streamable / mp4 以外は「動画を開く」リンクになります');
  const tg = mediaTarget(kind, ref); if (!tg) return false;
  if (tg.arr.length >= 20) { toast('1 か所に追加できるのは 20 個までです'); return false; }
  tg.arr.push(u); tg.redraw(); return true;
}
function uploadMedia(file) {
  if (!auth.token) return Promise.reject(new Error('ファイルを上げるには Steam でログインしてください (URL なら貼れます)'));
  return fn('mediaUpload', { type: file.type, size: file.size }).then((r) => {
    const fd = new FormData(); fd.append('cacheControl', '31536000'); fd.append('', file);
    return fetch(r.uploadUrl, { method: 'PUT', body: fd, headers: { 'x-upsert': 'false' } }).then((x) => {
      if (!x.ok) return x.text().then((t) => { throw new Error('アップロードできませんでした (' + x.status + ') ' + t.slice(0, 120)); });
      return r.publicUrl;
    });
  });
}
function mediaAddFiles(kind, ref, files) {
  const vid = kind === 'svid' || kind === 'ivid';
  Array.from(files || []).forEach((f) => {
    if (vid ? !/^video\//.test(f.type) : !/^image\//.test(f.type)) { toast(vid ? '動画ファイル (mp4 / webm / mov) を選んでください' : '画像ファイルを選んでください'); return; }
    const mb = Math.round(f.size / 1048576 * 10) / 10;
    if (vid && f.size > 50 * 1048576) { toast('動画は 50MB までです (' + mb + 'MB)。長い動画は YouTube の限定公開がおすすめ'); return; }
    let job;
    if (auth.token) { toast('アップロード中… (' + mb + 'MB)'); loading(true); job = uploadMedia(f).finally(() => loading(false)); }
    else if (!vid) job = new Promise((res) => readFile(f, 3 << 20, res));   // ログインなし: 画像は今までどおりページに埋め込む (3MB まで)
    else { toast('動画ファイルのアップロードには Steam ログインが必要です。URL は貼り付けできます'); return; }
    job.then((u) => { const tg = mediaTarget(kind, ref); if (tg) { tg.arr.push(u); tg.redraw(); toast(vid ? '動画を追加しました' : '画像を追加しました'); } }).catch((e) => toast(e.message));
  });
}
document.addEventListener('change', (e) => {
  const row = e.target.closest && e.target.closest('.mrow'); if (!row || e.target.type !== 'file') return;
  mediaAddFiles(row.dataset.mkind, row.dataset.mref, e.target.files); e.target.value = '';
});
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('.mrow [data-madd]'); if (!b) return;
  const row = b.closest('.mrow'), inp = row.querySelector('input.fi');
  if (mediaAddUrl(row.dataset.mkind, row.dataset.mref, inp.value)) inp.value = '';
});
document.addEventListener('keydown', (e) => {
  const row = e.key === 'Enter' && e.target.closest && e.target.closest('.mrow'); if (!row) return;
  e.preventDefault(); if (mediaAddUrl(row.dataset.mkind, row.dataset.mref, e.target.value)) e.target.value = '';
});
document.addEventListener('paste', (e) => {
  const row = e.target.closest && e.target.closest('.mrow'); if (!row) return;
  const cd = e.clipboardData; if (!cd) return;
  if (cd.files && cd.files.length) { e.preventDefault(); mediaAddFiles(row.dataset.mkind, row.dataset.mref, cd.files); return; }
  const txt = (cd.getData('text') || '').trim();
  if (/^https?:\/\/\S+$/i.test(txt)) { e.preventDefault(); mediaAddUrl(row.dataset.mkind, row.dataset.mref, txt); }
});
document.addEventListener('dragover', (e) => { const row = e.target.closest && e.target.closest('.mrow'); if (row) { e.preventDefault(); row.classList.add('drag'); } });
document.addEventListener('dragleave', (e) => { const row = e.target.closest && e.target.closest('.mrow'); if (row) row.classList.remove('drag'); });
document.addEventListener('drop', (e) => {
  const row = e.target.closest && e.target.closest('.mrow'); if (!row) return;
  e.preventDefault(); row.classList.remove('drag');
  const dt = e.dataTransfer; if (!dt) return;
  if (dt.files && dt.files.length) mediaAddFiles(row.dataset.mkind, row.dataset.mref, dt.files);
  else { const u = (dt.getData('text/uri-list') || dt.getData('text') || '').trim(); if (u) mediaAddUrl(row.dataset.mkind, row.dataset.mref, u.split('\n')[0]); }
});
function buildCatBox() {
  $('catBox').innerHTML = `<div class="flabel" style="margin:0">アイテムの分類（名前を押すと変更、× で削除）</div><div class="cat-tags" id="catTags"></div><div class="frow"><input class="fi" id="catInp" placeholder="新しい分類"><button class="btn" type="button" id="catAdd">追加</button></div>`;
  buildCatTags();
  $('catAdd').onclick = () => { const v = $('catInp').value.trim(); if (!v) return; if (mapCats.indexOf(v) >= 0) { toast('その分類はすでにあります'); return; } mapCats.push(v); $('catInp').value = ''; buildCatTags(); buildItemEditor(); };
  $('catInp').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('catAdd').click(); } };
}
function buildCatTags() {
  const el = $('catTags');
  el.innerHTML = mapCats.map((c, i) => `<div class="cat-tag"><span contenteditable="true" data-ci="${i}" spellcheck="false">${esc(c)}</span><button class="cat-del" type="button" data-cd="${i}" aria-label="削除">×</button></div>`).join('');
  el.onclick = (e) => { const b = e.target.closest('[data-cd]'); if (!b) return; const rm = mapCats.splice(+b.dataset.cd, 1)[0]; itemItems.forEach((it) => { if (it.cat === rm) it.cat = mapCats[0] || 'その他'; }); buildCatTags(); buildItemEditor(); };
  el.onfocusout = (e) => { const s = e.target.closest('[data-ci]'); if (!s) return; const i = +s.dataset.ci, n = s.textContent.trim(); if (!n) { s.textContent = mapCats[i]; return; } const old = mapCats[i]; mapCats[i] = n; itemItems.forEach((it) => { if (it.cat === old) it.cat = n; }); buildItemEditor(); };
}
function buildItemEditor() {
  const el = $('itemEditor');
  const opts = (cur) => mapCats.concat(mapCats.indexOf(cur) < 0 && cur ? [cur] : []).map((c) => `<option value="${esc(c)}" ${c === cur ? 'selected' : ''}>${esc(c)}</option>`).join('');
  el.innerHTML = itemItems.map((it, i) => `<div class="ecard"><div class="ecard-h"><span class="lbl">ITEM ${i + 1}</span><button class="x-btn" type="button" data-del="${i}">× 削除</button></div><div class="ecard-b">
    <div class="frow"><input class="fi" data-f="name" data-i="${i}" placeholder="アイテム名" value="${esc(it.name)}">
      <select class="fsel" data-f="team" data-i="${i}" aria-label="陣営">${['human', 'zombie', 'common'].map((t) => `<option value="${t}" ${itemTeam(it) === t ? 'selected' : ''}>${TEAM[t].l}</option>`).join('')}</select>
      <select class="fsel" data-f="cat" data-i="${i}" aria-label="分類">${opts(it.cat)}</select></div>
    <textarea class="fta" data-f="desc" data-i="${i}" placeholder="効果" style="min-height:60px">${esc(it.desc)}</textarea>
    <div class="frow"><input class="fi" data-f="duration" data-i="${i}" placeholder="効果時間" value="${esc(it.duration)}"><input class="fi" data-f="cooldown" data-i="${i}" placeholder="クールダウン" value="${esc(it.cooldown)}"></div>
    <div class="flabel">画像 / GIF (${it.images.length} 枚)</div>
    <div class="imgs">${it.images.map((u, gi) => `<div class="im"><img src="${safeUrl(u)}" alt=""><button type="button" data-imdel="${i}:${gi}" aria-label="削除">×</button></div>`).join('')}</div>
    ${mediaRow('iimg', i)}
    <div class="flabel">動画 (${it.videos.length} 本)</div>
    <div class="imgs">${it.videos.map((u, vi) => `<div class="im vim">${videoThumb(u)}<button type="button" data-vdel="${i}:${vi}" aria-label="削除">×</button></div>`).join('')}</div>
    ${mediaRow('ivid', i)}
  </div></div>`).join('');
  el.oninput = (e) => { const t = e.target; if (t.dataset.f) itemItems[+t.dataset.i][t.dataset.f] = t.value; };
  el.onchange = (e) => { const t = e.target; if (t.dataset.file != null) readFile(t.files[0], 3 << 20, (u) => { itemItems[+t.dataset.file].images.push(u); buildItemEditor(); }); };
  el.onclick = (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.del != null) { itemItems.splice(+t.dataset.del, 1); buildItemEditor(); }
    else if (t.dataset.imdel) { const [i, gi] = t.dataset.imdel.split(':').map(Number); itemItems[i].images.splice(gi, 1); buildItemEditor(); }
    else if (t.dataset.addurl != null) { const i = +t.dataset.addurl, u = $('itUrl_' + i).value.trim(); if (!safeUrl(u)) { toast('https:// で始まる URL を入れてください'); return; } itemItems[i].images.push(u); buildItemEditor(); }
    else if (t.dataset.vdel) { const [i, vi] = t.dataset.vdel.split(':').map(Number); itemItems[i].videos.splice(vi, 1); buildItemEditor(); }
    else if (t.dataset.addvid != null) {
      const i = +t.dataset.addvid, u = $('itVid_' + i).value.trim();
      if (!/^https?:\/\//i.test(u)) { toast('https:// で始まる URL を入れてください'); return; }
      if (!isVideoUrl(u)) toast('YouTube / Streamable / mp4 以外は「動画を開く」リンクになります');
      itemItems[i].videos.push(u); buildItemEditor();
    }
  };
}
function buildBgmEditor() {
  const el = $('bgmEditor');
  el.innerHTML = bgmItems.map((b, i) => `<div class="ecard"><div class="ecard-h"><span class="lbl">BGM ${i + 1}${b.url ? '　' + esc(SVC[detectService(b.url)] || '') : ''}</span><button class="x-btn" type="button" data-del="${i}">× 削除</button></div><div class="ecard-b">
    <input class="urlfield" data-f="url" data-i="${i}" placeholder="Spotify / YouTube Music などの URL" value="${esc(b.url)}">
    <div class="frow"><input class="fi" data-f="title" data-i="${i}" placeholder="曲名 (任意)" value="${esc(b.title)}"><input class="fi" data-f="artist" data-i="${i}" placeholder="アーティスト (任意)" value="${esc(b.artist)}"></div>
    <input class="urlfield" data-f="timing" data-i="${i}" placeholder="流れる場面" value="${esc(b.timing)}">
    <div class="frow"><label class="btn sm">サムネイル<input type="file" accept="image/*" data-file="${i}" hidden></label><input class="urlfield" data-f="thumb" data-i="${i}" placeholder="サムネイル URL (任意)" value="${esc(/^https?:/.test(b.thumb || '') ? b.thumb : '')}" style="flex:1"></div>
    <div>${b.url ? bgmHtml(b) : ''}</div>
  </div></div>`).join('');
  el.oninput = (e) => { const t = e.target; if (t.dataset.f) { bgmItems[+t.dataset.i][t.dataset.f] = t.value; if (t.dataset.f === 'url') bgmItems[+t.dataset.i].service = detectService(t.value); } };
  el.onchange = (e) => { const t = e.target; if (t.dataset.file != null) readFile(t.files[0], 2 << 20, (u) => { bgmItems[+t.dataset.file].thumb = u; buildBgmEditor(); }); else if (t.dataset.f === 'url' || t.dataset.f === 'thumb') buildBgmEditor(); };
  el.onclick = (e) => { const t = e.target.closest('[data-del]'); if (t) { bgmItems.splice(+t.dataset.del, 1); buildBgmEditor(); } };
}
function insertAt(ta, text) { const s = ta.selectionStart, e = ta.selectionEnd; ta.value = ta.value.slice(0, s) + text + ta.value.slice(e); ta.selectionStart = ta.selectionEnd = s + text.length; ta.focus(); ta.dispatchEvent(new Event('input', { bubbles: true })); }
function buildTipEditor() {
  const el = $('tipEditor');
  el.innerHTML = tipItems.map((t, i) => `<div class="ecard"><div class="ecard-h"><span class="lbl">TIP ${i + 1}</span><button class="x-btn" type="button" data-del="${i}">× 削除</button></div>
    <div class="rte-tb">
      <button class="rte-b" type="button" data-cmd="bold" data-i="${i}" title="太字"><b>B</b></button><button class="rte-b" type="button" data-cmd="italic" data-i="${i}" title="斜体"><i>I</i></button><button class="rte-b" type="button" data-cmd="strike" data-i="${i}" title="取り消し"><s>S</s></button>
      <span class="rte-sep"></span><button class="rte-b" type="button" data-cmd="ul" data-i="${i}" title="箇条書き"><i class="ti ti-list"></i></button><button class="rte-b" type="button" data-cmd="ol" data-i="${i}" title="番号"><i class="ti ti-list-numbers"></i></button>
      <span class="rte-sep"></span><button class="rte-b" type="button" data-cmd="code" data-i="${i}" title="コード"><i class="ti ti-code"></i></button><button class="rte-b" type="button" data-cmd="h1" data-i="${i}">H1</button><button class="rte-b" type="button" data-cmd="h2" data-i="${i}">H2</button><button class="rte-b" type="button" data-cmd="tag" data-i="${i}">#</button>
      <span class="rte-sep"></span><span class="cwrap"><span class="cswatch" data-cp="${i}" style="background:${/^#[0-9a-f]{3,8}$/i.test(t.textColor || '') ? t.textColor : '#f2f2f3'}" title="文字色" role="button" tabindex="0"></span><span class="cpanel" id="cp_${i}"></span></span>
      <button class="rte-b" type="button" data-emj="${i}" title="絵文字 / 画像"><i class="ti ti-mood-smile"></i></button>
      <span class="rte-sep"></span>
      <select class="rte-sel" data-fs="${i}" aria-label="文字の大きさ">${[11, 12, 13, 14, 15, 16, 18, 20, 24].map((s) => `<option value="${s}" ${(t.fontSize || 13) === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
    </div>
    <textarea class="rte-ta" data-ta="${i}" placeholder="# 見出し  **太字**  \`コード\`  - 箇条書き  #タグ">${esc(t.text)}</textarea>
    <div class="emj" id="emj_${i}"></div>
    <div class="rte-prev ttext" id="tpv_${i}">${mdHtml(t.text)}</div>
    <div class="ecard-b">
      <div class="togrow">${['file', 'url', 'none'].map((md) => `<button class="tog ${(t.imgMode || 'none') === md ? 'on' : ''}" type="button" data-mode="${md}" data-i="${i}">${{ file: '画像ファイル', url: '画像 URL', none: '画像なし' }[md]}</button>`).join('')}</div>
      ${t.imgMode === 'file' ? `<div class="tip-iarea"><input type="file" accept="image/*" data-file="${i}" aria-label="画像"><div class="dz-lbl">画像 / GIF (3MB まで)</div></div>` : ''}
      ${t.imgMode === 'url' ? `<input class="urlfield" data-f="imageUrl" data-i="${i}" placeholder="https://..." value="${esc(t.imageUrl)}">` : ''}
      ${t.imgMode !== 'none' && safeUrl(t.imageUrl) ? `<img class="tip-iprev" src="${safeUrl(t.imageUrl)}" alt="">` : ''}
    </div></div>`).join('');
  el.oninput = (e) => {
    const t = e.target;
    if (t.dataset.ta != null) { const i = +t.dataset.ta; tipItems[i].text = t.value; $('tpv_' + i).innerHTML = mdHtml(t.value); }
    else if (t.dataset.f) tipItems[+t.dataset.i][t.dataset.f] = t.value;
  };
  el.onchange = (e) => {
    const t = e.target;
    if (t.dataset.fs != null) tipItems[+t.dataset.fs].fontSize = +t.value;
    else if (t.dataset.file != null) readFile(t.files[0], 3 << 20, (u) => { tipItems[+t.dataset.file].imageUrl = u; buildTipEditor(); });
    else if (t.dataset.f === 'imageUrl') buildTipEditor();
  };
  el.onclick = (e) => {
    const sw = e.target.closest('[data-cp]');
    if (sw) { e.stopPropagation(); const i = +sw.dataset.cp, p = $('cp_' + i); if (!p.innerHTML) buildColorPanel(p, i); p.classList.toggle('open'); return; }
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.del != null) { tipItems.splice(+t.dataset.del, 1); buildTipEditor(); return; }
    if (t.dataset.mode) { tipItems[+t.dataset.i].imgMode = t.dataset.mode; buildTipEditor(); return; }
    if (t.dataset.emj != null) { e.stopPropagation(); const i = +t.dataset.emj, p = $('emj_' + i); buildEmojiPicker(p, i); p.classList.toggle('open'); return; }
    if (t.dataset.cmd) {
      const i = +t.dataset.i, ta = el.querySelector(`[data-ta="${i}"]`), sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
      const map = { h1: '# ' + (sel || '見出し'), h2: '## ' + (sel || '小見出し'), bold: '**' + (sel || '太字') + '**', italic: '*' + (sel || '斜体') + '*', strike: '~~' + (sel || '取り消し') + '~~', code: '`' + (sel || 'code') + '`', ul: '\n- ' + (sel || '項目'), ol: '\n1. ' + (sel || '項目'), tag: '#' + (sel || 'タグ') };
      insertAt(ta, map[t.dataset.cmd]);
    }
  };
}
function buildColorPanel(p, i) {
  p.innerHTML = `<div class="cgrid">${PRESET_COLORS.map((c) => `<div style="background:${c}" data-col="${c}" title="${c}"></div>`).join('')}</div><div class="crow"><input type="color" aria-label="色"><input type="text" placeholder="#ffffff" maxlength="7" aria-label="色コード"><button class="btn sm" type="button">適用</button></div>`;
  const apply = (col) => {
    if (!/^#[0-9a-f]{3,8}$/i.test(col)) return;
    const ta = $('tipEditor').querySelector(`[data-ta="${i}"]`), s = ta.selectionStart, e = ta.selectionEnd, sel = ta.value.slice(s, e);
    if (sel) insertAt(ta, '[color:' + col + ']' + sel + '[/color]');
    else { tipItems[i].textColor = col; buildTipEditor(); }
    p.classList.remove('open');
  };
  p.onclick = (e) => {
    e.stopPropagation();
    const c = e.target.closest('[data-col]'); if (c) { apply(c.dataset.col); return; }
    if (e.target.closest('button')) apply(p.querySelector('input[type=text]').value.trim() || p.querySelector('input[type=color]').value);
  };
  p.querySelector('input[type=color]').oninput = (e) => { p.querySelector('input[type=text]').value = e.target.value; };
}
function buildEmojiPicker(p, i) {
  const tabs = Object.keys(EMOJIS).concat(customEmojis.length ? ['カスタム'] : []);
  let cur = p.dataset.tab || tabs[0];
  const draw = () => {
    p.dataset.tab = cur;
    const cells = cur === 'カスタム' ? customEmojis.map((c, ci) => `<button type="button" data-ce="${ci}"><img src="${safeUrl(c.dataUrl)}" alt="${esc(c.name)}"></button>`).join('')
      : EMOJIS[cur].map((em) => `<button type="button" data-em="${em}">${em}</button>`).join('');
    p.innerHTML = `<div class="emj-tabs">${tabs.map((t) => `<button type="button" class="${t === cur ? 'on' : ''}" data-tab="${t}">${t}</button>`).join('')}<button type="button" data-addce="1">＋追加</button></div><div class="emj-grid">${cells}</div><div class="crow"><input type="text" placeholder="画像 / GIF / YouTube の URL" aria-label="URL"><button class="btn sm" type="button" data-ins="1">挿入</button></div>`;
  };
  draw();
  p.onclick = (e) => {
    e.stopPropagation();
    const b = e.target.closest('button'); if (!b) return;
    const ta = $('tipEditor').querySelector(`[data-ta="${i}"]`);
    if (b.dataset.tab) { cur = b.dataset.tab; draw(); }
    else if (b.dataset.em) { insertAt(ta, b.dataset.em); p.classList.remove('open'); }
    else if (b.dataset.ce != null) { insertAt(ta, ':' + customEmojis[+b.dataset.ce].name + ':'); p.classList.remove('open'); }
    else if (b.dataset.ins) { const u = p.querySelector('input').value.trim(); if (!safeUrl(u)) return; insertAt(ta, isVideoUrl(u) ? '[yt:' + u + ']' : '[img:' + u + ']'); p.classList.remove('open'); }
    else if (b.dataset.addce) { p.classList.remove('open'); openCe(() => { cur = 'カスタム'; }); }
  };
}
let ceDone = null, ceData = '';
function openCe(cb) { ceDone = cb; ceData = ''; $('cePrev').classList.add('hidden'); $('ceLbl').classList.remove('hidden'); $('ceFileInp').value = ''; $('ceName').value = ''; openModal('ceModal'); }

function resetForm() {
  editId = null; editFull = null; imgPending = '';
  ['fName', 'fTheme', 'fLen', 'fWs', 'fDesc', 'imgUrlInp', 'videoUrlInp'].forEach((id) => { $(id).value = ''; });
  fillDiffSelect('normal'); fillCatPick([]);
  $('imgFilePrev').classList.add('hidden'); $('imgUrlPrev').innerHTML = ''; $('imgFileInp').value = ''; $('videoPrev').innerHTML = '';
  $('editBanner').classList.add('hidden');
  $('editTitle').textContent = 'マップを追加'; $('editDisp').textContent = 'ENTRY';
  $('btnSave').textContent = auth.admin ? '保存して公開' : '追加を申請';
  setImgMode('file');
  tipItems = []; itemItems = []; stageItems = []; bgmItems = []; mapCats = DEFAULT_ITEM_CATS.slice();
  buildCatBox(); buildItemEditor(); buildStageEditor(); buildBgmEditor(); buildTipEditor();
}
let editFull = null;
function startEdit(id) {
  resetForm();
  $('btnSave').disabled = true;
  getFull(id).then((m) => { $('btnSave').disabled = false; fillEdit(m, id); }).catch((e) => toast(e.message));
}
function fillEdit(m, id) {
  if (!m) { toast('マップが見つかりません'); location.hash = '#/maps'; return; }
  editFull = m;
  editId = id;
  $('fName').value = m.name || ''; fillDiffSelect(m.difficulty || 'normal');
  $('fTheme').value = m.theme === '—' ? '' : m.theme || ''; $('fLen').value = m.length === '—' ? '' : m.length || '';
  $('fWs').value = m.workshopId || ''; $('fDesc').value = m.desc || '';
  fillCatPick(m.categories);
  if (m.imageUrl) { if (/^data:/.test(m.imageUrl)) { setImgMode('file'); imgPending = m.imageUrl; showImgFilePrev(m.imageUrl); } else { setImgMode('url'); $('imgUrlInp').value = m.imageUrl; $('imgUrlPrev').innerHTML = safeUrl(m.imageUrl) ? `<img class="tip-iprev" src="${safeUrl(m.imageUrl)}" alt="">` : ''; } }
  $('videoUrlInp').value = m.videoUrl || ''; $('videoPrev').innerHTML = ytEmbed(m.videoUrl || '');
  mapCats = m.cats && m.cats.length ? m.cats.slice() : DEFAULT_ITEM_CATS.slice();
  const mode = (u) => (u ? (/^data:/.test(u) ? 'file' : 'url') : 'none');
  stageItems = m.stages.map((s) => ({ name: s.name || '', caption: s.caption || '', pages: stagePages(s) }));
  itemItems = m.items.map((it) => ({ name: it.name || '', cat: it.cat || mapCats[0] || 'その他', team: itemTeam(it), desc: it.desc || '', duration: it.duration || '', cooldown: it.cooldown || '', images: Array.isArray(it.images) && it.images.length ? it.images.slice() : (it.imageUrl ? [it.imageUrl] : []), videos: Array.isArray(it.videos) ? it.videos.slice() : [] }));
  bgmItems = m.bgms.map((b) => ({ url: b.url || '', title: b.title || '', artist: b.artist || '', service: b.service || '', timing: b.timing || '', thumb: b.thumb || '' }));
  tipItems = m.tips.map((t) => ({ text: t.text || '', imageUrl: t.imageUrl || '', imgMode: mode(t.imageUrl), fontSize: t.fontSize || 13, fontFamily: t.fontFamily || '', textColor: t.textColor || '' }));
  buildCatBox(); buildItemEditor(); buildStageEditor(); buildBgmEditor(); buildTipEditor();
  $('editBanner').textContent = '編集中: ' + m.name; $('editBanner').classList.remove('hidden');
  $('editTitle').textContent = 'マップを編集'; $('editDisp').textContent = 'EDIT';
  $('btnSave').textContent = auth.admin ? '更新' : '編集を申請';
}
function collectForm() {
  const name = $('fName').value.trim();
  const ws = $('fWs').value.trim();
  return {
    name, difficulty: $('fDiff').value, theme: $('fTheme').value.trim() || '—', length: $('fLen').value.trim() || '—', author: '',
    desc: $('fDesc').value, imageUrl: imgMode === 'url' ? $('imgUrlInp').value.trim() : imgPending || '',
    videoUrl: $('videoUrlInp').value.trim(), videoThumbUrl: '',
    workshopId: /^\d{6,12}$/.test(ws) ? ws : '',
    categories: Array.from($('fCats').querySelectorAll('input:checked')).map((x) => x.value),
    bgms: bgmItems.filter((b) => b.url.trim()).map((b) => ({ url: b.url.trim(), title: b.title.trim(), artist: b.artist.trim(), service: b.service || detectService(b.url), timing: b.timing || '', thumb: b.thumb || '' })),
    cats: mapCats.slice(),
    stages: stageItems.map((s) => {
      const pages = s.pages.map((p) => ({ title: ss(p.title).trim(), images: p.images.filter((u) => ss(u).trim()), body: ss(p.body).trim(), videos: p.videos.map((u) => ss(u).trim()).filter((u) => /^https?:\/\//i.test(u)) }))
        .filter((p) => p.title || p.images.length || p.body || p.videos.length);
      const first = pages.find((p) => p.images.length);
      return { name: s.name.trim(), caption: s.caption.trim(), imageUrl: first ? first.images[0] : '', pages };   // imageUrl = 前の形との互換 (一覧などで使う 1 枚目)
    }).filter((s) => s.name || s.pages.length),
    items: itemItems.filter((it) => it.name.trim()).map((it) => ({ name: it.name.trim(), cat: it.cat || 'その他', team: it.team || 'human', desc: it.desc.trim(), duration: ss(it.duration).trim(), cooldown: ss(it.cooldown).trim(), imageUrl: it.images[0] || '', images: it.images, videos: (it.videos || []).map((u) => ss(u).trim()).filter((u) => /^https?:\/\//i.test(u)).slice(0, 10) })),
    tips: tipItems.filter((t) => t.text.trim()).map((t) => ({ text: t.text.trim(), imageUrl: t.imgMode === 'none' ? '' : t.imageUrl || '', fontSize: t.fontSize || 13, fontFamily: t.fontFamily || '', textColor: t.textColor || '' }))
  };
}
let pendingSubmit = null;
function onSave() {
  const c = collectForm();
  if (!c.name) { $('fName').focus(); toast('マップ名を入れてください'); return; }
  const now = new Date().toISOString();
  if (editId) {
    const old = editFull && editFull.id === editId ? editFull : null; if (!old) { toast('編集するマップが見つかりません'); return; }
    if (auth.admin) {
      const o = Object.assign({}, old, c, { id: old.id, status: old.status === 'pending' ? 'pending' : 'approved', stars: old.stars || 3, addedAt: old.addedAt, updatedAt: now });
      saveRow(o).then(() => { toast('更新しました'); return loadAll(); }).then(() => { location.hash = '#/map/' + encodeURIComponent(o.id); }).catch((e) => toast('保存できませんでした: ' + e.message));
    } else {
      const p = Object.assign(c, { id: 'proposal_' + old.id + '_' + Date.now(), status: 'pending', proposalFor: old.id, proposalForName: old.name, addedAt: now });
      openSubmit('edit', p, old.name);
    }
  } else {
    const nid = c.name.toLowerCase().replace(/[^a-z0-9_]/g, '_') + '_' + Date.now();
    const o = Object.assign(c, { id: nid, stars: 3, addedAt: now });
    if (auth.admin) {
      o.status = 'approved';
      saveRow(o).then(() => { toast('公開しました'); return loadAll(); }).then(() => { location.hash = '#/map/' + encodeURIComponent(nid); }).catch((e) => toast('保存できませんでした: ' + e.message));
    } else { o.status = 'pending'; openSubmit('add', o, ''); }
  }
}
function openSubmit(mode, obj, target) {
  pendingSubmit = obj;
  $('submitTtl').firstChild.textContent = mode === 'edit' ? '編集を申請 ' : 'マップを申請 ';
  $('submitHint').textContent = mode === 'edit' ? '「' + target + '」の編集内容を管理人に送ります。管理人が確認してから反映されます。' : 'このマップを管理人に送ります。管理人が確認してから公開されます。';
  $('submitName').value = auth.steamid ? myName() : lsGet('zg_nick', '');
  openModal('submitModal');
  setTimeout(() => $('submitName').focus(), 50);
}
function confirmSubmit() {
  if (!pendingSubmit) return;
  const nm = $('submitName').value.trim();
  if (!nm) { $('submitName').focus(); toast('名前を入れてください'); return; }
  lsSet('zg_nick', nm);
  const o = Object.assign(pendingSubmit, { submitter: nm });
  closeModal('submitModal');
  saveRow(o).then(() => { pendingSubmit = null; toast('申請を受け付けました。管理人の確認後に公開されます'); location.hash = '#/maps'; return loadAll(); })
    .catch((e) => toast('申請できませんでした: ' + e.message));
}

// ================= ランキング =================
let players = null, rankTab = 'all';
function loadPlayers(force) {
  if (players && !force) return Promise.resolve(players);
  loading(true);
  return rest('players?select=steamid,name,avatar,rounds,wins,titles,sel_title,stats&limit=5000')
    .then((r) => { players = Array.isArray(r) ? r : []; fillMissingAvatars(); return players; })
    .catch((e) => { toast('戦績を読めませんでした: ' + e.message); players = []; return players; })
    .finally(() => loading(false));
}
// ゲームの中だけで遊んでいる人はアイコンが空なので、サーバー側で Steam から取ってきてもらう (読み込み 1 回につき 1 度)
function fillMissingAvatars() {
  const ids = players.filter((p) => !p.avatar && /^\d{17}$/.test(ss(p.steamid))).sort((a, b) => (b.rounds | 0) - (a.rounds | 0)).map((p) => p.steamid).slice(0, 20);
  if (!ids.length) return;
  fn('avatars', { ids }).then((j) => {
    const av = (j && j.avatars) || {}; let changed = false;
    players.forEach((p) => { if (!p.avatar && av[p.steamid]) { p.avatar = av[p.steamid]; changed = true; } });
    if (!changed) return;
    if (route.page === 'rank') renderRank();
    else if ((route.page === 'player' || route.page === 'me') && document.querySelector('#pgPlayer .prof .av')) onRoute();
  }).catch(() => {});
}
function rw(p, tab) {
  const s = p.stats || {};
  if (tab === 'all') return { r: p.rounds | 0, w: p.wins | 0 };
  if (tab.indexOf('d:') === 0) { const x = (s.diff || {})[tab.slice(2)] || {}; return { r: x.r | 0, w: x.w | 0 }; }
  const x = (s.cat || {})[tab.slice(2)] || {}; return { r: x.r | 0, w: x.w | 0 };
}
function avatarHtml(p, cls) {
  const u = p && p.avatar && /^https:\/\//.test(p.avatar) ? esc(p.avatar) : '';
  return u ? `<img class="${cls || ''}" src="${u}" alt="" loading="lazy">` : `<span class="av ${cls || ''}"></span>`;
}
function renderRank() {
  const tabs = [['all', '総合', '']].concat(DIFFS.filter((d) => !d.legacy).map((d) => ['d:' + d.k, d.l, d.c])).concat(CATS.map((c) => ['c:' + c.k, c.k, '']));
  $('rankTabs').innerHTML = tabs.map((t) => `<button type="button" class="${rankTab === t[0] ? 'on' : ''}" data-tab="${esc(t[0])}">${t[2] ? `<span class="sw" style="background:${t[2]}"></span>` : ''}${esc(t[1])}</button>`).join('');
  $('rankMin').textContent = RANK_MIN;
  $('rankBody').innerHTML = '<p class="hint">読み込み中…</p>';
  loadPlayers().then((ps) => {
    const rows = ps.map((p) => Object.assign({ p }, rw(p, rankTab))).filter((x) => x.r >= RANK_MIN)
      .sort((a, b) => pct(b.w, b.r) - pct(a.w, a.r) || b.w - a.w || b.r - a.r).slice(0, 100);
    if (!rows.length) { $('rankBody').innerHTML = '<div class="empty-box"><b>ランキングに載るプレイヤーはまだいません</b>記録しているサーバーで遊ぶと、ここに戦績が載ります。</div>'; return; }
    $('rankBody').innerHTML = `<table class="rank"><thead><tr><th>#</th><th>プレイヤー</th><th>勝率</th><th>勝ち / ラウンド</th></tr></thead><tbody>` +
      rows.map((x, i) => { const v = pct(x.w, x.r); return `<tr class="row" data-sid="${esc(x.p.steamid)}"><td class="no">${i + 1}</td><td><div class="who">${avatarHtml(x.p)}<span class="nm">${esc(x.p.name || x.p.steamid)}</span>${x.p.sel_title ? `<span class="ttl">${esc(x.p.sel_title)}</span>` : ''}</div></td><td><div class="rate"><div class="b"><span style="width:${v}%"></span></div><span class="v">${v}%</span></div></td><td class="num">${x.w} / ${x.r}</td></tr>`; }).join('') + '</tbody></table>';
  });
}

// ================= プレイヤー =================
const GUN_NAMES = { ak47: 'AK-47', m4a1: 'M4A4', m4a1_silencer: 'M4A1-S', famas: 'FAMAS', galilar: 'Galil AR', aug: 'AUG', sg556: 'SG 553', awp: 'AWP', ssg08: 'SSG 08', scar20: 'SCAR-20', g3sg1: 'G3SG1',
  p90: 'P90', bizon: 'PP-Bizon', mac10: 'MAC-10', mp5sd: 'MP5-SD', mp7: 'MP7', mp9: 'MP9', ump45: 'UMP-45', negev: 'Negev', m249: 'M249', nova: 'Nova', xm1014: 'XM1014', mag7: 'MAG-7', sawedoff: 'Sawed-Off',
  deagle: 'Desert Eagle', elite: 'Dual Berettas', fiveseven: 'Five-SeveN', glock: 'Glock-18', hkp2000: 'P2000', usp_silencer: 'USP-S', p250: 'P250', tec9: 'Tec-9', cz75a: 'CZ75-Auto', revolver: 'R8 Revolver' };
const gunName = (k) => GUN_NAMES[ss(k).replace(/^weapon_/, '')] || ss(k).replace(/^weapon_/, '').toUpperCase();
const RAR_COLORS = ['', '#8fb3e6', '#b78cf0', '#f0a24a', '#f0d24a'];
let mvpAudio = null;
function stopPreview() { if (mvpAudio) { mvpAudio.pause(); mvpAudio = null; } document.querySelectorAll('.playing').forEach((x) => { x.classList.remove('playing'); x.style.removeProperty('--lv'); }); const o = $('lbMvp'); if (o) o.remove(); }
function ymdhm(sec) { const d = new Date(sec * 1000); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
// ───── シーズンパス・デイリー / ウィークリー・シーズンクエスト・ログイン (ゲームサーバーの ZeHud 0.99.76 から届く) ─────
function spanJa(ms, ceilDays) {
  if (!(ms > 0)) return '';
  const m = Math.floor(ms / 60000);
  if (m >= 1440) return (ceilDays ? Math.ceil(ms / 86400000) : Math.floor(m / 1440)) + ' 日';
  return m >= 60 ? Math.floor(m / 60) + ' 時間' + (m % 60 ? ' ' + (m % 60) + ' 分' : '') : Math.max(1, m) + ' 分';
}
function questList(list, emptyMsg) {
  if (!Array.isArray(list)) return `<div class="q-empty">${emptyMsg}</div>`;
  return `<div class="qlist">${list.map((q) => {
    const g = Math.max(1, Number(q.g) || 1), v = Math.min(g, Math.max(0, Number(q.p) || 0)), pc = q.done ? 100 : Math.floor(v * 100 / g);
    return `<div class="q ${q.done ? 'done' : ''}">
      <div class="q-h"><i class="ti ${q.done ? 'ti-circle-check-filled' : 'ti-circle-dashed'}"></i><b>${esc(q.n)}</b><span class="q-pct">${q.done ? '達成' : pc + '<small>%</small>'}</span></div>
      <div class="q-bar"><span style="width:${pc}%"></span></div>
      <div class="q-f"><span class="q-n">${Number(q.done ? g : v).toLocaleString()} / ${g.toLocaleString()}</span>${q.rw ? `<span class="q-rw">${esc(q.rw)}</span>` : ''}</div>
    </div>`;
  }).join('')}</div>`;
}
function seasonHtml(ps, shead) {
  if (!ps || !ps.season) {
    return `<div class="tnote" style="margin-top:28px"><i class="ti ti-info-circle"></i><div><b>シーズンパスとお題の進み具合は、まだ届いていません</b>ゲームサーバーの ZeHud を 0.99.76 にして、一度サーバーで遊ぶと、ここにシーズンパスのランク・デイリー・ウィークリー・シーズンクエスト・ログイン日数が出ます。</div></div>`;
  }
  const now = Date.now(), se = ps.season, tiers = Math.max(1, se.tiers | 0), tier = Math.min(tiers, se.tier | 0);
  const ended = se.end && se.end < now;
  const need = se.need | 0, cur = se.cur | 0, pc = need ? Math.min(100, Math.floor(cur * 100 / need)) : 100;
  const rewards = Array.isArray(se.rewards) ? se.rewards : [];
  const nextR = tier < tiers ? rewards[tier] : '';
  let h = `<div class="sp">
    <div class="sp-k"><span>${esc(se.name || '')}</span>${ended ? '<span class="sp-end">このシーズンは終わりました。新しいシーズンは、サーバーに入ると始まります</span>' : se.end ? `<span class="sp-left">残り ${spanJa(se.end - now, true)}</span>` : ''}</div>
    <div class="sp-row"><div class="sp-rank"><small>ランク</small><b>${ended ? 0 : tier}</b><span>/ ${tiers}</span></div>
      <div class="sp-r"><div class="sp-bar"><span style="width:${ended ? 0 : pc}%"></span></div>
        <div class="sp-n">${ended ? '' : tier >= tiers ? 'ランクは最大です' : `次のランクまで <b>${(need - cur).toLocaleString()}</b> XP（${cur.toLocaleString()} / ${need.toLocaleString()}）`}</div></div></div>
    ${!ended && nextR ? `<div class="sp-next"><i class="ti ti-gift"></i>次のごほうび（ランク ${tier + 1}）<b>${esc(nextR)}</b></div>` : ''}
  </div>`;
  h += shead('PASS', 'シーズンパスのごほうび', 'ランクが上がると、その場で自動でもらえます。横にスクロールできます');
  h += `<div class="sp-track" id="spTrack">${rewards.map((r, i) => {
    const t = i + 1, st = !ended && t <= tier ? 'got' : !ended && t === tier + 1 ? 'next' : '';
    const big = t === 50 || t === tiers || t % 10 === 0 ? ' big' : '';
    return `<div class="sp-c ${st}${big}" ${st === 'next' ? 'id="spNext"' : ''}><span class="sp-t">${t}</span><span class="sp-rw">${esc(r)}</span>${st === 'got' ? '<i class="ti ti-check"></i>' : ''}</div>`;
  }).join('')}</div>`;
  const dEnd = Number(ps.dailyEnd) || 0, wEnd = Number(ps.weeklyEnd) || 0;
  const daily = dEnd > now ? ps.daily : null, weekly = wEnd > now ? ps.weekly : null;
  const doneN = (l) => (Array.isArray(l) ? l.filter((q) => q.done).length + ' / ' + l.length + ' 達成' : '');
  h += shead('DAILY', 'デイリー', [daily ? doneN(daily) : '', dEnd > now ? 'リセットまで ' + spanJa(dEnd - now) : '', ps.dailyAll ? '全部達成で ' + esc(ps.dailyAll) : ''].filter(Boolean).join('　'));
  h += questList(daily, '今日のデイリーは、今日サーバーに入ると決まります。');
  h += shead('WEEKLY', 'ウィークリー', [weekly ? doneN(weekly) : '', wEnd > now ? 'リセットまで ' + spanJa(wEnd - now) : '', ps.weeklyAll ? '全部達成で ' + esc(ps.weeklyAll) : ''].filter(Boolean).join('　'));
  h += questList(weekly, '今週のウィークリーは、今週サーバーに入ると決まります。');
  h += shead('SEASON QUEST', 'シーズンクエスト', 'シーズン中に 1 回ずつ');
  h += questList(ended ? null : ps.squest, 'このシーズンのクエストは、サーバーに入ると決まります。');
  const lg = ps.login || {};
  const idx = Math.min(6, Math.max(0, lg.idx | 0)), start = Math.max(1, (lg.today ? (lg.streak | 0) : (lg.streak | 0) + 1) - idx);
  h += shead('LOGIN', 'ログイン', `${lg.streak | 0} 日連続　合計 ${lg.total | 0} 日`);
  h += `<div class="lg">${(Array.isArray(lg.cells) ? lg.cells : []).slice(0, 7).map((c, i) => {
    const st = i < idx || (i === idx && lg.today) ? 'got' : i === idx ? 'today' : '';
    return `<div class="lg-c ${st}"><span class="lg-d">連続 ${start + i} 日目</span><span class="lg-rw">${esc(c)}</span><span class="lg-s">${st === 'got' ? (i === idx ? '今日もらいました' : 'もらいました') : st === 'today' ? '今日入るともらえます' : ''}</span></div>`;
  }).join('')}</div>`;
  h += `<p class="hint sp-foot">お題は、サーバーに ${ps.minPlayers | 0 || 10} 人以上いるときだけ進みます。${ps.at ? `この内容は ${ymdhm(Math.floor(ps.at / 1000))} にサーバーから届いたものです。` : ''}</p>`;
  return h;
}
function bindSeason() {
  const tr = $('spTrack'), nx = $('spNext');
  if (tr && nx) tr.scrollLeft = Math.max(0, nx.offsetLeft - tr.offsetLeft - 120);
}
// ================= MVP の曲の管理 (管理人だけ。#/admin/mvp) =================
// 管理人でない人には、ページも入り口も出さない (サイトの処理も Edge Function が管理人か確かめる)
function loadScriptOnce(src) {
  if (document.querySelector('script[data-src="' + src + '"]')) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src + '?v=' + Date.now().toString(36).slice(0, 5); s.dataset.src = src; s.onload = res; s.onerror = () => rej(new Error(src + ' を読み込めませんでした')); document.head.appendChild(s); });
}
// ================= ZE アプリと連携 (#/applink/<port>/<state>) =================
// ZE アプリ (この PC の 127.0.0.1) に、ZE GUIDE のログインを渡す。管理人だけ (キットの更新に使う)
function renderAppLink(arg) {
  const el = $('pgPlayer');
  const m = /^(\d{4,5})\/([a-z0-9]{16,64})$/.exec(arg || '');
  const port = m ? Number(m[1]) : 0;
  const head = '<div class="lhead"><h1>ZE アプリと連携</h1></div>';
  if (!m || port < 1024 || port > 65535) { el.innerHTML = head + '<div class="empty-box"><b>連携の URL がおかしいです</b>ZE アプリの「ZE GUIDE にログイン」からやり直してください。</div>'; return; }
  if (!auth.steamid) {
    el.innerHTML = head + '<p class="hint" style="max-width:60ch;margin-bottom:20px">ZE アプリでキットを自動で更新するには、管理人の Steam アカウントでログインしてください。</p><button class="cta" type="button" id="alLogin"><i class="ti ti-brand-steam"></i>Steam でログイン</button>';
    $('alLogin').onclick = () => { try { sessionStorage.setItem('zg_applink', '#/applink/' + arg); } catch (e) { /* */ } login(); };
    return;
  }
  if (!auth.admin) { el.innerHTML = head + '<div class="empty-box"><b>管理人だけ連携できます</b>キットの更新は、ZE GUIDE の管理人のアカウントだけが受け取れます。</div>'; return; }
  el.innerHTML = head + `<p class="hint" style="max-width:62ch;margin-bottom:20px">この PC の ZE アプリ (127.0.0.1:${port}) に、${esc(myName())} のログインを渡します。ZE アプリは、これでキットの新しい版を受け取れるようになります。心当たりがないときは押さないでください。</p><button class="cta" type="button" id="alGo"><i class="ti ti-link"></i>ZE アプリと連携する</button>`;
  $('alGo').onclick = () => { location.href = 'http://127.0.0.1:' + port + '/link?state=' + encodeURIComponent(m[2]) + '&token=' + encodeURIComponent(auth.token); };
}
function renderMvpAdmin() {
  const el = $('pgPlayer');
  stopPreview();
  if (!auth.admin) { el.innerHTML = '<div class="empty-box" style="margin-top:32px"><b>ページが見つかりません</b><a href="#/">ロビーへ</a></div>'; return; }
  el.innerHTML = '<p class="hint" style="padding:44px 0">読み込み中</p>';
  loadScriptOnce('mvp-audio.js').then(() => loadScriptOnce('mvp-admin.js')).then(() => window.MvpAdmin.render(el))
    .catch((e) => { el.innerHTML = `<div class="empty-box" style="margin-top:32px"><b>読み込めませんでした</b>${esc(e.message)}</div>`; });
}
// MVP の曲の一覧 = ゲームサーバーから届いた一覧 (site_kv mvp) + 管理人がサイトで変えた所 (site_kv mvp_site)。
// サイトで足した曲は、ゲームに反映したものだけ (Edge Function の mvpCatalog と同じ)
function mergeMvpCatalog(cat, site) {
  const S = (site && site.tracks) || {}, liveAt = Number(site && site.liveAt) || 0, live = (at) => !!at && at <= liveAt;
  const m = (t, s) => {
    const r = Object.assign({}, t); if (!s) return r;
    if (typeof s.name === 'string' && s.name) r.name = s.name;
    if (typeof s.artist === 'string') r.artist = s.artist;
    if (typeof s.work === 'string') r.work = s.work;
    if (typeof s.price === 'number' && isFinite(s.price)) r.price = s.price;
    if (s.image) r.image = s.image;
    if (s.added && s.audio) r.preview = s.audio;
    return r;
  };
  const seen = new Set(), out = [];
  ((cat && cat.tracks) || []).filter((t) => t && t.id).forEach((t) => { seen.add(String(t.id)); out.push(m(t, S[t.id])); });
  Object.keys(S).forEach((id) => { const s = S[id]; if (!seen.has(id) && s && s.added && live(s.audioAt)) out.push(m({ id, name: id, artist: '', price: 0, preview: '' }, s)); });
  return out;
}
function renderPlayer(sid, isMe, sub) {
  const el = $('pgPlayer');
  stopPreview();
  if (isMe && !auth.steamid) {
    const t = { season: ['シーズン', 'ログインすると、シーズンパスのランクとごほうび、デイリーとウィークリーのお題の進み具合が出ます。'], shop: ['ショップ', 'ZE ポイントで、武器スキンと MVP の曲を買えます。ポイントはサーバーで遊ぶとたまります。'] }[sub]
      || ['マイページ', 'ログインすると、レベル、ZE ポイント、スキンと MVP の曲、最近遊んだマップの記録が出ます。'];
    el.innerHTML = `<div class="lhead"><h1>${t[0]}</h1></div><p class="hint" style="max-width:60ch;margin-bottom:24px">${t[1]}</p><button class="btn acc" type="button" id="loginBtn2"><i class="ti ti-brand-steam"></i>Steam でログイン</button><div id="outShop"></div>`;
    $('loginBtn2').onclick = login;
    if (sub === 'shop') Promise.all([loadSongs(), rest('site_kv?select=data&key=eq.skins').catch(() => [])]).then(([l, k]) => {
      if (!$('outShop')) return;
      const w = wepShelf(wepList((((k && k[0] && k[0].data) || {}).human || []).filter((x) => x && x.id)), {});
      $('outShop').innerHTML = w + (l.length ? '<h2 class="subh" style="margin-top:44px">MVP の曲</h2><div id="songs"></div>' : '');
      if (!l.length) return;
      songBox($('songs'), l.slice().reverse(), { who: 'あなたの名前', map: liveSrv && liveSrv.map, act: (x) => priceHtml(x), tag: (x) => `<span class="jk-p">${x.price > 0 ? Number(x.price).toLocaleString() + ' pt' : '無料'}</span>` });
    });
    return;
  }
  if (isMe) sid = auth.steamid;
  const subPage = isMe && ['titles', 'season', 'shop'].includes(sub) ? sub : '';
  el.innerHTML = '<p class="hint" style="padding:44px 0">読み込み中</p>';
  const one = (q) => rest(q).then((r) => (Array.isArray(r) ? r[0] : null)).catch(() => null);
  // ほかの人のページは、名前・アイコン・レベル・称号・勝率だけ (ポイントや持ち物は読まない)
  const sidQ = encodeURIComponent(sid), none = Promise.resolve(null);
  Promise.all([loadPlayers(true), one((isMe ? 'player_prefs?select=*' : 'player_prefs?select=sel_title') + '&steamid=eq.' + sidQ),
    one((isMe ? 'players?select=profile,updated_at,credits,playtime_min' : 'players?select=lv:profile->lv') + '&steamid=eq.' + sidQ),
    isMe ? one('site_kv?select=data&key=eq.mvp') : none, isMe ? one('site_kv?select=data&key=eq.mvp_previews') : none,
    isMe ? one('site_kv?select=data&key=eq.skins') : none, isMe ? one('site_kv?select=data&key=eq.server') : none,
    isMe ? one('site_kv?select=data&key=eq.mvp_site') : none]).then(([ps, pref, prow, cat, prev, skc, srv, msite]) => {
    const p0 = ps.find((x) => x.steamid === sid) || (isMe && auth.player) || null;
    const p = p0 && isMe && prow ? Object.assign({}, p0, { credits: prow.credits, playtime_min: prow.playtime_min }) : p0;
    const pf = isMe ? ((prow && prow.profile) || {}) : { lv: prow ? Number(prow.lv) || 0 : 0 };
    const sel = pref && pref.sel_title != null ? pref.sel_title : (p ? p.sel_title : '');
    const shareUrl = location.origin + location.pathname + '#/player/' + sid;
    const name = (p && p.name) || 'Steam ユーザー';
    const lv = pf.lv | 0, need = Math.max(1, pf.need | 0), xpPct = lv ? Math.min(100, Math.round((pf.xp | 0) * 100 / need)) : 0;
    const hero = `<div class="ph ${subPage ? 'mini' : ''}">
      <div class="ph-av">${avatarHtml(p)}${lv ? `<span class="ph-lv"><small>Lv</small>${lv}</span>` : ''}</div>
      <div class="ph-main">
        ${sel ? `<span class="ph-ttl">${esc(sel)}</span>` : ''}
        <h1 class="ph-name">${esc(name)}</h1>
        ${lv && isMe ? `<div class="ph-xp"><div class="ph-xpbar"><span style="width:${xpPct}%"></span></div><span>次の Lv まで ${Math.max(0, need - (pf.xp | 0)).toLocaleString()} XP</span></div>` : ''}
        <div class="ph-links"><a href="https://steamcommunity.com/profiles/${esc(sid)}" target="_blank" rel="noopener"><i class="ti ti-brand-steam"></i>Steam プロフィール</a>
          <button type="button" id="shareCopy"><i class="ti ti-link"></i>URL をコピー</button>
          <a target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?text=${encodeURIComponent(name + ' の ZE 戦績 勝率 ' + (p ? pct(p.wins, p.rounds) : 0) + '%')}&url=${encodeURIComponent(shareUrl)}"><i class="ti ti-brand-x"></i>ポスト</a>
          ${isMe ? '<button type="button" id="logoutBtn"><i class="ti ti-logout"></i>ログアウト</button>' : ''}</div>
      </div>
      ${isMe ? `<div class="ph-wallet"><span class="k">ZE ポイント</span><b>${Number((p && p.credits) || 0).toLocaleString()}</b>${pf.shard != null ? `<span class="mats">欠片 ${(pf.shard | 0).toLocaleString()}　結晶 ${(pf.crystal | 0).toLocaleString()}</span>` : ''}</div>` : ''}
    </div>`;
    if (!p || !(p.rounds > 0)) {
      el.innerHTML = hero + `<div class="empty-box" style="margin-top:32px"><b>サーバーでの記録はまだありません</b>記録しているサーバーに同じ Steam アカウントで入ると、ここに戦績が載ります。</div>`;
      bindPlayerHead(sid, shareUrl); return;
    }
    const s = p.stats || {};
    const dget = (k) => (s.diff || {})[k] || {}, cget = (k) => (s.cat || {})[k] || {};
    const brk = (label, color, x) => { const v = pct(x.w | 0, x.r | 0); return `<div class="r"><span class="l">${color ? `<span class="sw" style="background:${color}"></span>` : ''}${esc(label)}</span><div class="rate" style="flex:1;min-width:0"><div class="b"><span style="width:${v}%"></span></div><span class="v">${v}%</span></div><span class="num" style="font-size:12px">${x.w | 0}/${x.r | 0}</span></div>`; };
    const shead = (en, ja, sub) => `<h2 class="shead"><span class="ja">${ja}</span>${sub ? `<span class="sub">${sub}</span>` : ''}</h2>`;
    const statCell = (k, v, sub, hl) => `<div class="stat ${hl ? 'hl' : ''}"><div class="k">${k}</div><div class="v">${v}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div>`;
    // 称号: ゲームから届いた進み具合 (0.99.75 から)。まだ届いていなければ、決まっている称号の一覧だけ
    const ownT = new Set(p.titles || []);
    const tprog = Array.isArray(pf.tprog) ? pf.tprog.filter((x) => x && x.t) : [];
    const tlist = tprog.length ? tprog.map((x) => ({ t: String(x.t), d: String(x.d || ''), v: Number(x.v), g: Number(x.g) })) : TITLES.map(([t, d]) => ({ t, d, v: -1, g: 0 }));
    const tTotal = new Set(tlist.map((x) => x.t).concat([...ownT])).size;
    const subTabs = isMe ? `<nav class="tabs ptabs" aria-label="マイページ"><a href="#/me" class="${subPage ? '' : 'on'}">プロフィール</a><a href="#/me/season" class="${subPage === 'season' ? 'on' : ''}">シーズン${pf.pass && pf.pass.season ? `<span class="ptab-n">ランク ${pf.pass.season.tier | 0}</span>` : ''}</a><a href="#/me/shop" class="${subPage === 'shop' ? 'on' : ''}">ショップ</a><a href="#/me/titles" class="${subPage === 'titles' ? 'on' : ''}">称号<span class="ptab-n">${ownT.size} / ${tTotal}</span></a></nav>` : '';
    const bindTitles = () => {
      if (!isMe || !$('titleGrid')) return;
      $('titleGrid').onclick = (e) => {
        const b = e.target.closest('button[data-title]'); if (!b || b.classList.contains('sel')) return;
        loading(true);
        fn('setTitle', { title: b.dataset.title }).then(() => { toast(b.dataset.title ? '称号を「' + b.dataset.title + '」にしました' : '称号を外しました'); renderPlayer(sid, true, subPage); })
          .catch((er) => toast('称号を変えられませんでした: ' + er.message)).finally(() => loading(false));
      };
    };
    if (!isMe) {
      // ほかのプレイヤー: 簡単なプロフィール
      let o = hero + `<div class="stats pstats">${statCell('勝率', pct(p.wins, p.rounds) + '%', `${(p.wins | 0).toLocaleString()} 勝 / ${(p.rounds | 0).toLocaleString()} ラウンド`, true)}${statCell('称号', ownT.size.toLocaleString(), '個')}</div>`;
      o += shead('TITLES', '持っている称号');
      o += ownT.size ? `<div class="tchips">${[...ownT].map((t) => `<span class="${t === sel ? 'on' : ''}">${esc(t)}</span>`).join('')}</div>` : '<p class="hint">まだありません</p>';
      o += '<p class="hint pub-note">ほかのプレイヤーのページに出るのは、名前・アイコン・レベル・称号・勝率だけです。</p>';
      el.innerHTML = o; bindPlayerHead(sid, shareUrl); return;
    }
    if (subPage === 'season') { el.innerHTML = hero + subTabs + seasonHtml(pf.pass, shead); bindPlayerHead(sid, shareUrl); bindSeason(); return; }
    if (subPage === 'titles') {
      // 称号のページ: 上に取得数、持っている称号 (付け替え)、まだの称号 (進み具合 %)
      const hasProg = tprog.length > 0;
      const rate = (x) => (x.g > 0 && x.v >= 0 ? Math.min(1, x.v / x.g) : -1);
      const pctOf = (x) => Math.floor(rate(x) * 100);
      const got = tlist.filter((x) => ownT.has(x.t));
      [...ownT].forEach((t) => { if (!got.some((x) => x.t === t)) got.push({ t, d: '', v: -1, g: 0 }); });
      got.sort((a, b) => (b.t === sel) - (a.t === sel));
      const todo = tlist.filter((x) => !ownT.has(x.t)).sort((a, b) => rate(b) - rate(a));
      const near = todo.find((x) => rate(x) >= 0 && x.v < x.g);
      const donePct = tTotal ? Math.round(ownT.size * 100 / tTotal) : 0;
      const ownCard = (x) => `<button type="button" class="tc own ${sel === x.t ? 'sel' : ''}" data-title="${esc(x.t)}">
          <span class="tc-h"><i class="ti ti-circle-check"></i><b>${esc(x.t)}</b><em class="tc-act">${sel === x.t ? '付けている' : '付ける'}</em></span>
          ${x.d ? `<span class="tc-d">${esc(x.d)}</span>` : ''}</button>`;
      const lockCard = (x) => {
        const r = rate(x);
        let right, foot;
        if (r >= 0) {
          right = `<span class="tc-pct">${pctOf(x)}<small>%</small></span>`;
          foot = `<div class="tc-bar"><span style="width:${pctOf(x)}%"></span></div><span class="tc-n">${Number(Math.min(x.v, x.g)).toLocaleString()} / ${Number(x.g).toLocaleString()}<span>あと ${Number(Math.max(0, x.g - x.v)).toLocaleString()}</span></span>`;
        } else if (hasProg) {
          right = '<span class="tc-pct tc-na">条件</span>';
          foot = '<span class="tc-n tc-note">回数では数えません。条件を満たすと取れます</span>';
        } else {
          right = '<span class="tc-pct tc-na">—<small>%</small></span>';
          foot = '<div class="tc-bar tc-bar-x"></div><span class="tc-n tc-note">記録待ち</span>';
        }
        return `<div class="tc lock"><span class="tc-h"><i class="ti ti-lock"></i><b>${esc(x.t)}</b>${right}</span><span class="tc-d">${esc(x.d)}</span>${foot}</div>`;
      };
      let t = hero + subTabs;
      t += `<div class="tsum">
        <div class="tsum-k">取得した称号</div>
        <div class="tsum-row"><div class="tsum-n"><b>${ownT.size}</b><span>/ ${tTotal}</span></div>
          <div class="tsum-r"><div class="tsum-b"><span style="width:${donePct}%"></span></div><span class="tsum-p">${donePct}%</span></div></div>
        ${near ? `<p class="tsum-next"><i class="ti ti-target-arrow"></i>次に取れそうな称号 <b>${esc(near.t)}</b> ${pctOf(near)}%・あと ${Number(near.g - near.v).toLocaleString()}</p>` : ''}
      </div>`;
      if (!hasProg && todo.length) t += `<div class="tnote"><i class="ti ti-info-circle"></i><div><b>まだの称号の進み具合 (%) は、まだ届いていません</b>ゲームサーバーの ZeHud を 0.99.75 にして、一度サーバーで遊ぶと、ここに何 % まで進んだかが出ます。</div></div>`;
      if (todo.length) {
        t += shead('LOCKED', 'まだの称号', hasProg ? '進んでいる順。% は今どこまで進んだか' : '');
        t += `<div class="tgrid">${todo.map(lockCard).join('')}</div>`;
      }
      t += shead('OWNED', '持っている称号', 'カードを押すと、その称号を名前の前に付けます。ゲームの中にも反映されます。');
      t += `<div class="tgrid" id="titleGrid">${got.map(ownCard).join('')}<button type="button" class="tc own none ${sel ? '' : 'sel'}" data-title=""><span class="tc-h"><i class="ti ti-circle-off"></i><b>称号なし</b><em class="tc-act">${sel ? '外す' : '付けている'}</em></span><span class="tc-d">名前の前に何も付けない</span></button></div>`;
      el.innerHTML = t; bindPlayerHead(sid, shareUrl); bindTitles(); return;
    }
    let h = hero + subTabs + (subPage === 'shop' ? '' : `<div class="stats pstats">
      ${statCell('勝率', pct(p.wins, p.rounds) + '%', `${(p.wins | 0).toLocaleString()} 勝 / ${(p.rounds | 0).toLocaleString()} ラウンド`, true)}
      ${statCell('遊んだ時間', fmtMin(p.playtime_min), '')}
      ${statCell('MVP', (pf.mvps | 0).toLocaleString(), '回')}
      ${pf.clears != null ? statCell('クリア', (pf.clears | 0).toLocaleString(), `${pf.maps | 0} マップ`) : ''}
      ${(() => { const lg = (pf.pass && pf.pass.login) || pf.login; return lg ? statCell('ログイン', (lg.streak | 0) + ' 日連続', `合計 ${lg.total | 0} 日`) : ''; })()}
      ${statCell('称号', ownT.size + ' / ' + tTotal, '<a href="#/me/titles">進み具合を見る</a>')}
    </div>`);
    // インベントリ・ショップ (スキン・MVP の曲)
    const tracks = mergeMvpCatalog(cat && cat.data, msite && msite.data);
    const previews = (prev && prev.data) || {};
    const owned = new Set(((pf.mvp && pf.mvp.owned) || []).concat(tracks.filter((t) => !(t.price > 0)).map((t) => t.id)));
    // サイトで選んだ曲・スキン (player_prefs) が、ゲームから届いた記録より新しければ、そちらを今の物として見せる
    const newer = (at) => !!at && (!prow || !prow.updated_at || new Date(at) > new Date(prow.updated_at));
    const curMvp = pref && newer(pref.mvp_at) ? (pref.sel_mvp || '') : ((pf.mvp && pf.mvp.sel) || '');
    const sCat = (skc && skc.data) || {}, sHum = (sCat.human || []).filter((x) => x && x.id), hCat = sHum.filter((x) => !/^wep:/.test(x.id)), zCat = (sCat.zombie || []).filter((x) => x && x.id);
    const inv = pf.inv || null;
    const ownH = new Set(((inv && inv.human) || []).concat(hCat.filter((x) => !(x.price > 0) || x.def).map((x) => x.id)));
    const wCat = wepList(sHum), curW = (inv && inv.wep) || {};
    const skinNew = pref && newer(pref.skin_at);
    const curH = skinNew && pref.sel_human ? pref.sel_human : ((inv && inv.h) || (hCat.find((x) => x.def) || {}).id || '');
    const curZ = skinNew ? (pref.sel_zombie || '') : ((inv && inv.z) || '');
    const srvAt = srv && srv.data && Date.parse(srv.data.at || ''), alive = !!srvAt && Date.now() - srvAt < 150000;
    const credits = Number((p && p.credits) || 0);
    tracks.forEach((t) => { t.preview = previews[t.id] || t.preview; });
    const mapNow = srv && srv.data && srv.data.map;
    const songUp = (t) => (auth.admin ? `<label class="trk-adm" title="試聴の音を上げる (管理人)"><i class="ti ti-upload"></i><input type="file" accept="audio/*" hidden data-prevup="${esc(t.id)}"></label>` : '');
    const songAct = (t) => songUp(t) + songAct0(t);
    const songAct0 = (t) => {
      if (curMvp === t.id) return '<span class="sg-on"><i class="ti ti-check"></i>使用中</span>' + '<button type="button" class="sg-off" data-pick="">外す</button>';
      if (owned.has(t.id)) return `<button type="button" class="btn acc" data-pick="${esc(t.id)}">この曲にする</button>`;
      const short = (t.price || 0) - credits;
      return priceHtml(t) + (short > 0 ? `<span class="sg-sh">あと ${short.toLocaleString()} pt</span>` : `<button type="button" class="btn acc" data-buysong="${esc(t.id)}" ${alive ? '' : 'disabled'}>${alive ? '買う' : 'サーバー停止中'}</button>`);
    };
    const songTag = (t) => (curMvp === t.id ? '<span class="jk-p u">使用中</span>' : owned.has(t.id) ? '<span class="jk-p">持っている</span>' : `<span class="jk-p">${Number(t.price || 0).toLocaleString()} pt</span>`);
    // 曲の箱を出して、「この曲にする」「買う」をつなぐ
    const bindSongs = (list, opt) => {
      songBox($('songs'), list, Object.assign({ who: name, map: mapNow, act: songAct, tag: songTag }, opt));
      if ($('songs')) $('songs').addEventListener('change', (e) => {
        const f = e.target.files && e.target.files[0], id = e.target.dataset.prevup; if (!f || !id) return;
        if (f.size > 10 * 1048576) { toast('試聴の音は 10MB までです'); return; }
        toast('試聴の音をアップロード中'); loading(true);
        uploadMedia(f).then((url) => fn('mvpPreview', { id, url })).then(() => { toast('試聴の音を登録しました'); renderPlayer(sid, true, subPage); })
          .catch((er) => toast('試聴の音を登録できませんでした: ' + er.message)).finally(() => loading(false));
      });
      if ($('songs')) $('songs').addEventListener('click', (e) => {
        const pk = e.target.closest('[data-pick]'), by = e.target.closest('[data-buysong]');
        if (by) { buyItem('mvp', tracks.find((t) => t.id === by.dataset.buysong), sid, credits); return; }
        if (!pk) return;
        loading(true);
        fn('setMvp', { id: pk.dataset.pick }).then(() => { toast(pk.dataset.pick ? 'MVP の曲を変えました。次にサーバーへ入ったときから流れます' : 'MVP の曲を外しました'); renderPlayer(sid, true, subPage); })
          .catch((er) => toast('MVP の曲を変えられませんでした: ' + er.message)).finally(() => loading(false));
      });
    };
    const skinBtn = (side, x, on) => isMe
      ? `<button type="button" class="inv-i ${on ? 'on' : ''}" data-side="${side}" data-skin="${esc(x.id)}"><b>${esc(x.name)}</b><span>${on ? '使用中' : '使う'}</span></button>`
      : `<div class="inv-i ${on ? 'on' : ''}"><b>${esc(x.name)}</b>${on ? '<span>使用中</span>' : ''}</div>`;
    if (subPage !== 'shop') {
    h += shead('INVENTORY', 'インベントリ', isMe ? '持っているスキンと MVP の曲。選ぶと、ゲームに 1 分以内に反映されます (ゲーム内の !skin・!mvp でも選べます)。' : '');
    h += '<div class="inv" id="invBox">';
    if (hCat.length || zCat.length) {
      h += `<div class="inv-g"><div class="ld-k">人間のスキン</div><div class="inv-list">${hCat.filter((x) => ownH.has(x.id)).map((x) => skinBtn('human', x, curH === x.id)).join('') || '<p class="hint">まだありません</p>'}</div></div>`;
      h += `<div class="inv-g"><div class="ld-k">ゾンビのスキン</div><div class="inv-list">${isMe ? `<button type="button" class="inv-i ${curZ ? '' : 'on'}" data-side="zombie" data-skin=""><b>おまかせ</b><span>${curZ ? '使う' : '使用中'}</span></button>` : ''}${zCat.map((x) => skinBtn('zombie', x, curZ === x.id)).join('')}</div></div>`;
    } else if (pf.skins) {
      h += `<div class="inv-g"><div class="ld-k">スキン</div><dl class="ld-dl"><div><dt>人間</dt><dd>${esc(pf.skins.human || '標準')}</dd></div><div><dt>ゾンビ</dt><dd>${esc(pf.skins.zombie || 'おまかせ')}</dd></div></dl></div>`;
    }
    const ownTr = tracks.filter((t) => owned.has(t.id));
    h += `<div class="inv-g inv-wide"><div class="ld-k">MVP の曲 <span class="inv-n">ラウンド MVP になったとき、選んだ曲がサーバー全員に流れます</span>${isMe && auth.admin ? '<a class="inv-adm" href="#/admin/mvp"><i class="ti ti-settings"></i>曲の管理 (管理人)</a>' : ''}</div>${ownTr.length ? '<div id="songs"></div>' : '<p class="hint">まだありません。<a class="tl" href="#/me/shop">ショップ</a>で買えます。</p>'}</div>`;
    h += '</div>';
    }
    if (subPage !== 'shop' && isMe && wCat.some((x) => ownH.has(x.id))) h = h.replace(/<\/div>$/, '') + wepInv(wCat.filter((x) => ownH.has(x.id)), curW, alive) + '</div>';
    if (subPage === 'shop') {
      const shopH = hCat.filter((x) => !ownH.has(x.id)), notYet = tracks.filter((t) => !owned.has(t.id)).reverse(), got = justGot; justGot = '';
      if (!alive) h += '<div class="shop-st ng"><i class="ti ti-plug-connected-x"></i>いまゲームサーバーが止まっているため、買えません。試聴はできます。</div>';
      const wep = wepShelf(wCat, { ownH, curW, credits, alive });
      if (!got) h += wep;   // 曲を買った直後だけ、曲を先に見せる
      if (tracks.length) h += `<h2 class="shead">${got ? '<span class="ja">手に入れました！</span>' : '<span class="ja">MVP の曲</span>'}<span class="sub">${got ? '「この曲にする」を押すと、次に MVP を取ったときに流れます。' : 'ラウンドで MVP を取ると、選んだ曲がサーバーの全員に流れます。ジャケットを押すと、そのときの画面で試せます。'}</span></h2><div id="songs" class="${got ? 'got' : ''}"></div>`;
      if (got) h += wep;
      if (shopH.length) h += shead('', '人間のスキン') + `<div class="shop-g">${shopH.map((x) => `<div class="shop-i"><b>${esc(x.name)}</b><span class="trk-price">${Number(x.price || 0).toLocaleString()} pt</span><button type="button" class="btn sm buy" data-buy="${esc(x.id)}" ${alive && credits >= x.price ? '' : 'disabled'}>${credits >= x.price ? '買う' : 'あと ' + (x.price - credits).toLocaleString() + ' pt'}</button></div>`).join('')}</div>`;
      if (!tracks.length && !shopH.length && !wCat.length) h += '<div class="empty-box">いま売っている物はありません。</div>';
      el.innerHTML = h; bindPlayerHead(sid, shareUrl);
      bindSongs(notYet.concat(tracks.filter((t) => owned.has(t.id))), { start: got, autoplay: !!got });
      el.querySelectorAll('button.buy[data-buy]').forEach((b) => { b.onclick = () => buyItem('skin', shopH.find((x) => x.id === b.dataset.buy), sid, credits); });
      bindWep(el, wCat, sid, credits, 'shop');
      return;
    }
    // 装備
    const sk = pf.skins, ch = pf.charm, wp = pf.weapons || [];
    if (ch || wp.length || (sk && !(hCat.length || zCat.length))) {
      h += shead('LOADOUT', 'スキンと装備');
      h += '<div class="ld">';
      if (sk && !(hCat.length || zCat.length)) h += `<div class="ld-box"><div class="ld-k">スキン</div><dl class="ld-dl"><div><dt>人間</dt><dd>${esc(sk.human || '標準')}</dd></div><div><dt>ゾンビ</dt><dd>${esc(sk.zombie || 'おまかせ')}</dd></div><div><dt>持っている人間スキン</dt><dd>${(sk.owned || []).length} / ${sk.total | 0}</dd></div></dl>${(sk.owned || []).length ? `<div class="ld-tags">${sk.owned.map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}</div>`;
      if (ch || pf.charms) h += `<div class="ld-box"><div class="ld-k">護石</div>${ch ? `<div class="charm" style="--rc:${RAR_COLORS[ch.rn | 0] || 'var(--mist)'}"><span class="charm-r">${esc(ch.r)}</span><b>${esc(ch.skill)} Lv${ch.lv | 0}</b><span>${esc(ch.effect || '')}</span></div>` : '<p class="hint">装備していません</p>'}
        ${pf.charms ? `<div class="charm-n">${['R', 'SR', 'エピック', 'レジェンダリー'].map((r, i) => `<span style="--rc:${RAR_COLORS[i + 1]}"><i></i>${r} ${pf.charms[i] | 0}</span>`).join('')}</div>` : ''}</div>`;
      if (wp.length) h += `<div class="ld-box ld-wide"><div class="ld-k">武器強化</div><table class="wpt"><thead><tr><th>武器</th><th>弾数</th><th>連射速度</th><th>ダメージ</th><th>リコイル</th></tr></thead><tbody>${wp.map((w) => `<tr><td>${esc(gunName(w.w))}</td>${[0, 1, 2, 3].map((i) => { const v = (w.up || [])[i] | 0; return `<td><span class="wpv ${v ? '' : 'z'}">+${v}</span><span class="wpb"><span style="width:${Math.min(100, v * 5)}%"></span></span></td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
      h += '</div>';
    }
    // 最近遊んだマップ
    const rec = pf.recent || [];
    if (rec.length) {
      const byName = {}; maps.forEach((m) => { byName[ss(m.name).toLowerCase()] = m; });
      h += shead('RECENT', '最近遊んだマップ');
      h += `<div class="tbl-wrap"><table class="rank rct"><thead><tr><th>マップ</th><th>最後に遊んだ日</th><th>勝ち / ラウンド</th><th>MVP</th><th>ダメージ</th><th>ボスへ</th></tr></thead><tbody>${rec.map((r) => {
        const m = byName[ss(r.m).toLowerCase()], d = m ? diffMeta(m.difficulty) : null;
        return `<tr><td>${d ? `<span class="sw" style="background:${d.c}"></span>` : '<span class="sw"></span>'}${m ? `<a href="#/map/${encodeURIComponent(m.id)}">${esc(r.m)}</a>` : esc(r.m)}</td><td class="num">${r.at ? ymdhm(r.at) : ''}</td><td class="num">${r.w | 0} / ${r.r | 0}</td><td class="num">${r.mvp | 0}</td><td class="num">${Number(r.dmg || 0).toLocaleString()}</td><td class="num">${Number(r.boss || 0).toLocaleString()}</td></tr>`;
      }).join('')}</tbody></table></div>`;
    }
    h += shead('RECORD', '難易度・カテゴリ別の勝率');
    h += `<div class="brk">${DIFFS.filter((d) => !d.legacy).map((d) => brk(d.l, d.c, dget(d.k))).join('')}</div>`;
    h += `<div class="brk" style="margin-top:24px">${CATS.map((c) => brk(c.k, '', cget(c.k))).join('')}</div>`;
    el.innerHTML = h;
    if (isMe) bindWep(el, wCat, sid, credits, '');
    bindPlayerHead(sid, shareUrl);
    if (isMe && $('invBox')) $('invBox').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-skin]'); if (!b || b.classList.contains('on')) return;
      loading(true);
      fn('setSkin', { side: b.dataset.side, id: b.dataset.skin }).then(() => { toast('スキンを変えました。ゲームには 1 分以内に反映されます'); renderPlayer(sid, true); })
        .catch((er) => toast('スキンを変えられませんでした: ' + er.message)).finally(() => loading(false));
    });
    if (isMe) bindSongs(tracks.filter((t) => owned.has(t.id)), { start: curMvp });
  });
}
// ───── MVP の曲: ゲームのラウンドの終わりに出る画面を、そのまま小さく再現して鳴らす ─────
const WAVE_N = 64, peakCache = {};
// 曲の波形 (音の大きさ)。読めないときは null = まっすぐな線だけ
function peaksOf(url) {
  if (!peakCache[url]) {
    peakCache[url] = fetch(url).then((r) => { if (!r.ok) throw 0; return r.arrayBuffer(); })
      .then((b) => new Promise((ok, ng) => { const C = window.OfflineAudioContext || window.webkitOfflineAudioContext; const p = new C(1, 1, 44100).decodeAudioData(b, ok, ng); if (p && p.catch) p.catch(ng); }))
      .then((buf) => {
        const d = buf.getChannelData(0), st = Math.floor(d.length / WAVE_N) || 1, out = [];
        for (let i = 0; i < WAVE_N; i++) { let v = 0, n = 0; for (let k = i * st; k < (i + 1) * st && k < d.length; k += 16) { v += d[k] * d[k]; n++; } out.push(Math.sqrt(v / Math.max(1, n))); }
        const mx = Math.max(0.0001, ...out); return out.map((v) => Math.pow(v / mx, 2.2));
      }).catch(() => null);
  }
  return peakCache[url];
}
const waveHtml = () => '<span class="wv" aria-hidden="true">' + '<i></i>'.repeat(WAVE_N) + '</span>';
function setWave(box, pk) { box.querySelectorAll('.wv i').forEach((x, i) => { x.style.setProperty('--h', pk ? Math.max(0.06, pk[i]).toFixed(3) : 0.08); }); }
// 試聴の音量 (0〜100)。このブラウザに覚える。耳の感じ方に合わせて、小さい側を細かく変えられるようにする
let pvVol = Math.min(100, Math.max(0, Number(lsGet('zg_vol', 70)) || 0)), pvLast = pvVol || 70;
const pvGain = () => (pvVol / 100) ** 2;
// iPhone / iPad はサイトから音量を変えられない (本体のボタンだけ) ので、つまみを出さない
const canVol = (() => { try { const a = new Audio(); a.volume = 0.5; return a.volume === 0.5; } catch (e) { return false; } })();
const volIcon = () => (pvVol === 0 ? 'ti-volume-off' : pvVol < 50 ? 'ti-volume-2' : 'ti-volume');
const volHtml = () => (canVol ? `<span class="vol"><button type="button" data-mute aria-label="試聴の音を消す、戻す"><i class="ti ${volIcon()}"></i></button><input type="range" min="0" max="100" step="1" value="${pvVol}" style="--v:${pvVol}%" aria-label="試聴の音量"></span>` : '');
function setPvVol(v) {
  pvVol = Math.min(100, Math.max(0, Math.round(v))); if (pvVol > 0) pvLast = pvVol;
  lsSet('zg_vol', pvVol);
  if (mvpAudio) mvpAudio.volume = pvGain();
  document.querySelectorAll('.vol').forEach((x) => { const r = x.querySelector('input'); if (Number(r.value) !== pvVol) r.value = pvVol; r.style.setProperty('--v', pvVol + '%'); x.querySelector('i').className = 'ti ' + volIcon(); });
  document.dispatchEvent(new Event('pvvol'));
}
document.addEventListener('input', (e) => { if (e.target.matches && e.target.matches('.vol input')) setPvVol(Number(e.target.value)); });
document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.vol [data-mute]')) setPvVol(pvVol ? 0 : pvLast); });
// url の曲を鳴らす。box = 波形と、鳴っている印 (.playing) を付ける所
function playSong(url, box, onEnd) {
  stopPreview();
  if (!url) return;
  const a = mvpAudio = new Audio(url); a.volume = pvGain();
  let pk = null; peaksOf(url).then((x) => { pk = x; if (mvpAudio === a) setWave(box, x); });
  const bad = () => { if (mvpAudio !== a) return; stopPreview(); toast('試聴の音を再生できませんでした'); };
  const bars = box.querySelectorAll('.wv i');
  const tick = () => {
    if (mvpAudio !== a) { bars.forEach((x) => x.classList.remove('p')); return; }
    const at = a.duration > 0 ? a.currentTime / a.duration * WAVE_N : 0;
    bars.forEach((x, i) => x.classList.toggle('p', i < at));
    box.style.setProperty('--lv', pk ? pk[Math.min(WAVE_N - 1, at | 0)].toFixed(2) : 0.4);
    requestAnimationFrame(tick);
  };
  a.onended = () => { if (mvpAudio === a) { stopPreview(); if (onEnd) onEnd(); } }; a.onerror = bad;
  a.play().then(() => { if (mvpAudio !== a) return; void box.offsetWidth; box.classList.add('playing'); tick(); }).catch(bad);
}
const artHtml = (t) => { const u = safeUrl(t.image); return `<span class="art">${u ? `<img src="${esc(u)}" alt="" loading="lazy">` : '<i class="ti ti-music"></i>'}</span>`; };
// ゲームの結果画面と同じ帯
const stripHtml = (t, who, map) => `<div class="ms"><div class="ms-top"><b>人間勝利</b><span>${esc(map || '')}</span></div>
  <div class="ms-row"><div class="ms-p"><i>★ MVP</i><b>${esc(who)}</b></div>
  <div class="ms-s">${artHtml(t)}<div><i>MVP の曲</i><b>♪ ${esc(t.name)}</b><span>${esc(t.artist || '')}</span><span>${esc(t.work || '')}</span></div></div></div></div>`;
// 曲を選んで鳴らす箱。o = { who, map, start, autoplay, act(t) → ボタンの HTML, tag(t) → ジャケットの下の文字 }
function songBox(el, list, o) {
  if (!el || !list.length) return;
  let cur = list.find((t) => t.id === o.start) || list[0];
  el.innerHTML = `<div class="sg"><div class="sg-st"></div><div class="sg-gr" role="list">${list.map((t) => `<button type="button" class="jk" role="listitem" data-song="${esc(t.id)}">${artHtml(t)}<b>${esc(t.name)}</b><span class="jk-a">${esc(t.artist || '')}</span>${o.tag(t)}</button>`).join('')}</div></div>`;
  const box = el.firstElementChild, st = box.firstElementChild, urlOf = (t) => safeUrl(t.preview || '');
  const show = () => {
    const u = safeUrl(cur.image), has = !!urlOf(cur);
    st.innerHTML = `<div class="sg-bg" ${u ? `style="background-image:url('${u}')"` : ''}></div>${stripHtml(cur, o.who, o.map)}
      <div class="sg-ct"><button type="button" class="sg-pl" ${has ? '' : 'disabled'} aria-label="${esc(cur.name)} を鳴らす、止める"><i class="ti ti-player-play-filled"></i><i class="ti ti-player-stop-filled"></i></button>${has ? waveHtml() : '<span class="wv-no">試聴の音はまだありません</span>'}${has ? volHtml() : ''}<div class="sg-ac">${o.act(cur)}</div></div>`;
    box.querySelectorAll('.jk').forEach((b) => { const on = b.dataset.song === cur.id; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    setWave(box, null); if (has) peaksOf(urlOf(cur)).then((pk) => { if (!mvpAudio) setWave(box, pk); });
  };
  const go = () => playSong(urlOf(cur), box);
  show(); if (o.autoplay) go();
  box.onclick = (e) => {
    const j = e.target.closest('.jk');
    if (j) { const same = j.dataset.song === cur.id, was = box.classList.contains('playing'); if (same && was) { stopPreview(); return; } cur = list.find((t) => t.id === j.dataset.song); stopPreview(); show(); go(); if (st.getBoundingClientRect().top < 0) st.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (e.target.closest('.sg-pl')) { if (box.classList.contains('playing')) stopPreview(); else go(); }
  };
}
// ショップで買う: 予約して、ゲームサーバーが反映するのを待つ (3 秒ごとに見る・最大 90 秒)
let justGot = '';
function askBuy(it, credits) {
  return new Promise((ok) => {
    const m = document.createElement('div'); m.className = 'modal open'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', '購入の確認');
    m.innerHTML = `<div class="mbox buybox">${it.image ? artHtml(it) : ''}<h2>「${esc(it.name)}」を買いますか？</h2>
      <dl><div><dt>いまのポイント</dt><dd>${credits.toLocaleString()}</dd></div><div><dt>値段</dt><dd>-${Number(it.price || 0).toLocaleString()}</dd></div><div class="t"><dt>買ったあと</dt><dd>${(credits - (it.price || 0)).toLocaleString()} pt</dd></div></dl>
      <p class="hint">買った物は返品できません。</p><div class="buybtn"><button type="button" class="btn" data-n>やめる</button><button type="button" class="btn acc" data-y>買う</button></div></div>`;
    const end = (v) => { document.removeEventListener('keydown', key, true); m.remove(); ok(v); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); end(false); } };
    m.onclick = (e) => { if (e.target === m || e.target.closest('[data-n]')) end(false); else if (e.target.closest('[data-y]')) end(true); };
    document.addEventListener('keydown', key, true); document.body.appendChild(m); m.querySelector('[data-y]').focus();
  });
}
// ───── 武器スキン ─────
// ゲームサーバーは、人間のスキンと同じ一覧に「wep:武器:id」の形で送ってくる。まだ届いていないときは、この一覧を「準備中」で見せる
const WEP = { master: ['ナイフ', '振る・刺すの動きも変わる大型ナイフ'], infinity: ['デュアルベレッタ', '赤と金の二丁拳銃'], dualmp7: ['MP7', 'MP7 を両手に持つ'], miump7: ['MP7', '薔薇の柄のデュアル MP7'] };
const WEP_SOON = [['weapon_knife', 'master', 'マスターコンバット'], ['weapon_elite', 'infinity', 'インフィニティ'], ['weapon_mp7', 'dualmp7', 'デュアル MP7'], ['weapon_mp7', 'miump7', 'デュアル MP7 Miu']];
function wepList(human) {
  const l = human.filter((x) => /^wep:[^:]+:[^:]+$/.test(x.id)).map((x) => { const [, w, k] = x.id.split(':'); return { id: x.id, w, k, name: x.name, price: Number(x.price) || 0 }; });
  return l.length ? l : WEP_SOON.map(([w, k, name]) => ({ id: 'wep:' + w + ':' + k, w, k, name, price: 0, soon: true }));
}
const wepImg = (x) => (WEP[x.k] ? `<img src="img/wskin/${esc(x.k)}.webp" alt="" loading="lazy" width="960" height="540">` : '<i class="ti ti-sword"></i>');
const wepKind = (x) => (WEP[x.k] ? WEP[x.k][0] : gunName(x.w));
const pt = (n) => Number(n || 0).toLocaleString() + ' pt';
function wepShelf(list, o) {
  if (!list.length) return '';
  return `<h2 class="shead"><span class="ja">武器スキン</span><span class="sub">見た目・動き・音だけが変わります。強さは元の武器と同じです。</span></h2><div class="wsk">${list.map((x) => {
    const own = o.ownH && o.ownH.has(x.id), on = own && o.curW[x.w] === x.k, short = x.price - (o.credits || 0);
    const act = x.soon ? '<span class="wsk-s">準備中</span>' : !o.ownH ? '' : on ? '<span class="wsk-on"><i class="ti ti-check"></i>付けている</span>' + wepBtn(x, '', '外す', o.alive)
      : own ? wepBtn(x, x.k, '付ける', o.alive) : short > 0 ? `<span class="wsk-s">あと ${pt(short)}</span>` : `<button type="button" class="btn acc" data-wbuy="${esc(x.id)}" ${o.alive ? '' : 'disabled'}>買う</button>`;
    return `<article class="wsk-i ${on ? 'on' : ''}"><div class="wsk-p">${wepImg(x)}</div><div class="wsk-t"><div><h3>${esc(x.name)}</h3><p>${esc(wepKind(x))}に付く${WEP[x.k] ? '。' + esc(WEP[x.k][1]) : ''}</p></div><div class="wsk-a">${x.soon || own ? '' : `<b class="wsk-pr">${x.price > 0 ? pt(x.price) : '無料'}</b>`}${act}</div></div></article>`;
  }).join('')}</div>`;
}
const wepBtn = (x, k, label, alive) => `<button type="button" class="btn ${k ? 'acc' : ''}" data-wear="${esc(k)}" data-w="${esc(x.w)}" data-n="${esc(x.name)}" ${alive ? '' : 'disabled title="ゲームサーバーが動いているときに変えられます"'}>${label}</button>`;
const wepInv = (list, cur, alive) => `<div class="inv-g inv-wide"><div class="ld-k">武器スキン</div><div class="inv-list">${list.map((x) => { const on = cur[x.w] === x.k; return `<button type="button" class="inv-i inv-w ${on ? 'on' : ''}" data-wear="${on ? '' : esc(x.k)}" data-w="${esc(x.w)}" data-n="${esc(x.name)}" ${alive ? '' : 'disabled'}>${wepImg(x)}<b>${esc(x.name)}</b><span>${esc(wepKind(x))}・${on ? '付けている (押すと外す)' : '付ける'}</span></button>`; }).join('')}</div>${alive ? '' : '<p class="hint">ゲームサーバーが動いているときに変えられます。</p>'}</div>`;
function bindWep(el, list, sid, credits, page) {
  el.querySelectorAll('[data-wbuy]').forEach((b) => { b.onclick = () => { const x = list.find((q) => q.id === b.dataset.wbuy); buyItem('skin', Object.assign({ image: x && WEP[x.k] ? new URL('img/wskin/' + x.k + '.webp', location.href.split('#')[0]).href : '' }, x), sid, credits); }; });
  el.querySelectorAll('[data-wear]').forEach((b) => { b.onclick = () => {
    const k = b.dataset.wear, all = el.querySelectorAll('[data-wear]');
    all.forEach((q) => { q.disabled = true; }); b.classList.add('busy');
    const back = (m) => { toast(m); if (route.page === 'me' && b.isConnected) renderPlayer(sid, true, page); };
    toast((k ? `「${b.dataset.n}」を付けています` : `「${b.dataset.n}」を外しています`) + '。ゲームに届くまで 30 秒ほどかかります');
    fetch(SB_URL + '/functions/v1/zewep', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'wear', token: auth.token, weapon: b.dataset.w, id: k }) })
      .then((r) => r.json().catch(() => ({})).then((j) => { if (!r.ok || j.error) throw new Error(j.error || 'HTTP ' + r.status); return j; }))
      .then((r) => {
        let n = 0;
        const next = () => { if (++n >= 30) back('まだ反映されていません。少したってから、このページを開き直してください'); else setTimeout(tick, 3000); };
        const tick = () => fn('purchases', {}).then((x) => {
          const it = (x.purchases || []).find((q) => q.id === r.id);
          if (it && it.status === 'done') setTimeout(() => back(it.msg || '変えました'), 1500);   // ゲームから新しい記録が届くのを少し待つ
          else if (it && it.status === 'failed') back('変えられませんでした: ' + (it.msg || '')); else next();
        }).catch(next);
        setTimeout(tick, 3000);
      }).catch((er) => back('変えられませんでした: ' + er.message));
  }; });
}
async function buyItem(kind, it, sid, credits) {
  const id = it.id;
  stopPreview();
  if (!(await askBuy(it, credits))) return;
  loading(true);
  fn('buy', { kind, id }).then((r) => {
    toast(`「${r.name}」を買う予約をしました。ゲームサーバーの反映を待っています`);
    let n = 0;
    const tick = () => fn('purchases', {}).then((x) => {
      const it = (x.purchases || []).find((q) => q.id === r.id);
      if (it && it.status === 'done') { loading(false); toast(it.msg || '買いました。インベントリに入りました'); if (kind === 'mvp') justGot = id; if (route.page === 'me') renderPlayer(sid, true, 'shop'); return; }
      if (it && it.status === 'failed') { loading(false); toast('買えませんでした: ' + (it.msg || '')); if (route.page === 'me') renderPlayer(sid, true, 'shop'); return; }
      if (++n >= 30) { loading(false); toast('まだ反映されていません。少したってからマイページを開き直してください'); return; }
      setTimeout(tick, 3000);
    }).catch(() => { if (++n >= 30) { loading(false); return; } setTimeout(tick, 3000); });
    setTimeout(tick, 3000);
  }).catch((er) => { loading(false); toast('買えませんでした: ' + er.message); });
}
function bindPlayerHead(sid, shareUrl) {
  const pt = document.querySelector('.ptabs'), po = pt && pt.querySelector('.on'); if (po) pt.scrollLeft = po.offsetLeft - 60;
  if ($('shareCopy')) $('shareCopy').onclick = () => copyText(shareUrl, '共有用の URL をコピーしました');
  if ($('logoutBtn')) $('logoutBtn').onclick = logout;
}

// ================= モーダル =================
function openModal(id) { $(id).classList.add('open'); }
// アイテムの動画は、モーダルを閉じたら止める (iframe は消さないと音が鳴り続ける)
new MutationObserver(() => { if (!$('itemModal').classList.contains('open')) $('iModalVids').innerHTML = ''; }).observe($('itemModal'), { attributes: true, attributeFilter: ['class'] });
function closeModal(id) { $(id).classList.remove('open'); }
document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-close]'); if (c) closeModal(c.dataset.close);
  if (e.target.classList && e.target.classList.contains('modal')) e.target.classList.remove('open');
  document.querySelectorAll('.cpanel.open,.emj.open').forEach((p) => { if (!p.contains(e.target)) p.classList.remove('open'); });
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelectorAll('.modal.open').forEach((m) => m.classList.remove('open')); });

// ================= ルーター =================
const route = { page: '', prev: '' };
let ready = false;
const PAGES = ['pgHome', 'pgBrowse', 'pgMap', 'pgEdit', 'pgRank', 'pgPlayer'];
function show(pg) { PAGES.forEach((p) => $(p).classList.toggle('hidden', p !== pg)); }
function markNav() {
  document.body.dataset.page = route.page;
  document.querySelector('.gnav a[data-nav=me]').classList.toggle('on2', route.page === 'me' && route.sub === 'season');
  document.querySelectorAll('.gnav a').forEach((a) => a.classList.toggle('on', a.dataset.nav === (route.page === 'map' || route.page === 'edit' ? 'browse' : route.page === 'player' ? 'rank' : route.page === 'me' && (route.sub === 'season' || route.sub === 'shop') ? route.sub : route.page)));
}
function onRoute() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const [a, ...rest_] = h.split('/');
  const arg = rest_.join('/');
  route.prev = route.page; route.sub = a === 'me' ? arg : '';
  stopPreview();
  window.scrollTo(0, 0);
  if (!ready && a && a !== 'ranking' && a !== 'maps') { show(a === 'add' ? 'pgEdit' : 'pgPlayer'); if (a === 'add') { route.page = 'edit'; resetForm(); } else $('pgPlayer').innerHTML = '<p class="hint">読み込み中…</p>'; return; }
  if (a === 'map' && arg) { route.page = 'map'; show('pgMap'); renderMap(arg, false); }
  else if (a === 'proposal' && arg) { route.page = 'map'; show('pgMap'); renderMap(arg, true); }
  else if (a === 'add') { route.page = 'edit'; show('pgEdit'); resetForm(); }
  else if (a === 'edit' && arg) { route.page = 'edit'; show('pgEdit'); startEdit(arg); }
  else if (a === 'ranking') { route.page = 'rank'; show('pgRank'); renderRank(); }
  else if (a === 'me') { route.page = 'me'; show('pgPlayer'); renderPlayer(null, true, arg); }
  else if (a === 'player' && /^\d{17}$/.test(arg)) { route.page = 'player'; show('pgPlayer'); renderPlayer(arg, arg === auth.steamid); }
  else if (a === 'admin' && arg === 'mvp') { route.page = 'admin'; show('pgPlayer'); renderMvpAdmin(); }
  else if (a === 'applink') { route.page = 'applink'; show('pgPlayer'); renderAppLink(arg); }
  else if (a === 'maps') { route.page = 'browse'; show('pgBrowse'); renderBrowse(); renderFilters(); }
  else { route.page = 'home'; show('pgHome'); renderHome(); }
  markNav();
  document.title = (route.page === 'admin' ? 'MVP の曲の管理' : route.page === 'me' && arg === 'titles' ? '称号' : route.page === 'me' && arg === 'season' ? 'シーズン' : route.page === 'me' && arg === 'shop' ? 'ショップ' : ({ home: 'CS2 Zombie Escape', map: 'マップ', edit: '追加・編集', rank: 'ランキング', me: 'マイページ', player: 'プレイヤー' }[route.page] || 'マップ図鑑')) + ' | COCO\'S SERVER';
}
window.addEventListener('hashchange', onRoute);

// ================= イベント =================
setupSearch($('q'), $('qSug'));
setupSearch($('qh'), $('qhSug'));
document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
  e.preventDefault(); (route.page === 'browse' ? $('qh') : $('q')).focus();
});
$('lbMain').onclick = (e) => { if (e.target.closest('[data-login]')) login(); };
$('lbSide').onclick = (e) => {
  const b = e.target.closest('[data-lob]'); if (!b) return;
  const was = b.classList.contains('playing'); stopPreview(); if (was) return;
  const t = songs.find((x) => x.id === b.dataset.lob); if (!t || !t.preview) { toast('試聴の音はまだありません'); return; }
  // ロビーの上に、ゲームと同じ MVP の帯を出して鳴らす
  playSong(safeUrl(t.preview), b, null);
  const o = document.createElement('div'); o.id = 'lbMvp'; o.className = 'lb-mvp'; o.innerHTML = stripHtml(t, auth.steamid ? myName() : 'あなたの名前', liveSrv && liveSrv.map); o.onclick = stopPreview;
  document.querySelector('.lobby').appendChild(o);
};
$('homeBody').onclick = (e) => {
  const f = e.target.closest('[data-fav]');
  if (f) { e.preventDefault(); toggleFav(f.dataset.fav); renderHome(); return; }
  if (e.target.closest('a')) return;
  const card = e.target.closest('.card'); if (card) location.hash = '#/map/' + encodeURIComponent(card.dataset.id);
};
$('loginBtn').onclick = login;
$('adminBtn').onclick = () => { renderAdmin(); openModal('adminModal'); loadAll().then(renderAdmin); };
$('adminReload').onclick = () => loadAll().then(renderAdmin);
$('adminMvp').onclick = () => closeModal('adminModal');
$('adminList').onclick = (e) => {
  const t = e.target.closest('[data-ap],[data-rj],[data-pap],[data-prj],[data-closeadmin]'); if (!t) return;
  if (t.dataset.closeadmin) { closeModal('adminModal'); return; }
  if (t.dataset.ap) approvePending(t.dataset.ap); else if (t.dataset.rj) rejectPending(t.dataset.rj);
  else if (t.dataset.pap) approveProposal(t.dataset.pap); else if (t.dataset.prj) rejectProposal(t.dataset.prj);
};
const clearFilters = () => { st.diffs.clear(); st.cats.clear(); st.favOnly = false; st.q = ''; $('q').value = ''; $('qh').value = ''; onFilterChange(); };
const flip = (set, k) => { if (!set.delete(k)) set.add(k); onFilterChange(); };
$('fDiffList').onclick = (e) => { const b = e.target.closest('[data-d]'); if (b) flip(st.diffs, b.dataset.d); };
$('fCatList').onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) flip(st.cats, b.dataset.c); };
$('clrAll').onclick = clearFilters;
$('tileFav').onclick = () => { st.favOnly = !st.favOnly; onFilterChange(); };
$('sortSel').onchange = (e) => { st.sort = e.target.value; onFilterChange(); };
$('mapGrid').onclick = (e) => {
  if (e.target.closest('[data-clearall]')) { clearFilters(); return; }
  const f = e.target.closest('[data-fav]');
  if (f) { e.stopPropagation(); toggleFav(f.dataset.fav); renderBrowse(); return; }
  if (e.target.closest('a')) return;
  const card = e.target.closest('.card'); if (card) location.hash = '#/map/' + encodeURIComponent(card.dataset.id);
};
$('rankTabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; rankTab = b.dataset.tab; renderRank(); };
$('rankBody').onclick = (e) => { const r = e.target.closest('[data-sid]'); if (r) location.hash = '#/player/' + r.dataset.sid; };
$('imgTogFile').onclick = () => setImgMode('file');
$('imgTogUrl').onclick = () => setImgMode('url');
$('imgFileInp').onchange = (e) => readFile(e.target.files[0], 3 << 20, (u) => { imgPending = u; showImgFilePrev(u); });
$('imgUrlInp').oninput = (e) => { const u = safeUrl(e.target.value); $('imgUrlPrev').innerHTML = u ? `<img class="tip-iprev" src="${u}" alt="">` : ''; };
$('videoUrlInp').oninput = (e) => { $('videoPrev').innerHTML = ytEmbed(e.target.value.trim()); };
$('addStageBtn').onclick = () => { stageItems.push({ name: '', caption: '', pages: [emptyPage()] }); buildStageEditor(); };
$('addItemBtn').onclick = () => { itemItems.push({ name: '', cat: mapCats[0] || 'その他', team: 'human', desc: '', duration: '', cooldown: '', images: [], videos: [] }); buildItemEditor(); };
$('addBgmBtn').onclick = () => { bgmItems.push({ url: '', title: '', artist: '', service: '', timing: '', thumb: '' }); buildBgmEditor(); };
$('addTipBtn').onclick = () => { tipItems.push({ text: '', imageUrl: '', imgMode: 'none', fontSize: 13, fontFamily: '', textColor: '' }); buildTipEditor(); };
$('btnSave').onclick = onSave;
$('submitConfirm').onclick = confirmSubmit;
$('submitName').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); confirmSubmit(); } };
$('discordCopyBtn').onclick = () => { copyText($('discordCopy').textContent, 'コピーしました'); closeModal('discordModal'); };
$('ceFileInp').onchange = (e) => {
  const f = e.target.files[0];
  if (f && f.size > 512 * 1024) { toast('512KB までです'); return; }
  readFile(f, 512 * 1024, (u) => { ceData = u; $('cePrev').src = u; $('cePrev').classList.remove('hidden'); $('ceLbl').classList.add('hidden'); });
};
$('ceSave').onclick = () => {
  if (!ceData) { toast('画像を選んでください'); return; }
  const name = $('ceName').value.trim().replace(/^:|:$/g, '').replace(/[^\w぀-ヿ一-鿿]/g, '') || 'custom_' + Date.now();
  customEmojis.push({ name, dataUrl: ceData }); lsSet('ze_cemoji', customEmojis);
  closeModal('ceModal'); toast('「:' + name + ':」を追加しました');
  if (ceDone) ceDone(); ceDone = null;
};

// ================= 起動 =================
takeTokenFromHash();
renderFilters();
onRoute();
Promise.all([loadAll(), takeSteamReturn().then(loadMe)]).then(() => { ready = true; renderFilters(); loadWsImages(); if (route.page !== 'edit') onRoute(); else if (!editId) $('btnSave').textContent = auth.admin ? '保存して公開' : '追加を申請'; });

// ---- 横に流れるタブ: スクロールバーを出さず、続きがある側の端をぼかす。マウスのホイールでも横に動く
const HSCROLL = '.tabs,.stage-tabs,.sp-tabs,.sp-thumbs,.lnav-in';
function refreshScrollers() {
  document.querySelectorAll(HSCROLL).forEach((el) => {
    const more = el.scrollWidth > el.clientWidth + 2;
    el.classList.toggle('fade-x', more);
    el.classList.toggle('at-end', more && el.scrollLeft + el.clientWidth >= el.scrollWidth - 2);
  });
}
let hsRaf = 0;
const hsQueue = () => { if (!hsRaf) hsRaf = requestAnimationFrame(() => { hsRaf = 0; refreshScrollers(); }); };
new MutationObserver(hsQueue).observe(document.body, { childList: true, subtree: true });
window.addEventListener('resize', hsQueue);
document.addEventListener('scroll', (e) => { if (e.target.matches && e.target.matches(HSCROLL)) hsQueue(); }, true);
document.addEventListener('wheel', (e) => {
  const el = e.target.closest && e.target.closest(HSCROLL);
  if (!el || Math.abs(e.deltaX) > Math.abs(e.deltaY) || el.scrollWidth <= el.clientWidth) return;
  const max = el.scrollWidth - el.clientWidth;
  if ((e.deltaY < 0 && el.scrollLeft <= 0) || (e.deltaY > 0 && el.scrollLeft >= max - 1)) return;
  e.preventDefault(); el.scrollLeft += e.deltaY;
}, { passive: false });

// ---- マップのページ: 今読んでいる所を、上のメニューで光らせる
document.addEventListener('scroll', () => {
  if (route.page !== 'map') return;
  const bs = Array.from(document.querySelectorAll('#pgMap .lnav button[data-jump]')); if (!bs.length) return;
  let on = bs[0];
  bs.forEach((b) => { const t = $(b.dataset.jump); if (t && t.getBoundingClientRect().top < 160) on = b; });
  bs.forEach((b) => b.classList.toggle('on', b === on));
}, { passive: true });
