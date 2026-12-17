// ZE GUIDE: MVP の曲の管理 (管理人だけ。#/admin/mvp を開いたときだけ読み込む)
// - 曲名・アーティスト・値段・画像を変える (曲名・アーティスト・値段はすぐ反映。画像はサイトにはすぐ出て、ゲームはワークショップの更新後)
// - 曲を足す: 1 曲まるごと選んで、使うところ (始まり・長さ) を選ぶ → フェード (始まり 0.02 秒・終わり 1 秒) → -20 LUFS → mp3 (192kbps)
// - ZE.ps1 で HUD を作ってワークショップを更新したら「ゲームに反映」
// app.js の fn / uploadMedia / toast / loading / esc / auth を使う
(function () {
  'use strict';
  const LAME_URL = 'https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js';
  const FS = 44100, KBPS = 192, LEN_MIN = 3, LEN_MAX = 15, LEN_DEF = 10, ART = 256;
  let data = null;            // mvpAdmin の答え
  let add = null;             // 追加中の曲 { file, buf, start, len, peaks }
  let player = null;          // 試聴 (仕上がりの音) { ctx, src }
  let el = null;

  function loadLame() {
    if (window.lamejs) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = LAME_URL; s.onload = () => (window.lamejs ? res() : rej(new Error('mp3 を作る部品を読み込めませんでした')));
      s.onerror = () => rej(new Error('mp3 を作る部品を読み込めませんでした (ネットワークを確認してください)'));
      document.head.appendChild(s);
    });
  }
  function stop() {
    if (player) { try { player.src.stop(); } catch (e) { /* もう止まっている */ } try { player.ctx.close(); } catch (e) { /* */ } player = null; }
    if (window.stopPreview) window.stopPreview();
    if (el) el.querySelectorAll('.ma-playing').forEach((b) => b.classList.remove('ma-playing'));
  }
  const when = (ms) => (ms ? new Date(ms).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'まだ');
  const sec = (v) => (Math.round(v * 10) / 10).toFixed(1);

  // ───────── 音 ─────────
  async function decode(file) {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    try { return await ac.decodeAudioData(await file.arrayBuffer()); }
    finally { try { ac.close(); } catch (e) { /* */ } }
  }
  function wavePeaks(buf, cols) {
    const n = buf.length, chs = []; for (let c = 0; c < buf.numberOfChannels; c++) chs.push(buf.getChannelData(c));
    const out = new Float32Array(cols), per = Math.max(1, Math.floor(n / cols));
    for (let x = 0; x < cols; x++) {
      let m = 0; const s = x * per, e = Math.min(n, s + per);
      for (const ch of chs) for (let i = s; i < e; i += 4) { const v = Math.abs(ch[i]); if (v > m) m = v; }
      out[x] = m;
    }
    return out;
  }
  // 選んだところを 44.1kHz のステレオにして、フェードと音量をそろえる
  async function makeClip(buf, start, len) {
    const n = Math.round(len * FS);
    const oc = new OfflineAudioContext(2, n, FS);
    const src = oc.createBufferSource(); src.buffer = buf; src.connect(oc.destination); src.start(0, start, len);
    const out = await oc.startRendering();
    const chs = [new Float32Array(out.getChannelData(0)), new Float32Array(out.getChannelData(1))];
    const info = MvpAudio.finish(chs, FS);
    return { chs, info };
  }
  function encodeMp3(chs) {
    const enc = new lamejs.Mp3Encoder(2, FS, KBPS);
    const i16 = (x) => { const o = new Int16Array(x.length); for (let i = 0; i < x.length; i++) { const v = Math.max(-1, Math.min(1, x[i])); o[i] = v < 0 ? v * 0x8000 : v * 0x7fff; } return o; };
    const L = i16(chs[0]), R = i16(chs[1]), parts = [];
    const push = (b) => { if (b && b.length) parts.push(new Uint8Array(b.buffer, b.byteOffset, b.length).slice()); };
    for (let i = 0; i < L.length; i += 1152) push(enc.encodeBuffer(L.subarray(i, i + 1152), R.subarray(i, i + 1152)));
    push(enc.flush());
    return new Blob(parts, { type: 'audio/mpeg' });
  }
  function playChs(chs, btn) {
    stop();
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const b = ctx.createBuffer(2, chs[0].length, FS); b.copyToChannel(chs[0], 0); b.copyToChannel(chs[1], 1);
    const src = ctx.createBufferSource(); src.buffer = b; src.connect(ctx.destination);
    src.onended = () => { if (player && player.src === src) stop(); };
    src.start(); player = { ctx, src };
    if (btn) btn.classList.add('ma-playing');
  }
  // 画像: まん中を正方形に切って 256×256 の PNG にする (ゲームの HUD と同じ物)
  async function squarePng(file) {
    const bmp = await createImageBitmap(file);
    const s = Math.min(bmp.width, bmp.height), c = document.createElement('canvas');
    c.width = c.height = ART;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, ART, ART);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    if (!blob) throw new Error('画像を作れませんでした');
    return new File([blob], 'mvp.png', { type: 'image/png' });
  }

  // ───────── 表示 ─────────
  const STATE = {
    kit: ['キットの曲', ''], live: ['ゲームで使える', 'ok'], wait: ['ワークショップの更新待ち', 'wait'], new: ['HUD にまだ入っていない', 'new'],
  };
  function chip(kind, label) { const s = STATE[kind]; return s ? `<span class="ma-chip ${s[1]}">${label ? label + ': ' : ''}${s[0]}</span>` : ''; }

  function flowHtml(d) {
    const canLive = d.waitLive > 0;
    return `<ol class="ma-flow">
      <li class="${d.waitBuild ? 'todo' : ''}"><b>サイトで曲や画像を上げる</b><span>${d.waitBuild ? `HUD にまだ入っていない物が ${d.waitBuild} 個あります` : 'HUD に入っていない物はありません'}</span></li>
      <li class="${d.waitBuild || d.waitLive ? 'todo' : ''}"><b>ZE.ps1 で HUD を作って、ワークショップを更新する</b><span>サーバーのメニューの 7 → 6 → 1 (HUD を作るとき、サイトの曲と画像を自動で取ってきます)。最後に取った時刻: ${esc(when(d.buildAt))}</span></li>
      <li class="${canLive ? 'todo' : ''}"><b>「ゲームに反映」を押す</b><span>${canLive ? `ワークショップの更新待ちが ${d.waitLive} 個あります。更新し終わってから押してください。` : 'いま反映する物はありません'}　前に反映した時刻: ${esc(when(d.liveAt))}</span>
        <button type="button" class="btn acc sm" id="maLive" ${canLive ? '' : 'disabled'}><i class="ti ti-send"></i>ゲームに反映</button></li>
    </ol>`;
  }
  function rowHtml(t) {
    const url = (data.previews && data.previews[t.id]) || t.preview || '';
    return `<div class="ma-row" data-id="${esc(t.id)}">
      <div class="ma-art">${t.image ? `<img src="${esc(t.image)}" alt="">` : '<i class="ti ti-music"></i>'}
        <label class="ma-artbtn"><input type="file" accept="image/*" hidden data-art="${esc(t.id)}">${t.image ? '画像を変える' : '画像を付ける'}</label>
        ${t.image ? `<button type="button" class="ma-artx" data-unart="${esc(t.id)}">外す</button>` : ''}</div>
      <div class="ma-f">
        <label><span>曲名</span><input type="text" maxlength="40" data-k="name" value="${esc(t.name || '')}" data-v="${esc(t.name || '')}"></label>
        <label><span>アーティスト</span><input type="text" maxlength="40" data-k="artist" value="${esc(t.artist || '')}" data-v="${esc(t.artist || '')}" placeholder="なし"></label>
        <label><span>作品名</span><input type="text" maxlength="40" data-k="work" value="${esc(t.work || '')}" data-v="${esc(t.work || '')}" placeholder="なし"></label>
        <label class="ma-price"><span>値段 (pt)</span><input type="number" min="0" max="1000000" step="100" data-k="price" value="${Number(t.price) || 0}" data-v="${Number(t.price) || 0}"></label>
      </div>
      <div class="ma-st">${chip(t.snd, '曲')}${t.img ? chip(t.img, '画像') : ''}<span class="ma-id">${esc(t.id)}</span></div>
      <div class="ma-act">
        <button type="button" class="btn sm" data-prev="${esc(url)}" ${url ? '' : 'disabled'}><i class="ti ti-player-play"></i>試聴</button>
        <button type="button" class="btn sm acc" data-save="${esc(t.id)}" disabled>保存</button>
        ${t.added ? `<button type="button" class="btn sm danger" data-del="${esc(t.id)}"><i class="ti ti-trash"></i>消す</button>` : ''}
      </div>
    </div>`;
  }
  function addHtml() {
    return `<div class="ma-add" id="maAdd">
      <label class="ma-drop" id="maDrop"><input type="file" accept="audio/*" hidden id="maFile">
        <i class="ti ti-file-music"></i><b>曲のファイルを選ぶ</b><span>またはここに落とす (mp3 / wav / m4a / ogg など。1 曲まるごとで OK)</span></label>
      <div class="ma-edit hidden" id="maEdit">
        <div class="ma-file" id="maFileName"></div>
        <div class="ma-wavewrap"><canvas id="maWave" height="96"></canvas></div>
        <p class="hint">波形を押すと、そこから始まります。金色の所が MVP で流れる部分です。</p>
        <div class="ma-sel">
          <label><span>始まり (秒)</span><input type="number" id="maStart" min="0" step="0.1" value="0"></label>
          <label class="ma-len"><span>長さ (秒)</span><input type="range" id="maLenR" min="${LEN_MIN}" max="${LEN_MAX}" step="0.5" value="${LEN_DEF}"><input type="number" id="maLen" min="${LEN_MIN}" max="${LEN_MAX}" step="0.5" value="${LEN_DEF}"></label>
          <button type="button" class="btn sm" id="maPlay"><i class="ti ti-player-play"></i>仕上がりを聞く</button>
        </div>
        <p class="ma-meas" id="maMeas">音量は「仕上がりを聞く」か「追加する」のときに測ります。</p>
        <div class="ma-f ma-f2">
          <label><span>曲名 (必須)</span><input type="text" maxlength="40" id="maName"></label>
          <label><span>アーティスト</span><input type="text" maxlength="40" id="maArtist" placeholder="なし"></label>
          <label><span>作品名</span><input type="text" maxlength="40" id="maWork" placeholder="アニメ・ゲームなど (なくても OK)"></label>
          <label class="ma-price"><span>値段 (pt)</span><input type="number" min="0" max="1000000" step="100" id="maPrice" value="2000"></label>
          <label><span>画像 (なくても OK)</span><input type="file" accept="image/*" id="maImg"></label>
        </div>
        <div class="ma-go"><button type="button" class="btn acc" id="maGo"><i class="ti ti-plus"></i>追加する</button><button type="button" class="btn" id="maCancel">やめる</button></div>
      </div>
    </div>`;
  }

  function render(target) {
    el = target; stop(); add = null;
    el.innerHTML = '<p class="hint" style="padding:44px 0">読み込み中</p>';
    return fn('mvpAdmin', {}).then((d) => {
      data = d;
      const tr = d.tracks || [];
      el.innerHTML = `<div class="phead"><h1 class="disp">MVP</h1><p class="phead-ja">MVP の曲の管理</p></div>
        <p class="hint ma-lead">管理人だけに見えるページです。曲名・アーティスト・値段は、保存するとサイトはすぐ、ゲームには 30 秒ほどで反映されます。新しい曲と画像は、ゲームの HUD (ワークショップ) に入れてからゲームで使われます。</p>
        ${flowHtml(d)}
        <h2 class="shead"><span class="en">TRACKS</span><span class="ja">曲の一覧</span><span class="sub">${tr.length} 曲</span></h2>
        <div class="ma-list" id="maList">${tr.map(rowHtml).join('') || '<p class="hint">まだゲームサーバーから曲の一覧が届いていません。</p>'}</div>
        <h2 class="shead"><span class="en">ADD</span><span class="ja">曲を追加</span><span class="sub">音量を -20 LUFS にそろえて、始まり 0.02 秒・終わり 1 秒のフェードを付けます</span></h2>
        ${addHtml()}`;
      bind();
    }).catch((e) => { el.innerHTML = `<div class="empty-box" style="margin-top:32px"><b>読み込めませんでした</b>${esc(e.message)}</div>`; });
  }

  function bind() {
    $('maLive').onclick = () => {
      if (!confirm('ワークショップの更新は終わりましたか？\n\n押すと、最後に HUD を作ったときに入れた曲と画像を、ゲームで使い始めます。\n更新前に押すと、ゲームで音や画像が出ません。')) return;
      loading(true);
      fn('mvpAdminLive', {}).then(() => { toast('ゲームに反映しました (30 秒ほどで、ゲームサーバーに届きます)'); render(el); })
        .catch((e) => toast('反映できませんでした: ' + e.message)).finally(() => loading(false));
    };
    const list = $('maList');
    list.addEventListener('input', (e) => {
      const row = e.target.closest('.ma-row'); if (!row) return;
      const changed = [...row.querySelectorAll('input[data-k]')].some((i) => i.value.trim() !== i.dataset.v);
      row.querySelector('[data-save]').disabled = !changed;
    });
    list.addEventListener('click', (e) => {
      const pv = e.target.closest('[data-prev]');
      if (pv) {
        const was = pv.classList.contains('ma-playing'); stop(); if (was) return;
        const a = new Audio(pv.dataset.prev); a.volume = 0.7; a.onended = stop; a.onerror = () => { stop(); toast('試聴の音を再生できませんでした'); };
        player = { ctx: { close() { a.pause(); } }, src: { stop() { a.pause(); } } };
        a.play().then(() => pv.classList.add('ma-playing')).catch(() => { stop(); toast('試聴の音を再生できませんでした'); });
        return;
      }
      const sv = e.target.closest('[data-save]');
      if (sv) {
        const row = sv.closest('.ma-row'), body = { id: sv.dataset.save };
        for (const i of row.querySelectorAll('input[data-k]')) {
          const v = i.value.trim(); if (v === i.dataset.v) continue;
          if (i.dataset.k === 'price') {
            const n = Number(v);
            if (!Number.isInteger(n) || n < 0 || n > 1000000) { toast('値段は 0〜1,000,000 の整数にしてください'); return; }
            body.price = n;
          } else body[i.dataset.k] = v;
        }
        if (body.name !== undefined && !body.name) { toast('曲名を入れてください'); return; }
        loading(true);
        fn('mvpAdminSave', body).then(() => { toast('保存しました'); render(el); })
          .catch((er) => toast('保存できませんでした: ' + er.message)).finally(() => loading(false));
        return;
      }
      const dl = e.target.closest('[data-del]');
      if (dl) {
        const name = dl.closest('.ma-row').querySelector('input[data-k="name"]').dataset.v;
        if (!confirm(`「${name}」を消しますか？\n買った人のインベントリからも使えなくなります。次に HUD を作るとき、音のファイルも外します。`)) return;
        loading(true);
        fn('mvpAdminDelete', { id: dl.dataset.del }).then(() => { toast('消しました'); render(el); })
          .catch((er) => toast('消せませんでした: ' + er.message)).finally(() => loading(false));
        return;
      }
      const ux = e.target.closest('[data-unart]');
      if (ux) {
        if (!confirm('この曲の画像を外しますか？ (ゲームの画像は、次に HUD を作ってワークショップを更新したときに消えます)')) return;
        loading(true);
        fn('mvpAdminSave', { id: ux.dataset.unart, image: '' }).then(() => { toast('画像を外しました'); render(el); })
          .catch((er) => toast('外せませんでした: ' + er.message)).finally(() => loading(false));
      }
    });
    list.addEventListener('change', (e) => {
      const id = e.target.dataset.art, f = e.target.files && e.target.files[0]; if (!id || !f) return;
      if (!/^image\//.test(f.type)) { toast('画像ファイルを選んでください'); return; }
      loading(true); toast('画像を 256×256 にして上げています');
      squarePng(f).then(uploadMedia).then((url) => fn('mvpAdminSave', { id, image: url }))
        .then(() => { toast('画像を変えました。ゲームにはワークショップの更新後に出ます'); render(el); })
        .catch((er) => toast('画像を変えられませんでした: ' + er.message)).finally(() => loading(false));
    });
    bindAdd();
  }

  // ───────── 曲を追加 ─────────
  function drawWave() {
    const cv = $('maWave'); if (!cv || !add) return;
    const w = cv.clientWidth || 800, dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(w * dpr); cv.height = Math.round(96 * dpr);
    const g = cv.getContext('2d'), H = cv.height, W = cv.width, dur = add.buf.duration;
    if (!add.peaks || add.peaks.length !== W) add.peaks = wavePeaks(add.buf, W);
    const x0 = Math.floor(add.start / dur * W), x1 = Math.ceil((add.start + add.len) / dur * W);
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#e3a53a22'; g.fillRect(x0, 0, x1 - x0, H);
    for (let x = 0; x < W; x++) {
      const h = Math.max(1, add.peaks[x] * (H - 4));
      g.fillStyle = x >= x0 && x < x1 ? '#e3a53a' : '#5b6876';
      g.fillRect(x, (H - h) / 2, 1, h);
    }
  }
  function setSel(start, len) {
    const dur = add.buf.duration;
    len = Math.max(LEN_MIN, Math.min(LEN_MAX, Math.min(dur, Number(len) || LEN_DEF)));
    start = Math.max(0, Math.min(dur - len, Number(start) || 0));
    add.start = Math.round(start * 10) / 10; add.len = Math.round(len * 10) / 10;
    if (add.start + add.len > dur) add.start = Math.max(0, Math.floor((dur - add.len) * 10) / 10);
    $('maStart').value = sec(add.start); $('maStart').max = sec(Math.max(0, dur - add.len));
    $('maLen').value = add.len; $('maLenR').value = add.len;
    $('maMeas').textContent = `${sec(add.start)} 秒 〜 ${sec(add.start + add.len)} 秒 (曲の長さ ${sec(dur)} 秒)。音量は「仕上がりを聞く」か「追加する」のときに測ります。`;
    drawWave();
  }
  function measText(info) {
    if (!Number.isFinite(info.before)) return '音が入っていないようです。ほかの所を選んでください。';
    let s = `音量: ${info.before.toFixed(1)} LUFS → ${info.after.toFixed(1)} LUFS (${info.gainDb >= 0 ? '+' : ''}${info.gainDb.toFixed(1)} dB)。フェード: 始まり 0.02 秒・終わり 1 秒。`;
    if (info.limited) s += ' 元の音が小さく、-20 LUFS まで上げると音が割れるので、割れない大きさで止めました。';
    return s;
  }
  function bindAdd() {
    const pick = (f) => {
      if (!f) return;
      if (!/^audio\//.test(f.type) && !/\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|webm)$/i.test(f.name)) { toast('音のファイルを選んでください'); return; }
      if (f.size > 200 * 1048576) { toast('ファイルが大きすぎます (200MB まで)'); return; }
      loading(true);
      decode(f).then((buf) => {
        if (buf.duration < LEN_MIN) throw new Error(`曲が短すぎます (${LEN_MIN} 秒以上)`);
        add = { file: f, buf, start: 0, len: LEN_DEF, peaks: null };
        $('maDrop').classList.add('hidden'); $('maEdit').classList.remove('hidden');
        $('maFileName').textContent = f.name;
        if (!$('maName').value) $('maName').value = f.name.replace(/\.[^.]+$/, '').slice(0, 40);
        setSel(0, LEN_DEF);
      }).catch((e) => toast('読み込めませんでした: ' + (e && e.message ? e.message : 'この形式はブラウザで開けません'))).finally(() => loading(false));
    };
    $('maFile').onchange = (e) => pick(e.target.files && e.target.files[0]);
    const dz = $('maDrop');
    dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); };
    dz.ondragleave = () => dz.classList.remove('over');
    dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('over'); pick(e.dataTransfer.files && e.dataTransfer.files[0]); };
    $('maWave').onclick = (e) => {
      if (!add) return;
      const r = e.currentTarget.getBoundingClientRect();
      setSel((e.clientX - r.left) / r.width * add.buf.duration, add.len);
    };
    $('maStart').onchange = (e) => setSel(e.target.value, add.len);
    $('maLen').onchange = (e) => setSel(add.start, e.target.value);
    $('maLenR').oninput = (e) => setSel(add.start, e.target.value);
    $('maPlay').onclick = (e) => {
      const b = e.currentTarget;
      if (b.classList.contains('ma-playing')) { stop(); return; }
      makeClip(add.buf, add.start, add.len).then(({ chs, info }) => { $('maMeas').textContent = measText(info); if (Number.isFinite(info.before)) playChs(chs, b); })
        .catch((er) => toast('音を作れませんでした: ' + er.message));
    };
    $('maCancel').onclick = () => { stop(); add = null; render(el); };
    $('maGo').onclick = () => {
      if (!add) return;
      const name = $('maName').value.trim(), artist = $('maArtist').value.trim(), work = $('maWork').value.trim(), price = Number($('maPrice').value);
      const img = $('maImg').files && $('maImg').files[0];
      if (!name) { toast('曲名を入れてください'); $('maName').focus(); return; }
      if (!Number.isInteger(price) || price < 0 || price > 1000000) { toast('値段は 0〜1,000,000 の整数にしてください'); return; }
      if (img && !/^image\//.test(img.type)) { toast('画像ファイルを選んでください'); return; }
      stop(); loading(true);
      let info;
      Promise.all([loadLame(), makeClip(add.buf, add.start, add.len)]).then(([, c]) => {
        info = c.info; $('maMeas').textContent = measText(info);
        if (!Number.isFinite(info.before)) throw new Error('音が入っていないところです');
        toast('mp3 にして上げています');
        const mp3 = new File([encodeMp3(c.chs)], 'mvp.mp3', { type: 'audio/mpeg' });
        return Promise.all([uploadMedia(mp3), img ? squarePng(img).then(uploadMedia) : Promise.resolve('')]);
      }).then(([audio, image]) => fn('mvpAdminSave', Object.assign({ create: true, audio, name, artist, work, price }, image ? { image } : {})))
        .then(() => { toast(`「${name}」を足しました。ZE.ps1 で HUD を作ってワークショップを更新し、「ゲームに反映」を押すとゲームで使えます`); add = null; render(el); })
        .catch((e) => toast('追加できませんでした: ' + e.message)).finally(() => loading(false));
    };
    if (!window.__maResize) { window.__maResize = true; window.addEventListener('resize', drawWave); }
  }

  window.MvpAdmin = { render, stop };
})();
