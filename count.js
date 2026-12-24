/*
 * zaiko-chan の画面 ── 点数管理（個数だけで管理する在庫 ── 計画 zc-2026-12-count）。
 * 決まりと基準は docs/design/count-spec-20261223.md（AC-CN-U-*・AC-CN-Q-*）。window.ZcCount.mount(つなぎ) を app.js が 1 回だけ呼ぶ。
 *
 * 処理の説明（日本語）:
 *  - 入り口・一覧・商品・登録／直す・印刷の 5 つの画面を、生地の画面の上に重ねる 1 つの層（#count-layer）の中に作る。生地の画面の状態には触れない。
 *  - 品種と商品の名前は受け口の返事から並べる。このファイルに品種や商品の名前を書かない。
 *  - 画面は開いたときに 1 回だけ組み、あとは sync が変わった所だけを書き直す（入力の途中で欄を作り直さない）。
 *  - 保存は 1 つずつ。結果が分からなければ、同じ操作番号で送り直す（受け口が 1 回だけ数える）。決まるまでほかの保存を止める。
 *  - 写真は生地と同じ仕様（3 枚まで・追加／差し替え／削除は全員・戻すは管理者）。縮める処理と読み取りの返事の確かめは、生地の部品を使う。
 *  - 通信・サインイン・印刷・名前の候補は app.js から受け取る（D の関数）。
 */
(function (root) {
  'use strict';

  var TYPES = [
    { type: 'receive', label: '入荷', sign: 1 },
    { type: 'use', label: '使用', sign: -1, who: '使用者' },
    { type: 'discard', label: '廃棄', sign: -1, who: '廃棄者' },
    { type: 'count', label: '数え直し', sign: 0 },
  ];
  var TYPE_NAMES = { register: '登録', edit: '登録内容を直す', receive: '入荷', use: '使用', discard: '廃棄', count: '数え直し', photo_add: '写真の追加', photo_replace: '写真の差し替え', photo_delete: '写真の削除', photo_restore: '写真を戻す' };
  var QTY_MAX = 9999, TOTAL_MAX = 99999, FACES_MAX = 60, PHOTO_MAX = 3, PHOTO_BATCH = 10;
  // 断られたと決まった答え（受け口の表 §3.1 の 2〜12 と、写真の §9。どれも「記録済みか」を見たあとの答え）
  var REFUSED = {
    FORBIDDEN_ROLE: 'この操作は管理者だけです',
    OPERATION_MISMATCH: 'この操作番号は別の内容で使われています。もう一度入力してください',
    STALE_OPERATION: '受け付けられませんでした。端末の時刻を確かめて、もう一度保存してください',
    NOT_FOUND: '商品が見つかりません',
    DATA_CONFLICT: '記録は確かめが必要です。管理者に連絡してください',
    VERSION_CONFLICT: 'ほかの人が先に変えました。いまの内容を確かめて、もう一度保存してください',
    RECOUNTED: '数え直しがありました。数え直した個数に含まれていないときだけ、もう一度入れてください',
    ITEM_INACTIVE: '「使わない」にした商品です',
    DUPLICATE_NAME: '同じ品種に、同じ名前の商品があります（使わない商品も含みます）',
    NO_CHANGE: '変わったところがありません',
    SHORT: 'いまの個数より多く減らすことはできません',
    TOO_MANY: '個数が上限（' + TOTAL_MAX + ' 個）を超えます',
    BAD_REQUEST: '受け付けられませんでした。ページを読み直してください',
    PHOTO_LIMIT: '写真は 3 枚までです。差し替えか削除をしてください',
    PHOTO_STALE: '写真が先に変わりました。いまの写真を確かめてください',
    PHOTO_EXPIRED: '戻せる期限を過ぎました',
    SWAP_REQUIRED: '出している写真が 3 枚です。入れ替える写真を選んでください',
    SWAP_NOT_NEEDED: '写真が先に変わりました。いまの写真を確かめてください',
    BAD_IMAGE: 'この画像は使えません',
    IMAGE_TOO_LARGE: '写真が大きすぎます',
    ID_RETRY_EXHAUSTED: 'もう一度送ってください',
  };
  var RECOUNT_AGAIN = '数えている間に、この商品の出し入れか数え直しが記録されました。実物をもう一度数えて入れてください';
  var COUNT_HINT = '「数え直し」を押してから実物を数えてください。数える間は、この商品の出し入れを止めてください';
  var UNKNOWN_TEXT = '結果を確かめられませんでした。「送り直す」を押してください（二重には数えません）';
  var STUCK_TEXT = '結果を確かめられませんでした。このページを閉じたり、入れ直したりしないでください（二重になることがあります）。持ち主に知らせ、直ったら「送り直す」を押してください';
  var PHOTO_AGAIN = ['ID_RETRY_EXHAUSTED', 'DATA_CONFLICT']; // 断られても、同じ写真をもう一度送れる答え（生地と同じ）

  var INFO = ['supplier', 'modelNo', 'size', 'keywords']; // 品種・商品名のほかの、文字の欄
  /** 仕入先・型番・サイズ・検索用ワードを 1 行に（空の欄は出さない） */
  function infoText(x) { return (x.supplier ? '・' + x.supplier : '') + (x.modelNo ? '・型番 ' + x.modelNo : '') + (x.size ? '・サイズ ' + x.size : '') + (x.keywords ? '・検索用 ' + x.keywords : ''); }
  /** 検索: 商品名・型番・仕入先・検索用ワードのどれかに含まれるか（全角半角・大文字小文字・空白の違いは同じと見る） */
  function matches(x, key) { return [x.name, x.modelNo, x.supplier, x.keywords].some(function (v) { return nameKey(v).indexOf(key) >= 0; }); }

  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function oneLine(v) { return String(v).trim(); }
  function textOk(v, max) { return v.length <= max && !/[\u0000-\u001f\u007f\u2028\u2029]/.test(v); }
  function nameKey(v) { return String(v).normalize('NFKC').toUpperCase().replace(/\s+/g, ''); }
  /** 入れた数（全角も読む）。整数の形でなければ null */
  function numberOf(v) { var s = String(v).normalize('NFKC').trim(); return /^[0-9]{1,6}$/.test(s) ? Number(s) : null; }
  function itemValid(x) {
    return !!x && typeof x === 'object' && typeof x.itemId === 'string' && typeof x.group === 'string' && typeof x.name === 'string' && INFO.every(function (k) { return typeof x[k] === 'string'; }) &&
      typeof x.active === 'boolean' && typeof x.rev === 'number' && typeof x.counts === 'number' && typeof x.moves === 'number' && (x.broken === true ? x.qty === null : typeof x.qty === 'number') &&
      Array.isArray(x.photos) && x.photos.every(function (p) { return !!p && typeof p.photoId === 'string' && typeof p.slot === 'number'; });
  }
  /** 品種の並び（登録の順）。[{ name, active: 使う商品の数, items: 商品の数 }] */
  function groupsOf(items) {
    var out = [], at = {};
    items.forEach(function (x) {
      var k = 'k:' + x.group;
      if (!has(at, k)) { at[k] = { name: x.group, active: 0, items: 0 }; out.push(at[k]); }
      at[k].items++;
      if (x.active) at[k].active++;
    });
    return out;
  }
  /** 保存できない理由（'' なら保存できる）。d: 入力、item: 商品 */
  function moveProblem(d, item, personOk) {
    var t = TYPES.filter(function (x) { return x.type === d.type; })[0];
    if (!t) return '入荷・使用・廃棄・数え直しのどれかを選んでください';
    var n = numberOf(d.qty);
    if (d.type === 'count') { if (n === null || n > TOTAL_MAX) return '数えた個数を 0〜' + TOTAL_MAX + ' の数字で入れてください'; }
    else if (n === null || n < 1 || n > QTY_MAX) return '個数を 1〜' + QTY_MAX + ' の数字で入れてください';
    else if (t.sign < 0 && n > item.qty) return REFUSED.SHORT;
    else if (t.sign > 0 && item.qty + n > TOTAL_MAX) return REFUSED.TOO_MANY;
    if (t.who && !personOk(d.person)) return t.who + 'の名前を入れてください';
    if (!textOk(oneLine(d.note), 200)) return 'メモは 200 字までです';
    return '';
  }
  function formProblem(f) {
    var g = oneLine(f.group), n = oneLine(f.name), s = oneLine(f.supplier);
    if (g === '') return '品種を入れてください';
    if (!textOk(g, 30)) return '品種は 30 字までです';
    if (n === '') return '商品名を入れてください';
    if (!textOk(n, 100)) return '商品名は 100 字までです';
    if (s === '') return '仕入先を入れてください';
    if (!textOk(s, 100)) return '仕入先は 100 字までです';
    if (!textOk(oneLine(f.modelNo), 100)) return '型番は 100 字までです';
    if (!textOk(oneLine(f.size), 100)) return 'サイズは 100 字までです';
    return textOk(oneLine(f.keywords), 200) ? '' : '検索用ワードは 200 字までです';
  }

  function mount(D) {
    var doc = D.document, layer = doc.getElementById('count-layer');
    var S; // 本人ごとの状態
    var syncNow = null; // いま出している画面の、変わった所を書き直す関数
    function fresh() { return { screen: null, open: false, suspended: false, group: null, itemId: null, items: null, epoch: undefined, badRows: 0, seq: 0, loading: false, note: null, pending: null, draft: null, form: null, hist: null, print: null, search: '', showOff: false, pics: {}, picQueue: [], picBusy: false }; }
    function freshDraft() { return { type: null, qty: '', person: '', note: '', seenMoves: null, seenCounts: null, pick: null, swap: null, kept: null, shrinking: false }; }
    S = fresh();

    // ---- 部品 ----
    function el(tag, attrs, kids) {
      var e = doc.createElement(tag);
      Object.keys(attrs || {}).forEach(function (k) {
        var v = attrs[k];
        if (k === 'text') e.textContent = v;
        else if (k === 'cls') e.className = v;
        else if (k === 'on') Object.keys(v).forEach(function (t) { e.addEventListener(t, v[t]); });
        else if (k === 'type' || k === 'value' || k === 'checked' || k === 'hidden' || k === 'disabled' || k === 'alt') e[k] = v;
        else e.setAttribute(k, v);
      });
      (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
      return e;
    }
    function btn(text, f, cls) { return el('button', { type: 'button', text: text, cls: cls || '', on: { click: f } }); }
    // 入り口のボタン: 絵（在れば）と名前。絵が読めなければ名前だけにする
    function tile(name, icon, f) {
      return el('button', { type: 'button', cls: 'count-tile', on: { click: f } }, [icon ? el('img', { alt: '', src: icon, width: '72', height: '72', on: { error: function (e) { e.target.hidden = true; } } }) : null, el('span', { text: name })]);
    }
    function groupIcon(name) {
      var m = (D.icons && D.icons.groups) || {}, k = Object.keys(m).filter(function (x) { return nameKey(x) === nameKey(name); })[0];
      return k === undefined ? '' : m[k];
    }
    function field(label, input) { return el('label', { cls: 'count-field' }, [el('span', { cls: 'sub', text: label }), input]); }
    function empty(e) { while (e.firstChild) e.removeChild(e.firstChild); }
    function put(e, text) { if (e.textContent !== text) e.textContent = text; e.hidden = text === ''; }
    // 並びは、中身が変わったときだけ作り直す
    function fill(box, key, make) { var k = JSON.stringify(key); if (box.zcKey === k) return; var cs = make(); empty(box); cs.forEach(function (c) { box.appendChild(c); }); box.zcKey = k; }
    function item() { return (S.items || []).filter(function (x) { return x.itemId === S.itemId; })[0] || null; }
    function ready() { return S.items !== null && S.epoch !== undefined && !S.pending; }
    function qtyText(x) { return x.broken ? '確かめが必要' : x.qty + ' 個'; }
    /** 見ていた記録が古くなった入れかけの数を空にして知らせる。数え直し: 数え始めたあとに出し入れか数え直しが記録された ／ ほか: 数を入れたあとに数え直しが在った（数だけ直すと、新しい回数で通って二重になる） */
    function dropOldDraft() {
      var d = S.draft, x = d && d.type && !S.pending && S.open && S.screen === 'item' ? item() : null, why = ''; // その商品の画面にいるときだけ（ほかの画面では、どの商品のことか分からない）
      if (!x) return;
      if (d.type === 'count') {
        if (d.seenMoves === x.moves) return;
        d.seenMoves = x.moves; why = RECOUNT_AGAIN; // 知らせたので、ここから数え始めたとみなす
      } else {
        if (d.qty === '' || d.seenCounts === x.counts) return;
        why = REFUSED.RECOUNTED;
      }
      d.qty = '';
      if (S.note && S.note.text.indexOf(why) >= 0) return; // 断られた文で、もう知らせてある
      var had = S.note && (S.note.tone === 'ok' || S.note.tone === 'bad') && !S.note.read ? S.note.text + '。' : '';
      S.note = { text: had + why, tone: 'bad' };
    }
    function sync() {
      dropOldDraft();
      if (S.open && syncNow) syncNow();
      // 生地の画面にいる間に、結果が分からない・断られた保存が在れば「品目を選ぶ」に印を付ける
      D.badge(!S.open && ((!!S.pending && S.pending.phase === 'unknown') || (!!S.note && S.note.tone === 'bad')));
    }
    function say(text, tone) { S.note = text ? { text: text, tone: tone || '' } : null; sync(); }

    // ---- 写真の読み取り（小さい写し。見えている分だけを、10 枚までまとめて頼む） ----
    function fillPic(p, a) { if (p.url) { a.img.src = p.url; a.img.hidden = false; } if (a.span) a.span.textContent = p.url ? '' : p.text || D.photo.loading; }
    function wantPic(itemId, photoId, img, span) {
      var p = has(S.pics, photoId) ? S.pics[photoId] : null, a = { img: img, span: span };
      if (!p) { p = S.pics[photoId] = { itemId: itemId, id: photoId, url: '', text: '', at: [] }; S.picQueue.push(p); }
      if (!p.url) p.at.push(a);
      fillPic(p, a);
      Promise.resolve().then(pump); // 同じ描き直しで頼んだ分をまとめる
    }
    function pump() {
      if (S.picBusy || S.loading || !S.open || S.picQueue.length === 0) return;
      var st = S, batch = S.picQueue.splice(0, PHOTO_BATCH);
      S.picBusy = true;
      D.call({ kind: 'countPhotos', items: batch.map(function (p) { return { itemId: p.itemId, photoId: p.id }; }) }).then(function (r) {
        if (S !== st) return;
        S.picBusy = false;
        if (r.kind === 'signin' || r.kind === 'dropped') { S.picQueue = batch.concat(S.picQueue); if (r.kind === 'dropped') pump(); return; } // signin: 入り直したあとの load が読む ／ dropped: もう入り直している
        batch.forEach(function (p) {
          var o = D.photo.read(r, p.itemId, p.id); // { url } か { text }
          p.url = o.url || ''; p.text = o.text || '';
          p.at.forEach(function (a) { fillPic(p, a); });
          if (p.url) p.at = [];
        });
        pump();
      });
    }
    // 読めなかった写真を、出ている枠の分だけ読み直す
    function retryPics() { Object.keys(S.pics).forEach(function (k) { var p = S.pics[k]; if (p.text) { p.text = ''; if (p.at.length) S.picQueue.push(p); else delete S.pics[k]; } }); pump(); }
    // 画面を替えた: 前の画面の枠へは入れない。まだ送っていない分は頼まない
    function dropPics() {
      S.picQueue.forEach(function (p) { delete S.pics[p.id]; });
      S.picQueue = [];
      Object.keys(S.pics).forEach(function (k) { S.pics[k].at = []; if (S.pics[k].text) delete S.pics[k]; });
      if (seer) { seer.disconnect(); seer = null; }
    }
    var seer = null;
    function whenSeen(e, f) {
      if (typeof root.IntersectionObserver !== 'function') { f(); return; }
      if (!seer) seer = new root.IntersectionObserver(function (es, me) { es.forEach(function (x) { if (x.isIntersecting && me === seer) { me.unobserve(x.target); x.target.zcSeen(); } }); });
      e.zcSeen = f; seer.observe(e);
    }
    function thumb(x, cls) {
      var box = el('span', { cls: 'thumb' + (cls || '') }), p = x.photos[0];
      if (p) { var img = el('img', { alt: '', hidden: true }); box.appendChild(img); whenSeen(box, function () { wantPic(x.itemId, p.photoId, img, null); }); }
      return box;
    }

    // ---- 画面の出し入れ ----
    function show(screen, keepNote) {
      if (S.screen === 'print' && screen !== 'print') { S.print = null; D.printDone(); }
      if (!keepNote) S.note = null;
      dropPics();
      S.screen = screen; S.open = !S.suspended; // サインインし直すまでは、組むだけで見せない（signedIn が見せる）
      empty(layer);
      var v = { home: home, list: list, item: itemView, form: form, print: print }[screen]();
      var note = el('div', { cls: 'msg', role: 'status', 'aria-live': 'polite' }), wait = el('div', { cls: 'msg count-wait' }), waitText = el('p', {}), again = btn('送り直す', resend);
      wait.appendChild(waitText); wait.appendChild(again);
      layer.appendChild(el('div', { cls: 'topbar count-bar' }, [el('div', { cls: 'lead' }, [v.back ? btn(v.backText, v.back, 'back') : null]), el('strong', { text: v.title, cls: 'count-title' }), el('div', { cls: 'side' })]));
      layer.appendChild(el('div', { cls: 'count-body' }, [note, wait].concat(v.kids)));
      syncNow = function () {
        if (v.before) v.before();
        put(note, S.note ? S.note.text : S.loading ? '読み込んでいます…' : '');
        note.className = 'msg' + (S.note ? (S.note.tone ? ' ' + S.note.tone : '') : ' busy');
        var p = S.pending;
        wait.hidden = !p;
        waitText.textContent = p ? p.what + (p.phase === 'sending' ? 'を送っています…' : ': ' + (p.stuck ? STUCK_TEXT : UNKNOWN_TEXT)) : '';
        again.hidden = !p || p.phase === 'sending';
        v.sync();
      };
      if (S.open) D.cover(true);
      layer.scrollTop = 0;
      sync();
    }
    function close() { if (S.screen === 'print') { S.print = null; D.printDone(); } dropPics(); S.open = false; S.screen = null; S.note = null; syncNow = null; empty(layer); D.cover(false); sync(); }
    function goHome() { show('home', true); load(); }
    function toHome() { S.note = null; goHome(); }
    function goList(group) { if (group !== S.group) S.search = ''; S.group = group; show('list'); load(); }
    function goItem(id) { S.itemId = id; S.draft = freshDraft(); S.hist = null; show('item'); load(); loadHistory(); }
    function leaveItem() { var x = item(); if (x || S.group !== null) goList(x ? x.group : S.group); else toHome(); }

    // ---- 読み取り ----
    function load() {
      var seq = ++S.seq, st = S;
      S.loading = true; sync();
      return D.call({ kind: 'countList' }).then(function (r) {
        if (S !== st || seq !== S.seq) return;
        S.loading = false;
        var d = r.data;
        if (r.kind !== 'ok' || !d || !Array.isArray(d.items) || !d.items.every(itemValid)) { if (S.open && r.kind !== 'signin' && r.kind !== 'dropped' && (!S.note || !S.note.tone)) S.note = { text: r.kind === 'ok' ? '読めませんでした。もう一度押してください' : r.text, tone: 'bad', read: true }; sync(); pump(); return; }
        if (S.note && S.note.read) S.note = null; // 前の読み取りの失敗の文は、読めたら消す
        S.items = d.items; S.badRows = d.badRows || 0;
        if (r.epoch !== undefined) S.epoch = r.epoch;
        if (S.screen === 'item' && !item()) { S.note = { text: REFUSED.NOT_FOUND, tone: 'bad' }; show('home', true); return; }
        sync();
        retryPics();
      });
    }
    function loadHistory() {
      var id = S.itemId, st = S, h = { id: id, rows: null, more: false, retired: [], text: '読み込んでいます…' };
      S.hist = h; sync();
      D.call({ kind: 'countHistory', itemId: id }).then(function (r) {
        if (S !== st || S.hist !== h) return;
        if (r.kind === 'ok' && r.data && Array.isArray(r.data.rows)) { h.rows = r.data.rows; h.more = r.data.more === true; h.retired = Array.isArray(r.data.retiredPhotos) ? r.data.retiredPhotos : []; h.text = ''; } else h.text = '履歴を読めませんでした。「読み直す」を押してください';
        sync();
      });
    }

    // ---- 書き込み（1 つずつ） ----
    // after: 書けたあと ／ refused: 保存していないと決まったあと（符号を渡す）
    function send(body, what, after, refused) {
      if (!ready()) return;
      body.operationId = D.newOperationId(S.epoch);
      S.note = null;
      S.pending = { body: body, what: what, after: after, refused: refused || function () {}, tries: 0, phase: 'unknown' };
      resend();
    }
    function resend() {
      var p = S.pending, st = S;
      if (!p || p.phase === 'sending') return;
      p.phase = 'sending'; p.tries++;
      if (p.tries > 1) p.body.again = true; // 送り直し: 断るなら、受け口が「成立しなかった」と記録してから答える
      sync();
      D.call(p.body).then(function (r) {
        if (S !== st || S.pending !== p) return;
        var x = r.data && r.data.item;
        if (r.code === 'DONE' && itemValid(x)) {
          var reading = S.loading;
          S.pending = null; S.seq++; S.loading = false; // 先に始めた読み取りは使わない（途中だったら読み直す）
          var found = false;
          S.items = S.items.map(function (o) { if (o.itemId !== x.itemId) return o; found = true; return x; });
          if (!found) S.items = S.items.concat([x]);
          S.note = { text: p.what + 'を保存しました' + (p.body.kind === 'countPhoto' ? '' : '（いま ' + qtyText(x) + '）'), tone: 'ok' };
          p.after(x);
          sync();
          if (reading) load(); else pump();
          return;
        }
        // 断られた。送り直しのときは、受け口が「この操作番号はもう書かれない」と答えた（settled）ときだけ「保存していない」と決める
        // （最初の送りが遅れて動いているかもしれない。決まるまで、新しい操作番号での入れ直しもさせない）
        if (r.code && has(REFUSED, r.code) && (p.tries === 1 || (r.data && r.data.settled === true))) { S.pending = null; p.refused(r.code); S.note = { text: '保存していません。' + (r.code === 'VERSION_CONFLICT' && p.body.kind === 'countSet' ? RECOUNT_AGAIN : REFUSED[r.code]), tone: 'bad' }; sync(); load(); if (S.screen === 'item') loadHistory(); return; }
        // 初めの送りが、書く前に断られたと分かる答え: 保存していない。2 回目からは、前の送りの結果がまだ分からない
        if (p.tries === 1 && (['signin', 'busy', 'maintenance', 'unavailable'].indexOf(r.kind) >= 0 || r.code === 'STORE_UNAVAILABLE')) { S.pending = null; p.refused(''); S.note = { text: '保存していません。' + (r.text || ''), tone: 'bad' }; sync(); return; }
        p.phase = 'unknown';
        p.stuck = p.tries > 1 && !!r.code && (r.code === 'MISCONFIGURED' || has(REFUSED, r.code)); // 断られたのに settled が無い（受け口の版や設定が替わったなど）: 送り直しても決まらない見込み
        sync();
      });
    }

    // ---- 入り口 ----
    function home() {
      var box = el('div', { cls: 'count-tiles' }), bad = el('p', { cls: 'sub' }), add = btn('点数管理の商品を登録', function () { openForm(null); });
      return {
        title: '在庫ちゃん', kids: [el('h1', { text: '品目を選ぶ', cls: 'count-h1' }), tile('生地', (D.icons && D.icons.fabric) || '', close), box, bad, el('div', { cls: 'row' }, [add, btn('読み直す', load)])],
        sync: function () {
          var gs = S.items ? groupsOf(S.items).filter(function (g) { return g.active > 0 || D.isAdmin(); }) : [];
          fill(box, gs, function () { return gs.map(function (g) { return tile(g.name + (g.active ? '' : '（使わない商品だけ）'), groupIcon(g.name), function () { goList(g.name); }); }); });
          put(bad, D.isAdmin() && S.badRows ? '点数管理の記録に、読めない行が ' + S.badRows + ' 行あります。持ち主に知らせてください' : '');
          add.hidden = !D.isAdmin(); add.disabled = !ready();
        },
      };
    }

    // ---- 一覧 ----
    function list() {
      var search = el('input', { type: 'search', value: S.search, placeholder: '商品名・型番・仕入先などで探す', 'aria-label': '商品名・型番・仕入先・検索用ワードで探す', autocomplete: 'off', on: { input: function (e) { S.search = e.target.value; sync(); } } });
      var off = btn('使わない商品も表示', function () { S.showOff = !S.showOff; sync(); }, 'toggle'), rows = el('ul', { cls: 'list' }), none = el('p', { cls: 'sub' });
      var add = btn('商品を登録', function () { openForm(null); }), pr = btn('QRを印刷', function () { openPrint(null); });
      return {
        title: S.group, back: toHome, backText: '‹ 品目',
        kids: [btn('QRを読む', function () { close(); D.openScan(); }, 'primary'), el('label', { cls: 'search' }, [search]), el('div', { cls: 'row' }, [pr, add, off, btn('読み直す', load)]), rows, none],
        sync: function () {
          var key = nameKey(S.search), all = (S.items || []).filter(function (x) { return x.group === S.group && (x.active || (S.showOff && D.isAdmin())); });
          var hit = all.filter(function (x) { return matches(x, key); });
          fill(rows, hit, function () {
            return hit.map(function (x) {
              return el('li', {}, [el('button', { type: 'button', cls: 'rowbtn count-row', on: { click: function () { goItem(x.itemId); } } }, [
                thumb(x),
                el('span', { cls: 'fname', text: x.name + (x.active ? '' : '（使わない）') }), el('span', { cls: 'amount total', text: qtyText(x) })])]);
            });
          });
          put(none, S.items === null || hit.length ? '' : all.length ? '当てはまる商品がありません' : '商品がありません');
          off.hidden = add.hidden = !D.isAdmin();
          off.setAttribute('aria-pressed', S.showOff ? 'true' : 'false');
          add.disabled = !ready(); pr.disabled = !all.some(function (x) { return x.active; });
        },
      };
    }

    // ---- 商品 ----
    function itemView() {
      var d = S.draft;
      function seen() { var x = item(); d.seenCounts = x ? x.counts : null; } // 入荷・使用・廃棄で「見ていた数え直しの回数」: 数を入れたときの値（あとから変わったら受け口が断る）
      var name = el('h1', { cls: 'count-h1' }), sub = el('p', { cls: 'sub' }), qty = el('p', { cls: 'count-qty' }), stop = el('p', { cls: 'msg' });
      var qtyIn = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', 'aria-label': '個数', cls: 'count-num', on: { input: function (e) { d.qty = e.target.value; seen(); sync(); } } });
      var person = el('input', { type: 'text', autocomplete: 'off', on: { input: function (e) { d.person = e.target.value; sync(); } } });
      var note = el('input', { type: 'text', autocomplete: 'off', on: { input: function (e) { d.note = e.target.value; sync(); } } });
      var types = TYPES.map(function (t) { return btn(t.label, function () { if (d.type !== t.type) { var x = item(); d.qty = ''; d.seenMoves = x ? x.moves : null; } d.type = t.type; sync(); }, 'toggle'); });
      var step = function (n) { return btn((n > 0 ? '＋' : '−') + Math.abs(n), function () { var x = item(), v = numberOf(d.qty); if (v === null) v = d.type === 'count' && x ? x.qty : 0; d.qty = String(Math.max(0, Math.min(d.type === 'count' ? TOTAL_MAX : QTY_MAX, v + n))); seen(); sync(); }); };
      var steps = [step(-10), step(-1), step(1), step(10)];
      var personLabel = el('span', { cls: 'sub' }), picks = el('div', { cls: 'picks' }), personRow = el('div', {}, [el('label', { cls: 'count-field' }, [personLabel, person]), picks]);
      var problem = el('p', { cls: 'sub' }), save = btn('保存', saveMove, 'primary');
      var work = el('div', { cls: 'card count-work' }, [el('div', { cls: 'count-types' }, types), el('div', { cls: 'count-steps' }, [steps[0], steps[1], qtyIn, steps[2], steps[3]]), personRow, field('メモ（任意）', note), problem, save]);
      var fix = btn('登録内容を直す', function () { openForm(item()); }), pr = btn('QRを印刷', function () { openPrint(S.itemId); });
      var hist = el('ul', { cls: 'hist' }), histText = el('p', { cls: 'sub' });
      function saveMove() {
        var x = item();
        if (!x || !ready() || moveProblem(d, x, D.personOk) !== '') return;
        var t = TYPES.filter(function (y) { return y.type === d.type; })[0], n = numberOf(d.qty), memo = oneLine(d.note), who = D.personText(d.person);
        var body = d.type === 'count' ? { kind: 'countSet', itemId: x.itemId, counted: n, seenMoves: d.seenMoves, note: memo } : { kind: 'countMove', itemId: x.itemId, type: d.type, qty: n, seenCounts: d.seenCounts, note: memo };
        if (t.who) { body.person = who; D.rememberPerson(who); }
        send(body, x.name + ' の' + t.label + ' ' + n + ' 個', function () {
          if (S.draft === d) { d.type = null; d.qty = ''; d.note = ''; }
          if (S.screen === 'item') loadHistory();
        }, function (code) { if (S.draft === d && (code === 'RECOUNTED' || (t.type === 'count' && code === 'VERSION_CONFLICT'))) d.qty = ''; }); // 数えている間に動いた・入れたあとに数え直しが在った: 見直して入れてもらう
      }
      // 写真（生地の詳細と同じ仕様）
      var head = el('span', { cls: 'count-head' }), pics = el('ul', { cls: 'rows count-photos' }), picText = el('p', { cls: 'sub' }), addPic = btn('写真を追加', function () { pickPic({ action: 'add' }); }), againPic = btn('同じ写真でもう一度送る', function () { var k = d.kept; if (k) sendPic(k); });
      var file = el('input', { type: 'file', accept: 'image/*', hidden: true, on: { change: picked } });
      var swapBox = el('div', { cls: 'row' }), swap = el('div', { cls: 'card' }, [el('p', { text: '出している写真が 3 枚です。入れ替える写真を選んでください（選んだ写真は退避になります）。' }), swapBox, btn('やめる', function () { d.swap = null; sync(); })]);
      var old = el('ul', { cls: 'rows count-retired' }), oldBox = el('div', { cls: 'card' }, [el('h3', { text: '退避の写真（管理者）' }), old]);
      function picReady() { var x = item(); return !!x && x.active && !x.broken && !x.photosInvalid && ready() && !d.shrinking; }
      function pickPic(o) { if (!picReady()) return; d.pick = o; d.swap = null; file.click(); }
      function picked() {
        var f = file.files && file.files[0], o = d.pick, st = S;
        d.pick = null;
        try { file.value = ''; } catch (e) { /* 消せなくても次の選択で替わる */ }
        if (!f || !o || !picReady()) return;
        d.kept = null; d.shrinking = true;
        say('写真を縮めています…', 'busy');
        var done = function (r) {
          d.shrinking = false;
          if (S !== st || S.draft !== d || S.screen !== 'item') { sync(); return; } // 離れたあと: 送らない
          if (S.note && S.note.tone === 'busy') S.note = null;
          if (!r || typeof r.image !== 'string' || typeof r.thumb !== 'string') { say(REFUSED.BAD_IMAGE, 'bad'); return; }
          if (!picReady()) { say('写真を送れませんでした（ほかの操作の途中です）。もう一度写真を選んでください', 'bad'); return; }
          sendPic({ action: o.action, photoId: o.photoId, image: r.image, thumb: r.thumb });
        };
        D.photo.shrink(f).then(done, function () { done(null); });
      }
      function sendPic(o) {
        var x = item();
        if (!x || !picReady() || (o.action === 'restore' && !D.isAdmin())) return;
        var body = { kind: 'countPhoto', itemId: x.itemId };
        ['action', 'photoId', 'swapPhotoId', 'image', 'thumb'].forEach(function (k) { if (o[k] !== undefined) body[k] = o[k]; });
        d.swap = null; d.kept = null;
        send(body, x.name + ' の' + TYPE_NAMES['photo_' + o.action], function () { if (S.screen === 'item') loadHistory(); }, function (code) { if (o.image && (code === '' || PHOTO_AGAIN.indexOf(code) >= 0)) d.kept = o; });
      }
      function removePic(p) { if (picReady() && D.confirm('この写真を削除します。期限内は管理者が戻せます。削除しますか？')) sendPic({ action: 'delete', photoId: p.photoId }); }
      function backPic(p) { var x = item(); if (!x) return; if (x.photos.length >= PHOTO_MAX) { d.swap = p.photoId; sync(); } else sendPic({ action: 'restore', photoId: p.photoId }); }
      function lockable(text, f, lock) { var b = btn(text, f); b.disabled = lock; return b; }
      function picRow(x, p, alt, kids) { var img = el('img', { alt: alt, hidden: true }), span = el('span', {}); wantPic(x.itemId, p.photoId, img, span); return el('li', {}, [img, span].concat(kids)); }
      function syncPics(x, can) {
        var lock = !picReady(), ps = x ? x.photos : [], h = x && S.hist && D.isAdmin() ? S.hist.retired : []; // 商品より先に履歴が届くことがある（QR から開いたとき）
        fill(head, [!!x, ps[0] || null], function () { return x ? [thumb(x, ' head-thumb')] : []; });
        fill(pics, [ps, can, lock], function () { return ps.map(function (p) { return picRow(x, p, '商品の写真（枠 ' + p.slot + '）', can ? [lockable('差し替え', function () { pickPic({ action: 'replace', photoId: p.photoId }); }, lock), lockable('削除', function () { removePic(p); }, lock)] : []); }); });
        put(picText, !x ? '' : x.photosInvalid ? '写真の記録の形が合いません。持ち主に知らせてください' : ps.length ? '' : '写真はありません');
        addPic.hidden = !can || x.photosInvalid === true || ps.length >= PHOTO_MAX; addPic.disabled = lock;
        againPic.hidden = !can || !d.kept; againPic.disabled = lock;
        swap.hidden = !can || !d.swap || !D.isAdmin() || ps.length < PHOTO_MAX;
        fill(swapBox, [ps, lock, d.swap], function () { return ps.map(function (p) { return lockable('この写真（枠 ' + p.slot + '）と入れ替える', function () { sendPic({ action: 'restore', photoId: d.swap, swapPhotoId: p.photoId }); }, lock); }); });
        oldBox.hidden = h.length === 0;
        fill(old, [h, can, lock], function () { return h.map(function (p) { return picRow(x, p, '退避の写真', [el('div', { text: D.photo.retiredLine(p) }), can && p.expired !== true ? lockable('戻す', function () { backPic(p); }, lock) : null]); }); });
      }
      return {
        title: '商品', back: leaveItem, backText: '‹ 一覧', kids: [el('div', { cls: 'count-headrow' }, [head, el('div', {}, [name, sub])]), qty, stop, work, el('div', { cls: 'row' }, [pr, fix, btn('読み直す', function () { S.note = null; load(); loadHistory(); })]), el('h2', { text: '写真' }), pics, picText, addPic, againPic, file, swap, oldBox, el('h2', { text: '履歴' }), hist, histText],
        sync: function () {
          var x = item(), can = !!x && x.active && !x.broken, t = TYPES.filter(function (y) { return y.type === d.type; })[0];
          put(name, x ? x.name : ''); put(sub, x ? x.group + infoText(x) : ''); put(qty, x ? qtyText(x) : '');
          put(stop, !x || can ? '' : x.broken ? REFUSED.DATA_CONFLICT : '「使わない」にした商品です。増減はできません');
          work.hidden = !can;
          var lock = !ready();
          types.forEach(function (b, i) { b.setAttribute('aria-pressed', TYPES[i].type === d.type ? 'true' : 'false'); b.disabled = lock; });
          steps.concat([qtyIn, person, note]).forEach(function (b) { b.disabled = lock || !t; });
          [[qtyIn, d.qty], [person, d.person], [note, d.note]].forEach(function (y) { if (y[0].value !== y[1]) y[0].value = y[1]; });
          personRow.hidden = !(t && t.who);
          if (t && t.who) {
            personLabel.textContent = t.who + 'の名前（必須）';
            var ps = D.persons();
            fill(picks, [ps, lock], function () { return ps.map(function (n) { var b = btn(n, function () { d.person = n; sync(); }); b.disabled = lock; return b; }); });
          }
          var why = can ? moveProblem(d, x, D.personOk) : '';
          put(problem, lock ? '' : why + (d.type === 'count' ? (why ? '。' : '') + COUNT_HINT : ''));
          save.disabled = lock || !can || why !== '';
          save.textContent = t && why === '' ? t.label + ' ' + numberOf(d.qty) + ' 個を保存' : '保存';
          fix.hidden = !D.isAdmin() || !x || x.broken === true; fix.disabled = lock;
          pr.hidden = !x || !x.active;
          syncPics(x, can);
          var h = S.hist || { rows: null, text: '' };
          fill(hist, [h.rows], function () {
            return (h.rows || []).map(function (r) {
              var what = r.type.indexOf('photo_') === 0 ? '' : r.after === null ? (r.delta > 0 ? '＋' : r.delta < 0 ? '−' : '±') + Math.abs(r.delta) + ' 個' : r.type === 'count' ? r.after + ' 個に（' + (r.delta > 0 ? '＋' : r.delta < 0 ? '−' : '±') + Math.abs(r.delta) + '）' : r.type === 'register' || r.type === 'edit' ? r.group + '・' + r.name + infoText(r) + (r.active ? '' : '・使わない') : (r.delta > 0 ? '＋' : '−') + Math.abs(r.delta) + ' 個 → ' + r.after + ' 個';
              return el('li', {}, [el('div', { cls: 'hist-l1' }, [el('strong', { text: TYPE_NAMES[r.type] || r.type }), el('span', { text: what })]),
                el('div', { cls: 'hist-l2 sub', text: r.at.slice(0, 16).replace('T', ' ') + '・' + r.actorName + (r.person ? '・' + (r.type === 'discard' ? '廃棄者 ' : '使用者 ') + r.person : '') + (r.note ? '・' + r.note : '') })]);
            });
          });
          put(histText, h.text || (h.more ? '新しい 100 件までを出しています' : ''));
        },
      };
    }

    // ---- 登録・直す（管理者） ----
    function openForm(x) {
      if (!D.isAdmin()) return;
      var last = S.items && S.items.length ? S.items[S.items.length - 1] : null;
      S.form = x ? { base: x, itemId: x.itemId, group: x.group, name: x.name, supplier: x.supplier, modelNo: x.modelNo, size: x.size, keywords: x.keywords, active: x.active } : { itemId: null, group: S.group || '', name: '', supplier: last ? last.supplier : '', modelNo: '', size: '', keywords: '', active: true, from: S.screen };
      show('form');
    }
    function form() {
      var f = S.form;
      var input = function (k) { return el('input', { type: 'text', autocomplete: 'off', on: { input: function (e) { f[k] = e.target.value; sync(); } } }); };
      var ins = { group: input('group'), name: input('name'), supplier: input('supplier'), modelNo: input('modelNo'), size: input('size'), keywords: input('keywords') }, picks = el('div', { cls: 'picks' });
      var active = el('input', { type: 'checkbox', on: { change: function (e) { f.active = e.target.checked === true; sync(); } } });
      var now = el('p', { cls: 'sub' }), problem = el('p', { cls: 'sub' }), save = btn(f.itemId ? '直す' : '登録', saveForm, 'primary');
      function cur() { return (S.items || []).filter(function (y) { return y.itemId === f.itemId; })[0] || null; }
      // 開いたあとにほかの人が登録内容を変えた: 触っていない欄だけ新しい値にし、新しい版を土台にする（古い値で黙って戻さない）
      function rebase() {
        var x = f.itemId ? cur() : null;
        if (!x || S.pending || x.rev === f.base.rev) return;
        ['group', 'name', 'active'].concat(INFO).forEach(function (k) { if (f[k] === f.base[k]) f[k] = x[k]; });
        f.base = x;
        var told = 'ほかの人が登録内容を変えました。「いまの登録」を確かめてから保存してください', had = S.note && S.note.tone === 'bad' ? S.note.text : '';
        if (had !== '保存していません。' + REFUSED.VERSION_CONFLICT) S.note = { text: (had ? had + '。' : '') + told, tone: 'bad' }; // 断られた理由が出ていれば、その後ろに足す
      }
      function saveForm() {
        if (!ready() || !D.isAdmin() || formProblem(f) !== '') return;
        var g = oneLine(f.group), same = groupsOf(S.items).filter(function (y) { return nameKey(y.name) === nameKey(g); })[0];
        if (same && !(f.itemId && same.items === 1 && f.base.group === same.name)) g = same.name; // 書き方だけ違う同じ品種を増やさない（その品種の商品がこれ 1 つなら、書き方を直せる）
        var body = { kind: 'countRegister', group: g, name: oneLine(f.name), supplier: oneLine(f.supplier), modelNo: oneLine(f.modelNo), size: oneLine(f.size), keywords: oneLine(f.keywords) };
        if (f.itemId) { var x = cur(); if (!x) return; body.kind = 'countEdit'; body.itemId = x.itemId; body.rev = f.base.rev; body.active = f.active; }
        send(body, body.name + ' の' + (f.itemId ? '登録内容' : '登録'), function (y) {
          if (S.form !== f || S.screen !== 'form') return;
          if (f.itemId) { S.itemId = y.itemId; S.draft = freshDraft(); S.group = y.group; show('item', true); loadHistory(); } else { S.group = y.group; f.group = y.group; f.name = f.modelNo = f.size = f.keywords = ''; }
        });
      }
      return {
        title: f.itemId ? '登録内容を直す' : '商品を登録', backText: '‹ 戻る', back: function () { if (f.itemId) goItem(f.itemId); else if (S.group !== null && f.from !== 'home') goList(S.group); else toHome(); },
        kids: [now, field('品種（必須）', ins.group), picks, field('商品名（必須）', ins.name), field('仕入先（必須）', ins.supplier), field('型番（任意）', ins.modelNo), field('サイズ（任意）', ins.size), field('検索用ワード（任意・メーカーの正式な品名など）', ins.keywords), f.itemId ? el('label', { cls: 'check' }, [active, el('span', { text: 'この商品を使う' })]) : null, problem, save],
        before: rebase,
        sync: function () {
          var lock = !ready(), x = cur(), gs = groupsOf(S.items || []);
          put(now, x ? 'いまの登録: ' + x.group + '・' + x.name + infoText(x) + (x.active ? '' : '・使わない') : '');
          Object.keys(ins).forEach(function (k) { if (ins[k].value !== f[k]) ins[k].value = f[k]; ins[k].disabled = lock; });
          active.checked = f.active; active.disabled = lock;
          fill(picks, [gs, lock], function () { return gs.map(function (g) { var b = btn(g.name, function () { f.group = g.name; sync(); }); b.disabled = lock; return b; }); });
          var why = formProblem(f);
          put(problem, lock ? '' : why);
          save.disabled = lock || why !== '' || (!!f.itemId && !x);
        },
      };
    }

    // ---- 印刷 ----
    function openPrint(id) { S.print = { itemId: id, copies: {}, faces: [1, 2, 3, 4, 5, 6] }; if (id) S.print.copies['k:' + id] = 1; show('print'); }
    function print() {
      var P = S.print, rows = el('ul', { cls: 'list' }), sum = el('p', { cls: 'sub' }), go = btn('印刷する', doPrint, 'primary'), pic = el('div', { cls: 'qr-label' });
      var faces = P.faces.map(function (n) { return el('input', { type: 'checkbox', checked: P.faces.indexOf(n) >= 0, on: { change: function (e) { P.faces = [1, 2, 3, 4, 5, 6].filter(function (f) { return f === n ? e.target.checked === true : P.faces.indexOf(f) >= 0; }); sync(); } } }); });
      function targets() { return (S.items || []).filter(function (x) { return x.active && (P.itemId ? x.itemId === P.itemId : x.group === S.group); }); }
      function copies(x) { return P.copies['k:' + x.itemId] || 0; }
      function chosen() { var out = []; targets().forEach(function (x) { for (var i = 0; i < copies(x); i++) out.push({ itemId: x.itemId, itemName: x.name, group: x.group }); }); return out; }
      function doPrint() {
        var c = chosen();
        if (c.length === 0 || c.length > FACES_MAX || P.faces.length === 0) return;
        if (!D.print(P.faces, c)) { say('QR を作れません。管理者に知らせてください', 'bad'); return; }
        say('印刷の画面が開かなかったときは、PC から印刷してください');
      }
      return {
        title: 'QRを印刷', backText: '‹ 戻る', back: function () { if (P.itemId) goItem(P.itemId); else goList(S.group); },
        kids: [el('p', { cls: 'sub', text: '同じ商品のラベルは、何枚刷っても同じ QR です。' }), pic, rows, el('h2', { text: '1 枚目で刷る面' }), el('div', { cls: 'faces' }, faces.map(function (b, i) { return el('label', {}, [b, el('span', { text: '面 ' + (i + 1) })]); })), sum, go],
        sync: function () {
          var ts = targets(), c = chosen();
          fill(rows, [ts, P.copies], function () {
            return ts.map(function (x) {
              var step = function (n) { var b = btn(n > 0 ? '＋' : '−', function () { P.copies['k:' + x.itemId] = Math.max(0, copies(x) + n); sync(); }); b.setAttribute('aria-label', x.name + ' の枚数を' + (n > 0 ? '増やす' : '減らす')); return b; };
              return el('li', { cls: 'count-copy' }, [el('span', { cls: 'fname', text: x.name }), step(-1), el('strong', { text: copies(x) + ' 枚' }), step(1)]);
            });
          });
          fill(pic, [P.itemId, ts], function () { var s = P.itemId && ts[0] ? D.label({ itemId: ts[0].itemId, itemName: ts[0].name, group: ts[0].group }) : null; return s ? [s] : []; });
          put(sum, c.length === 0 ? '刷る枚数を入れてください' : c.length > FACES_MAX ? '1 回に刷れるのは ' + FACES_MAX + ' 枚までです（いま ' + c.length + ' 枚）' : P.faces.length === 0 ? '刷る面を選んでください' : 'ラベル ' + c.length + ' 枚・用紙 ' + D.sheetCount(P.faces, c.length) + ' 枚');
          go.disabled = c.length === 0 || c.length > FACES_MAX || P.faces.length === 0;
        },
      };
    }

    // ---- app.js から呼ぶもの ----
    return {
      /** 入り口を出す（生地の一覧の「品目を選ぶ」） */
      home: goHome,
      /** QR から商品を開く */
      openItem: goItem,
      /** サインインが切れた: 閉じて、入力と画面は持つ */
      suspend: function () { if (!S.open) return; S.open = false; S.suspended = true; D.cover(false); },
      /** 本人が替わった: 全部捨てる */
      reset: function () { close(); S = fresh(); sync(); },
      /** サインインは通ったが、利用者がもう生地の画面へ移っている: 重ねて出さず、「品目を選ぶ」で開けるようにする */
      release: function () { S.suspended = false; sync(); },
      /** サインインが通った。o: { first: 入り口を出してよいか, itemId: QR から入った商品 } */
      signedIn: function (o) {
        if (o.itemId) { S.suspended = false; goItem(o.itemId); return; }
        if (S.suspended && !D.isAdmin()) { // 同じ人が現場に変わっていた: 管理者だけの画面と選びかけを片づける（結果を待つ保存は残る）
          S.showOff = false; if (S.draft) S.draft.swap = null;
          if (S.screen === 'form') { S.form = null; S.suspended = false; show('home', true); load(); return; } // 「保存していません」の文は残す
        }
        if (S.suspended) { S.suspended = false; S.open = true; D.cover(true); sync(); load(); if (S.screen === 'item') loadHistory(); return; } // 写真の残りは load のあとに読む
        if (o.first) { S.loading = true; show('home'); Promise.resolve().then(load); } // 生地の一覧の要求を先に出させる（受け口は 1 つずつ処理する）
      },
      /** 結果を待つ保存が在るか（ページを閉じる前の確かめ） */
      busy: function () { return !!S.pending; },
    };
  }

  root.ZcCount = { mount: mount, REFUSED: REFUSED, numberOf: numberOf, groupsOf: groupsOf, moveProblem: moveProblem, formProblem: formProblem };
  if (typeof module === 'object' && module.exports) module.exports = root.ZcCount;
})(typeof window !== 'undefined' ? window : this);
