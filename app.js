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
 * 保存を待たずに次へ（計画 zc-2026-12-s2c2 の C0 ①・② ── C-2・D-1・D-2・D-4）:
 *  - 保存を押したら、返事を待たずにその生地の詳細へ戻る（前に読んだ中身を出し、保存の結果が出たら読み直す）。ほかのロールを開いて合わせてよい。
 *  - 結果を待つ保存は 1 つだけ（1-1）。結果が決まるまで、次の保存・入荷登録は送れない（保存ボタンの下に「前の保存の結果を待っています」）。
 *    結果を待っているロールは読むだけ（1-4）。
 *  - 成功は結果の欄に 4 秒だけ出す。失敗と決まった・受け付けられなかった（送り直せないもの）は、そのロールを見ていなければ赤い知らせ（notice）に出し、
 *    そのロールを開くまで消さない（1-2）。送り直せる・結果が分からないものは今の帯（pending-bar）のまま。
 *  - 結果を待つ保存の操作 ID・ロール名・本人は端末（localStorage）に残し、ページを閉じても次に同じ本人で入ったら照会する（1-3）。
 *  - サインインは前に使ったアカウントで自動で試す（auto_select・prompt。ボタンも残す）。「別のアカウントに替える」で自動を止める（2-1・2-2）。
 *  - 減らしたら種別は「使用」から始め、保存ボタンの文に種別を出す（2-3）。
 *
 * 復元と要確認の印（計画 zc-2026-12-s3b ── 段 3 の補遺 第9版 §8.4・§10・§14 の 7）:
 *  - ロールの履歴の行に、受け口が restorable を真で付けた行だけ「この変更の前へ戻す」を出す（押せない行は理由を短く出す）。
 *    押すとプレビュー（getRestorePreview）を読み、取り消す変更・戻したあとの残量を出す。戻せるときだけ理由の欄と「戻す」を出す。
 *    操作 ID はプレビューの返事の epoch で作り、照合の値（previewDigest）を添えて送る。答えの扱いは残量の保存と同じ仕組み（state.pending に kind: 'restore'）。
 *  - 管理者の確認の一覧の下に、要確認の印（listReviewFlags）を出す。作り途中・確認中でない印だけ「確認済みにする」（メモは任意）。kind: 'resolve'。
 *  - 端末に残す種類は storeKind（ロールを対象にする書き込みと、確認済みにする）。確認済みにするの対象の ID は印の ID（flagId）。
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
    histAfterNav: null, // { n, rollId }: 番号 n の画面の読み取り（そのロールの読み直し）が終わったら、履歴を先頭から読む（R3-1）。同じロールの読み取りが後から始まったら、その番号へ引き継ぐ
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
    rollEdits: {}, // ロールごとの 2 つの操作の入力 { mode: 'initial'|'info'|null, initial, info: { receivedDate, supplier, projectNo, note }, infoBase（開いた時点の値）, reasons: { initial, info }, keeps: { initial, info }（残す印 ── 3-1） }（C0 ④ 4-3・4-4。サインインし直しでは保ち、本人を替えたら消す）
    // 結果の分からない保存・入荷登録・入荷時長さの訂正・付帯情報の編集: { kind: 'save'|'register'|'correct'|'edit', sub, operationId, payload, rollId, fabricId, label, phase: 'sending'|'unknown'|'resendable', sends, seq, inflight }
    pending: null,
    aside: [], // 別の本人がサインインしたときに残した前の本人の保存（{ sub, operationId } だけ）
    last: { code: '', v: '', operationId: '' },
    rereadPrompt: null, // 結果の欄に出している読み直しを促す文の印 { rollId }（AC-U-W-14。読み直しが通ったら消す）
    memo: { list: null, fabric: {}, roll: {} }, // 前に読んだ中身 { data, at }（S-5。画面の記憶の中だけ）
    shownAt: { list: null, fabric: null, roll: null }, // 出している一覧・生地・ロールの中身を受け取った時刻（一覧: 数 ／ 生地・ロール: { id, at }）。前に読んだ中身として持たない（形が欠けた）中身も、出したら持つ（対応表 §11.2 ── Codex tg-s2c2-ui-v2 第1巡 UI-V2-R1-2）
    cacheMark: null, // 前に読んだ中身を出している印 { target, at, failed, afterSave }（AC-U-C-2・AC-U-C-4）
    notices: [], // 失敗と決まった保存の知らせ [{ rollId, text, gone }]（C-2 の 1-2。ロールごとに 1 つ。そのロールを開くまで消さない）
    asideCheck: null, // 残した保存を続けて照会している間の約束（サインインの直後の画面の読み取りを待たせる）
    noAutoPrompt: false, // 「別のアカウントに替える」を押してから・本人の拒否を受けてから、次にサインインが通るまで、自動のサインインを試さない（AC-U-S-6・UI-R2-4）
    afterSave: null, // 保存を送って戻った生地の ID（保存の結果が出たら、その生地の詳細を読み直す ── 2-4）
    resultSeq: 0, // 結果の欄を書き換えた回（成功の文を 4 秒で消すとき、あとで書き換えていれば消さない）
    hist: { seq: 0, target: null, gen: null }, // 履歴の読み取りの番号（いちばん新しいものだけを出す）と、待っている先（'roll:R1' など）と、送った区切り
    histShown: null, // 出している履歴の先（'roll:R1' ・ 'fabric:F1'）
    histRoll: null, // ロールの履歴の窓と続き { rollId, window, unavailable, last（いちばん古く出した行の ID）, more }（段 3 の補遺 §8.1）
    restore: null, // 復元の入力 { rollId, targetHistoryId, data（プレビューの返事）, loading, problem, reason, seq }（§8.4）
    flags: { seq: 0, epoch: undefined, items: [], more: false, form: null, memo: '', note: '' }, // 要確認の印の一覧（§8.2）と、確認済みにする入力 form: { flagId, label }
  };

  // ---- 小さな道具 ----
  function $(id) { return document.getElementById(id); }
  function setText(id, s) { $(id).textContent = s === null || s === undefined ? '' : String(s); }
  function show(id, on) { $(id).hidden = !on; }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  function msg(s) { setText('msg', s); show('msg', !!s); }
  function result(s) { state.resultSeq += 1; state.rereadPrompt = null; setText('result', s); show('result', !!s); clear($('result-rolls')); show('result-rolls', false); } // 文を書き換えたら、読み直しを促す文の印と、登録で作ったロールの道も外す
  function textOf(v) { return v === null || v === undefined ? '' : String(v); }
  function randomBytes() { var b = new Uint8Array(16); window.crypto.getRandomValues(b); return b; }
  function draftOf(rollId) { return Object.prototype.hasOwnProperty.call(state.drafts, rollId) ? state.drafts[rollId] : null; }
  // 残量に未保存の調整がある（訂正と混ぜない ── C0 4-3）
  function draftUnsaved(roll) { var dr = roll ? draftOf(roll.rollId) : null; return !!dr && typeof roll.remainingUnits === 'number' && dr.adjusted !== roll.remainingUnits; }
  function busySaving() { return !!state.pending && state.pending.inflight === true; }
  function canAct() { return state.authed && !state.signing; } // 受け口へ読み取り・保存・照会を送ってよいか（区切りの内で、サインインが通っている）
  // ---- 前に読んだ中身（S-5） ----
  function memoPut(kind, id, data) { var e = { data: data, at: Date.now() }; if (kind === 'list') state.memo.list = e; else state.memo[kind][id] = e; }
  function memoGet(kind, id) { if (kind === 'list') return state.memo.list; return Object.prototype.hasOwnProperty.call(state.memo[kind], id) ? state.memo[kind][id] : null; }
  function setCacheMark(m) { state.cacheMark = m; setText('cache-note', m ? L.cacheNoteText(m.at, m.failed, m.afterSave === true) : ''); show('cache-note', !!m); }
  // いま出している画面の読み取りの先（navTarget と同じ形）。その画面を開き直すときは前の中身を出し直さない
  function shownTarget() {
    if (state.view === 'list') return 'listFabrics:';
    if (state.view === 'fabric') return 'getFabric:' + (state.fabricId || '');
    if (state.view === 'roll') return 'getRoll:' + (state.rollId || '');
    return null;
  }
  // 変えられないとき。保存の結果を待つ間もほかのロールは変えてよい（C-2 の 1-1）── 結果を待つロールは rollPending で別に止める（1-4）。
  // 入荷登録の結果を待つ間は今のとおり止める（C-2 は残量の保存だけ）
  function editLocked() { return !canAct() || state.navLoading || devRunning() || registerPending(); }
  function registerPending() { return !!state.pending && state.pending.kind === 'register'; }
  function rollPending(rollId) { var p = state.pending; return !!p && p.kind !== 'register' && !!p.rollId && p.rollId === rollId; } // そのロールの保存・訂正・編集の結果を待っている（読むだけ ── 1-4・4-5）
  // 端末に残す種類（段 3 の補遺 §14 の 7 の補い）: ロールを対象にする書き込みと、確認済みにする（対象は印の ID）
  // ★ 端末に残す種類は別の一覧で持つ（ロールを対象にする書き込みの種類を足しても、端末に残す種類は増えない）
  var STORE_KINDS = ['save', 'correct', 'edit', 'restore', 'resolve'];
  function storeKind(kind) { return STORE_KINDS.indexOf(kind) >= 0; }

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
    // 履歴を先頭から読む約束（R3-1）: 同じロールの読み取りが後から始まったら引き継ぎ、別の先へ移り始めたら外す
    if (state.histAfterNav) { if (target === 'getRoll:' + state.histAfterNav.rollId) state.histAfterNav.n = n; else state.histAfterNav = null; }
    var mark = state.cacheMark;
    // 印の付いた画面の新しい中身は、この読み取りが追い越したので来ない（別の先）／ 同じ先を読み直す
    if (mark) setCacheMark({ target: mark.target, at: mark.at, failed: mark.target !== target });
    msg('読んでいます…');
    if (memo && memo.entry && target !== shownTarget()) { memo.show(memo.entry.data, memo.entry.at); setCacheMark({ target: target, at: memo.entry.at, failed: false }); }
    renderAll();
    return callApi(withToken(body)).then(function (r) {
      if (n !== state.nav) {
        // 古い読み取りの返事（あとで別の読み取りを送った）。画面と文には効かせないが、同じ区切りの中の権限の拒否だけは、
        // 返事の順と別に導線へ効かせる（C2-R19）。区切りの前の拒否は fresh で捨てる（サインインし直しで受け取った権限を取り消さない）
        if (fresh(r) && L.readOutcome(r.transport, codeOf(r)).kind === 'forbidden') denyAdmin();
        return false;
      }
      state.navLoading = false; state.navTarget = null; // いちばん新しい読み取りの返事が来た
      var histAfter = !!state.histAfterNav && state.histAfterNav.n === n; // この読み取りのあとに履歴を先頭から読む約束（rereadRollAndHistory ── R3-1）。いちばん新しい読み取りの返事で外す（成功・失敗とも）
      state.histAfterNav = null;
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
      // 画面に出せる形か: 印を付けた画面の読み取りなら valid（形すべて）を見る。印が無くても ident（ロール ── 送った先のものと分かり、見分ける欄がそろう）を見る
      // （出している画面によらない ── AC-U-R-4・Codex tg-s2c2-ui-v2 第3巡 UI-V2-R3-1）。外れたら今の画面を保って読めなかったときと同じにする
      var marked = !!state.cacheMark && state.cacheMark.target === target;
      if (memo && ((marked && memo.valid && !memo.valid(r)) || (memo.ident && !memo.ident(r)))) {
        readFailed(L.readOutcome('unexpected'));
        if (marked) setCacheMark({ target: target, at: state.cacheMark.at, failed: true });
        renderAll();
        return false;
      }
      msg('');
      var done = handle(r);
      if (histAfter && done !== false && body.kind === 'getRoll' && state.view === 'roll' && state.roll && state.roll.rollId === body.rollId &&
        state.histShown !== 'roll:' + body.rollId && !histLoading('roll:' + body.rollId)) loadHistory('roll'); // 利用者が先に「履歴を見る」を押していれば重ねない
      renderAll();
      return done === undefined ? true : done;
    });
  }

  // ---- 画面の切り替え ----
  var VIEWS = ['list', 'fabric', 'roll', 'admin', 'intake'];
  function showView(name) {
    // 履歴を押した画面（ロール詳細・生地詳細）から別の種類の画面へ移った: 待っている履歴の返事も、出している履歴（読めなかった文を含む）も使わない
    // （AC-U-H-1 ── Codex tg-s2c2-ui2 第1巡 UI2-R1-1）。同じ種類の画面の描き直しでは保つ（別のロール・別の生地へ移ったときは、描くところで消す）
    var hk = state.hist.target || state.histShown;
    if (hk && hk.slice(0, hk.indexOf(':')) !== name) clearHistory();
    if (name !== 'roll' && name !== 'signin') { dropUnsentRollEdits(null); dropRestore(); } // 復元の入力も閉じる（結果を待つ間は持つ） // 別の種類の画面へ移った: 送っていない訂正・編集の入力を捨てる（サインインの画面は区切りなので保つ ── C3UI-R2-2）
    state.view = name;
    setCacheMark(null); // 画面を出し直した: 前に読んだ中身を出すときは、出したあとで印を付け直す
    VIEWS.forEach(function (v) { show('view-' + v, v === name); });
    show('dev', dev && state.token !== null && name !== 'admin'); // 試験の道具は一覧・生地詳細・ロール詳細で使える（保存の印はロール詳細でだけ働く ── devReady）
    renderPendingBar();
  }
  // 受け口が期限切れ・トークンの形の拒否で断った: ここから、サインインが通るまで何も送らない（画面は残して変えさせない ── 入力は下書きに残る）
  // noPrompt: 自動のサインインを試さない（「別のアカウントに替える」── 同じアカウントで自動で入り直さないように）
  function needSignin(text, noPrompt) {
    state.authed = false;
    if (state.view !== 'signin') state.resumeView = state.view;
    msg(text);
    show('signin', true);
    setText('signin-text', text);
    show('switch-account', false);
    if (!noPrompt && !state.noAutoPrompt) tryPrompt(); // 期限切れのあとも、前に使ったアカウントで自動で入り直せるか試す（C0 ② 2-1）。別のアカウントに替える途中は試さない
  }
  // 受け口が管理者の画面を拒んだ（いまの区切りの中で）: あとの一覧でも導線を出さない（C2-R17・R19）。戻すのは、受け口が管理者としてサインインを通したときだけ
  // 導線と管理者の一覧の表示にそろえて効かせる（C2-R20）: 一覧の中身はいつも消し、管理者の一覧を見ていれば閉じて拒否の文を出す
  // （受け口が期限切れで断ったあと、残していた管理者の一覧も閉じる ── 拒否は受け口の答え）
  // 管理者の一覧の中身（項目と、T を読めないときの文）を消す
  function clearAdmin() {
    clear($('admin-list'));
    setText('admin-unjudged', '');
    show('admin-unjudged', false);
    state.flags.seq += 1; state.flags.items = []; state.flags.more = false; state.flags.note = ''; state.flags.loading = false; // 待っている印の一覧の返事も出さない（その返事は待ちの印を外さないので、ここで外す）
    if (!(state.pending && state.pending.kind === 'resolve')) state.flags.form = null;
    clear($('flag-list'));
    renderFlags();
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
    if (state.view === 'signin' && $('signin').hidden) { clear($('fabric-list')); state.shownAt.list = null; showView('list'); }
  }

  // ---- サインイン（AC-U-S-1〜S-5） ----
  function initSignIn() {
    if (!cfg.clientId || !cfg.gasUrl) { setText('signin-text', '設定が足りないため、サインインできません'); return; }
    if (!(window.google && window.google.accounts && window.google.accounts.id)) { setTimeout(initSignIn, 300); return; }
    // 前に使ったアカウントで自動のサインイン（C0 ② 2-1 ── D-1。2026-12-10 の試しで、iPhone の Chrome で操作なしで入れた）。ボタンも残す（自動で入れないときの道）
    window.google.accounts.id.initialize({ client_id: cfg.clientId, callback: onCredential, auto_select: true, ux_mode: 'popup' });
    window.google.accounts.id.renderButton($('g-button'), { type: 'standard', size: 'large', text: 'signin_with' });
    tryPrompt();
  }
  // 自動のサインインを試す（Google の部品が無い・呼べないときは何もしない ── ボタンで入れる）
  function tryPrompt() {
    try { var id = window.google && window.google.accounts && window.google.accounts.id; if (id && typeof id.prompt === 'function') id.prompt(); } catch (e) { /* ボタンで入れる */ }
  }
  // 別のアカウントに替える（C0 ② 2-2）: 自動の選びを止め、サインインの画面を出す（ボタンで選ぶ）。本人が替わったときの扱いは onCredential の switchPerson のまま
  function switchAccount() {
    try { var id = window.google && window.google.accounts && window.google.accounts.id; if (id && typeof id.disableAutoSelect === 'function') id.disableAutoSelect(); } catch (e) { /* ボタンは出す */ }
    state.noAutoPrompt = true;
    needSignin('別のアカウントでサインインしてください（同じアカウントなら、そのまま続けられます）', true);
    renderAll();
  }

  // 前に残した、いまの本人の保存を 1 つ、結果を待つ保存に戻す（操作 ID だけ。照会で結果を決める ── C2-R8）。戻したら true
  function takeAside() {
    if (state.pending) return false;
    for (var i = 0; i < state.aside.length; i++) {
      if (state.aside[i].sub === state.sub) {
        var a = state.aside.splice(i, 1)[0];
        if (!(a.kind === 'save' || a.kind === 'register' || a.kind === 'correct' || a.kind === 'edit' || a.kind === 'restore' || a.kind === 'resolve')) { i--; continue; } // 知らない種類は保存に倒さず落とす（C0 3-2）
        state.pending = { kind: a.kind, sub: a.sub, operationId: a.operationId, payload: null, rollId: a.rollId || null, flagId: a.flagId || null, fabricId: null, label: a.label || null, phase: 'unknown', sends: 0, seq: 0, inflight: false, fromStore: !!a.fromStore };
        return true;
      }
    }
    return false;
  }
  // 結果を待つ保存が決まって手放したあと、同じ本人の残した保存がまだあれば、それを結果を待つ保存に戻して照会する（Codex 第2巡 UI-R2-2。
  // 戻すまで新しい保存・入荷登録は送れない ── 結果を待つ保存は 1 つまで）
  function nextAside() {
    if (state.pending || !canAct()) return;
    storeLoad();
    if (!takeAside()) return;
    var c = checkResult();
    state.asideCheck = c; // サインインの直後なら、この照会が決まるまで画面を読まない（AC-U-S-4 の「まず照会」）
    c.then(function () { if (state.asideCheck === c) state.asideCheck = null; });
  }

  // 本人が替わったとき: 前の本人の画面・入力・結果・帯・「詳しく」をまとめて消し、前の本人には操作 ID だけを残す（AC-U-S-4）
  function switchPerson() {
    // 前の本人に残すのは、受け口へ送り始めた保存だけ。送りを待っていただけの保存は送っていないので、照会へ回さない（第2巡 R2-1）
    if (state.pending && state.pending.transmitted !== false) state.aside.push({ sub: state.pending.sub, operationId: state.pending.operationId, kind: state.pending.kind, label: state.pending.label || null, rollId: state.pending.rollId || null, flagId: state.pending.flagId || null, fromStore: !!state.pending.fromStore }); // 残すのは操作 ID と、どのロールかの名前だけ（本文は残さない ── AC-U-W-15。補遺 §2.3 の 3・AC-U-S-4 ── Codex 第2巡 R2-2）
    state.pending = null;
    state.notices = []; state.afterSave = null; // 前の本人の知らせ・戻り先を残さない（AC-U-S-4）
    clearHistory(); // 前の本人の履歴の表示を残さない（AC-U-C-1）
    state.gen += 1;
    devSeparate();
    state.nav += 1; state.navLoading = false; state.histAfterNav = null;
    state.user = null; state.adminAllowed = false; state.resumeView = null; state.firstToken = null;
    show('to-admin', false);
    state.fabricId = null; state.rollId = null; state.roll = null; state.rollEpoch = undefined;
    state.drafts = {};
    state.rollEdits = {}; // 前の本人の 2 つの操作の入力を残さない（C0 ③ 3-1 の最後の行）
    state.restore = null; state.histRoll = null; // 前の本人の復元の入力・履歴の窓を残さない
    state.flags = { seq: state.flags.seq + 1, epoch: undefined, items: [], more: false, form: null, memo: '', note: '' }; // 前の本人の印の一覧を残さない
    ['restore-reason', 'flag-memo'].forEach(function (id) { $(id).value = ''; });
    ['corr-reason', 'info-date', 'info-supplier', 'info-project', 'info-note', 'info-reason'].forEach(function (id) { $(id).value = ''; });
    state.fabric = null; state.fabricEpoch = undefined; state.intake = null; // 前の本人の入荷登録の入力を見せない（補遺 §2.3 の 3）
    state.shownAt = { list: null, fabric: null, roll: null }; // 前の本人の中身の時刻を残さない
    state.memo = { list: null, fabric: {}, roll: {} }; // 前の本人の読んだ中身を残さない（AC-U-C-1）
    state.last = { code: '', v: '', operationId: '' };
    ['fabric-list', 'roll-list', 'roll-fields', 'steps', 'corr-steps', 'corr-lines', 'info-lines'].forEach(function (id) { clear($(id)); });
    ['roll-edit', 'corr-form', 'info-form', 'restore-form', 'flag-form', 'roll-history-more'].forEach(function (id) { show(id, false); }); // 前の本人の復元・確認済みにするの欄も隠す
    clear($('restore-lines'));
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
    show('switch-account', false);
    state.nav += 1; state.navLoading = false; state.navTarget = null; state.histAfterNav = null; // 待っている読み取りを捨て、待ちの印を戻す（履歴の約束も外す）
    var p = state.pending;
    if (p && p.transmitted === false) {
      // 送りを待っていただけの保存（結果を送っている間に押した）: 受け口へは届いていない。照会に回さず、下書きを残して保存をやめる（第2巡 R2-1）
      state.pending = null;
      state.afterSave = null; // 結果は来ない: 約束を外す（対応表 §11.1）
      result(p.kind === 'register' ? '登録は送る前に止めました（サインインし直したため）。もう一度「登録」を押してください'
        : p.kind === 'save' ? '保存は送る前に止めました（サインインし直したため）。もう一度「保存」を押してください'
        : p.kind === 'restore' ? '復元は送る前に止めました（サインインし直したため）。もう一度、履歴の「この変更の前へ戻す」から操作してください' // 復元の入力は画面を閉じると閉じる（clearHistory）
        : p.kind === 'resolve' ? '印の確認は送る前に止めました（サインインし直したため）。もう一度、印の「確認済みにする」から操作してください' // 管理者の画面を開き直すと印の入力は閉じる（clearAdmin）
        : L.writeNoun(p.kind) + 'は送る前に止めました（サインインし直したため）。入力は残っています。もう一度送ってください');
      if (p.kind === 'correct' || p.kind === 'edit') { var ke = rollEditOf(p.rollId); if (ke) ke.keeps[p.kind === 'correct' ? 'initial' : 'info'] = true; }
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
      show('switch-account', true);
      state.noAutoPrompt = false;
      msg('');
      // 前に残した、この本人の保存は、受け口がサインインを通したあとで戻す（操作 ID だけ。照会で結果を決める ── C2-R8）
      storeLoad(); // ほかのページが足した・結果を決めて消した項目を拾う（UI-R3-2）
      takeAside();
      // 区切りの前に送った保存・照会の返事は、区切りで無効にしてある（C2-R7・R13）。まず元の操作 ID で照会し直す
      renderAll();
      // サインインし直しをきっかけに保存は送らない。結果の分からない保存があれば、画面を読む前に照会する（AC-U-S-4・T-66）
      var decision = L.resigninDecision(state.pending, state.sub);
      var back = state.resumeView;
      state.resumeView = null;
      var gen = state.gen;
      // 照会が決まって次の残した保存の照会が続いたら（nextAside）、それも決まるまで画面を読まない
      var first = (decision === 'queryFirst' ? checkResult() : Promise.resolve()).then(function settle() {
        var c = state.asideCheck;
        if (c && gen === state.gen) return c.then(settle);
      });
      first.then(function () {
        if (gen !== state.gen) return; // また区切った（サインインし直した・本人が替わった）
        if (!state.authed) { if (!state.resumeView) state.resumeView = back; return; } // 照会がサインインし直しを求めた（C2-R15）。戻る先は保つ
        if (state.navLoading || state.view !== 'signin') return; // 利用者がもう別の画面へ移り始めた（帯から開いた など）
        if (back === 'roll' && state.rollId) return openRoll(state.rollId);
        if (back === 'fabric' && state.fabricId) return openFabric(state.fabricId);
        if (back === 'intake' && state.intake) return openFabric(state.intake.fabricId); // 入荷登録の途中だった: その生地の詳細へ戻す（入力は残っていて「入荷ロールを追加」で続けられる）
        if (back === 'admin' && isAdmin) return openAdmin();
        if (listed && decision !== 'queryFirst') { renderList(listed, false, Date.now()); renderAll(); return; } // 照会が先のときは今のとおり読む（照会の間に変わったかもしれない）
        return loadList();
      });
    });
  }

  // ---- 生地一覧（AC-U-R-1・AC-U-R-2） ----
  function loadList() {
    if (!canAct() || !leaveRollOk()) return Promise.resolve(false);
    return readList();
  }
  function readList() {
    if (!canAct()) return Promise.resolve(false);
    return navRead({ kind: 'listFabrics' }, function (r) {
      var fabrics = (dataOf(r) && dataOf(r).fabrics) || [];
      if (L.listDataComplete(dataOf(r))) memoPut('list', null, fabrics);
      renderList(fabrics, false, Date.now());
    }, { entry: memoGet('list'), show: function (fabrics, at) { renderList(fabrics, true, at); }, valid: function (r) { return L.listDataComplete(dataOf(r)); } });
  }
  // 一覧を出す（fromMemo: 前に読んだ中身 ── 「生地がありません」の文で読み込みの文を消さない。at: その中身を受け取った時刻）
  function renderList(fabrics, fromMemo, at) {
      state.shownAt.list = at;
      var list = $('fabric-list');
      clear(list);
      fabrics.forEach(function (f) {
        var li = document.createElement('li');
        var b = document.createElement('button');
        b.type = 'button';
        var name = document.createElement('div'); name.className = 'label'; name.textContent = textOf(f.fabricName);
        var sub = document.createElement('div'); sub.className = 'muted'; sub.textContent = textOf(f.fabricCode) + '　' + L.fabricSummaryText(f);
        b.appendChild(name); b.appendChild(sub);
        b.addEventListener('click', function () { b.className = 'pressed'; openFabric(f.fabricId); }); // 押した手ごたえ（C0 ③ 3-2）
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
    return readFabric(fabricId);
  }
  // 生地の詳細を読む（移る前の確かめは呼ぶ側 ── 保存のあとの読み直しは、人が既に移ると決めたあとなので確かめない）
  function readFabric(fabricId) {
    if (!canAct()) return Promise.resolve(false);
    return navRead({ kind: 'getFabric', fabricId: fabricId }, function (r) {
      var d = dataOf(r) || {};
      var complete = L.fabricDataComplete(d, fabricId);
      if (complete) memoPut('fabric', fabricId, d);
      state.fabricEpoch = complete && typeof r.reply.epoch === 'number' ? r.reply.epoch : undefined; // 世代は表示中の生地と組にして持つ（入荷登録の操作 ID）
      renderFabric(fabricId, d, Date.now());
    }, { entry: memoGet('fabric', fabricId), show: function (d, at) { state.fabricEpoch = undefined; renderFabric(fabricId, d, at); }, valid: function (r) { return L.fabricDataComplete(dataOf(r), fabricId); } });
  }
  function renderFabric(fabricId, d, at) { // at: その中身を受け取った時刻
      state.fabricId = fabricId;
      state.shownAt.fabric = { id: fabricId, at: at };
      var f = d.fabric || {};
      state.fabric = d.fabric || null;
      setText('fabric-title', textOf(f.fabricName) + '（' + textOf(f.fabricCode) + '）');
      var dw = L.deleteWaitText(f); // 削除待ちの本数（読むだけ ── C0 ③ 3-3）
      setText('fabric-summary', L.fabricSummaryText(f) + (dw ? '　' + dw : ''));
      if (state.histShown !== 'fabric:' + fabricId && !histLoading('fabric:' + fabricId)) clearHistory(); // 別の生地を出した: 前の履歴を消す（同じ生地の履歴を読んでいる途中なら消さない ── C3 の U-2）
      var list = $('roll-list');
      clear(list);
      (d.rolls || []).forEach(function (roll) {
        var li = document.createElement('li');
        var b = document.createElement('button');
        b.type = 'button';
        var head = document.createElement('div'); head.className = 'label'; head.textContent = textOf(roll.rollLabel) + '　' + L.unitsText(roll.status === 'needs_review' ? null : roll.remainingUnits); // 要確認の行は数を出さない（AC-U-R-3 ── 第3巡 R3-2）
        var sub = document.createElement('div'); sub.className = 'muted'; sub.textContent = L.rollStatusText(roll.status);
        b.appendChild(head); b.appendChild(sub);
        b.addEventListener('click', function () { b.className = 'pressed'; openRoll(roll.rollId); }); // 押した手ごたえ（C0 ③ 3-2）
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
      dropNotice(rollId); // 失敗の知らせは、そのロールを開いたら消す（1-2）
      if (state.histShown !== 'roll:' + rollId && !histLoading('roll:' + rollId)) clearHistory(); // 同じロールの履歴を読んでいる途中なら消さない（C3 の U-2）
      dropUnsentRollEdits(rollId); // 別のロールへ移った: 前のロールの送っていない入力を捨てる（C3UI-R2-2）
      if (state.restore && state.restore.rollId !== rollId) dropRestore();
      state.rollId = rollId;
      state.roll = d.roll || null;
      // 世代は表示中のデータと組にして持つ。AC-U-R-4 の欄がそろわない中身では保存を始めない（印の有無によらない ── 書き込みのあとの読み直しも同じ。Codex tg-s2c2-ui-v2 第2巡 UI-V2-R2-2 の同じ形）
      state.rollEpoch = typeof r.reply.epoch === 'number' && L.rollDetailComplete(d.roll, rollId) ? r.reply.epoch : undefined;
      state.shownAt.roll = { id: rollId, at: Date.now() };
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
    }, { entry: memoGet('roll', rollId), show: function (roll, at) {
      // 前に読んだ中身は世代を外して出す（保存の欄を出さない ── AC-U-C-3）。下書きは触らない（新しく読めたら今のとおり出す）
      if (state.histShown !== 'roll:' + rollId && !histLoading('roll:' + rollId)) clearHistory(); // 別のロールの履歴を出したままにしない（同じロールの履歴を読んでいる途中なら消さない ── C3 の U-2）
      dropUnsentRollEdits(rollId);
      state.rollId = rollId; state.roll = roll; state.rollEpoch = undefined;
      state.shownAt.roll = { id: rollId, at: at };
      if (roll.fabricId) state.fabricId = roll.fabricId;
      showView('roll');
    }, valid: function (r) { var d = dataOf(r); return !!d && L.rollDetailComplete(d.roll, rollId); },
      ident: function (r) { var d = dataOf(r); return !!d && L.rollIdentified(d.roll, rollId); } });
  }

  function renderRoll() {
    resumeRestore(); // 読み直しを待つ復元（R2-1）: ロールを描くたびに見る（残量の調整は renderRoll だけを呼ぶ）
    var roll = state.roll;
    if (!roll || state.view !== 'roll') return;
    setText('roll-title', textOf(roll.fabricName) + '　' + textOf(roll.rollLabel)); // 生地名とロール番号をいつも見える所に
    var dl = $('roll-fields');
    clear(dl);
    // 残量: 要確認のロールは数を出さない（J-12）
    // 要確認のロールは入荷時長さも出さない（受け口は null ── 第2部 §18 の 1）。付帯情報の確認中は 4 欄を「確認中」（§18 の 2）
    var info = function (v) { return roll.infoChecking === true ? '確認中' : textOf(v); };
    [['生地の記号', textOf(roll.fabricCode)], ['メーカー品番', textOf(roll.makerItemNo)], ['入荷時長さ', L.unitsText(roll.status === 'needs_review' ? null : roll.initialUnits)],
      ['残量', L.unitsText(roll.status === 'needs_review' ? null : roll.remainingUnits)], ['状態', L.rollStatusText(roll.status)], ['入荷日', info(roll.receivedDate)],
      ['仕入先', info(roll.supplier)], ['案件番号', info(roll.projectNo)], ['備考', info(roll.note)]].forEach(function (p) {
      var dt = document.createElement('dt'); dt.textContent = p[0];
      var dd = document.createElement('dd'); dd.textContent = p[1];
      dl.appendChild(dt); dl.appendChild(dd);
    });
    var dr = draftOf(roll.rollId);
    var editable = L.rollEditable(roll, state.rollEpoch) && !!dr;
    show('adjust', editable);
    if (editable) {
      var waitingThis = rollPending(roll.rollId); // このロールの保存の結果を待っている: 読むだけ（1-4）
      var locked = editLocked() || waitingThis;
      setText('adjusted', L.adjustText(roll.remainingUnits, dr.adjusted)); // 元の残量 − 増減 ＝ 結果（AC-U-W-13）
      var g = $('gauge'); // ゲージ（C0 ③ 3-1）: 0 〜 入荷時長さ、0.1 m ずつ。キーボードは開かない（T-08）
      g.max = String(roll.initialUnits);
      if (String(g.value) !== String(dr.adjusted)) g.value = String(dr.adjusted);
      g.disabled = locked;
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
          if (!cur || editLocked() || rollPending(roll.rollId)) return;
          cur.adjusted = L.stepValue(cur.adjusted, s.delta, roll.initialUnits);
          cur.chosen = L.defaultChosen(roll.remainingUnits, cur.adjusted, cur.chosen); // 減らしたら「使用」から（D-2）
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
      setText('save', L.saveButtonText(roll.remainingUnits, dr.adjusted, dr.chosen)); // 押す前に種別が目に入る（D-2）
      // 結果を待つ保存がある: 次の保存は結果のあと（1-1）／ このロールは結果待ち（1-4）
      var pw = state.pending;
      var waitText = waitingThis ? 'このロールの' + (pw.kind === 'save' ? '保存' : L.writeNoun(pw.kind)) + 'の結果を待っています（変えられません）'
        : !pw ? ''
        : pw.kind === 'register' ? '入荷登録の結果を待っています（結果が出たら保存できます）'
        : pw.phase === 'unknown' || pw.phase === 'resendable' ? '結果を確かめていない' + L.writeNoun(pw.kind) + 'があります（上の帯で確かめると保存できます）'
        : '前の' + L.writeNoun(pw.kind) + 'の結果を待っています（結果が出たら保存できます）';
      setText('save-wait', waitText);
      show('save-wait', !!waitText);
    }
    renderRollEdit(roll);
    renderRestore();
    renderHistoryButtons(); // 履歴の「この変更の前へ戻す」も、残量の調整などに合わせて押せる・押せないを直す
    $('roll-reload').disabled = state.navLoading || busySaving() || devRunning(); // devRunning: 続けて保存・読むの合間に読み直して、道具の読み直しの印を先に外さない
  }

  // ---- 入荷時長さの訂正・付帯情報の編集（C0 ④ 4-1〜4-6・③ 3-1〜3-7） ----
  function rollEditOf(rollId) { return Object.prototype.hasOwnProperty.call(state.rollEdits, rollId) ? state.rollEdits[rollId] : null; }
  // ボタンを押せない（4-1・3-7）: 送れない・読み取りの途中・開発用の道具・道具の読み直しの印・入荷登録の結果待ち（editLocked）／ そのロールの結果を待つ（4-5）
  function rollEditLocked(roll) { return editLocked() || rollPending(roll.rollId) || (devStaleRoll !== null && devStaleRoll === roll.rollId); }
  // 送れない: 上に加え、結果を待つ操作がある（保存と同じ列 ── 3-2）
  function rollEditSendLocked(roll) { return rollEditLocked(roll) || !!state.pending || busySaving(); }
  function renderRollEdit(roll) {
    // 出すのは、世代がある（前に読んだ中身・確定のあとの印の間は出さない ── 4-1）・受け口の印のどちらかが真のとき（4-2 ── 第2部 問い 6）
    var hasEpoch = typeof state.rollEpoch === 'number';
    var canC = hasEpoch && roll.canCorrectInitial === true, canI = hasEpoch && roll.canEditInfo === true;
    show('roll-edit', canC || canI);
    var ed = rollEditOf(roll.rollId);
    var mode = ed && hasEpoch ? ed.mode : null;
    if (mode === 'initial' && !canC) mode = null; // 印が偽になった（読み直した）: 入力を閉じる（値は残す）
    if (mode === 'info' && !canI) mode = null;
    show('corr-form', mode === 'initial');
    show('info-form', mode === 'info');
    if (!canC && !canI) return;
    var locked = rollEditLocked(roll);
    var unsaved = draftUnsaved(roll); // 残量に未保存の調整がある（4-3 ── 2 つの変更を混ぜない。開いたあとに調整しても送れない）
    show('corr-open', canC);
    show('info-open', canI);
    $('corr-open').disabled = locked || unsaved;
    $('info-open').disabled = locked;
    var pw = state.pending;
    var waitText = rollPending(roll.rollId) ? 'このロールの操作の結果を待っています（変えられません）'
      : pw && (mode === 'initial' || mode === 'info') ? '前の操作の結果を待っています（結果が出たら直せます）' : '';
    setText('roll-edit-wait', waitText);
    show('roll-edit-wait', !!waitText);
    var sendLocked = rollEditSendLocked(roll);
    if (mode === 'initial') {
      setText('corr-len', L.unitsText(ed.initial));
      var steps = $('corr-steps');
      clear(steps);
      L.STEPS.forEach(function (st) {
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = st.label;
        var nx = L.lengthStep(ed.initial, st.delta);
        b.disabled = locked || nx === ed.initial || (st.delta > 0 && nx < ed.initial) || (st.delta < 0 && nx > ed.initial); // 押した向きと値の変わる向きをそろえる（上限を超えた長さで「＋」が減らさない ── 入荷登録と同じ）
        b.addEventListener('click', function () { var e = rollEditOf(roll.rollId); if (!e || rollEditLocked(roll)) return; e.initial = L.lengthStep(e.initial, st.delta); renderRoll(); });
        steps.appendChild(b);
      });
      var lines = $('corr-lines');
      clear(lines);
      L.correctLines(roll, ed.initial).forEach(function (t) { var li = document.createElement('li'); li.textContent = t; lines.appendChild(li); });
      var probs = L.correctProblems(roll, ed.initial);
      setText('corr-problems', probs.join('\n'));
      show('corr-problems', probs.length > 0); // 送れない理由はいつも出す（今と同じ長さも ── AC-U-E-2）
      var cr = $('corr-reason');
      if (cr.value !== ed.reasons.initial) cr.value = ed.reasons.initial;
      cr.disabled = locked;
      $('corr-send').disabled = sendLocked || unsaved || probs.length > 0 || !L.reasonOk(ed.reasons.initial);
      $('corr-cancel').disabled = locked;
    } else if (mode === 'info') {
      [['info-date', 'receivedDate'], ['info-supplier', 'supplier'], ['info-project', 'projectNo'], ['info-note', 'note']].forEach(function (x) {
        var el = $(x[0]);
        if (el.value !== ed.info[x[1]]) el.value = ed.info[x[1]];
        el.disabled = locked;
      });
      $('info-date').max = L.todayText(Date.now());
      var ir = $('info-reason');
      if (ir.value !== ed.reasons.info) ir.value = ed.reasons.info;
      ir.disabled = locked;
      var ilines = $('info-lines');
      clear(ilines);
      L.infoLines(roll, ed.info, ed.infoBase).forEach(function (t) { var li = document.createElement('li'); li.textContent = t; ilines.appendChild(li); });
      var iprobs = L.infoProblems(roll, ed.info, L.todayText(Date.now()), ed.infoBase);
      var nothing = L.infoChanges(roll, ed.info, ed.infoBase).length === 0;
      setText('info-problems', nothing ? '' : iprobs.join('\n'));
      show('info-problems', !nothing && iprobs.length > 0);
      $('info-send').disabled = sendLocked || iprobs.length > 0 || !L.reasonOk(ed.reasons.info);
      $('info-cancel').disabled = locked;
    }
  }
  function openRollEdit(mode) {
    var roll = state.roll;
    if (!roll || state.view !== 'roll' || rollEditLocked(roll) || typeof state.rollEpoch !== 'number') return;
    if (mode === 'initial' && roll.canCorrectInitial !== true) return;
    if (mode === 'info' && roll.canEditInfo !== true) return;
    var ed = rollEditOf(roll.rollId);
    if (!ed) { ed = { mode: null, initial: roll.initialUnits, info: L.infoFormOf(roll), infoBase: L.infoFormOf(roll), reasons: { initial: '', info: '' }, keeps: { initial: false, info: false } }; state.rollEdits[roll.rollId] = ed; }
    // 開くたびに（別の入力から移ったときも）、その入力を今の値で作り直す。送って失敗と決まった・送る前に止めた入力だけは残す（3-1 ──
    // 開き直すと同じ値）。入力とコメントは 2 つの操作で別に持つ（片方を開いても、もう片方の残した入力は消えない）
    if (mode === 'initial' && ed.mode !== 'initial' && !ed.keeps.initial) { ed.initial = roll.initialUnits; ed.reasons.initial = ''; }
    if (mode === 'info' && ed.mode !== 'info' && !ed.keeps.info) { ed.info = L.infoFormOf(roll); ed.infoBase = L.infoFormOf(roll); ed.reasons.info = ''; }
    ed.mode = mode;
    renderRoll();
  }
  // 「やめる」: 開いている入力だけを捨てる（もう片方の残した入力は残す）
  function closeRollEdit() {
    var roll = state.roll;
    var ed = roll ? rollEditOf(roll.rollId) : null;
    if (!roll || !ed || rollEditLocked(roll)) return;
    if (ed.mode) ed.keeps[ed.mode] = false;
    ed.mode = null;
    if (!ed.keeps.initial && !ed.keeps.info) delete state.rollEdits[roll.rollId];
    renderRoll();
  }
  function sendRollEdit(mode) {
    var roll = state.roll;
    var ed = roll ? rollEditOf(roll.rollId) : null;
    if (!roll || !ed || ed.mode !== mode || rollEditSendLocked(roll) || typeof state.rollEpoch !== 'number' || !L.reasonOk(ed.reasons[mode])) return;
    var operationId = L.newOperationId(state.rollEpoch, Date.now(), randomBytes());
    var payload;
    if (mode === 'initial') {
      if (L.correctProblems(roll, ed.initial).length > 0) return;
      if (draftUnsaved(roll)) return;
      payload = L.correctPayload(operationId, roll, ed.initial, ed.reasons.initial);
    } else {
      if (L.infoProblems(roll, ed.info, L.todayText(Date.now()), ed.infoBase).length > 0) return;
      payload = L.editPayload(operationId, roll, ed.info, ed.reasons.info, ed.infoBase);
    }
    var kind = mode === 'initial' ? 'correct' : 'edit';
    state.pending = { kind: kind, sub: state.sub, operationId: operationId, payload: payload, rollId: roll.rollId, fabricId: roll.fabricId || null, label: textOf(roll.fabricName) + ' ' + textOf(roll.rollLabel), base: roll.initialUnits, phase: 'sending', sends: 0, seq: 0, inflight: false, transmitted: false };
    ed.keeps[mode] = true; // 結果が決まるまで（失敗と決まったあとも）、送った方の入力を作り直さない
    result('');
    sendSave(); // 返事を待つ間もロールの詳細に残る（生地へ戻らない ── 3-4）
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
    var zero = L.zeroConfirmText(dr.adjusted); // 0 m で保存する前に確かめる（C0 ③ 3-3 ── 戻せないことを押す前に知らせる）
    if (zero && !window.confirm(zero)) return;
    var operationId = L.newOperationId(state.rollEpoch, Date.now(), randomBytes());
    var payload = L.savePayload({ operationId: operationId, roll: roll, adjusted: dr.adjusted, chosen: dr.chosen, reason: dr.reason });
    state.pending = { kind: 'save', sub: state.sub, operationId: operationId, payload: payload, rollId: roll.rollId, fabricId: roll.fabricId || null, label: textOf(roll.fabricName) + ' ' + textOf(roll.rollLabel), base: roll.remainingUnits, phase: 'sending', sends: 0, seq: 0, inflight: false, transmitted: false }; // transmitted: 保存の本文を受け口へ送り始めたか（第2巡 R2-1）
    result('');
    sendSave();
    if (state.pending && state.pending.inflight) result('保存を送りました（' + state.pending.label + '）。結果はあとで知らせます');
    backToFabricAfterSave(roll.fabricId);
  }
  // 保存を送ったら、返事を待たずにその生地の詳細へ戻る（C0 ② 2-4）。前に読んだ中身があれば出し（印を付ける）、読み取りは保存の結果のあとに送る
  // （先に読むと、錠の順によっては保存の前の中身を読むことがある）。前に読んだ中身が無ければ、今すぐ読み、結果のあとでもう一度読む
  function backToFabricAfterSave(fabricId) {
    if (!fabricId || state.view !== 'roll') return;
    state.afterSave = fabricId;
    var memo = memoGet('fabric', fabricId);
    if (memo) {
      state.nav += 1; state.navLoading = false; state.navTarget = null; // 待っていた読み取りがあれば、その返事は使わない（画面を移った）
      state.fabricEpoch = undefined; // 前に読んだ中身では入荷登録を始めない（新しく読めたときだけ）
      renderFabric(fabricId, memo.data, memo.at);
      setCacheMark({ target: 'getFabric:' + fabricId, at: memo.at, failed: false, afterSave: true });
      renderAll();
    } else {
      openFabric(fabricId);
    }
  }
  // 書き込み（保存・入荷登録）の結果が決まったあと、出している画面と待っている読み取りをどうするか（対応表 §11 の規則 R1・R2）。
  // ★ 決めるのはここだけ（第4巡まで 3 か所に散っていた条件をまとめた ── 往復 tg-s2c2-ui の停止のあと、ユーザー「B で再開」）。
  // changed: 変わったかもしれない確定（成功・確かめられない・操作の食い違い）なら変わった生地の ID（'*' はどの生地か分からない ── §11.1 の ④）。ほかの確定なら null。
  // rollId: そのときの保存のロール（履歴を捨てる）。staleRoll: 古くなったと扱う保存したロール（AC-U-W-5 の ① を当てなかったとき ── 当たる先 A に入れる）
  function refreshAfterWrite(changed, rollId, staleRoll) {
    var promised = state.afterSave; // 約束（AC-U-W-5）: 確定で必ず外す
    state.afterSave = null;
    var fabricHit = function (id) { return (changed !== null && (changed === '*' || changed === id)) || (promised !== null && promised === id); };
    var hit = function (t) { // 当たる先 A（§11.1）
      if (!t) return false;
      if (t.indexOf('getFabric:') === 0) return fabricHit(t.slice('getFabric:'.length));
      if (t.indexOf('getRoll:') === 0) return !!staleRoll && t === 'getRoll:' + staleRoll; // 保存したロール（§11.1 第8版）
      return t === 'listFabrics:' && changed !== null;
    };
    var shown = shownTarget();
    // 印の時刻（HH:MM）は、出している中身を受け取った時刻（§11.2）。前に読んだ中身として持たない中身も、出したときに持った時刻を使う
    var sf = state.shownAt.fabric, sr = state.shownAt.roll;
    var shownAt = state.cacheMark && state.cacheMark.target === shown ? state.cacheMark.at
      : (shown === 'listFabrics:' ? state.shownAt.list
        : (state.view === 'fabric' && sf && sf.id === state.fabricId ? sf.at
          : (state.view === 'roll' && sr && sr.id === state.rollId ? sr.at : null)));
    if (changed !== null) {
      // 変わったかもしれない: 前に読んだ中身（AC-U-C-1）と履歴（AC-U-H-1）のうち古くなったものを捨てる（場面によらない ── §11.3。保存したロールの中身は呼ぶ側で捨てる）
      if (changed === '*') state.memo.fabric = {}; else delete state.memo.fabric[changed];
      state.memo.list = null;
      if ([state.histShown, state.hist.target].some(function (t) { return !!t && ((!!rollId && t === 'roll:' + rollId) || (t.indexOf('fabric:') === 0 && fabricHit(t.slice('fabric:'.length)))); })) clearHistory();
      if (state.view === 'intake' && state.intake && fabricHit(state.intake.fabricId)) state.fabricEpoch = undefined; // 古い世代で登録を始めない（§11.3）
    }
    // 表（§11.3）: 読むのは、N が無ければ S、N があれば N ── どちらも A の内のときだけ。読み取りを送れないなら読まない
    var wait = state.navLoading ? state.navTarget : null;
    var readT = wait ? (hit(wait) ? wait : null) : (hit(shown) ? shown : null);
    if (!canAct()) {
      // 読み取りを送れない（サインインし直しの途中）: 読まない。待っている N が A の内なら、その返事（書き込みの前の中身かもしれない）を使わない（§11.3）
      if (wait && hit(wait)) { state.nav += 1; state.navLoading = false; state.navTarget = null; }
      readT = null;
    }
    if (hit(shown)) {
      if (state.view === 'fabric') state.fabricEpoch = undefined; // 印がある間は入荷登録を始めない（AC-U-C-3）
      if (state.view === 'roll') state.rollEpoch = undefined; // 印がある間は保存を始めない（AC-U-C-3・AC-U-R-5）
      setCacheMark({ target: shown, at: typeof shownAt === 'number' ? shownAt : Date.now(), failed: readT !== shown }); // 印 b か c（R1。a は付けない）。★ 時刻を持たない（中身を出していない ── 一覧を空にして出した など）ときだけ確定の時刻
    }
    if (readT === 'listFabrics:') readList();
    else if (readT && readT.indexOf('getRoll:') === 0) openRoll(readT.slice('getRoll:'.length)); // 印 b を付けたあとに送るので、新しい返事は形を確かめてから使う（navRead の valid）
    else if (readT) readFabric(readT.slice('getFabric:'.length));
  }
  // ロールの ID から、このページが読んだそのロールの生地の ID を引く（引けなければ null）
  function fabricOfRoll(rollId) {
    if (!rollId) return null;
    if (state.roll && state.roll.rollId === rollId && state.roll.fabricId) return state.roll.fabricId;
    var m = memoGet('roll', rollId);
    return m && m.data && typeof m.data.fabricId === 'string' ? m.data.fabricId : null;
  }

  // 保存・照会の送信に番号を付けて送り、いちばん新しい送信の返事だけを受け付ける（C2-R7）
  function sendForPending(p, body, decide) {
    p.seq += 1;
    var seq = p.seq;
    p.inflight = true;
    state.last.operationId = p.operationId;
    renderAll();
    var onSend = body === p.payload ? function () { p.transmitted = true; storeSync(); } : null; // 送り始めたらすぐ端末に残す（AC-U-W-15） // 保存の本文を送り始めた印（照会は印にしない）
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
    msg(p.kind === 'register' ? '登録しています…' : p.kind === 'save' ? '保存しています…' : '送っています…');
    return sendForPending(p, p.payload, function (r) {
      var o = L.saveOutcome(r.transport, codeOf(r), dataOf(r), p.kind, expectOf(p));
      o.resent = resent;
      return o;
    });
  }

  // 送った操作の中身（入荷登録の生地と本数）。返事・照会の成功の形を、送ったものと照らす（Codex tg-s2c-intake-ui 第1巡 R1-3）。
  // 本人が替わって戻した操作は本文を持たない（操作 ID だけ ── 補遺 §2.3 の 3）ので、生地と本数は照らさず、返事の中の重なりだけを見る（Codex 第2巡 R2-2）
  function expectOf(p) {
    if (p && p.kind === 'correct') return { rollId: p.rollId || null, initialUnits: p.payload && typeof p.payload.initialUnits === 'number' ? p.payload.initialUnits : null };
    if (p && p.kind === 'edit') return { rollId: p.rollId || null, fields: p.payload ? L.editFieldCols(p.payload) : null };
    if (p && p.kind === 'restore') return { rollId: p.rollId || null, targetHistoryId: p.payload && typeof p.payload.targetHistoryId === 'string' ? p.payload.targetHistoryId : null };
    if (p && p.kind === 'resolve') return { flagId: p.flagId || null };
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
  // 書き込みで中身が変わった、または変わったかもしれない確定か（成功・確かめられない・操作の食い違い ── 対応表 §11.1）
  function mayHaveChanged(o) { return o.outcome === 'success' || o.outcome === 'unverifiable' || o.outcome === 'mismatch'; }
  function applySaveOutcome(p, o, r) {
    var f = L.saveFollowUp(o, o.resent === true);
    var changed = null; // 変わった（かもしれない）生地の ID（refreshAfterWrite へ）
    var text = o.text;
    if (f.keep) {
      p.phase = f.keep;
      // 前の本人から戻した保存（操作 ID だけ）は、本文が無いので送り直せない。届いていないと分かったので、入れ直してもらう（AC-U-Q-3 第4版）
      if (f.keep === 'resendable' && !p.payload) { state.pending = null; text = p.kind === 'register' ? L.TEXT.registerNotReceivedNoBody : p.kind === 'save' ? L.TEXT.notReceivedNoBody : p.kind === 'restore' || p.kind === 'resolve' ? L.TEXT.asideNotReceivedNoBody : L.TEXT.editNotReceivedNoBody; }
    } else {
      state.pending = null;
    }
    // 照会の「届いていない」で手放したときは、受け付けの窓を過ぎた（送り直せない・STALE_OPERATION）ときだけ結果が決まった。
    // 送り直せる・いまの状態が断っている（保守・確認待ち など）なら、元の要求があとで届くことがあるので端末のキーを消さない（UI-R3-1・点検 第4巡）
    var nr = codeOf(r) === 'NOT_RECEIVED' ? (dataOf(r) || {}) : null;
    if (nr && state.pending !== p && !(nr.resendable === false && nr.reason === 'STALE_OPERATION')) storeKeep[p.operationId] = true;
    if (p.kind === 'register') { applyRegisterOutcome(p, o, r, f, text); return; }
    if (p.kind === 'resolve') { applyResolveOutcome(p, o, r, f, text); return; }
    var fcode = failedCode(r);
    if (p.kind === 'restore' && o.outcome === 'failed') text = L.restoreFailedText(fcode, state.histRoll && state.histRoll.rollId === p.rollId ? state.histRoll.window : null); // 範囲を過ぎた符号には窓の値を添える（§10.1）
    if (state.pending !== p && mayHaveChanged(o)) {
      // 変わった生地（対応表 §11.1）: ① 保存が持つ（送ったページ）② 返事に添えたロールの生地 ③ このページが読んだそのロール ④ 分からない（'*'）。
      // 端末・前の本人から戻した保存は ① を持たない（端末に残すものは C0 の 1-3 のとおり ── Codex 第2巡 UI-R2-3）
      var sr = savedRoll(r, p.rollId);
      changed = p.fabricId || (sr && typeof sr.roll.fabricId === 'string' && sr.roll.fabricId ? sr.roll.fabricId : null) || fabricOfRoll(p.rollId) || '*';
      if (p.rollId) delete state.memo.roll[p.rollId]; // そのロールの書き込みの前の中身を、前に読んだ内容として出さない（添えた中身があれば下で入れ直す ── §11.3）
    }
    if (o.outcome === 'success') {
      var d = dataOf(r);
      var res = d && d.result ? d.result : null;
      var parts = [];
      if (p.label) parts.push(p.label);
      if (p.kind === 'correct') {
        if (res) parts.push(L.unitsText(res.beforeInitialUnits) + ' → ' + L.unitsText(res.initialUnits));
      } else if (p.kind === 'edit') {
        var names = L.changedLabels(res && res.changedFields);
        if (parts.length > 0 && names.length > 0) parts[parts.length - 1] += ' ── ' + names.join('・');
      } else if (p.kind === 'restore') {
        if (res) parts.push(L.unitsText(res.beforeUnits) + ' → ' + L.unitsText(res.remainingUnits));
      } else if (res && typeof res.remainingUnits === 'number') parts.push('残り ' + L.unitsText(res.remainingUnits));
      if (parts.length > 0) text += '（' + parts.join('・') + '）';
      if (p.kind === 'restore' && state.restore && state.restore.rollId === p.rollId) state.restore = null; // 戻した: 復元の入力を閉じる
      if (p.rollId && p.kind !== 'edit') delete state.drafts[p.rollId]; // 成功: 下書きを消す（訂正は残量も変わりうるので、残量の下書きも作り直す。編集は残量を変えないので残す）
      if (p.rollId && (p.kind === 'correct' || p.kind === 'edit')) { var okEd = rollEditOf(p.rollId); if (okEd) { var m = p.kind === 'correct' ? 'initial' : 'info'; okEd.keeps[m] = false; if (okEd.mode === m) okEd.mode = null; if (!okEd.keeps.initial && !okEd.keeps.info && okEd.mode === null) delete state.rollEdits[p.rollId]; } } // 訂正・編集の成功: その入力を閉じて消す（もう片方の残した入力は残す）
    } else if (!state.pending && p.kind === 'restore') {
      restoreAfterFail(p, o, fcode); // 復元を手放した: 符号ごとに理由の欄へ戻す・プレビューや履歴を読み直す（§10.1）
    } else if (!state.pending && p.rollId && (p.kind === 'correct' || p.kind === 'edit')) {
      // 訂正・編集を手放した（失敗と決まった・受け付けられなかった など）: 入力はそのロールに残す（3-1）。開き直すと同じ値で開く
      var keepEd = rollEditOf(p.rollId);
      if (keepEd) keepEd.keeps[p.kind === 'correct' ? 'initial' : 'info'] = true;
    } else if (!state.pending && p.payload && p.rollId && p.kind === 'save') {
      // 保存を手放した（失敗と決まった・受け付けられなかった など）: その保存の中身を、元のロールの下書きに戻す（C2-R9）
      state.drafts[p.rollId] = { adjusted: p.payload.remainingUnits, chosen: p.payload.saveType || null, reason: p.payload.reason || '', base: typeof p.base === 'number' ? p.base : null };
    }
    var onThatRoll = !!p.rollId && state.view === 'roll' && !!state.roll && state.roll.rollId === p.rollId;
    if (o.outcome !== 'success' && !state.pending && p.rollId && !onThatRoll && !f.signin) {
      // そのロールを見ていない: 赤い知らせに出し、そのロールを開くまで消さない（C-2 の 1-2）。結果の欄は空にする
      // ロールが見つからない（NOT_FOUND）なら開けないので、ボタンは「一覧を読み直す」（C0 ④ の表）
      dropNotice(p.rollId); // 同じロールの前の知らせは新しい知らせに替える（ほかのロールの知らせは残す）
      state.notices.push({ rollId: p.rollId, text: text + (p.label ? '（' + p.label + '）' : ''), gone: o.outcome === 'failed' && L.isNotFoundText(p.kind, o.text) }); // 返事でも照会の答えでも同じ文で見分ける（種類ごとの「見つからない」の文）
      result('');
    } else {
      result(text); // 保存の結果は、読み込みの文とは別の欄に残す（AC-U-W-5・AC-U-Q-1）
    }
    if (o.outcome === 'success') {
      // 成功は 4 秒だけ出す（C-2 の 1-2）。その間に結果の欄を書き換えていれば消さない
      var seqNow = state.resultSeq;
      setTimeout(function () { if (state.resultSeq === seqNow) { result(''); renderAll(); } }, SUCCESS_SHOW_MS);
    }
    if (L.promptsReread(text)) state.rereadPrompt = { rollId: p.rollId || null }; // 読み直しが通ったら消す（AC-U-W-14）
    if (f.signin) { if (o.auth === 'account') state.noAutoPrompt = true; needSignin(o.text, o.auth === 'account'); } else msg(''); // 本人の拒否なら、次にサインインが通るまで自動では入り直さない（Codex 第2巡 UI-R2-4）
    // 保存したロールの扱い（AC-U-W-5 の ①〜③ ── 対応表 §11.3 第8版）: 変わったかもしれない確定（成功・確かめられない・操作の食い違い）で当てる。
    // ① だけをここで決める（添えた中身で表示を新しくし、読み直さない）。② ③ は、そのロールを当たる先に入れて refreshAfterWrite の表で決める
    // （一覧・生地と同じ印・読み取りの送り直し・送れないときの返事の無効化・新しい返事の形の確かめ ── Codex tg-s2c2-ui-v2 第2巡 UI-V2-R2-1・R2-2）
    var staleRoll = null;
    var got = null;
    if (changed !== null && p.rollId) {
      var shownR = !!state.roll && state.roll.rollId === p.rollId;
      got = o.outcome === 'success' ? savedRoll(r, p.rollId) : null; // 返事に添えたロールの中身と世代（AC-W1-10・AC-C-4）。成功の返事だけにある
      if (got) memoPut('roll', p.rollId, got.roll);
      if (got && shownR && state.view === 'roll' && !state.navLoading && devStaleRoll !== p.rollId) {
        // ①: 表示中のロールを、添えた中身で新しくする。読み直さない（AC-U-W-5 第9版）。下書きは新しい残量で作り直す（openRoll と同じ）
        state.roll = got.roll; state.rollEpoch = got.epoch;
        state.shownAt.roll = { id: p.rollId, at: Date.now() };
        if (L.rollEditable(got.roll, got.epoch)) state.drafts[p.rollId] = { adjusted: got.roll.remainingUnits, chosen: null, reason: '', base: got.roll.remainingUnits };
        setCacheMark(null);
      } else {
        // ② ③: そのロールを表示に持っていれば、読み直せるまで変えられないようにする（世代を外すと保存の欄が隠れる ── AC-U-R-5）。読むかどうかは表で決める
        if (shownR) state.rollEpoch = undefined;
        staleRoll = p.rollId;
      }
    }
    // 生地の前に読んだ中身の行の差し替え（AC-U-W-5 第13版・対応表 §15）: 捨てる前の中身を持っておき、refreshAfterWrite が捨てたあとで、
    // 添えた中身で組み直せたときだけ入れ直す（時刻は前に読んだときのまま ── 決まり 7）。添わない成功・照会の成功・'*' では入れ直さない（決まり 1・2）
    var memoBefore = got && state.pending !== p && changed !== null && changed !== '*' ? memoGet('fabric', changed) : null;
    if (state.pending !== p) refreshAfterWrite(changed, changed !== null ? p.rollId : null, staleRoll); // 確定したときだけ（結果が分からない・送り直せる間は約束を残す ── §11.1）
    if (memoBefore && !memoGet('fabric', changed)) {
      var patched = L.patchFabricMemo(memoBefore.data, got.roll, changed);
      if (patched) state.memo.fabric[changed] = { data: patched, at: memoBefore.at };
    }
    nextAside(); // 同じ本人の残した保存がまだあれば、次を照会する（UI-R2-2）
    renderAll();
  }
  var SUCCESS_SHOW_MS = 4000;

  // 入荷登録の結果を画面に移す（AC-U-I-7 ── 補遺 §2.1）。成功: 作ったロール番号と、そのロールへ進む道を出し、入力を消して生地詳細を読み直す。
  // 失敗と決まった・受け付けられなかった: 入力（state.intake）を残す（新しい操作 ID でやり直せる）。★ QR の表示は段 4（いまはロール詳細へ進む道だけ）
  function applyRegisterOutcome(p, o, r, f, text) {
    var made = [], changed = null, cleared = false;
    if (o.outcome === 'success') {
      var d = dataOf(r);
      made = d && d.result && Array.isArray(d.result.rolls) ? d.result.rolls : [];
      text += '（' + (p.label ? p.label + '・' : '') + made.map(function (x) { return textOf(x.rollLabel); }).join('・') + '）';
      // 入力を消すのは、このページが送った登録の生地の入力だけ（本人を替えて戻した登録は生地 ID を持たない。いまの入力はその登録のものではない ── §11.3）
      if (p.fabricId && state.intake && state.intake.fabricId === p.fabricId) { state.intake = null; cleared = true; }
      // 変わった生地（§11.1）: ① 登録が持つ ② 成功の返事の生地 ID（logic の形の照らしを通った返事 ── Codex 第4巡 UI-R4-2）④ 分からない
      changed = p.fabricId || (d && d.result && typeof d.result.fabricId === 'string' && d.result.fabricId ? d.result.fabricId : null) || '*';
    } else if (state.pending !== p && mayHaveChanged(o)) {
      changed = p.fabricId || '*'; // 確かめられない・操作の食い違い: 変わったかもしれない（§11.1）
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
    if (f.signin) { if (o.auth === 'account') state.noAutoPrompt = true; needSignin(o.text, o.auth === 'account'); } else msg('');
    // 出している画面・待っている読み取り（§11.3 の表）。確定したときだけ
    if (state.pending !== p) refreshAfterWrite(changed, null);
    // このページが送った登録で、その入荷登録の画面を出していて、ほかを読んでいなければ、その生地の詳細を開く（AC-U-I-7 ── §11.3）
    if (cleared && state.view === 'intake' && !state.navLoading) openFabric(p.fabricId);
    nextAside(); // 同じ本人の残した保存があれば、次を照会する（UI-R2-2）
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
      $('intake-send').disabled = locked || problems.length > 0 || !!state.pending; // 結果を待つ保存がある間は送らない（1 つずつ ── C-2 の 1-1）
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

  // 送っていない（残す印の無い）訂正・編集の入力を閉じて捨てる。送って失敗と決まった・送る前に止めた入力は残す（3-1）。
  // 呼ぶのは、別の画面・別のロールへ移ったと決まったとき（showView・openRoll）だけ。移り先を読めずに留まった・サインインし直して戻るときは捨てない（C3UI-R2-2）。
  // keepId: そのロールの入力は捨てない（いま出すロール）
  function dropUnsentRollEdits(keepId) {
    Object.keys(state.rollEdits).forEach(function (id) {
      if (id === keepId) return;
      var ed = state.rollEdits[id];
      if (ed.mode && !ed.keeps[ed.mode]) ed.mode = null;
      if (!ed.mode && !ed.keeps.initial && !ed.keeps.info) delete state.rollEdits[id];
    });
  }
  // 未保存のまま離れるときの確かめ（AC-U-W-11）。読み取りを待つ間は編集を止めているので、確かめは移り始めに 1 回で足りる
  function leaveRollOk() {
    if (state.view === 'intake') return leaveIntakeOk(); // 入荷登録の入力の途中（AC-U-I-8）
    if (state.view !== 'roll' || !state.roll) return true;
    var id = state.roll.rollId;
    var dr = draftOf(id);
    if (!dr) return true;
    if (state.pending && state.pending.kind === 'save' && state.pending.rollId === id) return true; // このロールの残量の保存は結果待ち（中身は保存の本文に残っている）。訂正・編集の結果待ちでは、残量の調整は本文に無いので確かめる
    // 未保存の残量の調整があるか（C3UI-R2-1）: いま送れるか（世代・状態）とは分けて、下書きで見る。
    // 変えられるロールでは今の残量と比べる（下書きは開くたびに今の残量で作り直すので、違えば人が変えた）。
    // 変えられない（要確認・削除待ち・世代なし）ロールでは下書きを作り直さないので、下書きを作ったときの残量と比べる（触っていない下書きでは確かめない）。
    // 作ったときの残量が分からない下書き（失敗した保存から戻した形）は、比べられるものが無ければ確かめる
    var known = typeof state.roll.remainingUnits === 'number';
    var unsaved = L.rollEditable(state.roll, state.rollEpoch) ? dr.adjusted !== state.roll.remainingUnits
      : typeof dr.base === 'number' ? dr.adjusted !== dr.base
      : known ? dr.adjusted !== state.roll.remainingUnits : true;
    if (!unsaved) return true;
    if (!window.confirm('保存していない変更があります。破棄して移りますか？')) return false;
    // 破棄: 下書きを今の残量に戻して描き直す（移った先が読めなくても、古い入力で保存できないように）。今の残量を読めなければ下書きを消す
    if (known) state.drafts[id] = { adjusted: state.roll.remainingUnits, chosen: null, reason: '', base: state.roll.remainingUnits };
    else delete state.drafts[id];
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
      loadFlags(); // 要確認の印の一覧（§8.2）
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
    setText('pending-text', '結果を確かめていない' + L.writeNoun(p.kind) + 'があります' + (p.label && canAct() ? '（' + p.label + '）' : '') + (storeKind(p.kind) && storeOk[p.operationId] === true ? '。このページを閉じても、次に同じアカウントで開いたときに確かめます。' : '。このページを閉じると確かめられなくなります。')); // 「閉じても確かめる」と言えるのは端末に残せるときだけ（C-2 の 1-3）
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
  function renderAll() { renderRoll(); renderIntake(); if (state.view === 'fabric') renderFabricButtons(); storeSync(); renderPendingBar(); renderNotice(); renderHistoryButtons(); renderFlags(); renderDetails(); }

  // 失敗と決まった保存の知らせ（C-2 の 1-2）。そのロールを開くまで残す。どの保存かは、受け口がサインインを通している間だけ出す
  function renderNotice() {
    var list = $('notice-list');
    clear(list);
    show('notice', state.notices.length > 0);
    if (state.notices.length === 0) return;
    if (!canAct()) {
      var li0 = document.createElement('li');
      li0.textContent = '保存できなかった操作があります（サインインのあとで出します）';
      list.appendChild(li0);
      return;
    }
    state.notices.forEach(function (n) {
      var li = document.createElement('li');
      var t = document.createElement('span');
      t.textContent = n.text;
      li.appendChild(t);
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = n.gone ? '一覧を読み直す' : 'そのロールを開く';
      b.hidden = !n.gone && state.view === 'roll' && !!state.roll && state.roll.rollId === n.rollId;
      b.addEventListener('click', function () {
        if (!canAct()) return;
        if (n.gone) { dropNotice(n.rollId); loadList(); return; } // 見つからないロール: 知らせを閉じて一覧を読み直す
        openRoll(n.rollId);
      });
      li.appendChild(b);
      list.appendChild(li);
    });
  }
  function dropNotice(rollId) { state.notices = state.notices.filter(function (n) { return n.rollId !== rollId; }); }

  // ---- 結果を待つ保存を端末に残す（C-2 の 1-3） ----
  // 残すのは、受け口へ送り始めた残量の保存と、別の本人に残した残量の保存の { sub, operationId, kind, label, rollId } だけ（本文・トークン・メールは残さない。入荷登録は残さない）。
  // 項目は操作 ID ごとに別のキー（'zc_unresolved_v1:' + 操作 ID）に置く。同じ端末のほかのページ（別のタブ）と 1 つの値を書き換え合わないので、
  // 読んでから書くまでの間にほかのページが書いても項目を失わない（Codex tg-s2c2-ui 第2巡 UI-R2-1）。
  // キーが端末にある＝その操作の結果がまだ決まっていない。キーを消すのは、照会・保存の返事で結果が決まったページだけ
  // （届いていない・送り直せる、と答えられただけでは消さない ── 元の要求があとで届くことがある。受け口が受け付けられなくなれば「送り直せない」と答える）。
  // このページが書くのは、このページで送り始めた保存だけ。ほかのページが結果を決めて消したキーは、まだ返事を待っていても書き直さない
  // （Codex tg-s2c2-ui 第3巡 UI-R3-1）。端末から読んだ項目は書き戻さない。次にページを開いたら state.aside に戻し、同じ本人のサインインが通ったあと照会する（AC-U-S-4 と同じ道）
  var STORE_PREFIX = 'zc_unresolved_v1:';
  var storeTracked = {}; // このページが受け持つ操作 ID → 'written'（このページが書いた）／ 'loaded'（端末から読んだ）／ 'gone'（ほかのページが結果を決めて消した）
  var storeOk = {}; // いま端末に残っている、このページの操作 ID（帯の「閉じても確かめます」の条件 ── 書けなかった・消されたら出さない）
  var storeDone = {}; // このページが手放した操作 ID（端末に残っていても、このページではもう取り込まない）
  var storeKeep = {}; // 手放したが結果は決まっていない操作 ID（キーを消さない ── 本文の無い保存が「届いていない・送り直せる」と答えられた）
  function storage() { try { return window.localStorage || null; } catch (e) { return null; } }
  // 残すのは、ロールを対象にする書き込み（残量の保存・入荷時長さの訂正・付帯情報の編集 ── C0 ③ 3-1 の「閉じられた」の行）。入力の値は残さない（AC-U-W-15）
  // 対象の ID を必ず要るとするのは、新しい 2 つの種類だけ（復元はロール ID、確認済みにするは印の ID ── §14 の 7 の補い）
  function storeValid(a) {
    if (!a || typeof a.sub !== 'string' || typeof a.operationId !== 'string' || !L.OP_ID_PATTERN.test(a.operationId) || !storeKind(a.kind)) return false;
    if (a.kind === 'restore') return typeof a.rollId === 'string' && a.rollId !== '';
    if (a.kind === 'resolve') return typeof a.flagId === 'string' && a.flagId !== '';
    return true;
  }
  function storeItem(a) { var o = { sub: a.sub, operationId: a.operationId, kind: a.kind, label: a.label || null, rollId: a.rollId || null }; if (a.kind === 'resolve') o.flagId = a.flagId || null; return o; }
  function storeHas(st, id) { try { return st.getItem(STORE_PREFIX + id) !== null; } catch (e) { return null; } } // 読めなければ null
  function storeSync() {
    var st = storage();
    if (!st) { storeOk = {}; return; }
    // 残量の保存だけ（C0 の 1-3 は保存の答え。入荷登録は今のとおりページを開いている間だけ ── 段 2 の補遺 §2.3 の 4）
    var hold = {}; // このページがまだ持っている操作 ID
    var mine = {}; // そのうち、このページが書くもの（端末から読んだものは書かない）
    state.aside.forEach(function (a) { if (a.kind === 'register') return; hold[a.operationId] = true; if (!a.fromStore) mine[a.operationId] = storeItem(a); });
    var p = state.pending;
    if (p && storeKind(p.kind) && p.transmitted !== false && p.sub) { hold[p.operationId] = true; if (!p.fromStore) mine[p.operationId] = storeItem(p); }
    Object.keys(storeTracked).forEach(function (id) {
      if (hold[id]) return;
      storeDone[id] = true;
      if (storeKeep[id] || storeTracked[id] === 'gone') { delete storeTracked[id]; return; } // 結果は決まっていない・もう消えている: 消さない
      try { st.removeItem(STORE_PREFIX + id); delete storeTracked[id]; } catch (e) { /* 消せなければ次にもう一度 */ }
    });
    var ok = {};
    Object.keys(hold).forEach(function (id) {
      if (storeTracked[id]) {
        var there = storeHas(st, id);
        if (there === true) ok[id] = true;
        else if (there === false) storeTracked[id] = 'gone'; // ほかのページが結果を決めて消した: 書き直さない（帯は「閉じると確かめられなくなる」）
        return;
      }
      if (!mine[id]) return; // このページが送り始めた保存だけを書く
      try { st.setItem(STORE_PREFIX + id, JSON.stringify(mine[id])); storeTracked[id] = 'written'; ok[id] = true; } catch (e) { /* 書けなくても画面は続ける（帯は「閉じると確かめられなくなる」のまま） */ }
    });
    storeOk = ok;
  }
  // 端末の項目を読み、このページの state.aside に足す。ページを開いたとき・サインインが通ったとき・残した保存の次を照会する前に読む
  // （ほかのページが読んでいる途中で消しても、もう一度読んで拾う ── UI-R3-2）。ほかのページが結果を決めて消した、端末から読んだ項目は手放す
  function storeLoad() {
    var st = storage();
    if (!st) return;
    storeSync(); // このページが手放した項目を先に片付ける（結果が決まったキーを消し、手放した印を付ける。消す前に読んで取り込み直さない）
    var keys = [], seen = {};
    try {
      // キーの並びは、ほかのページが足す・消すと途中で変わる。新しいキーが見つからなくなるまで読み直す
      for (var pass = 0; pass < 10; pass++) {
        var added = false, n = st.length;
        for (var i = 0; i < n; i++) {
          var k = st.key(i);
          if (typeof k === 'string' && k.indexOf(STORE_PREFIX) === 0 && !seen[k]) { seen[k] = true; keys.push(k); added = true; }
        }
        if (!added) break;
      }
    } catch (e) { /* 読めたところまで使う */ }
    state.aside = state.aside.filter(function (a) {
      if (!a.fromStore || storeHas(st, a.operationId) !== false) return true;
      storeDone[a.operationId] = true; delete storeTracked[a.operationId]; return false; // ほかのページが結果を決めた: 照会しない
    });
    keys.sort().forEach(function (k) {
      var a = null;
      try { a = JSON.parse(st.getItem(k)); } catch (e) { a = null; }
      if (!storeValid(a) || k !== STORE_PREFIX + a.operationId) return; // 形の違う項目は使わない（消しもしない）。残すのは残量の保存だけ
      if (storeDone[a.operationId] || (state.pending && state.pending.operationId === a.operationId)) return; // このページが手放した・いま待っている
      if (state.aside.some(function (x) { return x.operationId === a.operationId; })) return;
      storeTracked[a.operationId] = 'loaded'; // 読んだ項目は書き戻さず、このページが照会して結果が決まったら消す
      state.aside.push({ sub: a.sub, operationId: a.operationId, kind: a.kind, label: typeof a.label === 'string' ? a.label : null, rollId: typeof a.rollId === 'string' ? a.rollId : null, flagId: typeof a.flagId === 'string' ? a.flagId : null, fromStore: true });
    });
  }

  // ---- 履歴の表示（C0 ③ 3-4 ── 見たいときだけ読む） ----
  // その先の履歴を、いまの区切りの中で読んでいる途中か（C3 の U-2: 前に読んだ中身を出したあとの読み直しで、押したばかりの履歴を消さない。
  // 区切りの前に送った読み取りは、返事が効かないので途中に数えない ── 「履歴を読んでいます…」を残さない）
  function histLoading(key) { return state.hist.target === key && state.hist.gen === state.gen; }
  function clearHistory() {
    state.hist.seq += 1; // 待っている履歴の返事を出さない
    state.hist.target = null;
    state.histShown = null;
    state.histRoll = null;
    dropRestore(); // 履歴の行から開いた復元の入力も閉じる（結果を待つ間は持つ）
    ['roll', 'fabric'].forEach(function (k) { clear($(k + '-history-list')); setText(k + '-history-note', ''); show(k + '-history-note', false); });
    show('roll-history-more', false);
  }
  function renderHistoryButtons() {
    $('roll-history').disabled = !canAct() || !state.roll;
    $('fabric-history').disabled = !canAct() || !state.fabricId;
    var hr = state.histRoll;
    show('roll-history-more', !!hr && hr.more === true && state.histShown === 'roll:' + hr.rollId);
    $('roll-history-more').disabled = !canAct() || (!!hr && histLoading('roll:' + hr.rollId));
    // 「この変更の前へ戻す」のボタンの押せる・押せないを今の状態に合わせる（§8.4）
    var lock = restoreLocked();
    var rows = $('roll-history-list').children;
    for (var i = 0; i < rows.length; i++) {
      var kids = rows[i].children || [];
      for (var j = 0; j < kids.length; j++) if (kids[j].getAttribute && kids[j].getAttribute('data-restore') !== null) kids[j].disabled = lock;
    }
  }
  // 履歴の行を足す（ロールの履歴は、受け口の印で「この変更の前へ戻す」か、戻せない理由を添える ── §8.1・§8.4・§10.3）
  function appendHistory(where, items) {
    var ul = $(where + '-history-list');
    var hr = where === 'roll' ? state.histRoll : null;
    items.forEach(function (it) {
      var li = document.createElement('li');
      li.textContent = L.historyLineText(it, where === 'fabric');
      if (hr && it && typeof it.historyId === 'string') {
        hr.last = it.historyId;
        if (it.restorable === true && !hr.unavailable) {
          var b = document.createElement('button');
          b.type = 'button';
          b.textContent = 'この変更の前へ戻す';
          b.setAttribute('data-restore', it.historyId);
          b.disabled = restoreLocked();
          b.addEventListener('click', function () { openRestore(it.historyId); });
          li.appendChild(b);
        } else if (it.restorable === false && typeof it.notRestorable === 'string' && !hr.unavailable) {
          var sp = document.createElement('span');
          sp.className = 'muted';
          sp.setAttribute('data-not-restorable', it.historyId);
          sp.textContent = '（' + L.notRestorableText(it.notRestorable, hr.window) + '）';
          li.appendChild(sp);
        }
      }
      ul.appendChild(li);
    });
  }
  function dropRestoreMarks() {
    var rows = $('roll-history-list').children;
    for (var i = 0; i < rows.length; i++) {
      var kids = rows[i].children; // 本物のブラウザでは HTMLCollection（配列の道具を持たない）: 添字で末尾から外す
      for (var j = kids.length - 1; j >= 0; j--) {
        var k = kids[j];
        if (k.getAttribute && (k.getAttribute('data-restore') !== null || k.getAttribute('data-not-restorable') !== null)) rows[i].removeChild(k);
      }
    }
  }
  function historyNoteLines(where, d, count) {
    var notes = L.historyNotes(d, count);
    if (where === 'roll' && d && d.restoreUnavailable === true) notes.push(L.TEXT.restoreUnavailable);
    return notes;
  }
  function loadHistory(where) {
    if (!canAct()) return Promise.resolve(false);
    var id = where === 'roll' ? (state.roll && state.roll.rollId) : state.fabricId;
    if (!id) return Promise.resolve(false);
    clearHistory();
    var seq = state.hist.seq;
    state.hist.target = where + ':' + id;
    state.hist.gen = state.gen;
    var noteId = where + '-history-note';
    setText(noteId, '履歴を読んでいます…'); show(noteId, true); // 押した手ごたえ（C0 ③ 3-2）
    var body = where === 'roll' ? { kind: 'getHistory', rollId: id } : { kind: 'getHistory', fabricId: id };
    return callApi(withToken(body)).then(function (r) {
      if (!fresh(r) || seq !== state.hist.seq) return false; // 区切りのあと・あとで別の履歴を読んだ・別の画面を出した
      // 押したときの画面と先を今も見ているときだけ使う（一覧へ戻った・別の生地へ移ったあとの返事は、期限切れでもサインインへ回さない）
      var still = where === 'roll' ? (state.view === 'roll' && !!state.roll && state.roll.rollId === id) : (state.view === 'fabric' && state.fabricId === id);
      if (!still) { if (state.hist.target === where + ':' + id) state.hist.target = null; return false; }
      note(r);
      var o = L.readOutcome(r.transport, codeOf(r));
      var d = dataOf(r);
      if (o.kind !== 'ok' || !L.historyDataComplete(d)) {
        var o2 = o.kind !== 'ok' ? o : L.readOutcome('unexpected');
        setText(noteId, '履歴を読めませんでした。' + o2.text);
        state.hist.target = null; // 読み終えた（途中ではない）
        state.histShown = where + ':' + id; // 読めなかった文も、その詳細の履歴として出している（同じ詳細の描き直しで消さない ── Codex tg-s2c2-ui2 第1巡 UI2-R1-2）
        if (o2.kind === 'expired' || o2.kind === 'reauth') needSignin(o2.text);
        renderAll();
        return false;
      }
      if (where === 'roll') state.histRoll = { rollId: id, window: d.restoreWindow && typeof d.restoreWindow === 'object' ? d.restoreWindow : null, unavailable: d.restoreUnavailable === true, last: null, more: d.more === true };
      appendHistory(where, d.items);
      var notes = historyNoteLines(where, d, d.items.length);
      setText(noteId, notes.join('。'));
      show(noteId, notes.length > 0);
      state.histShown = where + ':' + id;
      state.hist.target = null; // 読み終えた（出した印は histShown）
      renderAll();
      return true;
    });
  }

  // ロールの履歴の続き（beforeHistoryId ── 段 3 の補遺 §8.1）。足すだけで、出している行は消さない
  function loadHistoryMore() {
    var hr = state.histRoll;
    if (!canAct() || !hr || hr.more !== true || !hr.last || state.view !== 'roll' || !state.roll || state.roll.rollId !== hr.rollId || histLoading('roll:' + hr.rollId)) return Promise.resolve(false);
    var seq = state.hist.seq;
    var id = hr.rollId;
    state.hist.target = 'roll:' + id;
    state.hist.gen = state.gen;
    setText('roll-history-note', '続きを読んでいます…'); show('roll-history-note', true);
    renderAll();
    return callApi(withToken({ kind: 'getHistory', rollId: id, beforeHistoryId: hr.last })).then(function (r) {
      if (!fresh(r) || seq !== state.hist.seq || state.histRoll !== hr) return false;
      state.hist.target = null;
      if (!(state.view === 'roll' && !!state.roll && state.roll.rollId === id)) return false;
      note(r);
      var o = L.readOutcome(r.transport, codeOf(r));
      var d = dataOf(r);
      if (o.kind !== 'ok' || !L.historyDataComplete(d)) {
        var o2 = o.kind !== 'ok' ? o : L.readOutcome('unexpected');
        if (o2.kind === 'notFound' || o2.kind === 'conflict') {
          // 続きの位置が見つからない・食い違い（§8.1・§10.3）: 出した行は古いので消し、ロールと履歴を先頭から読み直す（プレビューの同じ符号と同じ）
          var rr = rereadRollAndHistory(id);
          if (rr === true || rr === 'pending') result('履歴の続きの位置が見つからないか、食い違いがあります。ロールと履歴を読み直します');
          else if (rr === 'cleared') result('履歴の続きの位置が見つからないか、食い違いがあります。履歴を閉じました');
          else setText('roll-history-note', '見つからないか、食い違いがあります。もう一度「履歴を見る」を押してください');
          renderAll();
          return false;
        }
        setText('roll-history-note', '続きを読めませんでした。' + o2.text);
        if (o2.kind === 'expired' || o2.kind === 'reauth') needSignin(o2.text);
        renderAll();
        return false;
      }
      hr.more = d.more === true;
      if (d.restoreWindow && typeof d.restoreWindow === 'object') hr.window = d.restoreWindow;
      if (d.restoreUnavailable === true && !hr.unavailable) {
        hr.unavailable = true;
        dropRestoreMarks(); // 先に出した行の「戻す」と戻せない理由も外す（履歴の行は残す ── §10.3）
        dropRestore();
      }
      appendHistory('roll', d.items);
      var notes = historyNoteLines('roll', { more: hr.more, withheld: d.withheld, restoreUnavailable: hr.unavailable }, $('roll-history-list').children.length);
      setText('roll-history-note', notes.join('。'));
      show('roll-history-note', notes.length > 0);
      renderAll();
      return true;
    });
  }

  // ---- 復元（段 3 の補遺 §8.3・§8.4・§10.1） ----
  var restoreSeq = 0;
  // 「この変更の前へ戻す」を押せない: 送れない・読み取りの途中・道具・結果を待つ操作がある・残量に未保存の調整がある・プレビューを読んでいる
  function restoreLocked() {
    var roll = state.roll;
    return !canAct() || !roll || state.view !== 'roll' || editLocked() || !!state.pending || busySaving() || draftUnsaved(roll) ||
      histLoading('roll:' + roll.rollId) || (!!state.histRoll && state.histRoll.unavailable === true) || // 履歴を読んでいる間・戻す操作を使えない（§8.4・§10.3）
      (!!state.restore && state.restore.loading) || (devStaleRoll !== null && devStaleRoll === roll.rollId);
  }
  // 読み直しを待つ復元（rs.reopen）: 押せる状態になったら 1 回だけ同じ行のプレビューを読む。本人・ロール・画面が替わった、戻す操作を使えなくなったなら、入力を閉じて終える
  function resumeRestore() {
    var rs = state.restore;
    if (!rs || rs.reopen !== true) return;
    var hr = state.histRoll;
    if (rs.sub !== state.sub || !state.roll || state.roll.rollId !== rs.rollId || state.view !== 'roll' || !hr || hr.rollId !== rs.rollId || hr.unavailable === true) { state.restore = null; return; }
    if (restoreLocked()) {
      // 読み取りの途中など: 次の描き直しで見る。利用者の手で外れる条件なら、何を待っているかを出す
      rs.problem = draftUnsaved(state.roll) ? '残量の調整を取り消すと、もう一度確かめます（調整を保存したら、履歴からもう一度戻してください）' : '確かめ直しています…';
      return;
    }
    rs.reopen = false;
    openRestore(rs.targetHistoryId, true);
  }
  // 復元の入力を閉じる（このロールの復元の結果を待つ間は持つ）
  function dropRestore() {
    var rs = state.restore, p = state.pending;
    if (rs && p && p.kind === 'restore' && p.rollId === rs.rollId) return;
    state.restore = null;
  }
  // プレビューを読む（§8.3）。keepReason: 理由を残す（同じ行のプレビューの読み直し ── PREVIEW_STALE・STALE_OPERATION のあと）
  function openRestore(historyId, keepReason) {
    var roll = state.roll;
    if (restoreLocked() || !state.histRoll || state.histRoll.rollId !== roll.rollId) return Promise.resolve(false);
    restoreSeq += 1;
    var seq = restoreSeq;
    var reason = keepReason && state.restore && state.restore.rollId === roll.rollId && state.restore.targetHistoryId === historyId ? state.restore.reason : '';
    state.restore = { rollId: roll.rollId, targetHistoryId: historyId, data: null, loading: true, problem: '', reason: reason, seq: seq };
    renderAll();
    return callApi(withToken({ kind: 'getRestorePreview', rollId: roll.rollId, targetHistoryId: historyId })).then(function (r) {
      var rs = state.restore;
      if (!fresh(r) || !rs || rs.seq !== seq) return false; // 区切りのあと・閉じた・別の行を押した
      note(r);
      rs.loading = false;
      var o = L.readOutcome(r.transport, codeOf(r));
      var d = dataOf(r);
      if (o.kind === 'ok' && !L.previewDataValid(d)) o = L.readOutcome('unexpected');
      if (o.kind !== 'ok') {
        if (o.kind === 'notFound' || o.kind === 'conflict') {
          // 見つからない・食い違い（§10.3）: 閉じて、ロールと履歴を読み直す
          state.restore = null;
          result('見つからないか、食い違いがあります');
          rereadRollAndHistory(rs.rollId);
        } else {
          rs.problem = o.text;
          if (o.kind === 'expired' || o.kind === 'reauth') needSignin(o.text);
        }
        renderAll();
        return false;
      }
      rs.data = d;
      renderAll();
      return true;
    });
  }
  function rereadRollAndHistory(rollId) {
    if (!canAct() || state.view !== 'roll' || !state.roll || state.roll.rollId !== rollId) return false;
    // 利用者が先に始めた画面の読み取り（生地へ戻る など）を追い越さない: 古い履歴だけ閉じて、その読み取りに任せる（第2巡 R2-2）
    if (state.navLoading) {
      clearHistory();
      // 先に始まった読み取りが同じロールの読み直しなら、その返事を使い、引き続きそのロールを出すときだけ履歴を先頭から読む（第3巡 R3-1）
      if (state.navTarget === 'getRoll:' + rollId) { state.histAfterNav = { n: state.nav, rollId: rollId }; return 'pending'; }
      return 'cleared';
    }
    clearHistory();
    openRoll(rollId).then(function (ok) { if (ok && state.view === 'roll' && state.roll && state.roll.rollId === rollId) loadHistory('roll'); });
    return true;
  }
  function restoreSendLocked() { return restoreLocked(); }
  function renderRestore() {
    var rs = state.restore, roll = state.roll;
    var on = !!rs && !!roll && state.view === 'roll' && roll.rollId === rs.rollId;
    show('restore-form', on);
    if (!on) return;
    show('restore-loading', rs.loading);
    var d = rs.data;
    var lines = $('restore-lines');
    clear(lines);
    L.previewLines(d).forEach(function (t) { var li = document.createElement('li'); li.textContent = t; lines.appendChild(li); });
    var pendingThis = !!state.pending && state.pending.kind === 'restore' && state.pending.rollId === rs.rollId;
    var problem = rs.problem || (d && d.restorable === false ? L.notRestorableText(d.notRestorable, state.histRoll ? state.histRoll.window : null) : '');
    if (pendingThis) problem = '戻した結果を待っています（変えられません）';
    setText('restore-problem', problem);
    show('restore-problem', !!problem);
    var can = !!d && d.restorable === true; // 参考の表示だけなら保存のボタンを出さない（§10.3）
    show('restore-reason-row', can);
    setText('restore-reason-label', can && d.reasonRequired ? '理由（必須・500 字まで ── ほかの人の変更をまたぐため）' : '理由（任意・500 字まで）');
    var ta = $('restore-reason');
    if (ta.value !== rs.reason) ta.value = rs.reason;
    ta.disabled = pendingThis || !canAct();
    show('restore-send', can);
    $('restore-send').disabled = !can || restoreSendLocked() || !L.restoreReasonOk(rs.reason, d.reasonRequired);
    $('restore-cancel').disabled = pendingThis;
  }
  function sendRestore() {
    var rs = state.restore, roll = state.roll;
    if (!rs || !roll || roll.rollId !== rs.rollId || !rs.data || rs.data.restorable !== true || restoreSendLocked() || !L.restoreReasonOk(rs.reason, rs.data.reasonRequired)) return;
    var operationId = L.newOperationId(rs.data.epoch, Date.now(), randomBytes()); // 操作 ID はプレビューの返事の世代で作る（S3A-R2-2）
    var payload = L.restorePayload(operationId, rs.rollId, rs.data, rs.targetHistoryId, rs.reason);
    state.pending = { kind: 'restore', sub: state.sub, operationId: operationId, payload: payload, rollId: rs.rollId, fabricId: roll.fabricId || null, label: textOf(roll.fabricName) + ' ' + textOf(roll.rollLabel), base: roll.remainingUnits, phase: 'sending', sends: 0, seq: 0, inflight: false, transmitted: false };
    result('');
    sendSave(); // 返事を待つ間もロールの詳細に残る（訂正・編集と同じ）
  }
  // 受け口の失敗の符号（返事の符号、照会なら結果の符号）
  function failedCode(r) {
    var c = codeOf(r);
    if (c === 'FAILED') { var d = dataOf(r); return d && d.result && typeof d.result.code === 'string' ? d.result.code : ''; }
    // 照会の「届いていない・送り直せない」は理由の符号で決める（受付の期限切れ STALE_OPERATION は、直接の答えと同じく同じ行のプレビューを読み直す ── §10.1）
    if (c === 'NOT_RECEIVED') { var n = dataOf(r); return n && n.resendable === false && typeof n.reason === 'string' ? n.reason : c; }
    return c || '';
  }
  // 復元を手放したあと（§10.1）: 理由の欄へ戻す・プレビューを読み直す・履歴を読み直す・ロールと履歴を読み直す
  function restoreAfterFail(p, o, code) {
    var rs = state.restore;
    var mine = !!rs && rs.rollId === p.rollId;
    var follow = o.outcome === 'failed' || o.outcome === 'notAccepted' ? L.restoreFollowUp(code) : 'none';
    if (follow === 'reason') { if (mine) rs.problem = ''; return; } // 入力を残す（新しい操作 ID で送り直せる）
    if (follow === 'preview' && mine) {
      // 同じ行のプレビューを、理由を残して読み直す。いまほかの読み取り（履歴の続き・画面の読み取り）の途中なら、終わってから 1 回だけ（resumeRestore ── 第2巡 R2-1）
      rs.data = null; rs.reopen = true; rs.sub = state.sub; rs.problem = '確かめ直しています…';
      resumeRestore();
      return;
    }
    if (mine) state.restore = null;
    if (follow === 'history' && state.view === 'roll' && state.roll && state.roll.rollId === p.rollId) loadHistory('roll');
    if (follow === 'roll') rereadRollAndHistory(p.rollId);
  }

  // ---- 要確認の印の一覧・確認済みにする（段 3 の補遺 §8.2・§10.2） ----
  function flagLocked() { return !canAct() || !!state.pending || busySaving() || state.navLoading || devRunning() || state.flags.loading === true; } // 一覧を読んでいる間は、置き換わる古い行から次の確認を始めない（第2巡 R2-3）
  function loadFlags(more) {
    var fl = state.flags;
    if (!canAct() || state.view !== 'admin') return Promise.resolve(false);
    var before = more && fl.items.length > 0 ? fl.items[fl.items.length - 1].flagId : undefined;
    if (more && !before) return Promise.resolve(false);
    if (more && fl.loading === true) return Promise.resolve(false); // 読んでいる途中の一覧の末尾を使わない（R3-2）
    fl.seq += 1;
    var seq = fl.seq;
    fl.loading = true;
    fl.note = '印を読んでいます…';
    renderFlags();
    var body = { kind: 'listReviewFlags' };
    if (before) body.beforeFlagId = before;
    return callApi(withToken(body)).then(function (r) {
      if (state.flags === fl && fl.seq === seq) fl.loading = false; // いちばん新しい読み取りの返事（捨てる返事でも、待ちの印は外す）
      if (!fresh(r) || state.flags !== fl || fl.seq !== seq || state.view !== 'admin') { renderAll(); return false; }
      note(r);
      var o = L.readOutcome(r.transport, codeOf(r));
      var d = dataOf(r);
      if (o.kind === 'ok' && !L.flagsDataValid(d)) o = L.readOutcome('unexpected');
      if (o.kind !== 'ok') {
        fl.note = o.kind === 'notFound' || o.kind === 'conflict' ? '見つからないか、食い違いがあります。一覧を読み直してください' : '印を読めませんでした。' + o.text;
        if (o.kind === 'expired' || o.kind === 'reauth') needSignin(o.text);
        else if (o.kind === 'forbidden') denyAdmin();
        renderAll();
        return false;
      }
      if (!before) fl.items = [];
      fl.items = fl.items.concat(d.flags);
      fl.more = d.more;
      fl.epoch = typeof r.reply.epoch === 'number' ? r.reply.epoch : undefined; // 確認済みにするの操作 ID はこの世代で作る
      fl.note = fl.items.length === 0 ? '要確認の印はありません' : '';
      if (fl.form && !fl.items.some(function (f) { return f.flagId === fl.form.flagId && L.flagResolvable(f); }) && !(state.pending && state.pending.kind === 'resolve')) fl.form = null; // 選んでいた印が一覧に無い・押せない
      renderAll();
      return true;
    });
  }
  function renderFlags() {
    var fl = state.flags;
    var ul = $('flag-list');
    clear(ul);
    var lock = flagLocked();
    fl.items.forEach(function (f) {
      var li = document.createElement('li');
      var div = document.createElement('div');
      div.style.padding = '6px 10px';
      div.style.whiteSpace = 'pre-line';
      div.textContent = L.flagLines(f).join('\n');
      li.appendChild(div);
      if (L.flagResolvable(f)) {
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = '確認済みにする';
        b.disabled = lock;
        b.addEventListener('click', function () { openFlagForm(f); });
        li.appendChild(b);
      }
      ul.appendChild(li);
    });
    setText('flag-note', fl.note);
    show('flag-note', !!fl.note);
    show('flag-more', fl.more === true && fl.items.length > 0);
    $('flag-more').disabled = !canAct() || fl.loading === true; // 一覧を読んでいる間は、置き換わる一覧の末尾から続きを読まない（R3-2）
    var fm = fl.form;
    show('flag-form', !!fm && state.view === 'admin');
    if (!fm) return;
    var pend = !!state.pending && state.pending.kind === 'resolve';
    // 世代が無い（全体の状態が通常でない ── 確かめの要る操作が先）: 押せない理由を添える
    setText('flag-target', fm.label + (pend ? '　── 結果を待っています' : typeof fl.epoch !== 'number' ? '　── いまは確認済みにできません（確かめの要る操作が先です）' : ''));
    var ta = $('flag-memo');
    if (ta.value !== fl.memo) ta.value = fl.memo;
    ta.disabled = pend || !canAct();
    $('flag-send').disabled = lock || typeof fl.epoch !== 'number' || !L.reasonOk(fl.memo);
    $('flag-cancel').disabled = pend;
  }
  function openFlagForm(f) {
    if (flagLocked() || !L.flagResolvable(f)) return;
    state.flags.form = { flagId: f.flagId, label: L.flagLines(f)[0] };
    state.flags.memo = '';
    renderAll();
  }
  function sendResolve() {
    var fl = state.flags, fm = fl.form;
    if (!fm || flagLocked() || typeof fl.epoch !== 'number' || !L.reasonOk(fl.memo)) return;
    var operationId = L.newOperationId(fl.epoch, Date.now(), randomBytes());
    state.pending = { kind: 'resolve', sub: state.sub, operationId: operationId, payload: L.resolvePayload(operationId, fm.flagId, fl.memo), rollId: null, flagId: fm.flagId, fabricId: null, label: fm.label, phase: 'sending', sends: 0, seq: 0, inflight: false, transmitted: false };
    result('');
    sendSave();
  }
  // 確認済みにするの結果（§10.2）。ロールの中身は変えないので、前に読んだ中身・履歴は捨てない。決まったら印の一覧を読み直す
  function applyResolveOutcome(p, o, r, f, text) {
    var code = failedCode(r);
    var fm = state.flags.form;
    var mine = !!fm && fm.flagId === p.flagId;
    if (!state.pending) {
      if (mine && !(o.outcome === 'failed' && code === 'NOTE_TOO_LONG')) { state.flags.form = null; state.flags.memo = ''; } // メモが長すぎるときだけ入力に戻す
    }
    result(text);
    if (o.outcome === 'success') {
      var seqNow = state.resultSeq;
      setTimeout(function () { if (state.resultSeq === seqNow) { result(''); renderAll(); } }, SUCCESS_SHOW_MS);
    }
    if (f.signin) { if (o.auth === 'account') state.noAutoPrompt = true; needSignin(o.text, o.auth === 'account'); } else msg('');
    var fixMemo = !state.pending && o.outcome === 'failed' && code === 'NOTE_TOO_LONG'; // メモを直す答え: 一覧は変わっていないので読み直さない（印と入力を残す ── 2 ページ目の印でも）
    if (!state.pending && !fixMemo && state.view === 'admin' && canAct()) loadFlags();
    nextAside();
    renderAll();
  }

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

  // 道具 9: 大きい本文を送る・受け取る（C1 の M-2・M-3 ── 受け口の開発用の devProbeEcho。本人のトークンは送らない）
  // 1 組: 本文 1,000,000・2,000,000・3,000,000 字（受け口の上限ちょうど）を送る（返しは無し）→ 小さい本文で 2,700,000 字を返させる。
  // ECHO_ROUNDS 組（1 組目は冷えた状態として分ける ── 決めごと C0 §1 の「5 回以上」）。重ねない
  var ECHO_STEPS = [{ n: 1000000, r: 0 }, { n: 2000000, r: 0 }, { n: 3000000, r: 0 }, { n: 0, r: 2700000 }];
  var ECHO_ROUNDS = 6;
  function echoBody(n, r) {
    // 送る本文（JSON の文字）の長さがちょうど n になるように pad を埋める（n が小さければ pad は空）
    var head = { kind: 'devProbeEcho', returnChars: r, pad: '' };
    var over = JSON.stringify(head).length;
    head.pad = n > over ? new Array(n - over + 1).join('y') : '';
    return head;
  }
  DEV.echo = function () {
    if (!devFree()) return;
    var gen = state.gen;
    var lines = ['大きい本文（M-2・M-3）'];
    var k = 0;
    var total = ECHO_STEPS.length * ECHO_ROUNDS;
    var next = function () {
      if (gen !== state.gen) return;
      if (k >= total) { devOut(lines.concat(['おわり（結果は自動で送ります）'])); devEnd(gen); return; }
      var st = ECHO_STEPS[k % ECHO_STEPS.length];
      k++;
      var body = echoBody(st.n, st.r);
      devLabelNow = JSON.stringify({ m: st.r > 0 ? 'M-3' : 'M-2', n: st.n, r: st.r, k: k, g: Math.ceil(k / ECHO_STEPS.length) }); // 送る直前の計時の行に付く（timingStart）。g: 組の番号（1 は冷えた状態）
      callApi(body).then(function (r) {
        if (gen !== state.gen) return;
        var d = dataOf(r);
        var ok = codeOf(r) === 'OK' && d && typeof d.chars === 'number';
        var got = ok && typeof d.back === 'string' ? d.back.length : null;
        lines.push(k + '\t' + (st.r > 0 ? '返し ' + st.r : '送り ' + st.n) + '\t' + (codeOf(r) || r.transport) + '\t' + msText(r) + (ok ? '\t受け口の読み ' + d.parseMs + ' ms・受けた ' + d.chars + ' 字' + (got !== null ? '・返った ' + got + ' 字' : '') : ''));
        devOut(lines);
        if (!ok) { devOut(lines.concat([k + ' 回目で止めた'])); devEnd(gen); return; }
        if (st.r > 0 && got !== st.r) { devOut(lines.concat([k + ' 回目で返った字数が違うので止めた'])); devEnd(gen); return; }
        devRecordLocal('echoParse', d.parseMs, JSON.stringify({ m: st.r > 0 ? 'M-3' : 'M-2', n: d.chars, k: k, g: Math.ceil(k / ECHO_STEPS.length) })); // 受け口の中の読みの時間（M-2 の 1 秒の線）
        next();
      });
    };
    devStart('大きい本文');
    next();
  };
  // 道具 5: 写真を縮める（B-11。どこにも送らない）。続けて保存・読むの間は受け付けず、その間に終わった結果は欄に書かない（C4T-R4）
  var PHOTO_LONG = 1600; // 設計書 §2.3 の案
  var PHOTO_LIMIT = 2000000; // 設計書 §3.2 の案（受け口の上限）
  var PHOTO_THUMB_LONG = 320; // 小さい写し（段 4 の補遺 §2.2 の 2・計画 zc-2026-12-s4b の C1 の M-1）
  var PHOTO_THUMB_LIMIT = 200000; // 小さい写しの上限（補遺 §12 の問い 5 の案）
  var PHOTO_QUALITIES = [0.8, 0.7, 0.6, 0.5, 0.4]; // 品質を下げながら上限の内に収める（補遺 §10 の 2 ── 構成 D の作りを写す。★ 段は仮の値）
  // 測りの行を計時の一覧に足す（受け口を呼ばない測り ── C1 の M-1。結果を送る道で送る。label は 120 字まで・@ を含めない）
  function devRecordLocal(kind, ms, label) {
    timingSeq++;
    timings.push({ seq: timingSeq, at: new Date(), kind: kind, result: 'OK', ms: ms, gapMs: null, overlap: 0, t: null, v: null, label: label, sent: false, actorId: devActorNow(), device: devDeviceNow() });
    if (timings.length > 200) timings.shift();
  }
  // 縮める（長辺 long の JPEG。品質を PHOTO_QUALITIES の順に下げ、limit バイト以内になったところで止める）。
  // done(blob, fit, q, tries): blob は最後に作ったもの（上限の外のこともある ── 呼ぶ側が照らす）。q はそのときの品質、tries は作った回数
  function shrinkTo(img, long, limit, done) {
    var fit = L.fitLongSide(img.naturalWidth, img.naturalHeight, long);
    if (!fit) { done(null, null, null, 0); return; }
    var canvas = document.createElement('canvas');
    canvas.width = fit.w;
    canvas.height = fit.h;
    canvas.getContext('2d').drawImage(img, 0, 0, fit.w, fit.h);
    var i = 0;
    var step = function () {
      var q = PHOTO_QUALITIES[i];
      canvas.toBlob(function (blob) {
        i++;
        if (!blob || blob.size <= limit || i >= PHOTO_QUALITIES.length) { done(blob, fit, q, i); return; }
        step();
      }, 'image/jpeg', q);
    };
    step();
  }
  function devPhoto(file) {
    if (!file || devRunning()) return;
    var mySeq = ++photoSeq;
    var mine = function () { return mySeq === photoSeq && !devRunning(); }; // 途中で道具が始まった（終わったあとも）なら書かない
    var t0 = clockMs();
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      shrinkTo(img, PHOTO_LONG, PHOTO_LIMIT, function (blob, fit, q, tries) {
        var ms = Math.round(clockMs() - t0); // 選んでから本体ができるまで（写真を読む時間を含む）
        if (!fit) { URL.revokeObjectURL(url); if (mine()) devOut(['寸法を読めませんでした']); return; }
        if (!mine()) { URL.revokeObjectURL(url); return; } // 続けて保存・読むの出力を書き換えない
        if (!blob) { URL.revokeObjectURL(url); devOut(['縮められませんでした（toBlob が空）']); return; }
        var t1 = clockMs();
        shrinkTo(img, PHOTO_THUMB_LONG, PHOTO_THUMB_LIMIT, function (thumb, tfit, tq, ttries) {
          var tms = Math.round(clockMs() - t1); // 小さい写しだけの時間
          URL.revokeObjectURL(url);
          if (!mine()) return;
          // 結果の道へ送る行（C1 の M-1。画像は送らない ── 大きさと寸法だけ）
          // t: 端末が渡した写真の種類（image/ を外す ── HEIC のまま来たかを見る）。n: 品質を下げて作った回数
          devRecordLocal('photoShrink', ms, JSON.stringify({ s: 'full', t: String(file.type || '-').replace('image/', '').slice(0, 12), o: file.size, r: blob.size, w: fit.w, h: fit.h, ow: img.naturalWidth, oh: img.naturalHeight, q: q, n: tries }));
          if (thumb && tfit) devRecordLocal('photoShrink', tms, JSON.stringify({ s: 'thumb', r: thumb.size, w: tfit.w, h: tfit.h, q: tq, n: ttries }));
          devOut([
            '写真（B-11・C1 の M-1。画像は送っていません。時間と大きさは「結果を送る」で送ります）',
            '元: ' + (file.type || '種類なし') + '・' + file.size + ' バイト・' + img.naturalWidth + '×' + img.naturalHeight,
            '縮めた: image/jpeg（品質 ' + q + '・' + tries + ' 回目）・' + blob.size + ' バイト・' + fit.w + '×' + fit.h + (fit.scaled ? '' : '（縮めずそのまま）'),
            '上限 ' + PHOTO_LIMIT + ' バイトの' + (blob.size <= PHOTO_LIMIT ? '内' : '外'),
            'かかった時間 ' + ms + ' ms（選んでから本体まで）',
            thumb && tfit ? '小さい写し: ' + thumb.size + ' バイト（上限 ' + PHOTO_THUMB_LIMIT + ' の' + (thumb.size <= PHOTO_THUMB_LIMIT ? '内' : '外') + '）・' + tfit.w + '×' + tfit.h + '・品質 ' + tq + '・' + tms + ' ms' : '小さい写しを作れませんでした',
          ]);
          var prev = $('dev-photo-preview');
          if (prev) { if (prev.src && prev.src.indexOf('blob:') === 0) URL.revokeObjectURL(prev.src); prev.src = URL.createObjectURL(blob); prev.hidden = false; }
        });
      });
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
    $('gauge').addEventListener('input', function (e) {
      var roll = state.roll;
      var dr = roll && draftOf(roll.rollId);
      if (!dr || editLocked() || rollPending(roll.rollId) || !L.rollEditable(roll, state.rollEpoch)) { renderRoll(); return; }
      var v = Math.round(Number(e.target.value));
      if (!isFinite(v)) { renderRoll(); return; }
      dr.adjusted = Math.max(0, Math.min(roll.initialUnits, v)); // 0 〜 入荷時長さ（T-12）
      dr.chosen = L.defaultChosen(roll.remainingUnits, dr.adjusted, dr.chosen); // 減らしたら「使用」から（D-2）
      renderRoll();
    });
    $('switch-account').addEventListener('click', switchAccount);
    $('roll-history').addEventListener('click', function () { loadHistory('roll'); });
    $('fabric-history').addEventListener('click', function () { loadHistory('fabric'); });
    $('check').addEventListener('click', function () { checkResult(); });
    $('resend').addEventListener('click', resend);
    // 入荷時長さの訂正・付帯情報の編集（C0 ④）
    $('corr-open').addEventListener('click', function () { openRollEdit('initial'); });
    $('info-open').addEventListener('click', function () { openRollEdit('info'); });
    $('corr-cancel').addEventListener('click', closeRollEdit);
    $('info-cancel').addEventListener('click', closeRollEdit);
    $('corr-send').addEventListener('click', function () { sendRollEdit('initial'); });
    $('info-send').addEventListener('click', function () { sendRollEdit('info'); });
    [['corr-reason', 'reason:initial'], ['info-reason', 'reason:info'], ['info-date', 'receivedDate'], ['info-supplier', 'supplier'], ['info-project', 'projectNo'], ['info-note', 'note']].forEach(function (x) {
      $(x[0]).addEventListener('input', function (e) {
        var roll = state.roll; var ed = roll ? rollEditOf(roll.rollId) : null;
        if (!ed || rollEditLocked(roll)) return;
        if (x[1].indexOf('reason:') === 0) ed.reasons[x[1].slice(7)] = e.target.value; else ed.info[x[1]] = e.target.value;
        renderRoll();
      });
    });
    // 復元・確認済みにする（段 3 の補遺 §8.4・§10）
    $('roll-history-more').addEventListener('click', function () { loadHistoryMore(); });
    $('restore-cancel').addEventListener('click', function () { dropRestore(); renderAll(); });
    $('restore-send').addEventListener('click', sendRestore);
    $('restore-reason').addEventListener('input', function (e) { var rs = state.restore; if (!rs || (state.pending && state.pending.kind === 'restore')) return; rs.reason = e.target.value; renderRestore(); });
    $('flag-more').addEventListener('click', function () { loadFlags(true); });
    $('flag-cancel').addEventListener('click', function () { if (state.pending && state.pending.kind === 'resolve') return; state.flags.form = null; renderAll(); });
    $('flag-send').addEventListener('click', sendResolve);
    $('flag-memo').addEventListener('input', function (e) { if (!state.flags.form || (state.pending && state.pending.kind === 'resolve')) return; state.flags.memo = e.target.value; renderFlags(); });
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
      radios[i].addEventListener('change', function (e) { var dr = state.roll && draftOf(state.roll.rollId); if (dr && !editLocked() && !rollPending(state.roll.rollId)) { dr.chosen = e.target.value; } renderRoll(); });
    }
    $('reason').addEventListener('input', function (e) { var dr = state.roll && draftOf(state.roll.rollId); if (dr && !editLocked() && !rollPending(state.roll.rollId)) dr.reason = e.target.value; $('save').disabled = !L.canSave(saveState()); });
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
    storeLoad(); // 前にページを閉じたときの、結果を待つ保存（C-2 の 1-3）
    renderFooter();
    renderDetails();
    renderPendingBar();
    initSignIn();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
