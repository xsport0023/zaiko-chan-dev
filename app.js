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
  var Q = window.ZcLabel; // QR とラベルの部品（段 5）
  var cfg = window.ZC_CONFIG || {};
  var dev = cfg.devMarks === true && /(^|[?&])dev=1(&|$)/.test(window.location.search.slice(1));

  var state = {
    token: null, firstToken: null, sub: null, user: null,
    gen: 0, // 本人の世代
    navAway: false, // 読み取りを待つ先が、いま出している画面と別か（待つ間のカードを出すか ── E-54）
    nav: 0, navLoading: false, // 画面の移りの番号と、読み取りを待っているか
    fabricNames: {}, // 生地 ID → このページが読んだ名前 { name, title, serial }（正しい形の返事から。要求の番号が新しいものを残す ── §8.6 の 6 (d)(e)）
    counts: {}, // 生地 ID → 数を持つ返事のうち、いちばん後に送った要求の返事の数 { serial, vals }（§8.6 の 9。届いた順では決めない）
    markAt: {}, // 生地 ID → 最後に印を立てた（上げた）時点の要求の番号（印が外れても忘れない。本人が替わったら捨てる ── §8.6 の 2・8）
    fabricMarks: {}, // 生地の確認中の印（生地 ID → 立てた時点のいちばん新しい要求の番号 ── 補遺 §8.6）
    s4Write: 0, fabricStale: {}, rereadTarget: null, rereadNav: null, // 生地マスタ・写真の書き込みが変えた（かもしれない）回数と、読み直しが通っていない生地（S4BUI-R2-8）
    histAfterNav: null, // { n, rollId }: 番号 n の画面の読み取り（そのロールの読み直し）が終わったら、履歴を先頭から読む（R3-1）。同じロールの読み取りが後から始まったら、その番号へ引き継ぐ
    signing: false, // サインインの返事を待っているか
    authed: false, // いまの区切りで、受け口がサインインを通したか（偽の間は、サインインのほかに何も送らない）
    adminAllowed: false, // 管理者の導線を出してよいか（サインインが通ったとき権限から決め、管理者の画面を拒まれたら偽にする ── C2-R17）
    navTarget: null, // 待っている読み取りの先（'getRoll:R1' など。保存の成功のあとの読み直しが利用者の移動を追い越さないため）
    view: 'signin', resumeView: null,
    fabricId: null, rollId: null,
    roll: null, rollEpoch: undefined,
    fabric: null, fabricEpoch: undefined, // 生地詳細に出している生地と、それと組の世代（新しく読めたときだけ数。入荷登録の操作 ID に使う）
    intake: null, // 入荷登録の入力 { fabricId, fabricName, fabricCode, std, active, step: 'head' | 0.. | 'confirm', form: { count, lengths, receivedDate, supplier, projectNo, note, ownerKind, ownerName, widthUnits, faceSide }, ws（生地幅の設定 { choices, max }）, touched }
    drafts: {}, // ロールごとの入力の下書き { adjusted, chosen, reason, base }
    scrollKeep: {}, scrollMoving: null, scrollAt: null, scrollGen: 0, scrollHold: null, scrollSnap: null, // 画面ごとの離れたときの送り位置 { key, y }（戻ったときに使う ── U5 の答え）と、移ったばかりの画面
    rollEdits: {}, // ロールごとの 2 つの操作の入力 { mode: 'initial'|'info'|null, initial, info: { receivedDate, supplier, projectNo, note, owner, widthUnits, faceSide }, infoBase（開いた時点の値）, ownerKind（'self'|'other'|null ── 所有者を選んだか）・ownerName, reasons: { initial, info }, keeps: { initial, info }（残す印 ── 3-1） }（C0 ④ 4-3・4-4。サインインし直しでは保ち、本人を替えたら消す）
    // 結果の分からない保存・入荷登録・入荷時長さの訂正・付帯情報の編集: { kind: 'save'|'register'|'correct'|'edit', sub, operationId, payload, rollId, fabricId, label, phase: 'sending'|'unknown'|'resendable', sends, seq, inflight }
    pending: null,
    aside: [], // 別の本人がサインインしたときに残した前の本人の保存（{ sub, operationId } だけ）
    last: { code: '', v: '', operationId: '' },
    rereadPrompt: null, // 結果の欄に出している読み直しを促す文の印 { rollId }（AC-U-W-14。読み直しが通ったら消す）
    memo: { list: null, fabric: {}, roll: {} }, // 前に読んだ中身 { data, at }（S-5。画面の記憶の中だけ）
    rollLinks: {}, // このページが読んだロールの生地 ID とロール番号 { rollId: { fabricId, rollLabel } }（どちらもロールの値で替わらない。控えを捨てても残し、本人を替えたら消す ── 帯・結果・知らせの名前 §8.6 の 6 (e)）
    shownAt: { list: null, fabric: null, roll: null }, // 出している一覧・生地・ロールの中身を受け取った時刻（一覧: 数 ／ 生地・ロール: { id, at }）。前に読んだ中身として持たない（形が欠けた）中身も、出したら持つ（対応表 §11.2 ── Codex tg-s2c2-ui-v2 第1巡 UI-V2-R1-2）
    cacheMark: null, // 前に読んだ中身を出している印 { target, at, failed, afterSave }（AC-U-C-2・AC-U-C-4）
    notices: [], // 失敗と決まった保存の知らせ [{ rollId, fabricId, base, text, gone }]（C-2 の 1-2。ロールごとに 1 つ。そのロールを開くまで消さない）
    asideCheck: null, // 残した保存を続けて照会している間の約束（サインインの直後の画面の読み取りを待たせる）
    noAutoPrompt: false, // 「別のアカウントに替える」を押してから・本人の拒否を受けてから、次にサインインが通るまで、自動のサインインを試さない（AC-U-S-6・UI-R2-4）
    afterSave: null, // 保存を送って戻った生地の ID（保存の結果が出たら、その生地の詳細を読み直す ── 2-4）
    resultSeq: 0, // 結果の欄を書き換えた回（成功の文を 4 秒で消すとき、あとで書き換えていれば消さない）
    hist: { seq: 0, target: null, gen: null }, // 履歴の読み取りの番号（いちばん新しいものだけを出す）と、待っている先（'roll:R1' など）と、送った区切り
    histShown: null, // 出している履歴の先（'roll:R1' ・ 'fabric:F1'）
    histRoll: null, // ロールの履歴の窓と続き { rollId, window, unavailable, last（いちばん古く出した行の ID）, more }（段 3 の補遺 §8.1）
    retire: null, // 廃棄・取消・戻しの入力 { rollId, mode（discard・cancel・unretire）, reason }（段 4 の補遺 第2部 §29）
    rollFrom: null, // ロール詳細の「戻る」の先（'deletewait' なら削除待ちの一覧 ── §29.1）
    dw: { items: [], unidentified: 0, loaded: false }, // 削除待ちの一覧の行（§26）と、ID を読めないロールの本数（段 6 の補遺 第1部 §7.4）
    jobs: { seq: 0, notice: null, noticeSerial: 0, data: null, note: '', jump: false }, // 夜の処理（段 6 の補遺 第1部 §6.3 ── 管理者だけ）: 帯の材料と、欄の中身
    restore: null, // 復元の入力 { rollId, targetHistoryId, data（プレビューの返事）, loading, problem, reason, seq }（§8.4）
    flags: { seq: 0, epoch: undefined, items: [], more: false, form: null, memo: '', note: '' }, // 要確認の印の一覧（§8.2）と、確認済みにする入力 form: { flagId, label }
    // 段 4: 生地マスタ（管理者 ── 段 4 の補遺 第1部 §8.1・§8.5）: 一覧（廃止も）・種類の選択肢・世代・入力 form: { mode: 'register'|'edit', fabricId, version, base, epoch, label, problems }
    users: freshUsers(), usersWrite: 0, // 利用者の画面（段 4 の補遺 第3部 §38）と、利用者の書き込みが変えた（かもしれない）回数
    // 段 5: 読み取りの画面 { phase: 'starting'（カメラを求めている）| 'reading' | 'stopped', noCamera, labelNote } ／ 標準カメラから入ったときの値 { ids }（ページの中だけ）
    scan: { phase: 'stopped', noCamera: false, labelNote: '' }, entry: null,
    labels: freshLabels(), labelsSeq: 0, // ラベルの印刷の画面と、一覧を古くした（かもしれない）回数
    qrStale: {}, staleRolls: {}, staleNo: 0, resultQr: null, labelsWant: null, labelsDenied: false, // labelsWant: 印刷の画面で初めから選んでおくもの・labelsDenied: 印刷を受け口に断られた
    // QR を出してはいけないロール（読み直しの途中・読み直せていない）・登録の結果の QR { rollId, label, seq, phase, item }
    master: { epoch: undefined, items: [], types: null, typesUnavailable: false, form: null, codeSeq: 0 }, // codeSeq: 入力欄の要求の番号（開く・やめる・種類を選ぶで進め、古い詳細・記号の既定の返事を捨てる ── S4BUI-R1-5）
    afterNav: null, // 書き込みが決まったとき画面の読み取りが途中だった: その読み取りのあとで、出している画面をもう一度読む（{ fabricId } ── S4BUI-R1-7）
    // 段 4: 写真の操作の途中（action: 選んだら送る { mode: 'add'|'replace', fabricId, photoId } ／ swap: 入れ替える写真を選ぶ { fabricId, photoId }）
    photo: { action: null, swap: null },
  };

  // ---- 小さな道具 ----
  function $(id) { return document.getElementById(id); }
  function setText(id, s) { $(id).textContent = s === null || s === undefined ? '' : String(s); }
  function show(id, on) { $(id).hidden = !on; }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  // kind: 出し元（§5.1）。'read' ＝ 読み込みの文・読み込みの失敗の文・読んだ中身の文（K-5 ── 移ると消す）。無ければ消さない（K-6）
  function msg(s, kind, tone) { setText('msg', s); show('msg', !!s); state.msgKind = s ? (kind || null) : null; $('msg').className = 'msg' + (s && tone === 'bad' ? ' bad' : '') + (s && tone !== 'bad' && /…$/.test(s) ? ' busy' : ''); } // tone 'bad': 失敗の文（E-52）。「…」で終わる文 ＝ 途中の文には、回る輪を付ける（E-54）
  // 結果の文の生地名（NAME_MARK の所）は、出すときに印を見て入れる（§8.6 の 6 (e)）。src: 名前を持つ保存
  var NAME_MARK = '\u0001';
  // 登録の結果の記号（CODE_MARK の所）も、出すときに 8 で決める（code: { fabricId, serial ── 保存（照会は照会）の要求の番号, code }。満たさなければ括弧ごと出さない ── §8.6 の 4・8）
  var CODE_MARK = '\u0002';
  function namedText(s, src, code) {
    if (typeof s !== 'string') return s;
    if (s.indexOf(NAME_MARK) >= 0) s = s.split(NAME_MARK).join(textOf(src ? pendLabel(src) : ''));
    if (s.indexOf(CODE_MARK) >= 0) s = s.split(CODE_MARK).join(code && fabricUsable(code.fabricId, code.serial) ? '（' + textOf(code.code) + '）' : '');
    return s;
  }
  function refreshResultName() { var rn = state.resultNamed; if (rn && rn.seq === state.resultSeq) setText('result', namedText(rn.text, rn.p, rn.code)); }
  function result(s, src, code) { state.resultSeq += 1; state.rereadPrompt = null; state.resultNamed = typeof s === 'string' && ((src && s.indexOf(NAME_MARK) >= 0) || (code && s.indexOf(CODE_MARK) >= 0)) ? { text: s, p: src, code: code || null, seq: state.resultSeq } : null; setText('result', namedText(s, src, code)); show('result', !!s); clear($('result-rolls')); show('result-rolls', false); clear($('result-qr-rolls')); show('result-qr-rolls', false); closeResultQr(); state.resultKind = null; $('result').className = 'msg'; } // 文を書き換えたら、読み直しを促す文の印と、登録で作ったロールの道も外す
  // 結果の欄の出し元（§5.1）: 'read' ＝ 読み取りの見つからない・食い違い（K-7）、'op' ＝ 生地・写真・印の操作（K-8）。どちらも移ると消す
  function resultAs(kind, s, src, code) { result(s, src, code); state.resultKind = s ? kind : null; }
  function resultBad(kind, s) { resultAs(kind, s); markBad(); } // 失敗の文（E-52）
  function markOk() { $('result').className = 'msg ok'; } // 成功の知らせ（E-50）
  function markBad() { if ($('result').textContent) $('result').className = 'msg bad'; } // 失敗の知らせ（E-52）
  function markWait() { if ($('result').textContent) $('result').className = 'msg wait'; } // 送った保存の結果を待つ知らせ（E-51）。結果の文を出すと result が印を外す
  // 操作の結果の色（E-50・E-52 ── tg-uilook-build 第1巡 B1-6）: 成功は teal、失敗と決まった・操作の食い違いは danger、結果が分からない・確かめられないは gray（E-53）
  // p: その結果の保存。受け付けられずに終わった（次の操作が無い）は、保存を手放したとき（結果を待つ帯が残らない）だけ失敗（B2-2）。
  // 送り直しの返事で最初の送りの結果がまだ決まらない（帯が残る）・確かめ中の説明（E-53）・送り直せる・サインインし直す・結果が分からないは gray
  function markOutcome(o, p) {
    if (!$('result').textContent || !o) return;
    if (o.outcome === 'success') markOk();
    else if (o.outcome === 'failed' || o.outcome === 'mismatch') markBad();
    else if (o.outcome === 'notAccepted' && o.next === 'none' && o.text !== L.TEXT.checking && (!p || state.pending !== p)) markBad();
  }
  // 人が画面を移る操作を受けた（§5.1 ── サインインの画面とサインインのあとに自動で開く画面への移りは数えない）: 移ると消す文だけを消す
  function navStart() {
    if (state.resultKind === 'op' && markSaid()) state.labels.said.seen = true; // 出ていた印の結果を見て移った: 開き直したときに、もう一度は出さない
    if (state.resultKind === 'read' || state.resultKind === 'op') result('');
    if (state.msgKind === 'read') msg('');
  }
  // 移ってよいか（離れる確かめ）を決め、移ると決まって行き先が今の画面と違うときだけ、読み取りと操作の文を消す（§5.1）。
  // 確かめで取り消したとき・同じ画面の読み直しでは消さない（tg-uilook-build 第1巡 B1-4）
  function moveOk(target) {
    if (!leaveRollOk()) return false;
    if (state.view !== 'signin' && target !== shownTarget()) navStart(); // サインインの直後に読む一覧は人の移りではない（照会の結果を残す ── §5.1 の例外）
    return true;
  }
  function textOf(v) { return v === null || v === undefined ? '' : String(v); }
  function fabricNameOf(x) { return x && (x.fabricChecking === true || fabricMarked(x.fabricId)) ? L.FABRIC_CHECKING_NAME : textOf(x && x.fabricName); } // 生地の確認中は生地名の代わりに印（段 4 の補遺 §8.2）
  function randomBytes() { var b = new Uint8Array(16); window.crypto.getRandomValues(b); return b; }
  function draftOf(rollId) { return Object.prototype.hasOwnProperty.call(state.drafts, rollId) ? state.drafts[rollId] : null; }
  // 残量に未保存の調整がある（訂正と混ぜない ── C0 4-3）
  function draftUnsaved(roll) { var dr = roll ? draftOf(roll.rollId) : null; return !!dr && typeof roll.remainingUnits === 'number' && dr.adjusted !== roll.remainingUnits; }
  function busySaving() { return !!state.pending && state.pending.inflight === true; }
  function canAct() { return state.authed && !state.signing; } // 受け口へ読み取り・保存・照会を送ってよいか（区切りの内で、サインインが通っている）
  // ---- 前に読んだ中身（S-5） ----
  function memoPut(kind, id, data, serial) { var e = { data: data, at: Date.now(), serial: serial }; // serial: その中身を読んだ要求の番号（§8.6 の 8）
    if (kind === 'list') state.memo.list = e; else state.memo[kind][id] = e;
    if (kind === 'roll') linkRoll(data, id); } // ★ ロールの控えに入れると、結び付きも作る（入口: ここ・seeReply のロールの返事と生地の詳細の明細・保存の返事に添えたロール）
  // ロールの生地 ID とロール番号を、このページの記憶に結ぶ（そのロールの ID を持つ中身だけ）。新しく結べたら true
  function linkRoll(roll, rollId) {
    if (!roll || typeof roll !== 'object' || roll.rollId !== rollId || !nonEmpty(roll.fabricId) || !nonEmpty(roll.rollLabel)) return false;
    var k = state.rollLinks[rollId];
    if (k && k.fabricId === roll.fabricId && k.rollLabel === roll.rollLabel) return false;
    state.rollLinks[rollId] = { fabricId: roll.fabricId, rollLabel: roll.rollLabel };
    return true;
  }
  function memoGet(kind, id) { if (kind === 'list') return state.memo.list; return Object.prototype.hasOwnProperty.call(state.memo[kind], id) ? state.memo[kind][id] : null; }
  function setCacheMark(m) { state.cacheMark = m; setText('cache-note', m ? L.cacheNoteText(m.at, m.failed, m.afterSave === true) : ''); show('cache-note', !!m); }
  // いま出している画面の読み取りの先（navTarget と同じ形）。その画面を開き直すときは前の中身を出し直さない
  function shownTarget() {
    if (state.view === 'list') return 'listFabrics:';
    if (state.view === 'fabric') return 'getFabric:' + (state.fabricId || '');
    if (state.view === 'roll') return 'getRoll:' + (state.rollId || '');
    if (state.view === 'deletewait') return 'listDeleteWait:';
    if (state.view === 'labels') return 'listLabelRolls:';
    if (state.view === 'scan') return 'scan';
    return null;
  }
  // 変えられないとき。保存の結果を待つ間もほかのロールは変えてよい（C-2 の 1-1）── 結果を待つロールは rollPending で別に止める（1-4）。
  // 入荷登録の結果を待つ間は今のとおり止める（C-2 は残量の保存だけ）
  function editLocked() { return !canAct() || state.navLoading || devRunning() || registerPending(); }
  function registerPending() { return !!state.pending && state.pending.kind === 'register'; }
  function rollPending(rollId) { var p = state.pending; return !!p && p.kind !== 'register' && !!p.rollId && p.rollId === rollId; } // そのロールの保存・訂正・編集の結果を待っている（読むだけ ── 1-4・4-5）
  // 端末に残す種類（段 3 の補遺 §14 の 7 の補い）: ロールを対象にする書き込みと、確認済みにする（対象は印の ID）
  // ★ 端末に残す種類は別の一覧で持つ（ロールを対象にする書き込みの種類を足しても、端末に残す種類は増えない）
  var STORE_KINDS = ['save', 'correct', 'edit', 'restore', 'resolve', 'retire', 'unretire', 'fabricRegister', 'fabricEdit', 'fabricRetire', 'fabricUnretire', 'photoAdd', 'photoReplace', 'photoDelete', 'photoRestore', 'userAdd', 'userEdit', 'markLabels']; // ラベルの印も残す（操作 ID・本人・種類・rollIds だけ ── 段 5 の補遺 §6.3）。利用者の 2 つも残す（操作 ID・本人・種類・対象だけ ── 段 4 の補遺 第3部 §40）。段 4 の 8 つも端末に残す（生地 ID を運ぶ ── 段 4 の補遺 §7）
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
  var reqSerial = 0; // 受け口へ送る要求の通しの番号（送る直前に振る ── 補遺 §8.6 の 1）
  function callApiNow(body, gen) {
    var serial = ++reqSerial;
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
      r.serial = serial; // どの番号の要求の返事か（確認中の印を外してよいか ── §8.6 の 3）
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

  var LABEL_READS = ['lookupQr', 'findRollByLabel', 'listLabelRolls']; // 段 5 の読み取り
  // 画面の読み取り（一覧・生地・ロール・管理者）: 番号を進めて送り、いちばん新しいものの返事だけを handle に渡す
  // memo: { entry: 前に読んだ中身（無ければ null）, show: その中身を出す関数, valid: 返事が画面に出せる形か }（S-5）。いま出している画面と違う先のときだけ、
  // 送る前に出して印を付ける。印を付けた画面へ OK が来ても、valid でなければ読めなかったときと同じに扱う（印を外さず、変えられないまま ── 第1巡 R1-5）
  function navRead(body, handle, memo) {
    if (!canAct()) return Promise.resolve(false);
    state.nav += 1;
    var n = state.nav;
    state.navLoading = true;
    state.navTarget = body.kind + ':' + (body.rollId || body.fabricId || '');
    state.navAway = !sameScreen(body);
    if (!(body.kind === 'listFabrics' && body.includeInactive === true)) state.master.editWait = null; // 生地マスタから移り始めた: 待っている直す詳細を使わない（画面が替わる前に返っても ── S4BUI-R2-3）
    var target = state.navTarget;
    // 履歴を先頭から読む約束（R3-1）: 同じロールの読み取りが後から始まったら引き継ぎ、別の先へ移り始めたら外す
    if (state.histAfterNav) { if (target === 'getRoll:' + state.histAfterNav.rollId) state.histAfterNav.n = n; else state.histAfterNav = null; }
    if (body.kind === 'getRoll') state.qrStale[body.rollId] = true; // 読み直しの途中・読み直せなかった間は、そのロールの QR を出さない（段 5 の補遺 §8）。読めたら receiveRoll が外す
    if (state.view === 'scan') stopCamera(); // 読み取りの画面から移り始めた: 行き先の返事を待つ間もカメラを動かさない（段 5 の補遺 §6.1 ── 写った QR で移りを追い越さない）
    var mark = state.cacheMark;
    // 印の付いた画面の新しい中身は、この読み取りが追い越したので来ない（別の先）／ 同じ先を読み直す
    if (mark) setCacheMark({ target: mark.target, at: mark.at, failed: mark.target !== target });
    // 書き込みのあとの自動の読み直し（refreshAfterWrite・生地マスタと写真の結果のあとに読む先）は「読み直しています…」（V-2・F-1）。人が開いた読み取りは今のまま
    var rr = state.rereadTarget;
    var rereading = !!rr && rr.t === target && rr.nav === n - 1; // 決めた直後に送った読み取りだけ（送らずに終わったときの印を、あとの読み取りに持ち越さない）
    state.rereadTarget = null;
    state.rereadNav = rereading ? n : null;
    snapLeave(); // 離れる画面の位置は「読んでいます…」を出す前に測る（出したあと同じ流れで前に読んだ中身へ移ると、その高さが混じる）
    msg(rereading ? '読み直しています…' : '読んでいます…', 'read');
    if (memo && memo.entry && target !== shownTarget()) { state.navAway = false; memo.show(memo.entry.data, memo.entry.at, memo.entry.serial); setCacheMark({ target: target, at: memo.entry.at, failed: false }); }
    renderAll();
    return callApi(withToken(body)).then(function (r) {
      seeReply(body, r); // 古い返事でも、生地の確認中の印を立てる・外す（§8.6 の 2・3 ── 画面には効かせない返事も）
      if (n !== state.nav) {
        // 古い読み取りの返事（あとで別の読み取りを送った）。画面と文には効かせないが、同じ区切りの中の権限の拒否だけは、
        // 返事の順と別に導線へ効かせる（C2-R19）。区切りの前の拒否は fresh で捨てる（サインインし直しで受け取った権限を取り消さない）
        if (fresh(r) && L.readOutcome(r.transport, codeOf(r)).kind === 'forbidden') denyAdmin();
        return false;
      }
      state.navLoading = false; state.navTarget = null; // いちばん新しい読み取りの返事が来た
      if (state.scrollHold) afterRender(settleHold); // 読めなかったとき・返事の形が合わないときも、文と印を描いたあとで戻した位置を当て直し、そこから保つ間を数える（U5F3-1）
      var histAfter = !!state.histAfterNav && state.histAfterNav.n === n; // この読み取りのあとに履歴を先頭から読む約束（rereadRollAndHistory ── R3-1）。いちばん新しい読み取りの返事で外す（成功・失敗とも）
      state.histAfterNav = null;
      if (!fresh(r)) { renderAll(); return false; } // 区切りのあと（区切りで nav も進めるので、ここへは来ない ── 念のため）
      note(r);
      var o = L.readOutcome(r.transport, codeOf(r));
      if (r.transport !== 'response' && LABEL_READS.indexOf(body.kind) >= 0) o = { kind: o.kind, text: Q.TEXT.unconfirmed }; // 照合・番号・印刷の一覧で通信できなかった: 未登録・削除済みと言わない（段 5 の補遺 §9 ── T-25）
      if (o.kind !== 'ok') {
        readFailed(o, target);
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
    }).then(function (v) { runAfterNav(); return v; });
  }
  // 書き込みが決まったときに途中だった画面の読み取りが終わった: 出している画面（生地マスタ・その生地の詳細・一覧）をもう一度読む。
  // 別の画面へ移っていたら、その画面だけを読む（移りを戻さない ── S4BUI-R1-7）
  function runAfterNav() {
    var a = state.afterNav;
    if (!a || state.navLoading) return;
    state.afterNav = null;
    if (!canAct()) return;
    // 書き込みのあとの読み直し（afterNav を立てるのは生地マスタ・写真の結果だけ）: 「読み直しています…」（V-2）。生地マスタは master-note が出す
    if (state.view === 'master') readMaster();
    else if (state.view === 'users') readUsers();
    else if (state.view === 'labels') readLabels();
    else if (state.view === 'fabric' && state.fabricId && (!a.fabricId || state.fabricId === a.fabricId)) { state.rereadTarget = { t: 'getFabric:' + state.fabricId, nav: state.nav }; readFabric(state.fabricId); }
    else if (state.view === 'list') { state.rereadTarget = { t: 'listFabrics:', nav: state.nav }; readList(); }
    state.rereadTarget = null; // 送らずに終わったときも、あとの読み取りに持ち越さない
  }

  // ---- 画面の切り替え ----
  var VIEWS = ['list', 'fabric', 'roll', 'admin', 'intake', 'master', 'deletewait', 'users', 'scan', 'labels'];
  var ATTR_RADIOS = ['in-owner-self', 'in-owner-other', 'in-face-in', 'in-face-out', 'info-owner-self', 'info-owner-other', 'info-face-in', 'info-face-out']; // ロールの属性の選び（基準 AC-RA-U-1・AC-RA-U-5）
  // 画面を移ったときの送り位置（U5 の iPhone の答え「進むとき上から・戻るとき元の位置」── 計画の前提 5 の例外）:
  // 画面の深さ（一覧 0 → 生地詳細・確認の一覧・生地マスタ 1 → ロール詳細・入荷登録 2）。深い画面へ・同じ深さの別の画面へ移ったら上から出す。
  // 浅い画面へ戻ったら、その画面を離れたときの位置へ戻す（同じ一覧・同じ生地のときだけ。違う生地なら上から）。同じ画面の描き直しでは動かさない。
  // サインインし直しは画面の移りに数えない: サインインの画面へは動かさず、サインインのあとに戻った画面は、離れたときと同じ中身なら元の位置へ戻す
  var VIEW_DEPTH = { list: 0, fabric: 1, admin: 1, master: 1, deletewait: 1, users: 1, scan: 1, labels: 1, roll: 2, intake: 2 };
  function scrollKeyOf(view) {
    if (view === 'list' || view === 'admin' || view === 'master' || view === 'deletewait' || view === 'users' || view === 'scan' || view === 'labels') return view;
    if (view === 'fabric') return state.fabricId ? 'fabric:' + state.fabricId : null;
    if (view === 'roll') return state.rollId ? 'roll:' + state.rollId : null;
    return null;
  }
  function pageScrollY() { return typeof window.scrollY === 'number' ? window.scrollY : 0; }
  // 送れる下限（ページの高さ − 窓の高さ）。測れないとき（試験の偽の画面）は null
  function pageBottomY() {
    var d = document.documentElement;
    if (!d || typeof d.scrollHeight !== 'number' || typeof window.innerHeight !== 'number') return null;
    return Math.max(0, d.scrollHeight - window.innerHeight);
  }
  function scrollPageTo(y) { if (typeof window.scrollTo === 'function') window.scrollTo(0, y); }
  // 描き終えてから動かす（一覧の絞り込み・写真の欄など、showView のあとに同じ流れで描く分を待つ）
  function afterRender(f) { Promise.resolve().then(f); }
  var SCROLL_RETRY_MS = [150, 400, 900, 1800]; // 当て直すまでに待つ時間（1 回ごと。前の当て直しのあとから数える ── 始めから約 0.15・0.55・1.45・3.25 秒）
  var SCROLL_HOLD_MS = 3300; // 戻した位置を保つ間（これを過ぎたら当て直さない）
  // 位置は、ページの上端からではなく、その画面（view-…）の上端からの距離で覚える: 戻った直後は、前に読んだ中身の上に
  // 「読んでいます…」「前に読んだ内容です…」が出ていて、読めた中身に替わるとそれが消える（tg-uilook-u5fix 第2巡 U5F2-1）
  function viewTopOf(name) {
    var e = VIEWS.indexOf(name) >= 0 ? $('view-' + name) : null;
    if (!e || e.hidden || typeof e.getBoundingClientRect !== 'function') return 0;
    return e.getBoundingClientRect().top + pageScrollY();
  }
  // 戻した位置を当てる（hold は moveScroll が作る）。その移りのあと別の画面・別の中身へ移っておらず、保つ間の内で、
  // 利用者が送り位置を動かしていない間だけ当てる。下限に止まったら（まだ描き終えていない分）true を返す
  function applyHold(h) {
    if (!h || h !== state.scrollHold || h.gen !== state.scrollGen || state.view !== h.name || scrollKeyOf(h.name) !== h.key || (!h.waitFresh && Date.now() > h.until)) return false;
    var now = pageScrollY(), bottom = pageBottomY();
    var shrunk = bottom !== null && now < h.set && now >= bottom - 1; // ページが縮んで、ブラウザが下限まで引き戻した（利用者の操作ではない）
    if (h.set !== null && Math.abs(now - h.set) > 1 && !shrunk) { state.scrollHold = null; return false; } // 利用者が動かした
    var t = Math.max(0, viewTopOf(h.name) + h.rel);
    if (Math.abs(pageScrollY() - t) > 1) scrollPageTo(t);
    h.set = pageScrollY();
    return h.set < t - 1;
  }
  // 読み取りを始めるとき（文を出す前）の、出している画面の位置。同じ流れの中で画面が替われば moveScroll が使い、流れが終われば捨てる
  function snapLeave() {
    var at = state.scrollAt;
    if (!at || !at.key || state.view !== at.view) return;
    var snap = { view: at.view, key: at.key, rel: pageScrollY() - viewTopOf(at.view) };
    state.scrollSnap = snap;
    afterRender(function () { if (state.scrollSnap === snap) state.scrollSnap = null; });
  }
  // 当て直しの連鎖。新しい連鎖を始めたら（h.chain が進んだら）前の連鎖は止まる
  function holdScroll(h, i, c) {
    if (c === undefined) { h.chain = (h.chain || 0) + 1; c = h.chain; }
    if (c !== h.chain) return;
    if (i >= SCROLL_RETRY_MS.length) { h.retrying = false; return; }
    h.retrying = true;
    setTimeout(function () { if (c !== h.chain) return; if (applyHold(h)) holdScroll(h, i + 1, c); else h.retrying = false; }, SCROLL_RETRY_MS[i]);
  }
  // 描き直したあと（同じ画面・同じ中身）、戻した位置を当て直す。前に読んだ中身を出して待っていた読み取りが終わったら
  // （読めた・読めなかった・返事の形が合わない ── どれでも）、そこから保つ間を数える（tg-uilook-u5fix 第3巡 U5F3-1）
  function settleHold() {
    var h = state.scrollHold;
    if (!h) return;
    var settled = h.waitFresh && !state.navLoading;
    if (settled) { h.waitFresh = false; h.until = Date.now() + SCROLL_HOLD_MS; }
    if (applyHold(h) && (settled || !h.retrying)) holdScroll(h, 0); // 読み取りが終わった時点からは、連鎖を始め直す（前の連鎖の残りで短くしない）
  }
  // 出している画面が替わった（種類か中身 ── 別の生地・別のロール）: at は前に出していた画面と中身、key は今の中身
  function moveScroll(at, name, key, leftY) {
    state.scrollGen += 1; // 前の移りの当て直しを止める
    state.scrollHold = null;
    var snap = state.scrollSnap;
    state.scrollSnap = null;
    if (at && at.key) state.scrollKeep[at.view] = { key: at.key, rel: snap && snap.view === at.view && snap.key === at.key ? snap.rel : leftY - viewTopOf(at.view) }; // 離れる画面の位置は、出していた中身の名で、画面の上端からの距離で覚える（この時点では離れる画面がまだ出ている。読み取りを始めた同じ流れの中なら、文を出す前に測った値）
    if (name === 'signin') return; // サインインの画面へは動かさない（戻ったときに元の位置へ戻す）
    var has = function (v) { return Object.prototype.hasOwnProperty.call(VIEW_DEPTH, v); };
    var back = !!at && (at.view === 'signin' || (has(at.view) && has(name) && VIEW_DEPTH[name] < VIEW_DEPTH[at.view]));
    var kept = state.scrollKeep[name];
    var rel = back && kept && key && kept.key === key ? kept.rel : null;
    var gen = state.scrollGen;
    state.scrollMoving = name; // 移ったばかり: 同じ流れの描き直しで、欄を開いたときの送り（renderMasterForm）をしない
    afterRender(function () {
      if (state.scrollMoving === name) state.scrollMoving = null;
      if (gen !== state.scrollGen || state.view !== name) return;
      if (rel === null) { scrollPageTo(0); return; }
      var h = { gen: gen, name: name, key: key, rel: rel, set: null, until: Date.now() + SCROLL_HOLD_MS, waitFresh: !!state.navLoading }; // 前に読んだ中身を出して新しい中身を待っている間は、時計で切らない
      state.scrollHold = h;
      if (applyHold(h) && !h.retrying) holdScroll(h, 0);
    });
  }
  function showView(name) {
    var prevView = state.view;
    var at = state.scrollAt, nowKey = scrollKeyOf(name); // 前に出していた画面と中身（生地・ロールの ID は、ここへ来る前に行き先へ替わっている） // 同じ画面の描き直し（印を立てたときの一覧の描き直しなど）では、画面を離れたときの片付けをしない（S4BUI2-R3-2）
    // 履歴を押した画面（ロール詳細・生地詳細）から別の種類の画面へ移った: 待っている履歴の返事も、出している履歴（読めなかった文を含む）も使わない
    // （AC-U-H-1 ── Codex tg-s2c2-ui2 第1巡 UI2-R1-1）。同じ種類の画面の描き直しでは保つ（別のロール・別の生地へ移ったときは、描くところで消す）
    var hk = state.hist.target || state.histShown;
    if (hk && hk.slice(0, hk.indexOf(':')) !== name) clearHistory();
    if (name !== 'roll' && name !== 'signin') { dropUnsentRollEdits(null); dropRestore(); dropRetire(); } // 廃棄・取消・戻しの入力も閉じる（結果を待つ間は持つ） // 復元の入力も閉じる（結果を待つ間は持つ） // 別の種類の画面へ移った: 送っていない訂正・編集の入力を捨てる（サインインの画面は区切りなので保つ ── C3UI-R2-2）
    state.view = name;
    if (name === 'deletewait') state.rollFrom = 'deletewait'; else if (name !== 'roll' && name !== 'signin') state.rollFrom = null; // ロール詳細の「戻る」の先（削除待ちの一覧から開いたら一覧へ ── 段 4 の補遺 第2部 §29.1）
    if (!at || at.view !== name || at.key !== nowKey) moveScroll(at, name, nowKey, pageScrollY()); // 同じ画面・同じ中身の描き直し（前に読んだ中身 → 読めた中身 など）では動かさない
    else if (state.scrollHold) afterRender(settleHold); // 同じ画面・同じ中身の描き直し（前に読んだ中身 → 読めた中身）: 戻した位置を保つ間だけ当て直す
    state.scrollAt = { view: name, key: nowKey };
    setCacheMark(null); // 画面を出し直した: 前に読んだ中身を出すときは、出したあとで印を付け直す
    VIEWS.forEach(function (v) { show('view-' + v, v === name); });
    if (name !== 'fabric' && prevView !== name) state.photo = freshPhoto(); // 生地詳細を離れた: 写真の操作の途中（縮めている途中・残した写真を含む）を捨てる
    if (name !== 'users' && prevView === 'users') closeUserForm(); // 利用者の画面を離れた: 入れた値を消す（§40 の ②）
    if (name !== 'scan') stopCamera(); // 読み取りの画面を離れた: カメラを止める（待っている許可の答えも使わない ── 段 5 の補遺 §6.1）
    if (prevView !== name) { if (!(prevView === 'intake' && name === 'fabric')) closeResultQr(); } // 別の画面へ移った: 出していた QR を閉じる（古い中身の QR を残さない）。登録のあとに自動で開く生地詳細では、結果の欄が残るので QR も残す
    if (name !== 'master') state.master.editWait = null; // 生地マスタを離れた: 待っている直す詳細の返事を使わない（戻って続けた登録の入力を替えない ── S4BUI-R2-3）
    if (name !== 'fabric' && name !== 'list') dropPhotoWaits(false); // 写真を出さない画面へ移った: まだ送っていない写真を読まない（S4BUI-R1-8）
    show('dev', dev && state.token !== null && name !== 'admin' && name !== 'master' && name !== 'deletewait' && name !== 'users' && name !== 'scan' && name !== 'labels'); // 試験の道具は一覧・生地詳細・ロール詳細で使える（保存の印はロール詳細でだけ働く ── devReady）
    renderTopbar();
    renderPendingBar();
  }
  // この読み取りの先は、いま出している画面か（読み直し）。生地マスタは一覧と同じ種類の読み取りなので、管理者の一覧の印で見分ける
  function sameScreen(body) {
    if (body.kind === 'listFabrics' && body.includeInactive === true) return state.view === 'master';
    if (state.view === 'users') return body.kind === 'listUsers';
    if (state.view === 'admin') return body.kind === 'listUnresolved';
    return state.navTarget === shownTarget();
  }
  // 待つ間のカード（E-54）: サインインの間と、行き先の中身がまだ出ていない間だけ。前に読んだ中身を出している間・同じ画面の読み直しでは、上の文の輪だけ
  function renderLoading() {
    var kind = state.navLoading && state.navAway ? String(state.navTarget).split(':')[0] : '';
    var s = state.signing ? 'サインインしています…' : kind === 'lookupQr' ? 'QRを読み取りました\nロールを開いています…' : kind === 'findRollByLabel' ? 'ロールを探しています…' : kind ? '読んでいます…' : '';
    setText('loading-text', s); show('loading', s !== '');
  }
  // 上の帯（M-30）: 一覧とサインインはアイコンと「在庫ちゃん」、ほかは戻ると画面名。名乗りの行は一覧でだけ（M-31）
  var TOPBAR = { fabric: ['fabric-back', '生地詳細'], roll: ['roll-back', 'ロール詳細'], intake: ['intake-back', '入荷ロールを追加'], admin: ['admin-back', '確認の一覧'], master: ['master-back', '生地マスタ'], deletewait: ['dw-back', '削除待ち'], users: ['users-back', '利用者'], scan: ['scan-back', 'QRを読む'], labels: ['labels-back', 'ラベルの印刷'] };
  function renderTopbar() {
    var t = Object.prototype.hasOwnProperty.call(TOPBAR, state.view) ? TOPBAR[state.view] : null;
    ['fabric-back', 'roll-back', 'intake-back', 'admin-back', 'master-back', 'dw-back', 'users-back', 'scan-back', 'labels-back'].forEach(function (id) { show(id, !!t && t[0] === id); });
    setText('roll-back', state.rollFrom === 'deletewait' ? '‹ 削除待ち' : '‹ 生地');
    show('topbar-brand', !t);
    renderLoading();
    show('topbar-scan', !!t && state.view !== 'scan'); // 右上の「QRを読む」: 一覧（下の帯に在る）・読み取りの画面・サインインのほかの、どの画面でも（AC-QR-U-1a）
    $('topbar').className = t ? 'topbar' : 'topbar home';
    setText('topbar-title', t ? t[1] : '在庫ちゃん');
    show('switch-account', !!state.switchOn && state.view === 'list');
    show('admin-row', !$('to-admin').hidden || !$('to-master').hidden || !$('to-deletewait').hidden || !$('to-users').hidden);
  }
  // 下の固定の帯（M-37）: 帯の高さの分だけ本文の下に余白を取る（本文の最後が帯に隠れない）
  function fitDock() {
    var d = ['dock-roll', 'dock-intake', 'dock-fabric', 'dock-list', 'dock-scan', 'dock-labels'].map($).filter(function (e) { return !e.hidden && e.parentNode && !e.parentNode.hidden; })[0];
    var hgt = d && typeof d.offsetHeight === 'number' ? d.offsetHeight : 0;
    if (document.body && document.body.style) document.body.style.paddingBottom = hgt > 0 ? (hgt + 12) + 'px' : '';
  }
  // 受け口が期限切れ・トークンの形の拒否で断った: ここから、サインインが通るまで何も送らない（画面は残して変えさせない ── 入力は下書きに残る）
  // noPrompt: 自動のサインインを試さない（「別のアカウントに替える」── 同じアカウントで自動で入り直さないように）
  function needSignin(text, noPrompt) {
    closeGuide();
    if (countUi) countUi.suspend();
    state.authed = false;
    stopCamera(); // 受け口が本人を通していない間はカメラを動かさない（段 5 の補遺 §6.1）
    if (state.view !== 'signin') state.resumeView = state.view;
    msg(text);
    show('signin', true);
    setText('signin-text', text);
    state.switchOn = false; show('switch-account', false);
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
    clearJobs(false);
  }
  // ラベルの印刷を使ってよいか: 管理者と現場の両方（2026-12-21 のユーザーの希望）。受け口に断られたら、次にサインインが通るまで止める
  function mayPrint() { return !!state.user && !state.labelsDenied; }
  function denyLabels() { state.labelsDenied = true; labelsStopped(); }
  function denyAdmin() {
    state.adminAllowed = false;
    show('to-admin', false);
    show('to-master', false);
    show('to-deletewait', false);
    clearAdmin();
    state.master = { epoch: undefined, items: [], types: null, typesUnavailable: false, form: null, codeSeq: state.master.codeSeq + 1 }; // 生地マスタも閉じる（段 4）
    clear($('master-list'));
    state.dw = freshDw(); clear($('dw-list')); // 削除待ちの一覧も閉じる（段 4 の補遺 第2部）
    usersStopped(); // 利用者の画面とボタンも閉じる（段 4 の補遺 第3部 §40.1）
    if (state.view === 'admin' || state.view === 'master' || state.view === 'deletewait' || state.view === 'users' || (state.view === 'labels' && !mayPrint())) { navStart(); showView('list'); msg(L.TEXT.forbidden, null, 'bad'); } // 権限で一覧へ移される道でも、読み取りと操作の文を消す（K-6 の権限の文は残す ── B1-4）
  }
  // 管理者だけの操作を、今の本人への直接の答えで拒まれた（S4BUI-R1-10）: 管理者の導線・管理者の一覧・退避の写真・入れ替えの選択を止める。
  // 生地マスタの入力は残す（§10 ── 送れなくする: masterLocked）。戻すのは、受け口が管理者としてサインインを通したときだけ（denyAdmin と同じ）
  function stopAdmin() {
    state.adminAllowed = false;
    show('to-admin', false);
    show('to-master', false);
    show('to-deletewait', false);
    state.photo.swap = null;
    clearAdmin();
    state.dw = freshDw(); clear($('dw-list'));
    state.master.items = []; state.master.editWait = null; // 生地マスタの一覧（廃止を含む）を隠す。入力（下書き）は残す（S4BUI-R2-4）
    clear($('master-list'));
    usersStopped(); // 利用者の画面とボタンも閉じ、入れた値も消す（段 4 の補遺 第3部 §40.1 の ①②）
    if (state.view === 'users' || (state.view === 'labels' && !mayPrint())) { navStart(); showView('list'); }
    if (state.view === 'fabric') renderPhotos(); // 今の画面の退避の欄も閉じる（どの操作の拒否でも ── S4BUI-R3-2）
  }
  // 読み取りの失敗の扱い（文を出す。期限切れ・トークンの形の拒否ならサインインし直しを求める）
  function readFailed(o, target) {
    if (o.kind === 'expired' || o.kind === 'reauth') {
      needSignin(o.text);
      if (state.view === 'signin' && target === 'listLabelRolls:' && state.labels.loaded) state.resumeView = 'labels'; // 戻る途中でまた期限切れ: 次のサインインのあとも印刷の画面へ戻す（選びを残す）
      return;
    }
    // 利用者の一覧の読み取りで本人の拒否（INACTIVE・NOT_REGISTERED ほか）: 利用者の画面・一覧・入れた値・管理者の導線を閉じ、サインインの画面へ戻す
    // （段 4 の補遺 第3部 §39.1 ── Codex tg-s4d-build 第1巡 S4D-B1-1）。結果を確かめていない操作は操作 ID を保つ（サインインし直したあと照会する）
    if (o.kind === 'account' && target === 'listUsers:') {
      usersStopped();
      if (state.view === 'users') { navStart(); showView('list'); }
      state.noAutoPrompt = true;
      needSignin(o.text, true);
      return;
    }
    msg(o.text, o.kind === 'forbidden' ? null : 'read', o.kind === 'checking' ? null : 'bad'); // 権限の文は残す（K-6）。読み取りの失敗は danger（E-52）、確かめ中の説明は gray（E-53 ── B3-2）
    // 管理者の画面を拒まれた（受け口の権限が現場）: 一時的な失敗と分け、導線を消し、管理者の一覧にいれば閉じる（C2-R14）
    if (o.kind === 'forbidden' && target === 'listLabelRolls:') denyLabels(); // 印刷の一覧を断られた（権限が管理者でも現場でもない・前の版の受け口）: 印刷を閉じる
    if (o.kind === 'forbidden') denyAdmin(); // 管理者の一覧にいれば閉じる（文は上で出した拒否の文と同じ）
    // まだどの画面も出していない（サインインの直後）なら、一覧の画面（読み直すボタン）を出して、もう一度押せるようにする
    // ラベルの一括印刷に戻る途中で、前の一覧が残っていれば、その画面に「読み直せていません」を添えて戻す（選びを残す ── 段 5 の補遺 §6.3）
    if (state.view === 'signin' && $('signin').hidden && target === 'listLabelRolls:' && o.kind !== 'account' && mayPrint() && state.labels.loaded) showView('labels');
    if (state.view === 'signin' && $('signin').hidden) { clear($('fabric-list')); state.shownAt.list = null; state.listShown = null; showView('list'); }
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
  // 本文はアプリ内だけで開く。別のアカウントや閉じた後の画面に遅い返事を出さない。
  var guideSerial = 0;
  function closeGuide() {
    var dialog = $('guide-dialog');
    if (!dialog || !dialog.open) return;
    guideSerial += 1;
    dialog.close();
    $('guide-frame').srcdoc = '';
    show('guide-frame', false);
    setText('guide-note', '');
  }

  function guideAsset(asset, serial) {
    if (!canAct()) return Promise.resolve(null);
    return callApi(withToken({ kind: 'manual', asset: asset })).then(function (r) {
      if (serial !== guideSerial || !fresh(r) || !canAct() || codeOf(r) !== 'OK') return null;
      var d = r.reply.data;
      return d && d.asset === asset && typeof d.content === 'string' ? d.content : null;
    });
  }

  function openGuide() {
    if (!canAct() || state.view !== 'list' || $('guide-dialog').open) return;
    var serial = ++guideSerial;
    show('guide-note', true);
    setText('guide-note', 'マニュアルを読み込んでいます…');
    $('guide-dialog').showModal();
    guideAsset('book', serial).then(function (content) {
      if (serial !== guideSerial) return;
      if (!content) throw new Error('manual');
      var raw = atob(content);
      var bytes = new Uint8Array(raw.length);
      for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      $('guide-frame').srcdoc = new TextDecoder().decode(bytes);
      show('guide-note', false);
      show('guide-frame', true);
    }).catch(function () {
      if (serial === guideSerial) setText('guide-note', 'マニュアルを開けませんでした。閉じて、通信状態とサインインを確認してください。');
    });
  }

  function bindGuide() {
    var btn = $('guide-open');
    if (!btn) return; // 画面ファイルの切替中
    btn.hidden = false;
    btn.addEventListener('click', openGuide);
    $('guide-close').addEventListener('click', closeGuide);
    $('guide-dialog').addEventListener('cancel', function (e) { e.preventDefault(); closeGuide(); });
    window.addEventListener('pagehide', closeGuide);
    window.addEventListener('message', function (e) {
      var frame = $('guide-frame');
      if (!$('guide-dialog').open || frame.hidden || e.source !== frame.contentWindow || e.origin !== 'null') return;
      var key = e.data && e.data.manualVideo;
      if (typeof key !== 'string' || !/^[a-z]{2,10}$/.test(key) || key === 'book' || !e.ports.length) return;
      var port = e.ports[0];
      guideAsset(key, guideSerial).then(function (content) { port.postMessage(content); port.close(); });
    });
  }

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
        if (!(a.kind === 'save' || a.kind === 'register' || a.kind === 'correct' || a.kind === 'edit' || a.kind === 'restore' || a.kind === 'resolve' || isRetireKind(a.kind) || L.isS4Kind(a.kind) || L.isUserKind(a.kind) || a.kind === 'markLabels')) { i--; continue; } // 知らない種類は保存に倒さず落とす（C0 3-2）
        state.pending = { kind: a.kind, sub: a.sub, operationId: a.operationId, payload: null, rollId: a.rollId || null, flagId: a.flagId || null, fabricId: L.isS4Kind(a.kind) ? a.fabricId || null : null, labelFabricId: a.labelFabricId || a.fabricId || null, labelStyle: a.labelStyle || null, labelTail: a.labelTail, label: L.isUserKind(a.kind) ? null : a.label || null, version: isRetireKind(a.kind) && typeof a.version === 'number' ? a.version : null, mode: a.kind === 'retire' ? a.mode || null : null, userId: L.isUserKind(a.kind) ? a.userId || null : null, rollIds: a.kind === 'markLabels' ? a.rollIds || [] : null, phase: 'unknown', sends: 0, seq: 0, inflight: false, fromStore: !!a.fromStore }; // 廃棄・取消・戻しは送ったときの更新番号と mode も（結果の照らしに使う ── 段 4 の補遺 第2部 §29.1）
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
    if (countUi) countUi.reset(); // 点数管理の画面・入力・結果を待つ保存も残さない
    // 前の本人に残すのは、受け口へ送り始めた保存だけ。送りを待っていただけの保存は送っていないので、照会へ回さない（第2巡 R2-1）
    if (state.pending && state.pending.transmitted !== false) state.aside.push({ sub: state.pending.sub, operationId: state.pending.operationId, kind: state.pending.kind, label: L.isUserKind(state.pending.kind) ? null : state.pending.label || null, rollId: state.pending.rollId || null, flagId: state.pending.flagId || null, fabricId: state.pending.fabricId || null, labelFabricId: state.pending.labelFabricId || state.pending.fabricId || null, labelStyle: state.pending.labelStyle || null, labelTail: state.pending.labelTail, version: typeof state.pending.version === 'number' ? state.pending.version : null, mode: state.pending.mode || null, userId: state.pending.userId || null, rollIds: state.pending.rollIds || null, fromStore: !!state.pending.fromStore }); // 残すのは操作 ID と、どのロールかの名前だけ（本文は残さない ── AC-U-W-15。補遺 §2.3 の 3・AC-U-S-4 ── Codex 第2巡 R2-2）
    state.pending = null;
    state.notices = []; state.afterSave = null; // 前の本人の知らせ・戻り先を残さない（AC-U-S-4）
    state.listShown = null; state.fabricShown = null; // 前の本人が出していた一覧・生地詳細の中身を、印を立てたときの描き直しに使わない（AC-U-C-1）
    clearHistory(); // 前の本人の履歴の表示を残さない（AC-U-C-1）
    closeGuide();
    state.gen += 1;
    devSeparate();
    state.nav += 1; state.navLoading = false; state.histAfterNav = null; state.afterNav = null;
    state.user = null; state.adminAllowed = false; state.resumeView = null; state.firstToken = null;
    show('to-admin', false);
    state.fabricId = null; state.rollId = null; state.roll = null; state.rollEpoch = undefined;
    state.drafts = {};
    state.scrollKeep = {}; state.scrollAt = null; state.scrollHold = null; state.scrollGen += 1; // 前の本人の送り位置を使わない（出していた画面も忘れる ── 次の移りで前の本人の位置を覚え直さない）・当て直しを止める
    state.rollEdits = {}; // 前の本人の 2 つの操作の入力を残さない（C0 ③ 3-1 の最後の行）
    state.restore = null; state.histRoll = null; // 前の本人の復元の入力・履歴の窓を残さない
    state.retire = null; state.dw = freshDw(); clear($('dw-list')); show('to-deletewait', false); // 前の本人の廃棄・取消・戻しの入力と削除待ちの一覧を残さない（段 4 の補遺 第2部 §29.1）
    state.flags = { seq: state.flags.seq + 1, epoch: undefined, items: [], more: false, form: null, memo: '', note: '' }; // 前の本人の印の一覧を残さない
    state.master = { epoch: undefined, items: [], types: null, typesUnavailable: false, form: null, codeSeq: state.master.codeSeq + 1 }; // 前の本人の生地マスタ・写真の途中・読んだ写真を残さない（段 4）
    state.users = freshUsers(); closeUserForm(); clear($('users-list')); show('to-users', false); // 前の本人の利用者の一覧と入れた値を残さない（段 4 の補遺 第3部 §40 の ③）
    state.labels = freshLabels(); state.labelsWant = null; state.labelsDenied = false; state.labelsSeq += 1; clearPrint(); // 前の本人のラベルの選びを残さない（段 5 の補遺 §6.3 の 1）
    state.entry = null; state.scan = { phase: 'stopped', noCamera: false, labelNote: '' }; $('scan-label').value = ''; // 標準カメラから持った値・番号の欄も捨てる
    state.qrStale = {}; state.staleRolls = {}; renderLabels(); renderScan();
    state.photo = freshPhoto();
    photoCache = {}; photoSlots = {}; photoQueue = []; photoBusy = null;
    unseeList(); // 前の本人の一覧の行の見張りを外す（§8.3a ── 往復 tg-photospeed 第1巡 PS1-4）
    ['mf-maker', 'mf-name', 'mf-color', 'mf-supplier', 'mf-std', 'mf-note', 'mf-reason', 'mf-code'].forEach(function (id) { $(id).value = ''; });
    ['master-list', 'fabric-photos', 'photo-retired', 'photo-swap-list'].forEach(function (id) { clear($(id)); });
    ['master-form', 'photo-swap', 'photo-retired-box', 'photo-add', 'photo-retry', 'photo-note'].forEach(function (id) { show(id, false); });
    show('to-master', false);
    ['restore-reason', 'flag-memo', 'retire-reason'].forEach(function (id) { $(id).value = ''; });
    ['corr-reason', 'info-date', 'info-supplier', 'info-project', 'info-note', 'info-reason', 'info-owner-name', 'in-owner-name'].forEach(function (id) { $(id).value = ''; });
    ATTR_RADIOS.forEach(function (id) { $(id).checked = false; }); // ロールの属性 3 つの入力も前の本人のものを残さない（基準 AC-RA-U-5）
    ['in-width-choices', 'in-width-steps', 'info-width-choices', 'info-width-steps'].forEach(function (id) { clear($(id)); });
    ['in-width-value', 'info-width-value', 'intake-head-problems'].forEach(function (id) { setText(id, ''); });
    state.fabricStale = {};
    state.fabricMarks = {}; state.markAt = {}; state.counts = {}; state.fabricNames = {}; // 本人が替わったら印を全部外す（§8.6 の 3）
    state.fabric = null; state.fabricEpoch = undefined; state.intake = null; // 前の本人の入荷登録の入力を見せない（補遺 §2.3 の 3）
    state.shownAt = { list: null, fabric: null, roll: null }; // 前の本人の中身の時刻を残さない
    state.memo = { list: null, fabric: {}, roll: {} }; // 前の本人の読んだ中身を残さない（AC-U-C-1）
    state.rollLinks = {}; // 前の本人が読んだロールの結び付きも残さない
    state.last = { code: '', v: '', operationId: '' };
    ['fabric-list', 'roll-list', 'roll-fields', 'steps', 'corr-steps', 'corr-lines', 'info-lines'].forEach(function (id) { clear($(id)); });
    ['roll-edit', 'corr-form', 'info-form', 'restore-form', 'flag-form', 'roll-history-more'].forEach(function (id) { show(id, false); }); // 前の本人の復元・確認済みにするの欄も隠す
    clear($('restore-lines'));
    clearAdmin();
    ['fabric-title', 'fabric-summary', 'fabric-note', 'roll-title', 'who', 'dev-out', 'pending-text', 'adjusted', 'mf-title'].forEach(function (id) { setText(id, ''); });
    show('fabric-note', false);
    // 見た目の基準で足した部品も前の本人のものを残さない。検索の語は次の人の一覧を絞らない（M-50・M-51 ── tg-uilook-build 第1巡 B1-1）
    $('list-search').value = ''; $('list-supplier').value = ''; $('list-instock').setAttribute('aria-pressed', 'false'); $('list-fav').setAttribute('aria-pressed', 'false');
    ['list-count', 'fabric-sub', 'fabric-supplier', 'fabric-deletewait', 'fabric-rolls-count', 'roll-sub', 'roll-tag', 'intake-sub', 'adjust-note', 'adjust-initial'].forEach(function (id) { setText(id, ''); });
    ['list-nomatch', 'fabric-deletewait'].forEach(function (id) { show(id, false); });
    ['fabric-head-thumb', 'gauge-ticks'].forEach(function (id) { clear($(id)); });
    clear($('mf-type')); // 前の本人の生地マスタの種類・見出しを残さない（S4BUI-R1-9）
    $('reason').value = '';
    ['person', 'retire-person'].forEach(function (id) { $(id).value = ''; clear($(id + '-picks')); });
    showView('signin');
    msg(''); result('');
    renderDetails(); renderFooter(); renderPendingBar();
  }

  function onCredential(response) {
    var token = response && typeof response.credential === 'string' ? response.credential : null;
    var claims = token ? L.tokenClaims(token) : null;
    if (!claims) { state.entry = null; msg(L.TEXT.reauth); return; } // 認証情報を読めない: 標準カメラから持った値も捨てる（下の signin と同じ）
    if (state.sub !== null && state.sub !== claims.sub) switchPerson();
    beginSignin();
    state.token = token;
    if (state.firstToken === null) state.firstToken = token;
    state.sub = claims.sub;
    signin();
  }

  // サインインを送る時点の区切り（対応表 §0.1）。待っている返事をすべて無効にし、待ちの印を戻し、画面を閉じる
  function beginSignin() {
    closeGuide();
    if (countUi) countUi.suspend();
    state.gen += 1; // 区切りの前に送ったどの返事も、もう効かせない（読み取り・保存・照会・開発用の印・「詳しく」）
    devSeparate();
    state.authed = false;
    state.switchOn = false; show('switch-account', false);
    dropPhotoWaits(true); // 待っている写真の読み取りも切り離す（同じ本人でも、今の枠の分を読み直す ── S4BUI-R1-8）
    unseeList(); // 一覧の行の見張りの世代も進める（区切りの前の行の知らせでは読まない ── §8.3a。サインインのあと一覧へ戻る道はどれも描き直す）
    var rf = state.master.form;
    if (rf && rf.refreshing === true) rf.problems = [REFRESH_FAIL]; // 競合のあとの読み直しは区切りで捨てる: 開き直した生地マスタに理由を出す（返事の順によらない ── S4BUI-R2-6）
    state.nav += 1; state.navLoading = false; state.navTarget = null; state.histAfterNav = null; state.afterNav = null; // 待っている読み取りを捨て、待ちの印を戻す（履歴の約束も外す）
    var p = state.pending;
    if (p && p.transmitted === false) {
      // 送りを待っていただけの保存（結果を送っている間に押した）: 受け口へは届いていない。照会に回さず、下書きを残して保存をやめる（第2巡 R2-1）
      state.pending = null;
      state.afterSave = null; // 結果は来ない: 約束を外す（対応表 §11.1）
      result(p.kind === 'register' ? '登録は送る前に止めました（サインインし直したため）。もう一度「登録」を押してください'
        : p.kind === 'save' ? '保存は送る前に止めました（サインインし直したため）。もう一度「保存」を押してください'
        : p.kind === 'restore' ? '復元は送る前に止めました（サインインし直したため）。もう一度、履歴の「この変更の前へ戻す」から操作してください' // 復元の入力は画面を閉じると閉じる（clearHistory）
        : p.kind === 'resolve' ? '印の確認は送る前に止めました（サインインし直したため）。もう一度、印の「確認済みにする」から操作してください' // 管理者の画面を開き直すと印の入力は閉じる（clearAdmin）
        : L.isUserKind(p.kind) ? L.writeNoun(p.kind) + 'は送る前に止めました（サインインし直したため）。入れた値は消えています。もう一度、利用者の画面から操作してください' // 利用者の画面はサインインし直すと閉じ、入れた値も消える（§40 の ②）
        : L.writeNoun(p.kind) + 'は送る前に止めました（サインインし直したため）。入力は残っています。もう一度送ってください');
      if (p.kind === 'resolve' || L.isS4Kind(p.kind) || L.isUserKind(p.kind)) state.resultKind = 'op'; // 印の確認・生地マスタ・写真の止めた文は移ると消す（K-8）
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
      // サインインの失敗も danger（B2-2）
      if (o.kind !== 'ok') state.entry = null; // サインインが通らなかった（拒否・混み合い・通信の失敗のどれでも）: 標準カメラから持った値を捨てる（段 5 の補遺 §6.2・基準 AC-QR-U-6）。もう一度読めばよい。サインインの窓を閉じただけのときは知らせが来ないので、ここを通らず、持ったまま（同 第7版 ── ユーザー 2026-12-20）
      if (o.kind !== 'ok') { msg(o.text, null, o.kind === 'checking' ? null : 'bad'); // 確かめ中の説明は gray（E-53 ── B3-2）
        setText('signin-text', o.text); show('signin', true); renderAll(); return; }
      var d = dataOf(r);
      // 返事に添えた生地一覧（AC-E-13 ── すでにひもづいた本人のとき）。一覧へ進むときは、これを出して一覧の読み取りを送らない（AC-U-S-1 第9版）
      var listed = L.listDataComplete(d) ? d.fabrics : null; // 欠けた一覧は使わず、今のとおり一覧を読む
      seeReply({ kind: 'signin' }, r); // 添えた一覧の生地の印（§8.6 の 2・3）
      if (listed) memoPut('list', null, listed, r.serial); // 行ごとに読んだ要求の番号を持つ（§8.6 の 8）
      state.user = d && d.user ? d.user : null;
      state.authed = true;
      var isAdmin = !!state.user && state.user.role === 'admin';
      state.adminAllowed = isAdmin;
      state.labelsDenied = false; // 受け口が通した: ラベルの印刷をまた使える（管理者・現場とも）
      setText('who', state.user ? textOf(state.user.displayName) + '（' + (isAdmin ? '管理者' : '現場') + '）' : '');
      // 権限を受け取った時点で、その権限で見てはいけないものを消す（C2-R14）
      show('to-admin', isAdmin);
      if (!isAdmin) clearAdmin(); // ラベルの選びは残す（印刷は現場も使える）
      show('signin', false);
      state.switchOn = true; show('switch-account', state.view === 'list');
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
      var listedSerial = r.serial;
      // 照会が決まって次の残した保存の照会が続いたら（nextAside）、それも決まるまで画面を読まない
      var first = (decision === 'queryFirst' ? checkResult() : Promise.resolve()).then(function settle() {
        var c = state.asideCheck;
        if (c && gen === state.gen) return c.then(settle);
      });
      first.then(function () {
        if (gen !== state.gen) return; // また区切った（サインインし直した・本人が替わった）
        if (!state.authed) { if (!state.resumeView) state.resumeView = back; return; } // 照会がサインインし直しを求めた（C2-R15）。戻る先は保つ
        var entry = state.entry; // 標準カメラから入ったときの値（段 5 の補遺 §6.2 の 3）: 1 回だけ使う
        state.entry = null;
        if (state.navLoading || state.view !== 'signin') { if (countUi) countUi.release(); return; } // 利用者がもう別の画面へ移り始めた（帯から開いた など）
        var itemId = entry && entry.itemId ? entry.itemId : null; // 標準カメラから開いた点数管理の商品: 下は一覧にして、上に商品を出す
        if (countUi) countUi.signedIn({ first: !back && !entry && !state.pending && state.aside.length === 0, itemId: itemId }); // 結果を待つ生地の保存が在れば、帯が見えるように入り口を出さない
        if (itemId) entry = null;
        if (entry && entry.ids) { showScan(); return lookupQr(entry.ids, true); }
        if (entry) { // 値の形が違う（§6.2 の 4）: 一覧へ
          if (listed && decision !== 'queryFirst') { renderList(listed, false, Date.now(), listedSerial); msg(Q.TEXT.unsupported, 'read', 'bad'); renderAll(); return; }
          return loadList().then(function (ok) { if (ok !== false && gen === state.gen && state.view === 'list') { msg(Q.TEXT.unsupported, 'read', 'bad'); renderAll(); } });
        }
        if (back === 'scan') { showScan(); renderAll(); return; } // カメラは自動では求めない（「もう一度読む」）
        if (back === 'labels') return readLabels();
        if (back === 'roll' && state.rollId) return openRoll(state.rollId);
        if (back === 'fabric' && state.fabricId) return openFabric(state.fabricId);
        if (back === 'intake' && state.intake) return openFabric(state.intake.fabricId); // 入荷登録の途中だった: その生地の詳細へ戻す（入力は残っていて「入荷ロールを追加」で続けられる）
        if (back === 'admin' && isAdmin) return openAdmin();
        if (listed && decision !== 'queryFirst') { renderList(listed, false, Date.now(), listedSerial); renderAll(); return; } // 照会が先のときは今のとおり読む（照会の間に変わったかもしれない）
        return loadList();
      });
    });
  }

  // ---- 生地一覧（AC-U-R-1・AC-U-R-2） ----
  function loadList() {
    if (!canAct() || !moveOk('listFabrics:')) return Promise.resolve(false);
    return readList();
  }
  function readList() {
    if (!canAct()) return Promise.resolve(false);
    return navRead({ kind: 'listFabrics' }, function (r) {
      var fabrics = (dataOf(r) && dataOf(r).fabrics) || [];
      if (L.listDataComplete(dataOf(r))) memoPut('list', null, fabrics, r.serial);
      renderList(fabrics, false, Date.now(), r.serial);
    }, { entry: memoGet('list'), show: function (fabrics, at, serial) { renderList(fabrics, true, at, serial); }, valid: function (r) { return L.listDataComplete(dataOf(r)); } });
  }
  // 一覧を出す（fromMemo: 前に読んだ中身 ── 「生地がありません」の文で読み込みの文を消さない。at: その中身を受け取った時刻）
  // serial: その行を読んだ要求の番号（§8.6 の 8）。行は書き換えず、出すときに 8（生地の欄）と 9（数）で決める
  function renderList(fabrics, fromMemo, at, serial) {
      state.shownAt.list = at;
      state.listShown = { fabrics: fabrics, at: at, serial: serial }; // 出している一覧の行（印を立てたとき、その場で描き直す ── §8.6 の 6 (c)）
      if (!fromMemo) dropPhotoErrors(); // 新しく読めた一覧: 読めなかった写真を読み直す（段 4）
      photoSlots = {};
      unseeList(); // 前に描いた行の見張りを外す（§8.3a）
      var list = $('fabric-list');
      clear(list);
      var favs = favorites();
      fabrics.map(function (x) { return withCounts(maskFabric(x, serial)); }).forEach(function (f) { // 8 を満たさない行は確認中の行として、数は 9 で出す（§8.6 の 4・8・9）
        var li = document.createElement('li');
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'rowbtn fabric-row';
        var parts = L.fabricRowParts(f); // 生地の欄と数を別に扱う（見た目の基準 E-2・E-3）
        if (f.fabricChecking !== true && fabricMarked(f.fabricId)) { parts.name = L.FABRIC_CHECKING_NAME; parts.sub = parts.sub.split(' ・ ').filter(function (x) { return / 本$/.test(x); }).join(''); } // 印の間も名前・カラー・記号を伏せる
        // 一覧の小さい写し（§8.1・M-42 ── 表示中の一番小さい slot の写真。読めない枠・写真の無い生地は空の四角）
        var th = document.createElement('span'); th.className = 'thumb';
        if (f.fabricChecking !== true && typeof f.photoThumbId === 'string' && f.photoThumbId !== '') { // 確認中の生地の写真は読まない（AC-U-FC-1）
          var img = document.createElement('img'); img.alt = ''; img.hidden = true;
          th.appendChild(img);
          (function (fid, tid, im) { whenSeen(th, function () { wantPhoto(fid, tid, 'thumb', im, null); }); })(f.fabricId, f.photoThumbId, img); // 見えている行だけ読む（§8.3a）
        }
        var mid = document.createElement('span');
        var name = document.createElement('span'); name.className = 'fname'; name.textContent = parts.name; name.style.display = 'block';
        if (favs.indexOf(f.fabricId) >= 0) { var star = document.createElement('span'); star.className = 'star'; star.textContent = ' ★'; star.setAttribute('aria-label', 'よく使う生地'); name.appendChild(star); } // M-50c
        var supName = fabricMarked(f.fabricId) ? '' : L.fabricSupplier(f); // 仕入先（M-50d）。生地の確認中・印の間は伏せる
        if (supName !== '') { var sp = document.createElement('span'); sp.className = 'sub supplier'; sp.textContent = supName; name.appendChild(sp); }
        var sub = document.createElement('span'); sub.className = 'sub'; sub.textContent = parts.sub; sub.style.display = 'block';
        mid.appendChild(name); mid.appendChild(sub);
        var amt = document.createElement('span'); amt.className = 'amount';
        if (parts.total) {
          var lab = document.createElement('span'); lab.className = 'sub'; lab.textContent = '総残量';
          var num = document.createElement('span'); num.className = 'total'; num.textContent = parts.total;
          var unit = document.createElement('span'); unit.className = 'unit'; unit.textContent = 'm';
          amt.appendChild(lab); amt.appendChild(num); amt.appendChild(unit);
        } else {
          var tg = document.createElement('span'); tg.className = 'tag ' + (parts.gray ? 'gray' : 'amber'); tg.textContent = parts.badge;
          amt.appendChild(tg);
        }
        var chev = document.createElement('span'); chev.className = 'chev'; chev.textContent = '›'; chev.setAttribute('aria-hidden', 'true');
        b.appendChild(th); b.appendChild(mid); b.appendChild(amt); b.appendChild(chev);
        b.addEventListener('click', function () { b.className = 'rowbtn fabric-row pressed'; openFabric(f.fabricId); }); // 押した手ごたえ（C0 ③ 3-2）
        li.appendChild(b);
        // 検索で絞る（M-50）。名前を伏せている行（生地の欄の確認中・印の間）は、元の名前・カラー・記号で当たらないよう、確認中の形で持たせる
        li.zcFabric = fabricMarked(f.fabricId) ? { fabricChecking: true } : f;
        li.zcFabricId = f.fabricId; // よく使う生地で絞るとき（名前を伏せている行でも、自分が付けた印では当てる）
        list.appendChild(li);
      });
      if (fabrics.length === 0 && !fromMemo) msg('生地がありません', 'read');
      show('to-admin', state.adminAllowed);
      show('to-master', state.adminAllowed); // 生地マスタ（段 4 ── 管理者だけ）
      show('to-users', state.adminAllowed); // 利用者（段 4 の補遺 第3部 §38 ── 管理者だけ）
      show('to-labels', mayPrint()); // 「QRを印刷」（段 5 の補遺 §6.3 ── 管理者と現場。端末では出し分けない）
      show('to-deletewait', state.adminAllowed); // 削除待ち（段 4 の補遺 第2部 §31 の 5 ── 管理者だけ）
      renderJobsBand();
      showView('list');
      renderSupplierPick(rowsFabrics());
      applySearch();
  }
  // よく使う生地（M-50c）: 人ごとに、この端末の中だけに残す（受け口・シートには送らない）。押すたびに端末の記録を読み直してから足す・外す（別のタブの分を消さない）
  function favKey() { return 'zc_fav_v1:' + textOf(state.sub); }
  function favorites() { var st = storage(); if (!st || !state.sub) return []; try { return L.favoritesOf(st.getItem(favKey())); } catch (e) { return []; } }
  function toggleFavorite() {
    var id = state.fabricId;
    if (!id || !state.sub) return;
    var now = favorites(), on = now.indexOf(id) >= 0, st = storage();
    var next = on ? now.filter(function (x) { return x !== id; }) : now.concat([id]);
    try { st.setItem(favKey(), JSON.stringify(next)); } catch (e) { msg('この端末に保存できないため、よく使う生地に登録できませんでした', 'read', 'bad'); }
    renderFavorite();
  }
  // 使用者・廃棄者の名前の候補: アカウントではなく端末ごとに覚える（ユーザーの答え 2026-12-22）。同じ端末なら、だれのサインインでも同じ候補が出る
  var PERSON_KEY = 'zc_person_v1';
  function persons() { var st = storage(); if (!st) return []; try { return L.personsOf(st.getItem(PERSON_KEY)); } catch (e) { return []; } }
  function rememberPerson(name) { var st = storage(); try { st.setItem(PERSON_KEY, JSON.stringify(L.personsWith(persons(), name))); } catch (e) { /* 残せなくても保存は続ける（候補に出ないだけ） */ } }
  // 名前の欄を描く。pre: 部品の id の頭（'' か 'retire-'）、who: 「使用者」か「廃棄者」、set: 候補を押したときに値を入れる
  function renderPerson(pre, on, who, value, locked, set) {
    show(pre + 'person-row', on);
    var inp = $(pre + 'person'), picks = $(pre + 'person-picks');
    clear(picks);
    if (inp.value !== value) inp.value = value;
    if (!on) return;
    setText(pre + 'person-label', who + 'の名前（必須）');
    inp.disabled = locked;
    var need = !locked && !L.personOk(value);
    setText(pre + 'person-need', need ? who + 'の名前を入れてください' : '');
    show(pre + 'person-need', need);
    persons().forEach(function (n) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = n;
      b.disabled = locked;
      b.setAttribute('aria-pressed', n === L.personText(value) ? 'true' : 'false');
      b.addEventListener('click', function () { set(n); });
      picks.appendChild(b);
    });
  }
  function setDraftPerson(v) {
    var dr = state.roll && draftOf(state.roll.rollId);
    if (dr && !editLocked() && !rollPending(state.roll.rollId)) dr.person = v;
    renderRoll();
  }
  function setRetirePerson(v) {
    var rt = state.retire;
    if (!rt || (state.pending && isRetireKind(state.pending.kind) && state.pending.rollId === rt.rollId)) return;
    rt.person = v;
    renderRoll();
  }
  function renderFavorite() {
    var on = favorites().indexOf(state.fabricId) >= 0;
    $('fabric-fav').setAttribute('aria-pressed', on ? 'true' : 'false');
    setText('fabric-fav', on ? '★ よく使う生地' : '☆ よく使う生地に登録');
    show('fabric-fav', !!state.fabricId);
  }
  function rowsFabrics() { return Array.prototype.map.call($('fabric-list').children, function (li) { return li.zcFabric; }); }
  // 仕入先のプルダウン（M-50a）: 選択肢は、いま出している一覧の仕入先から作る。描き直しても選びは保ち、その仕入先が無くなったら「すべて」に戻す。
  // 選べる仕入先が 1 つ以下なら出さない
  function renderSupplierPick(fabrics) {
    var sel = $('list-supplier');
    var cur = textOf(sel.value);
    var names = L.supplierChoices(fabrics);
    clear(sel);
    [''].concat(names).forEach(function (v) { var o = document.createElement('option'); o.value = v; o.textContent = v === '' ? 'すべて' : v; sel.appendChild(o); });
    var on = names.length > 1;
    sel.value = on && names.indexOf(cur) >= 0 ? cur : '';
    show('list-supplier-row', on);
  }
  // 検索（M-50）・仕入先（M-50a）・在庫がある生地だけ（M-50b）・よく使う生地（M-50c）のすべてに当たる行だけを出し、件数（M-51）を数える: 画面の中で絞る（受け口は変えない）
  function applySearch() {
    var q = $('list-search').value || '';
    var sup = textOf($('list-supplier').value);
    var inStock = $('list-instock').getAttribute('aria-pressed') === 'true';
    var favOnly = $('list-fav').getAttribute('aria-pressed') === 'true', favs = favOnly ? favorites() : [];
    var rows = $('fabric-list').children;
    var shown = 0;
    for (var i = 0; i < rows.length; i++) { var on = L.fabricMatches(rows[i].zcFabric, q) && (sup === '' || L.fabricSupplier(rows[i].zcFabric) === sup) && !(inStock && L.fabricSurelyEmpty(rows[i].zcFabric)) && !(favOnly && favs.indexOf(rows[i].zcFabricId) < 0); rows[i].hidden = !on; if (on) shown += 1; }
    setText('list-count', shown + ' 種類');
    var none = rows.length > 0 && shown === 0;
    setText('list-nomatch', none ? (favOnly && favs.length === 0 ? 'よく使う生地がまだありません。生地を開いて「☆ よく使う生地に登録」を押すと、ここに出ます' : '当たる生地がありません') : '');
    show('list-nomatch', none);
  }

  // ---- 生地詳細（AC-U-R-3） ----
  function openFabric(fabricId) {
    if (!canAct() || !moveOk('getFabric:' + fabricId)) return Promise.resolve(false);
    return readFabric(fabricId);
  }
  // 生地の詳細を読む（移る前の確かめは呼ぶ側 ── 保存のあとの読み直しは、人が既に移ると決めたあとなので確かめない）
  function readFabric(fabricId) {
    if (!canAct()) return Promise.resolve(false);
    var w = state.s4Write;
    return navRead({ kind: 'getFabric', fabricId: fabricId }, function (r) {
      var d = dataOf(r) || {};
      var complete = L.fabricDataComplete(d, fabricId);
      var kept = memoGet('fabric', fabricId);
      if (kept && typeof kept.rebuiltBy === 'number' && !(r.serial > kept.rebuiltBy)) { var mark = state.cacheMark; renderFabric(fabricId, kept.data, kept.at, kept.serial); if (mark) setCacheMark(mark); return; } // 段 2 の保存より前に送った詳細の読み取りでは、組み直した控えを替えない（§8.6 の 9）
      if (complete) memoPut('fabric', fabricId, d, r.serial);
      if (complete && w === state.s4Write) delete state.fabricStale[fabricId]; // 書き込みのあとに送った読み取り: 新しい写真（S4BUI-R2-8）
      dropPhotoErrors(); // 新しく読めた生地: 読めなかった写真を読み直す（段 4）
      state.fabricEpoch = complete && typeof r.reply.epoch === 'number' ? r.reply.epoch : undefined; // 世代は表示中の生地と組にして持つ（入荷登録の操作 ID）
      renderFabric(fabricId, d, Date.now(), r.serial);
    }, { entry: memoGet('fabric', fabricId), show: function (d, at, serial) { state.fabricEpoch = undefined; renderFabric(fabricId, d, at, serial); }, valid: function (r) { return L.fabricDataComplete(dataOf(r), fabricId); } });
  }
  function renderFabric(fabricId, d, at, serial) { // at: その中身を受け取った時刻。serial: その中身を読んだ要求の番号（§8.6 の 8）
      state.fabricId = fabricId;
      state.shownAt.fabric = { id: fabricId, at: at };
      state.fabricShown = { d: d, at: at, serial: serial }; // 印を立てたとき、その場で描き直す（§8.6 の 6 (c)）
      var f = shownFabricOf(state.fabricShown); // 8 を満たさなければ確認中として、合計は 9 の例外で出す（§8.6 の 4・8・9）
      state.fabric = d.fabric ? f : null;
      var ftl = L.fabricTitle(f), fchk = ftl === L.FABRIC_CHECKING_NAME;
      setText('fabric-title', fchk || !f ? ftl : textOf(f.fabricName)); // 生地の確認中は「確認中の生地」（段 4 の補遺 §8.2）。記号は 2 行目へ（E-10）
      setText('fabric-sub', fchk ? '' : L.fabricHeadSub(f)); // 「カラー ・ 記号 ・ 品番」（E-10。確認中・印の間は出さない）
      var fsup = fchk ? '' : L.fabricSupplier(f); // 仕入先（M-50d）
      setText('fabric-supplier', fsup); show('fabric-supplier', fsup !== '');
      renderFavorite();
      show('fabric-qr-print', mayPrint() && (d.rolls || []).length > 0);
      renderFabricHeadThumb(f);
      renderFabricSummary(f, d.rolls || []); // 総量の札（E-11）
      var dw = L.deleteWaitText(f); // 削除待ちの本数（読むだけ ── C0 ③ 3-3・E-12）
      setText('fabric-deletewait', dw);
      show('fabric-deletewait', dw !== '');
      var rc = f && f.checking === false && typeof f.count === 'number' ? '残量あり ' + f.count + ' 本' : ''; // 数が確かなときだけ（E-10）
      setText('fabric-rolls-count', rc);
      show('fabric-rolls-count', rc !== '');
      setText('fabric-note', L.fabricNoteText(f)); // 備考（読むだけ ── S4BUI-R1-2）
      show('fabric-note', L.fabricNoteText(f) !== '');
      if (state.histShown !== 'fabric:' + fabricId && !histLoading('fabric:' + fabricId)) clearHistory(); // 別の生地を出した: 前の履歴を消す（同じ生地の履歴を読んでいる途中なら消さない ── C3 の U-2）
      var list = $('roll-list');
      clear(list);
      (d.rolls || []).forEach(function (roll) {
        var li = document.createElement('li');
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'rowbtn roll-row';
        var left = document.createElement('span');
        var top = document.createElement('span'); top.className = 'row';
        var lab = document.createElement('strong'); lab.textContent = textOf(roll.rollLabel);
        top.appendChild(lab); top.appendChild(statusTag(roll.status));
        if (zeroSent(roll.rollId)) { var ps = document.createElement('span'); ps.className = 'tag amber'; ps.textContent = '保存を送りました'; top.appendChild(ps); } // V-1
        left.appendChild(top);
        var amt = document.createElement('span'); amt.className = 'amount';
        var v = document.createElement('span'); v.className = roll.status === 'needs_review' ? 'muted' : 'val'; // 要確認の「確認中」は補いの色（E-13）
        if (roll.status === 'needs_review') v.textContent = '確認中'; // 要確認の行は数を出さない（AC-U-R-3・E-13）
        else { v.textContent = L.unitsNumber(roll.remainingUnits); }
        amt.appendChild(v);
        if (roll.status !== 'needs_review' && typeof roll.remainingUnits === 'number') { var u = document.createElement('span'); u.className = 'unit'; u.textContent = 'm'; amt.appendChild(u); }
        var chev = document.createElement('span'); chev.className = 'chev'; chev.textContent = '›'; chev.setAttribute('aria-hidden', 'true');
        b.appendChild(left); b.appendChild(amt); b.appendChild(chev);
        b.addEventListener('click', function () { b.className = 'rowbtn roll-row pressed'; openRoll(roll.rollId); }); // 押した手ごたえ（C0 ③ 3-2）
        li.appendChild(b);
        list.appendChild(li);
      });
      showView('fabric');
      renderFabricButtons();
      renderPhotos(); // 写真（段 4 の補遺 §8.2）
  }
  // 状態の札（E-13・M-36）: 語は今の 5 つ
  var STATUS_TAG = { in_use: '', unused: 'teal', needs_review: 'amber', delete_wait: 'gray', retired: 'gray' };
  function statusTag(status) {
    var t = document.createElement('span');
    t.className = 'tag' + (STATUS_TAG[status] ? ' ' + STATUS_TAG[status] : '');
    t.textContent = L.rollStatusText(status);
    return t;
  }
  // 0 m の保存を送って、結果と読み直しを待っている（V-1）
  function zeroSent(rollId) { var p = state.pending; return !!p && p.kind === 'save' && p.rollId === rollId && !!p.payload && p.payload.remainingUnits === 0; }
  // 生地詳細の見出しの小さい写し（E-10・M-42）: 1 枚目の写真。確認中・写真の無い生地は空の四角
  function renderFabricHeadThumb(f) {
    var box = $('fabric-head-thumb');
    clear(box);
    var list = f && L.fabricTitle(f) !== L.FABRIC_CHECKING_NAME ? L.photosOf(f) : null; // 写真の節と同じ並び（枠の順）・形の不備なら出さない
    var ph = list && list.length > 0 ? list[0] : null;
    if (!ph) return;
    var img = document.createElement('img'); img.alt = ''; img.hidden = true;
    box.appendChild(img);
    wantPhoto(f.fabricId, ph.photoId, 'thumb', img, null);
  }
  // 総量の札（E-11）: 数が確かなら総残量と「使いかけ N 本」「未使用 N 本」、確認中は札「確認中」、食い違いは札「要確認」と今の文
  function renderFabricSummary(f, rolls) {
    var box = $('fabric-summary');
    clear(box);
    box.textContent = '';
    if (!f) return;
    var left = document.createElement('div'); left.className = 'amount';
    var lab = document.createElement('span'); lab.className = 'sub'; lab.textContent = 'この生地の総残量';
    left.appendChild(lab);
    if (f.checking === false && typeof f.totalUnits === 'number') {
      var num = document.createElement('span'); num.className = 'big'; num.textContent = L.unitsNumber(f.totalUnits);
      var u = document.createElement('span'); u.className = 'unit'; u.textContent = 'm';
      left.appendChild(num); left.appendChild(u);
      box.appendChild(left);
      var counts = document.createElement('div'); counts.className = 'counts sub';
      [['使いかけ', 'in_use'], ['未使用', 'unused']].forEach(function (k) {
        var n = rolls.filter(function (r) { return r && r.status === k[1]; }).length;
        var line = document.createElement('span'); line.textContent = k[0] + ' ';
        var bn = document.createElement('b'); bn.textContent = n + ' 本';
        line.appendChild(bn); counts.appendChild(line);
      });
      box.appendChild(counts);
    } else {
      var tg = document.createElement('span'); tg.className = 'tag ' + (f.conflict ? 'amber' : 'gray'); tg.textContent = f.conflict ? '要確認' : '確認中';
      var wrap = document.createElement('div'); wrap.appendChild(tg); left.appendChild(wrap);
      if (f.conflict) { var c = document.createElement('div'); c.className = 'sub'; c.textContent = L.fabricSummaryText(f); left.appendChild(c); }
      box.appendChild(left);
    }
  }
  // 「入荷ロールを追加」（AC-U-I-1）: 管理者・現場のどちらも。有効な生地で、新しく読めた（世代がある）ときだけ押せる
  function intakeAllowed() {
    var f = state.fabric;
    return !!f && f.fabricId === state.fabricId && f.active === true && f.fabricChecking !== true && !fabricMarked(f.fabricId) && typeof state.fabricEpoch === 'number'; // 印の間・8 を満たさない詳細では始めない（§8.6 の 5・8）
  }
  function renderFabricButtons() {
    var on = state.view === 'fabric' && !!state.fabric && state.fabric.active === true;
    show('fabric-intake', on);
    show('dock-fabric', on); // 下の固定の帯（M-37・E-10）
    $('fabric-intake').disabled = !intakeAllowed() || editLocked();
  }

  // ---- ロール詳細と残量の保存（AC-U-R-4・AC-U-R-5・§4） ----
  // ロールを読み始める時点の控え（読めたときに receiveRoll が使う）
  function rollReadStart() {
    return {
      staleSeq: devStaleSeq, // 道具の保存より前に送った読み取りでは、読み直しの印を外さない（C4V-R3）
      prompt: state.rereadPrompt, // 読み直しを促す文を出したあとに送った読み取りだけが、その文を消す（AC-U-W-14）
      tool: devRunning(),
      staleNo: state.staleNo, // これより後に決まった書き込みで古くなったロールの返事は使わない（scanAnswer）
    };
  }
  // 読めたロールを出す: 開く（getRoll）・QR の照合・番号で引く の 3 つで同じ道（段 5 の補遺 §6.1）。at: rollReadStart の控え
  function receiveRoll(rollId, d, r, at) {
    if (L.rollDetailComplete(d.roll, rollId)) memoPut('roll', rollId, d.roll, r.serial);
    dropNotice(rollId); // 失敗の知らせは、そのロールを開いたら消す（1-2）
    if (state.histShown !== 'roll:' + rollId && !histLoading('roll:' + rollId)) clearHistory(); // 同じロールの履歴を読んでいる途中なら消さない（C3 の U-2）
    dropUnsentRollEdits(rollId); // 別のロールへ移った: 前のロールの送っていない入力を捨てる（C3UI-R2-2）
    if (state.restore && state.restore.rollId !== rollId) dropRestore();
    if (state.retire && state.retire.rollId !== rollId) dropRetire();
    state.rollId = rollId;
    state.roll = d.roll || null;
    delete state.qrStale[rollId]; // 新しく読めた: QR を出してよい
    state.rollSerial = r.serial; // そのロールを読んだ要求の番号（§8.6 の 8）
    // 世代は表示中のデータと組にして持つ。AC-U-R-4 の欄がそろわない中身では保存を始めない（印の有無によらない ── 書き込みのあとの読み直しも同じ。Codex tg-s2c2-ui-v2 第2巡 UI-V2-R2-2 の同じ形）
    state.rollEpoch = typeof r.reply.epoch === 'number' && L.rollDetailComplete(d.roll, rollId) ? r.reply.epoch : undefined;
    state.shownAt.roll = { id: rollId, at: Date.now() };
    // 読み直しが OK で通った: 送る前から出ていた読み直しを促す文で、送った先がそのロールで、返事にそのロールの中身が
    // 画面に出せる形でそろっているときだけ消す（AC-U-W-14・R2-3）。
    // ★ ロールの分からない文（前の本人から戻した保存の照会など）は、読み直しでは消さない（次に結果の欄を書き換えるまで残る）
    if (at.prompt && state.rereadPrompt === at.prompt && at.prompt.rollId !== null && rollId === at.prompt.rollId && L.rollDetailComplete(state.roll, at.prompt.rollId)) result('');
    // 読み直せた（C4T-R13）: 道具が止まってから送った読み取りで、保存できるロールを読めたときだけ外す（C4V-R3）
    if (devStaleRoll === rollId && !at.tool && !devRunning() && at.staleSeq === devStaleSeq && L.rollEditable(state.roll, state.rollEpoch)) devStaleRoll = null;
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
  }
  // 返す: 読めたら true（Promise）。そのロールの下書きがあれば出す（無ければ今の残量から始める）
  function openRoll(rollId) {
    if (!canAct()) return Promise.resolve(false);
    if (state.rollId !== rollId) { if (!moveOk('getRoll:' + rollId)) return Promise.resolve(false); } // 同じロールは離れる確かめをしない（今のまま）
    else if (state.view !== 'signin' && 'getRoll:' + rollId !== shownTarget()) navStart(); // サインインのあとに自動で開く画面への移りでは消さない（moveOk と同じ）
    var at0 = rollReadStart();
    return navRead({ kind: 'getRoll', rollId: rollId }, function (r) {
      return receiveRoll(rollId, dataOf(r) || {}, r, at0);
    }, { entry: memoGet('roll', rollId), show: function (roll, at, serial) {
      // 前に読んだ中身は世代を外して出す（保存の欄を出さない ── AC-U-C-3）。下書きは触らない（新しく読めたら今のとおり出す）
      if (state.histShown !== 'roll:' + rollId && !histLoading('roll:' + rollId)) clearHistory(); // 別のロールの履歴を出したままにしない（同じロールの履歴を読んでいる途中なら消さない ── C3 の U-2）
      dropUnsentRollEdits(rollId);
      state.rollId = rollId; state.roll = roll; state.rollEpoch = undefined; state.rollSerial = serial;
      state.shownAt.roll = { id: rollId, at: at };
      if (roll.fabricId) state.fabricId = roll.fabricId;
      showView('roll');
    }, valid: function (r) { var d = dataOf(r); return !!d && L.rollDetailComplete(d.roll, rollId); },
      ident: function (r) { var d = dataOf(r); return !!d && L.rollIdentified(d.roll, rollId); } });
  }

  function renderRoll() {
    resumeRestore(); // 読み直しを待つ復元（R2-1）: ロールを描くたびに見る（残量の調整は renderRoll だけを呼ぶ）
    var roll = maskRoll(state.roll, state.rollSerial); // 8 を満たさなければ、生地の名前・記号・品番・種類を出さない（ロールの値・更新番号・備考は出す ── §8.6 の 4・8）
    if (!roll || state.view !== 'roll') return;
    setText('roll-title', textOf(roll.rollLabel)); // ロール番号（E-20）。生地名は上の補いの行
    setText('roll-sub', rollSubText(roll)); // 「生地名 ・ カラー」（E-21）
    var rt = $('roll-tag'); rt.className = statusTag(roll.status).className; setText('roll-tag', L.rollStateText(roll)); show('roll-tag', true); // 廃棄・取消は札の語（基準 AC-U-DW-2）
    var dl = $('roll-fields');
    clear(dl);
    // 残量: 要確認のロールは数を出さない（J-12）
    // 要確認のロールは入荷時長さも出さない（受け口は null ── 第2部 §18 の 1）。付帯情報の確認中は 4 欄を「確認中」（§18 の 2）
    var info = function (v) { return roll.infoChecking === true ? '確認中' : textOf(v); };
    var attr = function (v, width) {
      if (roll.infoChecking === true) return '確認中';
      if (v === '' || v === null || v === undefined) return '未設定';
      return width && L.isWidth(v) ? L.widthText(v) : textOf(v);
    };
    [['生地の記号', textOf(roll.fabricCode)], ['メーカー品番', textOf(roll.makerItemNo)], ['入荷時長さ', L.unitsText(roll.status === 'needs_review' ? null : roll.initialUnits)],
      ['残量', L.unitsText(roll.status === 'needs_review' ? null : roll.remainingUnits)], ['状態', L.rollStateText(roll)], ['入荷日', info(roll.receivedDate)],
      ['仕入先', info(roll.supplier)], ['案件番号', info(roll.projectNo)], ['備考', info(roll.note)],
      // ロールの属性 3 つ（基準 AC-RA-U-4）: 空は「未設定」、確認中は「確認中」、生地幅は X.X m
      ['所有者', attr(roll.owner, false)], ['生地幅', attr(roll.widthUnits, true)], ['内表か外表か', attr(roll.faceSide, false)]].concat(
      // 廃棄・取消のロール: 理由と開始の日時（基準 AC-U-DW-2 ── 受け口が lifecycle を返したときだけ）
      roll.status === 'retired' && L.retireLabel(roll.lifecycle) !== '' ? [[L.retireLabel(roll.lifecycle) + 'の理由', textOf(roll.retireReason)], ['削除待ちの開始', L.whenText(roll.deleteWaitSince)]] : []).forEach(function (p) {
      var dt = document.createElement('dt'); dt.textContent = p[0];
      var dd = document.createElement('dd'); dd.textContent = p[1];
      dl.appendChild(dt); dl.appendChild(dd);
    });
    var dr = draftOf(roll.rollId);
    renderRollQr(roll);
    var editable = L.rollEditable(roll, state.rollEpoch) && !!dr;
    show('adjust', editable);
    show('dock-roll', editable); show('save', editable); // 残量のカードと帯の主ボタンは、残量を変えてよいロールだけ（E-20）
    if (editable) {
      var waitingThis = rollPending(roll.rollId); // このロールの保存の結果を待っている: 読むだけ（1-4）
      var locked = editLocked() || waitingThis;
      setText('adjusted', L.unitsNumber(dr.adjusted)); // 大きい数字（E-22）
      setText('adjust-initial', '／ 入荷時 ' + L.unitsText(roll.initialUnits));
      setText('adjust-note', L.adjustText(roll.remainingUnits, dr.adjusted)); // 前 → 後（増減）（AC-U-W-13・E-22）
      renderTicks(roll.initialUnits); // 目盛りの数（M-61）
      var g = $('gauge'); // ゲージ（C0 ③ 3-1）: 0 〜 入荷時長さ、0.1 m ずつ。キーボードは開かない（T-08）
      g.max = String(roll.initialUnits);
      if (String(g.value) !== String(dr.adjusted)) g.value = String(dr.adjusted);
      g.disabled = locked;
      var dirty = dr.adjusted !== roll.remainingUnits;
      show('unsaved', true); // 札（E-22）: 変えていない＝「保存済み」、変えた＝「未保存」
      setText('unsaved', dirty ? '未保存' : '保存済み');
      $('unsaved').className = dirty ? 'tag amber' : 'tag teal';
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
      renderPerson('', shape.showType, L.personLabel(dr.chosen), dr.person || '', locked, setDraftPerson); // 減らすときは名前が必須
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
    renderRetire(roll);
    renderRestore();
    renderHistoryButtons(); // 履歴の「この変更の前へ戻す」も、残量の調整などに合わせて押せる・押せないを直す
    $('roll-reload').disabled = state.navLoading || busySaving() || devRunning(); // devRunning: 続けて保存・読むの合間に読み直して、道具の読み直しの印を先に外さない
  }

  // ロール詳細の補いの行（E-21）: 開く前に読んだ同じ生地の中身からカラーを引く。引けなければ生地名だけ。確認中・印の間は「確認中の生地」だけ
  function rollSubText(roll) {
    var name = fabricNameOf(maskRoll(roll, state.rollSerial));
    if (name === L.FABRIC_CHECKING_NAME) return name;
    var src = state.fabric && state.fabric.fabricId === roll.fabricId ? state.fabric : null;
    if (!src) { var kept = memoGet('fabric', roll.fabricId); src = kept && kept.data && kept.data.fabric && kept.data.fabric.fabricId === roll.fabricId ? kept.data.fabric : null; }
    var color = src && src.fabricChecking !== true && typeof src.color === 'string' ? src.color : '';
    return color ? name + ' ・ ' + color : name;
  }
  // 目盛りの数（M-61）: logic.js の ticksOf の並びを、ゲージの下に置く
  function renderTicks(initialUnits) {
    var box = $('gauge-ticks');
    clear(box);
    L.ticksOf(initialUnits).forEach(function (t) {
      var sp = document.createElement('span');
      sp.className = 'tick center'; // どの数も真ん中を置く（M-64 ── ゲージのモックのとおり。数の箱は布の左端〜つまみの上限に合わせてある）
      sp.style.left = (t.at * 100) + '%';
      sp.textContent = t.label;
      box.appendChild(sp);
    });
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
      renderInfoAttrs(roll, ed, locked);
      var ir = $('info-reason');
      if (ir.value !== ed.reasons.info) ir.value = ed.reasons.info;
      ir.disabled = locked;
      var ilines = $('info-lines');
      clear(ilines);
      L.infoLines(roll, ed.info, ed.infoBase).forEach(function (t) { var li = document.createElement('li'); li.textContent = t; ilines.appendChild(li); });
      var iprobs = infoProblemsOf(roll, ed);
      var nothing = L.infoChanges(roll, ed.info, ed.infoBase).length === 0;
      var ownerProb = infoOwnerProblem(ed); // 「ほか」を選んで名前が空のときは、値が変わっていなくても理由を出す（基準 AC-RA-U-5）
      setText('info-problems', nothing ? (ownerProb || '') : iprobs.join('\n'));
      show('info-problems', (!nothing && iprobs.length > 0) || !!ownerProb);
      $('info-send').disabled = sendLocked || iprobs.length > 0 || !L.reasonOk(ed.reasons.info);
      $('info-cancel').disabled = locked;
    }
  }
  // 付帯情報の編集のロールの属性 3 つ（基準 AC-RA-U-5・AC-RA-U-7）: 所有者と内表か外表かは選ぶ形、生地幅は選択肢と＋／−（上限はロールの返事の値）
  function renderInfoAttrs(roll, ed, locked) {
    if (ed.ownerKind === undefined) infoOwnerInit(ed);
    $('info-owner-self').checked = ed.ownerKind === 'self';
    $('info-owner-other').checked = ed.ownerKind === 'other';
    $('info-owner-self').disabled = locked; $('info-owner-other').disabled = locked;
    var nm = $('info-owner-name');
    show('info-owner-name', ed.ownerKind === 'other');
    if (nm.value !== ed.ownerName) nm.value = ed.ownerName;
    nm.disabled = locked;
    $('info-face-in').checked = ed.info.faceSide === '内表';
    $('info-face-out').checked = ed.info.faceSide === '外表';
    $('info-face-in').disabled = locked; $('info-face-out').disabled = locked;
    var ws = L.widthSettingOf(roll);
    // 上限が無い: 生地幅の入力を出さない（AC-RA-U-7）。残した値は消さない ── 変えた欄に数えないのは logic.js の infoChanges（tg-rollattrs-build 第1巡 B1-1）
    show('info-width-row', ws.max !== null);
    widthControls('info', ed.info.widthUnits, ws, locked, function (fn) {
      var e = rollEditOf(roll.rollId);
      if (!e || rollEditLocked(roll)) return;
      e.info.widthUnits = fn(e.info.widthUnits);
      renderRoll();
    });
  }
  // 所有者の選びの初めの形（今の値が自社 → 自社、ほかの文字 → ほか（名前はその文字）、空 → 未選択）
  function infoOwnerInit(ed) {
    var v = ed.info.owner;
    ed.ownerKind = v === L.OWNER_SELF ? 'self' : (typeof v === 'string' && v !== '' ? 'other' : null);
    ed.ownerName = ed.ownerKind === 'other' ? v : '';
  }
  // 所有者「ほか」の名前が空（空白だけ）の確かめ（選んでいれば、値が前と同じでも見る ── 名前を空のまま「ほか」を選んだ形を送れる形にしない）。
  // 長さは変えたときだけ見る（logic.js の infoProblems ── 変えていない長い名前は、ほかの欄の編集を止めない。tg-rollattrs-build 第1巡 B1-3）
  function infoOwnerProblem(ed) { return ed.ownerKind === 'other' && (typeof ed.ownerName !== 'string' || ed.ownerName.trim() === '') ? L.ownerProblem(ed.ownerName) : null; }
  // 編集の送れない理由（logic.js の infoProblems に、所有者の選びの確かめを足す）
  function infoProblemsOf(roll, ed) {
    var p = L.infoProblems(roll, ed.info, L.todayText(Date.now()), ed.infoBase);
    var op = infoOwnerProblem(ed);
    if (op && p.indexOf(op) < 0) p.push(op);
    return p;
  }
  // 選んだ所有者を入力の値へ（未選択のときは開いた時点の値のまま ── 選ばなければ送らない）
  function infoOwnerApply(ed) {
    ed.info.owner = ed.ownerKind === 'self' ? L.OWNER_SELF : ed.ownerKind === 'other' ? ed.ownerName : ed.infoBase.owner;
  }
  // 生地幅の入力（入荷登録と編集で同じ ── 基準 AC-RA-U-1・AC-RA-U-5・AC-RA-U-7）: 値の文・選択肢のボタン（入れないを先に）・＋／−のボタン。
  // change(fn): fn は今の値から次の値を返す。押した向きと値の変わる向きをそろえる（上限を超えた今の値から＋は押せない）
  function widthControls(prefix, value, ws, locked, change) {
    setText(prefix + '-width-value', L.widthText(value));
    var cs = $(prefix + '-width-choices');
    clear(cs);
    L.widthChoiceButtons(ws.choices).forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = c.label;
      b.disabled = locked || c.value === value || (c.value !== '' && ws.max !== null && c.value > ws.max);
      b.addEventListener('click', function () { change(function () { return c.value; }); });
      cs.appendChild(b);
    });
    var st = $(prefix + '-width-steps');
    clear(st);
    L.WIDTH_STEPS.forEach(function (s) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = s.label;
      var nx = L.widthStep(value, s.delta, ws.choices, ws.max);
      b.disabled = locked || nx === value || (value !== '' && ((s.delta > 0 && nx < value) || (s.delta < 0 && nx > value)));
      b.addEventListener('click', function () { change(function (v) { return L.widthStep(v, s.delta, ws.choices, ws.max); }); });
      st.appendChild(b);
    });
  }
  function openRollEdit(mode) {
    var roll = state.roll;
    if (!roll || state.view !== 'roll' || rollEditLocked(roll) || typeof state.rollEpoch !== 'number') return;
    if (mode === 'initial' && roll.canCorrectInitial !== true) return;
    if (mode === 'info' && roll.canEditInfo !== true) return;
    var ed = rollEditOf(roll.rollId);
    if (!ed) { ed = { mode: null, initial: roll.initialUnits, info: L.infoFormOf(roll), infoBase: L.infoFormOf(roll), reasons: { initial: '', info: '' }, keeps: { initial: false, info: false } }; infoOwnerInit(ed); state.rollEdits[roll.rollId] = ed; }
    // 開くたびに（別の入力から移ったときも）、その入力を今の値で作り直す。送って失敗と決まった・送る前に止めた入力だけは残す（3-1 ──
    // 開き直すと同じ値）。入力とコメントは 2 つの操作で別に持つ（片方を開いても、もう片方の残した入力は消えない）
    if (mode === 'initial' && ed.mode !== 'initial' && !ed.keeps.initial) { ed.initial = roll.initialUnits; ed.reasons.initial = ''; }
    if (mode === 'info' && ed.mode !== 'info' && !ed.keeps.info) { ed.info = L.infoFormOf(roll); ed.infoBase = L.infoFormOf(roll); ed.reasons.info = ''; infoOwnerInit(ed); }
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
      if (infoProblemsOf(roll, ed).length > 0) return;
      payload = L.editPayload(operationId, roll, ed.info, ed.reasons.info, ed.infoBase);
    }
    var kind = mode === 'initial' ? 'correct' : 'edit';
    state.pending = { kind: kind, sub: state.sub, operationId: operationId, payload: payload, rollId: roll.rollId, fabricId: roll.fabricId || null, label: fabricNameOf(maskRoll(roll, state.rollSerial)) + ' ' + textOf(roll.rollLabel), labelStyle: 'name', labelTail: ' ' + textOf(roll.rollLabel), base: roll.initialUnits, phase: 'sending', sends: 0, seq: 0, inflight: false, transmitted: false };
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
      current: roll ? roll.remainingUnits : undefined, adjusted: dr ? dr.adjusted : undefined, chosen: dr ? dr.chosen : null, person: dr ? dr.person : '', reason: dr ? dr.reason : '',
      busy: !canAct() || state.navLoading || busySaving() || devRunning() || (devStaleRoll !== null && !!roll && devStaleRoll === roll.rollId), pending: state.pending, // devRunning: 続けて保存・続けて読むの間（C4 の道具）
    };
  }

  function save() {
    var roll = state.roll;
    if (!L.canSave(saveState())) return;
    var dr = draftOf(roll.rollId);
    var zero = L.zeroConfirmText(dr.adjusted, roll.deleteWaitDays); // 0 m で保存する前に確かめる（C0 ③ 3-3 ── 戻せないことを押す前に知らせる）
    if (zero && !window.confirm(zero)) return;
    var operationId = L.newOperationId(state.rollEpoch, Date.now(), randomBytes());
    var payload = L.savePayload({ operationId: operationId, roll: roll, adjusted: dr.adjusted, chosen: dr.chosen, person: dr.person, reason: dr.reason });
    if (payload.person) rememberPerson(payload.person);
    state.pending = { kind: 'save', sub: state.sub, operationId: operationId, payload: payload, rollId: roll.rollId, fabricId: roll.fabricId || null, label: fabricNameOf(maskRoll(roll, state.rollSerial)) + ' ' + textOf(roll.rollLabel), labelStyle: 'name', labelTail: ' ' + textOf(roll.rollLabel), base: roll.remainingUnits, phase: 'sending', sends: 0, seq: 0, inflight: false, transmitted: false }; // transmitted: 保存の本文を受け口へ送り始めたか（第2巡 R2-1）
    result('');
    sendSave();
    if (state.pending && state.pending.inflight) { result('保存を送りました（' + NAME_MARK + '）。結果はあとで知らせます', state.pending); markWait(); } // 待ちの色（E-51 ── U5 の K-4 の答え）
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
      renderFabric(fabricId, memo.data, memo.at, memo.serial); // 控えの行の番号も渡す（§8.6 の 8）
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
      return (t === 'listFabrics:' || t === 'listDeleteWait:') && changed !== null; // 削除待ちの一覧も、ロールの書き込みで行が変わりうる（結果を待つ間に一覧へ戻っていたとき ── 段 4 の補遺 第2部 §29.1）
    };
    if (staleRoll) { state.staleNo += 1; state.staleRolls[staleRoll] = state.staleNo; } // 照合・番号の返事を待っているかもしれない（どのロールかは返事で分かる ── scanAnswer が読み直す）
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
    if (readT) state.rereadTarget = { t: readT, nav: state.nav }; // 書き込みのあとの読み直し: 最中の文を「読み直しています…」にする（V-2・F-1 ── tg-uilook-build 第1巡 B1-5）
    if (readT === 'listFabrics:') readList();
    else if (readT && readT.indexOf('getRoll:') === 0) openRoll(readT.slice('getRoll:'.length)); // 印 b を付けたあとに送るので、新しい返事は形を確かめてから使う（navRead の valid）
    else if (readT === 'listDeleteWait:') readDeleteWait();
    else if (readT) readFabric(readT.slice('getFabric:'.length));
    state.rereadTarget = null; // 離れる確かめで断られて送らなかったときも、あとの読み取りに持ち越さない
  }
  // ロールの ID から、このページが読んだそのロールの生地の ID を引く（引けなければ null）
  function fabricOfRoll(rollId) {
    if (!rollId) return null;
    if (state.roll && state.roll.rollId === rollId && state.roll.fabricId) return state.roll.fabricId;
    var m = memoGet('roll', rollId);
    return m && m.data && typeof m.data.fabricId === 'string' ? m.data.fabricId : null;
  }
  // 帯・結果・知らせの名前のための生地（控えを捨てたあと・画面に効かせない返事で読んだときも、このページが読んだ結び付きで引く ── S4BUI3-R2-2・R2-3）。
  // ★ 書き込みのあとに読み直す先（対応表 §11.1 の ③）は fabricOfRoll のまま
  function labelFabricOfRoll(rollId) {
    return fabricOfRoll(rollId) || (rollId && state.rollLinks[rollId] ? state.rollLinks[rollId].fabricId : null);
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
      if (state.pending !== p && p.kind !== 'markLabels') labelsSettled(); // ほかの操作の結果が決まった: ラベルの一覧を読み直すまで、印刷と印を止める（段 5 の補遺 §6.3）
    });
  }

  function sendSave() {
    var p = state.pending;
    if (!canAct() || !p || !p.payload || p.inflight) return Promise.resolve();
    if (pendingHeld(p)) { renderAll(); return Promise.resolve(); } // 印の間は、生地を対象にする保存を送らない（送り直しも ── §8.6 の 5）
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
    if (p && p.kind === 'markLabels') return { rollIds: p.rollIds || [] }; // 印: 送った並びと照らす（段 5 の補遺 §6.3）
    if (p && p.kind === 'correct') return { rollId: p.rollId || null, initialUnits: p.payload && typeof p.payload.initialUnits === 'number' ? p.payload.initialUnits : null };
    if (p && p.kind === 'edit') return { rollId: p.rollId || null, fields: p.payload ? L.editFieldCols(p.payload) : null };
    if (p && p.kind === 'restore') return { rollId: p.rollId || null, targetHistoryId: p.payload && typeof p.payload.targetHistoryId === 'string' ? p.payload.targetHistoryId : null };
    if (p && p.kind === 'resolve') return { flagId: p.flagId || null };
    if (p && isRetireKind(p.kind)) return { rollId: p.rollId || null, version: typeof p.version === 'number' ? p.version : null, mode: p.kind === 'retire' ? p.mode || null : null }; // 送ったときの更新番号＋1 と mode の組で照らす（§25.1・§29.1）
    if (p && L.isUserKind(p.kind)) return { userId: p.userId || null }; // 直すは送った相手と照らす（足すは相手が無い ── 結果の形だけ）
    if (p && p.kind === 'fabricRegister') return { fabricCode: p.fabricCode || null };
    if (p && L.isS4Kind(p.kind)) return { fabricId: p.fabricId || null, photoId: p.photoId || null, swapPhotoId: p.swapPhotoId || null };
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
      o.viaQuery = true; // 照会で受けた記録（前に送った操作の結果 ── 今の権限とは限らない ── S4BUI-R1-10）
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
    if (p.kind === 'markLabels') { applyLabelOutcome(p, o, r); return; } // ラベルの印は、答えの表が別（段 5 の補遺 §6.3）
    var f = L.saveFollowUp(o, o.resent === true);
    var changed = null; // 変わった（かもしれない）生地の ID（refreshAfterWrite へ）
    var text = o.text;
    if (f.keep) {
      p.phase = f.keep;
      // 前の本人から戻した保存（操作 ID だけ）は、本文が無いので送り直せない。届いていないと分かったので、入れ直してもらう（AC-U-Q-3 第4版）
      if (f.keep === 'resendable' && !p.payload) { state.pending = null; text = p.kind === 'register' ? L.TEXT.registerNotReceivedNoBody : p.kind === 'save' ? L.TEXT.notReceivedNoBody : p.kind === 'restore' || p.kind === 'resolve' || isRetireKind(p.kind) ? L.TEXT.asideNotReceivedNoBody : p.kind === 'photoAdd' || p.kind === 'photoReplace' ? L.PHOTO_NO_BODY_TEXT : L.isS4Kind(p.kind) || L.isUserKind(p.kind) ? L.TEXT.asideNotReceivedNoBody : L.TEXT.editNotReceivedNoBody; } // 写真は本文が手元に無いときだけ選び直しを案内する（段 4 の補遺 §7）
    } else {
      state.pending = null;
    }
    // 照会の「届いていない」で手放したときは、受け付けの窓を過ぎた（送り直せない・STALE_OPERATION）ときだけ結果が決まった。
    // 送り直せる・いまの状態が断っている（保守・確認待ち など）なら、元の要求があとで届くことがあるので端末のキーを消さない（UI-R3-1・点検 第4巡）
    var nr = codeOf(r) === 'NOT_RECEIVED' ? (dataOf(r) || {}) : null;
    if (nr && state.pending !== p && !(nr.resendable === false && nr.reason === 'STALE_OPERATION')) storeKeep[p.operationId] = true;
    if (p.kind === 'register') { applyRegisterOutcome(p, o, r, f, text); return; }
    if (p.kind === 'resolve') { applyResolveOutcome(p, o, r, f, text); return; }
    if (L.isS4Kind(p.kind)) { applyS4Outcome(p, o, r, f, text); return; } // 生地マスタと写真（段 4）
    if (L.isUserKind(p.kind)) { applyUserOutcome(p, o, r, f, text); return; } // 利用者の管理（段 4 の補遺 第3部 §40・§40.1）
    var sr0 = p.rollId ? savedRoll(r, p.rollId) : null;
    if (sr0) linkRoll(sr0.roll, p.rollId);
    var laterR = p.rollId ? laterRollRead(p.rollId, r.serial) : null; // 保存より後に送った読み取りで読んだ同じロール（表示・控えのうち後の方）。控えを捨てる前に取る（S4BUI3-R2-1）
    if (p.rollId && !p.fabricId && !p.labelFabricId) p.labelFabricId = (sr0 && typeof sr0.roll.fabricId === 'string' && sr0.roll.fabricId) || labelFabricOfRoll(p.rollId) || null; // 名前の生地を、ロールの控えを捨てる前に決める（端末から戻した保存）
    if (o.outcome === 'success' && sr0) seeFabrics([sr0.roll], r.serial); // 保存の返事に添えたロールでも印を立てる・外す（§8.6 の 2・3）。知らせの文を作る前に
    var fcode = failedCode(r);
    var retireReread = null; // 廃棄・取消・戻しを手放したあとに読み直すロール（§29 の表）
    // 今の 3 つの操作が DELETE_WAIT で断られ、読んだロールが廃棄・取消なら、それと分かる文（基準 AC-U-DW-5 ── 状態を読んでいない道は今の文）
    if (o.outcome === 'failed' && fcode === 'DELETE_WAIT' && (p.kind === 'save' || p.kind === 'correct' || p.kind === 'edit') && readRetired(p.rollId)) text = L.retiredBlockText(p.kind);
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
      if (p.kind === 'retire' && res && res.lifecycle === 'cancelled') text = L.TEXT.retiredCancel; // 取消は「登録を取り消しました」（§29）
      if (isRetireKind(p.kind)) dropRetire(); // 入力を閉じて消す
      var parts = [];
      if (p.label) parts.push(NAME_MARK);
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
    } else if (!state.pending && isRetireKind(p.kind)) {
      retireReread = retireAfterFail(p, o, fcode); // 廃棄・取消・戻しを手放した: 符号ごとに理由を残す・消す・読み直す（§29・§29.1）
      if (f.keep === 'resendable' && !p.payload) retireReread = p.rollId; // 届いていない・本文を持たない（開き直した・本人の交代から戻った）: そのロールを出していれば 1 回読み直す。ほかの画面なら移らない（§29.1 ── tg-s4c-build 第1巡 S4CB1-3）
      if (o.outcome === 'failed' && fcode === 'FORBIDDEN_ROLE' && !o.viaQuery) stopAdmin(); // 今の本人への直接の拒否: 管理者の表示・操作を止める（入力は残す ── 生地マスタと同じ）
    } else if (!state.pending && p.kind === 'restore') {
      restoreAfterFail(p, o, fcode); // 復元を手放した: 符号ごとに理由の欄へ戻す・プレビューや履歴を読み直す（§10.1）
    } else if (!state.pending && p.rollId && (p.kind === 'correct' || p.kind === 'edit')) {
      // 訂正・編集を手放した（失敗と決まった・受け付けられなかった など）: 入力はそのロールに残す（3-1）。開き直すと同じ値で開く
      var keepEd = rollEditOf(p.rollId);
      if (keepEd) keepEd.keeps[p.kind === 'correct' ? 'initial' : 'info'] = true;
    } else if (!state.pending && p.payload && p.rollId && p.kind === 'save') {
      // 保存を手放した（失敗と決まった・受け付けられなかった など）: その保存の中身を、元のロールの下書きに戻す（C2-R9）
      state.drafts[p.rollId] = { adjusted: p.payload.remainingUnits, chosen: p.payload.saveType || null, person: p.payload.person || '', reason: p.payload.reason || '', base: typeof p.base === 'number' ? p.base : null };
    }
    var onThatRoll = !!p.rollId && state.view === 'roll' && !!state.roll && state.roll.rollId === p.rollId;
    if (o.outcome !== 'success' && !state.pending && p.rollId && !onThatRoll && !f.signin) {
      // そのロールを見ていない: 赤い知らせに出し、そのロールを開くまで消さない（C-2 の 1-2）。結果の欄は空にする
      // ロールが見つからない（NOT_FOUND）なら開けないので、ボタンは「一覧を読み直す」（C0 ④ の表）
      dropNotice(p.rollId); // 同じロールの前の知らせは新しい知らせに替える（ほかのロールの知らせは残す）
      state.notices.push({ rollId: p.rollId, fabricId: p.fabricId || p.labelFabricId || null, base: text, label: p.label || null, labelStyle: p.labelStyle || null, labelTail: p.labelTail, gone: o.outcome === 'failed' && L.isNotFoundText(p.kind, o.text) }); // 返事でも照会の答えでも同じ文で見分ける（種類ごとの「見つからない」の文）
      result('');
    } else {
      result(text, p); // 保存の結果は、読み込みの文とは別の欄に残す（AC-U-W-5・AC-U-Q-1）
      markOutcome(o, p);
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
      // 保存より後に送った読み取りで同じロールの生地の欄を読んでいれば（表示していても、別のロールへ移って控えだけでも）、その欄と番号は保つ
      // （ロールの値 ── 残量・更新番号など ── は添えた中身 ── §8.6 の 8・AC-U-W-5 ①）
      var gotRoll = got ? (laterR ? keepRollFabric(got.roll, laterR.roll) : got.roll) : null;
      var gotSerial = laterR ? laterR.serial : r.serial;
      if (got) memoPut('roll', p.rollId, gotRoll, gotSerial); // 保存に添えたロールは、保存の要求の番号（§8.6 の 8）
      if (got && shownR && state.view === 'roll' && !state.navLoading && devStaleRoll !== p.rollId) {
        // ①: 表示中のロールを、添えた中身で新しくする。読み直さない（AC-U-W-5 第9版）。下書きは新しい残量で作り直す（openRoll と同じ）
        state.roll = gotRoll; state.rollEpoch = got.epoch; state.rollSerial = gotSerial;
        delete state.qrStale[p.rollId]; // 書き込みのあとの中身に替わった
        state.shownAt.roll = { id: p.rollId, at: Date.now() };
        if (L.rollEditable(got.roll, got.epoch)) state.drafts[p.rollId] = { adjusted: got.roll.remainingUnits, chosen: null, reason: '', base: got.roll.remainingUnits };
        setCacheMark(null);
      } else {
        // ② ③: そのロールを表示に持っていれば、読み直せるまで変えられないようにする（世代を外すと保存の欄が隠れる ── AC-U-R-5）。読むかどうかは表で決める
        if (shownR) state.rollEpoch = undefined;
        state.qrStale[p.rollId] = true; // 読み直せるまで QR も出さない（段 5 の補遺 §8）
        staleRoll = p.rollId;
      }
    }
    // 生地の前に読んだ中身の行の差し替え（AC-U-W-5 第13版・対応表 §15）: 捨てる前の中身を持っておき、refreshAfterWrite が捨てたあとで、
    // 添えた中身で組み直せたときだけ入れ直す（時刻は前に読んだときのまま ── 決まり 7）。添わない成功・照会の成功・'*' では入れ直さない（決まり 1・2）
    var memoBefore = got && state.pending !== p && changed !== null && changed !== '*' ? memoGet('fabric', changed) : null;
    if (state.pending !== p) refreshAfterWrite(changed, changed !== null ? p.rollId : null, staleRoll); // 確定したときだけ（結果が分からない・送り直せる間は約束を残す ── §11.1）
    if (memoBefore && !memoGet('fabric', changed)) {
      var patched = L.patchFabricMemo(memoBefore.data, got.roll, changed);
      if (patched) state.memo.fabric[changed] = { data: patched, at: memoBefore.at, serial: memoBefore.serial, rebuiltBy: r.serial }; // 組み直した控えは、行の番号・時刻を進めない。その保存より後に送った詳細の読み取りで替わる（§8.6 の 9）
    }
    if (retireReread) rereadRetireRoll(retireReread); // §29 の表の「読み直す」（文を出したあと）
    nextAside(); // 同じ本人の残した保存がまだあれば、次を照会する（UI-R2-2）
    renderAll();
  }
  var SUCCESS_SHOW_MS = 4000;

  // 入荷登録の結果を画面に移す（AC-U-I-7 ── 補遺 §2.1）。成功: 作ったロール番号と、そのロールへ進む道を出し、入力を消して生地詳細を読み直す。
  // 失敗と決まった・受け付けられなかった: 入力（state.intake）を残す（新しい操作 ID でやり直せる）。ロールごとに「QR を出す」も置く（段 5 の補遺 §8）
  function applyRegisterOutcome(p, o, r, f, text) {
    var made = [], changed = null, cleared = false;
    if (o.outcome === 'success') {
      var d = dataOf(r);
      made = d && d.result && Array.isArray(d.result.rolls) ? d.result.rolls : [];
      text += '（' + (p.label ? NAME_MARK + '・' : '') + made.map(function (x) { return textOf(x.rollLabel); }).join('・') + '）';
      // 入力を消すのは、このページが送った登録の生地の入力だけ（本人を替えて戻した登録は生地 ID を持たない。いまの入力はその登録のものではない ── §11.3）
      if (p.fabricId && state.intake && state.intake.fabricId === p.fabricId) { state.intake = null; cleared = true; }
      // 変わった生地（§11.1）: ① 登録が持つ ② 成功の返事の生地 ID（logic の形の照らしを通った返事 ── Codex 第4巡 UI-R4-2）④ 分からない
      changed = p.fabricId || (d && d.result && typeof d.result.fabricId === 'string' && d.result.fabricId ? d.result.fabricId : null) || '*';
    } else if (state.pending !== p && mayHaveChanged(o)) {
      changed = p.fabricId || '*'; // 確かめられない・操作の食い違い: 変わったかもしれない（§11.1）
    }
    result(text, p);
    markOutcome(o, p); // 入荷登録の成功も teal（4 秒では消さない ── K-4）
    if (made.length > 0) {
      var box = $('result-rolls');
      made.forEach(function (x) {
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = textOf(x.rollLabel) + ' を開く';
        b.addEventListener('click', function () { openRoll(x.rollId); });
        box.appendChild(b);
        var q = document.createElement('button');
        q.type = 'button';
        q.textContent = textOf(x.rollLabel) + ' の QR を出す';
        q.addEventListener('click', function () { openResultQr(x.rollId, textOf(x.rollLabel)); });
        $('result-qr-rolls').appendChild(q);
      });
      show('result-rolls', true);
      show('result-qr-rolls', true);
    }
    if (f.signin) { if (o.auth === 'account') state.noAutoPrompt = true; needSignin(o.text, o.auth === 'account'); } else msg('');
    // 出している画面・待っている読み取り（§11.3 の表）。確定したときだけ
    if (state.pending !== p) refreshAfterWrite(changed, null);
    // このページが送った登録で、その入荷登録の画面を出していて、ほかを読んでいなければ、その生地の詳細を開く（AC-U-I-7 ── §11.3）
    if (cleared && state.view === 'intake' && !state.navLoading) { state.rereadTarget = { t: 'getFabric:' + p.fabricId, nav: state.nav }; openFabric(p.fabricId); state.rereadTarget = null; } // 書き込みのあとの自動の読み取り: 「読み直しています…」（V-2 ── B2-1）
    nextAside(); // 同じ本人の残した保存があれば、次を照会する（UI-R2-2）
    renderAll();
  }

  // ---- 入荷登録（AC-U-I-1〜AC-U-I-11） ----
  // その生地の詳細を新しく読めている（世代がある）か。印を一度でも立てた生地は、その詳細の行の番号が 8 を満たすときだけ（§8.6 の 6 (d)）
  function intakeDetailOk(fid) {
    var fs = state.fabricShown;
    return typeof state.fabricEpoch === 'number' && state.fabricId === fid && !!fs && fabricUsable(fid, fs.serial);
  }
  function today() { return L.todayText(Date.now()); }
  function openIntake() {
    if (!canAct() || editLocked() || !intakeAllowed()) return;
    var f = state.fabric;
    // 別の生地の入力が途中なら、破棄してよいか確かめる（AC-U-I-8 ── サインインし直したあとなどに残っていた入力を黙って消さない）
    if (state.intake && state.intake.fabricId !== f.fabricId && state.intake.touched && !window.confirm(intakeName(state.intake) + ' の入荷登録の入力を破棄して、この生地の入荷登録を始めますか？')) return;
    navStart(); // 入荷登録へ移ると決まった（§5.1）
    if (!state.intake || state.intake.fabricId !== f.fabricId) {
      var std = L.stdOf(f);
      state.intake = {
        fabricId: f.fabricId, fabricName: textOf(f.fabricName), fabricCode: textOf(f.fabricCode), color: textOf(f.color), std: std, step: 'head', touched: false, reached: 0, nextHeld: false,
        form: { count: 1, lengths: L.lengthsForCount([], 1, std), receivedDate: today(), supplier: typeof f.defaultSupplier === 'string' ? f.defaultSupplier : '', projectNo: '', note: '',
          ownerKind: 'self', ownerName: '', widthUnits: '', faceSide: '' }, // 既定: 自社・入れない・未選択（基準 AC-RA-U-1）
      };
    }
    // 生地幅の選択肢と上限は、いま出している生地詳細の返事から（開くたびに読み直した値へ ── 基準 AC-RA-R-3・AC-RA-U-2）。上限が無ければ生地幅は入れない（AC-RA-U-7）
    var fd = state.fabricShown && state.fabricShown.d;
    state.intake.ws = L.widthSettingOf(fd && fd.fabric && fd.fabric.fabricId === f.fabricId ? fd : null);
    result('');
    showView('intake');
    renderAll();
  }
  function intakeLocked() { return editLocked() || !state.intake; }
  // 確かめ・確かめの行・送る本文に使う入荷登録の入力: 生地幅の上限が無い間は、生地幅を入れない（""）として扱う。残した値は消さない
  // （上限が戻れば、残した値をその上限で確かめ直す ── tg-rollattrs-build 第1巡 B1-1。基準 AC-RA-U-7）
  function intakeFormOf(it) { return it.ws && it.ws.max !== null ? it.form : Object.assign({}, it.form, { widthUnits: '' }); }
  function intakeChange(fn) {
    var it = state.intake;
    if (!it || intakeLocked()) return;
    fn(it);
    it.touched = true;
    renderIntake();
  }
  function renderIntake() {
    var it = state.intake;
    // 「送っています…」は下の固定の帯にあり段の外なので、入力が無い間・ほかの段・ほかの画面でも毎回決める（今この登録を送っているときだけ ── tg-uilook-build 第1巡 B1-3）
    var p0 = state.pending;
    show('intake-sending', !!it && state.view === 'intake' && it.step === 'confirm' && !!p0 && p0.kind === 'register' && p0.fabricId === it.fabricId && !!p0.inflight);
    if (state.view !== 'intake') return;
    if (!it) {
      // 入力を消した（登録の成功）あと、生地詳細の読み直しが済むまで: 前の段の入力と「送っています…」を残さない（AC-U-I-7・AC-U-I-10）
      show('intake-head', false); show('intake-roll', false); show('intake-confirm', false);
      setText('intake-title', '入荷ロールを追加'); setText('intake-sub', ''); setText('intake-step', ''); show('intake-step', false); // 見出しにも前の生地名・記号を残さない（その生地が確認中になっても ── §8.6 の 4・S4BUI2-R2-2）
      ['intake-to-lengths', 'intake-prev', 'intake-next', 'intake-edit', 'intake-send', 'intake-head-problems', 'intake-nostd'].forEach(function (id) { show(id, false); });
      return;
    }
    var locked = intakeLocked();
    var form = intakeFormOf(it);
    var iname = intakeName(it); // 印の間は名前を出さない（§8.6 の 4）
    setText('intake-title', '入荷ロールを追加'); // E-30
    var icolor = intakeColor(it);
    setText('intake-sub', iname === L.FABRIC_CHECKING_NAME || !icolor ? iname : iname + ' ・ ' + icolor);
    setText('intake-step', it.step === 'head' ? '1／3 本数と情報' : it.step === 'confirm' ? '3／3 確かめ' : '2／3 長さ（' + (it.step + 1) + ' 本目／' + form.count + ' 本）');
    show('intake-step', true);
    // 下の固定の帯（E-34）: 段ごとのボタン。1 段目は左の副ボタンを出さない
    show('intake-to-lengths', it.step === 'head');
    show('intake-prev', typeof it.step === 'number'); show('intake-next', typeof it.step === 'number');
    show('intake-edit', it.step === 'confirm'); show('intake-send', it.step === 'confirm');
    if (it.step !== 'head') show('intake-head-problems', false);
    show('intake-nostd', typeof it.step === 'number' && it.std === null);
    setText('intake-nostd', it.std === null ? '標準の長さが無い生地です。＋で長さを合わせてください' : ''); // E-32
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
      // ロールの属性 3 つ（基準 AC-RA-U-1・AC-RA-U-2）
      $('in-owner-self').checked = form.ownerKind === 'self';
      $('in-owner-other').checked = form.ownerKind === 'other';
      $('in-owner-self').disabled = locked; $('in-owner-other').disabled = locked;
      var on = $('in-owner-name');
      show('in-owner-name', form.ownerKind === 'other');
      if (on.value !== form.ownerName) on.value = form.ownerName;
      on.disabled = locked;
      $('in-face-in').checked = form.faceSide === '内表';
      $('in-face-out').checked = form.faceSide === '外表';
      $('in-face-in').disabled = locked; $('in-face-out').disabled = locked;
      var ws = it.ws || { choices: null, max: null };
      show('in-width-row', ws.max !== null);
      widthControls('in', form.widthUnits, ws, locked, function (fn) { intakeChange(function (x) { x.form.widthUnits = fn(x.form.widthUnits); }); });
      var hp = L.intakeHeadProblems(form, ws.max);
      setText('intake-head-problems', hp.join('\n'));
      show('intake-head-problems', hp.length > 0);
      $('intake-to-lengths').disabled = locked || hp.length > 0; // 内表か外表かを選ぶまで進めない（AC-RA-U-1）
    } else if (typeof it.step === 'number') {
      var i = it.step;
      var len = form.lengths[i];
      var last = i === form.count - 1;
      setText('intake-roll-pos', (i + 1) + ' 本目 / ' + form.count + ' 本');
      setText('intake-len', L.unitsNumber(len)); // 大きい数字（E-32）
      setText('intake-formula', L.intakeLengthText(it.std, len)); // ①（標準の無い生地は空）
      var steps = $('intake-steps');
      clear(steps);
      L.INTAKE_STEPS.forEach(function (st) { // ±10 m を含む 6 つ（E-32）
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
      L.intakeConfirmLines(form, it.std).forEach(function (line) { // 2 列の表（E-33）。項目と値の間の「: 」は見せずに持つ（行の文は今のまま）
        var k = line.indexOf(': ');
        var dt = document.createElement('dt'); dt.textContent = k >= 0 ? line.slice(0, k) : line;
        var sep = document.createElement('span'); sep.className = 'sep'; sep.textContent = k >= 0 ? ': ' : ''; dt.appendChild(sep);
        var dd = document.createElement('dd'); dd.textContent = k >= 0 ? line.slice(k + 2) : '';
        ul.appendChild(dt); ul.appendChild(dd);
      });
      var problems = L.intakeProblems(form, today(), it.ws ? it.ws.max : null);
      if (fabricMarked(it.fabricId)) problems.push('この生地は確認中です。確認が済んでから登録してください'); // §8.6 の 5・6 (d)
      else if (!intakeDetailOk(it.fabricId)) problems.push('生地を読み直してから登録してください'); // 外れても、8 を満たすその生地の詳細が無ければ送れない（§8.6 の 6 (d)）
      setText('intake-problems', problems.join('\n'));
      show('intake-problems', problems.length > 0);
      var p = state.pending;
      $('intake-edit').disabled = locked;
      $('intake-send').disabled = locked || problems.length > 0 || !!state.pending; // 結果を待つ保存がある間は送らない（1 つずつ ── C-2 の 1-1）
      // 「送っています…」（AC-U-I-10）はこの関数の始めで決める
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
    if (!it || intakeLocked() || it.step !== 'confirm' || state.pending || fabricMarked(it.fabricId)) return; // 印の間は送らない（§8.6 の 5）
    if (L.intakeProblems(intakeFormOf(it), today(), it.ws ? it.ws.max : null).length > 0 || !intakeDetailOk(it.fabricId)) return; // まだ送っていない入力は、8 を満たすその生地の詳細があるときだけ送る（§8.6 の 6 (d)）
    var operationId = L.newOperationId(state.fabricEpoch, Date.now(), randomBytes());
    var payload = L.registerPayload(operationId, it.fabricId, intakeFormOf(it));
    state.pending = { kind: 'register', sub: state.sub, operationId: operationId, payload: payload, rollId: null, fabricId: it.fabricId, label: intakeName(it) + ' ' + it.form.count + ' 本', labelStyle: 'name', labelTail: ' ' + it.form.count + ' 本', phase: 'sending', sends: 0, seq: 0, inflight: false, transmitted: false };
    result('');
    sendSave(); // 送る・答えの扱いは残量の保存と同じ（補遺 §2.1）。押した瞬間にボタンを押せない形にして「送っています…」を出す（sendForPending の renderAll）
  }
  // 入荷登録の入力の途中で離れるときの確かめ（AC-U-I-8）
  function leaveIntakeOk() {
    var it = state.intake;
    if (!it || !it.touched) return true;
    if (state.pending && state.pending.kind === 'register' && state.pending.fabricId === it.fabricId) return true; // 送った入力は結果待ち（帯から確かめる）
    if (!window.confirm(L.intakeLeaveText(intakeName(it), it.form.count))) return false; // E-35（F-4）
    state.intake = null;
    return true;
  }

  // 保存の返事に添えたロールの中身（AC-W1-10）。画面に出せる形で、そのロールのもので、世代と組のときだけ
  // このページが読んだそのロールが廃棄・取消か（表示中のロールか、前に読んだ中身 ── 基準 AC-U-DW-5）
  function readRetired(rollId) {
    if (!rollId) return false;
    if (state.roll && state.roll.rollId === rollId) return state.roll.status === 'retired';
    var m = memoGet('roll', rollId);
    return !!m && !!m.data && m.data.status === 'retired';
  }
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
    if (!canAct() || !moveOk('admin')) return Promise.resolve(false);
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
      loadJobs(); // 夜の処理（段 6 の補遺 第1部 §6.3）
    });
  }


  // ---- 段 4: 写真（段 4 の補遺 第1部 第10版 §4・§7・§8・§10 ── 登録・差し替え・削除は現場も、戻しは管理者）----
  var photoCache = {}; // 'photoId:size' → { url }（読めた）／ { text }（読めなかった枠の文）／ { loading: true }
  var photoSlots = {}; // 'photoId:size' → [{ img, span }]（読み終えたら画像・文を入れる先。描き直すたびに作り直す）
  var photoQueue = []; // 読む写真（まとめて頼む ── 1 回に PHOTOS_MAX 枚まで。段 4 の補遺 §8.3a）
  var photoBusy = null; // 送っている写真の読み取り（まとめた要求 1 つまで ── 送った項目の並び）
  var PHOTOS_MAX = 10; // 1 回にまとめる枚数の上限（受け口と同じ ── 2026-12-17 ユーザー、P0 の問い 1 A）
  function photoKey(photoId, size) { return photoId + ':' + size; }
  // 写真の操作の途中（action: 選ぶ写真の行き先 ／ swap: 入れ替えの選択 ／ shrinking: 縮めている 1 回の印 ／ kept: 確定した失敗で残した写真 ── ページの中だけ。S4BUI-R1-9）
  function freshPhoto() { return { action: null, swap: null, shrinking: null, kept: null }; }
  // 待っている写真の読み取りを切り離す（サインインの区切り・写真を出さない画面へ移った ── S4BUI-R1-8）。送っていない分と、その待ちの印を捨てる。
  // 送った分（inflight）は返事を待たない: 区切りでは次の写真をすぐ読めるようにする（古い返事は世代で捨てる）
  function dropPhotoWaits(boundary) {
    photoQueue.forEach(function (q) { var k = photoKey(q.photoId, q.size); if (photoCache[k] && photoCache[k].q === q) delete photoCache[k]; });
    photoQueue = [];
    photoSlots = {};
    if (boundary) photoBusy = null;
  }
  function photoFill(c, img, span) {
    if (c && c.url) { if (img) { img.src = c.url; img.hidden = false; } if (span) span.textContent = ''; return; }
    if (img) img.hidden = true;
    if (span) span.textContent = c && c.text ? c.text : L.PHOTO_TEXT.loading;
  }
  function wantPhoto(fabricId, photoId, size, img, span) {
    var key = photoKey(photoId, size);
    var c = photoCache[key];
    if (c && c.loading && c.q.gen !== state.gen) { delete photoCache[key]; c = undefined; } // 区切りの前の待ちの印は使わない（今の枠の分を読み直す ── S4BUI-R1-8）
    if (c && c.url && !fabricUsable(fabricId, c.serial)) { delete photoCache[key]; c = undefined; } // 8 を満たさない取り出しの画像は使わない（読み直す ── §8.6 の 8）
    photoFill(c, img, span);
    if (!c || c.loading) (photoSlots[key] = photoSlots[key] || []).push({ img: img, span: span });
    if (c) return;
    var q = { fabricId: fabricId, photoId: photoId, size: size, gen: state.gen };
    photoCache[key] = { loading: true, q: q }; // 待ちの印は、どの読み取りのものかを持つ（古い読み取りの片づけで今の印を消さない）
    photoQueue.push(q);
    schedulePump(); // 同じ描き直しで頼んだ写真を、描き終えてからまとめて送る（§8.3a）
  }
  var pumpScheduled = false;
  function schedulePump() { if (pumpScheduled) return; pumpScheduled = true; afterRender(function () { pumpScheduled = false; pumpPhotos(); }); }
  // 生地一覧の写しの枠: 画面の窓と重なったら読む（見えている行だけ ── §8.3a・P0 の問い 2 A）。重なりを測れない端末では、すぐ読む（今のとおり全部の行）
  // 見張りの世代（seenGen）: 一覧を描き直す・本人の区切りで進める。前の世代の枠の知らせは、遅れて届いても使わずに見張りを外す
  // （外したあとに届いた知らせで、もう出していない行の写真を頼まない ── 往復 tg-photospeed 第1巡 PS1-4）。
  // 一覧を離れている間に届いた知らせは使わず、見張りは残す（描き直さずに一覧へ戻ったとき、見えた行をそこで読む）
  var listSeer = null;
  var seenGen = 0;
  function whenSeen(el, f) {
    var IO = window.IntersectionObserver;
    if (typeof IO !== 'function') { f(); return; }
    if (!listSeer) {
      listSeer = new IO(function (entries, obs) {
        entries.forEach(function (e) {
          if (!e.isIntersecting) return;
          var cur = e.target.zcSeenGen === seenGen;
          if (cur && state.view !== 'list') return; // 一覧を離れている: 使わず、見張りは残す
          obs.unobserve(e.target);
          var g = e.target.zcSeen;
          e.target.zcSeen = null;
          if (g && cur) g();
        });
      });
    }
    el.zcSeen = f;
    el.zcSeenGen = seenGen;
    listSeer.observe(el);
  }
  function unseeList() { seenGen++; if (listSeer) listSeer.disconnect(); } // 前の行の見張りを外し、前の世代の知らせを使わない
  // 読めなかった写真の印を捨てる（新しく読めた一覧・生地の描き直しで、もう一度読む）
  function dropPhotoErrors() { Object.keys(photoCache).forEach(function (k) { if (photoCache[k].text) delete photoCache[k]; }); }
  // 読まない写真（前の区切りの分・その生地に印がある・もう出していない枠（描き直した）の分）
  function photoSkip(q) { var key = photoKey(q.photoId, q.size); return q.gen !== state.gen || fabricMarked(q.fabricId) || !(photoSlots[key] && photoSlots[key].length); }
  function pumpPhotos() {
    if (photoBusy || photoQueue.length === 0 || !canAct() || state.navLoading) return; // 画面の読み取りの間は写真を読まない（移りを先に ── 返事のあと renderAll で続ける）
    var batch = [];
    while (photoQueue.length && batch.length < PHOTOS_MAX) {
      var q = photoQueue.shift();
      if (photoSkip(q)) { var k = photoKey(q.photoId, q.size); if (photoCache[k] && photoCache[k].q === q) delete photoCache[k]; continue; }
      batch.push(q);
    }
    if (!batch.length) return;
    photoBusy = batch; // 送っている 1 つ（区切りで外す ── 古い返事は、外されたあとの読み取りを止めない）
    // 受け口は錠の中で読むファイルを写真ごとに決め、錠の外で Drive を同時に読む（§8.3a）。画面の移りの読み取り（navRead）とは別に送る（一覧の移りを止めない）
    callApi(withToken({ kind: 'getPhotos', items: batch.map(function (x) { return { fabricId: x.fabricId, photoId: x.photoId }; }) })).then(function (r) {
      if (photoBusy === batch) photoBusy = null;
      if (!fresh(r)) { // 区切りの前の返事は丸ごと使わない（本人の交代をまたぐと管理者の退避の写真が混じりうる ── §8.3a）: 今の枠（読み直しを待つ）には触れない
        batch.forEach(function (x) { var key = photoKey(x.photoId, x.size); if (photoCache[key] && photoCache[key].q === x) delete photoCache[key]; });
        pumpPhotos(); return;
      }
      var items = codeOf(r) === 'OK' ? L.photosItemsOf(dataOf(r)) : null; // photoId → 項目（返事の形が違えば空）
      batch.forEach(function (x) { photoDone(x, r, items); });
      pumpPhotos();
    });
  }
  // 1 枚の写真の答えを枠に入れる（使ってよいかは写真ごと・生地ごと ── §8.3a・§8.6 の 5・8）
  function photoDone(q, r, items) {
    var key = photoKey(q.photoId, q.size);
    if (!fabricUsable(q.fabricId, r.serial)) { // 待つ間に印が立った（外れていても、印より前に送った取り出し）: 画像を出さない（§8.6 の 5・8）
      if (photoCache[key] && photoCache[key].q === q) delete photoCache[key];
      var sl = photoSlots[key];
      if (sl && sl.length && !fabricMarked(q.fabricId) && q.gen === state.gen && !photoCache[key]) { var q2 = { fabricId: q.fabricId, photoId: q.photoId, size: q.size, gen: q.gen }; photoCache[key] = { loading: true, q: q2 }; photoQueue.push(q2); } // 外れたあとに描いた枠が待っている: 今の参照の分を改めて取り出す（S4BUI3-R1-4）
      else delete photoSlots[key];
      return;
    }
    var code = codeOf(r);
    var c;
    if (code !== 'OK') c = { text: L.photoReadText(r.transport, code) }; // 要求ごとの答え・届かない: 頼んだ全部の枠に同じ文
    else {
      var it = items && Object.prototype.hasOwnProperty.call(items, q.photoId) ? items[q.photoId] : null;
      if (it && it.fabricId === q.fabricId && it.code === 'OK' && L.photoDataValid(it, q.photoId, q.size)) c = { url: 'data:image/jpeg;base64,' + it.data, serial: r.serial };
      else c = { text: it && it.fabricId === q.fabricId && typeof it.code === 'string' && it.code !== 'OK' ? L.photoReadText('response', it.code) : L.PHOTO_TEXT.unavailable }; // 項目が欠けた・形が違う: 読めない
    }
    photoCache[key] = c;
    (photoSlots[key] || []).forEach(function (s2) { photoFill(c, s2.img, s2.span); });
    delete photoSlots[key];
  }
  function photoStale() { return !!state.fabricId && state.fabricStale[state.fabricId] === true; } // 書き込みのあとの読み直しができていない生地（S4BUI-R2-8）
  function photoLocked() { return editLocked() || !!state.pending || busySaving() || !!state.photo.shrinking || photoStale(); } // 縮めている間も 1 回の操作の途中（S4BUI-R1-9）
  function photoActive(f) { return !!f && f.fabricId === state.fabricId && f.active === true && f.fabricChecking !== true && !fabricMarked(f.fabricId) && typeof state.fabricEpoch === 'number'; }
  function isAdminNow() { return !!state.user && state.user.role === 'admin' && state.adminAllowed; }
  function actButton(label, act, fn, lock) {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.disabled = lock; b.setAttribute('data-act', act);
    b.addEventListener('click', fn);
    return b;
  }
  // 生地詳細の写真の欄（§8.2）: 表示中の枠（slot の順）・追加・差し替え・削除・入れ替えの選択・退避の写真（管理者）
  function renderPhotos() {
    var f = state.fabric;
    var ul = $('fabric-photos');
    clear(ul);
    photoSlots = {};
    renderFabricHeadThumb(f); // 届け先を作り直したので、見出しの写しの届け先も作り直す（読んでいる途中の見出しが空のまま残らない ── 往復 tg-photospeed 第1巡 PS1-2）
    renderPhotoNote();
    var photos = f && f.fabricChecking !== true ? L.photosOf(f) : null;
    var active = photoActive(f);
    var lock = photoLocked();
    (photos || []).forEach(function (p) {
      var li = document.createElement('li');
      var img = document.createElement('img'); img.alt = '生地の写真（枠 ' + p.slot + '）'; img.hidden = true; img.style.maxWidth = '160px';
      var span = document.createElement('span');
      li.appendChild(img); li.appendChild(span);
      if (active) {
        li.appendChild(actButton('差し替え', 'replace', function () { pickPhotoFor({ mode: 'replace', fabricId: f.fabricId, photoId: p.photoId }); }, lock));
        li.appendChild(actButton('削除', 'delete', function () { deletePhotoPressed(p); }, lock));
      }
      ul.appendChild(li);
      wantPhoto(f.fabricId, p.photoId, 'thumb', img, span);
    });
    show('photo-add', !!photos && photos.length < 3 && active);
    var sw = state.photo.swap;
    var swOn = !!sw && !!f && sw.fabricId === f.fabricId && !!photos && active;
    show('photo-swap', swOn);
    var sl = $('photo-swap-list');
    clear(sl);
    if (swOn) photos.forEach(function (p) { sl.appendChild(actButton('この写真（枠 ' + p.slot + '）と入れ替える', 'swap', function () { sendPhoto('restorePhoto', { photoId: sw.photoId, swapPhotoId: p.photoId }); }, lock)); });
    var retired = isAdminNow() && f && f.fabricChecking !== true && Array.isArray(f.retiredPhotos) ? f.retiredPhotos : null;
    show('photo-retired-box', !!retired);
    var rl = $('photo-retired');
    clear(rl);
    (retired || []).forEach(function (p) {
      if (!p || typeof p.photoId !== 'string') return;
      var li = document.createElement('li');
      var img = document.createElement('img'); img.alt = '退避の写真'; img.hidden = true; img.style.maxWidth = '120px';
      var span = document.createElement('span');
      var t = document.createElement('div'); t.textContent = L.retiredLine(p);
      li.appendChild(img); li.appendChild(span); li.appendChild(t);
      if (p.expired !== true && active) li.appendChild(actButton('戻す', 'restore', function () { restorePhotoPressed(p, photos || []); }, lock));
      rl.appendChild(li);
      wantPhoto(f.fabricId, p.photoId, 'thumb', img, span);
    });
    renderPhotoButtons();
  }
  // 押せる・押せないだけを今の状態に合わせ直す（描き直さない ── 画像を読み直さない）
  function renderPhotoNote() {
    var f = state.fabric;
    // 読み直しの最中は失敗の文を出さない（「読み直しています…」は読み込みの欄に出す ── V-2・B1-5）。読めないまま終わったときだけ出す
    // 読み直しの最中か、読み取り（先の読み取りの先は問わない ── ロールでも）のあとに、出している生地を読み直す予定（B2-1・B3-1）。別の生地の案内は抑えない
    var rereadingNow = state.navLoading && ((state.rereadNav === state.nav && state.navTarget === 'getFabric:' + state.fabricId) ||
      (!!state.afterNav && (!state.afterNav.fabricId || state.afterNav.fabricId === state.fabricId))); // 予約は、いまの読み取りが終われば番号によらず runAfterNav が実行する: 表示も同じ条件で見る（B4-1）
    var note = f && f.fabricChecking !== true && !fabricMarked(f.fabricId) ? [L.photoNoteText(f), photoStale() && !rereadingNow ? '写真の保存のあとの読み直しができていません。生地を開き直してください' : ''].filter(function (x) { return x; }).join('\n') : '';
    setText('photo-note', note);
    show('photo-note', !!note);
  }
  function renderPhotoButtons() {
    renderPhotoNote(); // 書き込みのあとの読み直しが通らなかった案内も、描き直さずに出す（S4BUI-R3-6）
    var lock = photoLocked();
    $('photo-add').disabled = lock;
    var kept = state.photo.kept, f = state.fabric;
    show('photo-retry', !!kept && !!f && kept.fabricId === f.fabricId && photoActive(f)); // 確定した失敗で残した写真を送り直す（新しい操作 ID ── S4BUI-R1-9）
    $('photo-retry').disabled = lock;
    // 本物の画面の children は配列でない（HTMLCollection）ので Array.prototype.forEach.call で回す
    var set = function (el) { Array.prototype.forEach.call(el.children || [], function (c) { if (c.getAttribute && c.getAttribute('data-act')) c.disabled = lock; else set(c); }); };
    ['fabric-photos', 'photo-retired', 'photo-swap-list'].forEach(function (id) { set($(id)); });
  }
  function pickPhotoFor(action) {
    if (photoLocked() || !photoActive(state.fabric)) return;
    state.photo.action = action;
    state.photo.swap = null;
    var inp = $('photo-file'); // 残した写真は、別の写真が実際に決まったときに外す（選ぶのを取り消したら残す ── S4BUI-R2-5）
    if (typeof inp.click === 'function') inp.click(); // 写真を選ぶ（撮る）画面を開く。選んだら change で送る
  }
  function photoPicked() {
    var inp = $('photo-file');
    var file = inp.files && inp.files[0] ? inp.files[0] : null;
    var act = state.photo.action;
    state.photo.action = null;
    try { inp.value = ''; } catch (e) { /* 消せなくても次の選択で替わる */ }
    if (!file || !act || act.fabricId !== state.fabricId || photoLocked()) return;
    state.photo.kept = null; // 別の写真が決まった: 残した写真は使わない
    var shrink = typeof window.ZcShrinkPhoto === 'function' ? window.ZcShrinkPhoto : shrinkPhoto;
    var gen = state.gen;
    var bad = L.saveOutcome('response', 'BAD_IMAGE', null, 'photoAdd').text;
    var token = { fabricId: act.fabricId }; // 縮めも 1 回の操作（重ねない。離れる・本人が替わる・区切りで無効 ── S4BUI-R1-9）
    state.photo.shrinking = token;
    msg('写真を縮めています…');
    renderAll();
    var live = function () { return gen === state.gen && state.photo.shrinking === token && state.view === 'fabric' && state.fabricId === token.fabricId; };
    shrink(file).then(function (o) {
      if (!live()) return; // 無効になった縮め: 今の画面の文にも触れない
      state.photo.shrinking = null;
      msg('');
      if (!o || typeof o.image !== 'string' || typeof o.thumb !== 'string') { resultBad('op', bad); renderAll(); return; }
      if (photoLocked() || !photoActive(state.fabric)) { resultBad('op', '写真を送れませんでした（ほかの操作の途中です）。もう一度写真を選んでください'); renderAll(); return; } // 黙って捨てない
      sendPhoto(act.mode === 'add' ? 'addPhoto' : 'replacePhoto', { photoId: act.photoId, image: o.image, thumb: o.thumb });
    }, function () {
      if (!live()) return;
      state.photo.shrinking = null;
      msg('');
      resultBad('op', bad); renderAll();
    });
  }
  function deletePhotoPressed(p) {
    if (photoLocked()) return;
    if (!window.confirm('この写真を削除します。期限内は管理者が戻せます。削除しますか？')) return; // 日数は設定で変わるので約束しない（S4BUI-R1-11）
    sendPhoto('deletePhoto', { photoId: p.photoId });
  }
  function restorePhotoPressed(p, photos) {
    if (photoLocked() || !isAdminNow()) return; // 戻しは管理者だけ: 送る直前にも確かめる（S4BUI-R3-2）
    if (photos.length >= 3) { state.photo.swap = { fabricId: state.fabricId, photoId: p.photoId }; renderPhotos(); return; } // 表示中が 3 枚: 入れ替える写真を選ぶ（§4.4）
    sendPhoto('restorePhoto', { photoId: p.photoId });
  }
  var PHOTO_KIND = { addPhoto: 'photoAdd', replacePhoto: 'photoReplace', deletePhoto: 'photoDelete', restorePhoto: 'photoRestore' };
  function sendPhoto(kind, o) {
    var f = state.fabric;
    if (photoLocked() || !photoActive(f) || (kind === 'restorePhoto' && !isAdminNow())) return;
    var operationId = L.newOperationId(state.fabricEpoch, Date.now(), randomBytes());
    state.photo = freshPhoto();
    // 本文（画像を含む）はページを開いている間だけ持つ（端末に残すのは操作 ID・種類・生地 ID ── §7）
    state.pending = { kind: PHOTO_KIND[kind], sub: state.sub, operationId: operationId, payload: L.photoPayload(kind, operationId, f.fabricId, o), rollId: null, flagId: null, fabricId: f.fabricId, photoId: o.photoId || null, swapPhotoId: o.swapPhotoId || null, label: L.fabricTitle(f), labelStyle: 'title', labelTail: '', phase: 'sending', sends: 0, seq: 0, inflight: false, transmitted: false };
    result('');
    sendSave();
  }
  // 端末で縮める（長辺 1600px・2,000,000 バイト以内 ／ 小さい写し 長辺 320px・200,000 バイト以内 ── C1 の M-1 の作りと同じ）。返す: Promise<{ image, thumb }>（base64）
  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { var t = String(fr.result); var i = t.indexOf(','); resolve(i >= 0 ? t.slice(i + 1) : ''); };
      fr.onerror = function () { reject(new Error('read')); };
      fr.readAsDataURL(blob);
    });
  }
  function shrinkPhoto(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        shrinkTo(img, PHOTO_LONG, PHOTO_LIMIT, function (blob) {
          if (!blob || blob.size > PHOTO_LIMIT) { URL.revokeObjectURL(url); reject(new Error('full')); return; }
          shrinkTo(img, PHOTO_THUMB_LONG, PHOTO_THUMB_LIMIT, function (thumb) {
            URL.revokeObjectURL(url);
            if (!thumb || thumb.size > PHOTO_THUMB_LIMIT) { reject(new Error('thumb')); return; }
            Promise.all([blobToBase64(blob), blobToBase64(thumb)]).then(function (x) { resolve({ image: x[0], thumb: x[1] }); }, reject);
          });
        });
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('decode')); };
      img.src = url;
    });
  }

  // ---- 段 4: 生地マスタ（管理者 ── 段 4 の補遺 第1部 §3・§8.1・§8.5・§10・T-31）----
  function masterLocked() { return editLocked() || !!state.pending || busySaving() || !state.adminAllowed; } // 管理者の操作を拒まれたら、入力は残して送れなくする（S4BUI-R1-10）
  function openMaster() {
    if (!canAct() || !moveOk('master')) return Promise.resolve(false);
    return readMaster();
  }
  function readMaster() {
    if (!canAct()) return Promise.resolve(false);
    if (!state.adminAllowed) { msg(L.TEXT.forbidden); renderAll(); return Promise.resolve(false); } // 管理者の操作を拒まれたあとは、管理者の読み取りを送らない（S4BUI-R2-4）
    var w = state.s4Write;
    return navRead({ kind: 'listFabrics', includeInactive: true }, function (r) {
      if (!state.adminAllowed) { msg(L.TEXT.forbidden); return false; } // 導線の許しが無ければ開かない（管理者の一覧と同じ ── C2-R20）
      var d = dataOf(r);
      if (!L.listDataComplete(d)) { readFailed(L.readOutcome('unexpected')); return false; }
      var m = state.master;
      m.items = d.fabrics;
      m.itemsSerial = r.serial; // 行を読んだ要求の番号（§8.6 の 8）
      m.types = Array.isArray(d.fabricTypes) && d.fabricTypes.length > 0 && d.fabricTypes.every(function (t) { return !!t && typeof t.name === 'string' && t.name !== '' && typeof t.letter === 'string'; }) ? d.fabricTypes : null;
      m.typesUnavailable = !m.types; // 読めない・不備: 登録は種類を選べず保存しない（§8.1）
      m.epoch = typeof r.reply.epoch === 'number' ? r.reply.epoch : undefined; // 登録・廃止・取り消しの操作 ID はこの世代で作る
      if (w === state.s4Write) m.stale = false; // 書き込みのあとに送った読み取り: 新しい値（S4BUI-R2-8）
      if (m.form && m.form.mode === 'register') syncRegisterTypes();
      showView('master');
      renderMaster();
    });
  }
  // ---- 生地の確認中の印（補遺 §8.6）。正はこの印だけで、控え・行・入力は出すときと操作するときに印を見る ----
  function fabricMarked(id) { return typeof id === 'string' && Object.prototype.hasOwnProperty.call(state.fabricMarks, id); }
  var FABRIC_HIDE = ['fabricCode', 'makerItemNo', 'fabricType', 'fabricName', 'active', 'color', 'standardLengthUnits', 'defaultSupplier', 'version', 'note',
    'photos', 'retiredPhotos', 'photoThumbId', 'photosChecking', 'photosUnavailable', 'photosInvalid']; // 受け口の hideFabricFields_ の欄と写真の欄（§8.6 の 4）
  // 最後に印を立てた時点の番号（一度も立てていなければ null ── §8.6 の 2）
  function lastMarkAt(id) { return typeof id === 'string' && Object.prototype.hasOwnProperty.call(state.markAt, id) ? state.markAt[id] : null; }
  // 行の生地の欄を出す・操作に使ってよいか（§8.6 の 8）: 今の印が無く、行を読んだ要求の番号が最後に印を立てた時点より後
  function fabricUsable(id, serial) {
    if (fabricMarked(id)) return false;
    var at = lastMarkAt(id);
    return at === null || (typeof serial === 'number' && serial > at);
  }
  // 8 を満たさない行・詳細を、確認中の形にして返す（数・削除待ちは保つ ── 数は 9）。満たす行はそのまま
  function maskFabric(f, serial) {
    if (!f || f.fabricChecking === true || fabricUsable(f.fabricId, serial)) return f;
    var o = {};
    Object.keys(f).forEach(function (k) { if (FABRIC_HIDE.indexOf(k) < 0) o[k] = f[k]; });
    o.fabricChecking = true;
    return o;
  }
  // ロールの中の生地の欄だけを隠す（受け口の rollDetail_ と同じ 5 欄 ── カラーは段 5 で足した。ロールの更新番号・備考などは生地の欄と同じ名前でもロールの値なので残す ── §8.6 の 4）
  var ROLL_FABRIC_HIDE = ['fabricName', 'fabricCode', 'makerItemNo', 'fabricType', 'color'];
  // 保存の要求（serial）より後に送った読み取りで読んだそのロール: 表示と控えのうち番号の大きい方 { roll, serial }。無ければ null
  function laterRollRead(rollId, serial) {
    if (typeof serial !== 'number') return null;
    var best = null;
    if (state.roll && state.roll.rollId === rollId && typeof state.rollSerial === 'number' && state.rollSerial > serial) best = { roll: state.roll, serial: state.rollSerial };
    var m = memoGet('roll', rollId);
    if (m && m.data && typeof m.serial === 'number' && m.serial > serial && (!best || m.serial > best.serial)) best = { roll: m.data, serial: m.serial };
    return best;
  }
  // ロールの値は from、生地の欄（5 欄と確認中の印）は keep から取ったロール（後に送った読み取りの生地の欄を、前に送った要求の返事で戻さない ── §8.6 の 8）
  function keepRollFabric(from, keep) {
    var o = {};
    Object.keys(from).forEach(function (k) { if (ROLL_FABRIC_HIDE.indexOf(k) < 0 && k !== 'fabricChecking') o[k] = from[k]; });
    ROLL_FABRIC_HIDE.concat(['fabricChecking']).forEach(function (k) { if (keep && keep[k] !== undefined) o[k] = keep[k]; });
    return o;
  }
  function maskRoll(r, serial) {
    if (!r || r.fabricChecking === true || fabricUsable(r.fabricId, serial)) return r;
    var o = {};
    Object.keys(r).forEach(function (k) { if (ROLL_FABRIC_HIDE.indexOf(k) < 0) o[k] = r[k]; });
    o.fabricChecking = true;
    return o;
  }
  // 保存の帯・残した保存・知らせに出す名前（生地名を含む）。印の生地なら「確認中の生地」（§8.6 の 6 (e)。出すときに印を見る）
  function nonEmpty(v) { return typeof v === 'string' && v !== ''; }
  function fabricComplete(f) { return !!f && f.fabricChecking !== true && nonEmpty(f.fabricName) && nonEmpty(f.fabricCode); } // 印を外せる正しい形（§8.6 の 3）
  // このページが読んだその生地の名前（印の無いとき）。style: 'name'（生地名）・'title'（生地名（記号））。分からなければ null（§8.6 の 6 (d)(e)）
  function knownFabricName(fid, style) {
    if (!nonEmpty(fid) || fabricMarked(fid)) return null;
    var kn = state.fabricNames[fid]; // いちばん新しく送った読み取りの返事が持つ名前（seeFabrics が入れる）
    if (style === 'color') { if (kn && typeof kn.color === 'string' && typeof kn.colorSerial === 'number' && fabricUsable(fid, kn.colorSerial)) return kn.color; }
    else if (kn && fabricUsable(fid, kn.serial)) return style === 'title' ? kn.title : kn.name;
    if (lastMarkAt(fid) !== null) return null; // 印を一度でも立てた生地は、8 を満たす名前だけ（番号を持たない名前は使わない ── §8.6 の 8）
    var c = [];
    if (state.fabricShown && state.fabricShown.d && state.fabricShown.d.fabric) c.push(state.fabricShown.d.fabric);
    if (state.roll) c.push(state.roll);
    var mf = state.memo.fabric[fid];
    if (mf && mf.data && mf.data.fabric) c.push(mf.data.fabric);
    Object.keys(state.memo.roll || {}).forEach(function (k) { var e = state.memo.roll[k]; if (e && e.data) c.push(e.data); }); // 保存の返事に添えたロールも
    if (state.memo.list && Array.isArray(state.memo.list.data)) c = c.concat(state.memo.list.data);
    if (state.listShown) c = c.concat(state.listShown.fabrics);
    if (Array.isArray(state.master.items)) c = c.concat(state.master.items);
    for (var i = 0; i < c.length; i++) { var f = c[i]; if (f && f.fabricId === fid && fabricComplete(f) && (style !== 'color' || typeof f.color === 'string')) return style === 'title' ? L.fabricTitle(f) : style === 'color' ? f.color : f.fabricName; } // カラーはカラーを持つ中身から（ロールは持たない）
    return null;
  }
  // 帯・結果・入荷登録に添える生地名（§8.6 の 6 (d)(e)）: 印の間は「確認中の生地」。外れたら 8 を満たす名前（いちばん後に送った要求のもの）。
  // 印を一度でも立てた生地で 8 を満たす名前がまだ無ければ「確認中の生地」のまま（fallback の名前は番号を持たないので使わない）
  function nameFor(fid, style, fallback) {
    if (fabricMarked(fid)) return L.FABRIC_CHECKING_NAME;
    var nm = knownFabricName(fid, style);
    if (nm) return nm;
    return lastMarkAt(fid) !== null ? L.FABRIC_CHECKING_NAME : fallback;
  }
  function intakeName(it) { return nameFor(it.fabricId, 'name', it.fabricName); }
  // 入荷登録の見出しに添えるカラー（E-30）: 生地名と同じ出し元から。印の間と、印のあとに使える中身がまだ無いときは出さない（入力を始めたときの値を使い続けない ── tg-uilook-build 第1巡 B1-2）
  function intakeColor(it) {
    if (fabricMarked(it.fabricId)) return '';
    var c = knownFabricName(it.fabricId, 'color');
    if (c !== null) return c;
    return lastMarkAt(it.fabricId) !== null ? '' : textOf(it.color);
  }
  // 印の間は送らない、生地を対象にする保存（送り直しを含む ── §8.6 の 5）
  function pendingHeld(p) { return !!p && nonEmpty(p.fabricId) && (p.kind === 'register' || (L.isS4Kind(p.kind) && p.kind !== 'fabricRegister')) && fabricMarked(p.fabricId); }
  // このページが読んだそのロールのロール番号（ロールの値なので、生地の印によらず使える）
  function rollLabelOf(rollId) {
    if (!rollId) return null;
    if (state.roll && state.roll.rollId === rollId && nonEmpty(state.roll.rollLabel)) return state.roll.rollLabel;
    var m = memoGet('roll', rollId);
    if (m && m.data && nonEmpty(m.data.rollLabel)) return m.data.rollLabel;
    return state.rollLinks[rollId] ? state.rollLinks[rollId].rollLabel : null; // 控えを捨てた・別のロールを出している（S4BUI3-R2-2）
  }
  function pendLabel(p) {
    if (!p || !p.label) return p ? p.label : null;
    if (p.kind === 'resolve' && p.flagRow) return L.flagLines(flagView(p.flagRow))[0]; // 確認済みにする保存: 送った行の読んだ番号で、一覧と同じく伏せる（§8.6 の 8）
    var fid0 = p.fabricId || p.labelFabricId || null;
    if (fid0 && p.labelStyle) { // 名前と残り（ロール番号・本数）を分けて持つ保存: 名前だけを替える
      var nm = nameFor(fid0, p.labelStyle, null);
      if (nm) return nm + (p.labelTail || '');
      return p.label;
    }
    // 端末から戻した保存（名前と残りを分けて持たない。端末に残す欄は変えない ── AC-U-W-15）: 種類と、このページが読んだ生地・ロールから組み立てる（§8.6 の 6 (e)・8）
    var fid = p.fabricId || p.labelFabricId || (p.rollId ? labelFabricOfRoll(p.rollId) : null); // ロールの保存は生地 ID を持たない: このページが読んだそのロールの生地で見る
    if (!fid) return p.label;
    var tail = '';
    if (p.rollId) {
      var rl = rollLabelOf(p.rollId);
      if (rl === null) return fabricMarked(fid) || lastMarkAt(fid) !== null ? L.FABRIC_CHECKING_NAME : p.label; // ロール番号も分からない: そのロールを読むまで（6 (e) の ★）
      tail = ' ' + rl;
    }
    var nm = nameFor(fid, p.rollId ? 'name' : 'title', null);
    return nm ? nm + tail : p.label; // 印を一度も立てていない生地で名前を読んでいなければ、端末の名前のまま
  }
  // 読み取りの返事（今の区切りの OK）から生地を取り出して、印を立てる・外す。使わずに捨てる返事（古い・画面が替わった）も通す
  function seeReply(body, r) {
    if (!fresh(r) || codeOf(r) !== 'OK') return false;
    var d = dataOf(r) || {};
    if (body.kind === 'listFabrics' || body.kind === 'signin') seeJobsNotice(d, r.serial);
    if (body.kind === 'listFabrics' || body.kind === 'signin') return seeFabrics(Array.isArray(d.fabrics) ? d.fabrics : [], r.serial, true);
    if (LABEL_READS.indexOf(body.kind) >= 0) { // 照合・番号で引く: ロールが返ったときは getRoll と同じに扱う（段 5 の補遺 §6.1）
      if (body.kind === 'listLabelRolls' || d.match !== 'roll' || !d.roll || (body.kind === 'findRollByLabel' && d.roll.rollLabel !== body.rollLabel)) return false;
      body = { kind: 'getRoll', rollId: body.kind === 'lookupQr' ? body.rollId : d.roll.rollId };
    }
    var linked = false; // このページが読んだロールの結び付き（画面に効かせない返事でも ── S4BUI3-R2-3）
    if (body.kind === 'getRoll' && d.roll && L.rollIdentified(d.roll, body.rollId) && linkRoll(d.roll, body.rollId)) linked = true; // 画面がそのロールの返事として見分けられる形だけ（navRead の ident と同じ）
    // 生地の詳細の明細の行: 形のそろった詳細なら、その生地とロール番号を結ぶ（帯・結果・知らせの名前のためだけ。書き込みのあとに読み直す先 ── fabricOfRoll ── には使わない ── S4BUI3-R3-1）
    if (body.kind === 'getFabric' && L.fabricDataComplete(d, body.fabricId)) d.rolls.forEach(function (x) { if (linkRoll({ rollId: x.rollId, fabricId: body.fabricId, rollLabel: x.rollLabel }, x.rollId)) linked = true; });
    var out = false;
    if (body.kind === 'getFabric') out = seeFabrics(d.fabric && d.fabric.fabricId === body.fabricId ? [d.fabric] : [], r.serial, true);
    if (body.kind === 'getRoll') out = seeFabrics(d.roll && d.roll.rollId === body.rollId ? [d.roll] : [], r.serial);
    if (linked) renderAll(); // 結んだ: 帯・結果・知らせの名前をその場で組み立て直す
    if (body.kind === 'getFabric' || body.kind === 'getRoll') return out;
    return false;
  }
  // 読み取りの返事の生地（一覧の行・詳細・ロール）を見て、印を立てる・外す（§8.6 の 2・3）。数を持つ返事（一覧・詳細）は 9 の数も入れる。
  // serial: その返事の要求の番号。counted: 数を持つ返事か（ロールは推さない）
  function seeFabrics(list, serial, counted) {
    var raised = [];
    var cleared = false;
    var recount = false;
    var bumped = false; // 印のある生地で、印の番号を上げた（§8.6 の 2）
    var renamed = false; // 読んだ名前が替わった（帯・結果の名前 ── §8.6 の 6 (e)）
    (list || []).forEach(function (f) {
      if (!f || typeof f.fabricId !== 'string' || f.fabricId === '') return;
      var id = f.fabricId;
      if (counted && typeof serial === 'number' && L.listDataComplete({ fabrics: [f] })) { var c = state.counts[id]; if (!c || serial > c.serial) { state.counts[id] = { serial: serial, vals: countVals(f) }; recount = true; } } // いちばん後に送った要求の数（届いた順では決めない ── 9）。集計の形が欠けた返事の数は入れない
      if (f.fabricChecking === true) { if (!fabricMarked(id) && raised.indexOf(id) < 0) raised.push(id); else if (state.markAt[id] !== reqSerial) bumped = true; state.fabricMarks[id] = reqSerial; state.markAt[id] = reqSerial; } // 立てた時点でいちばん新しく振った番号（既に印があれば上げる）
      else if (fabricMarked(id) && typeof serial === 'number' && serial > state.fabricMarks[id] && fabricComplete(f)) { delete state.fabricMarks[id]; cleared = true; } // 印のあとに送った読み取りだけが外す
      if (f.fabricChecking !== true && fabricComplete(f) && typeof serial === 'number') { var kn = state.fabricNames[id]; if (!kn || serial >= kn.serial) { var hasColor = typeof f.color === 'string'; if (!kn || kn.name !== f.fabricName || kn.title !== L.fabricTitle(f) || (hasColor && kn.color !== f.color)) renamed = true; state.fabricNames[id] = { name: f.fabricName, title: L.fabricTitle(f), color: hasColor ? f.color : (kn ? kn.color : null), colorSerial: hasColor ? serial : (kn ? kn.colorSerial : null), serial: serial }; } } // カラーを持たない返事（ロール）は前のカラーを残す（カラーはそれを持った返事の番号で使えるかを決める） // 読んだ名前（後に送った要求の返事を残す。使えるかは 8 で決める）
    });
    raised.forEach(function (id) { fabricMarkRaised(id); });
    // 外れた・印の番号を上げた・新しい数・新しい名前: 出しているどの画面も、その場で 8・9 のとおり描き直す（一覧・生地詳細・生地マスタ・ロール・要確認の印の一覧と見出し・帯・結果の文。
    // 画面に効かせずに捨てる返事で変わったときも。行は 8 で決めるので、外れても前の行は戻らない ── §8.6 の 6 (c)(e)）
    if (raised.length === 0 && (cleared || bumped || recount || renamed)) { redrawShown(); renderAll(); }
    return raised.length > 0;
  }
  // 数（§8.6 の 9）: 受け口の集計の欄の全部（入荷登録の確認中・不整合で空の数も、その返事のとおり）
  var COUNT_KEYS = ['checking', 'conflict', 'totalUnits', 'count', 'inUse', 'unused', 'deleteWaitCount'];
  function countVals(f) { var v = {}; COUNT_KEYS.forEach(function (k) { if (f[k] !== undefined) v[k] = f[k]; }); return v; }
  function withVals(f, vals) { var o = {}; Object.keys(f).forEach(function (k) { if (COUNT_KEYS.indexOf(k) < 0) o[k] = f[k]; }); Object.keys(vals).forEach(function (k) { o[k] = vals[k]; }); return o; }
  // 一覧・生地マスタの行の数: 数を持つ返事のうち、いちばん後に送った要求の返事のもの（行が古くても、確認中の行でも ── 9）
  function withCounts(f) { var c = f && state.counts[f.fabricId]; return c ? withVals(f, c.vals) : f; }
  // 生地詳細の合計（9 の例外）: ① いちばん後の数が伏せるなら（入荷登録の確認中・不整合）、その返事の数で伏せる ② 見せてよければ明細と同じ組の数
  // ③ 組の数が伏せていれば伏せたまま（新しい一覧の数を古い明細に付けない）。組み直した控えの数は、もとの組の印を引き継ぐ（組み直すのは伏せていない組だけ）
  function detailCounts(f) { var c = f && state.counts[f.fabricId]; return c && c.vals.checking ? withVals(f, c.vals) : f; }
  // 出している生地詳細の行が 8 を満たすか（生地の履歴を読む ── §8.6 の 5・8）
  function shownFabricUsable() { var fs = state.fabricShown; return !!state.fabricId && !!fs && !!fs.d && !!fs.d.fabric && fs.d.fabric.fabricId === state.fabricId && fabricUsable(state.fabricId, fs.serial); }
  // 出している（出す）生地詳細の生地: 8 を満たさなければ確認中として、合計は 9 の例外で
  function shownFabricOf(sh) { return sh && sh.d && sh.d.fabric ? detailCounts(maskFabric(sh.d.fabric, sh.serial)) : null; }
  // 出している一覧・生地詳細を、今の印・数で描き直す（§8.6 の 6 (c)。控えと行は書き換えない ── 8）。ロール・生地マスタ・要確認の印の一覧は renderAll が描く
  function redrawShown() {
    var mark = state.cacheMark; // 同じ中身の描き直し: 前に読んだ中身の印は保つ（showView が外すので付け直す）
    var ls = state.listShown;
    if (state.view === 'list' && ls) { renderList(ls.fabrics, true, ls.at, ls.serial); if (mark) setCacheMark(mark); }
    var fs = state.fabricShown;
    if (fs && fs.d && fs.d.fabric && state.fabricId === fs.d.fabric.fabricId) {
      if (state.view === 'fabric') { renderFabric(state.fabricId, fs.d, fs.at, fs.serial); if (mark) setCacheMark(mark); }
      else state.fabric = shownFabricOf(fs);
    }
  }
  var CHECKING_CLOSED = 'この生地は確認中になったため、直す入力を閉じました。下書きは残していません。確認が済んでから直してください';
  var CHECKING_CLOSED_SENT = '。送った変更の結果は、画面の帯で確かめられます'; // 保存を送って結果を待っているときだけ添える（送った本文は帯が保つ ── §8.6 の 6 (a)）
  function clearMasterInputs() { Object.keys(MF_INPUTS).forEach(function (k) { $(MF_INPUTS[k]).value = ''; }); }
  // 印を立てたときにすること（§8.6 の 6）
  // (f) 控え（一覧・生地マスタの一覧・詳細やロールの控え）の行は書き換えも消しもしない。出すとき・操作するときに 8・9 で決める
  function fabricMarkRaised(id) {
    var m = state.master;
    if (m.editWait && m.editWait.fabricId === id) { m.editWait = null; resultAs('op', 'この生地は確認中になったため、直す入力を開きませんでした。確認が済んでから直してください'); } // (b)
    var fm = m.form;
    if (fm && fm.mode === 'edit' && fm.fabricId === id) { // (a) 結果を待っていても閉じ、入力欄と下書きを捨てる（送った保存の本文は帯が保つ ── 照会と送り直しは 5）
      var sent = !!state.pending && state.pending.kind === 'fabricEdit' && state.pending.fabricId === id;
      m.form = null; m.codeSeq += 1; clearMasterInputs(); resultAs('op', CHECKING_CLOSED + (sent ? CHECKING_CLOSED_SENT : ''));
    }
    // (e) 帯・残した保存の名前は、出すときに印を見る（pendLabel。前の本人から戻した保存は labelFabricId、端末から戻した保存はこのページが読んだそのロールの生地で見る）
    var hk = state.hist.target || state.histShown;
    if (hk === 'fabric:' + id) clearHistory(); // 生地の履歴を出さない（§8.6 の 4）
    // (g) その生地の写真の途中（選び・入れ替え・縮めている途中・残した写真）だけを捨てる。外れたら本人が選び直す
    var ph = state.photo;
    if (ph.action && (ph.action.fabricId === id || (!ph.action.fabricId && state.fabricId === id))) ph.action = null;
    if (ph.swap && ph.swap.fabricId === id) ph.swap = null;
    if (ph.kept && ph.kept.fabricId === id) ph.kept = null;
    if (ph.shrinking && ph.shrinking.fabricId === id) { ph.shrinking = null; msg(''); } // 縮めの文も消す（縮め終えても送らない）
    // (c) 出している画面がその生地を出していれば、その場で 8・9 のとおり描き直す（生地マスタ・ロール・要確認の印の一覧は renderAll）
    redrawShown();
    var ls = state.listShown; // 隠れている一覧の画面の行は残さない（戻って読み直せなかったとき、前に描いた行を出さない。控えは消さない ── 戻ると控えを 8 で出す）
    if (ls && state.view !== 'list' && ls.fabrics.some(function (x) { return x && x.fabricId === id; })) { clear($('fabric-list')); state.listShown = null; state.shownAt.list = null; }
    renderAll();
  }
  function renderMaster() {
    var m = state.master;
    var ul = $('master-list');
    clear(ul);
    var lock = masterLocked();
    var rowLock = lock || m.stale === true; // 書き込みのあとの読み直しができていない: 前の更新番号で廃止・取り消しを送らない（S4BUI-R2-8）
    m.items.map(function (x) { return withCounts(maskFabric(x, m.itemsSerial)); }).forEach(function (f) { // 8 を満たさない行は確認中の行として、数は 9 で出す（§8.6 の 4・8・9）
      var li = document.createElement('li');
      var t = document.createElement('div');
      t.style.padding = '6px 10px';
      t.textContent = L.fabricTitle(f) + (f.fabricChecking === true ? '' : '　' + [f.fabricType, f.makerItemNo, f.color].map(textOf).filter(function (x) { return x !== ''; }).join(' ')) + (f.active === false ? '　廃止' : '') + '　' + L.fabricSummaryText(f);
      li.appendChild(t);
      li.appendChild(actButton('開く', 'open', function () { openFabric(f.fabricId); }, lock));
      var rs = m.itemsSerial; // 押す直前にも、描いたときの行の番号で 8 を見る（§8.6 の 5）
      if (f.fabricChecking !== true && f.active === true) {
        li.appendChild(actButton('直す', 'edit', function () { openFabricEdit(f, rs); }, lock));
        li.appendChild(actButton('廃止', 'retire', function () { sendActive(f, true, rs); }, rowLock));
      } else if (f.fabricChecking !== true && f.active === false) {
        li.appendChild(actButton('廃止を取り消す', 'unretire', function () { sendActive(f, false, rs); }, rowLock));
      }
      ul.appendChild(li);
    });
    var mnote = !state.adminAllowed ? L.TEXT.forbidden : m.stale === true ? (state.navLoading && state.navTarget === 'listFabrics:' ? '読み直しています…' : STALE_TEXT) : m.items.length === 0 ? '生地がありません' : '';
    setText('master-note', mnote);
    show('master-note', mnote !== '');
    $('master-new').disabled = lock;
    renderMasterForm();
  }
  function setOptions(sel, values) {
    clear(sel);
    values.forEach(function (v) { var o = document.createElement('option'); o.value = v; o.textContent = v === '' ? '選んでください' : v; sel.appendChild(o); });
  }
  var MF_INPUTS = { makerItemNo: 'mf-maker', fabricName: 'mf-name', color: 'mf-color', defaultSupplier: 'mf-supplier', std: 'mf-std', note: 'mf-note', reason: 'mf-reason', fabricCode: 'mf-code', fabricType: 'mf-type' };
  function masterInputs() { var o = {}; Object.keys(MF_INPUTS).forEach(function (k) { o[k] = textOf($(MF_INPUTS[k]).value); }); return o; }
  // 開いている登録の入力の種類の選択肢を、読み直した種類で作り直す（S4BUI-R1-4）。残った種類の選択は保ち、消えた種類は選び直してもらう。
  // 英字が変わった（記号の頭が合わない）ときは記号の既定を読み直す。ほかの入力は変えない
  function syncRegisterTypes() {
    var m = state.master;
    var sel = $('mf-type');
    var cur = textOf(sel.value);
    setOptions(sel, [''].concat((m.types || []).map(function (t) { return t.name; })));
    var t = (m.types || []).filter(function (x) { return x.name === cur; })[0];
    sel.value = t ? cur : '';
    if (t && textOf($('mf-code').value).charAt(0) !== t.letter) requestNextCode();
  }
  function openRegisterForm() {
    var m = state.master;
    if (masterLocked() || state.view !== 'master') return;
    m.form = { mode: 'register', problems: [] };
    m.codeSeq += 1;
    setOptions($('mf-type'), [''].concat((m.types || []).map(function (t) { return t.name; })));
    Object.keys(MF_INPUTS).forEach(function (k) { $(MF_INPUTS[k]).value = ''; });
    renderAll();
  }
  function openFabricEdit(f, rowSerial) {
    if (masterLocked() || !fabricUsable(f.fabricId, rowSerial)) return Promise.resolve(false); // 印の間・8 を満たさない行では直さない（§8.6 の 5・8）
    var gen = state.gen;
    var m = state.master;
    m.codeSeq += 1; // あとで開いた登録・別の直す・やめるが、この詳細の返事を捨てる（S4BUI-R1-5）
    var seq = m.codeSeq;
    var w = { fabricId: f.fabricId, seq: seq }; // 待っている直す詳細の札（seq: 待ちを起こした番号 ── V-3）（生地マスタを離れた・確認中と分かったら外す ── S4BUI-R2-1・R2-3）
    m.editWait = w;
    msg('読んでいます…');
    renderMasterForm(); // 待っている間の入力（V-3 ①）
    // 値と更新番号を組にするため、詳細を読み直す（R1-4 ── 一覧の値では直さない）
    return callApi(withToken({ kind: 'getFabric', fabricId: f.fabricId })).then(function (r) {
      if (gen === state.gen) seeReply({ kind: 'getFabric', fabricId: f.fabricId }, r); // 使わずに捨てる返事でも印は立てる・外す（§8.6 の 2・3）
      if (!fresh(r) || gen !== state.gen || state.view !== 'master' || state.master !== m || m.codeSeq !== seq || m.editWait !== w) {
        if (!state.navLoading && $('msg').textContent === '読んでいます…') msg(''); // 捨てた返事: この読み取りの文を残さない（画面の読み取りの途中なら、その文なので触れない）
        return false;
      }
      m.editWait = null;
      note(r);
      var o = L.readOutcome(r.transport, codeOf(r));
      var d = dataOf(r);
      var b = d && d.fabric;
      if (o.kind === 'ok' && b && b.fabricId === f.fabricId && (b.fabricChecking === true || !fabricUsable(b.fabricId, r.serial))) { // 確認中・印より前に送った詳細（8）: 読めなかったのではない（S4BUI-R2-1）
        msg('');
        resultAs('op', 'この生地は確認中です。確認が済んでから直してください');
        renderAll();
        return false;
      }
      if (o.kind === 'ok' && !(b && b.fabricId === f.fabricId && b.fabricChecking !== true && typeof b.version === 'number' && typeof b.fabricName === 'string')) o = L.readOutcome('unexpected');
      if (o.kind !== 'ok') { readFailed(o); renderAll(); return false; }
      msg('');
      state.master.form = { mode: 'edit', fabricId: b.fabricId, version: b.version, base: b, serial: r.serial, epoch: typeof r.reply.epoch === 'number' ? r.reply.epoch : undefined, label: L.fabricTitle(b), problems: [], touched: {} }; // touched: 利用者が打った欄（基を読み直したとき、打っていない欄だけ新しい値にする）
      setOptions($('mf-type'), [textOf(b.fabricType)]);
      $('mf-type').value = textOf(b.fabricType);
      $('mf-code').value = textOf(b.fabricCode);
      $('mf-maker').value = textOf(b.makerItemNo); $('mf-name').value = textOf(b.fabricName); $('mf-color').value = textOf(b.color);
      $('mf-supplier').value = textOf(b.defaultSupplier); $('mf-std').value = L.stdToText(b.standardLengthUnits); $('mf-note').value = textOf(b.note); $('mf-reason').value = '';
      renderAll();
      return true;
    });
  }
  // 直す入力の基（値と version）だけを読み直す。入力の欄は変えない（送り直すと、新しい基と比べて変えた欄を送る）
  function refreshEditBase(fm) {
    fm.refreshing = true; // 新しい値と version を読めるまで送らない（読めなければ送れないまま ──「やめる」から始め直す ── S4BUI-R1-6）
    if (!canAct()) { fm.problems = [REFRESH_FAIL]; return Promise.resolve(false); } // 送れない: 理由の文を先に持たせる
    var gen = state.gen;
    return callApi(withToken({ kind: 'getFabric', fabricId: fm.fabricId })).then(function (r) {
      if (gen === state.gen) seeReply({ kind: 'getFabric', fabricId: fm.fabricId }, r); // 確認中なら印を立て、入力を閉じる（§8.6 の 6 (a) ── S4BUI-R3-3。画面を離れていても）
      if (!fresh(r) || gen !== state.gen || state.master.form !== fm) {
        // 区切りで捨てた: 送れないままなので、理由と始め直しの道を出す（S4BUI-R1-6）
        if (state.master.form === fm && fm.refreshing) { fm.problems = [REFRESH_FAIL]; if (state.view === 'master') renderMasterForm(); } // 生地マスタを先に開き直していれば、いま描き直す（S4BUI-R2-6）
        return false;
      }
      var d = dataOf(r);
      var b = d && d.fabric;
      if (codeOf(r) !== 'OK' || !(b && b.fabricId === fm.fabricId && b.fabricChecking !== true && fabricUsable(b.fabricId, r.serial) && typeof b.version === 'number' && typeof b.fabricName === 'string')) { fm.problems = [REFRESH_FAIL]; renderMasterForm(); return false; }
      fm.refreshing = false;
      fm.version = b.version; fm.base = b; fm.serial = r.serial; fm.epoch = typeof r.reply.epoch === 'number' ? r.reply.epoch : undefined; fm.label = L.fabricTitle(b);
      // 打っていない欄は新しい値にする（ほかの人の変更を、前の値で上書きして送らない）
      var nv = { makerItemNo: textOf(b.makerItemNo), fabricName: textOf(b.fabricName), color: textOf(b.color), defaultSupplier: textOf(b.defaultSupplier), std: L.stdToText(b.standardLengthUnits), note: textOf(b.note) };
      Object.keys(nv).forEach(function (k) { if (!fm.touched[k]) $(MF_INPUTS[k]).value = nv[k]; });
      renderAll();
      return true;
    });
  }
  // 直す詳細を待っている間（V-3）: 待ちが在り、それを起こした番号が今も同じ間
  function masterEditWaiting() { var m = state.master, w = m.editWait; return !!w && w.seq === m.codeSeq && state.view === 'master'; }
  function renderMasterForm() {
    var m = state.master, fm = m.form;
    var waiting = masterEditWaiting();
    var on = (!!fm || waiting) && state.view === 'master';
    var opening = on && $('master-form').hidden && state.scrollMoving !== 'master'; // 閉じていた欄を開く: 一覧の下に出るので、欄の頭まで送る（U5 の答え ── 進む向き）。生地マスタへ移ってきたとき（残っていた欄が出る）は、移りの送り位置のまま
    show('master-form', on);
    if (opening) afterRender(function () { var el = $('master-form'); if (!el.hidden && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start' }); });
    if (!on) return;
    // ① 前の入力の欄を伏せ、「読み込んでいます…」を出し、欄と送るボタンを押せなくする（文は待っている状態から出す ── msg に頼らない）
    show('mf-loading', waiting);
    setText('mf-loading', waiting ? '読み込んでいます…' : '');
    show('mf-fields', !waiting);
    if (waiting) {
      Object.keys(MF_INPUTS).forEach(function (k) { $(MF_INPUTS[k]).disabled = true; });
      $('mf-type').disabled = true; $('mf-send').disabled = true; $('mf-cancel').disabled = false;
      if (!fm) setText('mf-title', '');
      return;
    }
    var pend = !!state.pending && (state.pending.kind === 'fabricRegister' || state.pending.kind === 'fabricEdit');
    var reg = fm.mode === 'register';
    setText('mf-title', reg ? '生地を登録' : '生地を直す（' + fm.label + '）');
    $('mf-type').disabled = !reg || pend || m.typesUnavailable;
    $('mf-code').disabled = !reg || pend;
    ['mf-maker', 'mf-name', 'mf-color', 'mf-supplier', 'mf-std', 'mf-note', 'mf-reason'].forEach(function (id) { $(id).disabled = pend; });
    show('mf-reason-row', !reg);
    var probs = (fm.problems || []).slice();
    if (reg && m.typesUnavailable) probs.unshift('種類の選択肢を読めません。持ち主に知らせるか、読み直してください');
    setText('mf-problems', probs.join('\n'));
    show('mf-problems', probs.length > 0);
    var epoch = reg ? m.epoch : fm.epoch;
    $('mf-send').disabled = masterLocked() || (reg && m.typesUnavailable) || typeof epoch !== 'number' || fm.refreshing === true;
    $('mf-cancel').disabled = pend;
  }
  // 種類を選んだ・記号が使われていた: 次の記号を読んで既定に入れる（§3.3。目安 ── 送るときに受け口が確かめる）
  function requestNextCode() {
    var m = state.master, fm = m.form;
    var type = textOf($('mf-type').value);
    if (!fm || fm.mode !== 'register' || type === '' || !canAct() || !state.adminAllowed) return Promise.resolve(false); // 拒まれたあとは送らない（S4BUI-R2-4）
    m.codeSeq += 1;
    var seq = m.codeSeq;
    fm.codeTouched = false; // 既定を待つ間に記号を手で入れたら、既定で上書きしない（S4BUI-R1-5）
    return callApi(withToken({ kind: 'nextFabricCode', fabricType: type })).then(function (r) {
      if (!fresh(r)) return false;
      var ro = L.readOutcome(r.transport, codeOf(r));
      // 今の区切りでの直接の拒否: 入力がまだ有効かによらず、管理者の表示と操作を止める（S4BUI-R2-4・R3-2）
      if (ro.kind === 'forbidden') { stopAdmin(); if (state.master.form === fm) fm.problems = [ro.text]; else msg(ro.text); renderAll(); return false; } // 入力をやめていても文を出す
      if (m !== state.master || seq !== m.codeSeq || m.form !== fm || textOf($('mf-type').value) !== type) return false;
      var d = dataOf(r);
      if (ro.kind === 'expired' || ro.kind === 'reauth') { readFailed(ro); renderAll(); return false; }
      if (codeOf(r) === 'OK' && d && typeof d.nextCode === 'string') {
        if (!fm.codeTouched) $('mf-code').value = d.nextCode;
        // 既定の頭の英字が手元の種類と合わない（種類の英字が変わった）: 種類を一度だけ読み直す。二度目は文で知らせる（S4BUI-R2-7）
        var tt = (m.types || []).filter(function (x) { return x.name === type; })[0];
        if (tt && d.nextCode.charAt(0) !== tt.letter) {
          if (state.view !== 'master') { /* 別の画面へ移った: 戻さない。生地マスタを開き直すと種類を読み、照らし直す（syncRegisterTypes ── S4BUI-R3-1） */ }
          else if (fm.typesReread !== type && canAct() && !state.navLoading) { fm.typesReread = type; readMaster(); } // 種類ごとに一度
          else { fm.problems = ['記号の既定が種類の英字と合いません。「読み直す」を押して、種類を読み直してください']; renderMasterForm(); }
        }
        return true;
      }
      m.form.problems = [codeOf(r) === 'OK' && d && d.exhausted === true ? 'この種類の記号は空いていません。持ち主に知らせてください' : '記号の既定を読めませんでした。記号を入れてください'];
      renderMasterForm();
      return false;
    });
  }
  function sendMaster() {
    var m = state.master, fm = m.form;
    if (!fm || masterLocked() || fm.refreshing === true || (fm.mode === 'edit' && !fabricUsable(fm.fabricId, fm.serial))) return; // 印の間・8 を満たさない詳細では送らない（§8.6 の 5・8）
    var reg = fm.mode === 'register';
    var form = masterInputs();
    var probs = L.fabricFormProblems(form, fm.mode, m.types || [], fm.base);
    var fields = null;
    if (!reg) { fields = L.fabricEditFields(fm.base, form); if (probs.length === 0 && Object.keys(fields).length === 0) probs.push('変わっていません'); }
    var epoch = reg ? m.epoch : fm.epoch;
    if (probs.length === 0 && typeof epoch !== 'number') probs.push('いまは保存できません（確かめの要る操作が先です）');
    fm.problems = probs;
    if (probs.length > 0) { renderMasterForm(); return; }
    var operationId = L.newOperationId(epoch, Date.now(), randomBytes());
    var payload = reg ? L.fabricRegisterPayload(operationId, form) : L.fabricEditPayload(operationId, fm.fabricId, fm.version, fields, form.reason);
    state.pending = { kind: reg ? 'fabricRegister' : 'fabricEdit', sub: state.sub, operationId: operationId, payload: payload, rollId: null, flagId: null, fabricId: reg ? null : fm.fabricId, fabricCode: reg ? form.fabricCode : null,
      label: reg ? form.fabricName + '（' + form.fabricCode + '）' : fm.label, labelStyle: reg ? null : 'title', labelTail: '', phase: 'sending', sends: 0, seq: 0, inflight: false, transmitted: false };
    result('');
    sendSave();
  }
  function sendActive(f, retire, rowSerial) {
    var m = state.master;
    if (masterLocked() || m.stale === true || typeof m.epoch !== 'number' || typeof f.version !== 'number' || !fabricUsable(f.fabricId, rowSerial)) return; // 押す直前にも 8 を見る（§8.6 の 5・8）
    var name = L.fabricTitle(f);
    if (!window.confirm(retire ? name + ' を廃止します。入荷登録の選択肢から外れます（取り消せます）。廃止しますか？' : name + ' の廃止を取り消します。取り消しますか？')) return;
    var operationId = L.newOperationId(m.epoch, Date.now(), randomBytes());
    state.pending = { kind: retire ? 'fabricRetire' : 'fabricUnretire', sub: state.sub, operationId: operationId, payload: L.fabricActivePayload(operationId, retire, f.fabricId, f.version), rollId: null, flagId: null, fabricId: f.fabricId,
      label: name, labelStyle: 'title', labelTail: '', phase: 'sending', sends: 0, seq: 0, inflight: false, transmitted: false };
    result('');
    sendSave();
  }
  // 生地マスタ・写真の結果（§10）。成功・変わったかもしれない確定・前提の変わった失敗では、出している画面を読み直す
  var PHOTO_KEEP = ['DATA_CONFLICT', 'ID_RETRY_EXHAUSTED']; // 写真の操作に受け口が返す確定した失敗のうち、入力を残すもの（予定の大きさの TOO_LARGE は写真に返さない ── 補遺 §5.3・S4BUI2-R3-3）
  var REFRESH_FAIL = '最新の値を読めませんでした。「やめる」を押して、直すところから始めてください';
  var STALE_TEXT = '保存のあとの読み直しができていません。「読み直す」を押して、新しい値を読んでください';
  var S4_REREAD = ['NOT_FOUND', 'VERSION_CONFLICT', 'FABRIC_INACTIVE', 'FABRIC_TYPE_UNKNOWN', 'PHOTO_LIMIT', 'PHOTO_STALE', 'PHOTO_EXPIRED', 'SWAP_REQUIRED', 'SWAP_NOT_NEEDED'];
  function applyS4Outcome(p, o, r, f, text) {
    var code = failedCode(r);
    var m = state.master, fm = m.form;
    var decided = state.pending !== p;
    var codeOut = null;
    var forbidden = decided && o.outcome === 'failed' && code === 'FORBIDDEN_ROLE';
    if (forbidden && o.viaQuery) text += '（前に送った操作の記録です。いまの権限とは限りません）';
    if (o.outcome === 'success') {
      var d = dataOf(r);
      var res = d && d.result;
      // 結果の返事が運んだ値（登録の記号）は、その保存（照会は照会）の要求の番号の行として 8 で決める（満たさなければ出さない。外れても出し直さない）
      if (p.kind !== 'fabricRegister') text += '（' + NAME_MARK + '）';
      else if (res) { text += CODE_MARK; codeOut = { fabricId: res.fabricId, serial: r.serial, code: res.fabricCode }; } // 出している間も 8 で決める（印が立てば外し、外れても戻さない）
      if (fm && ((p.kind === 'fabricRegister' && fm.mode === 'register') || (p.kind === 'fabricEdit' && fm.mode === 'edit' && fm.fabricId === p.fabricId))) m.form = null; // 保存した入力を閉じる
    }
    resultAs('op', text, p, codeOut);
    markOutcome(o, p);
    if (o.outcome === 'success') {
      var seqNow = state.resultSeq;
      setTimeout(function () { if (state.resultSeq === seqNow) { result(''); renderAll(); } }, SUCCESS_SHOW_MS);
    }
    if (f.signin) { if (o.auth === 'account') state.noAutoPrompt = true; needSignin(o.text, o.auth === 'account'); } else msg('');
    var changed = decided && (o.outcome === 'success' || mayHaveChanged(o));
    if (changed) { state.memo.list = null; if (p.fabricId) delete state.memo.fabric[p.fabricId]; else state.memo.fabric = {}; } // 前に読んだ一覧・生地を、書き込みの前の中身として出さない
    // 書き込みのあとに送った読み取りが通るまで、書き込みの前の値（生地マスタの更新番号・生地詳細の写真）で次の操作をさせない（S4BUI-R2-8）
    if (changed) { state.s4Write += 1; m.stale = true; if (p.fabricId) state.fabricStale[p.fabricId] = true; } // 生地ごとに持つ（別の書き込みで前の印を消さない）
    var reread = changed || (decided && o.outcome === 'failed' && S4_REREAD.indexOf(code) >= 0);
    if (reread && canAct() && !state.navLoading && !f.signin) {
      if (state.view === 'master') readMaster(); // 生地マスタは master-note が「読み直しています…」を出す（V-2）
      else if (state.view === 'fabric' && p.fabricId && state.fabricId === p.fabricId) { state.rereadTarget = { t: 'getFabric:' + p.fabricId, nav: state.nav }; readFabric(p.fabricId); state.rereadTarget = null; }
    } else if (reread && state.navLoading && !f.signin) { state.afterNav = { fabricId: p.fabricId || null }; if (state.view !== 'master') msg('読み直しています…', 'read'); } // 途中の読み取りは書き込みの前の中身かもしれない: 終わったあとで読む（S4BUI-R1-7）
    if (decided && o.outcome === 'failed' && (code === 'NOT_FOUND' || code === 'FABRIC_INACTIVE') && p.kind === 'fabricEdit' && m.form && m.form.mode === 'edit' && m.form.fabricId === p.fabricId) m.form = null; // 消えた・廃止した生地の直す入力は消す（補遺 §10）
    if (decided && o.outcome === 'failed' && (code === 'CODE_TAKEN' || code === 'BAD_CODE') && m.form && m.form.mode === 'register') requestNextCode(); // 記号だけ差し替える（入力は残す）
    if (forbidden && !o.viaQuery) stopAdmin(); // 今の本人への直接の拒否: 管理者の表示・操作を止める（入力は残す ── §10）
    // 確定した失敗で入力を残す写真（§10 ── DATA_CONFLICT など）: 選んだ写真をページの中に残し、送り直しは新しい操作 ID で（S4BUI-R1-9）
    // サインインし直しの照会で決まったときも残す（同じ本人。その生地を開き直すと送り直せる ── S4BUI-R2-5）
    if (decided && o.outcome === 'failed' && PHOTO_KEEP.indexOf(code) >= 0 && (p.kind === 'photoAdd' || p.kind === 'photoReplace') && p.payload && typeof p.payload.image === 'string' && p.sub === state.sub && !fabricMarked(p.fabricId)) { // 印の間に失敗と決まった写真は残さない（外れたら本人が選び直す ── §8.6 の 6 (g)）
      state.photo.kept = { fabricId: p.fabricId, kind: p.payload.kind, photoId: p.payload.photoId || null, image: p.payload.image, thumb: p.payload.thumb };
    }
    // 変わった（かもしれない）生地の、出している履歴と待っている履歴の返事を使わない（開き直すと新しく読む ── S4BUI-R1-11）
    var hk = state.hist.target || state.histShown;
    if (changed && p.fabricId && hk === 'fabric:' + p.fabricId) clearHistory();
    if (forbidden && !o.viaQuery && state.view === 'fabric') renderPhotos();
    if (decided && o.outcome === 'failed' && code === 'VERSION_CONFLICT' && p.kind === 'fabricEdit' && m.form && m.form.mode === 'edit' && m.form.fabricId === p.fabricId) refreshEditBase(m.form); // 入力は残し、新しい値と version を組にし直す（補遺 §10）
    nextAside();
    renderAll();
  }

  // ---- 利用者の管理（段 4 の補遺 第3部 §38・§40・§40.1 ── 管理者だけ）----
  // 入れた値は画面のメモリーの中の入力欄だけに持つ（端末に残さない）。消すのは §40 の「消す」の答え・画面を離れたとき・管理者の導線が止まったとき・本人の交代
  function freshUsers() { return { items: [], checkingAdds: 0, epoch: undefined, form: null, stale: false }; }
  function usersLocked() { return editLocked() || !!state.pending || busySaving() || !state.adminAllowed; }
  function closeUserForm() {
    state.users.form = null;
    // 入れた値を消すときは、結果を待つ利用者の操作の本文と名前も手放す（照会に要る操作 ID・本人・種類・対象は残す ── §40 の ①〜③・§40.1。
    // 届いていなければ、本文が無いときの文で入れ直してもらう ── Codex tg-s4d-build 第1巡 S4D-B1-3）
    var p = state.pending;
    if (p && L.isUserKind(p.kind)) { p.payload = null; p.label = null; }
    ['uf-email', 'uf-name'].forEach(function (id) { $(id).value = ''; });
    $('uf-role').value = ''; $('uf-active').value = 'true';
  }
  // 管理者の導線が止まった（§40.1 の ①②）: 利用者のボタン・一覧・入れた値を消す。結果を確かめていない利用者の操作があれば、元の操作 ID で照会する（③）
  function usersStopped() {
    show('to-users', false);
    state.users = freshUsers();
    closeUserForm();
    clear($('users-list'));
    var p = state.pending;
    if (p && L.isUserKind(p.kind)) afterRender(function () { if (state.pending === p && !p.inflight && p.phase !== 'sending' && canAct()) checkResult(); });
  }
  function openUsers() {
    if (!canAct() || !moveOk('users')) return Promise.resolve(false);
    return readUsers();
  }
  function readUsers() {
    if (!canAct()) return Promise.resolve(false);
    if (!state.adminAllowed) { msg(L.TEXT.forbidden); renderAll(); return Promise.resolve(false); } // 管理者の操作を拒まれたあとは送らない（生地マスタと同じ）
    var w = state.usersWrite;
    return navRead({ kind: 'listUsers' }, function (r) {
      if (!state.adminAllowed) { msg(L.TEXT.forbidden); return false; }
      var d = dataOf(r);
      if (!L.usersDataComplete(d)) { readFailed(L.readOutcome('unexpected')); return false; }
      var u = state.users;
      u.items = d.users;
      u.checkingAdds = d.checkingAdds;
      u.epoch = typeof r.reply.epoch === 'number' ? r.reply.epoch : undefined; // 世代は全体の状態が通常のときだけ返る（§38）。無ければ送れない
      if (w === state.usersWrite) u.stale = false; // 書き込みのあとに送った読み取り: 新しい値
      // 直す欄を開いていて、その行が変わった・消えた・確認中になった: 前の値の組で送らないよう閉じる（入れた値は消す）
      var fm = u.form;
      if (fm && fm.mode === 'edit') {
        var now = d.users.filter(function (x) { return x.userId === fm.userId; })[0];
        if (!now || !L.userRowEditable(now) || ['email', 'displayName', 'role', 'active', 'signedIn', 'self'].some(function (k) { return now[k] !== fm.row[k]; })) { closeUserForm(); resultAs('op', '読み直した値が変わったので、直す欄を閉じました'); }
      }
      showView('users');
      renderUsers();
    });
  }
  function renderUsers() {
    var u = state.users;
    var ul = $('users-list');
    clear(ul);
    var lock = usersLocked();
    var rowLock = lock || u.stale === true || typeof u.epoch !== 'number'; // 書き込みのあとの読み直しができていない: 前の値の組で直さない ／ 世代が無ければ直す欄を開かない（AC-U-US-2）
    u.items.forEach(function (x) {
      var li = document.createElement('li');
      var t = document.createElement('div');
      t.style.padding = '6px 10px';
      t.textContent = L.userRowText(x);
      li.appendChild(t);
      if (L.userRowEditable(x)) li.appendChild(actButton('直す', 'edit', function () { openUserEdit(x); }, rowLock));
      ul.appendChild(li);
    });
    var ca = L.checkingAddsText(u.checkingAdds);
    setText('users-checking', ca);
    show('users-checking', ca !== '');
    var note = !state.adminAllowed ? L.TEXT.forbidden : u.stale === true ? (state.navLoading && state.navTarget === 'listUsers:' ? '読み直しています…' : STALE_TEXT) : u.items.length === 0 ? '利用者がいません' : typeof u.epoch !== 'number' ? '確かめの要る操作が先です。いまは足す・直すができません' : '';
    setText('users-note', note);
    show('users-note', note !== '');
    $('users-new').disabled = lock || typeof u.epoch !== 'number';
    renderUserForm();
  }
  function openUserAdd() {
    if (usersLocked() || state.view !== 'users') return;
    closeUserForm();
    state.users.form = { mode: 'add', userId: null, row: null, problems: [] };
    renderAll();
  }
  function openUserEdit(row) {
    var u = state.users;
    if (usersLocked() || u.stale === true || !L.userRowEditable(row)) return;
    closeUserForm();
    u.form = { mode: 'edit', userId: row.userId, row: row, problems: [] };
    $('uf-email').value = row.email; $('uf-name').value = row.displayName; $('uf-role').value = row.role; $('uf-active').value = row.active ? 'true' : 'false';
    renderAll();
  }
  function renderUserForm() {
    var u = state.users, fm = u.form;
    var on = !!fm && state.view === 'users';
    var opening = on && $('users-form').hidden;
    show('users-form', on);
    if (opening) afterRender(function () { var el = $('users-form'); if (!el.hidden && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start' }); });
    if (!on) return;
    var add = fm.mode === 'add';
    var self = !add && fm.row.self === true;
    var mailOn = add || (fm.row.signedIn === false && !self);
    var pend = !!state.pending && L.isUserKind(state.pending.kind);
    setText('uf-title', add ? '利用者を足す' : fm.row.displayName + 'さんを直す');
    show('uf-email-row', mailOn);
    setText('uf-email-fixed', !add && !mailOn ? 'メール ' + fm.row.email + (self ? '' : '（サインイン済みの人のメールは直せません）') : '');
    show('uf-email-fixed', !add && !mailOn);
    show('uf-role-row', !self); // 自分の行は表示名だけ（C0 7-5 A）
    show('uf-active-row', !add && !self);
    setText('uf-self', self ? '自分の役割と利用可否は、ほかの管理者が変えます' : ''); // C0 7-5 A
    show('uf-self', self);
    ['uf-email', 'uf-name', 'uf-role', 'uf-active'].forEach(function (id) { $(id).disabled = pend; });
    var probs = fm.problems || [];
    setText('uf-problems', probs.join('\n'));
    show('uf-problems', probs.length > 0);
    $('uf-send').disabled = usersLocked() || typeof u.epoch !== 'number' || (!add && u.stale === true);
    $('uf-cancel').disabled = pend;
  }
  function userInputs() { return { email: textOf($('uf-email').value), displayName: textOf($('uf-name').value), role: textOf($('uf-role').value), active: $('uf-active').value === 'true' }; }
  function sendUser() {
    var u = state.users, fm = u.form;
    if (!fm || usersLocked() || (fm.mode === 'edit' && u.stale === true)) return;
    var add = fm.mode === 'add';
    var form = userInputs();
    var probs = L.userFormProblems(form, fm.mode, fm.row);
    var changes = null;
    if (!add && probs.length === 0) { changes = L.userEditChanges(fm.row, form); if (Object.keys(changes).length === 0) probs.push('変わったところがありません'); }
    if (probs.length === 0 && typeof u.epoch !== 'number') probs.push('いまは保存できません（確かめの要る操作が先です）');
    fm.problems = probs;
    if (probs.length > 0) { renderUserForm(); return; }
    var c = add ? null : L.userConfirmText(fm.row.displayName, changes); // 無効にする・役割を変えるときだけ確かめる（C0 7-6 A）
    if (c !== null && !window.confirm(c)) return;
    var operationId = L.newOperationId(u.epoch, Date.now(), randomBytes());
    var payload = add ? L.userAddPayload(operationId, form) : L.userEditPayload(operationId, fm.row, changes);
    state.pending = { kind: add ? 'userAdd' : 'userEdit', sub: state.sub, operationId: operationId, payload: payload, rollId: null, flagId: null, fabricId: null, userId: add ? null : fm.userId,
      label: add ? payload.displayName : fm.row.displayName, labelStyle: null, labelTail: '', phase: 'sending', sends: 0, seq: 0, inflight: false, transmitted: false };
    result('');
    sendSave();
  }
  // 利用者の操作の結果（§40 の表 ── 管理者として通っている間 ／ §40.1 ── 管理者の導線を止めている間）
  function applyUserOutcome(p, o, r, f, text) {
    var u = state.users;
    var decided = state.pending !== p;
    var code = failedCode(r);
    var rcode = r.transport === 'response' ? codeOf(r) : undefined;
    // §40.1: 今の本人への直接の FORBIDDEN_ROLE は確定した失敗と出さない。管理者の導線を止め（入れた値も消す）、元の操作 ID で照会する
    if (!o.viaQuery && rcode === 'FORBIDDEN_ROLE') {
      stopAdmin(); // usersStopped が照会を始める（送っている途中でなければ）。利用者の画面にいれば一覧へ移る（移りで消える文より後に出す）
      resultAs('op', L.USER_FORBIDDEN_TEXT);
      markBad();
      msg('');
      renderAll();
      return;
    }
    // §40.1: 管理者の導線を止めている間の照会の答え。一覧の読み直し・入れた値の戻し・送り直しはしない（S4D-R2-4）
    if (o.viaQuery && !isAdminNow()) {
      var t = L.userStoppedQuery(p.kind, rcode, dataOf(r), expectOf(p));
      if (t) {
        state.pending = null; // 操作 ID を捨てる（端末からも消す）
        delete storeKeep[p.operationId];
        resultAs('op', t.text);
        if (t.bad) markBad(); else markOk();
        msg('');
        nextAside();
        renderAll();
        return;
      }
      resultAs('op', text); // ほかの答え: 第2部 §29.1 のまま（操作 ID を保って照会し直す・サインインし直す・知らせる）
      markOutcome(o, p);
      if (f.signin) { if (o.auth === 'account') state.noAutoPrompt = true; needSignin(o.text, o.auth === 'account'); } else msg('');
      renderAll();
      return;
    }
    var fm = u.form;
    var mine = !!fm && ((p.kind === 'userAdd' && fm.mode === 'add') || (p.kind === 'userEdit' && fm.mode === 'edit' && fm.userId === p.userId)); // 開いている欄がこの操作のものか
    if (o.outcome === 'success') {
      text = L.userOkText(p.kind, p.label);
      if (mine) closeUserForm(); // 足した・直した: 入れた値を消す
    } else if (decided && o.outcome === 'failed' && L.USER_CLEAR_INPUT.indexOf(code) >= 0 && mine) closeUserForm(); // 前提が変わった失敗: 入れた値を消す（§40 の表）
    else if (decided && (rcode === 'UNVERIFIABLE' || rcode === 'OPERATION_MISMATCH') && mine) closeUserForm(); // 結果を確かめられない・別の操作で照会を終えた: 入れた値を消す（同じ値をもう一度送らせない ── 第2部 §29.1・Codex tg-s4d-build 第1巡 S4D-B1-2）
    resultAs('op', text);
    markOutcome(o, p);
    if (o.outcome === 'success') {
      var seqNow = state.resultSeq;
      setTimeout(function () { if (state.resultSeq === seqNow) { result(''); renderAll(); } }, SUCCESS_SHOW_MS);
    }
    if (f.signin) { if (o.auth === 'account') state.noAutoPrompt = true; needSignin(o.text, o.auth === 'account'); } else msg('');
    var changed = decided && (o.outcome === 'success' || mayHaveChanged(o));
    if (changed) { state.usersWrite += 1; u.stale = true; } // 読み直しが通るまで、前の値の組で直させない
    var reread = changed || (decided && o.outcome === 'failed' && L.USER_REREAD.indexOf(code) >= 0);
    if (reread && state.view === 'users' && canAct() && !f.signin) {
      if (!state.navLoading) readUsers();
      else state.afterNav = { fabricId: null }; // 途中の読み取りが終わったあとで読む（runAfterNav）
    }
    nextAside();
    renderAll();
  }

  // ---- QR の読み取り（段 5 の補遺 §6.1・§6.2・§9）----
  // カメラ: cam.gen は求めた回。止める・求め直すたびに進め、遅れて届いた映像やこまは番号が違えば使わずに止める
  var cam = { gen: 0, stream: null, since: 0, canvas: null };
  var CAMERA = { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }, audio: false }; // 背面。無ければ在るカメラ
  var CAMERA_WAIT_MS = 8000; // 映像が出るのを待つ上限
  var READ_SIZE = 640; // 読む正方形の点の数の上限（中央の正方形を縮めて読む）
  function stopTracks(stream) { try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* 止まっている */ } }
  function stopCamera() {
    cam.gen += 1;
    if (cam.stream) stopTracks(cam.stream);
    cam.stream = null;
    var v = $('scan-video');
    if (v.srcObject) { try { v.pause(); } catch (e) { /* 止まっている */ } v.srcObject = null; }
    state.scan.phase = 'stopped';
  }
  // カメラが使えない（断られた・無い・映像が出ない）: 番号の欄へ寄せる
  function noCamera() {
    stopCamera();
    state.scan.noCamera = true;
    renderScan();
    $('scan-label').focus();
  }
  function startCamera() {
    if (state.view !== 'scan' || !canAct()) return;
    stopCamera();
    var gen = cam.gen;
    state.scan.noCamera = false;
    state.scan.phase = 'starting';
    if (state.msgKind === 'read') msg('');
    renderScan();
    var md = window.navigator && window.navigator.mediaDevices;
    var asked = null;
    try { asked = md && typeof md.getUserMedia === 'function' ? md.getUserMedia(CAMERA) : null; } catch (e) { asked = null; }
    if (!asked) { noCamera(); return; }
    asked.then(function (stream) {
      if (gen !== cam.gen) { stopTracks(stream); return; } // 待つ間に離れた・裏に回った・本人が替わった
      cam.stream = stream;
      cam.since = Date.now();
      stream.getTracks().forEach(function (t) { t.onended = function () { if (gen === cam.gen) { stopCamera(); renderScan(); } }; }); // 端末がカメラを取り上げた
      watchCamera(gen);
      var v = $('scan-video');
      v.srcObject = stream;
      return Promise.resolve(v.play()).then(function () {
        if (gen !== cam.gen) return;
        state.scan.phase = 'reading';
        renderScan();
        nextFrame(gen);
      });
    }).catch(function () { if (gen === cam.gen) noCamera(); });
  }
  // 映像が出るまでの見張り（再生が始まらない・大きさが 0 のまま・読む部品が無い）: 上限を過ぎたら番号の欄へ寄せる
  function watchCamera(gen) {
    setTimeout(function () {
      if (gen !== cam.gen || cam.since === 0) return;
      if (Date.now() - cam.since > CAMERA_WAIT_MS) noCamera(); else watchCamera(gen);
    }, CAMERA_WAIT_MS + 100);
  }
  function nextFrame(gen) {
    var v = $('scan-video');
    var f = function () { readFrame(gen); };
    // 映像が出るまでは、こまの合図を待たずに時計で回す
    if (cam.since === 0 && typeof v.requestVideoFrameCallback === 'function') v.requestVideoFrameCallback(f); else setTimeout(f, cam.since === 0 ? 16 : 60);
  }
  function readFrame(gen) {
    if (gen !== cam.gen) return;
    var v = $('scan-video');
    var ready = typeof window.jsQR === 'function' && v.videoWidth > 0 && v.videoHeight > 0 && v.readyState >= 2;
    if (!ready) {
      nextFrame(gen);
      return;
    }
    cam.since = 0; // 映像が出た
    var text = null;
    try { text = decodeFrame(v); } catch (e) { text = null; } // 読めないこまは飛ばす
    if (text === null) { nextFrame(gen); return; }
    stopCamera(); // 読めたらすぐに止める（二度送らない）
    var itemId = countUi ? Q.parseItemQr(text, cfg.pageUrl) : null;
    if (itemId) { loadList(); countUi.openItem(itemId); return; } // 点数管理の商品（下は生地の一覧に戻しておく）
    var ids = Q.parseQr(text, cfg.pageUrl);
    if (!ids) { msg(Q.TEXT.unsupported, 'read', 'bad'); renderAll(); return; }
    lookupQr(ids);
  }
  // 中央の正方形（短い辺の 75%）を縮めて、写した部品 jsQR で読む（O-06 の検証で iPhone で読めた形）
  function decodeFrame(v) {
    var side = Math.floor(Math.min(v.videoWidth, v.videoHeight) * 0.75);
    var size = Math.min(side, READ_SIZE);
    if (!cam.canvas) cam.canvas = document.createElement('canvas');
    if (cam.canvas.width !== size) { cam.canvas.width = size; cam.canvas.height = size; }
    var ctx = cam.canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(v, Math.floor((v.videoWidth - side) / 2), Math.floor((v.videoHeight - side) / 2), side, side, 0, 0, size, size);
    var img = ctx.getImageData(0, 0, size, size);
    var hit = window.jsQR(img.data, size, size, { inversionAttempts: 'dontInvert' });
    return hit && typeof hit.data === 'string' && hit.data !== '' ? hit.data : null;
  }
  function showScan() {
    state.scan.labelNote = ''; state.scan.noCamera = false;
    $('scan-label').value = '';
    showView('scan');
  }
  function openScan() {
    if (!canAct() || !moveOk('scan')) return;
    // 待っている画面の読み取りをやめる（遅れて届いた一覧で画面を戻さない）
    state.nav += 1; state.navLoading = false; state.navTarget = null; state.histAfterNav = null; state.afterNav = null;
    if (state.msgKind === 'read') msg('');
    showScan();
    startCamera();
    renderAll();
  }
  // 照合・番号の答え: ロールなら開く。ほかは読み取りの画面に文（送り直しは人が押す）
  function scanAnswer(r, at, same) {
    var d = dataOf(r) || {};
    var text = Q.TEXT.unconfirmed;
    if (d.match === 'roll') {
      var id = d.roll && typeof d.roll.rollId === 'string' ? d.roll.rollId : '';
      if (id !== '' && same(d.roll) && L.rollDetailComplete(d.roll, id)) {
        if (has(state.staleRolls, id) && state.staleRolls[id] > at.staleNo) return openRoll(id); // 待つ間にそのロールの書き込みが決まった: 前の中身かもしれないので読み直す（getRoll の返事を待っていたときと同じ）
        return receiveRoll(id, d, r, at);
      }
    } else if (d.match === 'mismatch') text = Q.TEXT.mismatch;
    else if (d.match === 'deleted') text = Q.deletedText(d);
    else if (d.match === 'not_found') text = Q.TEXT.notFound;
    msg(text, 'read', 'bad');
    return false;
  }
  // auto: サインインのあとに自動で開く（標準カメラから入った）。人の移りではないので、サインインの直後の照会の結果の文を消さない（moveOk の例外と同じ）
  function lookupQr(ids, auto) {
    if (!canAct() || (auto !== true && !moveOk('getRoll:' + ids.rollId))) { renderAll(); return Promise.resolve(false); }
    var at = rollReadStart();
    return navRead({ kind: 'lookupQr', v: Q.QR_VERSION, fabricId: ids.fabricId, rollId: ids.rollId }, function (r) {
      return scanAnswer(r, at, function (roll) { return roll.rollId === ids.rollId; });
    });
  }
  function openByLabel() {
    if (!canAct() || state.navLoading || state.view !== 'scan') return;
    var label = Q.rollLabelOf($('scan-label').value);
    if (label === null) { if (state.msgKind === 'read') msg(''); state.scan.labelNote = Q.TEXT.badLabel; renderScan(); return; } // 形が違う: 送らない。前の読み取りの文（「見つかりません。」など）は消す（V-1 ①）
    state.scan.labelNote = '';
    stopCamera();
    if (!moveOk('findRollByLabel:')) { renderAll(); return; }
    var at = rollReadStart();
    navRead({ kind: 'findRollByLabel', rollLabel: label }, function (r) {
      return scanAnswer(r, at, function (roll) { return roll.rollLabel === label; });
    });
  }
  function renderScan() {
    var s = state.scan, busy = !canAct() || state.navLoading;
    show('scan-frame', s.phase !== 'stopped');
    show('scan-line', s.phase === 'reading'); show('scan-spin', s.phase === 'starting'); // 読み取り中は枠の中の線、準備中は回る輪（E-54）
    var note = s.noCamera ? Q.TEXT.noCamera : s.phase === 'starting' ? 'カメラの準備をしています…' : '';
    setText('scan-note', note); show('scan-note', note !== '');
    setText('scan-label-note', s.labelNote); show('scan-label-note', s.labelNote !== '');
    show('scan-again', s.phase === 'stopped' && !state.navLoading);
    $('scan-again').disabled = busy;
    $('scan-open').disabled = busy;
    $('to-scan').disabled = !canAct();
    $('topbar-scan').disabled = !canAct();
  }
  // 標準カメラから開いたとき（§6.2）: 3 つの値をページの中だけに持ち、URL から消す
  function takeEntry() {
    var it = countUi ? Q.takeItemEntry(window.location.search) : { found: false }; // 点数管理の商品（混ざった形は、対応しない QR として扱う）
    var e = it.found ? it : Q.takeEntry(window.location.search);
    if (!e.found) return;
    state.entry = it.found ? { ids: null, itemId: it.itemId } : { ids: e.ids };
    try { window.history.replaceState(null, '', window.location.pathname + e.search + (window.location.hash || '')); } catch (x) { /* 消せなくても照合は続ける */ }
  }

  // ---- QR の表示と画像の保存（段 5 の補遺 §8）----
  var labelMeasure = null;
  function measureText() { if (!labelMeasure) labelMeasure = Q.measurer(document); return labelMeasure; }
  // そのロールの QR の升。置き場の設定が無い・ID の形が違う・部品を読めていないときは null
  function modulesFor(item) {
    var content = Q.qrContent(cfg.pageUrl, item.fabricId, item.rollId);
    if (content === null || typeof window.qrcode !== 'function') return null;
    try { return Q.modulesOf(content, window.qrcode); } catch (e) { return null; }
  }
  function labelItem(x) { return { fabricId: x.fabricId, rollId: x.rollId, fabricName: x.fabricName, color: x.color, rollLabel: x.rollLabel, fabricType: x.fabricType, widthUnits: x.widthUnits, faceSide: x.faceSide }; }
  function clearBox(id) { clear($(id)); $(id).zcItem = null; $(id).zcKey = null; }
  // ラベル 1 面の図を箱に出す（中身が同じなら描き直さない）。返す: 出せたか
  function drawLabel(id, item) {
    var key = JSON.stringify(item), box = $(id);
    if (box.zcKey === key) return true;
    clearBox(id);
    var m = modulesFor(item);
    if (!m) return false;
    box.appendChild(Q.svgOf(document, item, m, measureText()));
    box.zcItem = item; box.zcKey = key;
    return true;
  }
  // PNG で保存する（端末の中だけ。何も送らない・記録しない）
  function savePng(item) {
    var m = modulesFor(item);
    if (!m) return;
    Q.canvasOf(document, item, m, measureText(), 12).toBlob(function (blob) {
      if (!blob) return;
      var url = window.URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = Q.valueText(item.rollLabel) + '.png';
      a.click();
      setTimeout(function () { window.URL.revokeObjectURL(url); }, 60000);
    }, 'image/png');
  }
  // ロール詳細の「QRを印刷する」: 受け口がラベルを出してよいと答えた、いま新しく読めているロールだけ
  function renderRollQr(roll) {
    show('roll-qr-print', mayPrint() && roll.canShowQr === true && roll.fabricChecking !== true && !state.cacheMark && !has(state.qrStale, roll.rollId) && !rollPending(roll.rollId));
  }
  // 入荷登録の終わりの「QR を出す」: 押したときに読み、いまの文字で出す（画面は移らない）
  function closeResultQr() { state.resultQr = null; clearBox('result-qr-box'); show('result-qr', false); }
  function openResultQr(rollId, label) {
    if (!canAct()) return;
    closeResultQr();
    var q = { rollId: rollId, label: label, phase: 'loading', item: null };
    state.resultQr = q;
    renderResultQr();
    callApi(withToken({ kind: 'getRoll', rollId: rollId })).then(function (r) {
      if (!fresh(r)) return;
      seeReply({ kind: 'getRoll', rollId: rollId }, r);
      note(r);
      var o = L.readOutcome(r.transport, codeOf(r));
      if (state.resultQr !== q && o.kind !== 'expired' && o.kind !== 'reauth' && o.kind !== 'account') return; // 閉じた・別のロールを押した
      if (o.kind === 'expired' || o.kind === 'reauth' || o.kind === 'account') { closeResultQr(); if (o.kind === 'account') state.noAutoPrompt = true; needSignin(o.text, o.kind === 'account'); renderAll(); return; }
      var d = dataOf(r);
      q.phase = 'failed';
      if (o.kind === 'ok' && d && L.rollDetailComplete(d.roll, rollId)) {
        var roll = maskRoll(d.roll, r.serial);
        q.phase = roll.canShowQr === true && roll.fabricChecking !== true ? 'shown' : 'blocked';
        if (q.phase === 'shown') q.item = labelItem(roll);
      }
      renderResultQr();
    });
  }
  function renderResultQr() {
    var q = state.resultQr;
    show('result-qr', !!q);
    if (!q) return;
    setText('result-qr-title', q.label + ' の QR');
    if (q.phase === 'shown' && !drawLabel('result-qr-box', q.item)) q.phase = 'cannot';
    if (q.phase !== 'shown') clearBox('result-qr-box');
    var t = { loading: '読んでいます…', blocked: Q.TEXT.noQr, failed: Q.TEXT.unconfirmed, cannot: Q.TEXT.cannotMake }[q.phase] || '';
    setText('result-qr-note', t); show('result-qr-note', t !== '');
    show('result-qr-save', q.phase === 'shown');
    show('result-qr-roll', q.phase === 'blocked');
    show('result-qr-again', q.phase === 'failed');
  }

  // ---- ラベルの一括印刷と印（段 5 の補遺 §6.3 ── 管理者と現場）----
  // rolls: 一覧の全部（絞り込みの前。生地ごとに並べ直したもの）・epoch: 一覧と組の世代・all: 印刷済みも出すか・chosen: 選び（ロール ID）・faces: 1 枚目で刷る面・top: 先頭に出す生地・wantNote: 開いたときの知らせ・
  // printing: 印刷の窓を開いている間のロール・confirm: 刷れたロールの確かめ [{ roll, on }]・stale: 読み直すまで使えない・ask: 失敗の答えに ID が無く、読み直した一覧で外すロールを確かめる・dropped: 外れたロールの番号・
  // noEpoch: 読み直した返事に世代が無く、前の一覧を残している・
  // carry: 古い一覧で照らして外した番号を、次に照らすまで出し続ける・
  // said: いま刷った分の印の結果 { text: 文, closed: 選びが全部外れて確かめが閉じたときに替える文, seq: 結果の欄に出したときの通し番号, way: 印の答えの分かれ方, seen: 人が見る画面に出した }。結果の欄が別の操作（別の操作 ID の印を含む）の文に替わっている間は、一覧の知らせに出す ── 次に刷る・送る・確かめを閉じる・（見たあとで）開き直すまで、どちらかに必ず出ている
  function freshLabels() { return { loaded: false, rolls: [], epoch: undefined, all: false, chosen: {}, faces: Q.ALL_FACES.slice(), top: null, wantNote: '', printing: null, confirm: null, stale: false, ask: false, dropped: [], reset: false, noEpoch: false, carry: false, said: null }; }
  function markWaiting() { return !!state.pending && state.pending.kind === 'markLabels'; }
  function ownWaiting() { return markWaiting() && !!state.pending.payload; } // いま刷った分の印の結果を待っている（別の操作 ID の印は、いまの確かめと関わらない ── 「刷れた」だけを止める）
  // 「印刷する」「刷れた」を押してよい土台: 通っている利用者（管理者・現場）・読み取りの途中でない・結果を待つ操作が無い・世代の付いた新しい一覧
  function labelsReady() { var lb = state.labels; return canAct() && mayPrint() && !state.navLoading && !state.pending && lb.loaded && !lb.stale && typeof lb.epoch === 'number'; }
  function clearPrint() { clear($('print-layer')); }

  // ---- 点数管理（count.js ── 計画 zc-2026-12-count）へのつなぎ。count.js が無ければ何もしない ----
  var countUi = null, countPrinting = false; // countPrinting: 点数管理のラベルを刷る中身が入っている（生地の描き直しで消さない）
  function countModules(item) {
    var content = Q.itemQrContent(cfg.pageUrl, item.itemId);
    if (content === null || typeof window.qrcode !== 'function') return null;
    try { return Q.modulesOf(content, window.qrcode); } catch (e) { return null; }
  }
  // 点数管理の要求を送る。返す: { kind, code, data, epoch, text }。サインインし直しが要る答えは、生地と同じ扱い（kind は 'signin'）
  function countCall(body) {
    if (!canAct()) return Promise.resolve({ kind: 'signin', text: L.TEXT.reauth });
    return callApi(withToken(body)).then(function (r) {
      if (!fresh(r)) return { kind: 'dropped', text: '' };
      note(r);
      var code = codeOf(r), o = L.readOutcome(r.transport, code === 'DONE' ? 'OK' : code);
      if (o.kind === 'expired' || o.kind === 'reauth' || o.kind === 'account') { if (o.kind === 'account') state.noAutoPrompt = true; needSignin(o.text, o.kind === 'account'); renderAll(); return { kind: 'signin', text: o.text }; }
      return { kind: o.kind, code: code, data: dataOf(r), epoch: r.transport === 'response' ? r.reply.epoch : undefined, text: o.text };
    });
  }
  function mountCount() {
    if (!window.ZcCount) return;
    countUi = window.ZcCount.mount({
      document: document, call: countCall, openScan: openScan, persons: persons, rememberPerson: rememberPerson, personOk: L.personOk, personText: L.personText,
      isAdmin: function () { return !!state.user && state.user.role === 'admin'; },
      confirm: function (text) { return window.confirm(text); },
      icons: window.ZC_TILE_ICONS || {}, // 入り口のボタンの絵（tile-icons.js）
      photo: { // 商品の写真: 縮める処理と、まとめて読んだ返事の確かめは生地と同じ部品
        loading: L.PHOTO_TEXT.loading, retiredLine: L.retiredLine,
        shrink: function (file) { return (typeof window.ZcShrinkPhoto === 'function' ? window.ZcShrinkPhoto : shrinkPhoto)(file); },
        read: function (r, itemId, photoId) {
          if (r.code !== 'OK') return { text: L.photoReadText(r.code ? 'response' : 'none', r.code) };
          var it = L.photosItemsOf(r.data)[photoId];
          if (it && it.fabricId === itemId && it.code === 'OK' && L.photoDataValid(it, photoId, 'thumb')) return { url: 'data:image/jpeg;base64,' + it.data };
          return { text: it && typeof it.code === 'string' && it.code !== 'OK' ? L.photoReadText('response', it.code) : L.PHOTO_TEXT.unavailable };
        },
      },
      newOperationId: function (epoch) { return L.newOperationId(epoch, Date.now(), randomBytes()); },
      cover: function (on) { // 重ねる間は、下の画面を操作できないようにする
        show('count-layer', on);
        $('topbar').inert = on;
        var main = document.querySelector ? document.querySelector('main') : null;
        if (main) main.inert = on;
      },
      badge: function (on) { setText('to-home', on ? '品目を選ぶ（点数管理の保存を確かめてください）' : '品目を選ぶ'); },
      label: function (item) { var m = countModules(item); return m ? Q.svgOf(document, item, m, measureText()) : null; },
      sheetCount: Q.sheetCount,
      print: function (faces, items) {
        clearPrint();
        countPrinting = laySheets(faces, items, function (x) { return x; }, countModules);
        if (!countPrinting) { clearPrint(); return false; } // 1 枚でも作れなければ刷らない
        try { window.print(); } catch (e) { /* 開けなかった: 案内の文を出している */ }
        return true;
      },
      printDone: function () { if (countPrinting) { countPrinting = false; clearPrint(); } },
    });
    show('to-home', true);
    $('to-home').addEventListener('click', function () { if (canAct() && !state.navLoading) countUi.home(); });
  }
  function labelShown(x) { return state.labels.all || x.labelPrintedAt === '' || x.labelDateInvalid === true; }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function chosenRolls() { var lb = state.labels; return lb.rolls.filter(function (x) { return has(lb.chosen, x.rollId) && x.labelDateInvalid !== true; }); } // 選べないロールは、選びに残っていても数えず刷らない
  // 絞り込みで見えなくなった選びを外す（見えないものを刷らない）
  function dropHidden() { var lb = state.labels; lb.rolls.forEach(function (x) { if (!labelShown(x)) delete lb.chosen[x.rollId]; }); }

  // 印刷の操作を受け口に断られた（FORBIDDEN_ROLE ── 権限が管理者でも現場でもない）: 画面・選び・印の本文を捨てる。結果を待つ印は元の操作 ID で照会する（表 甲）
  function labelsStopped() {
    show('to-labels', false);
    // 出ている印の結果の文から、管理者でない人には押せない「刷れた」・選び直しの案内を除く（表 甲の文に替える）
    var said = markSaid() ? state.labels.said : null;
    var plain = !said ? '' : said.way === 'failed' ? L.MARK_TEXT.stoppedFailed : said.way === 'unverifiable' ? L.MARK_TEXT.stoppedLost : said.way === 'notAccepted' ? said.closed || '' : '';
    if (plain !== '') resultBad('op', plain);
    state.labels = freshLabels();
    state.labelsSeq += 1;
    clearPrint();
    renderLabels();
    var p = state.pending;
    if (markWaiting()) { p.payload = null; p.label = null; afterRender(function () { if (state.pending === p && !p.inflight && p.phase !== 'sending' && canAct()) checkResult(); }); }
  }
  // want: ロール詳細・生地詳細の「QRを印刷する」から開いたときの、初めから選んでおくもの { rollId } か { fabricId }。確かめの途中なら使わない
  function openLabels(want) {
    if (!canAct() || !moveOk('listLabelRolls:')) return Promise.resolve(false);
    state.labelsWant = want && state.labels.confirm === null ? want : null;
    state.labels.reset = state.view !== 'labels' && state.labels.confirm === null; // 開き直した: 選び・面・絞り込みを初めに戻す（確かめの途中なら保つ）
    return readLabels();
  }
  // human: 人が「読み直す」を押した（読めたら、前に外れた番号を出し終える）
  function readLabels(human) {
    if (!canAct()) return Promise.resolve(false);
    if (!mayPrint()) { msg(L.TEXT.forbidden); renderAll(); return Promise.resolve(false); }
    var seq = state.labelsSeq;
    state.labels.noEpoch = false;
    state.labels.stale = true; // 新しい一覧を読めるまで、前の一覧では刷らせない・印を付けさせない（読み直しの失敗も同じ ── 段 5 の補遺 §6.3）
    return navRead({ kind: 'listLabelRolls' }, function (r) {
      if (!mayPrint()) { msg(L.TEXT.forbidden); return false; }
      var d = dataOf(r), lb = state.labels;
      if (!Q.listValid(d)) { readFailed({ kind: 'failed', text: Q.TEXT.unconfirmed }, 'listLabelRolls:'); return false; }
      // 世代が無い（結果の分からない操作がある ── その対象のロールは一覧から一時的に消えうる）: 前の一覧・選び・外した印・照らしの待ちを残し、
      // 世代の付いた一覧を読めるまで押せないままにする（§6.3「答えのあと」── Codex tg-s5-build 第1巡 B1-1）。初めて開いたときは、読むだけの一覧として出す
      var keep = !!lb.confirm || !!lb.printing || (!lb.reset && lb.loaded && (typeof lb.epoch === 'number' || Object.keys(lb.chosen).length > 0));
      if (typeof r.reply.epoch !== 'number' && keep) { lb.noEpoch = true; if (seq !== state.labelsSeq) state.afterNav = { fabricId: null }; showView('labels'); return true; }
      if (lb.reset) { var kept = lb.confirm, said = lb.said; lb = state.labels = freshLabels(); lb.confirm = kept; if (said && !said.seen && said.seq !== state.resultSeq) lb.said = said; } // 見ないうちに別の操作の文に替わった印の結果は、開き直しても出す
      lb.loaded = true;
      lb.rolls = groupByFabric(d.rolls, lb.top);
      lb.epoch = typeof r.reply.epoch === 'number' ? r.reply.epoch : undefined; // 世代は全体の状態が通常のときだけ返る
      lb.stale = seq !== state.labelsSeq;
      if (lb.stale) state.afterNav = { fabricId: null }; // 送ったあとで古くなった: もう一度読む
      // 照らす。確かめの途中は、印の結果を待つ間（送った選びを変えない）と、古くなった一覧（失敗の答えは決まったあとに読んだ一覧で照らす）を除く。
      // 確かめを出していなければ、いつも照らす ── 見えない選びを残すと、あとの一覧で戻って 30 本を超える（Codex tg-s5-build 第2巡 B2-1）
      if (!lb.confirm || (!lb.stale && !ownWaiting())) matchLabels(human);
      if (state.labelsWant && !lb.confirm) { var want = state.labelsWant; state.labelsWant = null; pickWanted(want); }
      showView('labels');
      return true;
    });
  }
  // 頼まれたロール・生地を選んでおく。その生地を一覧の先頭に出す。ロール: 印刷済みでも選ぶ（刷り直し）。生地: 未印刷のロールを上限の本数まで
  function pickWanted(want) {
    var lb = state.labels;
    var hit = lb.rolls.filter(function (x) { return want.rollId ? x.rollId === want.rollId : x.fabricId === want.fabricId; });
    if (hit.length === 0) { lb.dropped = []; lb.wantNote = want.rollId ? 'このロールは、いまラベルを印刷できません' : 'この生地に、印刷できるロールはありません'; return; }
    lb.top = hit[0].fabricId;
    lb.rolls = groupByFabric(lb.rolls, lb.top);
    var able = hit.filter(function (x) { return x.labelDateInvalid !== true; });
    var fresh1 = able.filter(function (x) { return x.labelPrintedAt === ''; });
    var pick = want.rollId ? able : fresh1.slice(0, Q.MARK_MAX);
    if (want.rollId ? pick.some(function (x) { return x.labelPrintedAt !== ''; }) : fresh1.length === 0) lb.all = true; // 印刷済みも出す
    if (!want.rollId && fresh1.length === 0) lb.wantNote = 'この生地のロールは、すべて印刷済みです。刷り直すロールを選んでください';
    if (fresh1.length > pick.length && !want.rollId) lb.wantNote = '1 回に刷れるのは ' + Q.MARK_MAX + ' 本までです。残りは、もう一度印刷してください';
    pick.forEach(function (x) { lb.chosen[x.rollId] = textOf(x.rollLabel); });
  }
  // top: 先頭に出す生地（無ければ受け取った順）
  function groupByFabric(rolls, top) {
    var order = [], by = {};
    rolls.forEach(function (x) { var k = 'f:' + x.fabricId; if (!has(by, k)) { by[k] = []; order.push(k); } by[k].push(x); });
    if (top && has(by, 'f:' + top)) order = ['f:' + top].concat(order.filter(function (k) { return k !== 'f:' + top; }));
    return order.reduce(function (a, k) { return a.concat(by[k]); }, []);
  }
  // 選びを新しい一覧に照らす。失敗の答えに ID が無かったとき（ask）は、外れたロールの文をここで決める
  function matchLabels(human) {
    var lb = state.labels, now = {};
    lb.rolls.forEach(function (x) { now['k:' + x.rollId] = x; });
    var names = [], lost = false;
    var pick = Q.reconcile(Object.keys(lb.chosen), lb.rolls);
    if (lb.confirm) {
      var c = Q.reconcile(lb.confirm.map(function (x) { return x.roll.rollId; }), lb.rolls);
      names = lb.confirm.filter(function (x) { return c.drop.indexOf(x.roll.rollId) >= 0; }).map(function (x) { return textOf(x.roll.rollLabel); });
      lost = lb.confirm.some(function (x) { return x.on && c.drop.indexOf(x.roll.rollId) >= 0; });
      lb.confirm = lb.confirm.filter(function (x) { return c.keep.indexOf(x.roll.rollId) >= 0; }).map(function (x) { return { roll: now['k:' + x.roll.rollId], on: x.on }; });
    } else names = pick.drop.map(function (id) { return lb.chosen[id]; });
    pick.drop.forEach(function (id) { delete lb.chosen[id]; });
    if (!lb.confirm) dropHidden();
    var ask = lb.ask;
    lb.ask = false;
    // 失敗の答えのあとの照らし: 外れたロールは印の結果の文で示す。ほかは一覧の知らせに番号を足す（自動の読み直しでは消さない。人が読み直したら出し終える）
    if (human && !lb.carry) lb.dropped = [];
    if (!ask) names.forEach(function (n) { if (lb.dropped.indexOf(n) < 0) lb.dropped.push(n); });
    lb.carry = lb.stale;
    if (ask) showDropped(names, lost);
    closeEmptyConfirm(lost);
  }
  // 「刷れなかった（印を付けない）」: 確かめを閉じて一覧へ戻す。照らしの待ちと「もう一度『刷れた』を」の文も、閉じた確かめと一緒に終える（B1-3）。
  // 印の結果を待つ間に一覧だけが新しくなっていることがあるので、いま選べるかをここで照らす（B1-2）。読み直せていないときも、最後に読めた一覧で照らす（見えない選びを残さない ── B2-1）
  function cancelConfirm() {
    var lb = state.labels;
    if (ownWaiting() || !lb.confirm) return;
    lb.confirm = null;
    lb.ask = false;
    if (markSaid()) result('');
    lb.said = null;
    matchLabels();
    renderAll();
  }
  function emptied(lost) { var c = state.labels.confirm; return !!c && (c.length === 0 || (lost && confirmOn() === 0)); }
  function confirmOn() { return (state.labels.confirm || []).filter(function (x) { return x.on; }).length; } // 確かめで印の付いた（送る）本数
  // 選びが全部外れた: 確かめを閉じて一覧へ戻す。出ている印の結果の文は、成否を残して「刷れた」を押す案内だけを終える（B2-2）。
  // lost: 印の付いたロールが外れた。人が印を外しておいたロールだけが残っても、送るものが無いので閉じる（残ったロールは一覧で選んだまま）
  function closeEmptyConfirm(lost) {
    var lb = state.labels;
    if (!emptied(lost)) return;
    lb.confirm = null;
    lb.ask = false;
    dropHidden();
    if (lb.said && lb.said.closed) sayMark(lb.said.closed, null);
  }
  function markSaid() { var s = state.labels.said; return !!s && s.seq === state.resultSeq; } // いま出ている結果の文は、いまの確かめの印の文か（別の操作 ID の印の文は含まない）
  // いま刷った分の印の結果の文を決める。結果の欄に別の操作の文が出ていれば上書きしない（renderLabels が一覧の知らせに出す）。now: いま届いた答えなので、必ず結果の欄に出す
  function sayMark(text, closed, now) {
    var here = now || markSaid() || $('result').textContent === '';
    if (here) resultBad('op', text);
    state.labels.said = { seq: here ? state.resultSeq : null, text: text, closed: closed, way: state.labels.said ? state.labels.said.way : 'failed', seen: false };
  }
  // 失敗の答えで外れたロールの文（names は外れたロールの番号。state.labels.confirm は外したあと）
  function showDropped(names, lost, now) {
    var gone = names.join('・') + ' ── 状態が変わりました。選びから外しました。' + L.MARK_TEXT.restoredFailed;
    if (names.length === 0) sayMark(L.MARK_TEXT.rollsNone, L.MARK_TEXT.restoredFailed, now);
    else sayMark(emptied(lost) ? gone : names.join('・') + ' ── ' + L.MARK_TEXT.rollsChanged, gone, now); // 確かめが閉じるなら「もう一度押して」と言わない
  }
  // 一覧が古くなった: 読み直すまで「印刷する」「刷れた」を止め、印刷の画面を出していれば読み直す
  function labelsReread() {
    state.labelsSeq += 1;
    state.labels.stale = true;
    if (state.view !== 'labels' || !canAct()) return;
    if (state.navLoading) { state.afterNav = { fabricId: null }; return; } // 途中の読み取りのあとで読む（runAfterNav）
    state.rereadTarget = { t: 'listLabelRolls:', nav: state.nav }; // 「読み直しています…」
    readLabels();
    state.rereadTarget = null;
  }
  function labelsSettled() { if (state.labels.loaded) labelsReread(); else state.labelsSeq += 1; } // 初めて開く途中なら、その返事を古いものとして扱う（readLabels）

  // 選んだ面へラベルを並べる（生地と点数管理で共用）。itemOf: 刷る項目、modulesOf: その QR の升（作れなければ null）。返す: 全部作れたか
  function laySheets(useFaces, items, itemOf, modulesOf) {
    var layer = $('print-layer');
    var ios = Q.isIos(window.navigator), inset = ios ? Q.IOS_SHEET.inset : 0; // iPhone は紙に余白を足すので、その分を引いて置く（label.js の IOS_SHEET）
    return Q.sheetsOf(useFaces, items).every(function (faces) {
      var sheet = document.createElement('div');
      sheet.className = 'sheet';
      if (ios) { sheet.style.width = Q.IOS_SHEET.width + 'mm'; sheet.style.height = Q.IOS_SHEET.height + 'mm'; }
      layer.appendChild(sheet);
      return faces.every(function (f) {
        var item = itemOf(f.item), m = modulesOf(item);
        if (!m) return false;
        var svg = Q.svgOf(document, item, m, measureText()), at = Q.facePos(f.face);
        svg.style.left = (at.left - inset) + 'mm'; svg.style.top = (at.top - inset) + 'mm'; svg.style.width = Q.SHEET.faceWidth + 'mm'; svg.style.height = Q.SHEET.faceHeight + 'mm';
        sheet.appendChild(svg);
        return true;
      });
    });
  }

  // 「印刷する」: 選んだロールを一覧の順に面へ並べ、ブラウザの印刷を開く
  function printLabels() {
    var lb = state.labels, items = chosenRolls();
    if (!labelsReady() || lb.confirm || lb.printing || items.length === 0 || items.length > Q.MARK_MAX || lb.faces.length === 0) return;
    result('');
    lb.dropped = []; lb.said = null; lb.wantNote = '';
    clearPrint(); countPrinting = false;
    var made = laySheets(lb.faces, items, labelItem, modulesFor);
    if (!made) { clearPrint(); resultBad('op', Q.TEXT.cannotMake); renderAll(); return; } // 1 本でも作れなければ刷らない
    lb.printing = items;
    lb.printSign = false; lb.printHint = false;
    renderAll();
    try { window.print(); } catch (e) { /* 開けなかった: 下の時間切れで知らせる */ }
    // 窓が閉じた合図（afterprint）が来ない端末でも黙り込まない: 少し待って来なければ、同じ確かめへ進む。窓が開いた合図も無ければ案内を添える
    setTimeout(function () {
      if (state.labels !== lb || lb.printing !== items) return;
      lb.printHint = !lb.printSign;
      printEnded();
    }, PRINT_WAIT_MS);
  }
  var PRINT_WAIT_MS = 3000;
  function printOpened() { state.labels.printSign = true; } // beforeprint
  function afterPrinted() { // afterprint
    var lb = state.labels;
    lb.printSign = true;
    if (lb.printHint) { lb.printHint = false; renderAll(); }
    printEnded();
  }
  // 印刷の窓が閉じた（刷ったか・やめたかは分からない）: 刷れたロールの確かめを出す。
  // ★ ここで刷る中身（print-layer）を消さない: iPhone は窓を出した時点で afterprint を出し、プリンターや用紙を選ぶとページを作り直す。先に消すと白紙になる
  //   （2026-12-22 ユーザーの実機、iOS 27.3.1）。確かめが終わったときに renderLabels が消す
  function printEnded() {
    var lb = state.labels;
    if (!lb.printing) return;
    lb.confirm = lb.printing.map(function (x) { return { roll: x, on: true }; });
    lb.printing = null;
    if (!lb.stale) matchLabels(); // 窓を開いている間に一覧が替わっていれば、いま選べないロールを外して示す
    renderAll();
  }
  // 「刷れた」: 操作 ID はここで作る
  function sendMark() {
    var lb = state.labels;
    var ids = (lb.confirm || []).filter(function (x) { return x.on; }).map(function (x) { return x.roll.rollId; });
    if (!labelsReady() || ids.length === 0 || ids.length > Q.MARK_MAX) return;
    var operationId = L.newOperationId(lb.epoch, Date.now(), randomBytes());
    lb.dropped = []; lb.said = null;
    state.pending = { kind: 'markLabels', sub: state.sub, operationId: operationId, payload: { kind: 'markLabelsPrinted', operationId: operationId, rollIds: ids }, rollIds: ids.slice(), rollId: null, flagId: null, fabricId: null,
      label: ids.length + ' 本', labelStyle: null, labelTail: '', phase: 'sending', sends: 0, seq: 0, inflight: false, transmitted: false };
    result('');
    sendSave();
  }
  // 印の答え（§6.3 の「答えの表」「分かれ方」「判じ方の順」）。どの行かは logic.js の markDecision が決め、ここは画面・選び・操作 ID を動かす
  function applyLabelOutcome(p, o, r) {
    var d = L.markDecision({ query: o.viaQuery === true, code: codeOf(r), data: dataOf(r), sent: p.rollIds || [], o: o, admin: mayPrint(), body: !!p.payload }); // admin: 印刷を使ってよい人か
    var mine = !!p.payload; // いま出している確かめの印か（端末の記録から戻した印は別の操作 ID で、いまの確かめとは関わらない）
    var text = d.text, reread = false, lb = state.labels;
    if (d.keep) p.phase = d.way === 'resendable' && p.payload ? 'resendable' : 'unknown';
    else {
      state.pending = null;
      if (d.storeKeep) storeKeep[p.operationId] = true; else delete storeKeep[p.operationId];
    }
    if (d.way === 'stopAdmin') { // 操作を拒まれた: 印刷の画面を閉じ、元の操作 ID で照会する（denyLabels が始める）
      denyLabels();
      stopAdmin();
      text = L.USER_FORBIDDEN_TEXT;
    } else if (d.way === 'success' || d.way === 'unverifiable' || d.way === 'restored') {
      if (p.payload) { lb.confirm = null; lb.chosen = {}; lb.faces = Q.ALL_FACES.slice(); lb.dropped = []; } // 送った選びを捨てる（戻した操作なら、いまの選びは別のもの）
      reread = true;
    } else if (d.way === 'notAccepted') reread = true;
    else if (d.way === 'failed' && d.byRoll) {
      reread = true;
      if (d.rollIds.length === 0) lb.ask = true; // 当たったロールが分からない: 読み直した一覧で確かめる
      else {
        var names = (lb.confirm || []).filter(function (x) { return d.rollIds.indexOf(x.roll.rollId) >= 0; }).map(function (x) { return textOf(x.roll.rollLabel); });
        lb.confirm = (lb.confirm || []).filter(function (x) { return d.rollIds.indexOf(x.roll.rollId) < 0; });
        d.rollIds.forEach(function (id) { delete lb.chosen[id]; });
        showDropped(names, true, true);
        closeEmptyConfirm(true);
        text = null;
      }
    } else if (d.way === 'failed' && lb.confirm && Q.reconcile(lb.confirm.map(function (x) { return x.roll.rollId; }), lb.rolls).drop.length > 0) reread = true; // 待つ間に一覧が替わっていた: 外れたロールを示すまで押せない（§6.3 の終わりの決まり）
    if (text !== null) {
      resultAs('op', text);
      // いま刷った分の結果として持つ（決まっていない答え・管理者でなくなったあとの答えは持たない）。別の操作 ID の印の文は持たない ── いまの確かめの照らし・閉じる操作で替えない・消さない（Codex tg-s5-build 第3巡 B3-1）
      if (mine) state.labels.said = d.keep || d.way === 'stopped' ? null : { seq: state.resultSeq, text: text, closed: d.closedText, way: d.way, seen: false };
      if (d.bad) markBad(); else if (d.way === 'success' || d.way === 'stopped') markOk();
    }
    if (d.way === 'signin') { if (o.auth === 'account') state.noAutoPrompt = true; needSignin(o.text, o.auth === 'account'); } else msg('');
    if (d.way === 'success') {
      var seqNow = state.resultSeq;
      setTimeout(function () { if (state.resultSeq === seqNow) { if (markSaid()) state.labels.said = null; result(''); renderAll(); } }, SUCCESS_SHOW_MS);
    }
    if (reread) labelsReread();
    if (d.queryNow) checkResult(); // 管理者でなくなったあとに届いた答え: 操作 ID を持ったまま照会する
    nextAside();
    renderAll();
  }

  // 一覧の行（チェックの欄・番号・入荷日・印刷の日）。印と押せる・押せないは syncChecks が合わせる
  function labelRow(x, on) {
    var lab = document.createElement('label'); lab.className = 'check';
    var box = document.createElement('input'); box.type = 'checkbox'; box.setAttribute('data-roll', x.rollId);
    box.addEventListener('change', function () { on(box.checked === true); });
    lab.appendChild(box);
    var add = function (text, cls) { if (text === '') return; var s = document.createElement(cls === null ? 'strong' : 'span'); if (cls) s.className = cls; s.textContent = text; lab.appendChild(s); };
    add(textOf(x.rollLabel), null);
    add(textOf(x.receivedDate) === '' ? '' : '入荷 ' + textOf(x.receivedDate), 'sub');
    add(textOf(x.supplier).trim(), 'sub'); // 仕入先はロールごとの値なので、生地の見出しでなく行に出す（V-1 ②）
    if (x.labelDateInvalid === true) add('印刷の日時を読めません（確認の一覧で確かめてください）', 'tag amber');
    else if (x.labelPrintedAt !== '') add('印刷済み ' + Q.printedText(x.labelPrintedAt), 'tag gray');
    return { el: lab, box: box, id: x.rollId, bad: x.labelDateInvalid === true };
  }
  function drawRows(listId, rolls, on) {
    var ul = $(listId), rows = [], li = null, fid = null;
    clear(ul);
    rolls.forEach(function (x) {
      if (li === null || fid !== x.fabricId) {
        fid = x.fabricId;
        li = document.createElement('li');
        var t = document.createElement('h3'); t.textContent = textOf(x.fabricName) === '' ? '（生地名なし）' : textOf(x.fabricName); li.appendChild(t);
        var sub = textOf(x.color);
        if (sub !== '') { var s2 = document.createElement('p'); s2.className = 'sub'; s2.textContent = sub; li.appendChild(s2); }
        ul.appendChild(li);
      }
      var row = labelRow(x, function (v) { on(x, v); });
      li.appendChild(row.el);
      rows.push(row);
    });
    return rows;
  }
  var labelRows = { pickKey: null, pick: [], confKey: null, conf: [] }; // 出している行（中身が替わったときだけ描き直す）
  function renderLabels() {
    var lb = state.labels;
    if (!lb.printing && !lb.confirm && !countPrinting) clearPrint(); // 刷る中身は、確かめが終わるまで残す（printEnded の注）
    var conf = lb.confirm, waiting = ownWaiting(), ready = labelsReady();
    $('labels-f-new').checked = !lb.all; $('labels-f-all').checked = lb.all;
    Q.ALL_FACES.forEach(function (f) { var c = $('labels-face-' + f); c.checked = lb.faces.indexOf(f) >= 0; c.disabled = !!lb.printing; });
    // 選ぶ一覧
    var visible = conf ? [] : lb.rolls.filter(labelShown);
    if (labelRows.pickKey === null || labelRows.pickKey.length !== visible.length || visible.some(function (x, i) { return labelRows.pickKey[i] !== x; })) {
      labelRows.pickKey = visible;
      labelRows.pick = drawRows('labels-list', visible, function (x, v) {
        var now = state.labels;
        if (v && chosenRolls().length < Q.MARK_MAX) { now.chosen[x.rollId] = textOf(x.rollLabel); now.dropped = now.dropped.filter(function (n) { return n !== textOf(x.rollLabel); }); } else delete now.chosen[x.rollId];
        renderLabels();
      });
    }
    var n = chosenRolls().length;
    labelRows.pick.forEach(function (w) { var on = has(lb.chosen, w.id) && !w.bad; w.box.checked = on; w.box.disabled = w.bad || !!lb.printing || (!on && n >= Q.MARK_MAX); });
    setText('labels-count', n + ' 本 ／ ' + Q.sheetCount(lb.faces, n) + ' 枚');
    var empty = !conf && lb.loaded && visible.length === 0 ? (lb.all ? '印刷できるロールがありません' : '未印刷のロールはありません') : '';
    setText('labels-empty', empty); show('labels-empty', empty !== '');
    $('labels-print').disabled = !ready || n === 0 || !!lb.printing || lb.faces.length === 0;
    // 刷れたロールの確かめ
    var cr = conf ? conf.map(function (x) { return x.roll; }) : [];
    if (labelRows.confKey === null || labelRows.confKey.length !== cr.length || cr.some(function (x, i) { return labelRows.confKey[i] !== x; })) {
      labelRows.confKey = cr;
      labelRows.conf = drawRows('labels-confirm-list', cr, function (x, v) {
        (state.labels.confirm || []).forEach(function (c) { if (c.roll.rollId === x.rollId && !ownWaiting()) c.on = v; });
        renderLabels();
      });
    }
    var onCount = 0;
    labelRows.conf.forEach(function (w, i) { var c = conf[i]; if (c.on) onCount += 1; w.box.checked = c.on; w.box.disabled = waiting; });
    show('labels-pick', !conf); show('labels-pick-dock', !conf);
    show('labels-confirm', !!conf); show('labels-confirm-dock', !!conf);
    $('labels-done').disabled = !ready || onCount === 0;
    $('labels-cancel').disabled = waiting;
    // 使えない理由と、外れたロール
    var reading = state.navLoading && state.navTarget === 'listLabelRolls:';
    var notes = [];
    if (!conf && lb.wantNote !== '') notes.push(lb.wantNote);
    if (!conf && lb.loaded && lb.faces.length === 0) notes.push('刷る面を 1 つ以上選んでください');
    if (lb.dropped.length > 0) notes.push(lb.dropped.join('・') + ' ── 状態が変わったため、選びから外しました');
    if (lb.said && !markSaid()) { notes.push('いま刷った分: ' + lb.said.text); if (state.view === 'labels') lb.said.seen = true; }
    if (lb.loaded && !reading) {
      if (state.pending) { if (state.pending.phase !== 'sending') notes.push(Q.TEXT.waiting); }
      else if (lb.stale) { if (lb.noEpoch) notes.push(Q.TEXT.noEpoch); notes.push(Q.TEXT.notReread); }
      else if (typeof lb.epoch !== 'number') notes.push(Q.TEXT.noEpoch);
    }
    if (conf && lb.printHint) notes.unshift(Q.TEXT.printNoSign);
    setText('labels-note', notes.join('\n')); show('labels-note', notes.length > 0);
    $('labels-reload').disabled = !canAct() || state.navLoading;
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
    setText('pending-text', '結果を確かめていない' + L.writeNoun(p.kind) + 'があります' + (p.label && canAct() ? '（' + pendLabel(p) + '）' : '') + (p.phase === 'resendable' && p.payload && pendingHeld(p) ? '。この生地は確認中のため、確認が済むまで送り直せません' : '') + (storeKind(p.kind) && storeOk[p.operationId] === true ? '。このページを閉じても、次に同じアカウントで開いたときに確かめます。' : '。このページを閉じると確かめられなくなります。')); // 「閉じても確かめる」と言えるのは端末に残せるときだけ（C-2 の 1-3）
    $('check').disabled = p.inflight || !canAct(); // サインインが通るまで照会しない（区切り）
    show('pending-sending', p.inflight); // 押した瞬間の手ごたえ（AC-U-I-10）
    show('resend', p.phase === 'resendable' && !!p.payload);
    $('resend').disabled = p.inflight || !canAct() || pendingHeld(p); // 印の間は押せない（§8.6 の 5）
    var openRollOn = !!p.rollId && !(state.view === 'roll' && state.roll && state.roll.rollId === p.rollId);
    var openFabricOn = !p.rollId && !!p.fabricId && !(state.view === 'fabric' && state.fabricId === p.fabricId) && state.view !== 'intake';
    setText('pending-open', openRollOn ? 'そのロールを開く' : 'その生地を開く');
    show('pending-open', openRollOn || openFabricOn);
    $('pending-open').disabled = !canAct();
  }
  function renderDetails() {
    setText('detail-text', '符号: ' + textOf(state.last.code) + '\n受け口の版: ' + textOf(state.last.v) + '\n操作 ID: ' + textOf(state.last.operationId) +
      (state.roll ? '\nロール: ' + textOf(state.roll.rollId) + '（更新番号 ' + textOf(state.roll.version) + '・世代 ' + textOf(state.rollEpoch) + '）' : '') + topProbe());
  }
  // 上の帯のボタンが押せる状態か（「詳しく」に出すだけ。iPhone で押せなくなった件の確かめ ── 2026-12-21）:
  // 出ているボタンの真ん中で、いちばん手前にある部品がそのボタンかを見る。別の部品なら、その名前を出す。ページの外から足された窓（iframe）の数と位置も出す
  function topProbe() {
    var bar = $('topbar');
    if (typeof document.elementFromPoint !== 'function' || typeof bar.querySelectorAll !== 'function') return '';
    var out = [];
    Array.prototype.forEach.call(bar.querySelectorAll('button'), function (b) {
      var r = b.getBoundingClientRect();
      if (!r.width) return;
      var e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      out.push(b.id + ' ' + (e && b.contains(e) ? '○' : '×（' + (e ? e.tagName + '#' + e.id : '画面の外') + '）') + (b.disabled ? '・無効' : ''));
    });
    var frames = Array.prototype.filter.call(document.body.children, function (e) { return e.tagName === 'IFRAME' || /^credential_picker/.test(e.id); }).map(function (e) {
      var r = e.getBoundingClientRect();
      return e.id + ' ' + [r.left, r.top, r.width, r.height].map(Math.round).join(',');
    });
    return '\n上のボタン: ' + (out.join('／') || '無し') + '\n外の窓: ' + (frames.join('／') || '無し') + '\n開き方: ' + (window.navigator.standalone ? 'ホーム画面' : 'ブラウザ');
  }
  function renderFooter() {
    setText('version', '画面 ' + L.UI_VERSION + '　受け口 ' + (state.last.v || '─'));
  }
  function renderAll() { renderTopbar(); refreshResultName(); renderRoll(); renderIntake(); if (state.view === 'users') renderUsers(); renderScan(); renderLabels(); if (state.view === 'fabric') { renderFabricButtons(); renderPhotoButtons(); } if (state.view === 'master') renderMaster(); pumpPhotos(); storeSync(); renderPendingBar(); renderNotice(); renderHistoryButtons(); renderFlags(); renderDetails(); fitDock(); }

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
      t.textContent = n.base + (n.label ? '（' + pendLabel(n) + '）' : ''); // 名前は出すときに印を見る（§8.6 の 6 (e)）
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
    if (isRetireKind(a.kind)) return typeof a.rollId === 'string' && a.rollId !== '' && typeof a.version === 'number' && isFinite(a.version) && Math.floor(a.version) === a.version && a.version >= 0 && (a.kind === 'unretire' || Object.prototype.hasOwnProperty.call(L.RETIRE_MODES, a.mode)); // ロール ID・送ったときの更新番号・廃棄か取消か（§29.1）
    if (a.kind === 'fabricRegister') return true; // 登録は生地 ID が決まる前（対象は結果で分かる）
    if (L.isS4Kind(a.kind)) return typeof a.fabricId === 'string' && a.fabricId !== ''; // 段 4 の 7 つは生地を対象に（段 4 の補遺 §7）
    if (a.kind === 'userAdd') return true; // 足すは相手の ID が決まる前
    if (a.kind === 'markLabels') return Array.isArray(a.rollIds) && a.rollIds.length >= 1 && a.rollIds.length <= Q.MARK_MAX && a.rollIds.every(function (x) { return typeof x === 'string' && x !== '' && x.length <= 64; }) && a.rollIds.every(function (x, i) { return a.rollIds.indexOf(x) === i; }); // 印: 送った並び。空でない・64 字まで・重なりなし（段 5 の補遺 §6.3）
    if (a.kind === 'userEdit') return typeof a.userId === 'string' && a.userId !== ''; // 直すは相手の利用者 ID（段 4 の補遺 第3部 §40）
    return true;
  }
  function storeItem(a) { if (a.kind === 'markLabels') return { sub: a.sub, operationId: a.operationId, kind: a.kind, rollIds: a.rollIds }; // 印は操作 ID・本人・種類・rollIds だけ
    if (L.isUserKind(a.kind)) return { sub: a.sub, operationId: a.operationId, kind: a.kind, label: null, rollId: null, userId: a.kind === 'userEdit' ? a.userId || null : null }; // 利用者は操作 ID・本人・種類・対象だけ（名前も残さない ── §40）
    var o = { sub: a.sub, operationId: a.operationId, kind: a.kind, label: a.label || null, rollId: a.rollId || null }; if (a.kind === 'resolve') o.flagId = a.flagId || null; if (L.isS4Kind(a.kind)) o.fabricId = a.fabricId || null; if (isRetireKind(a.kind)) { o.version = typeof a.version === 'number' ? a.version : null; if (a.kind === 'retire') o.mode = a.mode || null; } return o; } // 廃棄・取消・戻しは更新番号と mode だけを足す（理由の文は残さない ── §29.1） // 本文（写真の画像を含む）は残さない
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
      state.aside.push({ sub: a.sub, operationId: a.operationId, kind: a.kind, label: typeof a.label === 'string' ? a.label : null, rollId: typeof a.rollId === 'string' ? a.rollId : null, flagId: typeof a.flagId === 'string' ? a.flagId : null, fabricId: typeof a.fabricId === 'string' ? a.fabricId : null, version: isRetireKind(a.kind) ? a.version : null, mode: a.kind === 'retire' ? a.mode : null, userId: typeof a.userId === 'string' ? a.userId : null, rollIds: a.kind === 'markLabels' ? a.rollIds : null, fromStore: true });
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
    $('fabric-history').disabled = !canAct() || !state.fabricId || !shownFabricUsable(); // 印の間・8 を満たさない詳細では生地の履歴を読まない（§8.6 の 5・8）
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
      // 1 件を 1 枚のカードに、2 行で（E-42）。項目は historyLineText と同じ（落とさない）
      var hp = L.historyParts(it, where === 'fabric');
      var l1 = document.createElement('div'); l1.className = 'hist-l1';
      // 日時・ロール番号（生地の履歴）・札・前→後 の順。在る項目だけを出す（札の位置を項目の数で決めない）
      var addSpan = function (x, cls) { if (!x) return; var sp = document.createElement('span'); if (cls) sp.className = cls; sp.textContent = x; l1.appendChild(sp); };
      addSpan(hp.at); addSpan(hp.label); addSpan(hp.type, 'tag'); addSpan(hp.nums);
      li.appendChild(l1);
      if (hp.l2.length > 0) { var l2 = document.createElement('div'); l2.className = 'hist-l2 sub'; l2.textContent = hp.l2.join('　'); li.appendChild(l2); }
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
    if (!id || (where === 'fabric' && !shownFabricUsable())) return Promise.resolve(false); // 印の間・8 を満たさない詳細では生地の履歴を読まない（§8.6 の 5・8）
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
      var still = where === 'roll' ? (state.view === 'roll' && !!state.roll && state.roll.rollId === id) : (state.view === 'fabric' && state.fabricId === id && fabricUsable(id, r.serial)); // 生地の履歴は 8 を満たす返事だけ（§8.6 の 8）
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
          if (rr === true || rr === 'pending') resultBad('read', '履歴の続きの位置が見つからないか、食い違いがあります。ロールと履歴を読み直します');
          else if (rr === 'cleared') resultBad('read', '履歴の続きの位置が見つからないか、食い違いがあります。履歴を閉じました');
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

  // ---- ロールの丸ごとの廃棄・誤登録の取消・その戻し（段 4 の補遺 第2部 §29・§29.1）----
  function isRetireKind(kind) { return kind === 'retire' || kind === 'unretire'; }
  function freshDw() { return { items: [], unidentified: 0, loaded: false }; }
  // 閉じていた欄を開いたら、欄の頭まで送る（基準 AC-U-DW-4 ── 生地マスタの欄と同じ作り。ロール詳細へ移ってきたときは移りの送り位置のまま）
  function scrollOnOpen(id, on, done) {
    if (!on || !$(id).hidden || state.scrollMoving === state.view) return;
    afterRender(function () { var el = $(id); if (!el.hidden && typeof el.scrollIntoView === 'function') { el.scrollIntoView({ block: 'start' }); if (done) done(); } });
  }
  // 復元の欄（H-1 ── 基準 AC-U-DW-5）: 開いて欄の頭へ送ったときの位置と理由の欄を控え、中身（プレビュー）が届いて描いたあとに、もう 1 回だけ送る。
  // その間に画面の位置が変わった・理由を打ち始めていたら送らない（人が動かした ── 2026-12-17 ユーザー、P0 の問い 5 A）
  var restoreScrollMark = null;
  function restoreScrollAgain(seq) {
    var m = restoreScrollMark;
    restoreScrollMark = null; // 1 回だけ
    if (!m || m.seq !== seq) return;
    afterRender(function () {
      var rs = state.restore, el = $('restore-form');
      if (!rs || rs.seq !== seq || el.hidden || state.view !== 'roll') return;
      if (pageScrollY() !== m.y || rs.reason !== m.reason) return;
      if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start' });
    });
  }
  // 押せない: 送れない・読み取りの途中・道具・結果を待つ操作がある・新しく読めていない（世代が無い）・管理者の操作を拒まれた
  function retireLocked() {
    var roll = state.roll;
    return !canAct() || !roll || state.view !== 'roll' || editLocked() || !!state.pending || busySaving() || typeof state.rollEpoch !== 'number' ||
      !state.adminAllowed || (devStaleRoll !== null && devStaleRoll === roll.rollId);
  }
  // 入力を閉じる（このロールの廃棄・取消・戻しの結果を待つ間は持つ）
  function dropRetire() {
    var rt = state.retire, p = state.pending;
    if (rt && p && isRetireKind(p.kind) && p.rollId === rt.rollId) return;
    state.retire = null;
    $('retire-reason').value = '';
    $('retire-person').value = '';
  }
  // 欄を開く（mode: discard・cancel は受け口の印 canRetire、unretire は canUnretire のときだけ）
  function openRetire(mode) {
    var roll = state.roll;
    if (retireLocked() || !L.retireForm(mode)) return;
    if (mode === 'unretire' ? roll.canUnretire !== true : roll.canRetire !== true) return;
    var keep = state.retire && state.retire.rollId === roll.rollId && state.retire.mode === mode ? state.retire : null;
    state.retire = { rollId: roll.rollId, mode: mode, reason: keep ? keep.reason : '', person: keep ? keep.person : '' };
    renderRoll();
  }
  function closeRetire() {
    var rt = state.retire, p = state.pending;
    if (!rt || (p && isRetireKind(p.kind) && p.rollId === rt.rollId)) return;
    dropRetire();
    renderRoll();
  }
  function renderRetire(roll) {
    var admin = !!roll && state.adminAllowed && state.view === 'roll';
    var canR = admin && roll.canRetire === true, canU = admin && roll.canUnretire === true;
    show('retire-row', canR || canU);
    show('retire-discard-open', canR); show('retire-cancel-open', canR); show('unretire-open', canU);
    var locked = retireLocked();
    ['retire-discard-open', 'retire-cancel-open', 'unretire-open'].forEach(function (id) { $(id).disabled = locked; });
    var rt = state.retire;
    var on = !!rt && !!roll && rt.rollId === roll.rollId && state.view === 'roll';
    scrollOnOpen('retire-form', on);
    show('retire-form', on);
    if (!on) return;
    var f = L.retireForm(rt.mode);
    setText('retire-title', f.title);
    setText('retire-reason-label', L.retireReasonLabel(rt.mode));
    setText('retire-send', f.send);
    var pendingThis = !!state.pending && isRetireKind(state.pending.kind) && state.pending.rollId === rt.rollId;
    var ta = $('retire-reason');
    if (ta.value !== rt.reason) ta.value = rt.reason;
    ta.disabled = pendingThis || !canAct();
    renderPerson('retire-', rt.mode === 'discard', '廃棄者', rt.person || '', ta.disabled, setRetirePerson); // 丸ごと廃棄だけ名前が必須
    var problem = pendingThis ? '結果を待っています（変えられません）' : '';
    setText('retire-problem', problem);
    show('retire-problem', !!problem);
    $('retire-send').disabled = locked || !L.retireReasonOk(rt.mode, rt.reason) || (rt.mode === 'discard' && !L.personOk(rt.person)) || (rt.mode === 'unretire' ? roll.canUnretire !== true : roll.canRetire !== true);
    $('retire-cancel').disabled = pendingThis;
  }
  function sendRetire() {
    var rt = state.retire, roll = state.roll;
    if (!rt || !roll || roll.rollId !== rt.rollId || retireLocked() || !L.retireReasonOk(rt.mode, rt.reason) || (rt.mode === 'discard' && !L.personOk(rt.person)) || typeof roll.version !== 'number') return;
    if (rt.mode === 'unretire' ? roll.canUnretire !== true : roll.canRetire !== true) return;
    if (!window.confirm(L.retireConfirmText(rt.mode, roll.deleteWaitDays))) return; // 確かめの窓（§29 ── ★ 文は案）
    var operationId = L.newOperationId(state.rollEpoch, Date.now(), randomBytes());
    var payload = L.retirePayload(operationId, roll, rt.mode, rt.reason, rt.person);
    if (payload.person) rememberPerson(payload.person);
    var kind = rt.mode === 'unretire' ? 'unretire' : 'retire';
    state.pending = { kind: kind, sub: state.sub, operationId: operationId, payload: payload, rollId: roll.rollId, fabricId: roll.fabricId || null, label: fabricNameOf(maskRoll(roll, state.rollSerial)) + ' ' + textOf(roll.rollLabel), labelStyle: 'name', labelTail: ' ' + textOf(roll.rollLabel), version: roll.version, mode: kind === 'retire' ? rt.mode : null, phase: 'sending', sends: 0, seq: 0, inflight: false, transmitted: false };
    result('');
    sendSave(); // 返事を待つ間もロール詳細に残る（訂正・編集・復元と同じ）
  }
  // 手放したあと（§29 の表と §29.1）: 入れた理由を消すか、ロールを読み直すかを決める。返す: 読み直すロールの ID か null
  var RETIRE_DROP_REREAD = ['RETIRED', 'NOT_RETIRED', 'DELETE_WAIT']; // 状態が変わった: 理由を消して読み直す
  function retireAfterFail(p, o, code) {
    var rt = state.retire;
    var mine = !!rt && rt.rollId === p.rollId;
    if (o.outcome === 'failed' && RETIRE_DROP_REREAD.indexOf(code) >= 0) { if (mine) dropRetire(); return p.rollId; }
    if (o.outcome === 'failed' && code === 'VERSION_CONFLICT') return p.rollId; // 理由を残して読み直す（読み直した更新番号で送り直せる）
    if (o.outcome === 'unverifiable' || o.outcome === 'mismatch') { if (mine) dropRetire(); return null; } // 効いたか分からない: 理由を消す（読み直しは refreshAfterWrite の表）
    return null; // ほかの確定の失敗・受付の前の拒否: 理由を残す・読み直さない
  }
  function rereadRetireRoll(rollId) {
    if (!rollId || !canAct() || state.view !== 'roll' || !state.roll || state.roll.rollId !== rollId || state.navLoading) return;
    openRoll(rollId);
  }

  // ---- 削除待ちの一覧（段 4 の補遺 第2部 §26・基準 AC-U-DW-1 ── 管理者だけ）----
  function openDeleteWait() {
    if (!canAct() || !moveOk('listDeleteWait:')) return Promise.resolve(false);
    return readDeleteWait();
  }
  function readDeleteWait() {
    if (!canAct()) return Promise.resolve(false);
    if (!state.adminAllowed) { msg(L.TEXT.forbidden); renderAll(); return Promise.resolve(false); } // 管理者の操作を拒まれたあとは送らない（生地マスタと同じ）
    return navRead({ kind: 'listDeleteWait' }, function (r) {
      if (!state.adminAllowed) { msg(L.TEXT.forbidden); return false; }
      var d = dataOf(r);
      if (!L.deleteWaitDataValid(d)) { readFailed(L.readOutcome('unexpected')); return false; }
      var dwRows = L.deleteWaitRows(d);
      state.dw = { items: dwRows.items, unidentified: dwRows.unidentified, loaded: true };
      showView('deletewait');
      renderDeleteWait();
      return true;
    });
  }
  function renderDeleteWait() {
    var list = $('dw-list');
    clear(list);
    var dw = state.dw;
    dw.items.forEach(function (x) {
      var ln = L.deleteWaitLine(x);
      var li = document.createElement('li');
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'rowbtn roll-row';
      var left = document.createElement('span');
      var top = document.createElement('span'); top.className = 'row';
      var lab = document.createElement('strong'); lab.textContent = ln.label;
      var tag = document.createElement('span'); tag.className = 'tag ' + (x.status === 'needs_review' ? 'amber' : 'gray'); tag.textContent = ln.tag; // 札（見た目の基準 第5版の部品 ── 新しい部品を作らない）
      top.appendChild(lab); top.appendChild(tag);
      left.appendChild(top);
      if (ln.name !== '') { var nm = document.createElement('span'); nm.className = 'sub'; nm.textContent = ln.name; left.appendChild(nm); }
      var amt = document.createElement('span'); amt.className = 'sub'; amt.textContent = ln.days;
      var chev = document.createElement('span'); chev.className = 'chev'; chev.textContent = '›'; chev.setAttribute('aria-hidden', 'true');
      b.appendChild(left); b.appendChild(amt); b.appendChild(chev);
      b.addEventListener('click', function () { b.className = 'rowbtn roll-row pressed'; openRoll(x.rollId); });
      li.appendChild(b);
      list.appendChild(li);
    });
    var note = dw.loaded && dw.items.length === 0 && dw.unidentified === 0 ? '削除待ちのロールはありません' : '';
    setText('dw-note', note);
    show('dw-note', note !== '');
    var odd = L.unidentifiedText(dw.unidentified); // ID を読めないロール: 押せる行にせず、本数だけ
    setText('dw-unidentified', odd);
    show('dw-unidentified', odd !== '');
  }

  // ---- 夜の処理（段 6 の補遺 第1部 §6.3 ── 管理者だけ）----
  // 一覧の上の注意の帯の材料は、サインインと生地一覧の返事に添えてある（往復を増やさない）。新しい要求の返事だけを使う
  function seeJobsNotice(d, serial) {
    if (serial < state.jobs.noticeSerial) return;
    state.jobs.noticeSerial = serial;
    state.jobs.notice = d.jobsNotice || null; // 添えていない返事（現場・古い受け口）: 帯を出さない
    renderJobsBand();
  }
  function renderJobsBand() {
    var texts = state.adminAllowed ? L.jobsNoticeTexts(state.jobs.notice) : [];
    setText('jobs-band', texts.length ? texts.join('\n') + '\n（押すと「夜の処理」を開きます）' : '');
    show('jobs-band', texts.length > 0);
  }
  // 欄の中身を消す。all: 帯の材料も消す（本人の区切り・管理者の操作を拒まれた）
  function clearJobs(all) {
    var j = state.jobs;
    j.seq += 1; j.data = null; j.note = '';
    if (all || !state.adminAllowed) { j.notice = null; j.jump = false; }
    renderJobs();
    renderJobsBand();
  }
  function loadJobs() {
    var j = state.jobs;
    if (!canAct() || state.view !== 'admin') return Promise.resolve(false);
    j.seq += 1;
    var seq = j.seq;
    j.note = '夜の処理の記録を読んでいます…';
    renderJobs();
    return callApi(withToken({ kind: 'listJobs' })).then(function (r) {
      if (!fresh(r) || j.seq !== seq || state.view !== 'admin') return false;
      note(r);
      var o = L.readOutcome(r.transport, codeOf(r));
      var d = dataOf(r);
      if (o.kind === 'ok' && !L.jobsDataValid(d)) o = L.readOutcome('unexpected');
      if (o.kind !== 'ok') {
        j.note = '夜の処理の記録を読めませんでした。' + o.text;
        if (o.kind === 'expired' || o.kind === 'reauth') needSignin(o.text);
        else if (o.kind === 'forbidden') denyAdmin();
        renderAll();
        renderJobs();
        return false;
      }
      j.data = d;
      j.note = d.skippedRows > 0 ? '読めない記録が ' + String(d.skippedRows) + ' 行あります' : '';
      if (d.notice) j.notice = d.notice;
      renderJobs();
      if (j.jump) { // 帯から開いた: 欄の頭まで送る（1 回だけ）
        j.jump = false;
        afterRender(function () { var el = $('jobs-heading'); if (state.view === 'admin' && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start' }); });
      }
      return true;
    });
  }
  function renderJobs() {
    var ul = $('jobs-list');
    clear(ul);
    (state.jobs.data ? L.jobsLines(state.jobs.data) : []).forEach(function (x) {
      var li = document.createElement('li');
      var div = document.createElement('div');
      div.style.padding = '6px 10px';
      var add = function (tag, text, cls) { var e = document.createElement(tag); e.textContent = text; e.style.display = 'block'; if (cls) e.className = cls; div.appendChild(e); };
      add('strong', x.title);
      x.warn.forEach(function (t) { add('span', t, 'jobs-warn'); });
      x.lines.forEach(function (t) { add('span', t, 'sub'); });
      li.appendChild(div);
      ul.appendChild(li);
    });
    setText('jobs-note', state.jobs.note);
    show('jobs-note', state.jobs.note !== '');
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
          resultBad('read', '見つからないか、食い違いがあります');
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
      restoreScrollAgain(seq); // 中身が届いて欄が伸びたあと、もう 1 回だけ欄の頭へ（H-1 ── AC-U-DW-5）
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
    if (on) { var rsSeq = rs.seq; scrollOnOpen('restore-form', on, function () { var r2 = state.restore; restoreScrollMark = r2 && r2.seq === rsSeq ? { seq: rsSeq, y: pageScrollY(), reason: r2.reason } : null; }); } // 開いたら欄の頭まで送る（基準 AC-U-DW-4）。位置を控える（AC-U-DW-5）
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
    state.pending = { kind: 'restore', sub: state.sub, operationId: operationId, payload: payload, rollId: rs.rollId, fabricId: roll.fabricId || null, label: fabricNameOf(maskRoll(roll, state.rollSerial)) + ' ' + textOf(roll.rollLabel), labelStyle: 'name', labelTail: ' ' + textOf(roll.rollLabel), base: roll.remainingUnits, phase: 'sending', sends: 0, seq: 0, inflight: false, transmitted: false };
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
      var flagSerial = r.serial;
      fl.items = fl.items.concat(d.flags.map(function (x) { var o = {}; Object.keys(x).forEach(function (k) { o[k] = x[k]; }); o.readSerial = flagSerial; return o; })); // 行ごとに読んだ要求の番号（「もっと見る」の分はその要求 ── §8.6 の 8）
      if (fl.form) fl.items.forEach(function (x) { if (x.flagId === fl.form.flagId) fl.form.flag = x; }); // 選んでいる印の見出しも、新しく読んだ行で出す
      fl.more = d.more;
      fl.epoch = typeof r.reply.epoch === 'number' ? r.reply.epoch : undefined; // 確認済みにするの操作 ID はこの世代で作る
      fl.note = fl.items.length === 0 ? '要確認の印はありません' : '';
      if (fl.form && !fl.items.some(function (f) { return f.flagId === fl.form.flagId && L.flagResolvable(f); }) && !(state.pending && state.pending.kind === 'resolve')) fl.form = null; // 選んでいた印が一覧に無い・押せない
      renderAll();
      return true;
    });
  }
  // 要確認の印の一覧の行（§8.6 の 8）: 受け口が確認中の印を付けた行は「確認中の生地」（flagLines）。印の無い通常の行は、その行を読んだ要求の番号が、
  // どれかの生地の「最後に印を立てた時点の番号」以前なら、生地名の代わりに「生地名は読み直すと出ます」（外れても、読み直すまで伏せたまま）
  var FLAG_NAME_LATER = '生地名は読み直すと出ます';
  function flagView(f) {
    if (!f || f.fabricChecking === true || f.rollMissing === true) return f;
    var maxAt = null;
    Object.keys(state.markAt).forEach(function (k) { var v = state.markAt[k]; if (typeof v === 'number' && (maxAt === null || v > maxAt)) maxAt = v; });
    if (maxAt === null || (typeof f.readSerial === 'number' && f.readSerial > maxAt)) return f;
    var o = {};
    Object.keys(f).forEach(function (k) { o[k] = f[k]; });
    o.fabricName = FLAG_NAME_LATER;
    return o;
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
      div.textContent = L.flagLines(flagView(f)).join('\n');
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
    if (fm.flag) fm.label = L.flagLines(flagView(fm.flag))[0]; // 出すときに 8 で決める（印が立ったら、その場で伏せる ── §8.6 の 6 (c)）
    setText('flag-target', fm.label + (pend ? '　── 結果を待っています' : typeof fl.epoch !== 'number' ? '　── いまは確認済みにできません（確かめの要る操作が先です）' : ''));
    var ta = $('flag-memo');
    if (ta.value !== fl.memo) ta.value = fl.memo;
    ta.disabled = pend || !canAct();
    $('flag-send').disabled = lock || typeof fl.epoch !== 'number' || !L.reasonOk(fl.memo);
    $('flag-cancel').disabled = pend;
  }
  function openFlagForm(f) {
    if (flagLocked() || !L.flagResolvable(f)) return;
    state.flags.form = { flagId: f.flagId, flag: f, label: L.flagLines(flagView(f))[0] };
    state.flags.memo = '';
    renderAll();
  }
  function sendResolve() {
    var fl = state.flags, fm = fl.form;
    if (!fm || flagLocked() || typeof fl.epoch !== 'number' || !L.reasonOk(fl.memo)) return;
    var operationId = L.newOperationId(fl.epoch, Date.now(), randomBytes());
    state.pending = { kind: 'resolve', sub: state.sub, operationId: operationId, payload: L.resolvePayload(operationId, fm.flagId, fl.memo), rollId: null, flagId: fm.flagId, fabricId: null, flagRow: fm.flag || null, label: fm.label, phase: 'sending', sends: 0, seq: 0, inflight: false, transmitted: false };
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
    resultAs('op', text);
    markOutcome(o, p);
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
    return L.savePayload({ operationId: opId, roll: state.roll, adjusted: dr.adjusted, chosen: dr.chosen, person: L.personOk(dr.person) ? dr.person : '開発用の試し', reason: dr.reason });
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
      var body = L.savePayload({ operationId: opId, roll: { rollId: rid, version: cur.version, remainingUnits: cur.remaining }, adjusted: cur.remaining - 1, chosen: 'use', person: '開発用の試し', reason: '' });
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
    bindGuide();
    mountCount();
    $('list-search').addEventListener('input', function () { applySearch(); });
    $('list-supplier').addEventListener('change', function () { applySearch(); });
    $('list-instock').addEventListener('click', function () { var b = $('list-instock'); b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true'); applySearch(); });
    if (window.addEventListener) window.addEventListener('resize', fitDock);
    $('list-reload').addEventListener('click', function () { loadList(); });
    $('to-admin').addEventListener('click', function () { state.jobs.jump = false; openAdmin(); }); // 帯から開けなかったあとの印を残さない
    $('fabric-back').addEventListener('click', function () { loadList(); });
    $('roll-back').addEventListener('click', function () { if (state.rollFrom === 'deletewait' && state.adminAllowed) openDeleteWait(); else if (state.fabricId) openFabric(state.fabricId); else loadList(); }); // 削除待ちの一覧から開いたら一覧へ戻って読み直す（§29.1）
    $('to-deletewait').addEventListener('click', function () { openDeleteWait(); });
    $('jobs-band').addEventListener('click', function () { if (!canAct()) return; state.jobs.jump = true; openAdmin(); }); // 夜の処理の注意の帯
    $('dw-back').addEventListener('click', function () { loadList(); });
    $('dw-reload').addEventListener('click', function () { readDeleteWait(); });
    $('retire-discard-open').addEventListener('click', function () { openRetire('discard'); });
    $('retire-cancel-open').addEventListener('click', function () { openRetire('cancel'); });
    $('unretire-open').addEventListener('click', function () { openRetire('unretire'); });
    $('retire-cancel').addEventListener('click', function () { closeRetire(); });
    $('retire-send').addEventListener('click', function () { sendRetire(); });
    $('retire-reason').addEventListener('input', function (e) { var rt = state.retire; if (!rt || (state.pending && isRetireKind(state.pending.kind) && state.pending.rollId === rt.rollId)) return; rt.reason = e.target.value; renderRoll(); });
    $('admin-back').addEventListener('click', function () { loadList(); });
    // 段 4: 生地マスタと写真
    $('to-master').addEventListener('click', function () { openMaster(); });
    // 利用者の管理（段 4 の補遺 第3部）
    $('to-users').addEventListener('click', function () { openUsers(); });
    $('users-back').addEventListener('click', function () { loadList(); });
    $('users-reload').addEventListener('click', function () { if (canAct() && !state.navLoading) readUsers(); });
    $('users-new').addEventListener('click', openUserAdd);
    $('uf-cancel').addEventListener('click', function () { if (state.pending && L.isUserKind(state.pending.kind)) return; closeUserForm(); renderAll(); });
    $('uf-send').addEventListener('click', sendUser);
    // 段 5: QR の読み取り・ラベルの印刷・QR の表示
    $('to-scan').addEventListener('click', openScan);
    $('topbar-scan').addEventListener('click', openScan);
    $('scan-back').addEventListener('click', function () { loadList(); });
    $('scan-to-list').addEventListener('click', function () { loadList(); });
    $('scan-again').addEventListener('click', function () { if (canAct() && !state.navLoading) startCamera(); });
    $('scan-open').addEventListener('click', openByLabel);
    $('scan-label').addEventListener('input', function () { state.scan.labelNote = ''; renderScan(); });
    $('scan-label').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) openByLabel(); });
    $('to-labels').addEventListener('click', function () { openLabels(); });
    $('labels-back').addEventListener('click', function () { loadList(); });
    $('labels-reload').addEventListener('click', function () { if (canAct() && !state.navLoading) readLabels(true); });
    ['labels-f-new', 'labels-f-all'].forEach(function (id) { $(id).addEventListener('change', function () { state.labels.all = $('labels-f-all').checked === true; dropHidden(); renderLabels(); fitDock(); }); });
    Q.ALL_FACES.forEach(function (f) { $('labels-face-' + f).addEventListener('change', function () { state.labels.faces = Q.ALL_FACES.filter(function (x) { return $('labels-face-' + x).checked === true; }); renderLabels(); fitDock(); }); });
    $('labels-print').addEventListener('click', printLabels);
    $('labels-done').addEventListener('click', sendMark);
    $('labels-cancel').addEventListener('click', cancelConfirm);
    $('roll-qr-print').addEventListener('click', function () { if (state.roll) openLabels({ rollId: state.roll.rollId }); });
    $('fabric-qr-print').addEventListener('click', function () { if (state.fabricId) openLabels({ fabricId: state.fabricId }); });
    $('fabric-fav').addEventListener('click', toggleFavorite);
    $('list-fav').addEventListener('click', function () { var b = $('list-fav'); b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true'); applySearch(); });
    $('result-qr-save').addEventListener('click', function () { var b = $('result-qr-box'); if (state.resultQr && b.zcItem) savePng(b.zcItem); });
    $('result-qr-roll').addEventListener('click', function () { var q = state.resultQr; if (q) openRoll(q.rollId); });
    $('result-qr-again').addEventListener('click', function () { var q = state.resultQr; if (q) openResultQr(q.rollId, q.label); });
    $('result-qr-close').addEventListener('click', closeResultQr);
    window.addEventListener('beforeprint', printOpened);
    window.addEventListener('afterprint', afterPrinted);
    takeEntry();
    $('master-back').addEventListener('click', function () { loadList(); });
    $('master-reload').addEventListener('click', function () { if (canAct() && !state.navLoading) readMaster(); });
    $('master-new').addEventListener('click', openRegisterForm);
    $('mf-type').addEventListener('change', function () { if (state.master.form && state.master.form.mode === 'register') requestNextCode(); });
    $('mf-cancel').addEventListener('click', function () { if (state.pending && (state.pending.kind === 'fabricRegister' || state.pending.kind === 'fabricEdit')) return; state.master.form = null; state.master.codeSeq += 1; renderAll(); });
    $('mf-code').addEventListener('input', function () { var fm = state.master.form; if (fm) fm.codeTouched = true; });
    $('mf-send').addEventListener('click', sendMaster);
    ['makerItemNo', 'fabricName', 'color', 'defaultSupplier', 'std', 'note'].forEach(function (k) {
      $(MF_INPUTS[k]).addEventListener('input', function () { var fm = state.master.form; if (fm && fm.touched) fm.touched[k] = true; });
    });
    $('photo-add').addEventListener('click', function () { if (state.fabric) pickPhotoFor({ mode: 'add', fabricId: state.fabric.fabricId }); });
    $('photo-file').addEventListener('change', photoPicked);
    $('photo-retry').addEventListener('click', function () { var k = state.photo.kept; if (!k || photoLocked() || !photoActive(state.fabric) || k.fabricId !== state.fabricId) return; sendPhoto(k.kind, { photoId: k.photoId, image: k.image, thumb: k.thumb }); });
    $('photo-swap-cancel').addEventListener('click', function () { state.photo.swap = null; renderPhotos(); });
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
    // 付帯情報の編集のロールの属性（基準 AC-RA-U-5）: 所有者の選び・名前・内表か外表か
    var infoEdit = function (fn) { var roll = state.roll; var ed = roll ? rollEditOf(roll.rollId) : null; if (!ed || ed.mode !== 'info' || rollEditLocked(roll)) return; fn(ed); infoOwnerApply(ed); renderRoll(); };
    $('info-owner-self').addEventListener('change', function () { infoEdit(function (ed) { ed.ownerKind = 'self'; }); });
    $('info-owner-other').addEventListener('change', function () { infoEdit(function (ed) { ed.ownerKind = 'other'; }); });
    $('info-owner-name').addEventListener('input', function (e) { infoEdit(function (ed) { ed.ownerName = e.target.value; }); });
    $('info-face-in').addEventListener('change', function () { infoEdit(function (ed) { ed.info.faceSide = '内表'; }); });
    $('info-face-out').addEventListener('change', function () { infoEdit(function (ed) { ed.info.faceSide = '外表'; }); });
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
    $('fabric-intake').addEventListener('click', function () { openIntake(); });
    $('intake-back').addEventListener('click', function () { var it = state.intake; var fid = it ? it.fabricId : state.fabricId; if (fid) openFabric(fid); else loadList(); });
    $('count-minus').addEventListener('click', function () { intakeChange(function (x) { x.form.count = L.countStep(x.form.count, -1); x.form.lengths = L.lengthsForCount(x.form.lengths, x.form.count, x.std); x.reached = Math.min(x.reached, x.form.count - 1); }); });
    $('count-plus').addEventListener('click', function () { intakeChange(function (x) { x.form.count = L.countStep(x.form.count, 1); x.form.lengths = L.lengthsForCount(x.form.lengths, x.form.count, x.std); }); });
    [['in-date', 'receivedDate'], ['in-supplier', 'supplier'], ['in-project', 'projectNo'], ['in-note', 'note']].forEach(function (x) {
      $(x[0]).addEventListener('input', function (e) { var it = state.intake; if (!it || intakeLocked()) return; it.form[x[1]] = e.target.value; it.touched = true; });
    });
    // ロールの属性 3 つ（基準 AC-RA-U-1）
    $('in-owner-self').addEventListener('change', function () { intakeChange(function (x) { x.form.ownerKind = 'self'; }); });
    $('in-owner-other').addEventListener('change', function () { intakeChange(function (x) { x.form.ownerKind = 'other'; }); });
    $('in-owner-name').addEventListener('input', function (e) { intakeChange(function (x) { x.form.ownerName = e.target.value; }); });
    $('in-face-in').addEventListener('change', function () { intakeChange(function (x) { x.form.faceSide = '内表'; }); });
    $('in-face-out').addEventListener('change', function () { intakeChange(function (x) { x.form.faceSide = '外表'; }); });
    $('intake-to-lengths').addEventListener('click', function () { var it = state.intake; if (it && !intakeLocked() && L.intakeHeadProblems(intakeFormOf(it), it.ws ? it.ws.max : null).length === 0) { it.step = 0; renderIntake(); } });
    $('intake-next').addEventListener('click', intakeNext);
    $('intake-prev').addEventListener('click', intakePrev);
    $('intake-edit').addEventListener('click', intakePrev);
    $('intake-send').addEventListener('click', sendRegister);
    // ページが前に戻ったとき、待ちの上限を過ぎた呼び出しを、その場でやめる（AC-U-I-9）
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') expireOverdueCalls(); else if (state.view === 'scan') { stopCamera(); renderScan(); } }); // 裏に回ったらカメラを止める（表に戻っても自動では求めない）
    var radios = document.getElementsByName('save-type');
    for (var i = 0; i < radios.length; i++) {
      radios[i].addEventListener('change', function (e) { var dr = state.roll && draftOf(state.roll.rollId); if (dr && !editLocked() && !rollPending(state.roll.rollId)) { dr.chosen = e.target.value; } renderRoll(); });
    }
    $('person').addEventListener('input', function (e) { setDraftPerson(e.target.value); });
    $('retire-person').addEventListener('input', function (e) { setRetirePerson(e.target.value); });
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
    window.addEventListener('beforeunload', function (e) { if (state.pending || state.aside.length > 0 || (state.intake && state.intake.touched) || (countUi && countUi.busy())) { e.preventDefault(); e.returnValue = ''; } }); // 入荷登録の入力の途中も止める（AC-U-I-8）
    msg('');
    result('');
    storeLoad(); // 前にページを閉じたときの、結果を待つ保存（C-2 の 1-3）
    renderFooter();
    renderDetails();
    $('details').addEventListener('toggle', renderDetails); // 開いたときの状態を出す
    renderPendingBar();
    initSignIn();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
