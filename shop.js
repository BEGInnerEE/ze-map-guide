/* ショップ: 武器スキン・MVP の曲・キャラクター。app.js の関数 (esc / fn / toast / songBox など) を使う。
   どの棚も「大きなステージで選んだ物を試して、その場で買う」形にそろえる。
   買い物はゲームサーバーが反映するので (30 秒ごと)、待っている間もほかの物を見られるようにする */

// ───── 武器スキンの説明 (値段と持ち物はゲームサーバーから来る) ─────
// a / b = 試聴の音 (snd/○○_a.mp3, _b.mp3)。写真は img/wskin/○○.webp、全方向は ○○_360.webp (6 × 6 = 36 枚)
const WEP = {
  master: { kind: 'ナイフ', text: '振る・刺すの動きまで変わる、大ぶりの刃。人間でもゾンビでも持てます。', has: ['見た目', '持ち方', '振る動き', '振る音・当たる音'], a: '振る', b: '当てる' },
  infinity: { kind: 'デュアルベレッタ', text: '赤と金を左右に持つ、大口径の二丁拳銃。', has: ['見た目', '撃つ動き', 'リロードの動き', '銃声・リロードの音'], a: '撃つ', b: 'リロード' },
  dualmp7: { kind: 'MP7', text: 'いつもの MP7 を、両手に 1 丁ずつ。', has: ['見た目', '両手持ちの動き', 'リロードの動き', '銃声・リロードの音'], a: '撃つ', b: 'リロード' },
  miump7: { kind: 'MP7', text: '薔薇の柄に、動く絵のパネルと花びらが付いたデュアル MP7。', has: ['見た目 (動く絵)', '両手持ちの動き', 'リロードの動き', '銃声・リロードの音'], a: '撃つ', b: 'リロード', snd: 'dualmp7' },
};
const WEP_SOON = [['weapon_knife', 'master', 'マスターコンバット'], ['weapon_elite', 'infinity', 'インフィニティ'], ['weapon_mp7', 'dualmp7', 'デュアル MP7'], ['weapon_mp7', 'miump7', 'デュアル MP7 Miu']];
/** ゲームサーバーは、人間のスキンと同じ一覧に「wep:武器:id」の形で送ってくる。まだ届いていないときは「準備中」で見せる */
function wepList(human) {
  const l = human.filter((x) => /^wep:[^:]+:[^:]+$/.test(x.id)).map((x) => { const [, w, k] = x.id.split(':'); return { id: x.id, w, k, name: x.name, price: Number(x.price) || 0 }; });
  return l.length ? l : WEP_SOON.map(([w, k, name]) => ({ id: 'wep:' + w + ':' + k, w, k, name, price: 0, soon: true }));
}
const wepImg = (x) => (WEP[x.k] ? `<img src="img/wskin/${esc(x.k)}.webp" alt="" loading="lazy" width="960" height="540">` : '<i class="ti ti-sword"></i>');
const wepKind = (x) => (WEP[x.k] ? WEP[x.k].kind : gunName(x.w));
const no = (n) => esc(n) + (/[A-Za-z0-9]$/.test(n) ? ' ' : '');
const ptText = (n) => Number(n || 0).toLocaleString() + ' pt';

// ───── 買う・付ける (その場で確かめて、反映されるまでそこに出す) ─────
const flow = {};           // 「種類|id」→ { step: ask / wait / fail, msg, at }
let shopCtx = null, shopGot = '';
const flowKey = (kind, id) => kind + '|' + id;
/** 値段とボタン。it = { id, name, price, soon }、c = { guest, credits, alive } */
function ctaHtml(kind, it, c) {
  const f = flow[flowKey(kind, it.id)], left = c.credits - it.price;
  if (it.soon) return '<p class="byc-n">まもなく買えるようになります。</p>';
  if (f && f.step === 'ask') return `<div class="byc-ask"><p>残り ${ptText(c.credits)} → <b>${ptText(left)}</b><small>返品はできません</small></p><div><button type="button" class="btn" data-cta-no>やめる</button><button type="button" class="btn acc" data-cta-yes>買う</button></div></div>`;
  if (f && f.step === 'wait') return `<div class="byc-w"><b>${esc(f.msg)}</b><span class="byc-bar"><i style="animation-delay:-${Math.min(60, (Date.now() - f.at) / 1000).toFixed(1)}s"></i></span><small>ゲームサーバーに届くまで 30 秒ほどかかります。ほかの物を見ていても大丈夫です。</small></div>`;
  const pr = `<span class="byc-p">${it.price > 0 ? Number(it.price).toLocaleString() + '<small>pt</small>' : '無料'}</span>`;
  if (c.guest) return pr + '<button type="button" class="btn acc" data-cta-login><i class="ti ti-brand-steam"></i>ログインして買う</button>';
  const er = f && f.step === 'fail' ? `<p class="byc-er">${esc(f.msg)}</p>` : '';
  if (left < 0) return pr + `<div class="byc-s"><span class="byc-g"><i style="width:${Math.max(2, Math.floor(c.credits * 100 / it.price))}%"></i></span><small>あと ${ptText(-left)}。ポイントはサーバーで遊ぶとたまります</small></div>` + er;
  if (!c.alive) return pr + '<button type="button" class="btn" disabled>サーバー停止中</button>' + er;
  return pr + '<button type="button" class="btn acc" data-cta-buy>買う</button>' + er;
}
const ctaBox = (kind, it, c) => `<div class="byc" data-cta="${esc(flowKey(kind, it.id))}">${ctaHtml(kind, it, c)}</div>`;
function paintCta(key) {
  const c = shopCtx, [kind, id] = [key.slice(0, key.indexOf('|')), key.slice(key.indexOf('|') + 1)], it = c && (kind === 'mvp' ? c.tracks : kind === 'wear' ? c.wCat : c.items).find((x) => x.id === id);
  if (it) document.querySelectorAll('[data-cta]').forEach((b) => { if (b.dataset.cta === key) b.innerHTML = ctaHtml(kind, it, c); });
}
function setFlow(key, f) { if (f) flow[key] = Object.assign({ at: Date.now() }, f); else delete flow[key]; paintCta(key); }
/** 予約した買い物・付け替えが、ゲームサーバーで終わるのを待つ (3 秒ごと・最大 90 秒) */
function waitDone(id, ok, ng) {
  let n = 0;
  const next = () => { if (++n >= 30) ng('まだ反映されていません。少したってから、ページを開き直してください'); else setTimeout(tick, 3000); };
  const tick = () => fn('purchases', {}).then((x) => {
    const it = (x.purchases || []).find((q) => q.id === id);
    if (it && it.status === 'done') setTimeout(() => ok(it.msg || ''), 1500);   // ゲームから新しい記録が届くのを少し待つ
    else if (it && it.status === 'failed') ng(it.msg || '反映できませんでした'); else next();
  }).catch(next);
  setTimeout(tick, 3000);
}
const shopAgain = () => { if (route.page === 'me' && !/^titles|^season/.test(route.sub || '')) renderPlayer(auth.steamid, true, route.sub || ''); };
function shopBuy(key) {
  const c = shopCtx, kind = key.slice(0, key.indexOf('|')), id = key.slice(key.indexOf('|') + 1), it = (kind === 'mvp' ? c.tracks : c.items).find((x) => x.id === id);
  if (!it) return;
  setFlow(key, { step: 'wait', msg: '購入しています' });
  fn('buy', { kind, id }).then((r) => waitDone(r.id, (m) => { delete flow[key]; shopGot = key; toast(m || `「${it.name}」を手に入れました`); shopAgain(); }, (m) => setFlow(key, { step: 'fail', msg: m })))
    .catch((er) => setFlow(key, { step: 'fail', msg: er.message }));
}
/** 武器スキンを付ける (k) / 外す (k = '')。b = 押したボタン */
function wear(b) {
  const k = b.dataset.wear, w = b.dataset.w, n = b.dataset.n;
  document.querySelectorAll('[data-wear]').forEach((q) => { q.disabled = true; });
  const box = b.closest('[data-weara]');
  if (box) box.innerHTML = `<div class="byc-w"><b>${k ? '付けています' : '外しています'}</b><span class="byc-bar"><i></i></span><small>ゲームサーバーに届くまで 30 秒ほどかかります。</small></div>`;
  else toast(`「${n}」を${k ? '付けて' : '外して'}います。ゲームに届くまで 30 秒ほどかかります`);
  const back = (m) => { toast(m); shopAgain(); };
  fetch(SB_URL + '/functions/v1/zewep', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'wear', token: auth.token, weapon: w, id: k }) })
    .then((r) => r.json().catch(() => ({})).then((j) => { if (!r.ok || j.error) throw new Error(j.error || 'HTTP ' + r.status); return j; }))
    .then((r) => waitDone(r.id, (m) => back(m || '変えました'), (m) => back('変えられませんでした: ' + m)))
    .catch((er) => back('変えられませんでした: ' + er.message));
}
document.addEventListener('click', (e) => {
  const t = e.target.closest ? e.target.closest('button') : null; if (!t) return;
  if (t.dataset.wear != null) { wear(t); return; }
  const box = t.closest('[data-cta]'); if (!box || !shopCtx) return;
  const key = box.dataset.cta;
  if ('ctaLogin' in t.dataset) login();
  else if ('ctaBuy' in t.dataset) { setFlow(key, { step: 'ask' }); const y = document.querySelector('[data-cta-yes]'); if (y) y.focus(); }
  else if ('ctaNo' in t.dataset) setFlow(key, null);
  else if ('ctaYes' in t.dataset) shopBuy(key);
});

// ───── 回して見る ─────
const SPIN_N = 36, SPIN_W = 640, SPIN_H = 360;   // 武器の 1 枚の大きさ (キャラクターは CH_W × CH_H)
const calm = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const sheets = {};
function sheetOf(k, src = `img/wskin/${k}_360.webp`) {
  k = src;
  return sheets[k] || (sheets[k] = new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { delete sheets[k]; ng(new Error('img')); }; i.src = src; }));
}
/** box の中の canvas に、武器を好きな向きで描く。ドラッグ・矢印キーで回る */
function spinView(box, k, src, SPIN_W = 640, SPIN_H = 360) {
  const cv = box.querySelector('canvas'), g = cv.getContext('2d');
  let img = null, pos = 0, raf = 0, vel = 0, drag = null, dead = false;
  const draw = () => { if (!img) return; const f = ((Math.round(pos) % SPIN_N) + SPIN_N) % SPIN_N; g.clearRect(0, 0, cv.width, cv.height); g.drawImage(img, (f % 6) * SPIN_W, Math.floor(f / 6) * SPIN_H, SPIN_W, SPIN_H, 0, 0, cv.width, cv.height); };
  const glide = () => { cancelAnimationFrame(raf); const step = () => { if (dead || drag) return; pos += vel; vel *= 0.93; draw(); if (Math.abs(vel) > 0.02) raf = requestAnimationFrame(step); }; raf = requestAnimationFrame(step); };
  sheetOf(k, src).then((i) => {
    if (dead) return; img = i; box.classList.add('ready'); draw();
    if (calm()) return;
    // 選んだときに 1 回だけ、くるっと正面を向く
    const t0 = performance.now(), from = 9;
    const step = (t) => { if (dead || drag) return; const p = Math.min(1, (t - t0) / 900), q = 1 - (1 - p) ** 3; pos = from * (1 - q); draw(); if (p < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
  }).catch(() => {});
  box.onpointerdown = (e) => { if (e.button) return; drag = { x: e.clientX, p: pos, lx: e.clientX, id: e.pointerId }; vel = 0; box.classList.add('used', 'grab'); try { box.setPointerCapture(e.pointerId); } catch (er) { /* 古いブラウザ */ } };
  box.onpointermove = (e) => { if (!drag || e.pointerId !== drag.id) return; const u = SPIN_N / Math.max(260, box.clientWidth); pos = drag.p - (e.clientX - drag.x) * u; vel = -(e.clientX - drag.lx) * u * 0.6; drag.lx = e.clientX; draw(); };
  const up = () => { if (!drag) return; drag = null; box.classList.remove('grab'); if (!calm()) glide(); };
  box.onpointerup = up; box.onpointercancel = up;
  box.onkeydown = (e) => { const d = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0; if (!d) return; e.preventDefault(); box.classList.add('used'); cancelAnimationFrame(raf); pos += d; draw(); };
  return () => { dead = true; cancelAnimationFrame(raf); };
}

// ───── 武器の棚 ─────
let wepSel = '', spinStop = null, wepAudio = null;
function wepPlay(x, ab, box) {
  stopPreview(); if (wepAudio) { wepAudio.pause(); wepAudio = null; }
  const w = WEP[x.k], a = wepAudio = new Audio(`snd/${w.snd || x.k}_${ab}.mp3`); a.volume = pvGain();
  const btn = box.querySelector(`[data-snd="${ab}"]`); if (btn) btn.classList.add('on');
  const off = () => { if (btn) btn.classList.remove('on'); box.querySelector('.vw-c').classList.remove('kick'); };
  if (ab === 'a' && !calm()) { const c = box.querySelector('.vw-c'); c.classList.remove('kick'); void c.offsetWidth; c.style.setProperty('--kn', x.k === 'master' ? 2 : x.k === 'infinity' ? 4 : 9); c.style.setProperty('--kt', x.k === 'master' ? '.62s' : x.k === 'infinity' ? '.17s' : '.08s'); c.classList.add('kick'); }
  a.onended = off; a.onerror = off; a.play().catch(off);
}
document.addEventListener('pvvol', () => { if (wepAudio) wepAudio.volume = pvGain(); });
const wepState = (x, c) => (x.soon ? '準備中' : c.curW[x.w] === x.k ? '付けている' : c.ownH.has(x.id) ? '持っている' : ptText(x.price));
function wepShelf(c) {
  return `<section class="ws"><div class="ws-m"></div><div class="ws-r" role="list" aria-label="武器スキン">${c.wCat.map((x) => `<button type="button" class="ws-t" role="listitem" data-wsel="${esc(x.id)}"><span class="ws-tp">${wepImg(x)}</span><b>${esc(x.name)}</b><span class="ws-ts ${c.curW[x.w] === x.k && !x.soon ? 'u' : ''}">${esc(wepState(x, c))}</span></button>`).join('')}</div></section>`;
}
function bindWepShelf(el, c) {
  const root = el.querySelector('.ws'); if (!root) return;
  const main = root.firstElementChild;
  const show = () => {
    const x = c.wCat.find((q) => q.id === wepSel) || c.wCat[0], w = WEP[x.k]; wepSel = x.id;
    const own = c.ownH.has(x.id), on = own && c.curW[x.w] === x.k, got = shopGot === flowKey('skin', x.id);
    if (spinStop) { spinStop(); spinStop = null; }
    const act = on ? `<div class="byc" data-weara><span class="byc-on"><i class="ti ti-circle-check"></i>付けている</span>${wearBtn(x, '', '外す', c.alive)}</div>`
      : own ? `<div class="byc" data-weara>${wearBtn(x, x.k, `${wepKind(x)}${/[A-Za-z0-9]$/.test(wepKind(x)) ? ' ' : ''}に付ける`, c.alive)}${c.alive ? '' : '<p class="byc-n">サーバーが動いているときに付けられます。</p>'}</div>` : ctaBox('skin', x, c);
    main.innerHTML = `<div class="vw ${w ? '' : 'flat'}" ${w ? `tabindex="0" role="img" aria-label="${esc(x.name)}。左右の矢印キーで回せます"` : ''}><div class="vw-c">${wepImg(x).replace(' loading="lazy"', '')}${w ? `<canvas width="${SPIN_W * 2}" height="${SPIN_H * 2}"></canvas>` : ''}</div>${w ? '<span class="vw-h"><i class="ti ti-arrows-horizontal"></i>ドラッグで回す</span>' : ''}</div>
      <div class="ws-i">${got ? '<p class="ws-got"><i class="ti ti-circle-check"></i>手に入れました。ゲームの中でも、もう付いています</p>' : ''}<p class="ws-k">${no(wepKind(x))}のスキン</p><h2>${esc(x.name)}</h2>${w ? `<p class="ws-d">${esc(w.text)}</p>
        <div class="ws-s"><button type="button" class="ws-b" data-snd="a"><i class="ti ti-volume"></i>${w.a}</button><button type="button" class="ws-b" data-snd="b"><i class="ti ti-volume"></i>${w.b}</button>${volHtml()}</div>
        <dl class="ws-c"><dt>変わる所</dt><dd>${w.has.map(esc).join('、')}</dd><dt>強さ</dt><dd>元の${/^[A-Za-z0-9]/.test(w.kind) ? ' ' : ''}${no(w.kind)}と同じ</dd></dl>` : ''}${act}</div>`;
    root.querySelectorAll('.ws-t').forEach((b) => { const s = b.dataset.wsel === x.id; b.classList.toggle('on', s); b.setAttribute('aria-pressed', s); });
    if (w) spinStop = spinView(main.querySelector('.vw'), x.k);
    main.querySelectorAll('[data-snd]').forEach((b) => { b.onclick = () => wepPlay(x, b.dataset.snd, main); });
  };
  root.querySelector('.ws-r').onclick = (e) => { const b = e.target.closest('[data-wsel]'); if (!b || b.dataset.wsel === wepSel) return; shopGot = ''; if (wepAudio) { wepAudio.pause(); wepAudio = null; } wepSel = b.dataset.wsel; show(); if (main.getBoundingClientRect().top < 0) main.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' }); };
  show();
}
const wearBtn = (x, k, label, alive) => `<button type="button" class="btn ${k ? 'acc' : ''}" data-wear="${esc(k)}" data-w="${esc(x.w)}" data-n="${esc(x.name)}" ${alive ? '' : 'disabled'}>${esc(label)}</button>`;
/** マイページのインベントリに出す、持っている武器スキン */
const wepInv = (list, cur, alive) => `<div class="inv-g inv-wide"><div class="ld-k">武器スキン <a class="inv-adm" href="#/me/shop">ショップで見る</a></div><div class="inv-list">${list.map((x) => { const on = cur[x.w] === x.k; return `<button type="button" class="inv-i inv-w ${on ? 'on' : ''}" data-wear="${on ? '' : esc(x.k)}" data-w="${esc(x.w)}" data-n="${esc(x.name)}" ${alive ? '' : 'disabled'}>${wepImg(x)}<b>${esc(x.name)}</b><span>${esc(wepKind(x))}・${on ? '付けている (押すと外す)' : '付ける'}</span></button>`; }).join('')}</div>${alive ? '' : '<p class="hint">ゲームサーバーが動いているときに変えられます。</p>'}</div>`;

// ───── キャラクターの棚 (人間のスキン) ─────
// 絵は img/chara/○○.webp、全方向は ○○_360.webp (6 × 6 = 36 枚・1 枚 460 × 560)。モデルのデータは置かない (作者さんとの約束)
const CH_W = 460, CH_H = 560;
const CHARA = {
  master_chief: { text: '最初から使えるキャラクター。何も選んでいないときは、この姿になります。' },
  pecorine: { text: '髪とスカートが、走りやジャンプに合わせて揺れます。まばたきもします。', by: 'みやび' },
  nui: { text: '大きな帽子とマントの魔女。髪と服が動きに合わせて揺れます。', by: 'しろ' },
  alice: { text: '武装を背負った臨戦態勢のアリス。頭の上のヘイローまで再現しています。', by: '魔王' },
};
const CHARA_SOON = [['alice', 'アリス']];
const chList = (hCat) => hCat.concat(CHARA_SOON.filter(([id]) => !hCat.some((x) => x.id === id)).map(([id, name]) => ({ id, name, price: 0, soon: true })));
const chImg = (x) => (CHARA[x.id] ? `<img src="img/chara/${esc(x.id)}.webp" alt="" loading="lazy" width="${CH_W}" height="${CH_H}">` : '<i class="ti ti-user"></i>');
const chOwn = (x, c) => c.ownH.has(x.id);
const chState = (x, c) => (x.soon ? '準備中' : !c.guest && c.curH === x.id ? '使用中' : x.price > 0 && !chOwn(x, c) ? ptText(x.price) : c.guest ? '無料' : x.price > 0 ? '持っている' : '無料');
let chSel = '';
function chShelf(c) {
  return `<section class="ws ws-ch"><div class="ws-m"></div><div class="ws-r" role="list" aria-label="キャラクター">${chList(c.hCat).map((x) => `<button type="button" class="ws-t" role="listitem" data-csel="${esc(x.id)}"><span class="ws-tp">${chImg(x)}</span><b>${esc(x.name)}</b><span class="ws-ts ${!c.guest && c.curH === x.id ? 'u' : ''}">${esc(chState(x, c))}</span></button>`).join('')}</div></section>`;
}
function bindChShelf(el, c) {
  const root = el.querySelector('.ws-ch'); if (!root) return;
  const main = root.firstElementChild, list = chList(c.hCat);
  const show = () => {
    const x = list.find((q) => q.id === chSel) || list.find((q) => q.id === c.curH) || list[0], w = CHARA[x.id]; chSel = x.id;
    if (spinStop) { spinStop(); spinStop = null; }
    const free = !(x.price > 0) || x.def, own = !c.guest && (free || chOwn(x, c)), on = own && c.curH === x.id;
    const act = x.soon ? '<div class="byc"><p class="byc-n">まもなく使えるようになります。</p></div>'
      : on ? '<div class="byc"><span class="byc-on"><i class="ti ti-circle-check"></i>使用中</span></div>'
        : own ? '<div class="byc" data-chbox><button type="button" class="btn acc" data-chuse>この姿にする</button></div>'
          : c.guest && free ? '<div class="byc"><span class="byc-p">無料</span><button type="button" class="btn acc" data-chlogin><i class="ti ti-brand-steam"></i>ログインして使う</button></div>' : ctaBox('skin', x, c);
    main.innerHTML = `<div class="vw vw-ch ${w ? '' : 'flat'}" ${w ? `tabindex="0" role="img" aria-label="${esc(x.name)}。左右の矢印キーで回せます"` : ''}><div class="vw-c">${chImg(x).replace(' loading="lazy"', '')}${w ? `<canvas width="${CH_W}" height="${CH_H}"></canvas>` : ''}</div>${w ? '<span class="vw-h"><i class="ti ti-arrows-horizontal"></i>ドラッグで回す</span>' : ''}</div>
      <div class="ws-i"><p class="ws-k">人間のキャラクター</p><h2>${esc(x.name)}</h2>${w ? `<p class="ws-d">${esc(w.text)}</p>` : ''}<dl class="ws-c"><dt>強さ</dt><dd>どのキャラクターも同じ</dd>${w && w.by ? `<dt>モデル</dt><dd>${esc(w.by)} さん</dd>` : ''}</dl>${act}</div>`;
    root.querySelectorAll('.ws-t').forEach((b) => { const s = b.dataset.csel === x.id; b.classList.toggle('on', s); b.setAttribute('aria-pressed', s); });
    if (w) spinStop = spinView(main.querySelector('.vw'), x.id, `img/chara/${x.id}_360.webp`, CH_W, CH_H);
    const lg = main.querySelector('[data-chlogin]'); if (lg) lg.onclick = login;
    const use = main.querySelector('[data-chuse]');
    if (use) use.onclick = () => {
      use.disabled = true;
      fn('setSkin', { side: 'human', id: x.id }).then(() => { toast(`「${x.name}」にしました。ゲームには 1 分以内に反映されます`); shopAgain(); })
        .catch((er) => { use.disabled = false; toast('変えられませんでした: ' + er.message); });
    };
  };
  root.querySelector('.ws-r').onclick = (e) => { const b = e.target.closest('[data-csel]'); if (!b || b.dataset.csel === chSel) return; chSel = b.dataset.csel; show(); if (main.getBoundingClientRect().top < 0) main.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' }); };
  show();
}

// ───── ショップのページ ─────
/** c = { guest, sid, credits, alive, wCat, ownH, curW, hCat, curH, tracks, owned, songs(el, 曲, 最初の曲) } */
function shopPage(el, c, tab, after) {
  after = c.after = after || c.after;
  c.items = c.wCat.concat(c.hCat); shopCtx = c;
  const tabs = [['', '武器スキン', c.wCat.length], ['chara', 'キャラクター', chList(c.hCat).length], ['mvp', 'MVP の曲', c.tracks.length]].filter((t) => t[2]);
  const cur = tabs.some((t) => t[0] === tab) ? tab : tabs.length ? tabs[0][0] : '';
  if (spinStop) { spinStop(); spinStop = null; }
  let h = (c.head || '') + `<div class="shp"><nav class="shp-n" aria-label="売り場">${tabs.map(([k, n, v]) => `<a href="#/me/shop${k ? '/' + k : ''}" class="${k === cur ? 'on' : ''}" ${k === cur ? 'aria-current="page"' : ''}>${n}<small>${v}</small></a>`).join('')}</nav>`;
  if (!c.guest && !c.alive) h += '<p class="shp-off"><i class="ti ti-plug-connected-x"></i><span>いまゲームサーバーが止まっています。見たり聞いたりはできます。買う・付けるは、サーバーが動いているときにできます。</span></p>';
  if (!tabs.length) h += '<div class="empty-box">いま売っている物はありません。</div>';
  else if (cur === 'mvp') h += '<p class="shp-d">ラウンドで MVP を取ると、選んだ曲がサーバーの全員に流れます。ジャケットを押すと、そのときの画面で試せます。</p><div id="songs"></div>';
  else if (cur === 'chara') h += '<p class="shp-d">人間のときのキャラクターです。見た目だけが変わります。</p>' + chShelf(c);
  else h += '<p class="shp-d">見た目・動き・音だけが変わります。強さは元の武器と同じです。</p>' + wepShelf(c);
  if (!c.guest) h += '<details class="shp-l"><summary>買い物の記録</summary><div class="shp-lb"><p class="hint">読み込み中</p></div></details>';
  el.innerHTML = h + '</div>';
  if (after) after();
  if (cur === 'mvp') { const g = shopGot.startsWith('mvp|') ? shopGot.slice(4) : ''; c.songs(c.tracks.filter((t) => !c.owned.has(t.id)).reverse().concat(c.tracks.filter((t) => c.owned.has(t.id))), { start: g, autoplay: !!g }); }
  else if (cur === 'chara') bindChShelf(el, c);
  else if (cur === '') bindWepShelf(el, c);
  shopGot = cur === 'mvp' ? '' : shopGot;
  const lg = el.querySelector('.shp-l');
  if (lg) lg.addEventListener('toggle', () => { if (!lg.open || lg.dataset.got) return; lg.dataset.got = '1'; shopLog(lg.querySelector('.shp-lb'), c); });
}
function shopLog(box, c) {
  const name = (kind, id) => { const x = (kind === 'mvp' ? c.tracks : c.items).find((q) => q.id === id); return x ? x.name : id; };
  fn('purchases', {}).then((x) => {
    const l = (x.purchases || []).filter((q) => !/^wepo(n|ff):/.test(q.item));
    box.innerHTML = l.length ? `<table class="shp-t"><tbody>${l.map((q) => `<tr><td>${new Date(q.created_at).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td><td><b>${esc(name(q.kind, q.item))}</b></td><td>${ptText(q.price)}</td><td class="${q.status === 'done' ? 'ok' : q.status === 'failed' ? 'ng' : ''}">${q.status === 'done' ? '買った' : q.status === 'failed' ? '買えなかった' : '反映待ち'}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">サイトで買った物は、まだありません。</p>';
  }).catch((er) => { box.innerHTML = `<p class="hint">読み込めませんでした: ${esc(er.message)}</p>`; });
}
