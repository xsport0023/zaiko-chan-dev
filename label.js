/*
 * zaiko-chan の画面 ── QR とラベルの部品（DOM に触らない部分と、図形・画像の組み立て）。
 * 計画 zc-2026-12-s5・段 5 の補遺 docs/design/initial-design-v1-addendum-s5.md 第7版 §2.2・§3・§6・§7・§8、
 * 受け入れの基準 docs/design/s5-acceptance-20261218.md 第7版（AC-QR-U-*）。
 * ブラウザでは window.ZcLabel、手元の試験（node:test）では module.exports で使う。
 *
 * 処理の説明（日本語）:
 *  - QR の中身（設定の置き場 ＋ 版・生地 ID・ロール ID）を組み、読んだ中身がちょうどその形かを確かめる。
 *  - ロール番号を揃える（全角・小文字・ハイフンに見える字）。受け口（21_label.gs）と同じ決まり。
 *  - A4・6 面の用紙の面の位置と、選んだロールを面へ割り当てる順・使う枚数。
 *  - 1 面の中身: 左に QR（白い縁つき）、右に生地名・カラー・ロール番号・メーカー（生地の種類）・生地幅・内表か外表か。長ければ 2 行まで折り返して「…」。
 *    同じ計算を、印刷・画面の表示・PNG の 3 つで使う（見た目が分かれない）。
 *  - 印刷の一覧の返事の形の確かめと、選びを新しい一覧に照らす計算。
 *  ★ 用紙の寸法はここの SHEET・BOX だけに置く（刷って合わなければ、ここを直す ── 補遺 §7.2）。長さはどれも mm。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ZcLabel = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var QR_VERSION = 1;
  var MARK_MAX = 30;      // 1 回に印を付けられる本数（受け口の 21_label.gs と同じ）
  var LABEL_MAX = 32;     // 番号の文字数の上限（揃える前）
  var LABEL_FORM = /^[A-Z](0[1-9]|[1-9][0-9]|[1-9][0-9]{2})-[0-9]{3,}$/;
  var FABRIC_ID_FORM = /^[0-9A-HJKMNP-TV-Z]{6}$/; // 使う 32 文字（数字と、I・L・O・U を除く英大文字）
  var ROLL_ID_FORM = /^[0-9A-HJKMNP-TV-Z]{8}$/;

  // 用紙（測った値 ── 計画書 §0.4・補遺 §7.1・§7.2）
  var SHEET = { width: 210, height: 297, faceWidth: 94, faceHeight: 91, left: 7, top: 9, stepX: 96, stepY: 93, perSheet: 6 };
  // 面の中で刷ってよい箱（補遺 §7.3）
  var BOX = { left: 4, right: 90, top: 4, bottom: 84 };
  var QR_SYMBOL = 25;     // 升目の幅と高さ
  var QR_QUIET = 4;       // 白い縁（升の数）
  var TEXT_LEFT = 37;
  // 面の右の行（上から）。大きさは mm。name: 項目の名前。空の項目は「名前: 登録なし」と刷る（補遺 第10版 §7.3）。gap: 上の行との空き
  var LINES = [
    { key: 'fabricName', size: 5.2, bold: true, max: 2, gap: 0 },
    { key: 'color', name: 'カラー', bare: true, size: 4.6, bold: false, max: 2, gap: 2.4 }, // bare: 値が在るときは名前を付けない
    { key: 'rollLabel', size: 10, bold: true, max: 1, gap: 2.4 },
    { key: 'fabricType', name: 'メーカー', size: 4.2, bold: false, max: 2, gap: 2.4 },
    { key: 'widthUnits', name: '生地幅', size: 4.2, bold: false, max: 1, gap: 0.8 },
    { key: 'faceSide', size: 4.2, bold: false, max: 1, gap: 1.4 }, // 2 つの言葉を並べ、当てはまる方を丸で囲む
  ];
  var NONE = '登録なし';
  var FACES = ['内表', '外表'];
  // 点数管理の商品の面（商品の ID を持つ項目）
  var ITEM_LINES = [
    { key: 'itemName', size: 7, bold: true, max: 4, gap: 0 },
    { key: 'group', size: 4.6, bold: false, max: 2, gap: 2.4 },
  ];
  var RING = { padX: 1.2, up: 1.05, down: 0.32, line: 0.4, gap: 2.2 }; // 丸: 左右の空き・文字の下の線から上と下（文字の大きさの倍）・線の太さ・言葉の間の空き
  var LINE_HEIGHT = 1.25;
  var FONT = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic UI","Yu Gothic","Meiryo","Noto Sans JP",sans-serif';

  var TEXT = {
    unconfirmed: '確認できませんでした。もう一度お試しください。',
    unsupported: '対応しない QR です。',
    mismatch: 'QR の生地とロールが合いません。',
    deleted: '削除済みのロールです。',
    notFound: '見つかりません。',
    badLabel: '番号の形が違います（例 A01-001）',
    noCamera: 'カメラを使えません。ロール番号で開けます。',
    noEpoch: '結果の分からない操作があるため、いまは印刷済みにできません。片づいたあとで読み直してください',
    notReread: '読み直せていません。「読み直す」を押してください',
    waiting: '結果を待つ操作があります。決まるまで、印刷と印は使えません',
    noQr: 'いまは QR を出せません。ロール詳細で確かめてください',
    printNoSign: '印刷の画面が開かなかったときは、下の「刷れなかった」を押し、PC から印刷してください。iPhone は、iOS を 27.3 以上に更新すると開くことがあります',
    cannotMake: 'QR を作れません。管理者に知らせてください',
  };

  /**
   * 照合・番号の「削除済み」の文（段 6 の補遺 第1部 §7.1）。受け口が添えた番号と削除した日（日本時間の日）を出す。番号が無ければ日付だけ、日付が読めなければ番号だけ、どちらも無ければ今の文。
   */
  function deletedText(d) {
    var parts = [];
    if (d && typeof d.rollLabel === 'string' && d.rollLabel !== '') parts.push(d.rollLabel);
    var m = d && typeof d.deletedAt === 'string' ? /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}\.\d{3}\+09:00$/.exec(d.deletedAt) : null;
    if (m) parts.push(m[1] + '年' + Number(m[2]) + '月' + Number(m[3]) + '日に削除');
    return parts.length === 0 ? TEXT.deleted : TEXT.deleted.replace(/。$/, '') + '（' + parts.join('・') + '）';
  }

  // ---- QR の中身 ----

  function pageUrlOk(u) { return typeof u === 'string' && /^https?:\/\/[^?#\s]+$/.test(u); }
  function idsOk(fabricId, rollId) { return typeof fabricId === 'string' && typeof rollId === 'string' && FABRIC_ID_FORM.test(fabricId) && ROLL_ID_FORM.test(rollId); }
  /** QR の中身。置き場の設定が無い・ID の形が違うときは null（刷らない） */
  function qrContent(pageUrl, fabricId, rollId) {
    if (!pageUrlOk(pageUrl) || !idsOk(fabricId, rollId)) return null;
    return pageUrl + '?v=' + QR_VERSION + '&fabric_id=' + fabricId + '&roll_id=' + rollId;
  }
  function pairsOf(query) {
    return query.split('&').filter(function (x) { return x !== ''; }).map(function (x) { var i = x.indexOf('='); return i < 0 ? [x, ''] : [x.slice(0, i), x.slice(i + 1)]; });
  }
  // 3 つの値（どれも 1 つずつ・v が 1・ID の形）。違えば null
  function idsOf(pairs) {
    var o = {};
    for (var i = 0; i < pairs.length; i++) {
      var k = pairs[i][0];
      if (k !== 'v' && k !== 'fabric_id' && k !== 'roll_id') return null;
      if (Object.prototype.hasOwnProperty.call(o, k)) return null;
      o[k] = pairs[i][1];
    }
    return o.v === String(QR_VERSION) && idsOk(o.fabric_id, o.roll_id) ? { fabricId: o.fabric_id, rollId: o.roll_id } : null;
  }
  /** 読んだ QR の中身の確かめ（AC-QR-U-4）。置き場が設定と 1 字も違わず、ちょうど 3 つの値だけのときに ID を返す */
  function parseQr(text, pageUrl) {
    if (typeof text !== 'string' || !pageUrlOk(pageUrl)) return null;
    if (text.indexOf(pageUrl + '?') !== 0 || text.indexOf('#') >= 0) return null;
    var pairs = pairsOf(text.slice(pageUrl.length + 1));
    return pairs.length === 3 ? idsOf(pairs) : null;
  }
  // ---- 点数管理の商品の QR（計画 zc-2026-12-count ── count-spec §5）。生地の QR の形は変えない ----
  /** 商品の QR の中身。置き場の設定が無い・ID の形が違うときは null */
  function itemQrContent(pageUrl, itemId) { return pageUrlOk(pageUrl) && typeof itemId === 'string' && ROLL_ID_FORM.test(itemId) ? pageUrl + '?v=' + QR_VERSION + '&item_id=' + itemId : null; }
  // v と item_id のちょうど 2 つ（順は問わない）
  function itemIdOf(pairs) {
    var o = {};
    pairs.forEach(function (p) { o[p[0]] = p[1]; });
    return pairs.length === 2 && o.v === String(QR_VERSION) && typeof o.item_id === 'string' && ROLL_ID_FORM.test(o.item_id) ? o.item_id : null;
  }
  /** 読んだ QR が商品のものなら商品の ID、ほかは null */
  function parseItemQr(text, pageUrl) {
    if (typeof text !== 'string' || !pageUrlOk(pageUrl) || text.indexOf(pageUrl + '?') !== 0 || text.indexOf('#') >= 0) return null;
    return itemIdOf(pairsOf(text.slice(pageUrl.length + 1)));
  }
  /** 標準カメラから入った URL に item_id が在るか。{ found, itemId: 形が違えば null, search: QR の値を除いた検索の部分 } */
  function takeItemEntry(search) {
    var pairs = pairsOf(typeof search === 'string' ? search.replace(/^\?/, '') : '');
    if (!pairs.some(function (p) { return p[0] === 'item_id'; })) return { found: false, itemId: null, search: search };
    var ours = function (p) { return ['v', 'item_id', 'fabric_id', 'roll_id'].indexOf(p[0]) >= 0; };
    var rest = pairs.filter(function (p) { return !ours(p); }).map(function (p) { return p[0] + '=' + p[1]; }).join('&');
    return { found: true, itemId: itemIdOf(pairs.filter(ours)), search: rest === '' ? '' : '?' + rest };
  }
  /** 標準カメラから入ったときの URL（AC-QR-U-6）: 3 つの値を取り出し、3 つを除いた検索の部分を返す */
  function takeEntry(search) {
    var pairs = pairsOf(typeof search === 'string' ? search.replace(/^\?/, '') : '');
    var ours = function (p) { return p[0] === 'v' || p[0] === 'fabric_id' || p[0] === 'roll_id'; };
    var mine = pairs.filter(ours);
    if (mine.length === 0) return { found: false, ids: null, search: typeof search === 'string' ? search : '' };
    var rest = pairs.filter(function (p) { return !ours(p); }).map(function (p) { return p[0] + '=' + p[1]; }).join('&');
    return { found: true, ids: mine.length === 3 ? idsOf(mine) : null, search: rest === '' ? '' : '?' + rest };
  }

  // ---- ロール番号 ----

  /** 入れた番号を揃える（補遺 2.2）。番号の形でなければ null（送らない） */
  function rollLabelOf(v) {
    if (typeof v !== 'string' || v.length === 0 || v.length > LABEL_MAX) return null;
    var s = v.trim()
      .replace(/[\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/[\uFF0D\u2010\u2011\u2013\u2212\u30FC]/g, '-')
      .toUpperCase();
    return LABEL_FORM.test(s) ? s : null;
  }

  // ---- 用紙と面 ----

  /** 面 n（1〜6）の左上（用紙の左上から） */
  // iPhone・iPad の印刷は、紙の四辺に 12.7 mm の余白を足し（@page の余白 0 は効かない）、入りきらない幅は縮める。A4 の幅のまま渡すと約 88% に縮み、
  // 上の段は下へ、下の段は上へずれた（2026-12-22 ユーザーの実機の写真で測った ── 横 0.88・縦 0.87。184.6 ÷ 210 ＝ 0.879）。
  // そこで、余白の内側に入る大きさの紙（IOS_SHEET）にして縮みを避け、余白の分だけ左上へ寄せて置く。刷る黒い所はどれも余白の内側にある（QR の左端で 0.7 mm の余裕）
  // ★ 高さ: 270 では空白の 2 ページ目が出た（2026-12-22 実機。下の URL と日付の分、使える高さが計算より低いとみている）。前に 1 枚に収まった 261.0 より小さく、
  //   6 行がどれも一番長い名前で要る 260.5 より大きくする
  var IOS_SHEET = { inset: 12.7, width: 184, height: 260.8 };
  function isIos(nav) { return !!nav && (/iPhone|iPad|iPod/.test(nav.userAgent || '') || (/Mac/.test(nav.platform || '') && nav.maxTouchPoints > 1)); } // iPad は Mac と名乗る
  function facePos(n) { return { left: SHEET.left + SHEET.stepX * ((n - 1) % 2), top: SHEET.top + SHEET.stepY * Math.floor((n - 1) / 2) }; }
  var ALL_FACES = [1, 2, 3, 4, 5, 6];
  /** 使う枚数。faces: 1 枚目で刷る面の並び。1 つも選ばれていなければ 0 枚（刷れない） */
  function sheetCount(faces, n) { return n === 0 || faces.length === 0 ? 0 : 1 + Math.max(0, Math.ceil((n - faces.length) / SHEET.perSheet)); }
  /** 1 枚目は選んだ面（faces）へ番号の順に、2 枚目からは 6 面すべてに面 1 から詰める */
  function sheetsOf(faces, items) {
    var first = ALL_FACES.filter(function (f) { return faces.indexOf(f) >= 0; }), out = [];
    if (first.length === 0) return out;
    items.forEach(function (item, i) {
      var rest = i - first.length;
      var s = rest < 0 ? 0 : 1 + Math.floor(rest / SHEET.perSheet);
      if (!out[s]) out[s] = [];
      out[s].push({ face: rest < 0 ? first[i] : rest % SHEET.perSheet + 1, item: item });
    });
    return out;
  }

  // ---- 面の中 ----

  // 値の文字。数は文字に。空・空白だけは ''。改行などの続く空白は 1 つに
  function valueText(v) { return v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim(); }
  // 幅に入るところまで（1 字ずつ。2 つで 1 字の文字を割らない）
  function fit(chars, width, size, bold, measure, tail) {
    var n = 0;
    while (n < chars.length && measure(chars.slice(0, n + 1).join('') + tail, size, bold) <= width) n++;
    return n;
  }
  function wrap(text, width, size, bold, max, measure) {
    var rest = Array.from(text), out = [];
    while (rest.length > 0 && out.length < max) {
      var n = fit(rest, width, size, bold, measure, '');
      if (n < rest.length && out.length === max - 1) { out.push(rest.slice(0, fit(rest, width, size, bold, measure, '…')).join('') + '…'); return out; }
      if (n === 0) n = 1; // 1 字も入らない幅は無い（念のため ── 止まらなくならないように）
      out.push(rest.slice(0, n).join(''));
      rest = rest.slice(n);
      if (rest[0] === ' ') rest = rest.slice(1);
    }
    return out;
  }
  function widthValue(v) { return typeof v === 'number' && isFinite(v) ? (v / 10).toFixed(Math.floor(v) === v ? 1 : 2) + ' m' : valueText(v); } // 0.01 m きざみ（1.57 m は 15.7）
  // 1 行の文字。生地名と番号が空なら ''（行を出さない ── 受け口が、空のロールを出さない）
  function lineText(ln, item) {
    var t = ln.key === 'widthUnits' ? widthValue(item[ln.key]) : valueText(item[ln.key]);
    if (!ln.name) return t;
    if (t === '') return ln.name + ': ' + NONE;
    return ln.bare ? t : ln.name + ': ' + t;
  }
  // 内表・外表の行: 2 つの言葉を並べ、当てはまる方に丸（ring）。空なら丸を付けず、後ろに「登録なし」
  function faceWords(ln, item, y, measure) {
    var face = valueText(item[ln.key]), x = TEXT_LEFT + RING.padX + RING.line / 2, base = y + ln.size, out = [];
    FACES.forEach(function (word) {
      var w = measure(word, ln.size, ln.bold);
      var o = { key: ln.key, text: word, x: x, y: base, size: ln.size, bold: ln.bold };
      if (word === face) o.ring = { cx: x + w / 2, cy: base - (RING.up - RING.down) * ln.size / 2, rx: w / 2 + RING.padX, ry: (RING.up + RING.down) * ln.size / 2, line: RING.line };
      out.push(o);
      x += w + RING.padX * 2 + RING.gap;
    });
    if (FACES.indexOf(face) < 0) out.push({ key: ln.key, text: NONE, x: x, y: base, size: ln.size, bold: ln.bold });
    return out;
  }
  /** 面の右の文字 [{ key, text, x, y, size, bold, ring? }]（y は文字の下の線。ring は囲む丸）。measure(文字, 大きさ, 太字) は幅を返す */
  function layout(item, measure) {
    var width = BOX.right - TEXT_LEFT;
    var blocks = [];
    (item.itemId ? ITEM_LINES : LINES).forEach(function (ln) {
      if (ln.key === 'faceSide') { blocks.push({ ln: ln, size: ln.size, lines: [null] }); return; }
      var t = lineText(ln, item);
      if (t === '') return;
      var size = ln.size;
      if (ln.max === 1) while (size > 4 && measure(t, size, ln.bold) > width) size -= 0.5; // 番号は折り返さず、入る大きさまで小さくする
      blocks.push({ ln: ln, size: size, lines: wrap(t, width, size, ln.bold, ln.max, measure) });
    });
    var height = blocks.reduce(function (a, b, i) { return a + b.lines.length * b.size * LINE_HEIGHT + (i > 0 ? b.ln.gap : 0); }, 0);
    var y = Math.max(BOX.top, (BOX.top + BOX.bottom - height) / 2);
    var out = [];
    blocks.forEach(function (b, i) {
      if (i > 0) y += b.ln.gap;
      b.lines.forEach(function (t) {
        if (t === null) out = out.concat(faceWords(b.ln, item, y, measure));
        else out.push({ key: b.ln.key, text: t, x: TEXT_LEFT, y: y + b.size, size: b.size, bold: b.ln.bold });
        y += b.size * LINE_HEIGHT;
      });
    });
    return out;
  }
  /** QR の置き場（白い縁を含む箱）。n: 升の数 */
  function qrBox(n) {
    var pitch = QR_SYMBOL / n, size = pitch * (n + QR_QUIET * 2);
    return { left: BOX.left, top: (BOX.top + BOX.bottom - size) / 2, size: size, symbol: QR_SYMBOL, quiet: pitch * QR_QUIET, pitch: pitch };
  }
  /** QR の升（真が黒）。qrcode は写した部品 vendor/qrcode.js。誤り訂正 M・型番は自動 */
  function modulesOf(content, qrcode) {
    var q = qrcode(0, 'M');
    q.addData(content);
    q.make();
    var n = q.getModuleCount(), out = [];
    for (var r = 0; r < n; r++) { var row = []; for (var c = 0; c < n; c++) row.push(q.isDark(r, c)); out.push(row); }
    return out;
  }
  // 横に続く黒い升をまとめて { x, y, w }（白い縁の分だけずらす）
  function runsOf(modules) {
    var out = [];
    modules.forEach(function (row, y) {
      for (var x = 0; x < row.length; x++) {
        if (!row[x]) continue;
        var from = x;
        while (x + 1 < row.length && row[x + 1]) x++;
        out.push({ x: from + QR_QUIET, y: y + QR_QUIET, w: x - from + 1 });
      }
    });
    return out;
  }
  function qrPath(modules) { return runsOf(modules).map(function (r) { return 'M' + r.x + ' ' + r.y + 'h' + r.w + 'v1h-' + r.w + 'z'; }).join(''); }

  // 文字の幅を測る（画面の canvas。印刷と同じ書体で測る）
  function fontOf(size, bold) { return (bold ? '700 ' : '400 ') + size + 'px ' + FONT; }
  function measurer(doc) {
    var ctx = doc.createElement('canvas').getContext('2d');
    return function (t, size, bold) { ctx.font = fontOf(100, bold); return ctx.measureText(t).width * size / 100; };
  }
  /** 1 面の図形（SVG。座標は mm）。印刷と画面の表示に使う */
  function svgOf(doc, item, modules, measure) {
    var NS = 'http://www.w3.org/2000/svg';
    var make = function (tag, attrs) { var e = doc.createElementNS(NS, tag); Object.keys(attrs).forEach(function (k) { e.setAttribute(k, String(attrs[k])); }); return e; };
    var svg = make('svg', { viewBox: '0 0 ' + SHEET.faceWidth + ' ' + SHEET.faceHeight, role: 'img', 'aria-label': 'ラベル ' + valueText(item.itemId ? item.itemName : item.rollLabel) });
    var b = qrBox(modules.length);
    svg.appendChild(make('path', { d: qrPath(modules), fill: '#000', 'shape-rendering': 'crispEdges', transform: 'translate(' + b.left + ' ' + b.top + ') scale(' + b.pitch + ')' }));
    layout(item, measure).forEach(function (x) {
      var t = make('text', { x: x.x, y: x.y, 'font-size': x.size, 'font-weight': x.bold ? 700 : 400, 'font-family': FONT, fill: '#000' });
      t.textContent = x.text;
      svg.appendChild(t);
      if (x.ring) svg.appendChild(make('ellipse', { cx: x.ring.cx, cy: x.ring.cy, rx: x.ring.rx, ry: x.ring.ry, fill: 'none', stroke: '#000', 'stroke-width': x.ring.line }));
    });
    return svg;
  }
  /** 1 面の画像（canvas）。図形と同じ計算で描く。dots: 1 mm あたりの点の数 */
  function canvasOf(doc, item, modules, measure, dots) {
    var cv = doc.createElement('canvas');
    cv.width = SHEET.faceWidth * dots; cv.height = SHEET.faceHeight * dots;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#000';
    // 升の境目がぼけないよう、QR は 1 升を整数の点にそろえる（大きさは 25mm にいちばん近い値）
    var b = qrBox(modules.length), p = Math.max(1, Math.floor(b.pitch * dots));
    var total = p * (modules.length + QR_QUIET * 2);
    var left = Math.round(b.left * dots + (b.size * dots - total) / 2), top = Math.round(b.top * dots + (b.size * dots - total) / 2);
    runsOf(modules).forEach(function (r) { ctx.fillRect(left + r.x * p, top + r.y * p, r.w * p, p); });
    ctx.textBaseline = 'alphabetic';
    layout(item, measure).forEach(function (x) {
      ctx.font = fontOf(x.size * dots, x.bold);
      ctx.fillText(x.text, x.x * dots, x.y * dots);
      if (!x.ring) return;
      ctx.strokeStyle = '#000'; ctx.lineWidth = x.ring.line * dots;
      ctx.beginPath(); ctx.ellipse(x.ring.cx * dots, x.ring.cy * dots, x.ring.rx * dots, x.ring.ry * dots, 0, 0, Math.PI * 2); ctx.stroke();
    });
    return cv;
  }

  // ---- 印刷の一覧 ----

  function str(v) { return typeof v === 'string' && v !== ''; }
  function textOrEmpty(v) { return v === null || v === undefined || typeof v === 'string' || (typeof v === 'number' && isFinite(v)); }
  /** listLabelRolls の返事の形（補遺 2.3）。1 行でも欠けていれば使わない */
  function listValid(d) {
    if (!d || !Array.isArray(d.rolls)) return false;
    var seen = {};
    return d.rolls.every(function (x) {
      if (!x || typeof x !== 'object' || !str(x.rollId) || !str(x.fabricId) || !(str(x.rollLabel) || typeof x.rollLabel === 'number') || typeof x.labelPrintedAt !== 'string') return false;
      if (Object.prototype.hasOwnProperty.call(seen, 'k:' + x.rollId)) return false;
      seen['k:' + x.rollId] = true;
      // 刷る 3 つの値は、欄そのものが無い返事（前の版の受け口）を使わない ── 値が在るのに「登録なし」と刷らないため
      if (!['fabricType', 'widthUnits', 'faceSide'].every(function (k) { return x[k] !== undefined && textOrEmpty(x[k]); })) return false;
      return textOrEmpty(x.fabricName) && textOrEmpty(x.color) && textOrEmpty(x.supplier) && textOrEmpty(x.receivedDate);
    });
  }
  /** 印刷の日時（受け口は日本時間の ISO の形で返す）。前の年の印と見分けられるよう、年から出す */
  function printedText(v) { var m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(v); return m ? m[1] + ' ' + m[2] : v; }
  /** 選びを新しい一覧（絞り込みに掛ける前の全部）に照らす: 無い・選べない（日時を読めない）ロールだけを外す */
  function reconcile(ids, rolls) {
    var ok = {};
    rolls.forEach(function (x) { if (x.labelDateInvalid !== true) ok['k:' + x.rollId] = true; });
    var o = { keep: [], drop: [] };
    ids.forEach(function (id) { (ok['k:' + id] ? o.keep : o.drop).push(id); });
    return o;
  }

  return {
    TEXT: TEXT, MARK_MAX: MARK_MAX, SHEET: SHEET, BOX: BOX, QR_VERSION: QR_VERSION,
    deletedText: deletedText, qrContent: qrContent, parseQr: parseQr, takeEntry: takeEntry, itemQrContent: itemQrContent, parseItemQr: parseItemQr, takeItemEntry: takeItemEntry, rollLabelOf: rollLabelOf,
    IOS_SHEET: IOS_SHEET, isIos: isIos, ALL_FACES: ALL_FACES, facePos: facePos, sheetCount: sheetCount, sheetsOf: sheetsOf, layout: layout, qrBox: qrBox, modulesOf: modulesOf, qrPath: qrPath,
    measurer: measurer, svgOf: svgOf, canvasOf: canvasOf, listValid: listValid, reconcile: reconcile, printedText: printedText, valueText: valueText,
  };
});
