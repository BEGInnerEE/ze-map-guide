// COCO'S SERVER: MVP の曲の管理 (管理人だけ。#/admin/mvp を開いたときだけ読み込む)
// - 曲を足す: ファイルを入れる (何曲でも) → 曲名・アーティスト・ジャケットをファイルから読む・使う所のおすすめを出す
//   → フェード (始まり 0.02 秒・終わり 1 秒) → -20 LUFS → mp3 (192kbps)
// - 「ワークショップを更新」: この PC の ZE (0.99.104 から) を開いて、曲を取る → HUD → ワークショップ → ゲームに反映 まで
// app.js の fn / uploadMedia / toast / loading / esc / auth を使う
(function () {
  'use strict';
  const LAME_URL = 'https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js';
  const FS = 44100, KBPS = 192, LEN_MIN = 3, LEN_MAX = 15, LEN_DEF = 10, ART = 256;
  let data = null;            // mvpAdmin の答え
  let add = null;             // 追加中の曲 { file, buf, start, len, peaks }
  let player = null;          // 試聴 (仕上がりの音) { ctx, src }
  let el = null;
  let queue = [];             // まだ追加していないファイル
  let lastPrice = 2000;
  let pub = null;             // ワークショップの更新待ち { at, build, live, timer }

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
  // ───────── ファイルの中の曲名・アーティスト・ジャケット (mp3 / m4a / flac) ─────────
  function readTags(ab) {
    const u = new Uint8Array(ab), dv = new DataView(ab), r = { title: '', artist: '', album: '', pic: null };
    const asc = (p, n) => String.fromCharCode(...u.subarray(p, p + n));
    const dec = (b, enc) => { try { return new TextDecoder(enc).decode(b); } catch (e) { return ''; } };
    const clean = (x) => String(x || '').replace(/\u0000[\s\S]*$/, '').replace(/^\ufeff/, '').trim();
    const pic = (b, mime) => { if (!r.pic && b.length > 200) r.pic = new Blob([b.slice()], { type: /^image\//.test(mime) ? mime : b[0] === 0x89 ? 'image/png' : 'image/jpeg' }); };
    const unsync = (b) => { const o = new Uint8Array(b.length); let n = 0; for (let i = 0; i < b.length; i++) { o[n++] = b[i]; if (b[i] === 0xff && b[i + 1] === 0) i++; } return o.subarray(0, n); };
    try {
      if (asc(0, 3) === 'ID3') {
        const ver = u[3], syn = (b, p) => ((b[p] & 127) << 21) | ((b[p + 1] & 127) << 14) | ((b[p + 2] & 127) << 7) | (b[p + 3] & 127);
        let b = u.subarray(10, 10 + syn(u, 6)); if ((u[5] & 0x80) && ver < 4) b = unsync(b);
        const text = (d) => {
          const e = d[0], t = d.subarray(1);
          if (e === 1) return clean(dec(t, t[0] === 0xfe ? 'utf-16be' : 'utf-16le'));
          if (e === 2) return clean(dec(t, 'utf-16be'));
          if (e === 3) return clean(dec(t, 'utf-8'));
          // 「英語用」と書いてあっても、日本の古いソフトは Shift_JIS で入れていることが多い
          return clean(t.some((x) => x > 127) ? (() => { const j = dec(t, 'shift_jis'); return j.includes('\ufffd') ? dec(t, 'latin1') : j; })() : dec(t, 'latin1'));
        };
        let p = 0;
        if ((u[5] & 0x40) && ver >= 3) p = ver === 4 ? syn(b, 0) : 4 + ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]);
        const H = ver === 2 ? 6 : 10;
        while (p + H < b.length && b[p]) {
          const id = String.fromCharCode(...b.subarray(p, p + (ver === 2 ? 3 : 4)));
          const n = ver === 2 ? (b[p + 3] << 16) | (b[p + 4] << 8) | b[p + 5] : ver === 4 ? syn(b, p + 4) : ((b[p + 4] << 24) | (b[p + 5] << 16) | (b[p + 6] << 8) | b[p + 7]) >>> 0;
          if (!(n > 0) || p + H + n > b.length) break;
          let d = b.subarray(p + H, p + H + n);
          if (ver === 4) { const f = b[p + 9]; if (f & 1) d = d.subarray(4); if (f & 2) d = unsync(d); }
          if (id === 'TIT2' || id === 'TT2') r.title = text(d); else if (id === 'TPE1' || id === 'TP1') r.artist = text(d); else if (id === 'TALB' || id === 'TAL') r.album = text(d);
          else if (id === 'APIC' || id === 'PIC') {
            let q = 1, mime = ''; if (ver === 2) q = 4; else { while (q < d.length && d[q]) mime += String.fromCharCode(d[q++]); q++; }
            q++; if (d[0] === 1 || d[0] === 2) { while (q + 1 < d.length && (d[q] || d[q + 1])) q += 2; q += 2; } else { while (q < d.length && d[q]) q++; q++; }
            pic(d.subarray(q), mime);
          }
          p += H + n;
        }
      } else if (asc(0, 4) === 'fLaC') {
        let p = 4;
        for (;;) {
          const h = u[p], n = (u[p + 1] << 16) | (u[p + 2] << 8) | u[p + 3], q = p + 4;
          if ((h & 127) === 4) {
            let k = q + 4 + dv.getUint32(q, true); let c = dv.getUint32(k, true); k += 4;
            while (c-- > 0 && k < q + n) { const l = dv.getUint32(k, true), s = dec(u.subarray(k + 4, k + 4 + l), 'utf-8'), m = /^(title|artist|album)=([\s\S]*)$/i.exec(s); if (m && !r[m[1].toLowerCase()]) r[m[1].toLowerCase()] = m[2].trim(); k += 4 + l; }
          } else if ((h & 127) === 6) {
            let k = q + 4; const ml = dv.getUint32(k), mime = asc(k + 4, ml); k += 4 + ml; k += 4 + dv.getUint32(k) + 16; pic(u.subarray(k + 4, k + 4 + dv.getUint32(k)), mime);
          }
          p = q + n; if ((h & 128) || p >= u.length) break;
        }
      } else if (asc(4, 4) === 'ftyp') {
        const walk = (s, e, path) => {
          for (let p = s; p + 8 <= e;) {
            let n = dv.getUint32(p); const id = asc(p + 4, 4); if (n === 0) n = e - p; if (n < 8 || p + n > e) break;
            if (path === '' && id === 'moov' || path === 'moov' && id === 'udta' || path === 'udta' && id === 'meta' || path === 'meta' && id === 'ilst') walk(p + 8 + (id === 'meta' ? 4 : 0), p + n, id);
            else if (path === 'ilst') {
              const dn = dv.getUint32(p + 8), d = u.subarray(p + 24, p + 8 + dn), k = { '\u00a9nam': 'title', '\u00a9ART': 'artist', '\u00a9alb': 'album' }[id];
              if (k) r[k] = clean(dec(d, 'utf-8')); else if (id === 'covr') pic(d, '');
            }
            p += n;
          }
        };
        walk(0, u.length, '');
      }
    } catch (e) { /* 読めない所は空のまま */ }
    return r;
  }
  // 盛り上がる所のおすすめ: 音が大きくて、直前より急に大きくなる所を 3 つまで (重ならないように)
  function hotSpots(buf, len) {
    const HOP = 0.25, sr = buf.sampleRate, d = buf.getChannelData(0), st = Math.round(sr * HOP), n = Math.floor(d.length / st), e = new Float32Array(n + 1);
    for (let i = 0; i < n; i++) { let v = 0, c = 0; for (let k = i * st; k < (i + 1) * st; k += 8) { v += d[k] * d[k]; c++; } e[i + 1] = e[i] + Math.sqrt(v / c); }
    const mean = (a, b) => { a = Math.max(0, a); return b > a ? (e[b] - e[a]) / (b - a) : 0; };
    const w = Math.round(len / HOP), pre = Math.round(4 / HOP), all = [];
    for (let i = 0; i + w <= n; i++) { const m = mean(i, i + w); all.push([m + (i >= pre ? 0.8 * (mean(i, i + 8) - mean(i - pre, i)) : 0), i * HOP]); }
    all.sort((a, b) => b[0] - a[0]);
    const out = []; for (const [, t] of all) { if (out.every((x) => Math.abs(x - t) >= len)) out.push(t); if (out.length === 3) break; }
    return out.length ? out : [0];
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
    const src = ctx.createBufferSource(); src.buffer = b;
    const gn = ctx.createGain(); gn.gain.value = pvGain(); src.connect(gn); gn.connect(ctx.destination);
    src.onended = () => { if (player && player.src === src) stop(); };
    src.start(); player = { ctx, src, gn };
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
    kit: ['キットの曲', ''], live: ['ゲームで使える', 'ok'], wait: ['反映待ち', 'wait'], new: ['まだゲームに入っていない', 'new'],
  };
  function chip(kind, label) { const s = STATE[kind]; return s ? `<span class="ma-chip ${s[1]}">${label ? label + ': ' : ''}${s[0]}</span>` : ''; }

  function flowHtml(d) {
    const n = d.waitBuild + d.waitLive;
    const st = !pub ? 0 : d.buildAt > pub.build && d.liveAt > pub.live ? 4 : d.buildAt > pub.build ? 2 : 1;
    const step = (k, t) => `<li class="${st > k ? 'ok' : st === k ? 'now' : ''}">${t}</li>`;
    return `<section class="ma-pub ${n ? 'has' : ''}">
      <div class="ma-pub-t"><b>${st === 4 ? 'ゲームに入りました！' : st ? '更新しています' : n ? `まだゲームに入っていない曲・画像が ${n} 個あります` : '全部ゲームに入っています'}</b>
        <span>${st === 4 ? 'サーバーが動いているときは、起動し直すと新しい曲になります。' : st ? 'PC に開いた ZE の黒い窓が終わるまで、そのまま待ってください。' : `前にゲームへ入れた時刻: ${esc(when(d.liveAt))}`}</span></div>
      <button type="button" class="btn ${n && !st ? 'acc' : ''}" id="maPub" ${st === 1 || st === 2 ? 'disabled' : ''}><i class="ti ti-cloud-upload"></i>ワークショップを更新</button>
      ${st ? `<ol class="ma-steps">${step(1, 'PC の ZE が曲を取る')}${step(2, 'HUD を作ってワークショップに上げる')}${step(3, 'ゲームに反映')}</ol>` : ''}
      ${st === 1 && Date.now() - pub.at > 20000 ? `<div class="ma-help"><b>PC で何も開かないとき</b>ブラウザに「ZE を開きますか」と出ていたら「開く」を押してください。何も出ないときは、キットを 0.99.104 にして ZE アプリを 1 回開くと、このボタンが使えるようになります。黒い窓に NG が出たときは、その文章に従ってください。<button type="button" class="ma-artx" id="maPubX">待つのをやめる</button></div>` : ''}
      <details class="ma-man"><summary>手で更新したとき</summary><p>ZE アプリや ZE.bat でワークショップを更新し終わっているのに「まだ」と出るときだけ使います。更新待ちは ${d.waitLive} 個です。</p>
        <button type="button" class="btn sm" id="maLive" ${d.waitLive > 0 ? '' : 'disabled'}><i class="ti ti-send"></i>ゲームに反映</button></details>
    </section>`;
  }
  const drawFlow = () => { const x = $('maFlow'); if (!x) return; const open = !!x.querySelector('details[open]'); x.innerHTML = flowHtml(data); if (open) x.querySelector('details').open = true; bindFlow(); };
  function pollPub() {
    clearTimeout(pub && pub.timer);
    if (!pub) return;
    // ページを離れたら止める。30 分たっても終わらなければやめる
    if (!$('maFlow') || Date.now() - pub.at > 30 * 60000) { pub = null; if ($('maFlow')) drawFlow(); return; }
    fn('mvpAdmin', {}).then((d) => {
      if (!pub || !$('maFlow')) return;
      data = d; drawFlow();
      if (d.buildAt > pub.build && d.liveAt > pub.live) {
        toast('新しい曲がゲームに入りました');
        d.tracks.forEach((t) => { const x = el.querySelector(`.ma-row[data-id="${t.id}"] .ma-st`); if (x) x.innerHTML = stHtml(t); });
        return;
      }
      pub.timer = setTimeout(pollPub, 4000);
    }).catch(() => { if (pub) pub.timer = setTimeout(pollPub, 8000); });
  }
  function bindFlow() {
    $('maPub').onclick = () => {
      if (!/Windows/.test(navigator.userAgent)) { toast('ワークショップの更新は、ZE が入っている Windows の PC でこのページを開いて押してください'); return; }
      if (pub) clearTimeout(pub.timer);
      pub = { at: Date.now(), build: data.buildAt, live: data.liveAt, timer: 0 };
      // ZE (0.99.104 から) がこの PC に登録したリンク。曲の更新だけをする。ほかの命令は渡せない
      const a = document.createElement('a'); a.href = 'ze-mvp-update:go'; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove();
      drawFlow(); pub.timer = setTimeout(pollPub, 4000);
    };
    if ($('maPubX')) $('maPubX').onclick = () => { clearTimeout(pub.timer); pub = null; drawFlow(); };
    $('maLive').onclick = () => {
      if (!confirm('ワークショップの更新は終わりましたか？\n\n更新前に押すと、ゲームで音や画像が出ません。')) return;
      loading(true);
      fn('mvpAdminLive', {}).then(() => { toast('ゲームに反映しました (30 秒ほどで、ゲームサーバーに届きます)'); render(el); })
        .catch((e) => toast('反映できませんでした: ' + e.message)).finally(() => loading(false));
    };
  }
  const stHtml = (t) => chip(t.snd, '曲') + (t.img ? chip(t.img, '画像') : '') + `<span class="ma-id">${esc(t.id)}</span>`;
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
      <div class="ma-st">${stHtml(t)}</div>
      <div class="ma-act">
        <button type="button" class="btn sm" data-prev="${esc(url)}" ${url ? '' : 'disabled'}><i class="ti ti-player-play"></i>試聴</button>
        <button type="button" class="btn sm acc" data-save="${esc(t.id)}" disabled>保存</button>
        ${t.added ? `<button type="button" class="btn sm danger" data-del="${esc(t.id)}"><i class="ti ti-trash"></i>消す</button>` : ''}
      </div>
    </div>`;
  }
  function addHtml() {
    return `<div class="ma-add" id="maAdd">
      <label class="ma-drop" id="maDrop"><input type="file" accept="audio/*,.flac,.m4a" multiple hidden id="maFile">
        <i class="ti ti-file-music"></i><b>曲のファイルを入れる</b><span>押して選ぶか、ここに落とす。何曲でもまとめて OK (mp3 / wav / m4a / flac / ogg。1 曲まるごとで大丈夫です)</span></label>
      <div class="ma-edit hidden" id="maEdit">
        <div class="ma-file" id="maFileName"></div>
        <div class="ma-wavewrap"><canvas id="maWave" height="96"></canvas></div>
        <div class="ma-hot" id="maHot"></div>
        <p class="hint">紫の所が MVP で流れます。波形を押すと、そこから始まります。</p>
        <div class="ma-sel">
          <label><span>始まり (秒)</span><input type="number" id="maStart" min="0" step="0.1" value="0"></label>
          <label class="ma-len"><span>長さ (秒)</span><input type="range" id="maLenR" min="${LEN_MIN}" max="${LEN_MAX}" step="0.5" value="${LEN_DEF}"><input type="number" id="maLen" min="${LEN_MIN}" max="${LEN_MAX}" step="0.5" value="${LEN_DEF}"></label>
          <button type="button" class="btn sm" id="maPlay"><i class="ti ti-player-play"></i>仕上がりを聞く</button>${volHtml()}
        </div>
        <p class="ma-meas" id="maMeas">音量は、追加するときに自動でそろえます。</p>
        <div class="ma-meta"><label class="ma-cover" id="maCover"><input type="file" accept="image/*" id="maImg" hidden><span id="maCovIn"></span></label><div>
        <div class="ma-f ma-f2">
          <label><span>曲名 (必須)</span><input type="text" maxlength="40" id="maName"></label>
          <label><span>アーティスト</span><input type="text" maxlength="40" id="maArtist" placeholder="なし"></label>
          <label><span>作品名</span><input type="text" maxlength="40" id="maWork" placeholder="アニメ・ゲームなど (なくても OK)"></label>
          <label class="ma-price"><span>値段 (pt)</span><input type="number" min="0" max="1000000" step="100" id="maPrice" value="${lastPrice}"></label>
        </div>
        <p class="hint hidden" id="maAlb"></p></div></div>
        <div class="ma-go"><button type="button" class="btn acc" id="maGo"><i class="ti ti-plus"></i>追加する</button><button type="button" class="btn" id="maCancel">やめる</button></div>
      </div>
    </div>`;
  }

  let next2 = () => {};
  function render(target, quiet) {
    el = target; stop(); add = null;
    if (!quiet) queue = [];
    if (!quiet) el.innerHTML = '<p class="hint" style="padding:44px 0">読み込み中</p>';
    return fn('mvpAdmin', {}).then((d) => {
      data = d;
      const tr = d.tracks || [];
      el.innerHTML = `<div class="lhead"><h1>MVP の曲の管理</h1></div>
        <p class="hint ma-lead">曲を追加して「ワークショップを更新」を押すと、ゲームで使えます。曲名・アーティスト・値段を変えるだけなら、更新は要りません (ゲームには 30 秒ほどで届きます)。</p>
        <div id="maFlow">${flowHtml(d)}</div>
        <h2 class="shead"><span class="ja">曲を追加</span></h2>
        ${addHtml()}
        <h2 class="shead"><span class="ja">曲の一覧</span><span class="sub">${tr.length} 曲</span></h2>
        <div class="ma-list" id="maList">${tr.map(rowHtml).join('') || '<p class="hint">まだゲームサーバーから曲の一覧が届いていません。</p>'}</div>`;
      bind();
    }).catch((e) => { el.innerHTML = `<div class="empty-box" style="margin-top:32px"><b>読み込めませんでした</b>${esc(e.message)}</div>`; });
  }

  function bind() {
    bindFlow();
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
        const a = new Audio(pv.dataset.prev); a.volume = pvGain(); a.onended = stop; a.onerror = () => { stop(); toast('試聴の音を再生できませんでした'); };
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
    g.fillStyle = '#b9a4ff22'; g.fillRect(x0, 0, x1 - x0, H);
    for (let x = 0; x < W; x++) {
      const h = Math.max(1, add.peaks[x] * (H - 4));
      g.fillStyle = x >= x0 && x < x1 ? '#b9a4ff' : '#5a5776';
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
    $('maMeas').textContent = `${sec(add.start)} 秒 〜 ${sec(add.start + add.len)} 秒 (曲の長さ ${sec(dur)} 秒)。音量は、追加するときに自動でそろえます。`;
    drawWave();
  }
  function measText(info) {
    if (!Number.isFinite(info.before)) return '音が入っていないようです。ほかの所を選んでください。';
    let s = `音量: ${info.before.toFixed(1)} LUFS → ${info.after.toFixed(1)} LUFS (${info.gainDb >= 0 ? '+' : ''}${info.gainDb.toFixed(1)} dB)。フェード: 始まり 0.02 秒・終わり 1 秒。`;
    if (info.limited) s += ' 元の音が小さく、-20 LUFS まで上げると音が割れるので、割れない大きさで止めました。';
    return s;
  }
  function bindAdd() {
    const okAudio = (f) => /^audio\//.test(f.type) || /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|webm)$/i.test(f.name);
    const setCover = (b) => {
      add.img = b || null; if (add.imgUrl) URL.revokeObjectURL(add.imgUrl); add.imgUrl = b ? URL.createObjectURL(b) : '';
      $('maCovIn').innerHTML = b ? `<img src="${add.imgUrl}" alt=""><em>画像を変える</em>` : '<i class="ti ti-photo-plus"></i><em>画像を付ける</em>';
    };
    const next = () => {
      const f = queue.shift(); if (!f) return;
      loading(true);
      const left = queue.length;
      f.arrayBuffer().then((ab) => { const tg = readTags(ab); return decode(f).then((buf) => ({ buf, tg })); }).then(({ buf, tg }) => {
        if (buf.duration < LEN_MIN) throw new Error(`曲が短すぎます (${LEN_MIN} 秒以上)`);
        const len = Math.min(LEN_DEF, buf.duration), hot = hotSpots(buf, len);
        add = { file: f, buf, start: 0, len, peaks: null, hot, img: null, imgUrl: '' };
        $('maDrop').classList.add('hidden'); $('maEdit').classList.remove('hidden');
        $('maFileName').textContent = f.name + (left ? `　(あと ${left} 曲)` : '');
        // 曲名・アーティスト: ファイルの中の情報 → 無ければファイル名 (「アーティスト - 曲名」)
        const base = f.name.replace(/\.[^.]+$/, '').replace(/^\d{1,3}[.\s_-]+(?=\S)/, ''), m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(base);
        $('maName').value = (tg.title || (m ? m[2] : base)).slice(0, 40);
        $('maArtist').value = (tg.artist || (m && !tg.title ? m[1] : '')).slice(0, 40);
        $('maWork').value = '';
        $('maAlb').classList.toggle('hidden', !tg.album);
        if (tg.album) { $('maAlb').innerHTML = `アルバム: ${esc(tg.album)}　<button type="button" class="ma-artbtn" id="maAlbUse">作品名に入れる</button>`; $('maAlbUse').onclick = () => { $('maWork').value = tg.album.slice(0, 40); }; }
        setCover(tg.pic);
        $('maHot').innerHTML = '<span>おすすめの所</span>' + hot.map((t, i) => `<button type="button" class="btn sm" data-hot="${t}">${i + 1}　${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}</button>`).join('');
        setSel(hot[0], len);
      }).catch((e) => { toast(f.name + ' を読み込めませんでした: ' + (e && e.message ? e.message : 'この形式はブラウザで開けません')); add = null; if (queue.length) next(); else { $('maDrop').classList.remove('hidden'); $('maEdit').classList.add('hidden'); } }).finally(() => loading(false));
    };
    next2 = next;
    const pick = (files) => {
      const a = Array.from(files || []), ok = a.filter((f) => okAudio(f) && f.size <= 200 * 1048576);
      if (a.length && !ok.length) { toast('音のファイル (200MB まで) を選んでください'); return; }
      if (ok.length < a.length) toast(`${a.length - ok.length} 個は音のファイルではないので外しました`);
      queue = queue.concat(ok); if (!add) next();
    };
    $('maFile').onchange = (e) => pick(e.target.files);
    const dz = $('maDrop');
    dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); };
    dz.ondragleave = () => dz.classList.remove('over');
    dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('over'); pick(e.dataTransfer.files); };
    // 追加の画面に画像を落とすとジャケット、音を落とすと次の曲
    const ed = $('maEdit');
    ed.ondragover = (e) => e.preventDefault();
    ed.ondrop = (e) => { e.preventDefault(); const f = Array.from(e.dataTransfer.files || []); const im = f.find((x) => /^image\//.test(x.type)); if (im) setCover(im); const au = f.filter(okAudio); if (au.length) { pick(au); toast(`このあとに ${au.length} 曲追加します`); } };
    $('maImg').onchange = (e) => { const f = e.target.files && e.target.files[0]; if (!f) return; if (!/^image\//.test(f.type)) { toast('画像ファイルを選んでください'); return; } setCover(f); };
    $('maHot').onclick = (e) => { const b = e.target.closest('[data-hot]'); if (b && add) { stop(); setSel(Number(b.dataset.hot), add.len); $('maPlay').click(); } };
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
    $('maCancel').onclick = () => { stop(); add = null; if (queue.length && !confirm(`残りの ${queue.length} 曲もやめますか？\n「キャンセル」で、次の曲に進みます。`)) { next(); return; } queue = []; render(el); };
    $('maGo').onclick = () => {
      if (!add) return;
      const name = $('maName').value.trim(), artist = $('maArtist').value.trim(), work = $('maWork').value.trim(), price = Number($('maPrice').value);
      const img = add.img;
      if (!name) { toast('曲名を入れてください'); $('maName').focus(); return; }
      if (!Number.isInteger(price) || price < 0 || price > 1000000) { toast('値段は 0〜1,000,000 の整数にしてください'); return; }
      stop(); loading(true);
      let info;
      Promise.all([loadLame(), makeClip(add.buf, add.start, add.len)]).then(([, c]) => {
        info = c.info; $('maMeas').textContent = measText(info);
        if (!Number.isFinite(info.before)) throw new Error('音が入っていないところです');
        toast('mp3 にして上げています');
        const mp3 = new File([encodeMp3(c.chs)], 'mvp.mp3', { type: 'audio/mpeg' });
        return Promise.all([uploadMedia(mp3), img ? squarePng(img).then(uploadMedia) : Promise.resolve('')]);
      }).then(([audio, image]) => fn('mvpAdminSave', Object.assign({ create: true, audio, name, artist, work, price }, image ? { image } : {})))
        .then(() => {
          lastPrice = price; add = null;
          return render(el, true).then(() => { if (queue.length) { toast(`「${name}」を追加しました。次の曲です`); next2(); } else toast(`「${name}」を追加しました。「ワークショップを更新」を押すとゲームで使えます`); });
        })
        .catch((e) => toast('追加できませんでした: ' + e.message)).finally(() => loading(false));
    };
    if (!window.__maResize) { window.__maResize = true; window.addEventListener('resize', drawWave); }
  }

  document.addEventListener('pvvol', () => { if (player && player.gn) player.gn.gain.value = pvGain(); });
  window.MvpAdmin = { render, stop };
})();
