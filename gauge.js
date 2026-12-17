/*
 * zaiko-chan の画面 ── ロール詳細の残量のゲージ（部品 <fabric-roll-gauge>）。
 * 計画 zc-2026-12-uilook の U5 で、ユーザーが渡したモック docs/design/mock-gauge-20261217/fabric-roll-gauge.html
 * （採用デザイン）を写した。見た目の基準 docs/design/uilook-acceptance-20261216.md の M-64・E-22。
 * ブラウザでは部品として登録し、手元の試験（node:test）では形の計算だけを module.exports で使う。
 *
 * 処理の説明（日本語）:
 *  - 左端に反物（茶色の紙管に巻いた青い布）を置き、残量の割合だけ青い布を右へ伸ばす。布の先にハサミのつまみを置く。
 *    つまみより右の点線の枠は、入荷時からの減り（使用と廃棄の合計）。広ければ「使用済み」と書く。
 *  - 反物の太さは、紙管を除いた断面積が残量に比例する半径（6.5 px 〜 23 px）。実際の径ではない。
 *  - 指やマウスで枠の中を押すと、その位置へ合わせる。つまみの近く（23 px 以内）を押したときは、押した所とつまみのずれを
 *    保ったまま動かす（つかんだときに値が飛ばない）。キーボードの左右・上下で 0.1 m、Home・End で 0 と入荷時長さ。
 *  - 値は画面の今の約束のまま（0.1 m を 1 とする整数の文字。上限 max は入荷時長さ、刻み step は 1）。
 *    値を変えたら input の知らせを出す（画面 app.js が受けて残量の下書きを変える）。画面が value に入れても知らせは出さない。
 *  - disabled の間は、押しても・キーを打っても動かない（保存の結果を待つ間など ── 今のゲージと同じ）。
 *  - 下の数の目盛り（#gauge-ticks）は画面が置く（M-61）。この部品は 5 % ごとの細い線だけを描く。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ZcGauge = api;
  if (typeof window !== 'undefined' && window.customElements && typeof HTMLElement !== 'undefined' && !window.customElements.get('fabric-roll-gauge')) {
    window.customElements.define('fabric-roll-gauge', api.defineClass(HTMLElement));
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // 形の定め（モックのまま。単位は px）
  var LEFT = 51;      // 布の左端（つまみの 0 の位置）
  var RIGHT = 19;     // 布の右端の余白（つまみの上限の位置 ＝ 幅 − 19）
  var GRAB = 23;      // つまみの近さ（これより近くを押すと、ずれを保って動かす）
  var R_CORE = 6.5;   // 紙管の半径
  var R_FULL = 23;    // 入荷時長さのときの反物の半径
  var USED_MIN = 77;  // 点線の枠がこれより広いときだけ「使用済み」と書く

  /** 値（0.1 m を 1）を整数にして 0〜上限に収める。数でなければ 0。 */
  function clampUnits(n, max) {
    var m = Math.max(0, Math.round(Number(max)) || 0);
    var v = Math.round(Number(n));
    if (!isFinite(v)) return 0;
    return Math.max(0, Math.min(m, v));
  }
  /** 幅 width の枠で、上限 max・値 v のときの形（布の先 x・反物の半径 r）。 */
  function geometry(width, max, v) {
    var m = Math.max(0, Math.round(Number(max)) || 0);
    var val = clampUnits(v, m);
    var p = m ? val / m : 0;
    var end = width - RIGHT;
    var x = LEFT + (end - LEFT) * p;
    var r = Math.sqrt(R_CORE * R_CORE + p * (R_FULL * R_FULL - R_CORE * R_CORE));
    return { p: p, end: end, x: x, r: r, ry: r * 0.39, used: !!m && end - x > USED_MIN };
  }
  /** 枠の左から px の所を押したときの値（offset: つまみとのずれ）。 */
  function unitsAt(px, width, max, offset) {
    var span = width - LEFT - RIGHT;
    if (!(span > 0)) return 0;
    return clampUnits((px - (offset || 0) - LEFT) / span * max, max);
  }
  /** 押し始めのずれ: つまみから GRAB 以内ならそのずれ、離れていれば 0（その位置へ合わせる）。 */
  function grabOffset(px, width, max, v) {
    if (!(max > 0)) return 0;
    var d = px - geometry(width, max, v).x;
    return Math.abs(d) < GRAB ? d : 0;
  }
  /** キーで変えた先（0.1 m ずつ。Home・End は端）。動かないキーは null。 */
  function keyTarget(key, v, max) {
    var t = { Home: 0, End: max, ArrowLeft: v - 1, ArrowDown: v - 1, ArrowRight: v + 1, ArrowUp: v + 1 };
    return Object.prototype.hasOwnProperty.call(t, key) ? clampUnits(t[key], max) : null;
  }

  // 描く絵（モックの SVG をそのまま写した。数の単位だけ 0.1 m に合わせた）
  var DEFS = '<defs>' +
    '<linearGradient id="roll"><stop stop-color="#0d3674"/><stop offset=".12" stop-color="#1a55a3"/><stop offset=".33" stop-color="#4e91df"/><stop offset=".45" stop-color="#6fa8ec"/><stop offset=".65" stop-color="#3379ce"/><stop offset=".88" stop-color="#164b98"/><stop offset="1" stop-color="#0d3473"/></linearGradient>' +
    '<linearGradient id="paper"><stop stop-color="#80512e"/><stop offset=".25" stop-color="#c49a66"/><stop offset=".48" stop-color="#e3bf8d"/><stop offset=".8" stop-color="#b78750"/><stop offset="1" stop-color="#82502d"/></linearGradient>' +
    '<linearGradient id="cloth" x2="0" y2="1"><stop stop-color="#397fd4"/><stop offset=".1" stop-color="#468bde"/><stop offset=".45" stop-color="#3275ca"/><stop offset=".83" stop-color="#2665b8"/><stop offset="1" stop-color="#1a54a4"/></linearGradient>' +
    '<linearGradient id="shade"><stop stop-color="#062b63" stop-opacity=".55"/><stop offset="1" stop-color="#062b63" stop-opacity="0"/></linearGradient>' +
    '<pattern id="weave" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 0H3M0 0V3" stroke="white" stroke-width=".6" opacity=".24"/><path d="M0 3L3 0" stroke="#0c3268" stroke-width=".5" opacity=".23"/></pattern>' +
    '<filter id="shadow" x="-60%" y="-60%" width="220%" height="240%"><feDropShadow dx="0" dy="2.3" stdDeviation="2" flood-color="#102f5e" flood-opacity=".22"/></filter>' +
    '</defs>';
  function svgOf(width, max, v) {
    var g = geometry(width, max, v), x = g.x, end = g.end, r = g.r, ry = g.ry;
    var s = DEFS + '<rect x="' + LEFT + '" y="34" width="' + (end - LEFT) + '" height="46" rx="3" fill="#f3f6fa" stroke="#c2cfde" stroke-dasharray="4 4" stroke-width="1.2"/>';
    if (g.used) s += '<text x="' + ((x + end) / 2) + '" y="61" text-anchor="middle" font-size="11" fill="#899cb4" letter-spacing="1">使用済み</text>';
    if (g.p > 0) {
      s += '<g id="remaining"><rect x="26" y="34" width="' + (x - 26) + '" height="46" fill="url(#cloth)"/>' +
        '<rect x="26" y="34" width="' + (x - 26) + '" height="46" fill="url(#weave)"/>' +
        '<path d="M26 38H' + x + 'M26 76H' + x + '" stroke="#c1e0ff" stroke-dasharray="3 2" stroke-width=".9" opacity=".75"/>' +
        '<rect x="' + (23 + r) + '" y="34" width="' + Math.max(0, Math.min(15, x - 23 - r)) + '" height="46" fill="url(#shade)"/></g>';
    }
    s += '<g filter="url(#shadow)"><path d="M18.5 20V94Q25 99 31.5 94V20Z" fill="url(#paper)"/>';
    if (g.p > 0) {
      var body = 'M' + (25 - r) + ' 25V88A' + r + ' ' + ry + ' 0 0 0 ' + (25 + r) + ' 88V25Z';
      s += '<path d="' + body + '" fill="url(#roll)"/><path d="' + body + '" fill="url(#weave)"/>' +
        '<ellipse id="spool" cx="25" cy="25" rx="' + r + '" ry="' + ry + '" fill="#184a93" stroke="#103c7c" stroke-width=".8"/>';
      for (var k = r - 1.4; k > 6.7; k -= 1.65) s += '<ellipse cx="25" cy="25" rx="' + k + '" ry="' + (k * 0.39) + '" fill="none" stroke="#80afe9" stroke-width=".72" opacity=".78"/>';
      s += '<path d="M18.5 20V25Q25 30 31.5 25V20Z" fill="url(#paper)"/>';
    } else {
      for (var j = 25; j < 85; j += 17) s += '<path d="M18.7 ' + j + 'l12.6 8" stroke="#946638" opacity=".48" stroke-width=".75"/>';
    }
    s += '<ellipse cx="25" cy="20" rx="6.5" ry="2.7" fill="#dfbc89"/><ellipse cx="25" cy="20" rx="4.5" ry="1.75" fill="#604020"/></g>';
    for (var i = 0; i <= 20; i++) s += '<path d="M' + (LEFT + (end - LEFT) * i / 20) + ' 109v' + (i % 5 ? 4 : 8) + '" stroke="' + (i % 5 ? '#d2dce8' : '#8398b1') + '" stroke-width="' + (i % 5 ? 1 : 1.3) + '"/>';
    s += '<g transform="translate(' + x + ' 0)">' +
      '<path d="M0 28V94" stroke="white" stroke-width="3"/><path d="M0 28V94" stroke="#1a55ac" stroke-width="1.5" stroke-dasharray="3 3"/>' +
      '<path d="M-4 95h8l-4 6Z" fill="#1859ba"/>' +
      '<g class="handle" transform="translate(0 56)" filter="url(#shadow)">' +
      '<rect x="-17" y="-23" width="34" height="46" rx="12" fill="white" stroke="#a8c3e8" stroke-width="1.2"/>' +
      '<g fill="none" stroke="#1859ba" stroke-linecap="round" stroke-width="2"><circle cx="-5.6" cy="7" r="3.5"/><circle cx="5.6" cy="7" r="3.5"/><path d="M-3 4.5L8-10M3 4.5L-8-10"/></g>' +
      '<circle cy=".5" r="1.5" fill="white" stroke="#1859ba"/><path d="M-5 16H5M-5-16H5" stroke="#c0cfe3" stroke-width="1.5" stroke-linecap="round"/></g></g>';
    return s;
  }

  var STYLE = ':host{display:block;min-width:0}' +
    '.track{height:119px;position:relative;touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab}' +
    '.track:active{cursor:grabbing}' +
    '.track:focus-visible{outline:2px solid #9ec4f9;border-radius:12px}' +
    ':host([disabled]) .track{cursor:default;opacity:.55}' +
    'svg{width:100%;height:100%;display:block;pointer-events:none;overflow:visible}';

  /** 部品の型を作る（Base はブラウザの HTMLElement。試験では作らない）。 */
  function defineClass(Base) {
    class FabricRollGauge extends Base {
      static get observedAttributes() { return ['max', 'value', 'disabled', 'aria-label']; }
      constructor() {
        super();
        var sr = this.attachShadow({ mode: 'open' });
        sr.innerHTML = '<style>' + STYLE + '</style><div class="track" tabindex="0" role="slider" aria-valuemin="0"><svg aria-hidden="true"></svg></div>';
        this.track = sr.querySelector('.track');
        this.svg = sr.querySelector('svg');
        this.pointerId = null;
        this.offset = 0;
        this.drawn = '';
        var self = this, t = this.track;
        var pos = function (e) { return e.clientX - t.getBoundingClientRect().left; };
        var move = function (e) { if (e.pointerId === self.pointerId && !self.disabled) self.edit(unitsAt(pos(e), t.clientWidth, self.maxUnits, self.offset)); };
        t.addEventListener('pointerdown', function (e) {
          if (!e.isPrimary || e.button !== 0 || !self.maxUnits || self.disabled) return;
          if (t.setPointerCapture) t.setPointerCapture(e.pointerId);
          self.pointerId = e.pointerId;
          self.offset = grabOffset(pos(e), t.clientWidth, self.maxUnits, self.valueUnits);
          move(e);
        });
        t.addEventListener('pointermove', move);
        var up = function (e) { if (self.pointerId === e.pointerId) self.pointerId = null; };
        t.addEventListener('pointerup', up);
        t.addEventListener('pointercancel', up);
        t.addEventListener('lostpointercapture', up);
        t.addEventListener('keydown', function (e) {
          if (self.disabled) return;
          var n = keyTarget(e.key, self.valueUnits, self.maxUnits);
          if (n === null) return;
          e.preventDefault();
          self.edit(n);
        });
        if (typeof ResizeObserver === 'function') this.resize = new ResizeObserver(function () { self.draw(); });
        else { this.onWinResize = function () { self.draw(); }; }
      }
      connectedCallback() {
        if (this.resize) this.resize.observe(this.track); else window.addEventListener('resize', this.onWinResize);
        this.draw();
      }
      disconnectedCallback() {
        if (this.resize) this.resize.disconnect(); else window.removeEventListener('resize', this.onWinResize);
      }
      attributeChangedCallback(name) {
        if (name === 'disabled' && this.disabled) this.release(); // つかんでいる途中で押せなくなった: 追跡をやめる（あとで押せるようになっても、押し直すまで動かさない）
        if (this.isConnected) this.draw();
      }
      release() {
        var id = this.pointerId;
        if (id === null) return;
        this.pointerId = null;
        try { if (this.track.hasPointerCapture && this.track.hasPointerCapture(id)) this.track.releasePointerCapture(id); } catch (e) { /* もう離れている */ }
      }
      // 今の入力（type=range）と同じ約束: 値・上限・刻みは文字、押せないは真偽
      get maxUnits() { return Math.max(0, Math.round(Number(this.getAttribute('max'))) || 0); }
      get valueUnits() { return clampUnits(this.getAttribute('value'), this.maxUnits); }
      get max() { return String(this.maxUnits); }
      set max(n) { this.setAttribute('max', String(n)); }
      get value() { return String(this.valueUnits); }
      set value(n) { if (String(n) !== this.getAttribute('value')) this.setAttribute('value', String(n)); }
      get min() { return '0'; }
      get step() { return '1'; }
      get disabled() { return this.hasAttribute('disabled'); }
      set disabled(b) { if (b) this.setAttribute('disabled', ''); else this.removeAttribute('disabled'); }
      edit(n) {
        var v = clampUnits(n, this.maxUnits);
        if (v === this.valueUnits && this.getAttribute('value') !== null) return;
        this.setAttribute('value', String(v));
        this.dispatchEvent(new Event('input', { bubbles: true }));
      }
      draw() {
        var t = this.track, w = t.clientWidth, max = this.maxUnits, v = this.valueUnits;
        t.setAttribute('aria-label', this.getAttribute('aria-label') || '残量のゲージ');
        t.setAttribute('aria-valuemax', String(max / 10));
        t.setAttribute('aria-valuenow', String(v / 10));
        t.setAttribute('aria-valuetext', (v / 10).toFixed(1) + ' メートル');
        t.setAttribute('aria-disabled', String(!max || this.disabled));
        t.tabIndex = this.disabled ? -1 : 0;
        if (w < 100) return;
        var key = w + '/' + max + '/' + v;
        if (key === this.drawn) return;
        this.drawn = key;
        this.svg.innerHTML = svgOf(w, max, v);
      }
    }
    return FabricRollGauge;
  }

  return { LEFT: LEFT, RIGHT: RIGHT, GRAB: GRAB, R_CORE: R_CORE, R_FULL: R_FULL, USED_MIN: USED_MIN,
    clampUnits: clampUnits, geometry: geometry, unitsAt: unitsAt, grabOffset: grabOffset, keyTarget: keyTarget, svgOf: svgOf, defineClass: defineClass };
});
