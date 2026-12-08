/*
 * zaiko-chan 段 1 の画面 ── 画面の中の判断（DOM に触らない部分）。
 * 計画 zc-2026-11-s1c・画面の受け入れの基準 docs/design/s1c-acceptance-20261123.md 第4版（AC-U-*）。
 * ブラウザでは window.ZcLogic、手元の試験（node:test）では module.exports で使う。
 *
 * 処理の説明（日本語）:
 *  - 受け口の返事の符号（code）から「画面に出す文」と「次にできること」を決める表（読み取り・サインイン・保存・照会）。
 *    次の動きは code だけで決め、ok や文の中身では決めない（AC-U-2）。
 *  - 保存の操作 ID を作る（<世代>-<端末の時刻 ms 13 桁>-<乱数 16 文字>。乱数は呼ぶ側が crypto.getRandomValues で渡す）。
 *  - 長さの単位の換算（0.1 m を 1）と、ボタンで残量を変えるときの範囲（0〜入荷時長さ）。
 *  - 保存する残量を「元の残量 − 増減 ＝ 結果」の式で出す文（AC-U-W-13）と、保存の要求の本文を組む所（任意のコメントを含む ── AC-U-W-12）。
 *  - トークンの中身から本人の sub を読む（表示と「同じ本人か」の判断だけ。署名は確かめない ── 確かめるのは受け口）。
 *  - 期限切れのサインインし直しと、結果の分からない保存が重なったときの判断（AC-U-S-4）。
 *  - 保存の返事・照会の答えのあと、結果の分からない保存を残すか・入力を空に戻すか・読み直すかの判断（saveFollowUp）。
 *    同じ操作 ID の送り直しが「受け付けられなかった」と返っても、最初の送信の結果は決まらないので、保存は消さずに照会できる形に戻す。
 *  ★ 画面の待ちの上限（30 秒 ── 補遺 §6。2026-11-28 に決め直した）はここの WAIT_MS の 1 か所だけに置く（AC-U-8）。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ZcLogic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var UI_VERSION = 'ui-s2s-2'; // 計画 zc-2026-12-s2-speed: ui-s2s-1（開発用の道 L-7・底を測る道具）→ ui-s2s-2（S-2・S-3・S-5）。段 2 の中の最後は ui-s2b-2
  var WAIT_MS = 30000; // 画面の待ちの上限（補遺 §6。AC-U-8 第5版 ── 段 2 の M-2。錠を待つ上限 10 秒は受け口の側で変えない）
  var REASON_MAX = 500; // 保存のコメントの上限（受け口 12_entry.gs の parseRequest_ と同じ。AC-U-W-12）
  var CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  var OP_ID_PATTERN = /^(\d{1,9})-(\d{13})-([0-9A-HJKMNP-TV-Z]{16})$/; // 受け口 02_util.gs の ZC_OP_ID_PATTERN_ と同じ

  // ---- 符号の系統 ----
  var REAUTH = ['NO_TOKEN', 'BAD_FORMAT', 'BAD_ALG', 'UNKNOWN_KID', 'BAD_KEY', 'BAD_SIGNATURE', 'WRONG_AUD', 'WRONG_ISS', 'MISSING_EXP', 'BAD_EXP', 'BAD_IAT', 'BAD_SUB'];
  var ACCOUNT = ['NOT_REGISTERED', 'INACTIVE', 'BINDING_AMBIGUOUS', 'ALREADY_BOUND', 'NOT_GMAIL', 'EMAIL_NOT_VERIFIED'];
  var VERIFIER = ['VERIFIER_UNAVAILABLE', 'VERIFIER_MISCONFIGURED'];
  // 保存で「失敗と決まった」符号（受け口が failed の行を書いた・または同じ ID の記録の再生）。AC-U-W-6
  var SAVE_FAILED = ['VERSION_CONFLICT', 'NOT_FOUND', 'DELETE_WAIT', 'NEEDS_STOCKTAKE', 'OUT_OF_RANGE', 'BAD_KIND', 'NO_CHANGE', 'DATA_CONFLICT', 'FORBIDDEN_ROLE', 'STOPPED_NO_EFFECT'];
  // ★ FORBIDDEN_ROLE（保存の業務の確かめ ── 08_w1.gs）と STOPPED_NO_EFFECT（持ち主が「途中で止まり、何もしなかった」と片づけた操作の再送 ── README）は、基準の AC-U-W-6 の列に無いが、受け口が failed の行の結果として返すので同じ扱いにした

  var T = {
    reauth: 'サインインし直してください',
    cacheFailed: '新しい内容を読めませんでした', // 前に読んだ中身を残したまま出す印（AC-U-C-4）
    expired: 'ログインし直してください（入力中の値はそのままです）',
    account: 'このアカウントでは使えません（管理者に連絡してください）',
    unavailable: 'いま使えません。しばらくしてから開き直してください',
    maintenance: '保守中です。しばらくしてから開き直してください',
    busy: '混み合っています。もう一度押してください',
    checking: '確かめ中です。少し待ってから、もう一度押してください',
    held: '管理者が確かめるまで、記録を変える操作はできません',
    notFound: '見つかりません',
    conflict: '記録が食い違っています（管理者が確かめます）',
    readFailed: '読めませんでした。もう一度押してください',
    forbidden: 'この画面は管理者だけです',
    needsAction: '要対応', // 管理者の一覧で、受け口が needsAction を真で返した項目に添える（AC-U-R-6 第8版）
    needsActionUnjudged: '設定 T を読めないので要対応を判定していません', // 受け口が needsActionUnjudged を真で返したとき（AC-U-R-6 第8版・AC-R-6）
    badRequest: '送った内容の形が正しくありません。画面を読み直してください',
    stale: '画面を読み直してください',
    unknown: '保存できたかどうか分かりません。「結果を確かめる」を押してください',
    mismatch: 'この操作は受け付けられません',
    unverifiable: '確かめられません。管理者に連絡してください',
    unverifiableNotified: '確かめられません。管理者に知らせました', // 受け口が adminNotified を真で返したときだけ（AC-U-Q-5 第3版）
    notReceivedNoBody: '届いていません。もう一度、値を合わせて保存してください',
    notReceived: '届いていません。「送り直す」で同じ操作を送れます',
    queryFailed: '確かめられませんでした。もう一度「結果を確かめる」を押してください',
    queryMaintenance: '保守中です。保守が終わってから「結果を確かめる」を押してください（送り直しはしません）',
    saved: '保存しました',
  };
  var SAVE_FAILED_TEXT = {
    VERSION_CONFLICT: '他の人が先に直しました。読み直してください',
    NOT_FOUND: 'このロールは見つかりません',
    DELETE_WAIT: 'このロールは削除待ちのため、変えられません',
    NEEDS_STOCKTAKE: '棚卸しが要るため、変えられません（管理者に連絡してください）',
    OUT_OF_RANGE: '範囲の外の値です',
    BAD_KIND: '「使用」か「廃棄」を選び直してください',
    NO_CHANGE: '値が変わっていません',
    DATA_CONFLICT: '記録が食い違っています（管理者が確かめます）',
    FORBIDDEN_ROLE: 'この操作は許されていません',
    STOPPED_NO_EFFECT: '途中で止まり、何も変えていません。やり直せます',
  };

  function has(list, code) { return list.indexOf(code) >= 0; }
  function nonNegInt(v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v && v >= 0; }
  /** 受け口の残量の保存の結果の形か（08_w1.gs: { code: 'OK', rollId, version, remainingUnits, historyId, saveType }） */
  function validSaveResult(r) {
    return !!r && typeof r === 'object' && r.code === 'OK' && typeof r.rollId === 'string' && r.rollId !== '' && nonNegInt(r.version) && nonNegInt(r.remainingUnits);
  }
  /** 確かめられないときの文（AC-U-Q-5 第3版）: 受け口が adminNotified を真で返したときだけ「知らせました」。 */
  function unverifiableText(data) {
    return data && typeof data === 'object' && data.adminNotified === true ? T.unverifiableNotified : T.unverifiable;
  }
  function own(obj, key) { return typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key); }

  /** 受け口の正規の返事の形か（ok は真偽・code と v は文字）。 */
  function isReply(o) {
    return !!o && typeof o === 'object' && !Array.isArray(o) && typeof o.ok === 'boolean' && typeof o.code === 'string' && typeof o.v === 'string';
  }

  /** 本人の確かめの系統（読み取り・サインイン・保存・照会で共通）。当たらなければ null。 */
  function authKind(code) {
    if (code === 'EXPIRED') return { kind: 'expired', text: T.expired };
    if (has(REAUTH, code)) return { kind: 'reauth', text: T.reauth };
    if (has(ACCOUNT, code)) return { kind: 'account', text: T.account };
    if (has(VERIFIER, code)) return { kind: 'unavailable', text: T.unavailable };
    return null;
  }

  /**
   * 読み取り（listFabrics・getFabric・getRoll・listUnresolved）の返事。
   * transport: 'response'（正規の返事を読めた）か、それ以外（timeout・network・unexpected）。
   * 返す: { kind, text }。kind は ok・expired・reauth・account・unavailable・maintenance・busy・checking・held・notFound・conflict・forbidden・readFailed。
   */
  function readOutcome(transport, code) {
    if (transport !== 'response') return { kind: 'readFailed', text: T.readFailed };
    if (code === 'OK') return { kind: 'ok', text: '' };
    var a = authKind(code);
    if (a) return a;
    switch (code) {
      case 'MAINTENANCE': return { kind: 'maintenance', text: T.maintenance };
      case 'BUSY': return { kind: 'busy', text: T.busy };
      case 'CHECKING': return { kind: 'checking', text: T.checking };
      case 'HELD_FOR_REVIEW': return { kind: 'held', text: T.held };
      case 'NOT_FOUND': return { kind: 'notFound', text: T.notFound };
      case 'DATA_CONFLICT': return { kind: 'conflict', text: T.conflict };
      case 'FORBIDDEN_ROLE': return { kind: 'forbidden', text: T.forbidden };
      case 'MISCONFIGURED': return { kind: 'unavailable', text: T.unavailable };
      default: return { kind: 'readFailed', text: T.readFailed }; // STORE_UNAVAILABLE・知らない符号（AC-U-2）
    }
  }

  /** サインイン（signin）の返事。OK のときだけ生地一覧へ進む（AC-U-S-1・AC-U-S-2）。 */
  function signinOutcome(transport, code) {
    if (transport !== 'response') return { kind: 'readFailed', text: T.readFailed };
    if (code === 'OK') return { kind: 'ok', text: '' };
    var a = authKind(code);
    if (a) return a;
    if (code === 'MISCONFIGURED') return { kind: 'unavailable', text: T.unavailable };
    if (code === 'MAINTENANCE') return { kind: 'maintenance', text: T.maintenance };
    if (code === 'BUSY') return { kind: 'busy', text: T.busy };
    if (code === 'CHECKING') return { kind: 'checking', text: T.checking };
    if (code === 'HELD_FOR_REVIEW') return { kind: 'held', text: T.held };
    return { kind: 'readFailed', text: T.readFailed };
  }

  /**
   * 保存（saveRemaining）の返事（AC-U-W-5〜W-10）。
   * 返す: { outcome, text, next }
   *  outcome: success（成功）・failed（失敗と決まった）・notAccepted（受け付けられなかったと決まった）・unknown（結果が分からない）・
   *           mismatch（OPERATION_MISMATCH）・unverifiable（確かめられない）
   *  next: reload（ロールを読み直す）・newId（やり直すなら新しい操作 ID）・resendSame（同じ操作 ID で送り直せる）・
   *        query（同じ操作 ID で照会する）・signin（サインインし直す）・none（送り直さない）
   * data: 返事の data（UNVERIFIABLE の adminNotified を見るためだけに使う。無ければ null）
   */
  function saveOutcome(transport, code, data) {
    if (transport !== 'response') return { outcome: 'unknown', text: T.unknown, next: 'query' };
    if (code === 'OK') {
      // 成功と出すのは、結果の欄が受け口の保存の結果の形のときだけ（欠けていれば結果が分からないとして照会へ ── Codex 第2巡 C2-R12）
      if (!validSaveResult(data && data.result)) return { outcome: 'unknown', text: T.unknown, next: 'query' };
      return { outcome: 'success', text: T.saved, next: 'reload' };
    }
    if (has(SAVE_FAILED, code)) return { outcome: 'failed', text: SAVE_FAILED_TEXT[code], next: 'newId' };
    if (code === 'OPERATION_MISMATCH') return { outcome: 'mismatch', text: T.mismatch, next: 'none' };
    if (code === 'UNVERIFIABLE') return { outcome: 'unverifiable', text: unverifiableText(data), next: 'none' };
    if (code === 'BUSY') return { outcome: 'notAccepted', text: T.busy, next: 'resendSame' }; // 錠の前の拒否（2026-11-23 ユーザー「推奨のとおり」）
    if (code === 'MAINTENANCE') return { outcome: 'notAccepted', text: T.maintenance, next: 'none' };
    if (code === 'STALE_OPERATION') return { outcome: 'notAccepted', text: T.stale, next: 'none' };
    if (code === 'HELD_FOR_REVIEW') return { outcome: 'notAccepted', text: T.held, next: 'none' };
    if (code === 'BAD_REQUEST') return { outcome: 'notAccepted', text: T.badRequest, next: 'none' }; // 本文の形の拒否（何も書かない ── 受け口の入口の順の 0）
    var a = authKind(code);
    if (a) return { outcome: 'notAccepted', text: a.text, next: a.kind === 'expired' || a.kind === 'reauth' ? 'signin' : 'none' };
    // CHECKING・STORE_UNAVAILABLE・MISCONFIGURED・知らない符号: 成功とも失敗とも出さず照会へ（AC-U-W-8・AC-U-W-9）
    return { outcome: 'unknown', text: T.unknown, next: 'query' };
  }

  /**
   * 照会（query）の返事（§5 の AC-U-Q-1〜Q-10）。data は返事の data（無ければ null）。
   * 返す: { outcome, text, next }（next は saveOutcome と同じ語。queryAgain は「同じ操作 ID で照会をくり返せる」）
   */
  function queryOutcome(transport, code, data) {
    if (transport !== 'response') return { outcome: 'unknown', text: T.queryFailed, next: 'queryAgain' };
    var d = data && typeof data === 'object' ? data : {};
    if (code === 'DONE') {
      if (!validSaveResult(d.result)) return { outcome: 'unknown', text: T.queryFailed, next: 'queryAgain' }; // 結果を読めない答えでは照会を閉じない（C2-R12）
      return { outcome: 'success', text: T.saved, next: 'reload' };
    }
    if (code === 'FAILED') {
      var rc = d.result && typeof d.result.code === 'string' ? d.result.code : '';
      if (rc === '') return { outcome: 'unknown', text: T.queryFailed, next: 'queryAgain' }; // 理由を読めない答えでは照会を閉じない
      return { outcome: 'failed', text: own(SAVE_FAILED_TEXT, rc) ? SAVE_FAILED_TEXT[rc] : '保存できませんでした', next: 'newId' };
    }
    if (code === 'NOT_RECEIVED') {
      if (d.resendable === true) return { outcome: 'notReceived', text: T.notReceived, next: 'resendSame' };
      // 送り直さない（AC-U-Q-4）。理由は受け口の照会（11_query.gs）が返す STALE_OPERATION・HELD_FOR_REVIEW・CHECKING
      var reasonText = { STALE_OPERATION: T.stale, HELD_FOR_REVIEW: T.held, CHECKING: T.checking };
      return { outcome: 'notAccepted', text: own(reasonText, d.reason) ? reasonText[d.reason] : T.stale, next: 'none' };
    }
    if (code === 'UNVERIFIABLE') return { outcome: 'unverifiable', text: unverifiableText(d), next: 'none' };
    if (code === 'CHECKING') return { outcome: 'unknown', text: T.checking, next: 'queryAgain' };
    if (code === 'MAINTENANCE') return { outcome: 'unknown', text: T.queryMaintenance, next: 'queryAgain' };
    if (code === 'OPERATION_MISMATCH') return { outcome: 'mismatch', text: T.mismatch, next: 'none' };
    var a = authKind(code);
    if (a) return { outcome: 'unknown', text: a.text, next: a.kind === 'expired' || a.kind === 'reauth' ? 'signin' : 'queryAgain' };
    return { outcome: 'unknown', text: T.queryFailed, next: 'queryAgain' }; // QUERY_FAILED・BUSY・知らない符号
  }

  // ---- 操作 ID（補遺 §5.1。AC-U-W-4） ----
  /** epoch: 世代（整数）。nowMs: 端末の時刻（ms）。bytes: 乱数のバイト 16 個以上（crypto.getRandomValues）。 */
  function newOperationId(epoch, nowMs, bytes) {
    if (typeof epoch !== 'number' || !isFinite(epoch) || Math.floor(epoch) !== epoch || epoch < 0 || epoch > 999999999) throw new Error('bad epoch');
    if (typeof nowMs !== 'number' || !isFinite(nowMs) || nowMs < 1e12 || nowMs >= 1e13) throw new Error('bad time');
    if (!bytes || bytes.length < 16) throw new Error('bad random');
    var r = '';
    for (var i = 0; i < 16; i++) r += CROCKFORD.charAt(bytes[i] & 31);
    return String(epoch) + '-' + String(Math.floor(nowMs)) + '-' + r;
  }

  // ---- 長さ（0.1 m を 1。AC-U-6） ----
  function unitsText(u) {
    if (u === null || u === undefined) return '確認中';
    if (typeof u !== 'number' || !isFinite(u)) return '確認中';
    return (u / 10).toFixed(1) + ' m';
  }
  var STEPS = [
    { label: '−1 m', delta: -10 },
    { label: '−0.1 m', delta: -1 },
    { label: '＋0.1 m', delta: 1 },
    { label: '＋1 m', delta: 10 },
  ];
  /** ボタンで変えた次の値（0〜入荷時長さの外へは進めない）。 */
  function stepValue(value, delta, max) {
    var n = value + delta;
    if (n < 0) n = 0;
    if (n > max) n = max;
    return n;
  }
  function canStep(value, delta, max) { return stepValue(value, delta, max) !== value; }

  /** 保存の種別: 減らすときは選んだもの（use・discard）、増やすときは送らない（受け口が訂正と決める）。 */
  function saveTypeFor(current, adjusted, chosen) {
    if (adjusted < current) return chosen === 'use' || chosen === 'discard' ? chosen : null;
    return undefined;
  }

  /** 保存する残量の式（AC-U-W-13）。例「32.0 m − 1.0 m ＝ 31.0 m」。変えていなければ「32.0 m（変更なし）」。 */
  function adjustText(current, adjusted) {
    if (typeof current !== 'number' || typeof adjusted !== 'number') return '';
    if (adjusted === current) return unitsText(current) + '（変更なし）';
    var sign = adjusted < current ? ' − ' : ' ＋ ';
    return unitsText(current) + sign + unitsText(Math.abs(adjusted - current)) + ' ＝ ' + unitsText(adjusted);
  }

  /** コメントの長さが上限の内か（空も可。AC-U-W-12）。 */
  function reasonOk(reason) {
    return reason === undefined || reason === null || (typeof reason === 'string' && reason.length <= REASON_MAX);
  }

  /**
   * 保存の要求の本文（トークンは呼ぶ側が足す）。s: { operationId, roll, adjusted, chosen, reason }
   * 減らすときだけ saveType（use・discard）を入れる。コメントは前後の空白を除いて、空でなければ入れる。
   */
  function savePayload(s) {
    var body = { kind: 'saveRemaining', operationId: s.operationId, rollId: s.roll.rollId, version: s.roll.version, remainingUnits: s.adjusted };
    var type = saveTypeFor(s.roll.remainingUnits, s.adjusted, s.chosen);
    if (type) body.saveType = type;
    var r = typeof s.reason === 'string' ? s.reason.trim() : '';
    if (r !== '') body.reason = r;
    return body;
  }

  /** 残量を変えたときに出す欄（AC-U-W-2: 減らすときだけ種別。AC-U-W-12: 使用・廃棄・訂正のどれでもコメント）。 */
  function formShape(current, adjusted) {
    var changed = typeof current === 'number' && typeof adjusted === 'number' && adjusted !== current;
    return { showType: changed && adjusted < current, showReason: changed };
  }

  /**
   * 保存の返事・照会の答え（o は saveOutcome か queryOutcome の答え）のあと、結果の分からない保存をどうするか。
   * resent: その返事が、同じ操作 ID の送り直し（2 回目以降の送信）への返事か。
   * 返す: { keep, clearInput, reload, signin }
   *  keep: null（保存を消す）・'unknown'（結果が分からない: 照会できる）・'resendable'（同じ操作 ID で送り直せる）
   *  clearInput: 調整値とコメントを空に戻すか（成功のときだけ。失敗では残す ── AC-U-W-6・AC-U-W-12）
   *  reload: ロールを読み直すか（成功のとき ── AC-U-W-5）
   *  signin: サインインし直しを求めるか
   */
  /**
   * 読み直しを促す文か（AC-U-W-14 ── 段 2 の M-3・段 1 の P-1）: VERSION_CONFLICT の「他の人が先に直しました。読み直してください」と、
   * STALE_OPERATION・照会の送り直さない答え（AC-U-W-7・AC-U-Q-4）の「画面を読み直してください」。
   * ★ 形の断り（badRequest）の文も「画面を読み直してください」を含むが、基準の行に入れていないので消さない（文がちょうど同じものだけ）。
   */
  function promptsReread(text) {
    return text === T.stale || text === SAVE_FAILED_TEXT.VERSION_CONFLICT;
  }

  /**
   * ロール詳細の返事の中身が、画面に出せる形にそろっているか（AC-U-W-14 ── R2-3・R3-1・R4-1）。読み直しを促す文を消すのは、そのロールについて
   * これが真のときだけ。ロール詳細の基準 AC-U-R-4 が出す・受け取ると決めた欄（生地名・ロール番号・入荷時長さ・残量・状態・更新番号）と、
   * ID の一致・所属の生地の ID を、欄の種類ごとに同じ決まりで見る（受け口のロール詳細 ── 10_read.gs の rollView_ に生地名などを足したもの）。
   *  - 出す欄（生地名・ロール番号・生地の ID）: 空白と見えない文字を除いて、読める文字（文字・数字・句読点・記号）が 1 つ以上残る文字、または有限の数
   *    （持ち主が数字だけを手で入れたセルは数で返る）。項目が無い・null・空の文字・空白だけ・真偽・NaN・Infinity は、出せない
   *  - ロールの ID: 送った先と同じ文字
   *  - 入荷時長さ・更新番号: 有限の数（数の文字は認めない）
   *  - 残量: 有限の数。「要確認」のロールは null だけが正しい返事（数との組は形の違う返事 ── tg-s2s-speed 第4巡の前）
   *  - 状態: 受け口が返す 5 つの値のどれか
   * ★ 世代（epoch）は見ない（通常の状態でないときの読み取りは世代を付けない）。
   */
  var ROLL_STATUSES = ['in_use', 'unused', 'needs_review', 'delete_wait', 'retired'];
  // 「読める文字」を、文字を一つずつ並べずに Unicode の分類で決める（V2-1）:
  //  - 先に、通常は表示しない文字（Default_Ignorable_Code_Point ── ゼロ幅の空白・方向のマーク・BOM・ソフトハイフン・ハングルのフィラーなど）と、
  //    点字の空白（U+2800）を除く
  //  - 残りに、文字（L）・数字（N）・句読点（P）・記号（S）のどれかが 1 つでもあれば読める。空白（Z）・制御文字（Cc）・書式の文字（Cf）・
  //    結合文字（M）・私用の文字（Co）だけの値は読めない
  var NOT_SHOWN = /[\p{Default_Ignorable_Code_Point}\u2800]/gu;
  var READABLE = /[\p{L}\p{N}\p{P}\p{S}]/u;
  function shownValue(v) {
    if (typeof v === 'string') return READABLE.test(v.replace(NOT_SHOWN, ''));
    return typeof v === 'number' && isFinite(v);
  }
  function finiteNumber(v) { return typeof v === 'number' && isFinite(v); }
  function rollDetailComplete(roll, rollId) {
    if (!roll || typeof roll !== 'object') return false;
    if (typeof roll.rollId !== 'string' || roll.rollId === '' || roll.rollId !== rollId) return false;
    if (!shownValue(roll.rollLabel) || !shownValue(roll.fabricId) || !shownValue(roll.fabricName)) return false;
    if (ROLL_STATUSES.indexOf(roll.status) < 0) return false;
    if (!finiteNumber(roll.initialUnits) || !finiteNumber(roll.version)) return false;
    // 要確認のロールは数を出さない（受け口は null を返す）。数との組は形の違う返事（生地詳細の行と同じ ── tg-s2s-speed 第4巡の前）
    if (roll.status === 'needs_review') return roll.remainingUnits === null;
    return finiteNumber(roll.remainingUnits);
  }

  function saveFollowUp(o, resent) {
    var r = { keep: null, clearInput: false, reload: false, signin: o.next === 'signin' };
    if (o.outcome === 'success') { r.clearInput = true; r.reload = true; return r; }
    if (o.next === 'resendSame') { r.keep = 'resendable'; return r; }
    if (o.next === 'query' || o.next === 'queryAgain') { r.keep = 'unknown'; return r; }
    if (o.outcome === 'unknown') { r.keep = 'unknown'; return r; } // 照会の途中の期限切れなど（AC-U-Q-10）
    // 期限切れ・トークンの形の拒否（サインインし直し）: 保存を操作 ID ごと残し、サインインし直したあと、まず元の ID で照会する。
    // 照会が「届いていない・送り直せる」と答えたら、同じ ID で送り直せる（T-66 ①④⑤。Codex tg-s1c-ui 第1巡 C2-R1）
    if (o.outcome === 'notAccepted' && o.next === 'signin') { r.keep = 'unknown'; return r; }
    // 送り直しが受け付けられなかったと決まっても、最初の送信の結果は決まらない。保存を消さず、照会できる形に戻す（AC-U-S-4）
    if (o.outcome === 'notAccepted' && resent === true) { r.keep = 'unknown'; return r; }
    return r; // failed・最初の送信の notAccepted・mismatch・unverifiable: 保存を消す（調整値とコメントは残す）
  }

  /**
   * 前に読んだ中身と差し替えてよい、画面に出せる形の返事か（S-5 ── 第1巡 R1-5・第2巡 R2-2）。欠けていれば読めなかったときと同じに扱う
   * （前の中身と変えられない状態を保つ。サインインの返事の一覧も使わない）。
   *  - 生地の集計（一覧の 1 行・生地詳細の上 ── AC-U-R-1）: ID・生地名・記号（台帳の必須の列）。確認中（checking が真）なら conflict が真偽。
   *    通常（checking が偽）なら総残量が有限の数・本数が 0 以上の整数。確認中の数は出さないので見ない（受け口は null を返す）
   *  - 生地詳細のロールの行（AC-U-R-3）: ID・ロール番号・状態（受け口の 5 つの値）・残量（有限の数。「要確認」の行は null だけが正しい）
   *  - ロール詳細は rollDetailComplete
   */
  function fabricSummaryComplete(f) {
    if (!f || typeof f !== 'object') return false;
    if (typeof f.fabricId !== 'string' || f.fabricId === '' || !shownValue(f.fabricName) || !shownValue(f.fabricCode)) return false;
    if (f.checking === true) return typeof f.conflict === 'boolean';
    if (f.checking !== false) return false;
    return finiteNumber(f.totalUnits) && finiteNumber(f.count) && f.count >= 0 && Math.floor(f.count) === f.count;
  }
  function fabricRollRowComplete(r) {
    if (!r || typeof r !== 'object') return false;
    if (typeof r.rollId !== 'string' || r.rollId === '' || !shownValue(r.rollLabel)) return false;
    if (ROLL_STATUSES.indexOf(r.status) < 0) return false;
    // 要確認の行は数を出さない（AC-U-R-3）。受け口は null を返す。数との組は形の違う返事（第3巡 R3-2）
    if (r.status === 'needs_review') return r.remainingUnits === null;
    return finiteNumber(r.remainingUnits);
  }
  function listDataComplete(d) {
    return !!d && Array.isArray(d.fabrics) && d.fabrics.every(fabricSummaryComplete);
  }
  function fabricDataComplete(d, fabricId) {
    return !!d && !!d.fabric && d.fabric.fabricId === fabricId && fabricSummaryComplete(d.fabric) && Array.isArray(d.rolls) && d.rolls.every(fabricRollRowComplete);
  }

  /**
   * 前に読んだ中身の印（S-5 ── AC-U-C-2・AC-U-C-4）。atMs: その中身を受け取った端末の時刻。failed: 新しく読めなかった。
   * 時刻は端末の時計の時・分（HH:MM。24 時間）。
   */
  function cacheNoteText(atMs, failed) {
    if (failed) return T.cacheFailed;
    var d = new Date(atMs);
    var two = function (n) { return (n < 10 ? '0' : '') + n; };
    return '前に読んだ内容です（' + two(d.getHours()) + ':' + two(d.getMinutes()) + '）。新しい内容を読んでいます';
  }

  /**
   * 保存ボタンを押せるか（AC-U-W-2・AC-U-R-5・AC-U-W-4・AC-U-Q-11・AC-U-W-12）。
   * s: { editable, epoch, current, adjusted, chosen, reason, busy, pending }
   */
  function canSave(s) {
    if (!s || s.busy || s.pending) return false;
    if (!reasonOk(s.reason)) return false;
    if (s.editable !== true) return false;
    if (typeof s.epoch !== 'number') return false;
    if (typeof s.current !== 'number' || typeof s.adjusted !== 'number') return false;
    if (s.adjusted === s.current) return false;
    if (s.adjusted < s.current && saveTypeFor(s.current, s.adjusted, s.chosen) === null) return false;
    return true;
  }

  // ---- 表示の文 ----
  var ROLL_STATUS = { unused: '未使用', in_use: '使いかけ', delete_wait: '0 m（削除待ち）', retired: '廃棄済み', needs_review: '要確認' };
  function rollStatusText(status) { return Object.prototype.hasOwnProperty.call(ROLL_STATUS, status) ? ROLL_STATUS[status] : '不明'; }
  /** ロール詳細で残量を変えてよいか（通常の状態・残量が数・世代がある）。 */
  function rollEditable(roll, epoch) {
    return !!roll && (roll.status === 'unused' || roll.status === 'in_use') && typeof roll.remainingUnits === 'number' && typeof roll.initialUnits === 'number' && typeof roll.version === 'number' && typeof epoch === 'number';
  }
  /** 生地の集計の文（AC-U-R-1）。 */
  function fabricSummaryText(f) {
    if (!f) return '';
    if (f.checking) return f.conflict ? T.conflict : '確認中';
    return '合計 ' + unitsText(f.totalUnits) + '・' + String(f.count) + ' 本';
  }
  var OP_KIND = { save_remaining: '残量の保存', bind_subject: '初めのサインイン', register_user: '利用者の追加' };
  var OP_STATUS = { processing: '処理中', unknown: '結果不明' };
  function opKindText(k) { return Object.prototype.hasOwnProperty.call(OP_KIND, k) ? OP_KIND[k] : String(k); }
  function opStatusText(s) { return Object.prototype.hasOwnProperty.call(OP_STATUS, s) ? OP_STATUS[s] : String(s); }

  // ---- トークンの中身（AC-U-S-5。署名は確かめない） ----
  function b64urlToString(s) {
    var b64 = s.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    if (typeof atob === 'function' && typeof TextDecoder === 'function') {
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder('utf-8').decode(bytes);
    }
    return Buffer.from(b64, 'base64').toString('utf8');
  }
  /** { sub, exp } か null。 */
  function tokenClaims(token) {
    try {
      var parts = String(token).split('.');
      if (parts.length !== 3) return null;
      var p = JSON.parse(b64urlToString(parts[1]));
      if (!p || typeof p.sub !== 'string' || p.sub === '') return null;
      return { sub: p.sub, exp: typeof p.exp === 'number' ? p.exp : null };
    } catch (e) {
      return null;
    }
  }

  /**
   * サインインし直したときの判断（AC-U-S-4）。pending: 結果の分からない保存（{ sub, operationId, … }）か null。
   * 返す: none（照会するものが無い）・queryFirst（同じ本人: まず元の操作 ID で照会する）・
   *       setAside（別の本人: 前の入力と結果を見せも送りもせず、元の操作 ID を前の本人にひもづけて残す）。
   * ★ どの場合も、サインインし直しをきっかけに保存を送らない。
   */
  function resigninDecision(pending, newSub) {
    if (!pending) return 'none';
    return pending.sub === newSub ? 'queryFirst' : 'setAside';
  }

  // ---- C4 の道具（開発用の印 ── 案 docs/plans/c4-tools-draft-20261124.md。画面のふるまいには使わない） ----

  /** 計時の一覧の見出し（タブ区切り）。 */
  var TIMING_HEADER = ['#', '時刻', '種類', '結果', '往復ms', '前からの間s', 'all', 'auth', 'open', 'lock', 'props', 'read_n', 'read_ms', 'write_n', 'write_ms', 'flush', 'other', '残差ms', 'シート別（回数/ms）'].join('	');
  /**
   * 計時の 1 行（タブ区切り）。e: { seq, at（Date）, kind, result, ms, gapMs（送る時点で、前の呼び出しが終わっていればその終わりからの間。無ければ null）,
   *   overlap（送る時点で、まだ終わっていなかった呼び出しの数）, t（返事の t。無ければ null） }
   * 前からの間の欄: 重なっていれば「重なり n」、最初の回は空。シート別の欄: 「main:Rolls=3/120 ms; …」（受け口の t.sheets）
   * 残差 ＝ 往復 − t.all（t が無ければ空）。★ 残差は通信ではない（GAS の起動・転送・回線・端末の処理をまとめたもの）
   */
  function timingRow(e) {
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    var at = e.at instanceof Date ? pad(e.at.getHours()) + ':' + pad(e.at.getMinutes()) + ':' + pad(e.at.getSeconds()) : '';
    var t = e.t && typeof e.t === 'object' ? e.t : null;
    var num = function (v) { return typeof v === 'number' && isFinite(v) ? String(Math.round(v)) : ''; };
    var sub = function (o, k) { return o && typeof o === 'object' ? o[k] : undefined; };
    var gap = typeof e.overlap === 'number' && e.overlap > 0 ? '重なり ' + e.overlap : typeof e.gapMs === 'number' && isFinite(e.gapMs) ? (e.gapMs / 1000).toFixed(1) : '';
    var sheets = t && t.sheets && typeof t.sheets === 'object' ? Object.keys(t.sheets).sort().map(function (k) { var v = t.sheets[k] || {}; return k + '=' + num(v.n) + '/' + num(v.ms) + ' ms'; }).join('; ') : '';
    var cols = [String(e.seq), at, String(e.kind), String(e.result), num(e.ms), gap];
    if (t) {
      cols = cols.concat([num(t.all), num(t.auth), num(t.open), num(t.lock), num(t.props), num(sub(t.read, 'n')), num(sub(t.read, 'ms')), num(sub(t.write, 'n')), num(sub(t.write, 'ms')), num(t.flush), num(t.other), num(typeof t.all === 'number' ? e.ms - t.all : undefined), sheets]);
    } else {
      cols = cols.concat(['', '', '', '', '', '', '', '', '', '', '', '', '']);
    }
    return cols.join('	');
  }

  /** 写真を縮める寸法（長辺を max に。もともと小さければそのまま）。w・h は正の整数。 */
  function fitLongSide(w, h, max) {
    if (!(w > 0 && h > 0 && max > 0)) return null;
    var long = Math.max(w, h);
    if (long <= max) return { w: w, h: h, scaled: false };
    var k = max / long;
    return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)), scaled: true };
  }

  /**
   * 続けて保存（T-67・T-32）の 1 回の保存の返事の扱い（再開の案 docs/plans/resume-s1c-20261124.md §3.3 の表）。
   * 返す: { next: 'continue'（成功。返事の結果の更新番号で次へ）| 'reread'（BUSY: 錠の前の断りで何も記録されていない。読み直して次へ）|
   *         'handoff'（それ以外のすべて: その場で止め、画面の保存の返事と同じ扱いに渡す）, result（成功のときの結果） }
   * ★ 成功とするのは画面の保存の判定（saveOutcome）が成功のときだけ（結果の形が正しいとき）
   */
  function seriesDecision(transport, code, data) {
    var d = data && typeof data === 'object' ? data : null;
    if (saveOutcome(transport, code, d).outcome === 'success') return { next: 'continue', result: d.result };
    if (transport === 'response' && code === 'BUSY') return { next: 'reread' };
    return { next: 'handoff' };
  }

  // ---- 試験の結果を受け取る道 L-7（開発用の印 ── 計画 zc-2026-12-s2-speed の V0 §4.2。画面のふるまいには使わない） ----

  /** 1 回に送る行の上限（受け口の devRecordTimings の上限と同じ）。 */
  var SINK_LIMIT = 50;
  var SINK_CHARS = 20000; // 受け口が受け取る本文の字数の上限（94_verify_results.gs と同じ）
  /**
   * まだ送っていない行から、1 回に送る組を選ぶ（第1巡 R1-1・R1-3）: 先頭の行と同じ本人・同じ端末の札の行を、並びの順に、
   * 50 行まで・本文の字数（lengthOf(組) で測る）が 20,000 字以下になるまで取る。1 行でも上限を超えるなら null。
   */
  function sinkChunk(rows, lengthOf) {
    if (!rows.length) return null;
    var a = rows[0].actorId || '';
    var d = rows[0].device || '';
    var same = rows.filter(function (e) { return (e.actorId || '') === a && (e.device || '') === d; }).slice(0, SINK_LIMIT);
    var n = same.length;
    while (n > 0 && lengthOf(same.slice(0, n)) > SINK_CHARS) n--;
    return n > 0 ? same.slice(0, n) : null;
  }
  /**
   * 計時の 1 回を、結果の置き場の 1 行の形にする（受け口の 94_verify_results.gs の列。メールは入れない）。
   * e: 計時の一覧の 1 回（timingRow と同じ形に、v（受け口の版）と label（道具の名前）を足したもの）
   * 数は丸めた ms（無ければ null）。シート別の内訳は JSON の文字（2,000 字を超えるなら null）。
   */
  function sinkRow(e) {
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    var num = function (v) { return typeof v === 'number' && isFinite(v) ? Math.round(v) : null; };
    var cnt = function (v) { return typeof v === 'number' && isFinite(v) && v >= 0 ? Math.round(v) : null; };
    var str = function (v, max) { return typeof v === 'string' && v.length <= max ? v : (typeof v === 'string' ? v.slice(0, max) : null); };
    var t = e.t && typeof e.t === 'object' ? e.t : null;
    var sub = function (o, k) { return o && typeof o === 'object' ? o[k] : undefined; };
    var sheets = null;
    if (t && t.sheets && typeof t.sheets === 'object') { try { sheets = JSON.stringify(t.sheets); } catch (x) { sheets = null; } if (sheets !== null && sheets.length > 2000) sheets = null; }
    return {
      seq: cnt(e.seq), at: e.at instanceof Date ? pad(e.at.getHours()) + ':' + pad(e.at.getMinutes()) + ':' + pad(e.at.getSeconds()) : null,
      kind: str(String(e.kind), 32), result: str(String(e.result), 40), ms: num(e.ms), gap_ms: num(e.gapMs), overlap: cnt(e.overlap),
      ui: UI_VERSION, v: str(e.v, 32),
      t_all: t ? num(t.all) : null, t_auth: t ? num(t.auth) : null, t_open: t ? num(t.open) : null, t_lock: t ? num(t.lock) : null, t_props: t ? num(t.props) : null,
      t_read_n: t ? cnt(sub(t.read, 'n')) : null, t_read_ms: t ? num(sub(t.read, 'ms')) : null, t_write_n: t ? cnt(sub(t.write, 'n')) : null, t_write_ms: t ? num(sub(t.write, 'ms')) : null,
      t_flush: t ? num(t.flush) : null, t_other: t ? num(t.other) : null, t_sheets: sheets, label: str(e.label || '', 120),
    };
  }


  return {
    promptsReread: promptsReread, rollDetailComplete: rollDetailComplete, shownValue: shownValue, cacheNoteText: cacheNoteText, listDataComplete: listDataComplete, fabricDataComplete: fabricDataComplete,
    UI_VERSION: UI_VERSION, WAIT_MS: WAIT_MS, REASON_MAX: REASON_MAX, CROCKFORD: CROCKFORD, OP_ID_PATTERN: OP_ID_PATTERN, STEPS: STEPS, TEXT: T, SAVE_FAILED_TEXT: SAVE_FAILED_TEXT,
    REAUTH: REAUTH, ACCOUNT: ACCOUNT, VERIFIER: VERIFIER, SAVE_FAILED: SAVE_FAILED,
    isReply: isReply, readOutcome: readOutcome, signinOutcome: signinOutcome, saveOutcome: saveOutcome, queryOutcome: queryOutcome,
    newOperationId: newOperationId, unitsText: unitsText, stepValue: stepValue, canStep: canStep, saveTypeFor: saveTypeFor, canSave: canSave, adjustText: adjustText, reasonOk: reasonOk, savePayload: savePayload, formShape: formShape, saveFollowUp: saveFollowUp,
    rollStatusText: rollStatusText, rollEditable: rollEditable, fabricSummaryText: fabricSummaryText, opKindText: opKindText, opStatusText: opStatusText,
    tokenClaims: tokenClaims, resigninDecision: resigninDecision, validSaveResult: validSaveResult,
    TIMING_HEADER: TIMING_HEADER, timingRow: timingRow, fitLongSide: fitLongSide, seriesDecision: seriesDecision,
    SINK_LIMIT: SINK_LIMIT, SINK_CHARS: SINK_CHARS, sinkRow: sinkRow, sinkChunk: sinkChunk,
  };
});
