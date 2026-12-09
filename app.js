/*
 * zaiko-chan 段 1 の画面 ── 表示と受け口との通信（判断は logic.js の表に任せる）。
 * 画面の受け入れの基準 docs/design/s1c-acceptance-20261123.md 第4版。
 *
 * 処理の説明（日本語）:
 *  - Google のサインインのボタン（ポップアップ）で ID トークンを受け取り、受け口へ signin を送る。OK なら生地一覧へ。
 *  - 生地一覧 → 生地詳細 → ロール詳細の順に読む。ロール詳細でだけ、4 つのボタンで残量を変えて保存できる。
 *    保存する残量は「元の残量 − 増減 ＝ 結果」の式で出し、任意のコメント（500 字まで）を添えられる。
 *  - 受け口へは fetch の POST で、本文は JSON の文字（ヘッダーを足さない ── text/plain の単純な要求）。トークンは本文に入れる。
 *  - 返事の code を logic.js に渡して、出す文と次にできることを決める。受け口の文字は textContent で入れる（HTML にしない）。
 *  - 表示の欄は 3 つ: 読み込みや失敗の文（msg）・保存の結果（result）・結果を確かめていない保存の帯（pending-bar。どの画面でも出る）。
 *
 * 返事を効かせてよいかの決め方（対応表 §0.1 第8版。Codex tg-s1c-ui 第3巡 C2-R13〜R16 のあと、区切りを 1 か所にまとめた）:
 *  - サインインを送る時点が区切り（beginSignin）。ここで本人の世代 gen を進め、待っているすべての返事（読み取り・保存・照会・開発用の印）を
 *    無効にし、待ちの印（読み取りの待ち・保存の送信中）を戻し、画面を閉じる。戻る先（resumeView）・ロールごとの下書き・結果の分からない保存の
 *    操作 ID（同じ本人なら本文も）は保つ。どの返事も、送ったときの gen がいまと違えば、文も「詳しく」も画面も変えない。
 *  - 受け口がサインインを通すまで（authed が偽の間）は、サインインのほかに何も送らない（canAct）。拒まれても区切りの内のまま。
 *    受け口が期限切れ・トークンの形の拒否で断ったときも、そこから authed を偽にする（画面は残して、変えさせない）。
 *  - サインインが通ったら: 権限を受け取り、管理者でなければ管理者の一覧の中身と導線を消す → 結果の分からない保存があれば元の操作 ID で照会する →
 *    照会がサインインし直しを求めず、利用者がほかへ移っていなければ、戻る先へ（管理者の一覧は管理者だけ）。
 *  - 区切りの内では、画面の移りの番号 nav（いちばん新しい読み取りの返事だけを使う。待つ間は編集と保存を止める）と、
 *    保存の送信の番号 seq（いちばん新しい保存・照会の返事だけを受け付ける）で順を決める。
 *  - 保存の成功のあとの自動の読み直しは、利用者が別の画面へ移り始めていないときだけ（同じロールを読み直している途中なら出し直す）。
 *  - 本人が替わるとき（区切りの前に switchPerson）: 前の本人に残すのは操作 ID だけ（AC-U-S-4）。戻すのは、受け口がその本人のサインインを
 *    通したあと。本文は無いので送り直さない（AC-U-Q-3 第4版）。
 *
 * 前に読んだ中身（S-5 ── AC-U-C-1〜C-4）: 一覧・生地・ロールの読めた中身を、画面の記憶の中にだけ持つ（memo。端末に保存しない。本人が替わると消す）。
 *  ほかの画面から開くとき、持っていればすぐ出して印（cache-note）を付け、読み取りを送る。新しい返事で差し替えて印を消す。
 *  ロールは世代を外して出す（印の間は保存の欄が出ない ── 保存に使う版は新しく読めた中身のものだけ）。読めなければ印を「読めませんでした」に変える。
 *  サインインの返事の生地一覧（AC-E-13）・保存の返事のロールの中身（AC-W1-10）も memo を新しくする。
 *
 * 入荷登録（計画 zc-2026-12-s2c1 ── 基準 docs/design/s2c-acceptance-20261209.md の AC-U-I-*）: 生地詳細の「入荷ロールを追加」から開く。
 *  本数と付帯情報 → 1 本ずつの長さ（標準からの式・標準のまま進むボタン・±10% の確かめ）→ 確かめの画面 → 送る、の順。
 *  送る・答えの扱いは残量の保存と同じ仕組み（state.pending に kind: 'register' を付ける ── 補遺 §2.1: 分け方を作り直さない）。
 *  入力は state.intake に持ち、失敗と決まったら残す（新しい操作 ID でやり直せる）。成功したら消して、生地詳細を読み直す。
 *  ページが裏にあった間の待ちの上限（AC-U-I-9）は、受け口への呼び出しの 1 か所（callApiNow）に置く ── 残量の保存・読み取りにも効く。
 *
 * 入力の下書き: ロールごとに { adjusted, chosen, reason, base } を持つ（drafts。base は下書きを作ったときの残量）。同じロールを開けば下書きを出す。
 *  変えていない下書き（adjusted が base のまま）は、開き直したときに新しい残量で作り直す。
 *  保存の失敗が決まったら、その保存の本文を元のロールの下書きに戻す（別のロールを見ていても消えない ── C2-R9）。成功したら消す。
 */
(function () {
  'use strict';
  var L = window.ZcLogic;
  var cfg = window.ZC_CONFIG || {};
  var dev = cfg.devMarks === true && /(^|[?&])dev=1(&|$)/.test(window.location.search.slice(1));

  var state = {
    token: null, firstToken: null, sub: null, user: null,
    gen: 0, // 本人の世代
    nav: 0, navLoading: false, // 画面の移りの番号と、読み取りを待っているか
    signing: false, // サインインの返事を待っているか
    authed: false, // いまの区切りで、受け口がサインインを通したか（偽の間は、サインインのほかに何も送らない）
    adminAllowed: false, // 管理者の導線を出してよいか（サインインが通ったとき権限から決め、管理者の画面を拒まれたら偽にする ── C2-R17）
    navTarget: null, // 待っている読み取りの先（'getRoll:R1' など。保存の成功のあとの読み直しが利用者の移動を追い越さないため）
    view: 'signin', resumeView: null,
    fabricId: null, rollId: null,
    roll: null, rollEpoch: undefined,
    fabric: null, fabricEpoch: undefined, // 生地詳細に出している生地と、それと組の世代（新しく読めたときだけ数。入荷登録の操作 ID に使う）
    intake: null, // 入荷登録の入力 { fabricId, fabricName, fabricCode, std, active, step: 'head' | 0.. | 'confirm', form: { count, lengths, receivedDate, supplier, projectNo, note }, touched }
    drafts: {}, // ロールごとの入力の下書き { adjusted, chosen, reason, base }
    // 結果の分からない保存・入荷登録: { kind: 'save'|'register', sub, operationId, payload, rollId, fabricId, label, phase: 'sending'|'unknown'|'resendable', sends, seq, inflight }
    pending: null,
    aside: [], // 別の本人がサインインしたときに残した前の本人の保存（{ sub, operationId } だけ）
    last: { code: '', v: '', operationId: '' },
    rereadPrompt: null, // 結果の欄に出している読み直しを促す文の印 { rollId }（AC-U-W-14。読み直しが通ったら消す）
    memo: { list: null, fabric: {}, roll: {} }, // 前に読んだ中身 { data, at }（S-5。画面の記憶の中だけ）
    cacheMark: null, // 前に読んだ中身を出している印 { target, at, failed }（AC-U-C-2・AC-U-C-4）
  };

  // ---- 小さな道具 ----
  function $(id) { return document.getElementById(id); }
  function setText(id, s) { $(id).textContent = s === null || s === undefined ? '' : String(s); }
  function show(id, on) { $(id).hidden = !on; }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  function msg(s) { setText('msg', s); show('msg', !!s); }
  function result(s) { state.rereadPrompt = null; setText('result', s); show('result', !!s); clear($('result-rolls')); show('result-rolls', false); } // 文を書き換えたら、読み直しを促す文の印と、登録で作ったロールの道も外す
  function textOf(v) { return v === null || v === undefined ? '' : String(v); }
  function randomBytes() { var b = new Uint8Array(16); window.crypto.getRandomValues(b); return b; }
  function draftOf(rollId) { return Object.prototype.hasOwnProperty.call(state.drafts, rollId) ? state.drafts[rollId] : null; }
  function busySaving() { return !!state.pending && state.pending.inflight === true; }
  function canAct() { return state.authed && !state.signing; } // 受け口へ読み取り・保存・照会を送ってよいか（区切りの内で、サインインが通っている）
  // ---- 前に読んだ中身（S-5） ----
  function memoPut(kind, id, data) { var e = { data: data, at: Date.now() }; if (kind === 'list') state.memo.list = e; else state.memo[kind][id] = e; }
  function memoGet(kind, id) { if (kind === 'list') return state.memo.list; return Object.prototype.hasOwnProperty.call(state.memo[kind], id) ? state.memo[kind][id] : null; }
  function setCacheMark(m) { state.cacheMark = m; setText('cache-note', m ? L.cacheNoteText(m.at, m.failed) : ''); show('cache-note', !!m); }
  // いま出している画面の読み取りの先（navTarget と同じ形）。その画面を開き直すときは前の中身を出し直さない
  function shownTarget() {
    if (state.view === 'list') return 'listFabrics:';
    if (state.view === 'fabric') return 'getFabric:' + (state.fabricId || '');
    if (state.view === 'roll') return 'getRoll:' + (state.rollId || '');
    return null;
  }
  function editLocked() { return !canAct() || busySaving() || state.navLoading || !!state.pending || devRunning(); }

  // ---- 受け口への呼び出し ----
  // 返す: { gen, transport: 'response', reply } か { gen, transport: 'timeout' | 'network' | 'unexpected' | 'unsent' }
  // onSend: 実際に送り始める直前に呼ぶ（保存が送られたかを、送りの予約と分けて知るため ── tg-s2s-devpath 第2巡 R2-1）
  function callApi(body, onSend) {
    var gen = state.gen;
    // 結果を送っている間（開発用の道具 ── L-7）は、ほかの要求を送らずに待つ（送りと測る要求を重ねない ── 第1巡 R1-2）。区切りは待つ前の値
    if (dev && devSendWait && body.kind !== 'devRecordTimings') {
      return devSendWait.then(function () {
        // 待っている間に区切りが替わった（サインインし直した・本人が替わった）: 前の区切りの要求は送らない。計時の行も作らない（第2巡 R2-1）
        if (gen !== state.gen) return { gen: gen, transport: 'unsent' };
        if (onSend) onSend();
        return callApiNow(body, gen);
      });
    }
    if (onSend) onSend();
    return callApiNow(body, gen);
  }
  // 待っている呼び出し（AC-U-I-9）: 送った時刻を端末の時計で控える。ページが前に戻ったとき、上限を過ぎていて返事がまだなら、その場で待つのをやめる
  var activeCalls = [];
  function expireOverdueCalls() {
    var now = Date.now();
    activeCalls.slice().forEach(function (c) { if (now - c.sentAt >= L.WAIT_MS) c.controller.abort(); }); // 待ちの上限を過ぎたのと同じ道（timeout）へ
  }
  function callApiNow(body, gen) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, L.WAIT_MS);
    var call = { sentAt: Date.now(), controller: controller };
    activeCalls.push(call);
    var opts = {
      method: 'POST', body: JSON.stringify(body), redirect: 'follow', credentials: 'omit', cache: 'no-store', signal: controller.signal,
    };
    var mark = dev && body.kind !== 'devRecordTimings' ? timingStart() : null; // 送る直前（C4 の道具 2。本文を組んだあと）。結果を送る要求は計時に入れない（L-7）
    return fetch(cfg.gasUrl, opts).then(function (res) {
      return res.text();
    }).then(function (text) {
      if (mark) timingEnd(mark); // 本文を読み終えた時点（形の確かめの前）
      var d = null;
      try { d = JSON.parse(text); } catch (e) { d = null; }
      if (!L.isReply(d)) return { gen: gen, transport: 'unexpected' };
      return { gen: gen, transport: 'response', reply: d };
    }, function (err) {
      if (mark) timingEnd(mark);
      return { gen: gen, transport: err && err.name === 'AbortError' ? 'timeout' : 'network' };
    }).then(function (r) {
      clearTimeout(timer);
      var at = activeCalls.indexOf(call);
      if (at >= 0) activeCalls.splice(at, 1);
      if (mark) { recordTiming(body.kind, r, mark); if (mark.end !== null) r.ms = mark.end - mark.t0; } // r.ms: 道具の行も同じ計測値を使う（C4T-R12）
      return r;
    });
  }
  // ---- 計時（C4 の道具 2。?dev=1 のときだけ。画面のふるまいには使わない） ----
  function clockMs() { return typeof performance !== 'undefined' && performance && typeof performance.now === 'function' ? performance.now() : Date.now(); }
  var timings = []; // 最後の 200 回
  var timingSeq = 0;
  var lastCallEnd = null; // いちばん最近に本文を読み終えた時刻
  var inFlight = 0; // 送って、まだ本文を読み終えていない呼び出しの数
  // 送る直前: 前の呼び出しが終わっていれば間（ms）を、まだ終わっていない呼び出しがあれば重なりの数を、この時点で決める
  function timingStart() {
    var m = { t0: clockMs(), end: null, gapMs: null, overlap: inFlight, gen: state.gen, label: devLabelNow, actorId: devActorNow(), device: devDeviceNow() }; // label: 送った時点で動いていた道具の名前（L-7）
    if (inFlight === 0 && lastCallEnd !== null) m.gapMs = m.t0 - lastCallEnd;
    inFlight++;
    return m;
  }
  function timingEnd(m) {
    if (m.end !== null) return;
    m.end = clockMs();
    if (m.gen !== state.gen) return; // 前の区切りの呼び出しの終わりは、いまの区切りの間・重なりを動かさない（C4T-R11）
    inFlight = Math.max(0, inFlight - 1);
    lastCallEnd = m.end;
  }
  // 区切りを作る時点: 間と重なりの数えを、新しい区切りで始め直す
  function timingSeparate() { inFlight = 0; lastCallEnd = null; }
  // サインインを送った時点で本人がまだ決まっていないとき、計時の行の本人は、サインインの返事の本人（利用者の ID。メールは使わない）
  function signinActor(kind, r) {
    var u = kind === 'signin' && r.transport === 'response' && r.reply.code === 'OK' && r.reply.data && r.reply.data.user;
    return u && typeof u.userId === 'string' ? u.userId : '';
  }
  // 一覧に残すのは、いまの区切り（本人の世代）で送り、いまの区切りで返った呼び出しだけ（C4T-R3）
  function recordTiming(kind, r, m) {
    if (m.gen !== state.gen || m.end === null) return;
    timingSeq++;
    timings.push({ seq: timingSeq, at: new Date(), kind: kind, result: r.transport === 'response' ? r.reply.code : r.transport, ms: m.end - m.t0, gapMs: m.gapMs, overlap: m.overlap, t: r.transport === 'response' && r.reply.t && typeof r.reply.t === 'object' ? r.reply.t : null,
      v: r.transport === 'response' && typeof r.reply.v === 'string' ? r.reply.v : null, label: m.label || '', sent: false, // v・label・sent: 結果を送る道（L-7）
      actorId: m.actorId || signinActor(kind, r), device: m.device }); // 測ったときの本人と端末の札（送るときの値でなく ── 第1巡 R1-3）。初めのサインインは返事の本人
    if (timings.length > 200) timings.shift();
  }
  function fresh(r) { return r.gen === state.gen; } // いまの本人の世代で送った要求の返事か
  // 「詳しく」と版の印に、いまの世代の返事だけを写す
  function note(r) {
    if (!fresh(r)) return;
    state.last.code = r.transport === 'response' ? r.reply.code : '（' + r.transport + '）';
    if (r.transport === 'response') state.last.v = r.reply.v;
    renderFooter();
    renderDetails();
  }
  function codeOf(r) { return r.transport === 'response' ? r.reply.code : undefined; }
  function dataOf(r) { return r.transport === 'response' && r.reply.data && typeof r.reply.data === 'object' ? r.reply.data : null; }
  function withToken(body, token) { var o = {}; Object.keys(body).forEach(function (k) { o[k] = body[k]; }); o.token = token === undefined ? state.token : token; return o; }

  // 画面の読み取り（一覧・生地・ロール・管理者）: 番号を進めて送り、いちばん新しいものの返事だけを handle に渡す
  // memo: { entry: 前に読んだ中身（無ければ null）, show: その中身を出す関数, valid: 返事が画面に出せる形か }（S-5）。いま出している画面と違う先のときだけ、
  // 送る前に出して印を付ける。印を付けた画面へ OK が来ても、valid でなければ読めなかったときと同じに扱う（印を外さず、変えられないまま ── 第1巡 R1-5）
  function navRead(body, handle, memo) {
    if (!canAct()) return Promise.resolve(false);
    state.nav += 1;
    var n = state.nav;
    state.navLoading = true;
    state.navTarget = body.kind + ':' + (body.rollId || body.fabricId || '');
    var target = state.navTarget;
    var mark = state.cacheMark;
    // 印の付いた画面の新しい中身は、この読み取りが追い越したので来ない（別の先）／ 同じ先を読み直す
    if (mark) setCacheMark({ target: mark.target, at: mark.at, failed: mark.target !== target });
    msg('読んでいます…');
    if (memo && memo.entry && target !== shownTarget()) { memo.show(memo.entry.data); setCacheMark({ target: target, at: memo.entry.at, failed: false }); }
    renderAll();
    return callApi(withToken(body)).then(function (r) {
      if (n !== state.nav) {
        // 古い読み取りの返事（あとで別の読み取りを送った）。画面と文には効かせないが、同じ区切りの中の権限の拒否だけは、
        // 返事の順と別に導線へ効かせる（C2-R19）。区切りの前の拒否は fresh で捨てる（サインインし直しで受け取った権限を取り消さない）
        if (fresh(r) && L.readOutcome(r.transport, codeOf(r)).kind === 'forbidden') denyAdmin();
        return false;
      }
      state.navLoading = false; state.navTarget = null; // いちばん新しい読み取りの返事が来た
      if (!fresh(r)) { renderAll(); return false; } // 区切りのあと（区切りで nav も進めるので、ここへは来ない ── 念のため）
      note(r);
      var o = L.readOutcome(r.transport, codeOf(r));
      if (o.kind !== 'ok') {
        readFailed(o);
        // 前に読んだ中身を出していれば、残したまま印を変える（変えられないまま ── AC-U-C-4）
        if (state.cacheMark && state.cacheMark.target === target) setCacheMark({ target: target, at: state.cacheMark.at, failed: true });
        renderAll(); // ボタンの押せる・押せないを今の状態に合わせ直す
        return false;
      }
      if (state.cacheMark && state.cacheMark.target === target && memo && memo.valid && !memo.valid(r)) {
        readFailed(L.readOutcome('unexpected'));
        setCacheMark({ target: target, at: state.cacheMark.at, failed: true });
        renderAll();
        return false;
      }
      msg('');
      var done = handle(r);
      renderAll();
      return done === undefined ? true : done;
    });
  }

  // ---- 画面の切り替え ----
  var VIEWS = ['list', 'fabric', 'roll', 'admin', 'intake'];
  function showView(name) {
    state.view = name;
    setCacheMark(null); // 画面を出し直した: 前に読んだ中身を出すときは、出したあとで印を付け直す
    VIEWS.forEach(function (v) { show('view-' + v, v === name); });
    show('dev', dev && state.token !== null && name !== 'admin'); // 試験の道具は一覧・生地詳細・ロール詳細で使える（保存の印はロール詳細でだけ働く ── devReady）
    renderPendingBar();
  }
  // 受け口が期限切れ・トークンの形の拒否で断った: ここから、サインインが通るまで何も送らない（画面は残して変えさせない ── 入力は下書きに残る）
  function needSignin(text) {
    state.authed = false;
    if (state.view !== 'signin') state.resumeView = state.view;
    msg(text);
    show('signin', true);
    setText('signin-text', text);
  }
  // 受け口が管理者の画面を拒んだ（いまの区切りの中で）: あとの一覧でも導線を出さない（C2-R17・R19）。戻すのは、受け口が管理者としてサインインを通したときだけ
  // 導線と管理者の一覧の表示にそろえて効かせる（C2-R20）: 一覧の中身はいつも消し、管理者の一覧を見ていれば閉じて拒否の文を出す
  // （受け口が期限切れで断ったあと、残していた管理者の一覧も閉じる ── 拒否は受け口の答え）
  // 管理者の一覧の中身（項目と、T を読めないときの文）を消す
  function clearAdmin() {
    clear($('admin-list'));
    setText('admin-unjudged', '');
    show('admin-unjudged', false);
  }
  function denyAdmin() {
    state.adminAllowed = false;
    show('to-admin', false);
    clearAdmin();
    if (state.view === 'admin') { showView('list'); msg(L.TEXT.forbidden); }
  }
  // 読み取りの失敗の扱い（文を出す。期限切れ・トークンの形の拒否ならサインインし直しを求める）
  function readFailed(o) {
    if (o.kind === 'expired' || o.kind === 'reauth') { needSignin(o.text); return; }
    msg(o.text);
    // 管理者の画面を拒まれた（受け口の権限が現場）: 一時的な失敗と分け、導線を消し、管理者の一覧にいれば閉じる（C2-R14）
    if (o.kind === 'forbidden') denyAdmin(); // 管理者の一覧にいれば閉じる（文は上で出した拒否の文と同じ）
    // まだどの画面も出していない（サインインの直後）なら、一覧の画面（読み直すボタン）を出して、もう一度押せるようにする
    if (state.view === 'signin' && $('signin').hidden) { clear($('fabric-list')); showView('list'); }
  }

  // ---- サインイン（AC-U-S-1〜S-5） ----
  function initSignIn() {
    if (!cfg.clientId || !cfg.gasUrl) { setText('signin-text', '設定が足りないため、サインインできません'); return; }
    if (!(window.google && window.google.accounts && window.google.accounts.id)) { setTimeout(initSignIn, 300); return; }
    window.google.accounts.id.initialize({ client_id: cfg.clientId, callback: onCredential, auto_select: false, ux_mode: 'popup' });
    window.google.accounts.id.renderButton($('g-button'), { type: 'standard', size: 'large', text: 'signin_with' });
  }

  // 本人が替わったとき: 前の本人の画面・入力・結果・帯・「詳しく」をまとめて消し、前の本人には操作 ID だけを残す（AC-U-S-4）
  function switchPerson() {
    // 前の本人に残すのは、受け口へ送り始めた保存だけ。送りを待っていただけの保存は送っていないので、照会へ回さない（第2巡 R2-1）
    if (state.pending && state.pending.transmitted !== false) state.aside.push({ sub: state.pending.sub, operationId: state.pending.operationId, kind: state.pending.kind }); // 残すのは操作 ID だけ（補遺 §2.3 の 3・AC-U-S-4 ── Codex 第2巡 R2-2）
    state.pending = null;
    state.gen += 1;
    devSeparate();
    state.nav += 1; state.navLoading = false;
    state.user = null; state.adminAllowed = false; state.resumeView = null; state.firstToken = null;
    show('to-admin', false);
    state.fabricId = null; state.rollId = null; state.roll = null; state.rollEpoch = undefined;
    state.drafts = {};
    state.fabric = null; state.fabricEpoch = undefined; state.intake = null; // 前の本人の入荷登録の入力を見せない（補遺 §2.3 の 3）
    state.memo = { list: null, fabric: {}, roll: {} }; // 前の本人の読んだ中身を残さない（AC-U-C-1）
    state.last = { code: '', v: '', operationId: '' };
    ['fabric-list', 'roll-list', 'roll-fields', 'steps'].forEach(function (id) { clear($(id)); });
    clearAdmin();
    ['fabric-title', 'fabric-summary', 'roll-title', 'who', 'dev-out', 'pending-text', 'adjusted'].forEach(function (id) { setText(id, ''); });
    $('reason').value = '';
    showView('signin');
    msg(''); result('');
    renderDetails(); renderFooter(); renderPendingBar();
  }

  function onCredential(response) {
    var token = response && typeof response.credential === 'string' ? response.credential : null;
    var claims = token ? L.tokenClaims(token) : null;
    if (!claims) { msg(L.TEXT.reauth); return; }
    if (state.sub !== null && state.sub !== claims.sub) switchPerson();
    beginSignin();
    state.token = token;
    if (state.firstToken === null) state.firstToken = token;
    state.sub = claims.sub;
    signin();
  }

  // サインインを送る時点の区切り（対応表 §0.1）。待っている返事をすべて無効にし、待ちの印を戻し、画面を閉じる
  function beginSignin() {
    state.gen += 1; // 区切りの前に送ったどの返事も、もう効かせない（読み取り・保存・照会・開発用の印・「詳しく」）
    devSeparate();
    state.authed = false;
    state.nav += 1; state.navLoading = false; state.navTarget = null; // 待っている読み取りを捨て、待ちの印を戻す
    var p = state.pending;
    if (p && p.transmitted === false) {
      // 送りを待っていただけの保存（結果を送っている間に押した）: 受け口へは届いていない。照会に回さず、下書きを残して保存をやめる（第2巡 R2-1）
      state.pending = null;
      result(p.kind === 'register' ? '登録は送る前に止めました（サインインし直したため）。もう一度「登録」を押してください' : '保存は送る前に止めました（サインインし直したため）。もう一度「保存」を押してください');
    } else if (p) { p.inflight = false; if (p.phase === 'sending') p.phase = 'unknown'; } // 保存の返事は捨てた。結果は、通ったあと元の ID で照会して決める
    if (state.view !== 'signin') state.resumeView = state.view; // 戻る先（下書きはロールごとに残っている）
    showView('signin'); // 画面を閉じる（権限が変わるかもしれない ── 管理者の一覧を残さない）
  }

  function signin() {
    state.signing = true;
    msg('サインインしています…');
    renderAll();
    callApi(withToken({ kind: 'signin' })).then(function (r) {
      if (!fresh(r)) return;
      state.signing = false;
      note(r);
      var o = L.signinOutcome(r.transport, codeOf(r));
      if (o.kind !== 'ok') { msg(o.text); setText('signin-text', o.text); show('signin', true); renderAll(); return; }
      var d = dataOf(r);
      // 返事に添えた生地一覧（AC-E-13 ── すでにひもづいた本人のとき）。一覧へ進むときは、これを出して一覧の読み取りを送らない（AC-U-S-1 第9版）
      var listed = L.listDataComplete(d) ? d.fabrics : null; // 欠けた一覧は使わず、今のとおり一覧を読む
      if (listed) memoPut('list', null, listed);
      state.user = d && d.user ? d.user : null;
      state.authed = true;
      var isAdmin = !!state.user && state.user.role === 'admin';
      state.adminAllowed = isAdmin;
      setText('who', state.user ? textOf(state.user.displayName) + '（' + (isAdmin ? '管理者' : '現場') + '）' : '');
      // 権限を受け取った時点で、その権限で見てはいけないものを消す（C2-R14）
      show('to-admin', isAdmin);
      if (!isAdmin) clearAdmin();
      show('signin', false);
      msg('');
      // 前に残した、この本人の保存は、受け口がサインインを通したあとで戻す（操作 ID だけ。照会で結果を決める ── C2-R8）
      if (!state.pending) {
        for (var i = 0; i < state.aside.length; i++) {
          if (state.aside[i].sub === state.sub) {
            var a = state.aside.splice(i, 1)[0];
            state.pending = { kind: a.kind === 'register' ? 'register' : 'save', sub: a.sub, operationId: a.operationId, payload: null, rollId: null, fabricId: null, label: null, phase: 'unknown', sends: 0, seq: 0, inflight: false };
            break;
          }
        }
      }
      // 区切りの前に送った保存・照会の返事は、区切りで無効にしてある（C2-R7・R13）。まず元の操作 ID で照会し直す
      renderAll();
      // サインインし直しをきっかけに保存は送らない。結果の分からない保存があれば、画面を読む前に照会する（AC-U-S-4・T-66）
      var decision = L.resigninDecision(state.pending, state.sub);
      var back = state.resumeView;
      state.resumeView = null;
      var gen = state.gen;
      var first = decision === 'queryFirst' ? checkResult() : Promise.resolve();
      first.then(function () {
        if (gen !== state.gen) return; // また区切った（サインインし直した・本人が替わった）
        if (!state.authed) { if (!state.resumeView) state.resumeView = back; return; } // 照会がサインインし直しを求めた（C2-R15）。戻る先は保つ
        if (state.navLoading || state.view !== 'signin') return; // 利用者がもう別の画面へ移り始めた（帯から開いた など）
        if (back === 'roll' && state.rollId) return openRoll(state.rollId);
        if (back === 'fabric' && state.fabricId) return openFabric(state.fabricId);
        if (back === 'intake' && state.intake) return openFabric(state.intake.fabricId); // 入荷登録の途中だった: その生地の詳細へ戻す（入力は残っていて「入荷ロールを追加」で続けられる）
        if (back === 'admin' && isAdmin) return openAdmin();
        if (listed && decision !== 'queryFirst') { renderList(listed, false); renderAll(); return; } // 照会が先のときは今のとおり読む（照会の間に変わったかもしれない）
        return loadList();
      });
    });
  }

  // ---- 生地一覧（AC-U-R-1・AC-U-R-2） ----
  function loadList() {
    if (!canAct() || !leaveRollOk()) return Promise.resolve(false);
    return navRead({ kind: 'listFabrics' }, function (r) {
      var fabrics = (dataOf(r) && dataOf(r).fabrics) || [];
      if (L.listDataComplete(dataOf(r))) memoPut('list', null, fabrics);
      renderList(fabrics, false);
    }, { entry: memoGet('list'), show: function (fabrics) { renderList(fabrics, true); }, valid: function (r) { return L.listDataComplete(dataOf(r)); } });
  }
  // 一覧を出す（fromMemo: 前に読んだ中身 ── 「生地がありません」の文で読み込みの文を消さない）
  function renderList(fabrics, fromMemo) {
      var list = $('fabric-list');
      clear(list);
      fabrics.forEach(function (f) {
        var li = document.createElement('li');
        var b = document.createElement('button');
        b.type = 'button';
        var name = document.createElement('div'); name.className = 'label'; name.textContent = textOf(f.fabricName);
        var sub = document.createElement('div'); sub.className = 'muted'; sub.textContent = textOf(f.fabricCode) + '　' + L.fabricSummaryText(f);
        b.appendChild(name); b.appendChild(sub);
        b.addEventListener('click', function () { openFabric(f.fabricId); });
        li.appendChild(b);
        list.appendChild(li);
      });
      if (fabrics.length === 0 && !fromMemo) msg('生地がありません');
      show('to-admin', state.adminAllowed);
      showView('list');
  }

  // ---- 生地詳細（AC-U-R-3） ----
  function openFabric(fabricId) {
    if (!canAct() || !leaveRollOk()) return Promise.resolve(false);
    return navRead({ kind: 'getFabric', fabricId: fabricId }, function (r) {
      var d = dataOf(r) || {};
      var complete = L.fabricDataComplete(d, fabricId);
      if (complete) memoPut('fabric', fabricId, d);
      state.fabricEpoch = complete && typeof r.reply.epoch === 'number' ? r.reply.epoch : undefined; // 世代は表示中の生地と組にして持つ（入荷登録の操作 ID）
      renderFabric(fabricId, d);
    }, { entry: memoGet('fabric', fabricId), show: function (d) { state.fabricEpoch = undefined; renderFabric(fabricId, d); }, valid: function (r) { return L.fabricDataComplete(dataOf(r), fabricId); } });
  }
  function renderFabric(fabricId, d) {
      state.fabricId = fabricId;
      var f = d.fabric || {};
      state.fabric = d.fabric || null;
      setText('fabric-title', textOf(f.fabricName) + '（' + textOf(f.fabricCode) + '）');
      setText('fabric-summary', L.fabricSummaryText(f));
      var list = $('roll-list');
      clear(list);
      (d.rolls || []).forEach(function (roll) {
        var li = document.createElement('li');
        var b = document.createElement('button');
        b.type = 'button';
        var head = document.createElement('div'); head.className = 'label'; head.textContent = textOf(roll.rollLabel) + '　' + L.unitsText(roll.status === 'needs_review' ? null : roll.remainingUnits); // 要確認の行は数を出さない（AC-U-R-3 ── 第3巡 R3-2）
        var sub = document.createElement('div'); sub.className = 'muted'; sub.textContent = L.rollStatusText(roll.status);
        b.appendChild(head); b.appendChild(sub);
        b.addEventListener('click', function () { openRoll(roll.rollId); });
        li.appendChild(b);
        list.appendChild(li);
      });
      showView('fabric');
      renderFabricButtons();
  }
  // 「入荷ロールを追加」（AC-U-I-1）: 管理者・現場のどちらも。有効な生地で、新しく読めた（世代がある）ときだけ押せる
  function intakeAllowed() {
    var f = state.fabric;
    return !!f && f.fabricId === state.fabricId && f.active === true && typeof state.fabricEpoch === 'number';
  }
  function renderFabricButtons() {
    var on = state.view === 'fabric' && !!state.fabric && state.fabric.active === true;
    show('fabric-intake', on);
    $('fabric-intake').disabled = !intakeAllowed() || editLocked();
  }

  // ---- ロール詳細と残量の保存（AC-U-R-4・AC-U-R-5・§4） ----
  // 返す: 読めたら true（Promise）。そのロールの下書きがあれば出す（無ければ今の残量から始める）
  function openRoll(rollId) {
    if (!canAct() || (state.rollId !== rollId && !leaveRollOk())) return Promise.resolve(false);
    var staleSeqAtSend = devStaleSeq; // 道具の保存より前に送った読み取りでは、読み直しの印を外さない（C4V-R3）
    var promptAtSend = state.rereadPrompt; // 読み直しを促す文を出したあとに送った読み取りだけが、その文を消す（AC-U-W-14）
    var toolRunningAtSend = devRunning();
    return navRead({ kind: 'getRoll', rollId: rollId }, function (r) {
      var d = dataOf(r) || {};
      if (L.rollDetailComplete(d.roll, rollId)) memoPut('roll', rollId, d.roll);
      state.rollId = rollId;
      state.roll = d.roll || null;
      state.rollEpoch = typeof r.reply.epoch === 'number' ? r.reply.epoch : undefined; // 世代は表示中のデータと組にして持つ
      // 読み直しが OK で通った: 送る前から出ていた読み直しを促す文で、送った先がそのロールで、返事にそのロールの中身が
      // 画面に出せる形でそろっているときだけ消す（AC-U-W-14・R2-3）。
      // ★ ロールの分からない文（前の本人から戻した保存の照会など）は、読み直しでは消さない（次に結果の欄を書き換えるまで残る）
      if (promptAtSend && state.rereadPrompt === promptAtSend && promptAtSend.rollId !== null && rollId === promptAtSend.rollId && L.rollDetailComplete(state.roll, promptAtSend.rollId)) result('');
      // 読み直せた（C4T-R13）: 道具が止まってから送った読み取りで、保存できるロールを読めたときだけ外す（C4V-R3）
      if (devStaleRoll === rollId && !toolRunningAtSend && !devRunning() && staleSeqAtSend === devStaleSeq && L.rollEditable(state.roll, state.rollEpoch)) devStaleRoll = null;
      if (state.roll && state.roll.fabricId) state.fabricId = state.roll.fabricId;
      var editable = L.rollEditable(state.roll, state.rollEpoch);
      var dr = draftOf(rollId);
      if (editable) {
        // 下書きが無い・変えていない（作ったときの残量のまま）なら、いまの残量で作り直す
        if (!dr || dr.adjusted === dr.base) { dr = { adjusted: state.roll.remainingUnits, chosen: null, reason: '', base: state.roll.remainingUnits }; state.drafts[rollId] = dr; }
        if (dr.adjusted > state.roll.initialUnits) dr.adjusted = state.roll.initialUnits;
      }
      showView('roll');
      return true;
    }, { entry: memoGet('roll', rollId), show: function (roll) {
      // 前に読んだ中身は世代を外して出す（保存の欄を出さない ── AC-U-C-3）。下書きは触らない（新しく読めたら今のとおり出す）
      state.rollId = rollId; state.roll = roll; state.rollEpoch = undefined;
      if (roll.fabricId) state.fabricId = roll.fabricId;
      showView('roll');
    }, valid: function (r) { var d = dataOf(r); return !!d && L.rollDetailComplete(d.roll, rollId); } });
  }

  function renderRoll() {
    var roll = state.roll;
    if (!roll || state.view !== 'roll') return;
    setText('roll-title', textOf(roll.fabricName) + '　' + textOf(roll.rollLabel)); // 生地名とロール番号をいつも見える所に
    var dl = $('roll-fields');
    clear(dl);
    // 残量: 要確認のロールは数を出さない（J-12）
    [['生地の記号', textOf(roll.fabricCode)], ['メーカー品番', textOf(roll.makerItemNo)], ['入荷時長さ', L.unitsText(roll.initialUnits)],
      ['残量', L.unitsText(roll.status === 'needs_review' ? null : roll.remainingUnits)], ['状態', L.rollStatusText(roll.status)], ['入荷日', textOf(roll.receivedDate)],
      ['仕入先', textOf(roll.supplier)], ['案件番号', textOf(roll.projectNo)], ['備考', textOf(roll.note)]].forEach(function (p) {
      var dt = document.createElement('dt'); dt.textContent = p[0];
      var dd = document.createElement('dd'); dd.textContent = p[1];
      dl.appendChild(dt); dl.appendChild(dd);
    });
    var dr = draftOf(roll.rollId);
    var editable = L.rollEditable(roll, state.rollEpoch) && !!dr;
    show('adjust', editable);
    if (editable) {
      var locked = editLocked();
      setText('adjusted', L.adjustText(roll.remainingUnits, dr.adjusted)); // 元の残量 − 増減 ＝ 結果（AC-U-W-13）
      show('unsaved', dr.adjusted !== roll.remainingUnits);
      var steps = $('steps');
      clear(steps);
      L.STEPS.forEach(function (s) {
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = s.label;
        b.disabled = locked || !L.canStep(dr.adjusted, s.delta, roll.initialUnits);
        b.addEventListener('click', function () {
          var cur = draftOf(roll.rollId);
          if (!cur || editLocked()) return;
          cur.adjusted = L.stepValue(cur.adjusted, s.delta, roll.initialUnits);
          renderRoll();
        });
        steps.appendChild(b);
      });
      var shape = L.formShape(roll.remainingUnits, dr.adjusted);
      show('type-row', shape.showType);
      show('reason-row', shape.showReason); // コメントは使用・廃棄・訂正のどれでも（AC-U-W-12）
      var ta = $('reason');
      if (ta.value !== dr.reason) ta.value = dr.reason;
      ta.disabled = locked;
      var radios = document.getElementsByName('save-type');
      for (var i = 0; i < radios.length; i++) { radios[i].checked = radios[i].value === dr.chosen; radios[i].disabled = locked; }
      $('save').disabled = !L.canSave(saveState());
    }
    $('roll-reload').disabled = state.navLoading || busySaving() || devRunning(); // devRunning: 続けて保存・読むの合間に読み直して、道具の読み直しの印を先に外さない
  }

  // 保存ボタンを押せるかの判断に渡すもの（logic.js の canSave）
  function saveState() {
    var roll = state.roll;
    var dr = roll ? draftOf(roll.rollId) : null;
    return {
      editable: L.rollEditable(roll, state.rollEpoch) && !!dr && state.view === 'roll', epoch: state.rollEpoch,
      current: roll ? roll.remainingUnits : undefined, adjusted: dr ? dr.adjusted : undefined, chosen: dr ? dr.chosen : null, reason: dr ? dr.reason : '',
      busy: !canAct() || state.navLoading || busySaving() || devRunning() || (devStaleRoll !== null && !!roll && devStaleRoll === roll.rollId), pending: state.pending, // devRunning: 続けて保存・続けて読むの間（C4 の道具）
    };
  }

  function save() {
    var roll = state.roll;
    if (!L.canSave(saveState())) return;
    var dr = draftOf(roll.rollId);
    var operationId = L.newOperationId(state.rollEpoch, Date.now(), randomBytes());
    var payload = L.savePayload({ operationId: operationId, roll: roll, adjusted: dr.adjusted, chosen: dr.chosen, reason: dr.reason });
    state.pending = { kind: 'save', sub: state.sub, operationId: operationId, payload: payload, rollId: roll.rollId, label: textOf(roll.fabricName) + ' ' + textOf(roll.rollLabel), base: roll.remainingUnits, phase: 'sending', sends: 0, seq: 0, inflight: false, transmitted: false }; // transmitted: 保存の本文を受け口へ送り始めたか（第2巡 R2-1）
    result('');
    sendSave();
  }

  // 保存・照会の送信に番号を付けて送り、いちばん新しい送信の返事だけを受け付ける（C2-R7）
  function sendForPending(p, body, decide) {
    p.seq += 1;
    var seq = p.seq;
    p.inflight = true;
    state.last.operationId = p.operationId;
    renderAll();
    var onSend = body === p.payload ? function () { p.transmitted = true; } : null; // 保存の本文を送り始めた印（照会は印にしない）
    return callApi(withToken(body), onSend).then(function (r) {
      if (!fresh(r) || state.pending !== p || p.seq !== seq) return; // 区切りのあと（サインインし直した・本人が替わった）・あとで別の送信をした
      p.inflight = false;
      note(r);
      applySaveOutcome(p, decide(r), r);
    });
  }

  function sendSave() {
    var p = state.pending;
    if (!canAct() || !p || !p.payload || p.inflight) return Promise.resolve();
    p.phase = 'sending';
    p.sends += 1;
    var resent = p.sends > 1; // 同じ操作 ID の送り直し（2 回目以降の送信）
    msg(p.kind === 'register' ? '登録しています…' : '保存しています…');
    return sendForPending(p, p.payload, function (r) {
      var o = L.saveOutcome(r.transport, codeOf(r), dataOf(r), p.kind, expectOf(p));
      o.resent = resent;
      return o;
    });
  }

  // 送った操作の中身（入荷登録の生地と本数）。返事・照会の成功の形を、送ったものと照らす（Codex tg-s2c-intake-ui 第1巡 R1-3）。
  // 本人が替わって戻した操作は本文を持たない（操作 ID だけ ── 補遺 §2.3 の 3）ので、生地と本数は照らさず、返事の中の重なりだけを見る（Codex 第2巡 R2-2）
  function expectOf(p) {
    if (!p || p.kind !== 'register') return null;
    if (!p.payload || !Array.isArray(p.payload.lengths)) return { fabricId: null, count: null };
    return { fabricId: typeof p.payload.fabricId === 'string' ? p.payload.fabricId : null, count: p.payload.lengths.length };
  }

  // 結果を確かめる（同じ操作 ID で照会 ── §5）。返す: Promise
  function checkResult() {
    var p = state.pending;
    if (!canAct() || !p || p.inflight) return Promise.resolve();
    msg('確かめています…');
    return sendForPending(p, { kind: 'query', operationId: p.operationId }, function (r) {
      var o = L.queryOutcome(r.transport, codeOf(r), dataOf(r), p.kind, expectOf(p));
      o.resent = false;
      return o;
    });
  }

  function resend() {
    var p = state.pending;
    if (p && p.phase === 'resendable' && p.payload && !p.inflight) sendSave();
  }

  // 保存・照会の結果を画面に移す（o は logic.js の saveOutcome か queryOutcome の答え）
  function applySaveOutcome(p, o, r) {
    var f = L.saveFollowUp(o, o.resent === true);
    var text = o.text;
    if (f.keep) {
      p.phase = f.keep;
      // 前の本人から戻した保存（操作 ID だけ）は、本文が無いので送り直せない。届いていないと分かったので、入れ直してもらう（AC-U-Q-3 第4版）
      if (f.keep === 'resendable' && !p.payload) { state.pending = null; text = p.kind === 'register' ? L.TEXT.registerNotReceivedNoBody : L.TEXT.notReceivedNoBody; }
    } else {
      state.pending = null;
    }
    if (p.kind === 'register') { applyRegisterOutcome(p, o, r, f, text); return; }
    if (o.outcome === 'success') {
      var d = dataOf(r);
      var res = d && d.result ? d.result : null;
      var parts = [];
      if (p.label) parts.push(p.label);
      if (res && typeof res.remainingUnits === 'number') parts.push('残り ' + L.unitsText(res.remainingUnits));
      if (parts.length > 0) text += '（' + parts.join('・') + '）';
      if (p.rollId) delete state.drafts[p.rollId]; // 成功: 下書きを消す
    } else if (!state.pending && p.payload && p.rollId) {
      // 保存を手放した（失敗と決まった・受け付けられなかった など）: その保存の中身を、元のロールの下書きに戻す（C2-R9）
      state.drafts[p.rollId] = { adjusted: p.payload.remainingUnits, chosen: p.payload.saveType || null, reason: p.payload.reason || '', base: typeof p.base === 'number' ? p.base : null };
    }
    result(text); // 保存の結果は、読み込みの文とは別の欄に残す（AC-U-W-5・AC-U-Q-1）
    if (L.promptsReread(text)) state.rereadPrompt = { rollId: p.rollId || null }; // 読み直しが通ったら消す（AC-U-W-14）
    if (f.signin) needSignin(o.text); else msg('');
    if (f.reload && p.rollId) {
      var shown = !!state.roll && state.roll.rollId === p.rollId;
      var got = o.outcome === 'success' ? savedRoll(r, p.rollId) : null; // 返事に添えたロールの中身と世代（AC-W1-10・AC-C-4）
      if (got) memoPut('roll', p.rollId, got.roll);
      var readingIt = state.navLoading && state.navTarget === 'getRoll:' + p.rollId;
      if (got && shown && state.view === 'roll' && !state.navLoading && devStaleRoll !== p.rollId) {
        // 表示中のロールを、添えた中身で新しくする。読み直さない（AC-U-W-5 第9版）。下書きは新しい残量で作り直す（openRoll と同じ）
        state.roll = got.roll; state.rollEpoch = got.epoch;
        if (L.rollEditable(got.roll, got.epoch)) state.drafts[p.rollId] = { adjusted: got.roll.remainingUnits, chosen: null, reason: '', base: got.roll.remainingUnits };
        setCacheMark(null);
      } else {
        // 表示中のロールは古くなった。読み直せるまで変えられないようにする（世代を外すと保存の欄が隠れる ── AC-U-R-5）
        if (shown) state.rollEpoch = undefined;
        // 自動の読み直しは、利用者がほかへ移り始めていないときだけ（C2-R15）。
        // そのロールを読んでいる途中なら（読み直し・帯から開いた など）、保存のあとの残量で出し直す（先に送った読み取りは保存の前の残量かもしれない）
        // ★ 中身が添えてあっても、そのロールを読んでいる途中・道具の読み直しの印があるときは今のとおり読み直す
        if (readingIt || (shown && state.view === 'roll' && !state.navLoading)) openRoll(p.rollId);
      }
    }
    renderAll();
  }

  // 入荷登録の結果を画面に移す（AC-U-I-7 ── 補遺 §2.1）。成功: 作ったロール番号と、そのロールへ進む道を出し、入力を消して生地詳細を読み直す。
  // 失敗と決まった・受け付けられなかった: 入力（state.intake）を残す（新しい操作 ID でやり直せる）。★ QR の表示は段 4（いまはロール詳細へ進む道だけ）
  function applyRegisterOutcome(p, o, r, f, text) {
    var made = [];
    if (o.outcome === 'success') {
      var d = dataOf(r);
      made = d && d.result && Array.isArray(d.result.rolls) ? d.result.rolls : [];
      text += '（' + (p.label ? p.label + '・' : '') + made.map(function (x) { return textOf(x.rollLabel); }).join('・') + '）';
      if (state.intake && state.intake.fabricId === p.fabricId) state.intake = null; // 入力を消す
      delete state.memo.fabric[p.fabricId]; state.memo.list = null; // 総延長・本数が変わった: 前に読んだ中身を出さない
    }
    result(text);
    if (made.length > 0) {
      var box = $('result-rolls');
      made.forEach(function (x) {
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = textOf(x.rollLabel) + ' を開く';
        b.addEventListener('click', function () { openRoll(x.rollId); });
        box.appendChild(b);
      });
      show('result-rolls', true);
    }
    if (f.signin) needSignin(o.text); else msg('');
    // 成功のあと: 入荷登録の画面か、その生地の詳細を見ていれば（ほかへ移り始めていなければ）生地詳細を読み直す。
    // その生地を読んでいる途中なら（登録を送っている間に「← 生地へ」で戻った など）、登録のあとの中身で出し直す
    // （先に送った読み取りは登録の前の中身かもしれない ── 残量の保存の readingIt と同じ）
    var readingIt = state.navLoading && state.navTarget === 'getFabric:' + p.fabricId;
    if (f.reload && p.fabricId && (readingIt || (!state.navLoading && (state.view === 'intake' || (state.view === 'fabric' && state.fabricId === p.fabricId))))) openFabric(p.fabricId);
    renderAll();
  }

  // ---- 入荷登録（AC-U-I-1〜AC-U-I-11） ----
  function today() { return L.todayText(Date.now()); }
  function openIntake() {
    if (!canAct() || editLocked() || !intakeAllowed()) return;
    var f = state.fabric;
    // 別の生地の入力が途中なら、破棄してよいか確かめる（AC-U-I-8 ── サインインし直したあとなどに残っていた入力を黙って消さない）
    if (state.intake && state.intake.fabricId !== f.fabricId && state.intake.touched && !window.confirm(state.intake.fabricName + ' の入荷登録の入力を破棄して、この生地の入荷登録を始めますか？')) return;
    if (!state.intake || state.intake.fabricId !== f.fabricId) {
      var std = L.stdOf(f);
      state.intake = {
        fabricId: f.fabricId, fabricName: textOf(f.fabricName), fabricCode: textOf(f.fabricCode), std: std, step: 'head', touched: false, reached: 0, nextHeld: false,
        form: { count: 1, lengths: L.lengthsForCount([], 1, std), receivedDate: today(), supplier: typeof f.defaultSupplier === 'string' ? f.defaultSupplier : '', projectNo: '', note: '' },
      };
    }
    result('');
    showView('intake');
    renderAll();
  }
  function intakeLocked() { return editLocked() || !state.intake; }
  function intakeChange(fn) {
    var it = state.intake;
    if (!it || intakeLocked()) return;
    fn(it);
    it.touched = true;
    renderIntake();
  }
  function renderIntake() {
    var it = state.intake;
    if (state.view !== 'intake') return;
    if (!it) {
      // 入力を消した（登録の成功）あと、生地詳細の読み直しが済むまで: 前の段の入力と「送っています…」を残さない（AC-U-I-7・AC-U-I-10）
      show('intake-head', false); show('intake-roll', false); show('intake-confirm', false);
      return;
    }
    var locked = intakeLocked();
    var form = it.form;
    setText('intake-title', it.fabricName + '（' + it.fabricCode + '）に入荷ロールを追加');
    show('intake-head', it.step === 'head');
    show('intake-roll', typeof it.step === 'number');
    show('intake-confirm', it.step === 'confirm');
    if (it.step === 'head') {
      setText('intake-max', L.INTAKE.MAX_COUNT);
      setText('intake-count', form.count + ' 本');
      $('count-minus').disabled = locked || form.count <= 1;
      $('count-plus').disabled = locked || form.count >= L.INTAKE.MAX_COUNT;
      setText('intake-std', it.std !== null ? '標準の長さ ' + L.unitsText(it.std) + '（1 本ずつ合わせられます）' : '標準の長さはありません（1 本ずつ合わせます）');
      var dateEl = $('in-date');
      dateEl.max = today();
      [['in-date', 'receivedDate'], ['in-supplier', 'supplier'], ['in-project', 'projectNo'], ['in-note', 'note']].forEach(function (x) {
        var el = $(x[0]);
        if (el.value !== form[x[1]]) el.value = form[x[1]];
        el.disabled = locked;
      });
      $('intake-to-lengths').disabled = locked;
    } else if (typeof it.step === 'number') {
      var i = it.step;
      var len = form.lengths[i];
      var last = i === form.count - 1;
      setText('intake-roll-pos', (i + 1) + ' 本目 / ' + form.count + ' 本');
      setText('intake-len', L.unitsText(len));
      setText('intake-formula', L.intakeLengthText(it.std, len)); // ①（標準の無い生地は空）
      var steps = $('intake-steps');
      clear(steps);
      L.STEPS.forEach(function (st) {
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = st.label;
        // 上限を超えた長さ（標準が上限を超える生地）では、増やす側は押せない（減らして範囲へ戻す ── Codex 第2巡 R2-3）
        b.disabled = locked || L.lengthStep(len, st.delta) === len || (st.delta > 0 && L.lengthStep(len, st.delta) < len);
        b.addEventListener('click', function () { intakeChange(function (x) { x.form.lengths[i] = L.lengthStep(x.form.lengths[i], st.delta); }); });
        steps.appendChild(b);
      });
      $('intake-prev').disabled = locked;
      setText('intake-next', L.intakeNextLabel(it.std, len, last)); // ②
      $('intake-next').disabled = locked || !L.lengthOk(len) || nextGuarded(it); // 範囲の外では進めない（AC-U-I-3）・押した直後は押せない（AC-U-I-10）
    } else {
      var ul = $('intake-lines');
      clear(ul);
      L.intakeConfirmLines(form, it.std).forEach(function (line) { var li = document.createElement('li'); li.textContent = line; ul.appendChild(li); });
      var problems = L.intakeProblems(form, today());
      if (typeof state.fabricEpoch !== 'number' || state.fabricId !== it.fabricId) problems.push('生地を読み直してから登録してください');
      setText('intake-problems', problems.join('\n'));
      show('intake-problems', problems.length > 0);
      var p = state.pending;
      var sendingThis = !!p && p.kind === 'register' && p.fabricId === it.fabricId;
      $('intake-edit').disabled = locked;
      $('intake-send').disabled = locked || problems.length > 0;
      show('intake-sending', sendingThis && p.inflight); // 押した瞬間の手ごたえ（AC-U-I-10）
    }
  }
  // 「次へ」を押した直後の短い間は押せない形にする（同じ押し方の続きで、次の 1 本を合わせずに先へ進まない ── AC-U-I-10・Codex 第1巡 R1-4）
  var NEXT_GUARD_MS = 400;
  // 端末の時計を見ず、タイマーで解く（時計が戻る・進むに左右されない ── Codex 第2巡 R2-1）
  function nextGuarded(it) { return it.nextHeld === true; }
  function intakeNext() {
    var it = state.intake;
    if (!it || intakeLocked() || typeof it.step !== 'number' || nextGuarded(it)) return;
    var len = it.form.lengths[it.step];
    if (!L.lengthOk(len)) return; // 範囲の外（標準が上限を超える生地など）は、その場で直してから（AC-U-I-3 ── Codex 第1巡 R1-2）
    // ③ 標準から ±10% を外れた長さで進むときは、1 度だけ確かめる（止めない）
    if (L.outOfTolerance(it.std, len) && !window.confirm((it.step + 1) + ' 本目の長さ ' + L.unitsText(len) + ' は、標準 ' + L.unitsText(it.std) + ' から 10% 以上離れています。この長さで進みますか？')) return;
    if (it.step === it.form.count - 1) {
      it.step = 'confirm';
    } else {
      var nx = it.step + 1;
      // 標準の長さの無い生地: まだ合わせていない次の 1 本は、初めて進んだときに前の 1 本の長さから始める（基準 §6 の問い 3 ── Codex 第1巡 R1-1）。
      // 一度進んだ 1 本（戻って合わせ直したもの）は変えない
      if (it.std === null && nx > it.reached) it.form.lengths[nx] = len;
      if (nx > it.reached) it.reached = nx;
      it.step = nx;
    }
    it.nextHeld = true;
    renderIntake();
    setTimeout(function () { it.nextHeld = false; if (state.intake === it) renderIntake(); }, NEXT_GUARD_MS); // 押せる形に戻す（入力を消した・別の入荷登録を開いたあとの古い it は描かない）
  }
  function intakePrev() {
    var it = state.intake;
    if (!it || intakeLocked()) return;
    if (it.step === 'confirm') it.step = it.form.count - 1;
    else if (typeof it.step === 'number') it.step = it.step === 0 ? 'head' : it.step - 1;
    renderIntake();
  }
  function sendRegister() {
    var it = state.intake;
    if (!it || intakeLocked() || it.step !== 'confirm' || state.pending) return;
    if (L.intakeProblems(it.form, today()).length > 0 || typeof state.fabricEpoch !== 'number' || state.fabricId !== it.fabricId) return;
    var operationId = L.newOperationId(state.fabricEpoch, Date.now(), randomBytes());
    var payload = L.registerPayload(operationId, it.fabricId, it.form);
    state.pending = { kind: 'register', sub: state.sub, operationId: operationId, payload: payload, rollId: null, fabricId: it.fabricId, label: it.fabricName + ' ' + it.form.count + ' 本', phase: 'sending', sends: 0, seq: 0, inflight: false, transmitted: false };
    result('');
    sendSave(); // 送る・答えの扱いは残量の保存と同じ（補遺 §2.1）。押した瞬間にボタンを押せない形にして「送っています…」を出す（sendForPending の renderAll）
  }
  // 入荷登録の入力の途中で離れるときの確かめ（AC-U-I-8）
  function leaveIntakeOk() {
    var it = state.intake;
    if (!it || !it.touched) return true;
    if (state.pending && state.pending.kind === 'register' && state.pending.fabricId === it.fabricId) return true; // 送った入力は結果待ち（帯から確かめる）
    if (!window.confirm('入力した内容を破棄して移りますか？')) return false;
    state.intake = null;
    return true;
  }

  // 保存の返事に添えたロールの中身（AC-W1-10）。画面に出せる形で、そのロールのもので、世代と組のときだけ
  function savedRoll(r, rollId) {
    var d = dataOf(r);
    if (!d || !L.rollDetailComplete(d.roll, rollId) || typeof r.reply.epoch !== 'number') return null;
    return { roll: d.roll, epoch: r.reply.epoch };
  }

  // 未保存のまま離れるときの確かめ（AC-U-W-11）。読み取りを待つ間は編集を止めているので、確かめは移り始めに 1 回で足りる
  function leaveRollOk() {
    if (state.view === 'intake') return leaveIntakeOk(); // 入荷登録の入力の途中（AC-U-I-8）
    if (state.view !== 'roll' || !state.roll) return true;
    if (!L.rollEditable(state.roll, state.rollEpoch)) return true; // 変えられないロール（削除待ちなど）では確かめない
    var id = state.roll.rollId;
    var dr = draftOf(id);
    if (!dr) return true;
    if (state.pending && state.pending.rollId === id) return true; // このロールの保存は結果待ち（中身は保存の本文に残っている）
    if (dr.adjusted === state.roll.remainingUnits) return true;
    if (!window.confirm('保存していない変更があります。破棄して移りますか？')) return false;
    // 破棄: 下書きを今の残量に戻して描き直す（移った先が読めなくても、古い入力で保存できないように）
    state.drafts[id] = { adjusted: state.roll.remainingUnits, chosen: null, reason: '', base: state.roll.remainingUnits };
    renderRoll();
    return true;
  }

  // ---- 管理者の確認の一覧（AC-U-R-6） ----
  function openAdmin() {
    if (!canAct() || !leaveRollOk()) return Promise.resolve(false);
    return navRead({ kind: 'listUnresolved' }, function (r) {
      var list = $('admin-list');
      clearAdmin();
      // 導線の許しが無ければ、受け口が成功を返しても開かない（C2-R20）。許しが無いのは、同じ区切りの中で拒否を受けたあと・現場として通ったとき
      //（開発用の印から開いた場合も）。開けるのは、受け口が管理者としてサインインを通したあと
      if (!state.adminAllowed) { msg(L.TEXT.forbidden); return false; }
      var data = dataOf(r);
      var ops = (data && data.operations) || [];
      // T を読めないと受け口が返したら、一覧の上に文を出す（真のときだけ ── AC-U-R-6 第8版）
      var unjudged = !!data && data.needsActionUnjudged === true;
      setText('admin-unjudged', unjudged ? L.TEXT.needsActionUnjudged : '');
      show('admin-unjudged', unjudged);
      ops.forEach(function (op) {
        var li = document.createElement('li');
        var div = document.createElement('div');
        div.style.padding = '6px 10px';
        div.textContent = L.opKindText(op.kind) + '　対象 ' + textOf(op.target) + '　' + L.opStatusText(op.status) + '　始めた時刻 ' + textOf(op.startedAt) +
          (op && op.needsAction === true ? '　' + L.TEXT.needsAction : ''); // 受け口が「要対応」の印を真で付けた項目だけ（AC-U-R-6 第8版）
        li.appendChild(div);
        list.appendChild(li);
      });
      show('admin-empty', ops.length === 0);
      showView('admin');
    });
  }

  // ---- 帯・詳しく・版の印 ----
  // 結果を確かめていない保存の帯（どの画面でも出す ── AC-U-W-8・AC-U-Q-6〜Q-8・AC-U-Q-12）
  function renderPendingBar() {
    var p = state.pending;
    // サインインし直しの答えを待つ間も、拒まれたあとも帯を出す（閉じると確かめられなくなる旨 ── AC-U-Q-12・C2-R18）。
    // どの保存か（生地名・ロール番号）は、受け口がサインインを通している間だけ出す。ボタンは通るまで押せない
    var on = !!p && p.phase !== 'sending';
    show('pending-bar', on);
    if (!on) return;
    setText('pending-text', '結果を確かめていない' + (p.kind === 'register' ? '入荷登録' : '保存') + 'があります' + (p.label && canAct() ? '（' + p.label + '）' : '') + '。このページを閉じると確かめられなくなります。');
    $('check').disabled = p.inflight || !canAct(); // サインインが通るまで照会しない（区切り）
    show('pending-sending', p.inflight); // 押した瞬間の手ごたえ（AC-U-I-10）
    show('resend', p.phase === 'resendable' && !!p.payload);
    $('resend').disabled = p.inflight || !canAct();
    var openRollOn = !!p.rollId && !(state.view === 'roll' && state.roll && state.roll.rollId === p.rollId);
    var openFabricOn = !p.rollId && !!p.fabricId && !(state.view === 'fabric' && state.fabricId === p.fabricId) && state.view !== 'intake';
    setText('pending-open', openRollOn ? 'そのロールを開く' : 'その生地を開く');
    show('pending-open', openRollOn || openFabricOn);
    $('pending-open').disabled = !canAct();
  }
  function renderDetails() {
    setText('detail-text', '符号: ' + textOf(state.last.code) + '\n受け口の版: ' + textOf(state.last.v) + '\n操作 ID: ' + textOf(state.last.operationId) +
      (state.roll ? '\nロール: ' + textOf(state.roll.rollId) + '（更新番号 ' + textOf(state.roll.version) + '・世代 ' + textOf(state.rollEpoch) + '）' : ''));
  }
  function renderFooter() {
    setText('version', '画面 ' + L.UI_VERSION + '　受け口 ' + (state.last.v || '─'));
  }
  function renderAll() { renderRoll(); renderIntake(); if (state.view === 'fabric') renderFabricButtons(); renderPendingBar(); renderDetails(); }

  // ---- 開発用の印（手順書 §2。?dev=1 のときだけ） ----
  function devOut(lines) { setText('dev-out', lines.join('\n')); }
  function devSaveBody(opId) {
    var dr = draftOf(state.roll.rollId);
    return L.savePayload({ operationId: opId, roll: state.roll, adjusted: dr.adjusted, chosen: dr.chosen, reason: dr.reason });
  }
  function devReady() {
    if (!canAct()) return false;
    // 結果を送っている間は、保存を送る道具を始めない（保存が送りの待ちに並び、送り始めの前に道具の待ちや結果が動くのを防ぐ ── tg-s2s-devpath 第3巡 R3-1）
    if (devSending) { devOut(['結果を送っています。終わるまで待ってください']); return false; }
    if (!state.roll || state.view !== 'roll' || !L.canSave(saveState())) {
      devOut(['ロール詳細で、保存できる形（値を変え、減らすなら理由を選ぶ）にしてから押してください']);
      return false;
    }
    return true;
  }
  var DEV = {
    // T-18a: 同じ操作 ID の保存を 2 回、続けて送る
    double: function () {
      if (!devReady()) return;
      var opId = L.newOperationId(state.rollEpoch, Date.now(), randomBytes());
      var body = withToken(devSaveBody(opId));
      var rid = state.rollId; // 送ったときのロール
      devOut(['送っています… ' + opId]);
      Promise.all([callApi(body), callApi(body)]).then(function (rs) {
        if (!fresh(rs[0])) return;
        devOut(['操作 ID ' + opId].concat(rs.map(function (r, i) { return (i + 1) + ' 回目: ' + (codeOf(r) || r.transport); })));
        delete state.drafts[rid];
        if (state.view === 'roll' && state.rollId === rid) openRoll(rid);
      });
    },
    // T-53a: 受け口へは送るが、返事を読まずに待ちの上限まで待つ（結果が分からない形を作る）
    discard: function () {
      if (!devReady()) return;
      var opId = L.newOperationId(state.rollEpoch, Date.now(), randomBytes());
      var roll = state.roll;
      var gen = state.gen; // 送ったときの区切り（C2-R16: 区切りのあとは、開発用の欄も画面も変えない）
      var p = { sub: state.sub, operationId: opId, payload: devSaveBody(opId), rollId: roll.rollId, label: textOf(roll.fabricName) + ' ' + textOf(roll.rollLabel), phase: 'sending', sends: 1, seq: 1, inflight: true, transmitted: false };
      state.pending = p;
      state.last.operationId = opId;
      result('');
      msg('保存しています…（返事は捨てます）');
      renderAll();
      // 待ちの上限は、保存を実際に送り始めた時点から数える（送る前に「結果が分からない」にしない ── 第3巡 R3-1）。送らなかった（区切りが替わった）ときは始めない
      callApi(withToken(p.payload), function () {
        p.transmitted = true;
        setTimeout(function () {
          if (gen !== state.gen) return;
          if (state.pending === p && p.seq === 1) { p.inflight = false; applySaveOutcome(p, L.saveOutcome('discarded', undefined), { transport: 'discarded' }); }
          devOut(['返事を捨てた: ' + opId]);
        }, L.WAIT_MS);
      });
    },
    // T-51・T-57: 受付の範囲の外の操作 ID（STALE_OPERATION になるはず）
    past: function () { devStale(state.rollEpoch, Date.now() - 25 * 3600 * 1000, '25 時間前'); },
    future: function () { devStale(state.rollEpoch, Date.now() + 2 * 3600 * 1000, '2 時間後'); },
    epoch: function () { devStale(state.rollEpoch + 1, Date.now(), '世代違い'); },
    // T-27: 役割に関わらず確認の一覧を開く（通常の画面の経路を通し、現場なら拒否の文が出る）
    unresolved: function () { openAdmin(); },
    // T-65: 署名の部分の 1 文字を変えたトークン
    tamper: function () {
      if (!canAct() || !state.token) return;
      var parts = state.token.split('.');
      var c = parts[2].charAt(0);
      parts[2] = (c === 'A' ? 'B' : 'A') + parts[2].slice(1);
      callApi(withToken({ kind: 'listFabrics' }, parts.join('.'))).then(function (r) { if (fresh(r)) devOut(['署名を変えたトークン: ' + (codeOf(r) || r.transport)]); });
    },
    // T-65・T-66: このページで、いまの本人が最初に受け取ったトークン（1 時間を過ぎれば期限切れ）
    first: function () {
      if (!canAct() || !state.firstToken) return;
      var c = L.tokenClaims(state.firstToken);
      callApi(withToken({ kind: 'listFabrics' }, state.firstToken)).then(function (r) {
        if (fresh(r)) devOut(['最初のトークン（期限 ' + (c && c.exp ? new Date(c.exp * 1000).toLocaleString() : '?') + '）: ' + (codeOf(r) || r.transport)]);
      });
    },
  };
  // ---- C4 の道具（案 docs/plans/c4-tools-draft-20261124.md の道具 2〜5） ----
  // devBusy: 続けて保存・続けて読むが動いている区切り（本人の世代）。null なら動いていない。区切りを作る時点で null に戻す（beginSignin・switchPerson）
  var devBusy = null;
  var devLabelNow = ''; // 動いている道具の名前（計時の行に付けて送る ── L-7）
  var devSending = false; // 結果を送っている間（L-7）
  var devSendWait = null; // 結果を送っている間の約束（終われば解ける）。この間、ほかの要求は送らずに待つ（第1巡 R1-2）
  var devSendRelease = null;
  function devActorNow() { return state.user && typeof state.user.userId === 'string' ? state.user.userId : ''; }
  function devDeviceNow() { var sel = $('dev-device'); return sel && typeof sel.value === 'string' ? sel.value : ''; }
  // 測る要求が動いている（送って返事を待っている・道具が動いている・画面の読み取りや保存を待っている）か。動いていれば結果を送らない（第1巡 R1-2）
  function devMeasuring() { return inFlight > 0 || devRunning() || state.navLoading || busySaving(); }
  // ページを開くごとの印（結果の置き場で、同じページの行をまとめる ── L-7）。英数字 16 文字
  var RUN_ID = (function () { var b = randomBytes(); var s = ''; for (var i = 0; i < 8; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16); return s + String(Date.now() % 100000000); })();
  function devRunning() { return devBusy !== null && devBusy === state.gen; }
  // 道具のあとで、まだ読み直せていないロール（続けて保存を始めた時点で立てる）。読み直しが通るまで、そのロールで続けて保存を始めない（C4T-R13）
  var devStaleRoll = null;
  var devStaleSeq = 0; // 道具が保存を送るたび・印を立てるたびに進める。これより前に送った読み取りは、印を外す根拠にしない
  function devFree() {
    if (devRunning()) { devOut(['ほかの道具が動いています。終わるまで待ってください']); return false; }
    if (devSending) { devOut(['結果を送っています。終わるまで待ってください']); return false; } // 送る要求を測りに重ねない（L-7）
    if (!canAct()) return false;
    if (state.pending) { devOut(['結果を確かめていない保存があります。先に確かめてください']); return false; }
    if (state.navLoading) { devOut(['読み込みを待っています。終わってから押してください']); return false; } // ロールを読み直している間は始めない（C4T-R10）
    return true;
  }
  var photoSeq = 0; // 写真の処理の番号。道具を始めるたびに進め、途中の写真の処理の結果を書かせない（C4T-R4）
  function devStart(label) { devBusy = state.gen; devLabelNow = label || ''; photoSeq++; if ($('dev-photo')) $('dev-photo').disabled = true; renderRoll(); }
  // 終わり: 始めたときの区切りのままのときだけ、操作の可否と画面を戻す（前の区切りの終わりは、いまの画面に作用させない ── C4T-R3）
  function devEnd(gen) {
    if (gen !== state.gen || devBusy !== gen) return;
    devBusy = null;
    devLabelNow = '';
    if ($('dev-photo')) $('dev-photo').disabled = false;
    renderRoll();
    devScheduleSend(gen); // 道具が終わったら、まだ送っていない計時の行を結果の置き場へ送る（L-7。測っている間は送らない）
  }
  // 自動で送るのは、道具が終わって 1.5 秒たち、測る要求が動いていないとき。動いていれば、動かなくなるまで 1.5 秒ごとに見直す（回数で諦めない ── 第1巡 R1-2）。
  // 区切りが変わった・ほかの道具が始まった（その道具の終わりがまた送る）・すでに送っているときは、見直しをやめる
  // 予約は 1 つにまとめる。まとめるとき、区切りは新しいほうを、手で押した（auto が false）印は残す（手の予約を自動の予約に飲ませない ── tg-s2s-devpath 第2巡の前）
  var devSendTimer = false;
  var devSendTimerGen = null;
  var devSendTimerManual = false;
  function devScheduleSend(gen, auto) {
    devSendTimerGen = gen;
    if (auto === false) devSendTimerManual = true;
    if (devSendTimer) return;
    devSendTimer = true;
    setTimeout(function () {
      var g = devSendTimerGen;
      var manual = devSendTimerManual;
      devSendTimer = false; devSendTimerGen = null; devSendTimerManual = false;
      if (g !== state.gen || devSending) return;
      if (devRunning() && !manual) return;
      if (devMeasuring()) { devScheduleSend(g, manual ? false : undefined); return; }
      devSendTimings(!manual);
    }, 1500);
  }
  // 区切りを作る時点（beginSignin・switchPerson）: その区切りの道具を終わったことにする。遅れて届く返事は gen の照らしで捨てる
  function devSeparate() {
    devBusy = null;
    devLabelNow = '';
    // 結果を送っている途中の区切り: 待ちはここで放さない。送っている組の通信が終わる（返事・待ちの上限・失敗）まで、新しい本人のサインインなども待たせる。
    // 終わった時点で送りの finish が待ちを放し、区切りの照らしで返事を捨てる（送った印は付けない。次の組も送らない ── 第2巡 R2-2）
    timingSeparate();
    if (dev && $('dev-photo')) $('dev-photo').disabled = false;
  }
  function msText(r) { return typeof r.ms === 'number' ? Math.round(r.ms) + ' ms' : '─'; } // 計時の一覧と同じ値（送る直前から本文を読み終えるまで）
  // 道具の保存の結果を、表示中のロールと（まだ変えていない）下書きにそろえる。表示・下書きの base・保存の更新番号が食い違わないように（C4V-R2）
  function devMirrorRoll(rid, roll) {
    if (!(state.roll && state.roll.rollId === rid)) return;
    state.roll = roll;
    var dr = draftOf(rid);
    if (!dr || dr.adjusted === dr.base) state.drafts[rid] = { adjusted: roll.remainingUnits, chosen: null, reason: '', base: roll.remainingUnits };
  }
  function rollOf(r) { return r.transport === 'response' && r.reply.code === 'OK' && r.reply.data && r.reply.data.roll ? r.reply.data.roll : null; }
  // 受け口が期限切れ・トークンの形で断った: 画面の読み取りと同じく、サインインし直しが通るまで何も送らない（C4T-R1）
  function devAuthRejected(r) {
    if (r.transport !== 'response') return false;
    var o = L.readOutcome('response', r.reply.code);
    if (o.kind !== 'expired' && o.kind !== 'reauth') return false;
    needSignin(o.text);
    return true;
  }
  // 道具 2: 計時の一覧を写す（タブ区切り。貼り付けて渡す）
  DEV.timings = function () {
    devOut([L.TIMING_HEADER].concat(timings.map(L.timingRow)).concat(['（' + timings.length + ' 回。画面 ' + L.UI_VERSION + '）']));
  };
  // 道具 3: 続けて保存（ロール詳細で。1 回ごとに 0.1 m 減らす「使用」の保存）。
  // 再開の案 docs/plans/resume-s1c-20261124.md §3.3 の表: 成功は次へ ／ BUSY は読み直して次へ ／ それ以外はその場で止め、その回の保存を
  // 画面の「保存」ボタンで送ったときと同じ扱い（applySaveOutcome）に渡す。結果の分からない保存の照会・送り直しは、画面の仕組みだけが持つ（前提 ⑭）
  function devSeries(n) {
    if (!devFree()) return;
    if (!state.roll || state.view !== 'roll' || !L.rollEditable(state.roll, state.rollEpoch)) { devOut(['保存できるロールの詳細を開いてから押してください']); return; }
    if (devStaleRoll !== null && devStaleRoll === state.roll.rollId) { devOut(['このロールをまだ読み直せていません。「読み直す」を押し、読み終えてから押してください']); return; }
    var drNow = draftOf(state.roll.rollId);
    if (drNow && drNow.adjusted !== drNow.base) { devOut(['入力を変えています。保存するか、元に戻してから押してください']); return; } // 下書きを黙って捨てない
    var gen = state.gen;
    var roll0 = state.roll;
    var rid = roll0.rollId;
    var epoch = state.rollEpoch;
    var label = textOf(roll0.fabricName) + ' ' + textOf(roll0.rollLabel);
    var startUnits = roll0.remainingUnits;
    if (startUnits < n) { devOut(['残量が足りません（' + n + ' 回で ' + L.unitsText(n) + ' 減る）']); return; }
    var cur = { version: roll0.version, remaining: startUnits };
    var lines = ['続けて保存 ' + n + ' 回: ' + label + '（はじめ ' + L.unitsText(startUnits) + '）'];
    var okCount = 0;
    var i = 0;
    var stopped = '';
    var summary = function () { return '成功 ' + okCount + ' 回' + (stopped ? '・' + stopped : ''); };
    // 送る直前の確かめ: 区切りが替わっていれば黙って終える。同じ区切りでサインインし直しが要るなら、送らずに止めて出す
    var live = function () {
      if (gen !== state.gen) return false;
      if (!canAct()) { if (!stopped) stopped = i + ' 回目のあとサインインし直しが要るので止めた'; devOut(lines.concat([summary()])); devEnd(gen); return false; }
      return true;
    };
    var finish = function () {
      if (!live()) return;
      callApi(withToken({ kind: 'getRoll', rollId: rid })).then(function (r) {
        if (gen !== state.gen) return;
        if (devAuthRejected(r)) { devOut(lines.concat([summary(), 'おわりの読み直しで、受け口がサインインし直しを求めました（' + r.reply.code + '）'])); devEnd(gen); return; }
        var d = rollOf(r);
        var endUnits = d ? d.remainingUnits : null;
        lines.push(summary());
        lines.push('おわりの残量 ' + (endUnits === null ? '読めない' : L.unitsText(endUnits)) + '（見込み ' + L.unitsText(startUnits - okCount) + '）: ' + (endUnits === startUnits - okCount ? '合う' : '合わない'));
        devOut(lines);
        devEnd(gen);
        if (state.view === 'roll' && state.rollId === rid) openRoll(rid);
      });
    };
    var reread = function () {
      if (!live()) return;
      callApi(withToken({ kind: 'getRoll', rollId: rid })).then(function (r) {
        if (gen !== state.gen) return;
        if (devAuthRejected(r)) { stopped = i + ' 回目のあと、読み直しで受け口がサインインし直しを求めたので止めた（' + r.reply.code + '）'; devOut(lines.concat([summary()])); devEnd(gen); return; }
        var d = rollOf(r);
        if (!d) { stopped = i + ' 回目のあと読み直せず止めた（' + (codeOf(r) || r.transport) + '）'; finish(); return; }
        // 画面と同じ条件で、保存できる状態か・始めたときと同じ世代かを確かめる（C4V-R1）。違えば送らずに止める
        var e = typeof r.reply.epoch === 'number' ? r.reply.epoch : undefined;
        if (!L.rollEditable(d, e) || e !== epoch) { stopped = i + ' 回目のあと、読み直したロールが保存できる状態でない（または世代が替わった）ので止めた'; finish(); return; }
        cur = { version: d.version, remaining: d.remainingUnits };
        devMirrorRoll(rid, d);
        step();
      });
    };
    var step = function () {
      if (!live()) return;
      if (i >= n) { finish(); return; }
      if (cur.remaining < 1) { stopped = i + ' 回目のあと残量が 0 になったので止めた'; finish(); return; } // 読み直しで減っていた（ほかの人の保存）
      i++;
      var opId = L.newOperationId(epoch, Date.now(), randomBytes());
      // 本文は画面の保存と同じ組み立て（logic.js の savePayload）。種別は「使用」
      var body = L.savePayload({ operationId: opId, roll: { rollId: rid, version: cur.version, remainingUnits: cur.remaining }, adjusted: cur.remaining - 1, chosen: 'use', reason: '' });
      // 画面の保存と同じ形の「送っている保存」にする。返事の前に区切りが替わっても、画面の仕組み（beginSignin・照会）がこの保存を扱う
      var p = { sub: state.sub, operationId: opId, payload: body, rollId: rid, label: label, base: cur.remaining, phase: 'sending', sends: 1, seq: 1, inflight: true, transmitted: false };
      state.pending = p;
      state.last.operationId = opId;
      devStaleSeq++; // この保存より前に送った読み取りは、読み直しの根拠にしない
      callApi(withToken(body), function () { p.transmitted = true; }).then(function (r) {
        if (!fresh(r) || state.pending !== p || p.seq !== 1) return; // 区切りのあと: この保存は画面の仕組みが扱う
        p.inflight = false;
        var dec = L.seriesDecision(r.transport, codeOf(r), r.transport === 'response' ? r.reply.data : null);
        lines.push(i + '\t' + opId + '\t' + (codeOf(r) || r.transport) + '\t' + msText(r));
        if (dec.next === 'continue') {
          state.pending = null; okCount++; cur = { version: dec.result.version, remaining: dec.result.remainingUnits };
          // 表示中のロールに、受け口が返した残量と更新番号を写す（画面に渡すときに、表示・下書きの base・本文の更新番号がそろう ── 点検で見つけた形）
          if (state.roll && state.roll.rollId === rid) devMirrorRoll(rid, Object.assign({}, state.roll, { remainingUnits: cur.remaining, version: cur.version })); // 状態（未使用・使いかけ）は写さない（受け口の決め方を画面で推し量らない。おわりの読み直しで正しくなる）
          devOut(lines.concat(['（' + i + ' / ' + n + '）'])); step(); return;
        }
        if (dec.next === 'reread') { state.pending = null; devOut(lines.concat(['（' + i + ' / ' + n + '）'])); reread(); return; }
        // それ以外: その場で止め、画面の保存の返事と同じ扱いに渡す（結果の分からない形なら帯・「結果を確かめる」・「送り直す」が働く）
        stopped = i + ' 回目で止め、その保存を画面の扱いに渡した（' + (codeOf(r) || r.transport) + '）';
        devOut(lines.concat([summary(), '★ この回の結果は、画面の上の文で確かめてください（結果の分からない形なら帯も出ます。操作 ID ' + opId + '）']));
        devEnd(gen);
        note(r);
        applySaveOutcome(p, L.saveOutcome(r.transport, codeOf(r), r.transport === 'response' ? r.reply.data : null), r);
      });
    };
    result(''); // 画面の保存の入口と同じく、前の保存の結果の文を消す
    devStaleSeq++;
    devStaleRoll = rid; // 保存を送り始めると、画面の state.roll は古くなる。どう終わっても、読み直しが通るまで次を始めない（C4T-R13）
    devStart('続けて保存 ' + n + ' 回');
    devOut(lines);
    step();
  }
  // 道具 9: 続けて登録（計画 zc-2026-12-s2c1 の C4 ── 物差し 2026-12-09.s2c1.1: 本数 1・3・5・8・10 を 3 回ずつ、いちばん長い入力で。生地詳細で）。
  // 1 回ごとに新しい操作 ID。成功は次へ ／ BUSY（錠の前の断り。何も記録されていない）は次へ ／ それ以外はその場で止め、その回を
  // 画面の「登録」で送ったときと同じ扱い（applySaveOutcome）に渡す（結果の分からない登録の照会・送り直しは画面の仕組みだけが持つ ── 前提 ⑭）。
  // 計時の行の道具の名前に「本数・何回目」を入れる（結果の置き場で本数ごとに分けられる ── L-7）。終わったら計時の行を受け口へ送る
  DEV.intakeSeries = function () {
    if (!devFree()) return;
    if (state.view !== 'fabric' || !intakeAllowed()) { devOut(['有効な生地の詳細を開き、読み終えてから押してください']); return; }
    if (state.intake && state.intake.touched) { devOut(['入荷登録の入力の途中です。登録するか、破棄してから押してください']); return; }
    var gen = state.gen;
    var fid = state.fabric.fabricId;
    var fname = textOf(state.fabric.fabricName);
    var epoch = state.fabricEpoch;
    var plan = [];
    L.INTAKE_SERIES.forEach(function (n) { for (var k = 1; k <= L.INTAKE_SERIES_REPEAT; k++) plan.push({ n: n, k: k }); });
    var lines = ['続けて登録: ' + fname + '（本数 ' + L.INTAKE_SERIES.join('・') + ' を ' + L.INTAKE_SERIES_REPEAT + ' 回ずつ。いちばん長い入力）'];
    var total = plan.length;
    var i = 0;
    var okCount = 0;
    var busyCount = 0;
    var stopped = '';
    // BUSY（何も記録されていない）の回は、同じ本数・同じ回を最後にもう一度送る（本数ごとに 3 回ずつそろえる ── 物差し）。やり直しは全体で BUSY_RETRY 回まで
    var BUSY_RETRY = 5;
    var summary = function () { return '成功 ' + okCount + ' 回 / ' + total + ' 回' + (busyCount ? '（BUSY ' + busyCount + ' 回）' : '') + (stopped ? '・' + stopped : ''); };
    var finish = function () {
      devOut(lines.concat([summary(), 'おわり（「計時を写す」で内訳を出せます。計時の行は受け口へ送ります）']));
      devEnd(gen);
      if (state.view === 'fabric' && state.fabricId === fid) openFabric(fid);
    };
    var step = function () {
      if (gen !== state.gen) return;
      if (!canAct()) { stopped = i + ' 回目のあとサインインし直しが要るので止めた'; devOut(lines.concat([summary()])); devEnd(gen); return; }
      if (i >= plan.length) { finish(); return; }
      var cur = plan[i];
      i++;
      devLabelNow = '続けて登録 ' + cur.n + ' 本 ' + cur.k + '/' + L.INTAKE_SERIES_REPEAT; // 送る直前の計時の行に付く（timingStart）
      var opId = L.newOperationId(epoch, Date.now(), randomBytes());
      var body = L.registerPayload(opId, fid, L.longestIntakeForm(cur.n, today()));
      var p = { kind: 'register', sub: state.sub, operationId: opId, payload: body, rollId: null, fabricId: fid, label: fname + ' ' + cur.n + ' 本', phase: 'sending', sends: 1, seq: 1, inflight: true, transmitted: false };
      state.pending = p;
      state.last.operationId = opId;
      callApi(withToken(body), function () { p.transmitted = true; }).then(function (r) {
        if (!fresh(r) || state.pending !== p || p.seq !== 1) return; // 区切りのあと: この登録は画面の仕組みが扱う
        p.inflight = false;
        var dec = L.seriesDecision(r.transport, codeOf(r), dataOf(r), 'register', expectOf(p));
        lines.push(i + '	' + cur.n + ' 本	' + opId + '	' + (codeOf(r) || r.transport) + '	' + msText(r));
        if (dec.next === 'continue') { state.pending = null; okCount++; devOut(lines.concat(['（' + i + ' / ' + plan.length + '）'])); step(); return; }
        if (dec.next === 'reread') {
          state.pending = null;
          busyCount++;
          if (busyCount <= BUSY_RETRY) plan.push(cur); // 同じ本数・同じ回を最後にやり直す
          devOut(lines.concat(['（' + i + ' / ' + plan.length + '）']));
          step();
          return;
        }
        stopped = i + ' 回目で止め、その登録を画面の扱いに渡した（' + (codeOf(r) || r.transport) + '）';
        devOut(lines.concat([summary(), '★ この回の結果は、画面の上の文で確かめてください（結果の分からない形なら帯も出ます。操作 ID ' + opId + '）']));
        devEnd(gen);
        note(r);
        applySaveOutcome(p, L.registerOutcome(r.transport, codeOf(r), dataOf(r), expectOf(p)), r);
      });
    };
    result('');
    devStart('続けて登録');
    devOut(lines);
    step();
  };
  DEV.series10 = function () { devSeries(10); };
  DEV.series30 = function () { devSeries(30); };
  // 道具 4: 続けて読む（いまの画面に合わせて 10 回。重ねない。時間の内訳は計時の一覧）
  DEV.reads10 = function () {
    var body = state.view === 'roll' && state.rollId ? { kind: 'getRoll', rollId: state.rollId } : state.view === 'fabric' && state.fabricId ? { kind: 'getFabric', fabricId: state.fabricId } : { kind: 'listFabrics' };
    devRepeat(body, '続けて読む 10 回: ' + body.kind);
  };
  // 道具 6: 底を測る 10 回（表を読まない要求 devPing ── V0 §4.1）・道具 7: 続けてサインイン 10 回（いまのトークンで signin を送るだけ。画面は変えない ── V0 §4.2）
  DEV.ping10 = function () { devRepeat({ kind: 'devPing' }, '底を測る 10 回'); };
  DEV.signin10 = function () { devRepeat({ kind: 'signin' }, '続けてサインイン 10 回'); };
  // 同じ要求を 10 回、重ねずに送る（続けて読む・底を測る・続けてサインイン）
  function devRepeat(body, title) {
    if (!devFree()) return;
    var gen = state.gen;
    var lines = [title];
    var k = 0;
    var next = function () {
      if (gen !== state.gen) return;
      if (!canAct()) { devOut(lines.concat([k + ' 回目のあとサインインし直しが要るので止めた'])); devEnd(gen); return; }
      if (k >= 10) { devOut(lines.concat(['おわり（「計時を写す」で内訳を出せます）'])); devEnd(gen); return; }
      k++;
      callApi(withToken(body)).then(function (r) {
        if (gen !== state.gen) return;
        lines.push(k + '\t' + (codeOf(r) || r.transport) + '\t' + msText(r));
        if (devAuthRejected(r)) { devOut(lines.concat([k + ' 回目で受け口がサインインし直しを求めたので止めた'])); devEnd(gen); return; }
        devOut(lines);
        next();
      });
    };
    devStart(title);
    next();
  }
  // 道具 8: 結果を送る（L-7 ── V0 §4.2）。まだ送っていない計時の行を、50 行ずつ受け口の devRecordTimings へ送る。
  // 受け口が OK と足した行の数を返した分だけ「送った」にする（送れなかった行は、次に押したとき・次の道具の終わりにまた送る）。
  // auto: 道具の終わりから呼ばれた（送る行が無ければ何も出さない）。出す文は、道具の欄の下に足す
  function devAppend(lines) { var cur = $('dev-out').textContent; setText('dev-out', (cur ? cur + '\n' : '') + lines.join('\n')); }
  function devSendTimings(auto) {
    if (!dev || devSending) return;
    if (!canAct()) { if (!auto) devOut(['サインインしてから押してください']); return; }
    var rows = timings.filter(function (e) { return !e.sent; });
    if (rows.length === 0) { if (!auto) devOut(['送る行はありません（' + timings.length + ' 回は送り済み）']); return; }
    var gen = state.gen;
    var sentCount = 0;
    devSending = true;
    var myRelease = null;
    devSendWait = new Promise(function (res) { myRelease = res; });
    devSendRelease = myRelease;
    // 終わり: 自分の送りの待ちだけを放す。区切りのあとも、通信が終わったこの時点で放す（devSeparate は放さない ── 第2巡 R2-2）。別の送りの印と待ちには触らない
    var finished = false;
    var finish = function () {
      if (finished) return;
      finished = true;
      if (devSendRelease === myRelease) { devSending = false; devSendWait = null; devSendRelease = null; }
      myRelease();
    };
    var done = function (text) { var first = !finished; finish(); if (first) devAppend([text]); };
    // 送りの途中で投げても、待たせている要求を放す（放さないと画面の要求が止まったままになる）
    var failed = function () { done('結果を送れませんでした（unexpected）。送った ' + sentCount + ' 行。「結果を送る」でもう一度送れます'); };
    var nextChunk = function () {
      try {
        if (gen !== state.gen) { finish(); return; } // 区切りのあと: 送った印は付けない（次に送り直す）
        var left = rows.filter(function (e) { return !e.sent; });
        if (left.length === 0) { done('結果を送った: ' + sentCount + ' 行（まだ送っていない行 ' + timings.filter(function (e) { return !e.sent; }).length + '）'); return; }
        var c = L.sinkChunk(left, function (part) { return JSON.stringify(withToken(sinkBody(part))).length; });
        if (!c) { done('結果を送れませんでした（1 行でも本文が長すぎる）。送った ' + sentCount + ' 行'); return; }
        callApi(withToken(sinkBody(c))).then(function (r) {
          if (gen !== state.gen) { finish(); return; }
          var d = dataOf(r);
          if (codeOf(r) === 'OK' && d && d.written === c.length) { c.forEach(function (e) { e.sent = true; }); sentCount += c.length; nextChunk(); return; }
          done('結果を送れませんでした（' + (codeOf(r) || r.transport) + '）。送った ' + sentCount + ' 行。「結果を送る」でもう一度送れます');
        }).catch(failed);
      } catch (e) { failed(); }
    };
    nextChunk();
  }
  // 1 回に送る組の本文（組の行はどれも同じ本人・同じ端末の札 ── L.sinkChunk がそろえる）
  function sinkBody(part) { return { kind: 'devRecordTimings', runId: RUN_ID, device: part[0].device || '', actorId: part[0].actorId || '', rows: part.map(L.sinkRow) }; }
  DEV.send = function () {
    if (devRunning()) { devOut(['ほかの道具が動いています。終わるまで待ってください']); return; }
    if (devMeasuring()) { devOut(['読み込みを待っています。終わったら送ります']); devScheduleSend(state.gen, false); return; }
    devSendTimings(false);
  };

  // 道具 5: 写真を縮める（B-11。どこにも送らない）。続けて保存・読むの間は受け付けず、その間に終わった結果は欄に書かない（C4T-R4）
  var PHOTO_LONG = 1600; // 設計書 §2.3 の案
  var PHOTO_LIMIT = 2000000; // 設計書 §3.2 の案（受け口の上限）
  var PHOTO_QUALITY = 0.8; // ★ 仮の値
  function devPhoto(file) {
    if (!file || devRunning()) return;
    var mySeq = ++photoSeq;
    var mine = function () { return mySeq === photoSeq && !devRunning(); }; // 途中で道具が始まった（終わったあとも）なら書かない
    var t0 = clockMs();
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      var fit = L.fitLongSide(img.naturalWidth, img.naturalHeight, PHOTO_LONG);
      if (!fit) { URL.revokeObjectURL(url); if (mine()) devOut(['寸法を読めませんでした']); return; }
      var canvas = document.createElement('canvas');
      canvas.width = fit.w;
      canvas.height = fit.h;
      canvas.getContext('2d').drawImage(img, 0, 0, fit.w, fit.h);
      URL.revokeObjectURL(url);
      canvas.toBlob(function (blob) {
        var ms = Math.round(clockMs() - t0);
        if (!mine()) return; // 続けて保存・読むの出力を書き換えない
        if (!blob) { devOut(['縮められませんでした（toBlob が空）']); return; }
        devOut([
          '写真（B-11。送っていません）',
          '元: ' + (file.type || '種類なし') + '・' + file.size + ' バイト・' + img.naturalWidth + '×' + img.naturalHeight,
          '縮めた: image/jpeg（品質 ' + PHOTO_QUALITY + '）・' + blob.size + ' バイト・' + fit.w + '×' + fit.h + (fit.scaled ? '' : '（縮めずそのまま）'),
          '上限 ' + PHOTO_LIMIT + ' バイトの' + (blob.size <= PHOTO_LIMIT ? '内' : '外'),
          'かかった時間 ' + ms + ' ms',
        ]);
        var prev = $('dev-photo-preview');
        if (prev) { if (prev.src && prev.src.indexOf('blob:') === 0) URL.revokeObjectURL(prev.src); prev.src = URL.createObjectURL(blob); prev.hidden = false; }
      }, 'image/jpeg', PHOTO_QUALITY);
    };
    img.onerror = function () { URL.revokeObjectURL(url); if (mine()) devOut(['写真を読めませんでした（' + (file.type || '種類なし') + '）']); };
    img.src = url;
  }
  function devStale(epoch, timeMs, label) {
    if (!devReady()) return;
    var opId;
    try { opId = L.newOperationId(epoch, timeMs, randomBytes()); } catch (e) { devOut(['作れませんでした: ' + label]); return; }
    callApi(withToken(devSaveBody(opId))).then(function (r) {
      if (!fresh(r)) return;
      devOut([label + ' の操作 ID ' + opId + ': ' + (codeOf(r) || r.transport)]);
      openRoll(state.rollId);
    });
  }

  // ---- つなぐ ----
  function wire() {
    if (cfg.label) { setText('env-label', cfg.label); show('env-label', true); }
    $('list-reload').addEventListener('click', function () { loadList(); });
    $('to-admin').addEventListener('click', function () { openAdmin(); });
    $('fabric-back').addEventListener('click', function () { loadList(); });
    $('roll-back').addEventListener('click', function () { if (state.fabricId) openFabric(state.fabricId); else loadList(); });
    $('admin-back').addEventListener('click', function () { loadList(); });
    $('roll-reload').addEventListener('click', function () { if (state.rollId) openRoll(state.rollId); });
    $('save').addEventListener('click', save);
    $('check').addEventListener('click', function () { checkResult(); });
    $('resend').addEventListener('click', resend);
    $('pending-open').addEventListener('click', function () { var p = state.pending; if (!p) return; if (p.rollId) openRoll(p.rollId); else if (p.fabricId) openFabric(p.fabricId); });
    // 入荷登録（AC-U-I-*）
    $('fabric-intake').addEventListener('click', openIntake);
    $('intake-back').addEventListener('click', function () { var it = state.intake; var fid = it ? it.fabricId : state.fabricId; if (fid) openFabric(fid); else loadList(); });
    $('count-minus').addEventListener('click', function () { intakeChange(function (x) { x.form.count = L.countStep(x.form.count, -1); x.form.lengths = L.lengthsForCount(x.form.lengths, x.form.count, x.std); x.reached = Math.min(x.reached, x.form.count - 1); }); });
    $('count-plus').addEventListener('click', function () { intakeChange(function (x) { x.form.count = L.countStep(x.form.count, 1); x.form.lengths = L.lengthsForCount(x.form.lengths, x.form.count, x.std); }); });
    [['in-date', 'receivedDate'], ['in-supplier', 'supplier'], ['in-project', 'projectNo'], ['in-note', 'note']].forEach(function (x) {
      $(x[0]).addEventListener('input', function (e) { var it = state.intake; if (!it || intakeLocked()) return; it.form[x[1]] = e.target.value; it.touched = true; });
    });
    $('intake-to-lengths').addEventListener('click', function () { var it = state.intake; if (it && !intakeLocked()) { it.step = 0; renderIntake(); } });
    $('intake-next').addEventListener('click', intakeNext);
    $('intake-prev').addEventListener('click', intakePrev);
    $('intake-edit').addEventListener('click', intakePrev);
    $('intake-send').addEventListener('click', sendRegister);
    // ページが前に戻ったとき、待ちの上限を過ぎた呼び出しを、その場でやめる（AC-U-I-9）
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') expireOverdueCalls(); });
    var radios = document.getElementsByName('save-type');
    for (var i = 0; i < radios.length; i++) {
      radios[i].addEventListener('change', function (e) { var dr = state.roll && draftOf(state.roll.rollId); if (dr && !editLocked()) { dr.chosen = e.target.value; } renderRoll(); });
    }
    $('reason').addEventListener('input', function (e) { var dr = state.roll && draftOf(state.roll.rollId); if (dr && !editLocked()) dr.reason = e.target.value; $('save').disabled = !L.canSave(saveState()); });
    var devButtons = document.querySelectorAll('button[data-dev]');
    for (var j = 0; j < devButtons.length; j++) {
      devButtons[j].addEventListener('click', function (e) {
        var f = DEV[e.currentTarget.getAttribute('data-dev')];
        if (!f) return;
        if (devRunning()) { devOut(['ほかの道具が動いています。終わるまで待ってください']); return; } // 続けて保存・読むの間は、ほかの印を送らない
        f();
      });
    }
    if (dev && $('dev-photo')) $('dev-photo').addEventListener('change', function (e) { var f = e.target.files && e.target.files[0]; devPhoto(f); e.target.value = ''; }); // 同じ写真を続けて選べるように空に戻す
    // 結果の分からない保存（別の本人に残したものを含む）があるまま閉じようとしたら止める（AC-U-Q-12）
    window.addEventListener('beforeunload', function (e) { if (state.pending || state.aside.length > 0 || (state.intake && state.intake.touched)) { e.preventDefault(); e.returnValue = ''; } }); // 入荷登録の入力の途中も止める（AC-U-I-8）
    msg('');
    result('');
    renderFooter();
    renderDetails();
    renderPendingBar();
    initSignIn();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
