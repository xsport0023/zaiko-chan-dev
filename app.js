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
    drafts: {}, // ロールごとの入力の下書き { adjusted, chosen, reason, base }
    // 結果の分からない保存: { sub, operationId, payload, rollId, label, phase: 'sending'|'unknown'|'resendable', sends, seq, inflight }
    pending: null,
    aside: [], // 別の本人がサインインしたときに残した前の本人の保存（{ sub, operationId } だけ）
    last: { code: '', v: '', operationId: '' },
  };

  // ---- 小さな道具 ----
  function $(id) { return document.getElementById(id); }
  function setText(id, s) { $(id).textContent = s === null || s === undefined ? '' : String(s); }
  function show(id, on) { $(id).hidden = !on; }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  function msg(s) { setText('msg', s); show('msg', !!s); }
  function result(s) { setText('result', s); show('result', !!s); }
  function textOf(v) { return v === null || v === undefined ? '' : String(v); }
  function randomBytes() { var b = new Uint8Array(16); window.crypto.getRandomValues(b); return b; }
  function draftOf(rollId) { return Object.prototype.hasOwnProperty.call(state.drafts, rollId) ? state.drafts[rollId] : null; }
  function busySaving() { return !!state.pending && state.pending.inflight === true; }
  function canAct() { return state.authed && !state.signing; } // 受け口へ読み取り・保存・照会を送ってよいか（区切りの内で、サインインが通っている）
  function editLocked() { return !canAct() || busySaving() || state.navLoading || !!state.pending; }

  // ---- 受け口への呼び出し ----
  // 返す: { gen, transport: 'response', reply } か { gen, transport: 'timeout' | 'network' | 'unexpected' }
  function callApi(body) {
    var gen = state.gen;
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, L.WAIT_MS);
    return fetch(cfg.gasUrl, {
      method: 'POST', body: JSON.stringify(body), redirect: 'follow', credentials: 'omit', cache: 'no-store', signal: controller.signal,
    }).then(function (res) {
      return res.text();
    }).then(function (text) {
      var d = null;
      try { d = JSON.parse(text); } catch (e) { d = null; }
      if (!L.isReply(d)) return { gen: gen, transport: 'unexpected' };
      return { gen: gen, transport: 'response', reply: d };
    }, function (err) {
      return { gen: gen, transport: err && err.name === 'AbortError' ? 'timeout' : 'network' };
    }).then(function (r) {
      clearTimeout(timer);
      return r;
    });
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
  function navRead(body, handle) {
    if (!canAct()) return Promise.resolve(false);
    state.nav += 1;
    var n = state.nav;
    state.navLoading = true;
    state.navTarget = body.kind + ':' + (body.rollId || body.fabricId || '');
    msg('読んでいます…');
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
        renderAll(); // ボタンの押せる・押せないを今の状態に合わせ直す
        return false;
      }
      msg('');
      var done = handle(r);
      renderAll();
      return done === undefined ? true : done;
    });
  }

  // ---- 画面の切り替え ----
  var VIEWS = ['list', 'fabric', 'roll', 'admin'];
  function showView(name) {
    state.view = name;
    VIEWS.forEach(function (v) { show('view-' + v, v === name); });
    show('dev', dev && state.token !== null && name === 'roll'); // 試験の道具はロール詳細でだけ使える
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
  function denyAdmin() {
    state.adminAllowed = false;
    show('to-admin', false);
    clear($('admin-list'));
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
    if (state.pending) state.aside.push({ sub: state.pending.sub, operationId: state.pending.operationId });
    state.pending = null;
    state.gen += 1;
    state.nav += 1; state.navLoading = false;
    state.user = null; state.adminAllowed = false; state.resumeView = null; state.firstToken = null;
    show('to-admin', false);
    state.fabricId = null; state.rollId = null; state.roll = null; state.rollEpoch = undefined;
    state.drafts = {};
    state.last = { code: '', v: '', operationId: '' };
    ['fabric-list', 'roll-list', 'roll-fields', 'admin-list', 'steps'].forEach(function (id) { clear($(id)); });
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
    state.authed = false;
    state.nav += 1; state.navLoading = false; state.navTarget = null; // 待っている読み取りを捨て、待ちの印を戻す
    var p = state.pending;
    if (p) { p.inflight = false; if (p.phase === 'sending') p.phase = 'unknown'; } // 保存の返事は捨てた。結果は、通ったあと元の ID で照会して決める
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
      state.user = d && d.user ? d.user : null;
      state.authed = true;
      var isAdmin = !!state.user && state.user.role === 'admin';
      state.adminAllowed = isAdmin;
      setText('who', state.user ? textOf(state.user.displayName) + '（' + (isAdmin ? '管理者' : '現場') + '）' : '');
      // 権限を受け取った時点で、その権限で見てはいけないものを消す（C2-R14）
      show('to-admin', isAdmin);
      if (!isAdmin) clear($('admin-list'));
      show('signin', false);
      msg('');
      // 前に残した、この本人の保存は、受け口がサインインを通したあとで戻す（操作 ID だけ。照会で結果を決める ── C2-R8）
      if (!state.pending) {
        for (var i = 0; i < state.aside.length; i++) {
          if (state.aside[i].sub === state.sub) {
            var a = state.aside.splice(i, 1)[0];
            state.pending = { sub: a.sub, operationId: a.operationId, payload: null, rollId: null, label: null, phase: 'unknown', sends: 0, seq: 0, inflight: false };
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
        if (back === 'admin' && isAdmin) return openAdmin();
        return loadList();
      });
    });
  }

  // ---- 生地一覧（AC-U-R-1・AC-U-R-2） ----
  function loadList() {
    if (!canAct() || !leaveRollOk()) return Promise.resolve(false);
    return navRead({ kind: 'listFabrics' }, function (r) {
      var list = $('fabric-list');
      clear(list);
      var fabrics = (dataOf(r) && dataOf(r).fabrics) || [];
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
      if (fabrics.length === 0) msg('生地がありません');
      show('to-admin', state.adminAllowed);
      showView('list');
    });
  }

  // ---- 生地詳細（AC-U-R-3） ----
  function openFabric(fabricId) {
    if (!canAct() || !leaveRollOk()) return Promise.resolve(false);
    return navRead({ kind: 'getFabric', fabricId: fabricId }, function (r) {
      state.fabricId = fabricId;
      var d = dataOf(r) || {};
      var f = d.fabric || {};
      setText('fabric-title', textOf(f.fabricName) + '（' + textOf(f.fabricCode) + '）');
      setText('fabric-summary', L.fabricSummaryText(f));
      var list = $('roll-list');
      clear(list);
      (d.rolls || []).forEach(function (roll) {
        var li = document.createElement('li');
        var b = document.createElement('button');
        b.type = 'button';
        var head = document.createElement('div'); head.className = 'label'; head.textContent = textOf(roll.rollLabel) + '　' + L.unitsText(roll.remainingUnits);
        var sub = document.createElement('div'); sub.className = 'muted'; sub.textContent = L.rollStatusText(roll.status);
        b.appendChild(head); b.appendChild(sub);
        b.addEventListener('click', function () { openRoll(roll.rollId); });
        li.appendChild(b);
        list.appendChild(li);
      });
      showView('fabric');
    });
  }

  // ---- ロール詳細と残量の保存（AC-U-R-4・AC-U-R-5・§4） ----
  // 返す: 読めたら true（Promise）。そのロールの下書きがあれば出す（無ければ今の残量から始める）
  function openRoll(rollId) {
    if (!canAct() || (state.rollId !== rollId && !leaveRollOk())) return Promise.resolve(false);
    return navRead({ kind: 'getRoll', rollId: rollId }, function (r) {
      var d = dataOf(r) || {};
      state.rollId = rollId;
      state.roll = d.roll || null;
      state.rollEpoch = typeof r.reply.epoch === 'number' ? r.reply.epoch : undefined; // 世代は表示中のデータと組にして持つ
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
    });
  }

  function renderRoll() {
    var roll = state.roll;
    if (!roll || state.view !== 'roll') return;
    setText('roll-title', textOf(roll.fabricName) + '　' + textOf(roll.rollLabel)); // 生地名とロール番号をいつも見える所に
    var dl = $('roll-fields');
    clear(dl);
    [['生地の記号', textOf(roll.fabricCode)], ['メーカー品番', textOf(roll.makerItemNo)], ['入荷時長さ', L.unitsText(roll.initialUnits)],
      ['残量', L.unitsText(roll.remainingUnits)], ['状態', L.rollStatusText(roll.status)], ['入荷日', textOf(roll.receivedDate)],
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
    $('roll-reload').disabled = state.navLoading || busySaving();
  }

  // 保存ボタンを押せるかの判断に渡すもの（logic.js の canSave）
  function saveState() {
    var roll = state.roll;
    var dr = roll ? draftOf(roll.rollId) : null;
    return {
      editable: L.rollEditable(roll, state.rollEpoch) && !!dr && state.view === 'roll', epoch: state.rollEpoch,
      current: roll ? roll.remainingUnits : undefined, adjusted: dr ? dr.adjusted : undefined, chosen: dr ? dr.chosen : null, reason: dr ? dr.reason : '',
      busy: !canAct() || state.navLoading || busySaving(), pending: state.pending,
    };
  }

  function save() {
    var roll = state.roll;
    if (!L.canSave(saveState())) return;
    var dr = draftOf(roll.rollId);
    var operationId = L.newOperationId(state.rollEpoch, Date.now(), randomBytes());
    var payload = L.savePayload({ operationId: operationId, roll: roll, adjusted: dr.adjusted, chosen: dr.chosen, reason: dr.reason });
    state.pending = { sub: state.sub, operationId: operationId, payload: payload, rollId: roll.rollId, label: textOf(roll.fabricName) + ' ' + textOf(roll.rollLabel), base: roll.remainingUnits, phase: 'sending', sends: 0, seq: 0, inflight: false };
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
    return callApi(withToken(body)).then(function (r) {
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
    msg('保存しています…');
    return sendForPending(p, p.payload, function (r) {
      var o = L.saveOutcome(r.transport, codeOf(r), dataOf(r));
      o.resent = resent;
      return o;
    });
  }

  // 結果を確かめる（同じ操作 ID で照会 ── §5）。返す: Promise
  function checkResult() {
    var p = state.pending;
    if (!canAct() || !p || p.inflight) return Promise.resolve();
    msg('確かめています…');
    return sendForPending(p, { kind: 'query', operationId: p.operationId }, function (r) {
      var o = L.queryOutcome(r.transport, codeOf(r), dataOf(r));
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
      if (f.keep === 'resendable' && !p.payload) { state.pending = null; text = L.TEXT.notReceivedNoBody; }
    } else {
      state.pending = null;
    }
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
    if (f.signin) needSignin(o.text); else msg('');
    if (f.reload && p.rollId) {
      var shown = !!state.roll && state.roll.rollId === p.rollId;
      // 表示中のロールは古くなった。読み直せるまで変えられないようにする（世代を外すと保存の欄が隠れる ── AC-U-R-5）
      if (shown) state.rollEpoch = undefined;
      // 自動の読み直しは、利用者がほかへ移り始めていないときだけ（C2-R15）。
      // そのロールを読んでいる途中なら（読み直し・帯から開いた など）、保存のあとの残量で出し直す（先に送った読み取りは保存の前の残量かもしれない）
      var readingIt = state.navLoading && state.navTarget === 'getRoll:' + p.rollId;
      if (readingIt || (shown && state.view === 'roll' && !state.navLoading)) openRoll(p.rollId);
    }
    renderAll();
  }

  // 未保存のまま離れるときの確かめ（AC-U-W-11）。読み取りを待つ間は編集を止めているので、確かめは移り始めに 1 回で足りる
  function leaveRollOk() {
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
      clear(list);
      // 導線の許しが無ければ、受け口が成功を返しても開かない（C2-R20）。許しが無いのは、同じ区切りの中で拒否を受けたあと・現場として通ったとき
      //（開発用の印から開いた場合も）。開けるのは、受け口が管理者としてサインインを通したあと
      if (!state.adminAllowed) { msg(L.TEXT.forbidden); return false; }
      var ops = (dataOf(r) && dataOf(r).operations) || [];
      ops.forEach(function (op) {
        var li = document.createElement('li');
        var div = document.createElement('div');
        div.style.padding = '6px 10px';
        div.textContent = L.opKindText(op.kind) + '　対象 ' + textOf(op.target) + '　' + L.opStatusText(op.status) + '　始めた時刻 ' + textOf(op.startedAt);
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
    setText('pending-text', '結果を確かめていない保存があります' + (p.label && canAct() ? '（' + p.label + '）' : '') + '。このページを閉じると確かめられなくなります。');
    $('check').disabled = p.inflight || !canAct(); // サインインが通るまで照会しない（区切り）
    show('resend', p.phase === 'resendable' && !!p.payload);
    $('resend').disabled = p.inflight || !canAct();
    show('pending-open', !!p.rollId && !(state.view === 'roll' && state.roll && state.roll.rollId === p.rollId));
    $('pending-open').disabled = !canAct();
  }
  function renderDetails() {
    setText('detail-text', '符号: ' + textOf(state.last.code) + '\n受け口の版: ' + textOf(state.last.v) + '\n操作 ID: ' + textOf(state.last.operationId) +
      (state.roll ? '\nロール: ' + textOf(state.roll.rollId) + '（更新番号 ' + textOf(state.roll.version) + '・世代 ' + textOf(state.rollEpoch) + '）' : ''));
  }
  function renderFooter() {
    setText('version', '画面 ' + L.UI_VERSION + '　受け口 ' + (state.last.v || '─'));
  }
  function renderAll() { renderRoll(); renderPendingBar(); renderDetails(); }

  // ---- 開発用の印（手順書 §2。?dev=1 のときだけ） ----
  function devOut(lines) { setText('dev-out', lines.join('\n')); }
  function devSaveBody(opId) {
    var dr = draftOf(state.roll.rollId);
    return L.savePayload({ operationId: opId, roll: state.roll, adjusted: dr.adjusted, chosen: dr.chosen, reason: dr.reason });
  }
  function devReady() {
    if (!canAct()) return false;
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
      var p = { sub: state.sub, operationId: opId, payload: devSaveBody(opId), rollId: roll.rollId, label: textOf(roll.fabricName) + ' ' + textOf(roll.rollLabel), phase: 'sending', sends: 1, seq: 1, inflight: true };
      state.pending = p;
      state.last.operationId = opId;
      result('');
      msg('保存しています…（返事は捨てます）');
      renderAll();
      callApi(withToken(p.payload));
      setTimeout(function () {
        if (gen !== state.gen) return;
        if (state.pending === p && p.seq === 1) { p.inflight = false; applySaveOutcome(p, L.saveOutcome('discarded', undefined), { transport: 'discarded' }); }
        devOut(['返事を捨てた: ' + opId]);
      }, L.WAIT_MS);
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
    $('pending-open').addEventListener('click', function () { if (state.pending && state.pending.rollId) openRoll(state.pending.rollId); });
    var radios = document.getElementsByName('save-type');
    for (var i = 0; i < radios.length; i++) {
      radios[i].addEventListener('change', function (e) { var dr = state.roll && draftOf(state.roll.rollId); if (dr && !editLocked()) { dr.chosen = e.target.value; } renderRoll(); });
    }
    $('reason').addEventListener('input', function (e) { var dr = state.roll && draftOf(state.roll.rollId); if (dr && !editLocked()) dr.reason = e.target.value; $('save').disabled = !L.canSave(saveState()); });
    var devButtons = document.querySelectorAll('button[data-dev]');
    for (var j = 0; j < devButtons.length; j++) {
      devButtons[j].addEventListener('click', function (e) { var f = DEV[e.currentTarget.getAttribute('data-dev')]; if (f) f(); });
    }
    // 結果の分からない保存（別の本人に残したものを含む）があるまま閉じようとしたら止める（AC-U-Q-12）
    window.addEventListener('beforeunload', function (e) { if (state.pending || state.aside.length > 0) { e.preventDefault(); e.returnValue = ''; } });
    msg('');
    result('');
    renderFooter();
    renderDetails();
    renderPendingBar();
    initSignIn();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
