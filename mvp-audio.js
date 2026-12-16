// ZE GUIDE: MVP の曲の音の処理 (管理人のページだけが読み込む)
// - ITU-R BS.1770-4 (EBU R128) の積分ラウドネス (LUFS) を測る: K 特性のフィルター + 400ms のブロック + ゲート
// - 切り出し → フェード (始まり 0.02 秒・終わり 1 秒) → -20 LUFS になるように音量をそろえる
// - ピークが -1 dBFS を超えるときは、割れないように少し小さくする (そのときは結果の LUFS を返す)
(function (root) {
  'use strict';
  const TARGET_LUFS = -20;
  const PEAK_MAX = Math.pow(10, -1 / 20);   // -1 dBFS
  const FADE_IN = 0.02, FADE_OUT = 1.0;

  // RBJ のバイカッド (pyloudnorm と同じ作り方。どのサンプリング周波数でも使える)
  function biquad(type, fs, fc, G, Q) {
    const A = Math.pow(10, G / 40), w0 = 2 * Math.PI * fc / fs, cw = Math.cos(w0), al = Math.sin(w0) / (2 * Q);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'shelf') {
      const sa = 2 * Math.sqrt(A) * al;
      b0 = A * ((A + 1) + (A - 1) * cw + sa); b1 = -2 * A * ((A - 1) + (A + 1) * cw); b2 = A * ((A + 1) + (A - 1) * cw - sa);
      a0 = (A + 1) - (A - 1) * cw + sa; a1 = 2 * ((A - 1) - (A + 1) * cw); a2 = (A + 1) - (A - 1) * cw - sa;
    } else {
      b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = (1 + cw) / 2;
      a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al;
    }
    return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  }
  function filt(x, c) {
    const [b0, b1, b2, a1, a2] = c, y = new Float64Array(x.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) {
      const v = x[i], o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      y[i] = o; x2 = x1; x1 = v; y2 = y1; y1 = o;
    }
    return y;
  }

  /** chs: チャンネルごとの Float32Array (L, R)。返り値: LUFS (無音なら -Infinity) */
  function loudness(chs, fs) {
    const shelf = biquad('shelf', fs, 1500, 4, 1 / Math.SQRT2), hp = biquad('hp', fs, 38, 0, 0.5);
    const k = chs.map((x) => filt(filt(x, shelf), hp));
    const n = k[0].length, blk = Math.round(0.4 * fs), step = Math.round(0.1 * fs);
    if (n < blk) return -Infinity;
    // 2 乗の累積和で、ブロックごとの平均を速く出す
    const cs = k.map((y) => { const c = new Float64Array(n + 1); for (let i = 0; i < n; i++) c[i + 1] = c[i] + y[i] * y[i]; return c; });
    const z = [];
    for (let s = 0; s + blk <= n; s += step) z.push(cs.map((c) => (c[s + blk] - c[s]) / blk));
    const lk = (zz) => -0.691 + 10 * Math.log10(zz.reduce((a, b) => a + b, 0));
    const abs = z.filter((zz) => lk(zz) > -70);
    if (!abs.length) return -Infinity;
    const mean = (arr) => arr[0].map((_, c) => arr.reduce((a, zz) => a + zz[c], 0) / arr.length);
    const rel = lk(mean(abs)) - 10;
    const gated = abs.filter((zz) => lk(zz) > rel);
    return lk(mean(gated.length ? gated : abs));
  }

  function peak(chs) { let p = 0; for (const x of chs) for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > p) p = v; } return p; }

  /** フェードを付けて、-20 LUFS にそろえる (chs をそのまま書き換える)。返り値: { before, after, gainDb, limited } */
  function finish(chs, fs) {
    const n = chs[0].length, fi = Math.min(n, Math.round(FADE_IN * fs)), fo = Math.min(n, Math.round(FADE_OUT * fs));
    for (const x of chs) {
      for (let i = 0; i < fi; i++) x[i] *= i / fi;
      for (let i = 0; i < fo; i++) x[n - 1 - i] *= i / fo;
    }
    const before = loudness(chs, fs);
    if (!Number.isFinite(before)) return { before, after: before, gainDb: 0, limited: false };
    let gain = Math.pow(10, (TARGET_LUFS - before) / 20), limited = false;
    const pk = peak(chs);
    if (pk * gain > PEAK_MAX) { gain = PEAK_MAX / pk; limited = true; }
    for (const x of chs) for (let i = 0; i < n; i++) x[i] *= gain;
    return { before, after: before + 20 * Math.log10(gain), gainDb: 20 * Math.log10(gain), limited };
  }

  const api = { TARGET_LUFS, FADE_IN, FADE_OUT, loudness, finish, peak };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MvpAudio = api;
})(typeof window !== 'undefined' ? window : globalThis);
