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
 *  - 入荷登録（計画 zc-2026-12-s2c1）: 返事の表（残量の保存と同じ分け方で、成功の形・失敗の符号と文だけを替える）・本数と長さの＋／−・標準からの式・
 *    ±10% の確かめ・入力の確かめ・本文・確かめの画面の行・続けて登録の入力。
 *  ★ 画面の待ちの上限（30 秒 ── 補遺 §6。2026-11-28 に決め直した）はここの WAIT_MS の 1 か所だけに置く（AC-U-8）。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ZcLogic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var UI_VERSION = 'ui-count-2'; // 点数管理の商品に型番・サイズ・検索用ワードを足し、検索の対象を広げた（2026-12-24）。前の ui-count-1 は点数管理を足した（2026-12-23 ── 計画 zc-2026-12-count）。前の ui-s7-11 は iPhone の印刷で空白の 2 ページ目が出ないように紙の高さを直した（2026-12-22）。前版はui-s7-10: iPhone のラベルの印刷を等倍・正しい位置にした（2026-12-22）。前版はui-s7-9: 下の固定の帯のボタンを、生地一覧と同じ高さ（下に 36px）に上げた（2026-12-22）。前版はui-s7-8: iPhone でプリンターを選ぶとラベルが消えて白紙になるのを直し、印刷の画面が開かないときも黙り込まないようにした（2026-12-22）。前版はui-s7-7: 使用者・廃棄者の名前を必須にした（ユーザーの希望 2026-12-22）。前版はui-s7-6: 認証後の現場マニュアルを追加。前版はui-s7-5。生地幅を 0.01 m きざみに・ラベルの印刷を現場にも・刷る面を選ぶ・仕入先を名前の横に・よく使う生地（2026-12-21）。前は ui-s7-4: 生地一覧を仕入先でも探せる・仕入先のプルダウン・在庫がある生地だけ表示（2026-12-21）。前は ui-s7-3: サインインのあと Google の窓を隠す・上の帯を固定に戻す・「詳しく」に上のボタンの状態（2026-12-21）。前は ui-s7-2: 上の帯の固定（ui-s7-1）をやめた ── iPhone の実機で帯のボタンが押せなくなった。ホーム画面のアイコンは残す（2026-12-21、計画 zc-2026-12-s7）。前は ui-s6a-1: 計画 zc-2026-12-s6a の C3（夜の処理の欄と注意の帯・削除済みの番号と日付・削除待ちの日数を設定から・ID を読めない行の本数）。前は ui-s5-2: 計画 zc-2026-12-s5 の C4（ラベルに載せる項目・右上の「QRを読む」・待つ間の動き）。前は ui-s5-1: 計画 zc-2026-12-s5 の C2（QR の読み取り・ラベルの印刷・QR の表示）。前は ui-s4d-2: 計画 zc-2026-12-s4d の C4（V-1 の答え「A ほかの欄にそろえる」── メールの欄を欄の見た目の決まりに入れた）。前は ui-s4d-1: 計画 zc-2026-12-s4d の C2（利用者の管理 ── 段 4 の補遺 第3部 §38・§40・§40.1）。前は ui-photospeed-1: 計画 zc-2026-12-photospeed の P1（写真をまとめて読む getPhotos・一覧は見えている行だけ・復元の欄の送り位置 H-1 ── 段 4 の補遺 第1部 第20版 §8.3a）。前は ui-s4c-2: 計画 zc-2026-12-s4c の C4（実機の答えの直し ── 削除待ちの一覧の行をカードに・「丸ごと廃棄」「誤登録の取消」の文字を danger に）。前は ui-s4c-1: 計画 zc-2026-12-s4c の C2（ロールの丸ごとの廃棄・誤登録の取消・その戻しと、削除待ちの一覧 ── 段 4 の補遺 第2部 §29・§29.1・§31 の 5〜7c）。前は ui-uilook-3: 計画 zc-2026-12-uilook の U5（入荷登録の 1 段目の主ボタンの文「次へ（長さの登録）」・入荷時の長さの段に ±10 m のボタン・0 m の保存の確かめの文 ── ユーザーの指示）。前は ui-uilook-2: 計画 zc-2026-12-uilook の U5（実機の答えの直し ── 見た目の基準 第5版: ゲージをモックの部品に・送り位置ほか）。前は ui-uilook-1: // 計画 zc-2026-12-uilook の U3（画面の見た目の仕上げ ── 見た目の基準 uilook-acceptance 第3版）。前は ui-rollattrs-1。前は ui-s4b-1: // 計画 zc-2026-12-s4b の C2（生地マスタと写真・生地の確認中 ── 段 4 の補遺 第1部 第10版 §7・§8・§10・§14 の 6）。前は ui-s3b-1: // 計画 zc-2026-12-s3b の C2（復元・要確認の印の一覧・確認済みにする ── 段 3 の補遺 第9版 §8.4・§10・§14 の 7）。前は ui-s2c3-1: // 計画 zc-2026-12-s2c3 の C3（入荷時長さの訂正と付帯情報の編集 ── C0 ③④・段 2 の補遺 第2部 §18）。前は ui-s2c2-2: // 計画 zc-2026-12-s2c2 の C6 の前の直し（保存の成功の返事で生地の前に読んだ中身の行を差し替える ── 対応表 §15・U-2）。前は ui-s2c2-1: 計画 zc-2026-12-s2c2 の C1（保存を待たずに次へ・自動のサインイン・種別の既定・ゲージ・履歴）。前は ui-s2c-1: 計画 zc-2026-12-s2c1 の C1（入荷登録の画面）。前は ui-s2s-2（S-2・S-3・S-5）、ui-s2s-1（開発用の道 L-7・底を測る道具）、段 2 の中の最後は ui-s2b-2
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
  // 入荷登録で「失敗と決まった」符号（受け口 06_ops.gs の ZC_FAILED_CODES_.register_rolls と、持ち主が片づけた STOPPED_NO_EFFECT ── 補遺 §2.1 の 2 行目）
  var REGISTER_FAILED = ['FORBIDDEN_ROLE', 'NOT_FOUND', 'FABRIC_INACTIVE', 'DATA_CONFLICT', 'OUT_OF_RANGE', 'BAD_DATE', 'TOO_LONG', 'ID_RETRY_EXHAUSTED', 'SEQ_EXHAUSTED', 'TOO_LARGE', 'STOPPED_NO_EFFECT'];
  // 入荷時長さの訂正・付帯情報の編集で「失敗と決まった」符号（受け口 06_ops.gs の ZC_FAILED_CODES_ ── 段 2 の補遺 第2部 §15.4。C0 ③ 3-1）
  var CORRECT_FAILED = ['FORBIDDEN_ROLE', 'NOT_FOUND', 'DATA_CONFLICT', 'DELETE_WAIT', 'NEEDS_STOCKTAKE', 'VERSION_CONFLICT', 'CORRECTION_NOT_ALLOWED', 'OUT_OF_RANGE', 'NO_CHANGE', 'TOO_LARGE', 'STOPPED_NO_EFFECT'];
  var EDIT_FAILED = ['FORBIDDEN_ROLE', 'NOT_FOUND', 'DATA_CONFLICT', 'DELETE_WAIT', 'VERSION_CONFLICT', 'BAD_DATE', 'TOO_LONG', 'OUT_OF_RANGE', 'NO_CHANGE', 'TOO_LARGE', 'STOPPED_NO_EFFECT']; // OUT_OF_RANGE は生地幅（計画 zc-2026-12-rollattrs ── 基準 AC-RA-U-6）
  // 復元・確認済みにするで「失敗と決まった」符号（受け口 06_ops.gs の ZC_FAILED_CODES_ ── 段 3 の補遺 §10.1・§10.2）。
  // ★ 確認済みにするの FORBIDDEN_ROLE は受け口が行を作らずに断る（§2.0 の 3b）が、送り直しても同じなので、失敗と決まった形で出す（文は「管理者だけができます」）
  var RESTORE_FAILED = ['FORBIDDEN_ROLE', 'NOT_FOUND', 'DATA_CONFLICT', 'RETIRED', 'NEEDS_STOCKTAKE', 'VERSION_CONFLICT', 'NOT_RESTORABLE', 'PREVIEW_STALE', 'RESTORE_DELETE_WAIT', 'RESTORE_CROSSES_OTHERS', 'RESTORE_CROSSES_RETIRE', 'RESTORE_TOO_MANY', 'RESTORE_TOO_OLD', 'EXCEEDS_INITIAL', 'NO_CHANGE', 'REASON_REQUIRED', 'TOO_LARGE', 'REASON_TOO_LONG', 'TOO_MANY_ROWS', 'STOPPED_NO_EFFECT'];
  // ロールの丸ごとの廃棄・取消（retire）とその戻し（unretire）で「失敗と決まった」符号（受け口 06_ops.gs の ZC_FAILED_CODES_.retire_roll・unretire_roll と STOPPED_NO_EFFECT ── 段 4 の補遺 第2部 §25・§29）
  var RETIRE_FAILED = ['FORBIDDEN_ROLE', 'NOT_FOUND', 'DATA_CONFLICT', 'RETIRED', 'DELETE_WAIT', 'NEEDS_STOCKTAKE', 'VERSION_CONFLICT', 'REASON_REQUIRED', 'TOO_LARGE', 'STOPPED_NO_EFFECT'];
  var UNRETIRE_FAILED = ['FORBIDDEN_ROLE', 'NOT_FOUND', 'DATA_CONFLICT', 'NOT_RETIRED', 'NEEDS_STOCKTAKE', 'VERSION_CONFLICT', 'TOO_LARGE', 'STOPPED_NO_EFFECT'];
  var RESOLVE_FAILED = ['FORBIDDEN_ROLE', 'NOT_FOUND', 'DATA_CONFLICT', 'NO_CHANGE', 'TOO_LARGE', 'NOTE_TOO_LONG', 'STOPPED_NO_EFFECT'];
  // ★ STOPPED_NO_EFFECT は、持ち主が「途中で止まり、何もしなかった」と片づけた操作（受け口 06_ops.gs の resultOf_ ── 種類を問わず返す）。保存・入荷登録と同じく失敗と決まった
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
    registered: '登録しました',
    registerUnknown: '登録できたかどうか分かりません。「結果を確かめる」を押してください',
    registerNotReceivedNoBody: '届いていません。もう一度、入力して登録してください', // 補遺 §2.3 の 3
    corrected: '入荷時長さを直しました',
    correctUnknown: '入荷時長さを直せたかどうか分かりません。「結果を確かめる」を押してください',
    infoEdited: '付帯情報を直しました',
    editUnknown: '付帯情報を直せたかどうか分かりません。「結果を確かめる」を押してください',
    editNotReceivedNoBody: '届いていません。もう一度、入力して直してください',
    restored: '戻しました',
    restoreUnknown: '戻せたかどうか分かりません。「結果を確かめる」を押してください',
    resolved: '確認済みにしました',
    resolveUnknown: '確認済みにできたかどうか分かりません。「結果を確かめる」を押してください',
    asideNotReceivedNoBody: '届いていませんでした。改めて操作してください', // 端末・退避から戻した復元・確認済みにする（本文を持たない ── §14 の 7 の補い）
    restoreUnavailable: 'いまは戻す操作を使えません',
    retired: '丸ごと廃棄しました',
    retiredCancel: '登録を取り消しました', // 結果の lifecycle が cancelled のとき（app.js が替える）
    retireUnknown: '廃棄・取消ができたかどうか分かりません。「結果を確かめる」を押してください',
    unretired: '戻しました',
    unretireUnknown: '廃棄・取消の戻しができたかどうか分かりません。「結果を確かめる」を押してください',
  };
  // 復元の失敗と決まった理由（段 3 の補遺 §10.1。次の動き ── 理由の欄へ戻る・プレビューを読み直す・履歴を読み直す ── は app.js が符号で決める）
  var RESTORE_FAILED_TEXT = {
    FORBIDDEN_ROLE: 'この操作はできません',
    NOT_FOUND: 'ロールか、選んだ履歴の行が見つかりません',
    DATA_CONFLICT: 'データに食い違いがあります。管理者に知らせてください',
    RETIRED: '廃棄・取消のロールです',
    NEEDS_STOCKTAKE: '棚卸しが要るロールです',
    VERSION_CONFLICT: '他の人が先に直しました。読み直してください',
    NOT_RESTORABLE: 'この行の前へは戻せません',
    PREVIEW_STALE: '確かめたあとに中身が変わりました。もう一度確かめてください',
    RESTORE_DELETE_WAIT: '0 m のロールを戻すのは管理者です',
    RESTORE_CROSSES_OTHERS: 'ほかの人の変更をまたぐので、管理者に頼んでください',
    RESTORE_CROSSES_RETIRE: '廃棄・取消・戻しをまたぐので、戻せません', // 段 4 の補遺 第2部 §27（★ 文は案 ── 対応表）
    RESTORE_TOO_MANY: '戻せる範囲を過ぎています',
    RESTORE_TOO_OLD: '戻せる範囲を過ぎています',
    EXCEEDS_INITIAL: '戻す先が今の入荷時長さを超えます。先に入荷時長さを直してください',
    NO_CHANGE: '今と同じ残量です',
    REASON_REQUIRED: '理由を書いてください（ほかの人の変更をまたぐため）',
    TOO_LARGE: '保存する内容の全体が上限を超えました。理由を短くしても超えるので、管理者に設定（予定の大きさの上限）の確認を頼んでください',
    REASON_TOO_LONG: '理由が長すぎて保存できません。短くしてください',
    TOO_MANY_ROWS: '変更が多すぎて戻せません',
    STOPPED_NO_EFFECT: '途中で止まり、何も変えていません。やり直せます',
  };
  var RESOLVE_FAILED_TEXT = {
    FORBIDDEN_ROLE: '管理者だけができます',
    NOT_FOUND: '印が見つからないか、食い違いがあります',
    DATA_CONFLICT: '印が見つからないか、食い違いがあります',
    NO_CHANGE: 'すでに確認済みです',
    TOO_LARGE: '保存する内容の全体が上限を超えました。管理者に設定（予定の大きさの上限）の確認を頼んでください',
    NOTE_TOO_LONG: 'メモが長すぎて保存できません。短くしてください',
    STOPPED_NO_EFFECT: '途中で止まり、何も変えていません。やり直せます',
  };
  // 履歴・プレビューの「戻せない」理由の記号（受け口 16_restore.gs ── 段 3 の補遺 §10.3。notFound は受け入れの基準 §1 で足した記号）
  var NOT_RESTORABLE_TEXT = {
    forbiddenRole: '戻せない役割です', checking: '確かめ中の操作があります', held: '確かめの要る操作があります', pending: 'このロールは確かめ中です',
    retired: '廃棄・取消のロールです', needsStocktake: '棚卸しが要るロールです', dataConflict: 'データに食い違いがあります', notRemaining: '残量の変更ではありません',
    deleteWait: '0 m のロールを戻すのは管理者です', crossesOthers: 'ほかの人の変更をまたぎます', crossesRetire: '廃棄・取消・戻しをまたぎます', tooMany: '戻せる範囲を過ぎています', tooOld: '戻せる範囲を過ぎています',
    exceedsInitial: '今の入荷時長さを超えます', noChange: '今と同じ残量です', tooManyRows: '変更が多すぎます', notFound: 'ロールが見つかりません',
  };
  // 入荷時長さの訂正・付帯情報の編集の失敗と決まった理由（C0 ③ 3-1。理由を出し、入力をそのロールに残す）
  var CORRECT_FAILED_TEXT = {
    FORBIDDEN_ROLE: 'この操作は許されていません',
    NOT_FOUND: 'このロールは見つかりません',
    DATA_CONFLICT: '記録が食い違っています（管理者が確かめます）',
    DELETE_WAIT: 'このロールは削除待ちのため、直せません',
    NEEDS_STOCKTAKE: '棚卸しが要るため、直せません（管理者に連絡してください）',
    VERSION_CONFLICT: '他の人が先に直しました。読み直してください',
    CORRECTION_NOT_ALLOWED: 'このロールの入荷時長さは直せません（登録した人が使う前だけ。ほかは管理者に連絡してください）',
    OUT_OF_RANGE: '長さが範囲の外です（使いかけのロールは残量より短くできません）',
    NO_CHANGE: '値が変わっていません',
    TOO_LARGE: '記録が大きすぎて直せません（管理者に連絡してください）',
    STOPPED_NO_EFFECT: '途中で止まり、何も変えていません。やり直せます',
  };
  var EDIT_FAILED_TEXT = {
    FORBIDDEN_ROLE: 'この操作は許されていません',
    NOT_FOUND: 'このロールは見つかりません',
    DATA_CONFLICT: '記録が食い違っています（管理者が確かめます）',
    DELETE_WAIT: 'このロールは削除待ちのため、直せません',
    VERSION_CONFLICT: '他の人が先に直しました。読み直してください',
    BAD_DATE: '入荷日が正しくありません（今日より後の日は選べません）',
    TOO_LONG: '仕入先・案件番号・所有者・備考のどれかが長すぎます',
    OUT_OF_RANGE: '生地幅が範囲の外です（読み直してから合わせ直してください）',
    NO_CHANGE: '値が変わっていません',
    TOO_LARGE: '記録が大きすぎて直せません（備考を短くするか、管理者に連絡してください）',
    STOPPED_NO_EFFECT: '途中で止まり、何も変えていません。やり直せます',
  };
  // 廃棄・取消とその戻しの失敗と決まった理由（段 4 の補遺 第2部 §29 の表。FORBIDDEN_ROLE・NOT_FOUND・DATA_CONFLICT・VERSION_CONFLICT は編集の文 ── ★ ほかの文は案）
  var RETIRE_FAILED_TEXT = {
    FORBIDDEN_ROLE: EDIT_FAILED_TEXT.FORBIDDEN_ROLE,
    NOT_FOUND: EDIT_FAILED_TEXT.NOT_FOUND,
    DATA_CONFLICT: EDIT_FAILED_TEXT.DATA_CONFLICT,
    RETIRED: 'このロールはすでに廃棄・取消されています',
    DELETE_WAIT: '0 m の削除待ちのロールは、廃棄できません（戻すのは復元）',
    NEEDS_STOCKTAKE: '棚卸しが要るため、廃棄・取消できません',
    VERSION_CONFLICT: EDIT_FAILED_TEXT.VERSION_CONFLICT,
    REASON_REQUIRED: '理由を入れてください',
    TOO_LARGE: '理由が長すぎます。短くしてください', // 編集の文（備考を短くする案内）は使わない
    STOPPED_NO_EFFECT: EDIT_FAILED_TEXT.STOPPED_NO_EFFECT,
  };
  var UNRETIRE_FAILED_TEXT = {
    FORBIDDEN_ROLE: EDIT_FAILED_TEXT.FORBIDDEN_ROLE,
    NOT_FOUND: EDIT_FAILED_TEXT.NOT_FOUND,
    DATA_CONFLICT: EDIT_FAILED_TEXT.DATA_CONFLICT,
    NOT_RETIRED: 'このロールは廃棄・取消されていません',
    NEEDS_STOCKTAKE: '棚卸しが要るため、戻せません',
    VERSION_CONFLICT: EDIT_FAILED_TEXT.VERSION_CONFLICT,
    TOO_LARGE: '理由が長すぎます。短くしてください',
    STOPPED_NO_EFFECT: EDIT_FAILED_TEXT.STOPPED_NO_EFFECT,
  };
  // 入荷登録の失敗と決まった理由（AC-U-I-7 ── 補遺 §2.1。理由を出し、入力を残す）
  var REGISTER_FAILED_TEXT = {
    FORBIDDEN_ROLE: 'この操作は許されていません',
    NOT_FOUND: 'この生地は見つかりません',
    FABRIC_INACTIVE: 'この生地は使われていないため、登録できません',
    DATA_CONFLICT: '記録が食い違っています（管理者が確かめます）',
    OUT_OF_RANGE: '本数・長さ・生地幅のどれかが範囲の外です',
    BAD_DATE: '入荷日が正しくありません（今日より後の日は選べません）',
    TOO_LONG: '仕入先・案件番号・所有者・備考のどれかが長すぎます',
    ID_RETRY_EXHAUSTED: '番号を振れませんでした。もう一度押してください',
    SEQ_EXHAUSTED: 'この生地のロール番号を使い切りました（管理者に連絡してください）',
    TOO_LARGE: '一度に登録する量が多すぎます。本数を減らしてください',
    STOPPED_NO_EFFECT: '途中で止まり、何も変えていません。やり直せます',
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
  /**
   * 受け口の入荷登録の結果の形か（14_intake.gs: { code: 'OK', fabricId, rolls: [{ rollId, rollLabel }…], fabricVersion, historyIds }。
   * 数が 1 以上で、作った組と履歴の ID の数がそろう ── 補遺 §2.1 の 1 行目）
   */
  /**
   * 入荷登録の結果の形（補遺 §2.1 の 1 行目）。expect: 送った操作の { fabricId, count }（分からない欄は null ── 本人が替わって戻した操作など）。
   * 生地と本数が送った操作と同じで、ロール ID・番号・履歴 ID がそれぞれ重ならないときだけ成功の形（Codex tg-s2c-intake-ui 第1巡 R1-3）。
   */
  function validRegisterResult(r, expect) {
    if (!r || typeof r !== 'object' || r.code !== 'OK') return false;
    if (typeof r.fabricId !== 'string' || r.fabricId === '' || !nonNegInt(r.fabricVersion)) return false;
    if (!Array.isArray(r.rolls) || r.rolls.length < 1 || !Array.isArray(r.historyIds) || r.historyIds.length !== r.rolls.length) return false;
    var e = expect && typeof expect === 'object' ? expect : {};
    if (typeof e.fabricId === 'string' && r.fabricId !== e.fabricId) return false;
    if (typeof e.count === 'number' && r.rolls.length !== e.count) return false;
    var ok = r.rolls.every(function (x) { return !!x && typeof x.rollId === 'string' && x.rollId !== '' && typeof x.rollLabel === 'string' && x.rollLabel !== ''; }) &&
      r.historyIds.every(function (h) { return typeof h === 'string' && h !== ''; });
    if (!ok) return false;
    var distinct = function (list) { var seen = {}; return list.every(function (v) { var k = 'k:' + v; if (own(seen, k)) return false; seen[k] = true; return true; }); };
    return distinct(r.rolls.map(function (x) { return x.rollId; })) && distinct(r.rolls.map(function (x) { return x.rollLabel; })) && distinct(r.historyIds);
  }
  /**
   * 入荷時長さの訂正の結果の形（受け口 15_correct.gs: { code: 'OK', rollId, version, beforeInitialUnits, initialUnits, remainingUnits, historyId }）。
   * expect: 送った操作の { rollId, initialUnits }（分からない欄は null ── 端末・前の本人から戻した操作）。食い違えば成功の形ではない
   */
  function validCorrectResult(r, expect) {
    if (!r || typeof r !== 'object' || r.code !== 'OK') return false;
    if (typeof r.rollId !== 'string' || r.rollId === '' || !nonNegInt(r.version) || typeof r.historyId !== 'string' || r.historyId === '') return false;
    if (!nonNegInt(r.beforeInitialUnits) || !nonNegInt(r.initialUnits) || !nonNegInt(r.remainingUnits)) return false;
    // 受け口が成功で返せる長さだけ（本文の有無によらない ── 段 2 の補遺 第2部 §14.1 の 7・§15.1）: 新しい長さは 1 以上で前と違い、残量はそれ以下
    if (r.initialUnits < 1 || r.initialUnits === r.beforeInitialUnits || r.remainingUnits > r.initialUnits) return false;
    var e = expect && typeof expect === 'object' ? expect : {};
    if (typeof e.rollId === 'string' && r.rollId !== e.rollId) return false;
    if (typeof e.initialUnits === 'number' && r.initialUnits !== e.initialUnits) return false;
    return true;
  }
  // 列の名前の順（受け口の changedFields の順）。あとの 3 つはロールの属性（計画 zc-2026-12-rollattrs ── 基準 AC-RA-U-6）
  var INFO_COLS = ['received_date', 'supplier', 'project_no', 'note', 'owner', 'width_units', 'face_side'];
  var WIDTH_COL = 'width_units'; // 変更後が数か "" の列（ほかは文字）
  /**
   * 付帯情報の編集の結果の形（{ code: 'OK', rollId, version, historyId, changedFields }）。changedFields は 7 つの列の名前のうち 1 つ以上で、重ならない。
   * expect: { rollId, fields: 送った欄の列の名前の並び }（分からない欄は null）。送った欄と結果の欄が違えば成功の形ではない
   */
  function validEditResult(r, expect) {
    if (!r || typeof r !== 'object' || r.code !== 'OK') return false;
    if (typeof r.rollId !== 'string' || r.rollId === '' || !nonNegInt(r.version) || typeof r.historyId !== 'string' || r.historyId === '') return false;
    var cf = r.changedFields;
    if (!Array.isArray(cf) || cf.length < 1) return false;
    var seen = {};
    for (var i = 0; i < cf.length; i++) { if (INFO_COLS.indexOf(cf[i]) < 0 || own(seen, cf[i])) return false; seen[cf[i]] = true; }
    var e = expect && typeof expect === 'object' ? expect : {};
    if (typeof e.rollId === 'string' && r.rollId !== e.rollId) return false;
    if (Array.isArray(e.fields) && (e.fields.length !== cf.length || !e.fields.every(function (c) { return own(seen, c); }))) return false;
    return true;
  }
  /**
   * 復元の結果の形（受け口 16_restore.gs: { code: 'OK', rollId, version, beforeUnits, remainingUnits, historyId, restoredFromHistoryId }）。
   * expect: 送った操作の { rollId, targetHistoryId }（分からない欄は null ── 端末・前の本人から戻した操作）。食い違えば成功の形ではない
   */
  function validRestoreResult(r, expect) {
    if (!r || typeof r !== 'object' || r.code !== 'OK') return false;
    if (typeof r.rollId !== 'string' || r.rollId === '' || !nonNegInt(r.version) || typeof r.historyId !== 'string' || r.historyId === '') return false;
    if (!nonNegInt(r.beforeUnits) || !nonNegInt(r.remainingUnits) || r.beforeUnits === r.remainingUnits) return false; // 受け口は今と同じ残量へは戻さない（NO_CHANGE）
    if (typeof r.restoredFromHistoryId !== 'string' || r.restoredFromHistoryId === '') return false;
    var e = expect && typeof expect === 'object' ? expect : {};
    if (typeof e.rollId === 'string' && r.rollId !== e.rollId) return false;
    if (typeof e.targetHistoryId === 'string' && r.restoredFromHistoryId !== e.targetHistoryId) return false;
    return true;
  }
  // 廃棄・取消の mode と、結果の状態（lifecycle）の組（段 4 の補遺 第2部 §25.1）
  var RETIRE_MODES = { discard: 'discarded', cancel: 'cancelled' };
  /**
   * 廃棄・取消の結果の形（受け口 19_retire.gs: { code: 'OK', rollId, version, historyId, lifecycle, deleteWaitSince } ── キーの組も同じ）。
   * expect: 送った操作の { rollId, version: 送ったときの更新番号, mode }（分からない欄は null ── 端末・前の本人から戻した操作で残していない形）。
   * ロールが送ったロール・lifecycle が送った mode の組・version が送った更新番号＋1 のときだけ成功の形（§25.1 の最後の行）
   */
  function validRetireResult(r, expect) {
    if (!r || typeof r !== 'object' || Array.isArray(r) || r.code !== 'OK') return false;
    var k = Object.keys(r);
    if (k.length !== 6 || ['code', 'rollId', 'version', 'historyId', 'lifecycle', 'deleteWaitSince'].some(function (x) { return !own(r, x); })) return false;
    if (typeof r.rollId !== 'string' || r.rollId === '' || !nonNegInt(r.version) || r.version < 1 || typeof r.historyId !== 'string' || r.historyId === '') return false;
    if (r.lifecycle !== 'discarded' && r.lifecycle !== 'cancelled') return false;
    if (typeof r.deleteWaitSince !== 'string' || r.deleteWaitSince === '') return false;
    var e = expect && typeof expect === 'object' ? expect : {};
    if (typeof e.rollId === 'string' && r.rollId !== e.rollId) return false;
    if (typeof e.mode === 'string' && r.lifecycle !== (own(RETIRE_MODES, e.mode) ? RETIRE_MODES[e.mode] : '')) return false;
    if (typeof e.version === 'number' && r.version !== e.version + 1) return false;
    return true;
  }
  /** 戻しの結果の形（{ code: 'OK', rollId, version, historyId } ── キーの組も同じ）。expect: { rollId, version } */
  function validUnretireResult(r, expect) {
    if (!r || typeof r !== 'object' || Array.isArray(r) || r.code !== 'OK') return false;
    var k = Object.keys(r);
    if (k.length !== 4 || ['code', 'rollId', 'version', 'historyId'].some(function (x) { return !own(r, x); })) return false;
    if (typeof r.rollId !== 'string' || r.rollId === '' || !nonNegInt(r.version) || r.version < 1 || typeof r.historyId !== 'string' || r.historyId === '') return false;
    var e = expect && typeof expect === 'object' ? expect : {};
    if (typeof e.rollId === 'string' && r.rollId !== e.rollId) return false;
    if (typeof e.version === 'number' && r.version !== e.version + 1) return false;
    return true;
  }
  /** 確認済みにするの結果の形（{ code: 'OK', flagId }）。expect: { flagId }（分からなければ null） */
  function validResolveResult(r, expect) {
    if (!r || typeof r !== 'object' || r.code !== 'OK' || typeof r.flagId !== 'string' || r.flagId === '') return false;
    var e = expect && typeof expect === 'object' ? expect : {};
    return !(typeof e.flagId === 'string' && r.flagId !== e.flagId);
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
  // 書き込みの種類ごとの表（残量の保存 save・入荷登録 register ── 補遺 §2.1: 分け方は同じで、成功の形・失敗の符号と文・文だけが違う）
  // 書き込みの種類ごとの表（save 残量の保存 ／ register 入荷登録 ／ correct 入荷時長さの訂正 ／ edit 付帯情報の編集）。答えの分け方は 1 つ（C0 ③ 3-1）
  var WRITE_KINDS = {
    save: { valid: validSaveResult, failed: SAVE_FAILED, failedText: SAVE_FAILED_TEXT, ok: T.saved, unknown: T.unknown, failedDefault: '保存できませんでした', noun: '保存' },
    register: { valid: validRegisterResult, failed: REGISTER_FAILED, failedText: REGISTER_FAILED_TEXT, ok: T.registered, unknown: T.registerUnknown, failedDefault: '登録できませんでした', noun: '入荷登録' },
    correct: { valid: validCorrectResult, failed: CORRECT_FAILED, failedText: CORRECT_FAILED_TEXT, ok: T.corrected, unknown: T.correctUnknown, failedDefault: '直せませんでした', noun: '入荷時長さの訂正' },
    edit: { valid: validEditResult, failed: EDIT_FAILED, failedText: EDIT_FAILED_TEXT, ok: T.infoEdited, unknown: T.editUnknown, failedDefault: '直せませんでした', noun: '付帯情報の編集' },
    restore: { valid: validRestoreResult, failed: RESTORE_FAILED, failedText: RESTORE_FAILED_TEXT, ok: T.restored, unknown: T.restoreUnknown, failedDefault: '戻せませんでした', noun: '復元' },
    resolve: { valid: validResolveResult, failed: RESOLVE_FAILED, failedText: RESOLVE_FAILED_TEXT, ok: T.resolved, unknown: T.resolveUnknown, failedDefault: '確認済みにできませんでした', noun: '印の確認' },
    // 段 4 の補遺 第2部 §29: ロールの丸ごとの廃棄・誤登録の取消（retire ── 受け口 retireRoll）とその戻し（unretire ── unretireRoll）
    retire: { valid: validRetireResult, failed: RETIRE_FAILED, failedText: RETIRE_FAILED_TEXT, ok: T.retired, unknown: T.retireUnknown, failedDefault: '廃棄・取消できませんでした', noun: '廃棄・取消' },
    unretire: { valid: validUnretireResult, failed: UNRETIRE_FAILED, failedText: UNRETIRE_FAILED_TEXT, ok: T.unretired, unknown: T.unretireUnknown, failedDefault: '戻せませんでした', noun: '廃棄・取消の戻し' },
  };
  // 種類を渡さない呼び方（undefined）は残量の保存（開発用の道具の 2 か所 ── 保存だけを送る）。端末・前の本人から戻す操作は、4 つの種類のほかを落としてから渡す（app.js の storeValid・takeAside）
  // 種類を明示したのに知らない（4 つのどれでもない）ときは保存に倒さない: 成功の形も失敗の符号も持たず、答えは「結果が分からない」（C0 3-2）
  var UNKNOWN_KIND = { valid: function () { return false; }, failed: [], failedText: {}, ok: T.unknown, unknown: T.unknown, failedDefault: T.unknown, noun: '書き込み' };
  function writeKind(kind) { return own(WRITE_KINDS, kind) ? WRITE_KINDS[kind] : kind === undefined ? WRITE_KINDS.save : UNKNOWN_KIND; }
  /** 書き込みの種類の名前（帯の文 ──「結果を確かめていない○○があります」）。 */
  function writeNoun(kind) { return writeKind(kind).noun; }
  /** その種類の失敗の文が「見つからない」か（知らせのボタンを「一覧を読み直す」にする ── C0 ④ の表）。 */
  function isNotFoundText(kind, text) { var K = writeKind(kind); return own(K.failedText, 'NOT_FOUND') && text === K.failedText.NOT_FOUND; }

  function saveOutcome(transport, code, data, kind, expect) {
    var K = writeKind(kind);
    if (transport !== 'response') return { outcome: 'unknown', text: K.unknown, next: 'query' };
    if (code === 'OK') {
      // 成功と出すのは、結果の欄が受け口の結果の形のときだけ（欠けていれば結果が分からないとして照会へ ── Codex 第2巡 C2-R12・補遺 §2.1）。
      // expect: 送った操作の中身（入荷登録の生地と本数）。食い違えば成功と出さず照会へ
      if (!K.valid(data && data.result, expect)) return { outcome: 'unknown', text: K.unknown, next: 'query' };
      return { outcome: 'success', text: K.ok, next: 'reload' };
    }
    if (has(K.failed, code)) return { outcome: 'failed', text: K.failedText[code], next: 'newId' };
    if (code === 'OPERATION_MISMATCH') return { outcome: 'mismatch', text: T.mismatch, next: 'none' };
    if (code === 'UNVERIFIABLE') return { outcome: 'unverifiable', text: unverifiableText(data), next: 'none' };
    if (code === 'BUSY') return { outcome: 'notAccepted', text: T.busy, next: 'resendSame' }; // 錠の前の拒否（2026-11-23 ユーザー「推奨のとおり」）
    if (code === 'MAINTENANCE') return { outcome: 'notAccepted', text: T.maintenance, next: 'none' };
    if (code === 'STALE_OPERATION') return { outcome: 'notAccepted', text: T.stale, next: 'none' };
    if (code === 'HELD_FOR_REVIEW') return { outcome: 'notAccepted', text: T.held, next: 'none' };
    if (code === 'BAD_REQUEST') return { outcome: 'notAccepted', text: T.badRequest, next: 'none' }; // 本文の形の拒否（何も書かない ── 受け口の入口の順の 0）
    var a = authKind(code);
    // 本人の拒否・期限切れ・トークンの形の拒否は、サインインし直して元の操作 ID で照会する（C0 ④ の表・AC-U-W-7 第11版）。auth: 本人の拒否なら自動で入り直さない
    if (a) return { outcome: 'notAccepted', text: a.text, next: a.kind === 'unavailable' ? 'none' : 'signin', auth: a.kind };
    // CHECKING・STORE_UNAVAILABLE・MISCONFIGURED・知らない符号: 成功とも失敗とも出さず照会へ（AC-U-W-8・AC-U-W-9）
    return { outcome: 'unknown', text: K.unknown, next: 'query' };
  }
  /** 入荷登録（registerRolls）の返事（AC-U-I-7 ── 補遺 §2.2。saveOutcome の表を入荷登録の形・符号で当てる）。 */
  function registerOutcome(transport, code, data, expect) { return saveOutcome(transport, code, data, 'register', expect); }

  /**
   * 照会（query）の返事（§5 の AC-U-Q-1〜Q-10）。data は返事の data（無ければ null）。
   * 返す: { outcome, text, next }（next は saveOutcome と同じ語。queryAgain は「同じ操作 ID で照会をくり返せる」）
   */
  function queryOutcome(transport, code, data, kind, expect) {
    var K = writeKind(kind); // 照会した操作の種類（save・register）。成功の形と失敗の文だけが変わる
    if (transport !== 'response') return { outcome: 'unknown', text: T.queryFailed, next: 'queryAgain' };
    var d = data && typeof data === 'object' ? data : {};
    if (code === 'DONE') {
      if (!K.valid(d.result, expect)) return { outcome: 'unknown', text: T.queryFailed, next: 'queryAgain' }; // 結果を読めない・送った中身と食い違う答えでは照会を閉じない（C2-R12）
      return { outcome: 'success', text: K.ok, next: 'reload' };
    }
    if (code === 'FAILED') {
      var rc = d.result && typeof d.result.code === 'string' ? d.result.code : '';
      if (rc === '' || K === UNKNOWN_KIND) return { outcome: 'unknown', text: T.queryFailed, next: 'queryAgain' }; // 理由を読めない答え・知らない種類の操作では照会を閉じない（C0 3-2）
      return { outcome: 'failed', text: own(K.failedText, rc) ? K.failedText[rc] : K.failedDefault, next: 'newId' };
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
    if (a) return { outcome: 'unknown', text: a.text, next: a.kind === 'unavailable' ? 'queryAgain' : 'signin', auth: a.kind };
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
  // 入荷時の長さの段の増減のボタン（E-32 ── 2026-12-17 ユーザー「入荷時の長さを登録する画面では、±10mのボタンも設置してください。」）。
  // 3 列 2 行に並べる: 上の行が減らす側、下の行が増やす側で、同じ列が同じ刻み（左から 10 m・1 m・0.1 m）
  var INTAKE_STEPS = [
    { label: '−10 m', delta: -100 },
    { label: '−1 m', delta: -10 },
    { label: '−0.1 m', delta: -1 },
    { label: '＋10 m', delta: 100 },
    { label: '＋1 m', delta: 10 },
    { label: '＋0.1 m', delta: 1 },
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
  // 残量のカードの行（見た目の基準 E-22 ── 3-3 A）: 変えていないときは操作の説明、変えたときは「前 → 後（増減）」
  function adjustText(current, adjusted) {
    if (typeof current !== 'number' || typeof adjusted !== 'number') return '';
    if (adjusted === current) return 'ゲージかボタンで、使ったあとに残っている長さに合わせます';
    var sign = adjusted < current ? '−' : '＋';
    return unitsText(current) + ' → ' + unitsText(adjusted) + '（' + sign + unitsText(Math.abs(adjusted - current)) + '）';
  }
  /** 長さの数だけ（「m」を付けない。大きい数字の欄 ── E-22・E-32）。数でなければ「確認中」。 */
  function unitsNumber(u) { var t = unitsText(u); return / m$/.test(t) ? t.slice(0, -2) : t; }

  /** コメントの長さが上限の内か（空も可。AC-U-W-12）。 */
  function reasonOk(reason) {
    return reason === undefined || reason === null || (typeof reason === 'string' && reason.length <= REASON_MAX);
  }

  // ---- 使用者・廃棄者の名前（ユーザーの希望 2026-12-22 ── 使用・廃棄の保存と丸ごと廃棄で必須。形は受け口 08_w1.gs の personOk_ と同じ） ----
  var PERSON_MAX = 50, PERSON_KEEP = 12;
  function personText(v) { return typeof v === 'string' ? v.trim() : ''; }
  function personOk(v) { var t = personText(v); return t !== '' && t.length <= PERSON_MAX && !/[\u0000-\u001f\u007f\u2028\u2029]/.test(t); }
  /** 名前の欄の呼び方: 廃棄のときは「廃棄者」、ほかは「使用者」 */
  function personLabel(chosen) { return chosen === 'discard' ? '廃棄者' : '使用者'; }
  /** 端末に残した文字を名前の並び（新しい順）に解く。読めなければ空 */
  function personsOf(text) {
    var a;
    try { a = JSON.parse(text); } catch (e) { return []; }
    return Array.isArray(a) ? a.filter(function (x, i) { return typeof x === 'string' && personText(x) === x && personOk(x) && a.indexOf(x) === i; }).slice(0, PERSON_KEEP) : [];
  }
  /** 使った名前を先頭に足した並び（重ねない・多ければ古いものから落とす） */
  function personsWith(list, name) {
    var t = personText(name);
    return personOk(t) ? [t].concat(list.filter(function (x) { return x !== t; })).slice(0, PERSON_KEEP) : list;
  }

  /**
   * 保存の要求の本文（トークンは呼ぶ側が足す）。s: { operationId, roll, adjusted, chosen, person, reason }
   * 減らすときだけ saveType（use・discard）を入れる。コメントは前後の空白を除いて、空でなければ入れる。
   */
  function savePayload(s) {
    var body = { kind: 'saveRemaining', operationId: s.operationId, rollId: s.roll.rollId, version: s.roll.version, remainingUnits: s.adjusted };
    var type = saveTypeFor(s.roll.remainingUnits, s.adjusted, s.chosen);
    if (type) body.saveType = type;
    if (type === 'use' || type === 'discard') body.person = personText(s.person);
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
  /** ロールの返事が、送った先のロールだと分かり、画面で見分ける欄（ロール番号・生地名・生地の ID）を出せるか（AC-U-R-4・設計書 1.5-5 ── Codex tg-s2c2-ui-v2 第3巡 UI-V2-R3-1）。数の形は見ない（rollDetailComplete） */
  function rollIdentified(roll, rollId) {
    return !!roll && typeof roll === 'object' && typeof roll.rollId === 'string' && roll.rollId !== '' && roll.rollId === rollId
      && shownValue(roll.rollLabel) && shownValue(roll.fabricId) && (roll.fabricChecking === true || shownValue(roll.fabricName)); // 生地の確認中は生地名の代わりに印（段 4 の補遺 §8.2）
  }
  function rollDetailComplete(roll, rollId) {
    if (!roll || typeof roll !== 'object') return false;
    if (typeof roll.rollId !== 'string' || roll.rollId === '' || roll.rollId !== rollId) return false;
    if (!shownValue(roll.rollLabel) || !shownValue(roll.fabricId) || !(roll.fabricChecking === true || shownValue(roll.fabricName))) return false;
    if (ROLL_STATUSES.indexOf(roll.status) < 0) return false;
    if (!finiteNumber(roll.version)) return false;
    // 付帯情報の確認中（段 2 の補遺 第2部 §18 の 2）: 付帯 4 欄とロールの属性 3 つ（7 欄）とも null だけが正しい（実際の空欄 "" と分ける ── 基準 AC-RA-U-6）。
    // 生地幅の選択肢・上限は見ない（上限の不備でも詳細を出す ── AC-RA-U-9）
    if (roll.infoChecking === true && !(roll.receivedDate === null && roll.supplier === null && roll.projectNo === null && roll.note === null &&
      roll.owner === null && roll.widthUnits === null && roll.faceSide === null)) return false;
    // 要確認のロールは入荷時長さも残量も出さない（受け口は null を返す ── 第2部 §18 の 1）。数との組は形の違う返事
    if (roll.status === 'needs_review') return roll.initialUnits === null && roll.remainingUnits === null;
    return finiteNumber(roll.initialUnits) && finiteNumber(roll.remainingUnits);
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
    if (typeof f.fabricId !== 'string' || f.fabricId === '') return false;
    // 生地の操作の確認中（段 4 の補遺 §8.1 ── R2-4）: 生地の欄を返さない。数の欄は今のとおり（§12 の問い 3「数は出す」）
    if (f.fabricChecking !== true && (!shownValue(f.fabricName) || !shownValue(f.fabricCode))) return false;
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
  /**
   * 保存の成功の返事に添えたロールの中身で、生地の前に読んだ中身のそのロールの行を差し替える（AC-U-W-5 第13版・対応表 §15）。
   * 差し替えられないときは null（呼ぶ側は前に読んだ中身を捨てたままにする）。data は変えない（組み直した写しを返す）。
   *  - 前に読んだ中身の形が正しく、生地の ID が合い、確認中でない（確認中なら行と数える行が合わない ── 決まり 4）
   *  - 返事のロールの生地が同じで、前に読んだ中身にその行があり、行の更新番号（有限の数）より返事の更新番号が大きい（決まり 2・3）
   *  - 返事の状態が in_use・unused なら行を差し替え、delete_wait なら行を外して削除待ちの本数（数のときだけ）に 1 足す。ほかは null（決まり 4）
   *  - 集計は残った行から受け口（10_read.gs の fabricSummary_）と同じ式で計算し直す: 合計・本数・使いかけ（inUse）・未使用（unused）。並びは変えない（決まり 5）
   *  - 組み直した中身が fabricDataComplete を通らなければ null（決まり 8）
   * ★ 受け口の生地の数え方を変えるときは、ここも直す（AC-U-W-5 第13版）。★ inUse の並びは行の並び（受け口はシートの並び ── 画面は inUse を出さない）
   */
  function patchFabricMemo(data, roll, fabricId) {
    if (!fabricDataComplete(data, fabricId) || data.fabric.checking !== false || data.fabric.fabricChecking === true) return null; // 生地の確認中の中身は組み直さない（段 4）
    if (!roll || roll.fabricId !== fabricId || !finiteNumber(roll.version)) return null;
    var idx = -1;
    data.rolls.forEach(function (r, i) { if (r.rollId === roll.rollId) idx = i; });
    if (idx < 0) return null;
    var row = data.rolls[idx];
    if (!finiteNumber(row.version) || !(roll.version > row.version)) return null;
    if (!data.rolls.every(function (r) { return r.status === 'in_use' || r.status === 'unused'; })) return null; // 確認中でなければ並ぶ行だけ（念のため）
    var rows = data.rolls.slice();
    var fabric = {};
    Object.keys(data.fabric).forEach(function (k) { fabric[k] = data.fabric[k]; });
    if (roll.status === 'in_use' || roll.status === 'unused') {
      if (!finiteNumber(roll.remainingUnits)) return null;
      var nr = {};
      Object.keys(row).forEach(function (k) { nr[k] = row[k]; });
      nr.remainingUnits = roll.remainingUnits; nr.status = roll.status; nr.version = roll.version;
      rows[idx] = nr;
    } else if (roll.status === 'delete_wait') {
      if (!finiteNumber(fabric.deleteWaitCount)) return null;
      rows.splice(idx, 1);
      fabric.deleteWaitCount = fabric.deleteWaitCount + 1;
    } else {
      return null;
    }
    var total = 0, inUse = [], unusedCount = 0, unusedUnits = 0;
    rows.forEach(function (r) {
      total += r.remainingUnits;
      if (r.status === 'in_use') inUse.push({ rollLabel: r.rollLabel, units: r.remainingUnits });
      else { unusedCount++; unusedUnits += r.remainingUnits; }
    });
    fabric.totalUnits = total; fabric.count = rows.length; fabric.inUse = inUse; fabric.unused = { count: unusedCount, units: unusedUnits };
    var out = {};
    Object.keys(data).forEach(function (k) { out[k] = data[k]; });
    out.fabric = fabric; out.rolls = rows;
    return fabricDataComplete(out, fabricId) ? out : null;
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
  function cacheNoteText(atMs, failed, afterSave) {
    if (failed) return T.cacheFailed;
    var d = new Date(atMs);
    var two = function (n) { return (n < 10 ? '0' : '') + n; };
    // afterSave: 保存を送って生地の詳細へ戻った（C-2 ── 計画 zc-2026-12-s2c2 の C0 ② 2-4）。保存の結果が出たら読み直す
    return '前に読んだ内容です（' + two(d.getHours()) + ':' + two(d.getMinutes()) + '）。' + (afterSave ? '保存の結果が出たら読み直します' : '新しい内容を読んでいます');
  }

  /**
   * 保存ボタンを押せるか（AC-U-W-2・AC-U-R-5・AC-U-W-4・AC-U-Q-11・AC-U-W-12）。
   * s: { editable, epoch, current, adjusted, chosen, person, reason, busy, pending }。減らすときは名前も必須
   */
  function canSave(s) {
    if (!s || s.busy || s.pending) return false;
    if (!reasonOk(s.reason)) return false;
    if (s.editable !== true) return false;
    if (typeof s.epoch !== 'number') return false;
    if (typeof s.current !== 'number' || typeof s.adjusted !== 'number') return false;
    if (s.adjusted === s.current) return false;
    if (s.adjusted < s.current && (saveTypeFor(s.current, s.adjusted, s.chosen) === null || !personOk(s.person))) return false;
    return true;
  }

  // ---- 入荷登録（AC-U-I-2〜AC-U-I-6 ── 計画 zc-2026-12-s2c1） ----
  // ★ 上限は受け口の Settings の既定（01_config.gs の SETTING_DEFAULTS）と同じ値を、画面ではここの 1 か所に置く（AC-U-I-2）。設定を変えたら、ここも変える
  var INTAKE = { MAX_COUNT: 10, MAX_LENGTH_UNITS: 2000, MAX_TEXT: 100, MAX_NOTE: 500, TOLERANCE: 0.1 };
  var DATE_FORM = /^\d{4}-\d{2}-\d{2}$/;

  // ---- 入荷時長さの訂正・付帯情報の編集（C0 ④ 4-3・4-4 ── 段 2 の補遺 第2部 §13） ----
  // 上限は入荷登録と同じ値（受け口は Settings の register_max_* を読む ── 第2部 §14.1 の 7・§14.3 の 5。画面は押す前の目安で、最後に決めるのは受け口）
  /** 訂正の入力の確かめ。roll: 今のロール詳細。units: 新しい入荷時長さ。返す: 押せない理由の文の並び（空なら押せる）。 */
  function correctProblems(roll, units) {
    var out = [];
    if (!roll || !finiteNumber(roll.initialUnits)) return ['入荷時長さを読めていません'];
    if (!nonNegInt(units) || units < 1 || units > INTAKE.MAX_LENGTH_UNITS) out.push('入荷時長さは 0.1 m〜' + unitsText(INTAKE.MAX_LENGTH_UNITS) + ' です');
    else if (units === roll.initialUnits) out.push('今と同じ長さです');
    else if (roll.status === 'in_use' && finiteNumber(roll.remainingUnits) && units < roll.remainingUnits) out.push('使いかけのロールは、残量（' + unitsText(roll.remainingUnits) + '）より短くできません');
    return out;
  }
  /** 訂正の確かめの文（前と後。未使用なら残量も同じ長さに変わる ── 第2部 §14.2）。 */
  function correctLines(roll, units) {
    if (!roll || !finiteNumber(roll.initialUnits) || !finiteNumber(units)) return [];
    var out = ['入荷時長さ ' + unitsText(roll.initialUnits) + ' → ' + unitsText(units)];
    if (roll.status === 'unused' && finiteNumber(roll.remainingUnits)) out.push('残量も ' + unitsText(roll.remainingUnits) + ' → ' + unitsText(units) + ' に変わります');
    else out.push('残量は変わりません（' + unitsText(roll.remainingUnits) + '）');
    return out;
  }
  /** 訂正の要求の本文（トークンは呼ぶ側が足す）。コメントは前後の空白を除き、空なら送らない。 */
  function correctPayload(operationId, roll, units, reason) {
    var body = { kind: 'correctInitialLength', operationId: operationId, rollId: roll.rollId, version: roll.version, initialUnits: units };
    var r = typeof reason === 'string' ? reason.trim() : '';
    if (r !== '') body.reason = r;
    return body;
  }
  // 付帯 4 欄とロールの属性 3 つ: [要求のキー, 列の名前, 見出し, 字数の上限（入荷日は形で、生地幅は範囲で、内表か外表かは 2 つの値で見る）]
  var INFO_FIELDS = [['receivedDate', 'received_date', '入荷日', null], ['supplier', 'supplier', '仕入先', INTAKE.MAX_TEXT], ['projectNo', 'project_no', '案件番号', INTAKE.MAX_TEXT], ['note', 'note', '備考', INTAKE.MAX_NOTE],
    ['owner', 'owner', '所有者', INTAKE.MAX_TEXT], ['widthUnits', 'width_units', '生地幅', null], ['faceSide', 'face_side', '内表か外表か', null]];
  function cellText(v) { return v === null || v === undefined ? '' : String(v); }
  /** 生地幅のセルの値を入力の値に（幅として読める数はそのまま、ほかは "" ── 入れない）。 */
  function widthOf(v) { return isWidth(v) ? v : ''; }
  /** 欄の今の値（入力と比べる形）: 生地幅は数か ""、ほかは文字。 */
  function infoValueOf(roll, key) { return key === 'widthUnits' ? (roll ? widthOf(roll.widthUnits) : '') : (roll ? cellText(roll[key]) : ''); }
  /**
   * 編集の入力の初めの値（今の値を文字にして入れる ── 受け口は数・真偽をセルの値のまま返す。第2部 §15.3）。
   * 生地幅は数か ""（基準 AC-RA-U-5）。所有者と内表か外表かは今の値の文字（値の無いロールは "" ── 画面は未選択で出す）。
   */
  function infoFormOf(roll) {
    var f = {};
    INFO_FIELDS.forEach(function (x) { f[x[0]] = infoValueOf(roll, x[0]); });
    return f;
  }
  /**
   * 入力の値を送る形に（そのまま ── 所有者も前後の空白を除かない。受け口は入れたままの文字を書くので、比べ・確かめ・送る値を
   * 受け口の値と同じ文字にする（tg-rollattrs-build 第1巡 B1-1-2）。空白だけかの判定だけ ownerProblem が前後を除いて見る）。
   */
  function infoSendValue(key, v) { return v; }
  /**
   * 変えた欄（C0 4-4「変えた欄だけ送る」）。返す: [{ key, col, label, before, after }]。
   * base: 入力を開いた時点の値（infoFormOf）。渡せば、本人が開いた時点から変えた欄だけを数える（読み直してロールの値が変わっても、
   * 本人が触っていない欄を「変えた」としない ── ほかの人の変更を古い文字で上書きしない）。そのうえで今の値の文字と同じ欄は送らない。
   */
  function infoChanges(roll, form, base) {
    if (!roll || !form) return [];
    // 生地幅の上限を読めない間は、生地幅を変えた欄に数えない（入力は出さず、残した値は消さない ── 上限が戻れば、残した値をその上限で確かめ直す。
    // tg-rollattrs-build 第1巡 B1-1。基準 AC-RA-U-7）
    var noWidth = widthSettingOf(roll).max === null;
    return INFO_FIELDS.filter(function (x) {
      if (x[0] === 'widthUnits' && noWidth) return false;
      var v = form[x[0]];
      if (!(typeof v === 'string' || (x[0] === 'widthUnits' && typeof v === 'number'))) return false;
      v = infoSendValue(x[0], v);
      return v !== infoValueOf(roll, x[0]) && (!base || v !== infoSendValue(x[0], base[x[0]]));
    })
      .map(function (x) { return { key: x[0], col: x[1], label: x[2], before: infoValueOf(roll, x[0]), after: infoSendValue(x[0], form[x[0]]) }; });
  }
  /** 編集の入力の確かめ。返す: 押せない理由の文の並び。 */
  function infoProblems(roll, form, today, base) {
    var ch = infoChanges(roll, form, base);
    if (ch.length === 0) return ['変えた欄がありません'];
    var out = [];
    ch.forEach(function (c) {
      if (c.key === 'receivedDate') { if (c.after !== '' && (!calendarDate(c.after) || c.after > today)) out.push('入荷日は今日までの日です'); return; }
      // ロールの属性 3 つ（受け口と同じ確かめ ── 基準 AC-RA-U-5）。上限はロールの返事の値（画面の定数にしない ── AC-RA-U-2）
      if (c.key === 'widthUnits') { var wp = widthProblem(c.after, roll.maxWidthUnits); if (wp) out.push(wp); return; }
      if (c.key === 'faceSide') { if (FACE_SIDES.indexOf(c.after) < 0) out.push('内表か外表かを選んでください'); return; }
      if (c.key === 'owner') { var op = ownerProblem(c.after); if (op) out.push(op); return; }
      var max = INFO_FIELDS.filter(function (x) { return x[0] === c.key; })[0][3];
      if (c.after.length > max) out.push(c.label + 'は ' + max + ' 字までです');
    });
    return out;
  }
  /** 編集の確かめの行（変えた欄の前と後。空は「（空）」）。 */
  function infoLines(roll, form, base) {
    var shown = function (v) { return v === '' ? '（空）' : v; };
    return infoChanges(roll, form, base).map(function (c) {
      if (c.key === 'widthUnits') return c.label + ': ' + widthText(c.before) + ' → ' + widthText(c.after); // 生地幅は X.X m（空は「入れない」── 基準 AC-RA-U-5）
      return c.label + ': ' + shown(c.before) + ' → ' + shown(c.after);
    });
  }
  /** 編集の要求の本文。fields は変えた欄だけ（空にした欄は ""）。 */
  function editPayload(operationId, roll, form, reason, base) {
    var fields = {};
    infoChanges(roll, form, base).forEach(function (c) { fields[c.key] = c.after; });
    var body = { kind: 'editRollInfo', operationId: operationId, rollId: roll.rollId, version: roll.version, fields: fields };
    var r = typeof reason === 'string' ? reason.trim() : '';
    if (r !== '') body.reason = r;
    return body;
  }
  /** 編集の本文の欄の、列の名前の並び（列の順 ── 結果の changedFields と照らす）。 */
  function editFieldCols(payload) {
    var f = payload && payload.fields && typeof payload.fields === 'object' ? payload.fields : null;
    if (!f) return null;
    return INFO_FIELDS.filter(function (x) { return own(f, x[0]); }).map(function (x) { return x[1]; });
  }
  /** 編集の結果の文に添える、変えた欄の見出し（受け口の changedFields から）。 */
  function changedLabels(cols) {
    return Array.isArray(cols) ? cols.filter(function (c) { return own(COL_LABEL, c); }).map(function (c) { return COL_LABEL[c]; }) : [];
  }

  /** 本数を＋／−で変えた次の値（1〜上限の外へは進めない）。 */
  function countStep(count, delta) {
    var n = count + delta;
    if (n < 1) n = 1;
    if (n > INTAKE.MAX_COUNT) n = INTAKE.MAX_COUNT;
    return n;
  }
  /** 1 本の長さを＋／−で変えた次の値（0.1 m〜上限の外へは進めない。標準の無い生地の最初の値 0.0 m からは＋だけ進める）。 */
  function lengthStep(value, delta) {
    var n = value + delta;
    if (n < 1) n = value < 1 ? value : 1;
    if (n > INTAKE.MAX_LENGTH_UNITS) n = INTAKE.MAX_LENGTH_UNITS;
    return n;
  }
  /** 1 本の長さが送れる範囲（1〜上限の整数 ── AC-U-I-3）か。 */
  function lengthOk(v) { return nonNegInt(v) && v >= 1 && v <= INTAKE.MAX_LENGTH_UNITS; }
  /** 標準の長さ（1 以上の整数）か、無ければ null。 */
  function stdOf(fabric) {
    var s = fabric && fabric.standardLengthUnits;
    return nonNegInt(s) && s >= 1 ? s : null;
  }
  /**
   * 本数を変えたときの長さの並び（AC-U-I-3）: 減らすときは後ろを除く。足すときの既定は、標準の長さの有る生地は標準、
   * 無い生地は前の 1 本と同じ長さ（1 本目は 0.0 m ── 基準 §6 の問い 3 の答え）。
   */
  function lengthsForCount(lengths, count, std) {
    var out = lengths.slice(0, count);
    while (out.length < count) out.push(std !== null ? std : (out.length > 0 ? out[out.length - 1] : 0));
    return out;
  }
  /** ① 標準からの増減の式（例「標準 50.0 m ＋ 1.5 m ＝ 51.5 m」。同じなら「標準のまま（50.0 m）」）。標準が無ければ空（AC-U-I-4）。 */
  function intakeLengthText(std, len) {
    if (std === null) return '';
    if (len === std) return '標準のまま（' + unitsText(std) + '）';
    return '標準 ' + unitsText(std) + (len < std ? ' − ' : ' ＋ ') + unitsText(Math.abs(len - std)) + ' ＝ ' + unitsText(len);
  }
  /** ② 進むボタンの文（動かしていなければ「標準のまま（50.0 m）で次へ」）。last: 最後の 1 本か（「登録へ」── 押すと確かめの画面 AC-U-I-6 へ。送るのはそこのボタン）。 */
  function intakeNextLabel(std, len, last) {
    var go = last ? '登録へ' : '次へ';
    if (std !== null && len === std) return '標準のまま（' + unitsText(std) + '）で' + go;
    return go;
  }
  /** ③ 標準から ±10% を外れたか（標準の無い生地は外れない）。 */
  function outOfTolerance(std, len) {
    if (std === null) return false;
    return Math.abs(len - std) > std * INTAKE.TOLERANCE;
  }
  /** 端末の時計の今日（YYYY-MM-DD）。入荷日の既定と、選べる日の上限（AC-U-I-5）。 */
  function todayText(nowMs) {
    var d = new Date(nowMs);
    var two = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  }
  /** 暦にある日の YYYY-MM-DD か。 */
  function calendarDate(s) {
    if (typeof s !== 'string' || !DATE_FORM.test(s)) return false;
    var y = Number(s.slice(0, 4)); var m = Number(s.slice(5, 7)); var d = Number(s.slice(8, 10));
    if (y < 1) return false; // 受け口と同じ（年 1〜9999 ── 02_util.gs の dateText_）
    var t = new Date(0);
    t.setUTCFullYear(y, m - 1, d); // Date.UTC は年 0〜99 を 1900 年代に置き換えるので使わない（Codex 第1巡 R1-6）
    return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
  }
  // ---- ロールの属性 3 つ（計画 zc-2026-12-rollattrs ── 基準 AC-RA-U-1〜AC-RA-U-7） ----
  var OWNER_SELF = '自社';
  var FACE_SIDES = ['内表', '外表'];
  /** 生地幅に使える数か: 0.1 m を 1 とする数で、小数 1 桁まで（＝ 0.01 m きざみ。1.57 m は 15.7）。0.1 m 以上。受け口の isWidthUnits_ と同じ */
  function isWidth(v) { return typeof v === 'number' && isFinite(v) && v >= 1 && Math.round(v * 10) / 10 === v; }
  /** 生地幅の数の文: 0.1 m で割り切れれば「1.5 m」、そうでなければ「1.57 m」。 */
  function widthM(v) { return isWidth(v) ? (v / 10).toFixed(Math.floor(v) === v ? 1 : 2) + ' m' : unitsText(v); }
  /** 生地幅の文（"" は「入れない」）。 */
  function widthText(v) { return v === '' || v === null || v === undefined ? '入れない' : widthM(v); }
  /** 生地幅の増減のボタン。3 列 2 行に並べる: 上の行が減らす側、下の行が増やす側で、同じ列が同じ刻み。 */
  var WIDTH_STEPS = [
    { label: '−1 m', delta: -10 }, { label: '−0.1 m', delta: -1 }, { label: '−0.01 m', delta: -0.1 },
    { label: '＋1 m', delta: 10 }, { label: '＋0.1 m', delta: 1 }, { label: '＋0.01 m', delta: 0.1 },
  ];
  /** 生地幅の確かめ（"" ＝ 入れないは通す。数は 1〜上限の整数。上限が無ければ数は送れない ── AC-RA-U-7）。問題が無ければ null。 */
  function widthProblem(v, max) {
    if (v === '') return null;
    var hasMax = nonNegInt(max) && max >= 1;
    if (!hasMax) return '生地幅の上限を読めないため、生地幅は入れられません（入れないを選んでください）';
    if (!isWidth(v) || v > max) return '生地幅は 0.1 m〜' + unitsText(max) + ' です';
    return null;
  }
  /** 所有者の確かめ（前後の空白を除いて空・長すぎる ── 受け口と同じ）。問題が無ければ null。 */
  function ownerProblem(v) {
    if (typeof v !== 'string' || v.trim() === '') return '所有者の名前を入れてください';
    if (v.length > INTAKE.MAX_TEXT) return '所有者は ' + INTAKE.MAX_TEXT + ' 字までです';
    return null;
  }
  /** 入荷登録の所有者の値（自社 か、「ほか」の名前を入れたまま ── 前後の空白も除かない。受け口が書く値と同じ。tg-rollattrs-build 第1巡 B1-2）。 */
  function intakeOwner(form) { return form.ownerKind === 'self' ? OWNER_SELF : (typeof form.ownerName === 'string' ? form.ownerName : ''); }
  /**
   * 生地幅を＋／−で変えた次の値（AC-RA-U-1・AC-RA-U-7）: 入れない（""）からは 1 つ目の選択肢から（選択肢が無ければ 0.1 m から）。
   * ほかは 0.1 m〜上限の外へは進めない（上限を超えた今の値から＋は進めない）。
   */
  function widthStep(value, delta, choices, max) {
    if (value === '') {
      // 上限の内の 1 つ目の選択肢から（選択肢が上限を超える設定の食い違いでも、範囲の外の値を作らない）。無ければ 0.1 m から
      var hasMax = nonNegInt(max) && max >= 1;
      var first = Array.isArray(choices) ? choices.filter(function (c) { return isWidth(c) && (!hasMax || c <= max); })[0] : undefined;
      return first !== undefined ? first : 1;
    }
    var n = Math.round((value + delta) * 10) / 10; // 0.01 m きざみに揃える（小数の足し算の誤差を残さない）
    if (n < 1) n = 1;
    if (delta > 0 && nonNegInt(max) && n > max) n = Math.max(max, value); // 上限で止める（上限を超えた今の値からは増やさない。減らす向きは範囲へ戻す途中でも進める）
    return n;
  }
  /** 生地幅の選択肢のボタンの並び（入れないに戻すボタンを先に。選択肢が無ければそれだけ）。返す: [{ label, value }]。 */
  function widthChoiceButtons(choices) {
    var out = [{ label: '入れない', value: '' }];
    if (Array.isArray(choices)) choices.forEach(function (c) { if (isWidth(c)) out.push({ label: widthM(c), value: c }); });
    return out;
  }
  /** 返事の生地幅の設定（{ choices, max }。choices は 0.1 m の整数の並びか null、max は 1 以上の整数か null）。 */
  function widthSettingOf(d) {
    var ok = d && Array.isArray(d.widthChoices) && d.widthChoices.length > 0 && d.widthChoices.every(isWidth);
    return { choices: ok ? d.widthChoices.slice() : null, max: d && nonNegInt(d.maxWidthUnits) && d.maxWidthUnits >= 1 ? d.maxWidthUnits : null };
  }
  /** 入荷登録の初めの画面の確かめ（「次へ（長さの登録）」を押せるか ── AC-RA-U-1・AC-RA-U-2）。maxWidth: 返事の生地幅の上限（無ければ null）。 */
  function intakeHeadProblems(form, maxWidth) {
    var out = [];
    if (!form) return ['入力がありません'];
    if (form.ownerKind !== 'self') { var op = ownerProblem(form.ownerName); if (op) out.push(op); }
    var wp = widthProblem(form.widthUnits, maxWidth);
    if (wp) out.push(wp);
    if (FACE_SIDES.indexOf(form.faceSide) < 0) out.push('内表か外表かを選んでください');
    return out;
  }
  /**
   * 入荷登録の入力の確かめ（登録を押せるか ── AC-U-I-2・AC-U-I-3・AC-U-I-5）。form: { count, lengths, receivedDate, supplier, projectNo, note, ownerKind, ownerName, widthUnits, faceSide }。today: YYYY-MM-DD。
   * maxWidth: 返事の生地幅の上限（無ければ null ── 基準 AC-RA-U-2）。返す: 空の配列（押せる）か、押せない理由の文の並び。
   */
  function intakeProblems(form, today, maxWidth) {
    var out = [];
    if (!form) return ['入力がありません'];
    if (!nonNegInt(form.count) || form.count < 1 || form.count > INTAKE.MAX_COUNT) out.push('本数は 1〜' + INTAKE.MAX_COUNT + ' 本です');
    if (!Array.isArray(form.lengths) || form.lengths.length !== form.count) out.push('長さの数が本数と合いません');
    else form.lengths.forEach(function (x, i) { if (!nonNegInt(x) || x < 1 || x > INTAKE.MAX_LENGTH_UNITS) out.push((i + 1) + ' 本目の長さを合わせてください（0.1 m〜' + unitsText(INTAKE.MAX_LENGTH_UNITS) + '）'); });
    if (form.receivedDate !== '' && (!calendarDate(form.receivedDate) || form.receivedDate > today)) out.push('入荷日は今日までの日です');
    if (typeof form.supplier !== 'string' || form.supplier.length > INTAKE.MAX_TEXT) out.push('仕入先は ' + INTAKE.MAX_TEXT + ' 字までです');
    if (typeof form.projectNo !== 'string' || form.projectNo.length > INTAKE.MAX_TEXT) out.push('案件番号は ' + INTAKE.MAX_TEXT + ' 字までです');
    if (typeof form.note !== 'string' || form.note.length > INTAKE.MAX_NOTE) out.push('備考は ' + INTAKE.MAX_NOTE + ' 字までです');
    return out.concat(intakeHeadProblems(form, maxWidth === undefined ? null : maxWidth));
  }
  /** 入荷登録の要求の本文（トークンは呼ぶ側が足す）。文字の欄は前後の空白を除く（受け口は文字の長さだけ見る）。 */
  function registerPayload(operationId, fabricId, form) {
    var t = function (v) { return typeof v === 'string' ? v.trim() : ''; };
    return { kind: 'registerRolls', operationId: operationId, fabricId: fabricId, lengths: form.lengths.slice(), receivedDate: form.receivedDate, supplier: t(form.supplier), projectNo: t(form.projectNo), note: t(form.note),
      owner: intakeOwner(form), widthUnits: form.widthUnits, faceSide: form.faceSide }; // 3 つ（基準 AC-RA-U-3）
  }
  /** 登録の前の確かめの画面の行（AC-U-I-6）: 本数・1 本ずつの長さ・合計・付帯情報。std: 標準の長さ（無ければ null）。 */
  function intakeConfirmLines(form, std) {
    var total = form.lengths.reduce(function (a, b) { return a + b; }, 0);
    var lines = ['本数: ' + form.count + ' 本'];
    form.lengths.forEach(function (x, i) { lines.push((i + 1) + ' 本目: ' + unitsText(x) + (std !== null && x !== std ? '（標準 ' + unitsText(std) + '）' : '')); });
    lines.push('合計: ' + unitsText(total));
    lines.push('入荷日: ' + (form.receivedDate || '（なし）'));
    lines.push('仕入先: ' + (form.supplier.trim() || '（なし）'));
    lines.push('案件番号: ' + (form.projectNo.trim() || '（なし）'));
    lines.push('備考: ' + (form.note.trim() || '（なし）'));
    lines.push('所有者: ' + intakeOwner(form)); // 3 行（基準 AC-RA-U-3）
    lines.push('生地幅: ' + widthText(form.widthUnits));
    lines.push('内表か外表か: ' + form.faceSide);
    return lines;
  }
  /**
   * 続けて登録（開発用の道具 ── C4 の物差し 2026-12-09.s2c1.1: 本数 1・3・5・8・10 を 3 回ずつ、いちばん長い入力で）の 1 回の本文の入力。
   * 長さはどれも上限・文字の欄はどれも上限の字数（入荷日は今日）。
   */
  function longestIntakeForm(count, today) {
    var lengths = [];
    for (var i = 0; i < count; i++) lengths.push(INTAKE.MAX_LENGTH_UNITS);
    var fill = function (n) { var s = ''; while (s.length < n) s += '試験の入力'; return s.slice(0, n); };
    // 所有者も上限いっぱい（「ほか」の名前 ── 基準 AC-RA-U-6a）。生地幅は入れない（上限は設定で変わる）・内表か外表かは外表
    return { count: count, lengths: lengths, receivedDate: today, supplier: fill(INTAKE.MAX_TEXT), projectNo: fill(INTAKE.MAX_TEXT), note: fill(INTAKE.MAX_NOTE), ownerKind: 'other', ownerName: fill(INTAKE.MAX_TEXT), widthUnits: '', faceSide: '外表' };
  }
  var INTAKE_SERIES = [1, 3, 5, 8, 10]; // 物差しの本数（版 2026-12-09.s2c1.1）
  var INTAKE_SERIES_REPEAT = 3;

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
  /** 生地の詳細に出す削除待ちの本数（C0 ③ 3-3。読むだけ。0 本・数でないときは空）。 */
  function deleteWaitText(f) {
    if (!f || f.checking || typeof f.deleteWaitCount !== 'number' || !(f.deleteWaitCount > 0)) return '';
    return '使い切り（削除待ち）' + String(f.deleteWaitCount) + ' 本 ── 戻すのは管理者（履歴から）'; // 見た目の基準 E-12（U0 D-9）
  }
  /**
   * 保存ボタンの文（C0 ② 2-3 ── D-2）。減らすときは選んだ種別（既定は使用）、増やすときは訂正。押す前に種別が目に入るように。
   */
  function saveButtonText(current, adjusted, chosen) {
    if (typeof current !== 'number' || typeof adjusted !== 'number' || adjusted === current) return '保存';
    if (adjusted > current) return '訂正で保存';
    return chosen === 'discard' ? '廃棄で保存' : (chosen === 'use' ? '使用で保存' : '保存');
  }
  /** 減らしたときの種別の既定（D-2）。減らしていて、まだ選んでいなければ「使用」。ほかは今の選びのまま。 */
  function defaultChosen(current, adjusted, chosen) {
    return typeof current === 'number' && typeof adjusted === 'number' && adjusted < current && chosen !== 'use' && chosen !== 'discard' ? 'use' : chosen;
  }
  /** 「N 日後に削除されます」の文（段 6 の補遺 第1部 §7.2）。日数は受け口が返した設定の値（ロールの deleteWaitDays）。読めない・古い受け口のときは日数を言わない。 */
  function deletedAfterText(waitDays) {
    return (nonNegInt(waitDays) && waitDays >= 1 ? String(waitDays) + ' 日後' : '一定の日数のあと') + 'に削除されます。';
  }
  /** 0 m で保存するときに確かめる文（C0 ③ 3-3）。0 m でなければ null。 */
  function zeroConfirmText(adjusted, waitDays) {
    return adjusted === 0 ? '0 m で保存すると使用済み（削除待ち）になり、一覧から外れます。' + deletedAfterText(waitDays) + 'よろしいですか？' : null; // 段 4 の補遺 第2部 §29（C0 4 C ── 働きに合わせる。基準 AC-U-DW-6 で見た目の基準 E-25 を直した）。前は 2026-12-17 ユーザーの指示の文
  }
  var HIST_TYPE = { use: '使用', discard: '廃棄', correction: '訂正', receive: '入荷', initial_correction: '入荷時長さの訂正', attribute_change: '属性変更', restore: '復元',
    // 段 4（段 4 の補遺 §5.4・§8.4）
    fabric_register: '生地の登録', fabric_edit: '生地の変更', fabric_retire: '生地の廃止', fabric_unretire: '廃止の取り消し',
    photo_add: '写真の登録', photo_replace: '写真の差し替え', photo_delete: '写真の削除', photo_restore: '写真の戻し', photo_purge: '写真の消去',
    // 段 4 の補遺 第2部（基準 AC-U-DW-9 ── ★ 名前は案）
    retire_discard: '丸ごと廃棄', retire_cancel: '誤登録の取消', unretire: '廃棄・取消の戻し',
    auto_delete: '自動削除' }; // 段 6 の補遺 第1部 §7.3
  var PERSON_TYPE = { use: '使用者', discard: '廃棄者', retire_discard: '廃棄者' }; // 名前を持つ履歴の種別と呼び方
  var FABRIC_COLS = ['maker_item_no', 'fabric_name', 'color', 'default_supplier', 'standard_length_units', 'note']; // 生地の変更の changedFields の列（受け口 17_fabric.gs）
  var FABRIC_COL_LABEL = { maker_item_no: '品番', fabric_name: '生地名', color: 'カラー', default_supplier: '仕入先', standard_length_units: '標準の長さ', note: '備考' };
  // 履歴の changedFields の列の名前（C0 ③ 3-5。属性変更は欄の名前だけを出し、値は出さない）
  var COL_LABEL = { received_date: '入荷日', supplier: '仕入先', project_no: '案件番号', note: '備考', initial_length_units: '入荷時長さ', owner: '所有者', width_units: '生地幅', face_side: '内表か外表か' }; // あとの 3 つは基準 AC-RA-U-6
  /**
   * 履歴の 1 行（C0 ③ 3-4 ── 設計書 1.7-8: 日時・種別・前 → 後・増減・操作者・コメント）。withLabel: 生地の履歴のとき、ロール番号を先に出す。
   * 受け口の文字は文字のまま（textContent で入れる）。日時は受け口の ISO の文字の月日と時分だけを出す（端末の時計で直さない）。
   */
  /**
   * 履歴の changedFields が、その種別の形か（受け口 10_read.gs の changedFieldsOf_ と同じ決まり ── 基準 AC-H-追・AC-U-E-11）。
   * 入荷時長さの訂正: initial_length_units だけで、変更前は 0 以上の整数・変更後は 1 以上の整数 ／ 属性変更: 付帯 4 欄とロールの属性 3 つの 1 つ以上で、変更前は文字・有限の数・真偽・変更後は文字（生地幅だけは 1 以上の整数か ""）／
   * 生地の変更: 業務の 6 列の 1 つ以上で前後が違い、文字の 5 列は前後とも文字・標準の長さは変更前が空か 0 以上の整数で変更後が空か 1 以上の整数（段 4 の補遺 第13版 §8.4）
   */
  function changedFieldsValid(type, cf) {
    if (!cf || typeof cf !== 'object' || Array.isArray(cf)) return false;
    var keys = Object.keys(cf);
    if (keys.length === 0 || !keys.every(function (k) { return Array.isArray(cf[k]) && cf[k].length === 2; })) return false;
    if (type === 'initial_correction') return keys.length === 1 && keys[0] === 'initial_length_units' && nonNegInt(cf.initial_length_units[0]) && nonNegInt(cf.initial_length_units[1]) && cf.initial_length_units[1] >= 1;
    if (type === 'attribute_change') {
      var cell = function (x) { return typeof x === 'string' || typeof x === 'boolean' || (typeof x === 'number' && isFinite(x)); };
      var after = function (k, x) { return k === WIDTH_COL ? (x === '' || isWidth(x)) : typeof x === 'string'; };
      return keys.every(function (k) { return INFO_COLS.indexOf(k) >= 0 && cell(cf[k][0]) && after(k, cf[k][1]); });
    }
    if (own(PERSON_TYPE, type)) return keys.length === 1 && keys[0] === 'person_name' && cf.person_name[0] === '' && personOk(cf.person_name[1]);
    if (type === 'fabric_edit') {
      // 受け口 10_read.gs の changedFieldsS4_ と同じ（補遺 第13版 §8.4）: 文字の列は前後とも文字・標準の長さは変更前が空か 0 以上の整数で変更後が空か 1 以上の整数・前後が違う
      var stdBefore = function (x) { return x === '' || nonNegInt(x); };
      var stdAfter = function (x) { return x === '' || (nonNegInt(x) && x >= 1); };
      return keys.every(function (k) {
        if (FABRIC_COLS.indexOf(k) < 0 || cf[k][0] === cf[k][1]) return false;
        return k === 'standard_length_units' ? stdBefore(cf[k][0]) && stdAfter(cf[k][1]) : typeof cf[k][0] === 'string' && typeof cf[k][1] === 'string';
      });
    }
    return false;
  }
  function historyLineText(it, withLabel) {
    var h = historyFields(it, withLabel);
    if (!h) return '';
    var line = [h.when, h.label, h.type, h.extra, h.nums, h.actor].filter(function (x) { return x !== ''; }).join('　');
    if (h.reason !== '') line += '　「' + h.reason + '」';
    return line;
  }
  /** 履歴の 1 件の項目（historyLineText と historyParts が同じ項目を使う ── 文を割り直さない）。返す: { when, label, type, extra, nums, actor, reason } か null。 */
  function historyFields(it, withLabel) {
    if (!it) return null;
    var at = typeof it.occurredAt === 'string' ? it.occurredAt : '';
    var m = /^\d{4}-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(at);
    var when = m ? Number(m[1]) + '/' + Number(m[2]) + ' ' + m[3] + ':' + m[4] : at;
    var type = Object.prototype.hasOwnProperty.call(HIST_TYPE, it.operationType) ? HIST_TYPE[it.operationType] : String(it.operationType || '');
    // 前の長さが無い（入荷登録は前を空で書く ── 受け口 14_intake.gs）ときは「—」で表し、後の長さと増分は出す
    var isNum = function (v) { return typeof v === 'number' && isFinite(v); };
    var nums = '';
    if (isNum(it.afterUnits)) {
      nums = (isNum(it.beforeUnits) ? unitsText(it.beforeUnits) : '—') + ' → ' + unitsText(it.afterUnits);
      if (isNum(it.deltaUnits)) nums += '（' + (it.deltaUnits >= 0 ? '＋' : '−') + unitsText(Math.abs(it.deltaUnits)) + '）';
    }
    // 入荷時長さの訂正は入荷時長さの前後を、属性変更は変えた欄の名前を添える（C0 ③ 3-5 ── changedFields は受け口が解いた形。無い・形が違えば添えない）
    var cf = changedFieldsValid(it.operationType, it.changedFields) ? it.changedFields : null;
    var extra = '';
    if (it.operationType === 'initial_correction' && cf) {
      extra = '入荷時長さ ' + unitsText(cf.initial_length_units[0]) + ' → ' + unitsText(cf.initial_length_units[1]);
    } else if (it.operationType === 'attribute_change' && cf) {
      var names = INFO_COLS.filter(function (c) { return own(cf, c); }).map(function (c) { return COL_LABEL[c]; });
      if (names.length > 0) extra = '変えた欄: ' + names.join('・');
    } else if (it.operationType === 'fabric_edit' && cf) {
      var fnames = FABRIC_COLS.filter(function (c) { return own(cf, c); }).map(function (c) { return FABRIC_COL_LABEL[c]; });
      if (fnames.length > 0) extra = '変えた欄: ' + fnames.join('・');
    }
    if (cf && own(PERSON_TYPE, it.operationType)) extra = PERSON_TYPE[it.operationType] + ': ' + cf.person_name[1];
    // 復元の行の参照先（段 3 の補遺 §8.1・§8.4 ── occurredAt・missing・invalid の 3 つ。moved は段 6）
    if (it.operationType === 'restore' && it.restoredFrom && typeof it.restoredFrom === 'object') {
      var rf = it.restoredFrom;
      var rm = typeof rf.occurredAt === 'string' ? /^\d{4}-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(rf.occurredAt) : null;
      extra = rm ? Number(rm[1]) + '月' + Number(rm[2]) + '日 ' + rm[3] + ':' + rm[4] + ' の変更の前へ'
        : rf.missing === true ? '元の行が見つかりません' : rf.invalid === true ? '元の行が食い違っています' : '';
    }
    return {
      when: when,
      label: withLabel && it.rollLabel !== undefined && it.rollLabel !== null && it.rollLabel !== '' ? String(it.rollLabel) : '',
      type: type, extra: extra, nums: nums,
      actor: String(it.actorName === undefined || it.actorName === null ? '' : it.actorName),
      reason: typeof it.reason === 'string' ? it.reason : ''
    };
  }
  /** 履歴の下に出す文（件数の上限・確かめ中の行を出していない）。返す: 文の並び。 */
  function historyNotes(data, count) {
    var out = [];
    if (count === 0) out.push('履歴はありません');
    if (data && data.more === true) out.push('新しい ' + count + ' 件だけを出しています');
    if (data && data.withheld === true) out.push('結果を確かめている操作の履歴は出していません');
    return out;
  }
  /** 履歴の返事が画面に出せる形か（items が並び）。 */
  function historyDataComplete(d) { return !!d && Array.isArray(d.items); }
  var OP_KIND = { save_remaining: '残量の保存', bind_subject: '初めのサインイン', register_user: '利用者の追加', edit_user: '利用者の変更', register_rolls: '入荷登録', correct_initial_length: '入荷時長さの訂正', edit_roll_info: '付帯情報の編集', restore_remaining: '残量の復元', resolve_review_flag: '印の確認済み',
    mark_labels_printed: 'ラベルの印刷済みの印', // 段 5
    auto_delete: '自動削除', // 段 6（夜の処理）
    register_fabric: '生地の登録', edit_fabric: '生地の変更', retire_fabric: '生地の廃止', unretire_fabric: '廃止の取り消し', add_photo: '写真の登録', replace_photo: '写真の差し替え', delete_photo: '写真の削除', restore_photo: '写真の戻し' };

  // ---- 復元・要確認の印（段 3 の補遺 §8.1〜§8.4・§10） ----
  /** 履歴・プレビューの「戻せない」理由の文。restoreWindow: 履歴の返事の窓（tooMany・tooOld で値を添える）。知らない記号は「戻せません」 */
  function notRestorableText(sym, win) {
    var t = own(NOT_RESTORABLE_TEXT, sym) ? NOT_RESTORABLE_TEXT[sym] : '戻せません';
    if ((sym === 'tooMany' || sym === 'tooOld') && win) t += '（' + restoreWindowText(win) + '）';
    return t;
  }
  /** 戻せる範囲の文（現場「直近 ◯ 日・◯ 回」・管理者「直近 ◯ 日」）。形が違えば空 */
  function restoreWindowText(win) {
    if (!win || typeof win !== 'object' || !nonNegInt(win.days)) return '';
    return '直近 ' + win.days + ' 日' + (nonNegInt(win.count) ? '・' + win.count + ' 回' : '');
  }
  /** 復元の失敗の文。範囲を過ぎた符号には窓の値を添える（§10.1） */
  function restoreFailedText(code, win) {
    var t = own(RESTORE_FAILED_TEXT, code) ? RESTORE_FAILED_TEXT[code] : '戻せませんでした';
    if ((code === 'RESTORE_TOO_MANY' || code === 'RESTORE_TOO_OLD') && restoreWindowText(win)) t += '（' + restoreWindowText(win) + '）';
    return t;
  }
  /** 復元の失敗のあとの動き（§10.1）: reason（理由の欄へ戻る）・preview（プレビューを読み直す）・history（履歴を読み直す）・roll（ロールと履歴を読み直す）・none */
  function restoreFollowUp(code) {
    if (code === 'REASON_REQUIRED' || code === 'REASON_TOO_LONG') return 'reason';
    if (code === 'PREVIEW_STALE' || code === 'STALE_OPERATION') return 'preview';
    if (code === 'RESTORE_TOO_MANY' || code === 'RESTORE_TOO_OLD' || code === 'NO_CHANGE' || code === 'RESTORE_CROSSES_RETIRE') return 'history'; // 廃棄・取消・戻しをまたぐ: 履歴を読み直す（行の印に理由が出る ── 段 4 の補遺 第2部 §27）
    if (code === 'RETIRED' || code === 'NEEDS_STOCKTAKE' || code === 'NOT_RESTORABLE' || code === 'NOT_FOUND' || code === 'VERSION_CONFLICT' || code === 'TOO_MANY_ROWS' || code === 'BAD_REQUEST') return 'roll';
    return 'none';
  }
  function hmText(at) {
    var m = typeof at === 'string' ? /^\d{4}-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(at) : null;
    return m ? Number(m[1]) + '/' + Number(m[2]) + ' ' + m[3] + ':' + m[4] : '';
  }
  /** プレビューの返事（§8.3）が画面に出せる形か。中身を返さない形（restorable: false と記号だけ）も通す */
  function previewDataValid(d) {
    if (!d || typeof d !== 'object' || typeof d.restorable !== 'boolean') return false;
    if (d.epoch === undefined && d.version === undefined) return d.restorable === false && typeof d.notRestorable === 'string'; // 中身を返さない（§8.3 の 1〜4）
    if (!nonNegInt(d.epoch) || !nonNegInt(d.version) || !nonNegInt(d.currentUnits) || !nonNegInt(d.targetUnits) || !Array.isArray(d.rows) || d.rows.length < 1) return false;
    if (typeof d.crossesOthers !== 'boolean' || typeof d.reasonRequired !== 'boolean' || ['start', 'clear', 'none'].indexOf(d.deleteWaitChange) < 0) return false;
    if (d.restorable) return typeof d.previewDigest === 'string' && /^[0-9a-f]{64}$/.test(d.previewDigest);
    return typeof d.notRestorable === 'string';
  }
  /** プレビューの行（§8.3 ── 今 → 戻したあと・取り消す行・削除待ちの変わり・ほかの人をまたぐか） */
  function previewLines(d) {
    if (!d || d.epoch === undefined) return [];
    var out = ['残量 ' + unitsText(d.currentUnits) + ' → ' + unitsText(d.targetUnits) + ' に戻します'];
    out.push('取り消す変更（' + d.rows.length + ' 件。履歴は消さず「復元」の行を足します）:');
    d.rows.forEach(function (r) {
      var type = own(HIST_TYPE, r.operationType) ? HIST_TYPE[r.operationType] : String(r.operationType || '');
      var nums = typeof r.afterUnits === 'number' ? (typeof r.beforeUnits === 'number' ? unitsText(r.beforeUnits) : '—') + ' → ' + unitsText(r.afterUnits) : '';
      out.push('・' + [hmText(r.occurredAt), type, nums, String(r.actorName === undefined || r.actorName === null ? '' : r.actorName) + (r.mine === true ? '（自分）' : '')].filter(function (x) { return x !== ''; }).join('　'));
    });
    if (d.deleteWaitChange === 'start') out.push('0 m になり、削除待ちになります');
    if (d.deleteWaitChange === 'clear') out.push('削除待ちが外れ、一覧に戻ります');
    if (d.crossesOthers) out.push('ほかの人の変更をまたぎます' + (d.reasonRequired ? '（理由が要ります）' : ''));
    return out;
  }
  /** 復元の本文（§3.1）。理由は空なら送らない */
  function restorePayload(operationId, rollId, d, targetHistoryId, reason) {
    var b = { kind: 'restoreRemaining', operationId: operationId, rollId: rollId, version: d.version, targetHistoryId: targetHistoryId, previewDigest: d.previewDigest };
    if (typeof reason === 'string' && reason !== '') b.reason = reason;
    return b;
  }
  /** 理由が送れるか（理由が要るときは空白だけでない・500 字まで） */
  function restoreReasonOk(reason, required) {
    if (!reasonOk(reason)) return false;
    return !required || String(reason).trim() !== '';
  }
  // ---- 段 4 の補遺 第2部: ロールの丸ごとの廃棄・誤登録の取消・その戻し（§29）と削除待ちの一覧（§26）----
  // 欄の 3 つの形（mode: discard・cancel は廃棄・取消、unretire は戻し）。文は ★ 案（対応表に書く）
  var RETIRE_FORM = {
    discard: { title: '丸ごと廃棄', send: '廃棄する', required: true, confirm: 'このロールを丸ごと廃棄します。一覧と総延長から外れ、', deletes: true },
    cancel: { title: '誤登録の取消', send: '取り消す', required: true, confirm: 'このロールの登録を取り消します。一覧と総延長から外れ、', deletes: true },
    unretire: { title: '廃棄・取消の戻し', send: '戻す', required: false, confirm: 'このロールを通常に戻します。', deletes: false },
  };
  function retireForm(mode) { return own(RETIRE_FORM, mode) ? RETIRE_FORM[mode] : null; }
  /** 送る前の確かめの窓の文。廃棄・取消は、削除までの日数を設定の値で言う（段 6 の補遺 第1部 §7.2） */
  function retireConfirmText(mode, waitDays) { var f = retireForm(mode); return f ? f.confirm + (f.deletes ? deletedAfterText(waitDays) : '') + 'よろしいですか？' : ''; }
  /** 理由の欄の見出し（廃棄・取消は必須、戻しは任意 ── 基準 AC-U-DW-2） */
  function retireReasonLabel(mode) { var f = retireForm(mode); return f && f.required ? '理由（必須・500 字まで）' : '理由（任意・500 字まで）'; }
  /** 理由が送れるか（廃棄・取消は空白だけでない・どれも 500 字まで ── 受け口 12_entry.gs の parseRetireRequest_ と 19_retire.gs の 7） */
  function retireReasonOk(mode, reason) { var f = retireForm(mode); return !!f && restoreReasonOk(reason, f.required); }
  /** 送る本文（受け口 parseRetireRequest_ の許すキーだけ）。戻しは理由が空なら理由のキーを付けない（§29.1 の送り直し ── 理由のキーが無い本文も送り直せる） */
  function retirePayload(operationId, roll, mode, reason, person) {
    if (mode === 'unretire') {
      var u = { kind: 'unretireRoll', operationId: operationId, rollId: roll.rollId, version: roll.version };
      if (typeof reason === 'string' && reason !== '') u.reason = reason;
      return u;
    }
    var b = { kind: 'retireRoll', operationId: operationId, rollId: roll.rollId, version: roll.version, mode: mode, reason: reason };
    if (mode === 'discard') b.person = personText(person); // 廃棄者の名前（丸ごと廃棄だけ）
    return b;
  }
  /** 廃棄・取消の札の語（状態 lifecycle ── 知らない値は空） */
  function retireLabel(lifecycle) { return lifecycle === 'discarded' ? '廃棄' : lifecycle === 'cancelled' ? '取消' : ''; }
  /** ロールの状態の語（廃棄・取消のロールは札の語 ── 基準 AC-U-DW-2。ほかは今の rollStatusText） */
  function rollStateText(roll) {
    if (roll && roll.status === 'retired' && retireLabel(roll.lifecycle) !== '') return retireLabel(roll.lifecycle);
    return rollStatusText(roll ? roll.status : undefined);
  }
  /** 日時の文（YYYY-MM-DDTHH:MM… を「M/D HH:MM」。読めなければ元の文） */
  function whenText(at) { var t = hmText(at); return t !== '' ? t : (typeof at === 'string' ? at : ''); }
  /** 今の 3 つの操作が DELETE_WAIT で断られ、読んだロールが廃棄・取消のときの文（基準 AC-U-DW-5 ── 語尾は今の文に合わせる） */
  function retiredBlockText(kind) { return kind === 'save' ? 'このロールは廃棄・取消のため、変えられません' : 'このロールは廃棄・取消のため、直せません'; }
  // 削除待ちの一覧の行の札（§26）
  var DW_TAG = { delete_wait: '0 m', discarded: '廃棄', cancelled: '取消', needs_review: '要確認' };
  /** 削除待ちの一覧の返事（§26）の全体が読める形か。全体を断るのは、行が並びでない・本数（unidentified）が在るのに 0 以上の整数でないときだけ（段 6 の補遺 第1部 §7.4） */
  function deleteWaitDataValid(d) {
    return !!d && typeof d === 'object' && Array.isArray(d.rolls) && (d.unidentified === undefined || nonNegInt(d.unidentified));
  }
  /** 行として開ける ID か（受け口のロール詳細が受け取れる形 ── 1〜64 字の文字） */
  function openableRollId(id) { return typeof id === 'string' && id.length >= 1 && id.length <= 64; }
  function deleteWaitRowOk(x) {
    // 生地名・ロール番号は持ち主が数字だけを手で入れたセルなら数で返る（rollDetailComplete と同じ）
    if (!(typeof x.rollLabel === 'string' || finiteNumber(x.rollLabel)) || !own(DW_TAG, x.status)) return false;
    if (x.status === 'needs_review') return true;
    return typeof x.fabricId === 'string' && x.fabricId !== '' && (x.fabricChecking === true || typeof x.fabricName === 'string' || finiteNumber(x.fabricName)) &&
      typeof x.deleteWaitSince === 'string' && x.deleteWaitSince !== '' && (x.purgeDueDays === null || nonNegInt(x.purgeDueDays)); // null: 日数の設定を読めない
  }
  /**
   * 削除待ちの一覧を行ごとに見る（段 6 の補遺 第1部 §7.4 ── 1 行の不備で一覧全体を止めない）。返す: { items, unidentified }。
   * 形の合う行はそのまま ／ ID は読めるがほかの欄が合わない行は「要確認」の行（番号は出せるときだけ）／ ID を読めない行は行にせず、本数へ足す
   */
  function deleteWaitRows(d) {
    var items = [];
    var bad = nonNegInt(d.unidentified) ? d.unidentified : 0;
    d.rolls.forEach(function (x) {
      if (!x || typeof x !== 'object' || !openableRollId(x.rollId)) { bad += 1; return; }
      items.push(deleteWaitRowOk(x) ? x : { rollId: x.rollId, rollLabel: typeof x.rollLabel === 'string' || finiteNumber(x.rollLabel) ? x.rollLabel : '', status: 'needs_review' });
    });
    return { items: items, unidentified: bad };
  }
  /** 一覧の下の文（0 本なら空）と、行が 1 つも無いときの文 */
  function unidentifiedText(n) { return n > 0 ? 'ID を読めないロールが ' + String(n) + ' 本あります。持ち主に知らせてください' : ''; }
  /**
   * 削除待ちの一覧の 1 行（基準 AC-U-DW-1）。返す: { name, label, tag, days }。
   * 要確認の行は「要確認」とだけ出す（生地名・日数を補わない）。生地が確認中の行は「確認中の生地」（名前を補わない・日数は出す）
   */
  function deleteWaitLine(x) {
    var label = x && (typeof x.rollLabel === 'string' || finiteNumber(x.rollLabel)) ? String(x.rollLabel) : '';
    if (!x || x.status === 'needs_review') return { name: '', label: label, tag: DW_TAG.needs_review, days: '' };
    return { name: x.fabricChecking === true ? FABRIC_CHECKING_NAME : String(x.fabricName), label: label, tag: DW_TAG[x.status], days: nonNegInt(x.purgeDueDays) ? '削除の予定まで ' + String(x.purgeDueDays) + ' 日（予定）' : '日数の設定を読めません' };
  }
  // ---- 段 6 の補遺 第1部 §6.3: 夜の処理の注意の帯（一覧の上）と「夜の処理」の欄（確認の一覧の下）── 管理者だけ。文は ★ 案 ----
  /** 帯の文の並び（材料 jobsNotice が無い・形が違うなら空 ── 古い受け口） */
  function jobsNoticeTexts(n) {
    if (!n || typeof n !== 'object' || Array.isArray(n)) return [];
    if (n.unreadable === true) return ['夜の処理の記録を読めません'];
    var out = [];
    if (n.stale === true) out.push('バックアップが 2 日以上済んでいません');
    if (nonNegInt(n.slowSeconds) && n.slowSeconds > 0) out.push('バックアップに時間がかかりました（保存を ' + String(n.slowSeconds) + ' 秒待たせました）');
    if (n.needsFix === true) out.push('夜の処理に、直す設定があります');
    return out;
  }
  var JOB_RESULT = { ok: '成功', failed: '失敗', rested: '休み' };
  var JOB_REASON = {
    BUSY: '順番を取れませんでした（ほかの操作が続いたときなど）', TIME_UP: '時間の区切りで止めました（残りは次の日）', DAY_CHANGED: '日付が変わったので止めました（残りは次の日）',
    MISCONFIGURED: '設定かシートの見出しに不備があります', STORE_UNAVAILABLE: 'スプレッドシートを読み書きできませんでした', EXCEPTION: '予想しない失敗です',
    CHECKING: '結果を確かめている操作があります', HELD_FOR_REVIEW: '結果の分からない操作があります', BACKUP_NOT_DONE: 'バックアップが済んでいないので行いませんでした',
    FOLDER_UNAVAILABLE: '控えのフォルダを使えないか、共有を確かめられません', FOLDER_SHARED: '控えのフォルダか控えが共有されています', LIST_UNAVAILABLE: '控えの一覧を読めませんでした',
    CREATE_FAILED: '控えを作れませんでした', COPY_FAILED: '控えへ写せませんでした', NOT_SAME: '控えの中身が元と違いました', COMMIT_UNKNOWN: '控えが済んだかを確かめられませんでした', ORIGINAL_ID: '元のブックに触れそうになったので止めました',
    KEEP_INVALID: '古い控えの片づけの設定が正しくありません', SLOT_USED: '今日の片づけの分は終わっています', SLOT_UNWRITABLE: '片づけの数を書けませんでした', TRASH_CHANGED: '片づける控えの様子が変わっていました', TRASH_UNKNOWN: '片づけられたかを確かめられませんでした', CLEANUP_FAILED: '古い控えを片づけられませんでした',
    DISABLED: '停止中です', DAYS_INVALID: '削除待ちの日数の設定を読めません', PLAN_INVALID: '削除の予定を作れないロールがありました', OPERATION_ID: '受付の時刻の設定が正しくありません', INTERRUPTED: '1 本の削除の途中で止まりました（予定は記録済みです。続きは、その後の回復で行い、続けられなければ「結果の分からない操作」として残ります）',
    INTERRUPTED_UNSURE: '1 本の削除の途中で止まりました（削除の予定が記録されていれば、その後の回復で続きを行います）',
    RETAIN_TOO_SHORT: '操作の記録を残す日数が 7 日より短く設定されています', FLOOR_NOT_RAISED: '受付の時刻の設定を変えられませんでした', ROWS_MISMATCH: '消したあとの記録が、消すつもりだった行の減り方と合いません',
  };
  function jobReasonText(code) { return code === '' ? '' : own(JOB_REASON, code) ? JOB_REASON[code] : '理由 ' + code; }
  /** 夜の処理の返事（listJobs）が画面に出せる形か */
  function jobsDataValid(d) {
    var lastOk = function (x) { return x === null || (!!x && typeof x === 'object' && typeof x.finishedAt === 'string' && own(JOB_RESULT, x.result) && typeof x.code === 'string'); };
    var part = function (x, at) { return !!x && typeof x === 'object' && typeof x[at] === 'string' && lastOk(x.last); };
    return !!d && typeof d === 'object' && part(d.backup, 'lastCopiedAt') && part(d.autoDelete, 'lastOkAt') && part(d.purge, 'lastOkAt') && nonNegInt(d.skippedRows);
  }
  /** 「夜の処理」の欄の行。返す: [{ title, lines, warn }]（warn: 直すことが在る） */
  function jobsLines(d) {
    var count = function (n, unit) { return nonNegInt(n) ? String(n) + ' ' + unit : '数えていません'; };
    // 予定が記録されたと確かめた（planSaved が真の）ときだけ、続きを回復に任せたと言う
    var reasonOf = function (last) { return jobReasonText(last.code === 'INTERRUPTED' && last.planSaved !== true ? 'INTERRUPTED_UNSURE' : last.code); };
    var head = function (label, at, last) {
      var out = [label + ' ' + (at === '' ? '記録がありません' : whenText(at))];
      if (last) {
        var why = reasonOf(last);
        out.push('最後の結果 ' + JOB_RESULT[last.result] + '（' + whenText(last.finishedAt) + '）' + (why ? '　' + why : ''));
      }
      return out;
    };
    var b = d.backup, a = d.autoDelete, p = d.purge;
    var bl = head('最後に写した日時', b.lastCopiedAt, b.last), bw = [];
    if (b.last && b.last.result === 'ok') bl.push('片づけた古い控え ' + count(b.last.trashed, '組') + '　残っている古い控え ' + count(b.last.trashLeft, '組') + '　動かさずに残した控え ' + count(b.last.aside, '個'));
    if (b.folder === 'shared') bw.push('控えのフォルダか控えが共有されています。共有を外してください');
    else if (b.folder !== '' && b.folder !== 'ok') bw.push('控えのフォルダを使えないか、共有を確かめられません');
    if (b.keepBad === true) bw.push('古い控えの片づけの設定が正しくありません（残す数か、片づけの数の記録）');
    if (b.cleanupStuck === true) bw.push('古い控えの片づけが 2 日以上進んでいません');
    if (nonNegInt(b.heldMs) && b.heldMs > 60000) bw.push('控えを写すのに ' + String(Math.ceil(b.heldMs / 1000)) + ' 秒かかりました（その間、保存が待たされます）');
    var al = head('最後に済んだ日時', a.lastOkAt, a.last), aw = [];
    if (a.last && a.last.enabled === false) al.push('停止中（時期が来たロール ' + count(a.last.due, '本') + '）');
    else if (a.last && a.last.code !== 'BACKUP_NOT_DONE') al.push((a.last.interrupted === true || a.last.code === 'INTERRUPTED' ? '止まる前に削除を確かめた ' : '削除した ') + count(a.last.deleted, '本') + '　残り ' + count(a.last.left, '本'));
    if (a.last && a.last.interrupted === true && a.last.code !== 'INTERRUPTED') al.push(reasonOf({ code: 'INTERRUPTED', planSaved: a.last.planSaved })); // 別の理由が勝った晩も、途中で止まったことを言う
    if (a.last && nonNegInt(a.last.skipped) && a.last.skipped > 0) al.push('消さずに残したロール ' + String(a.last.skipped) + ' 本（値の形・予定の大きさ・予定の作りのどれかが合いません）');
    if (a.daysInvalid === true) aw.push('削除待ちの日数の設定を読めません');
    var pl = head('最後に済んだ日時', p.lastOkAt, p.last), pw = [];
    if (p.last && p.last.code !== 'BACKUP_NOT_DONE') pl.push('消した ' + count(p.last.deleted, '行') + '　残り ' + count(p.last.left, '行') + '　読めずに残した ' + count(p.last.kept, '行'));
    if (p.retainTooShort === true) pw.push('操作の記録を残す日数が 7 日より短く設定されています');
    return [{ title: 'バックアップ', lines: bl, warn: bw }, { title: '自動削除', lines: al, warn: aw }, { title: '操作の記録の掃除', lines: pl, warn: pw }];
  }
  /** 印の一覧の返事（§8.2）が画面に出せる形か */
  function flagsDataValid(d) { return !!d && Array.isArray(d.flags) && typeof d.more === 'boolean'; }
  var FLAG_RULE = { rapid: '短い間の連続保存', back_and_forth: '行って戻る' };
  /** 印の 1 行（§8.2・§10.3）。返す: 文の並び（1 行目に種類・人・ロール、続けて元の履歴） */
  function flagLines(f) {
    if (!f || typeof f !== 'object') return [];
    var who = f.actorName === null || f.actorName === undefined ? '（不明）' : String(f.actorName);
    var roll = f.rollMissing === true ? 'ロールが見つかりません' : [f.fabricChecking === true ? FABRIC_CHECKING_NAME : f.fabricName, f.rollLabel].filter(function (x) { return typeof x === 'string' && x !== ''; }).join(' ');
    var head = [hmText(f.createdAt) || '日時を読めません', own(FLAG_RULE, f.rule) ? FLAG_RULE[f.rule] : String(f.rule), who, roll].filter(function (x) { return x !== ''; }).join('　');
    if (f.creating === true) head += '　作り途中 ── 確かめの要る操作の一覧を見てください';
    else if (f.resolving === true) head += '　確認中';
    var out = [head];
    if (f.historyUnreadable === true) out.push('元の履歴が読めません');
    (Array.isArray(f.history) ? f.history : []).forEach(function (h) {
      var type = own(HIST_TYPE, h.operationType) ? HIST_TYPE[h.operationType] : String(h.operationType || '');
      var nums = typeof h.afterUnits === 'number' ? (typeof h.beforeUnits === 'number' ? unitsText(h.beforeUnits) : '—') + ' → ' + unitsText(h.afterUnits) : '';
      out.push('・' + [hmText(h.occurredAt), type, nums].filter(function (x) { return x !== ''; }).join('　'));
    });
    if (nonNegInt(f.historyMissing) && f.historyMissing > 0) out.push('元の履歴が ' + f.historyMissing + ' 件見つかりません');
    return out;
  }
  /** 確認済みにするボタンを出してよいか（作り途中・確認中は出さない ── §10.3） */
  function flagResolvable(f) { return !!f && typeof f.flagId === 'string' && f.flagId !== '' && f.creating !== true && f.resolving !== true; }
  /** 確認済みにするの本文（§3.2）。メモは空なら送らない */
  function resolvePayload(operationId, flagId, note) {
    var b = { kind: 'resolveReviewFlag', operationId: operationId, flagId: flagId };
    if (typeof note === 'string' && note !== '') b.note = note;
    return b;
  }

  // ---- 段 4: 生地マスタと写真（段 4 の補遺 第1部 第10版 §3・§4・§7・§8・§10・§14 の 6）----
  var FABRIC_CHECKING_NAME = '確認中の生地';
  var S4_COMMON_TEXT = {
    FORBIDDEN_ROLE: 'この操作は管理者だけです',
    NOT_FOUND: '見つかりません。一覧を読み直してください',
    DATA_CONFLICT: 'データの形が合いません。持ち主に知らせてください',
    FABRIC_INACTIVE: '廃止した生地です',
    ID_RETRY_EXHAUSTED: '保存できませんでした。持ち主に知らせてください',
    TOO_LARGE: '保存できませんでした。持ち主に知らせてください',
    STOPPED_NO_EFFECT: '途中で止まり、何も変えていません。やり直せます',
  };
  var FABRIC_FAILED_TEXT = {
    VERSION_CONFLICT: 'ほかの人が先に直しました。読み直してください',
    REQUIRED_MISSING: '品番・種類・生地名・カラーは必ず入れてください',
    TOO_LONG: '長すぎる欄があります',
    OUT_OF_RANGE: '標準の長さが範囲の外です',
    FABRIC_TYPE_UNKNOWN: '種類の選択肢が変わりました。読み直してください',
    BAD_CODE: '記号の形が違います（例 M08）',
    CODE_TAKEN: 'その記号は使われています',
    FABRIC_DUPLICATE: '同じ品番とカラーの使える生地があります',
    FABRIC_HAS_ROLLS: 'この生地のロールが残っているので廃止できません（削除待ち・廃棄・取消を含む）',
    NO_CHANGE: '変わっていません',
  };
  var PHOTO_FAILED_TEXT = {
    PHOTO_LIMIT: '写真は 3 枚までです。差し替えか削除をしてください',
    PHOTO_STALE: '写真が先に変わりました。読み直してください',
    PHOTO_EXPIRED: '戻せる期限を過ぎました',
    SWAP_REQUIRED: '表示中が 3 枚です。入れ替える写真を選んでください',
    SWAP_NOT_NEEDED: '写真が先に変わりました。読み直してください', // 画面の誤り（読み直す前の古い前提 ── §10）
    BAD_IMAGE: 'この画像は使えません',
    IMAGE_TOO_LARGE: '写真が大きすぎます',
  };
  function textsFor(codes, over) {
    var o = {};
    codes.forEach(function (c) { o[c] = own(over || {}, c) ? over[c] : own(FABRIC_FAILED_TEXT, c) ? FABRIC_FAILED_TEXT[c] : own(PHOTO_FAILED_TEXT, c) ? PHOTO_FAILED_TEXT[c] : S4_COMMON_TEXT[c]; });
    return o;
  }
  function str(v) { return typeof v === 'string' && v !== ''; }
  function slotOk(v) { return nonNegInt(v) && v >= 1 && v <= 3; }
  function keysAre(r, keys) { var k = Object.keys(r); return k.length === keys.length && keys.every(function (x) { return own(r, x); }); }
  function exp(e) { return e && typeof e === 'object' ? e : {}; }
  function sameIf(want, got) { return !(typeof want === 'string' && want !== '' && got !== want); }
  function okResult(r) { return !!r && typeof r === 'object' && !Array.isArray(r) && r.code === 'OK'; }
  // 結果の形（受け口 17_fabric.gs・18_photo.gs の validFabricResult_・validPhotoResult_ と同じ欄）。expect: 送った操作の生地・写真
  function validFabricRegister(r, e) { return okResult(r) && keysAre(r, ['code', 'fabricId', 'fabricCode', 'version', 'historyId']) && str(r.fabricId) && str(r.fabricCode) && r.version === 1 && str(r.historyId) && sameIf(exp(e).fabricCode, r.fabricCode); }
  function fabricUpdated(r, e, keys) { return okResult(r) && keysAre(r, keys) && str(r.fabricId) && nonNegInt(r.version) && str(r.historyId) && sameIf(exp(e).fabricId, r.fabricId); }
  function validFabricEdit(r, e) { return fabricUpdated(r, e, ['code', 'fabricId', 'version', 'historyId', 'changedFields']) && !!r.changedFields && typeof r.changedFields === 'object' && Object.keys(r.changedFields).length > 0; }
  function validFabricRetire(r, e) { return fabricUpdated(r, e, ['code', 'fabricId', 'version', 'historyId', 'active']) && r.active === false; }
  function validFabricUnretire(r, e) { return fabricUpdated(r, e, ['code', 'fabricId', 'version', 'historyId', 'active']) && r.active === true; }
  function photoBase(r, e, extra) { return okResult(r) && keysAre(r, ['code', 'fabricId', 'photoId', 'slot', 'historyId'].concat(extra)) && str(r.fabricId) && str(r.photoId) && slotOk(r.slot) && str(r.historyId) && sameIf(exp(e).fabricId, r.fabricId); }
  function validPhotoAdd(r, e) { return photoBase(r, e, []); }
  function validPhotoReplace(r, e) { return photoBase(r, e, ['replacedPhotoId']) && str(r.replacedPhotoId) && sameIf(exp(e).photoId, r.replacedPhotoId); }
  function validPhotoDelete(r, e) { return photoBase(r, e, []) && sameIf(exp(e).photoId, r.photoId); }
  function validPhotoRestore(r, e) { return photoBase(r, e, ['swappedPhotoId']) && typeof r.swappedPhotoId === 'string' && sameIf(exp(e).photoId, r.photoId) && sameIf(exp(e).swapPhotoId, r.swappedPhotoId); }
  var S4_TAIL = ['FORBIDDEN_ROLE', 'STOPPED_NO_EFFECT'];
  var S4_KINDS = {
    fabricRegister: { valid: validFabricRegister, failed: ['REQUIRED_MISSING', 'FABRIC_TYPE_UNKNOWN', 'BAD_CODE', 'TOO_LONG', 'OUT_OF_RANGE', 'CODE_TAKEN', 'FABRIC_DUPLICATE', 'ID_RETRY_EXHAUSTED', 'TOO_LARGE'], ok: '生地を登録しました', noun: '生地の登録' },
    fabricEdit: { valid: validFabricEdit, failed: ['NOT_FOUND', 'DATA_CONFLICT', 'FABRIC_INACTIVE', 'VERSION_CONFLICT', 'REQUIRED_MISSING', 'TOO_LONG', 'OUT_OF_RANGE', 'FABRIC_DUPLICATE', 'NO_CHANGE', 'ID_RETRY_EXHAUSTED', 'TOO_LARGE'], over: { TOO_LARGE: '備考が長すぎるため保存できません。持ち主に知らせてください' }, ok: '生地を直しました', noun: '生地の変更' },
    fabricRetire: { valid: validFabricRetire, failed: ['NOT_FOUND', 'DATA_CONFLICT', 'NO_CHANGE', 'VERSION_CONFLICT', 'FABRIC_HAS_ROLLS', 'ID_RETRY_EXHAUSTED', 'TOO_LARGE'], over: { NO_CHANGE: 'すでに廃止しています' }, ok: '生地を廃止しました', noun: '生地の廃止' },
    fabricUnretire: { valid: validFabricUnretire, failed: ['NOT_FOUND', 'DATA_CONFLICT', 'NO_CHANGE', 'VERSION_CONFLICT', 'FABRIC_DUPLICATE', 'ID_RETRY_EXHAUSTED', 'TOO_LARGE'], over: { NO_CHANGE: 'すでに使える生地です', FABRIC_DUPLICATE: '同じ品番とカラーの使える生地があるので、取り消せません' }, ok: '廃止を取り消しました', noun: '廃止の取り消し' },
    photoAdd: { valid: validPhotoAdd, failed: ['NOT_FOUND', 'DATA_CONFLICT', 'FABRIC_INACTIVE', 'PHOTO_LIMIT', 'BAD_IMAGE', 'IMAGE_TOO_LARGE', 'ID_RETRY_EXHAUSTED'], ok: '写真を登録しました', noun: '写真の登録' },
    photoReplace: { valid: validPhotoReplace, failed: ['NOT_FOUND', 'DATA_CONFLICT', 'FABRIC_INACTIVE', 'PHOTO_STALE', 'BAD_IMAGE', 'IMAGE_TOO_LARGE', 'ID_RETRY_EXHAUSTED'], ok: '写真を差し替えました', noun: '写真の差し替え' },
    photoDelete: { valid: validPhotoDelete, failed: ['NOT_FOUND', 'DATA_CONFLICT', 'FABRIC_INACTIVE', 'PHOTO_STALE', 'ID_RETRY_EXHAUSTED'], ok: '写真を削除しました', noun: '写真の削除' },
    photoRestore: { valid: validPhotoRestore, failed: ['NOT_FOUND', 'DATA_CONFLICT', 'FABRIC_INACTIVE', 'PHOTO_STALE', 'PHOTO_EXPIRED', 'SWAP_REQUIRED', 'SWAP_NOT_NEEDED', 'ID_RETRY_EXHAUSTED'], ok: '写真を戻しました', noun: '写真の戻し' },
  };
  Object.keys(S4_KINDS).forEach(function (k) {
    var d = S4_KINDS[k];
    var failed = d.failed.concat(S4_TAIL);
    WRITE_KINDS[k] = { valid: d.valid, failed: failed, failedText: textsFor(failed, d.over), ok: d.ok, unknown: d.noun + 'ができたかどうか分かりません。「結果を確かめる」を押してください', failedDefault: d.noun + 'ができませんでした', noun: d.noun };
  });

  // ---- ラベルの印刷済みの印（段 5 の補遺 §5・§6.3 ── 管理者だけ）----
  // 確定した失敗の符号（受け口 06_ops.gs の ZC_FAILED_CODES_.mark_labels_printed と STOPPED_NO_EFFECT）。
  // ★ FORBIDDEN_ROLE は入れない（利用者の管理と同じ ── 管理者の導線を止めて、元の操作 ID で照会する）
  var MARK_FAILED = ['NOT_FOUND', 'DATA_CONFLICT', 'LABEL_NOT_ELIGIBLE', 'TOO_LARGE', 'STOPPED_NO_EFFECT'];
  var MARK_BY_ROLL = ['NOT_FOUND', 'DATA_CONFLICT', 'LABEL_NOT_ELIGIBLE']; // 当たったロールの選びを外す失敗
  var MARK_TEXT = {
    rollsChanged: 'これらのロールは状態が変わりました。外してからもう一度押してください',
    rollsUnknown: '状態が変わったロールがあり、今回の印は付きませんでした。一覧を読み直して確かめます',
    rollsNone: '状態が変わったロールを見つけられませんでした。もう一度「刷れた」を押してください。続くときは、一部の印を外して試してください',
    tooLarge: '本数を減らしてください',
    stopped: '途中で止まり、今回の印は付きませんでした。もう一度「刷れた」を押してください',
    failed: '印を付けられませんでした。もう一度「刷れた」を押してください',
    notAccepted: 'ラベルは刷れています。今回の印は、まだ記録されていません。少し待ってから、もう一度「刷れた」を押してください',
    notAcceptedClosed: 'ラベルは刷れています。今回の印は、まだ記録されていません', // 選びが全部外れて確かめを閉じたあと（次の操作の案内を除いた文）
    unverifiable: '今回の印が付いたか確かめられませんでした。一覧の印刷の日時を見てください。刷った日時になっていないロール（刷り直しで、前の日時のままのものも）は、選び直してください',
    // 表 甲（管理者でない）
    stoppedDone: 'ラベルの印は付いていました',
    stoppedLost: 'ラベルの印の結果を確かめられませんでした（管理者に連絡）',
    stoppedFailed: '今回のラベルの印は付きませんでした',
    stoppedNone: '確かめた時点では、ラベルの印は届いていませんでした',
    // 表 乙（管理者で、選びと本文が無い）
    restoredFailed: '今回のラベルの印は付きませんでした。一覧で選び直してください',
    restoredNone: '確かめた時点では、今回の印の記録がありません。一覧の印刷の日時を見て、刷った日時になっていないロール（刷り直しで、前の日時のままのものも）を選び直してください',
  };
  // 結果の形（受け口 21_label.gs）: rollIds が、送ったものと数・中身・順とも同じ
  function validMarkResult(r, e) {
    var want = exp(e).rollIds;
    return okResult(r) && keysAre(r, ['code', 'rollIds', 'printedAt']) && str(r.printedAt) && Array.isArray(r.rollIds) && Array.isArray(want) && want.length > 0 &&
      r.rollIds.length === want.length && want.every(function (id, i) { return r.rollIds[i] === id; });
  }
  WRITE_KINDS.markLabels = { valid: validMarkResult, failed: MARK_FAILED, failedText: { NOT_FOUND: MARK_TEXT.rollsUnknown, DATA_CONFLICT: MARK_TEXT.rollsUnknown, LABEL_NOT_ELIGIBLE: MARK_TEXT.rollsUnknown, TOO_LARGE: MARK_TEXT.tooLarge, STOPPED_NO_EFFECT: MARK_TEXT.stopped },
    ok: 'ラベルを印刷済みにしました', unknown: 'ラベルの印が付いたかどうか分かりません。「結果を確かめる」を押してください', failedDefault: MARK_TEXT.failed, noun: 'ラベルの印刷済みの印' };
  /**
   * 印の答えの扱い（補遺 §6.3 の「判じ方の順」の 0 と 2〜4。1（別の人）は app.js ── 別の人の操作は、ここへ来ない）。
   * x: { query（照会の答えか）, code, data, sent（送った rollIds）, o（saveOutcome・queryOutcome の結果。resent を足したもの）, admin（いま管理者か）, body（選びと本文が在るか）}
   * 返す: { way, text, bad, keep（操作 ID を持ち続けるか）, storeKeep（手放すが端末の記録は残す）, queryNow（すぐ照会する）, closedText（選びが全部外れて確かめを閉じたあとの文）, byRoll・rollIds（当たったロール）}
   *  way: signin（入り直して照会）・stopAdmin（管理者の導線を止めて照会）・stopped（表 甲で決まった）・restored（表 乙で決まった）・
   *       success・failed・notAccepted・unverifiable・resendable（同じ操作 ID で送り直せる）・ask（照会へ・もう一度照会）
   */
  function markDecision(x) {
    var o = x.o, code = x.code, data = x.data && typeof x.data === 'object' ? x.data : {};
    var out = function (way, text, bad, more) { var r = { way: way, text: text, bad: !!bad, keep: way === 'signin' || way === 'stopAdmin' || way === 'resendable' || way === 'ask', storeKeep: false, queryNow: false, closedText: null, byRoll: false, rollIds: [] }; Object.keys(more || {}).forEach(function (k) { r[k] = more[k]; }); return r; };
    // 0: 本人の確かめの拒否（確かめる側の不調は含まない ── next が signin にならない）
    if (o.next === 'signin') return out('signin', o.text);
    // 照会の「届いていない」で手放すとき: 受付の窓を過ぎた（STALE_OPERATION）ときだけ、端末の記録も消す（元の要求があとから届くことがある）
    var late = code === 'NOT_RECEIVED' && !(data.resendable === false && data.reason === 'STALE_OPERATION');
    // 2: 管理者でない → 表 甲
    if (!x.admin) {
      if (o.outcome === 'success') return out('stopped', MARK_TEXT.stoppedDone);
      if (code === (x.query ? 'DONE' : 'OK')) return out('stopped', MARK_TEXT.stoppedLost, true);
      if (o.outcome === 'failed') return out('stopped', MARK_TEXT.stoppedFailed, true);
      if (code === 'NOT_RECEIVED') return out('stopped', MARK_TEXT.stoppedNone, true);
      if (o.outcome === 'unverifiable' || o.outcome === 'mismatch') return out('stopped', o.text, true);
      return out('ask', o.text, false, { queryNow: !x.query }); // 初送・再送のほかの答え: 操作 ID を持ったまま照会する
    }
    if (!x.query && code === 'FORBIDDEN_ROLE') return out('stopAdmin', o.text);
    if (o.outcome === 'success') return out('success', x.sent.length + '本を印刷済みにしました');
    if (o.outcome === 'unverifiable' || o.outcome === 'mismatch') return out('unverifiable', MARK_TEXT.unverifiable + (data.adminNotified === true ? '（' + T.unverifiableNotified + '）' : ''), true);
    // 3: 選びと本文が無い（照会の答えだけ）→ 表 乙
    if (!x.body) {
      if (o.outcome === 'failed') return out('restored', MARK_TEXT.restoredFailed, true);
      if (code === 'NOT_RECEIVED') return out('restored', MARK_TEXT.restoredNone, true, { storeKeep: late });
      return out('ask', o.text);
    }
    // 4: 分かれ方の表
    if (o.outcome === 'failed') {
      var fc = code === 'FAILED' ? data.result.code : code;
      var byRoll = has(MARK_BY_ROLL, fc);
      var hit = byRoll && Array.isArray(data.rollIds) ? x.sent.filter(function (id) { return data.rollIds.indexOf(id) >= 0; }) : [];
      return out('failed', o.text, true, { byRoll: byRoll, rollIds: hit, closedText: MARK_TEXT.restoredFailed });
    }
    if (o.next === 'resendSame') return out('resendable', o.text);
    if (o.outcome === 'notAccepted' && o.resent !== true) return out('notAccepted', MARK_TEXT.notAccepted + '（' + o.text + '）', true, { storeKeep: late, closedText: MARK_TEXT.notAcceptedClosed + '（' + o.text + '）' });
    return out('ask', o.text); // 照会へ・もう一度照会（送り直しが受け付けられなかったときも ── 1 回目の結果は決まっていない）
  }

  // ---- 利用者の管理（段 4 の補遺 第3部 §35・§38・§40・§40.1 ── 管理者だけ）----
  var USER_ROLE_TEXT = { admin: '管理者', field: '現場' };
  // 確定した失敗の符号（受け口 06_ops.gs の ZC_FAILED_CODES_.register_user・edit_user と、持ち主が片づけた STOPPED_NO_EFFECT）。
  // ★ FORBIDDEN_ROLE は入れない（§40.1 ── 受け口の 3b は前の結果を読まずに断るので、確定した失敗としない。答えは「結果が分からない」になり、画面が元の操作 ID で照会する）
  // ★ NOT_GMAIL は本人の拒否の組（ACCOUNT）にもあるが、saveOutcome は失敗の一覧を先に見るので、利用者の操作では入力の誤りとして出す
  var USER_ADD_FAILED = ['NOT_GMAIL', 'BAD_NAME', 'DUPLICATE_EMAIL', 'ID_EXHAUSTED', 'TOO_LARGE', 'STOPPED_NO_EFFECT'];
  var USER_EDIT_FAILED = ['NOT_FOUND', 'DATA_CONFLICT', 'SELF_CHANGE', 'VERSION_CONFLICT', 'EMAIL_BOUND', 'NOT_GMAIL', 'BAD_NAME', 'DUPLICATE_EMAIL', 'NO_CHANGE', 'TOO_LARGE', 'STOPPED_NO_EFFECT'];
  var USER_TOO_LARGE_TEXT = '保存する内容の全体が上限を超えました。管理者に設定（予定の大きさの上限）の確認を頼んでください';
  // §40 の文（★ 案 ── 対応表に書く）。次の手（「読み直します」など）を除いた文は §40.1 で使う（bare）
  var USER_TEXT = {
    NOT_GMAIL: { full: 'Gmail のアドレス（…@gmail.com）を入れてください' },
    BAD_NAME: { full: '表示名は 1〜50 文字で入れてください' },
    DUPLICATE_EMAIL: { full: 'このメールの人はもう登録されています' },
    DUPLICATE_EMAIL_ADD: { full: 'このメールの人はもう登録されています（無効の人を含む）。無効の人なら、その行を有効に戻してください', bare: 'このメールの人はもう登録されています（無効の人を含む）' },
    VERSION_CONFLICT: { full: 'ほかの人が先に直しました。読み直します', bare: 'ほかの人が先に直しました' },
    SELF_CHANGE: { full: '自分の役割と利用可否は、ほかの管理者が変えます' },
    EMAIL_BOUND: { full: 'サインイン済みの人のメールは直せません' },
    NO_CHANGE: { full: '変わったところがありません' },
    NOT_FOUND: { full: T.notFound },
    DATA_CONFLICT: { full: T.conflict },
    ID_EXHAUSTED: { full: 'いま足せませんでした。もう一度押してください', bare: 'いま足せませんでした' },
    TOO_LARGE: { full: USER_TOO_LARGE_TEXT },
    STOPPED_NO_EFFECT: { full: '途中で止まり、反映しませんでした。もう一度やり直してください', bare: '途中で止まり、反映しませんでした' },
  };
  function userTextOf(kind, code, bare) {
    var key = code === 'DUPLICATE_EMAIL' && kind === 'userAdd' ? 'DUPLICATE_EMAIL_ADD' : code;
    if (!own(USER_TEXT, key)) return null;
    return bare && USER_TEXT[key].bare ? USER_TEXT[key].bare : USER_TEXT[key].full;
  }
  function userFailedTexts(kind, codes) { var o = {}; codes.forEach(function (c) { o[c] = userTextOf(kind, c, false); }); return o; }
  // 結果の形（受け口 20_users.gs の validUserResult_ と同じ欄 ── { code: 'OK', userId }）。直すは送った相手と同じ userId
  function validUserResult(r, e) { return okResult(r) && keysAre(r, ['code', 'userId']) && str(r.userId) && sameIf(exp(e).userId, r.userId); }
  WRITE_KINDS.userAdd = { valid: validUserResult, failed: USER_ADD_FAILED, failedText: userFailedTexts('userAdd', USER_ADD_FAILED), ok: '利用者を足しました', unknown: '利用者を足せたかどうか分かりません。「結果を確かめる」を押してください', failedDefault: '利用者を足せませんでした', noun: '利用者の追加' };
  WRITE_KINDS.userEdit = { valid: validUserResult, failed: USER_EDIT_FAILED, failedText: userFailedTexts('userEdit', USER_EDIT_FAILED), ok: '利用者を直しました', unknown: '利用者を直せたかどうか分かりません。「結果を確かめる」を押してください', failedDefault: '利用者を直せませんでした', noun: '利用者の変更' };
  function isUserKind(kind) { return kind === 'userAdd' || kind === 'userEdit'; }
  // §40 の表: 入れた値を消す答え（ほかの確定した失敗は入れた値を残す）・一覧を読み直す答え
  var USER_CLEAR_INPUT = ['VERSION_CONFLICT', 'SELF_CHANGE', 'EMAIL_BOUND', 'NOT_FOUND', 'DATA_CONFLICT'];
  var USER_REREAD = ['VERSION_CONFLICT', 'EMAIL_BOUND', 'NOT_FOUND', 'DATA_CONFLICT', 'STOPPED_NO_EFFECT'];
  /** 成功の文（§40 の OK の行）。name: 足した人の表示名・直した人の（直す前の）表示名。分からなければ「利用者」 */
  function userOkText(kind, name) {
    var who = typeof name === 'string' && name !== '' ? name + 'さん' : '利用者';
    return kind === 'userAdd' ? who + 'を足しました。初めてサインインしたときに使えるようになります' : who + 'を直しました';
  }
  /** 管理者でなくなったとき（§40.1）に出す、照会を始める前の文 */
  var USER_FORBIDDEN_TEXT = '管理者の操作ができなくなりました。送った操作の結果を確かめます';
  /**
   * 管理者の導線を止めている間の照会の答え（§40.1 の表）。code: 照会の返事の符号（通信の失敗は undefined）。
   * 返す: { text, bad } ── 操作 ID を捨てる答え ／ null ── 当たらない（§29.1 のまま ── 操作 ID を保って照会し直す）
   */
  function userStoppedQuery(kind, code, data, expect) {
    var add = kind === 'userAdd';
    var d = data && typeof data === 'object' ? data : {};
    if (code === 'DONE') {
      if (validUserResult(d.result, add ? null : expect) && (add || (typeof exp(expect).userId === 'string' && exp(expect).userId !== ''))) return { text: add ? '利用者を足しました' : '利用者を直しました', bad: false };
      return { text: add ? '足す操作の結果を確かめられませんでした（管理者に連絡）' : '直す操作の結果を確かめられませんでした（管理者に連絡）', bad: true };
    }
    if (code === 'FAILED') {
      var rc = d.result && typeof d.result.code === 'string' ? d.result.code : '';
      if (rc === '') return null; // 理由を読めない答えは照会を閉じない
      var head = add ? '足す操作は反映されませんでした' : '直す操作は反映されませんでした';
      if (rc === 'STOPPED_NO_EFFECT') return { text: '途中で止まり、反映しませんでした', bad: true };
      var t = userTextOf(kind, rc, true);
      return { text: head + '（' + (t === null ? WRITE_KINDS[add ? 'userAdd' : 'userEdit'].failedDefault : t) + '）', bad: true };
    }
    if (code === 'NOT_RECEIVED') return { text: add ? '足す操作は届いていませんでした' : '直す操作は届いていませんでした', bad: true };
    if (code === 'UNVERIFIABLE') return { text: unverifiableText(d), bad: true };
    if (code === 'OPERATION_MISMATCH') return { text: T.mismatch, bad: true };
    return null;
  }
  function userMailText(v) { return typeof v === 'string' ? v.trim().toLowerCase() : ''; }
  function userNameText(v) { return typeof v === 'string' ? v.trim() : ''; }
  /**
   * 入れた値の確かめ（受け口と同じ決まり ── §35.1・§35.2。送る前に画面でも見る）。mode: 'add' か 'edit'。row: 直す相手の行（edit）
   * 返す: 問題の文の並び
   */
  function userFormProblems(form, mode, row) {
    var out = [];
    var mailOn = mode === 'add' || (!!row && row.signedIn === false && row.self !== true && userMailText(form.email) !== userMailText(row.email)); // 直すときは、メールを変えるときだけ確かめる（受け口も変わる列だけ ── AC-US-E-0）
    if (mailOn && !(userMailText(form.email).length <= 254 && /^[^@\s]+@gmail\.com$/.test(userMailText(form.email)))) out.push(USER_TEXT.NOT_GMAIL.full); // そろえたあと 254 字まで（受け口 userMailError_ と同じ ── S4D-B1-5）
    var n = userNameText(form.displayName);
    if (n.length < 1 || n.length > 50) out.push(USER_TEXT.BAD_NAME.full);
    if (mode === 'add' && !own(USER_ROLE_TEXT, form.role)) out.push('役割を選んでください');
    return out;
  }
  /** 直すの変更（変わる欄だけ）。自分の行は表示名だけ・サインイン済みの人はメールを送らない（§35.2・C0 2-1 B・5-1） */
  function userEditChanges(row, form) {
    var ch = {};
    if (row.signedIn === false && row.self !== true && userMailText(form.email) !== userMailText(row.email)) ch.email = userMailText(form.email);
    if (userNameText(form.displayName) !== row.displayName) ch.displayName = userNameText(form.displayName);
    if (row.self !== true) {
      if (own(USER_ROLE_TEXT, form.role) && form.role !== row.role) ch.role = form.role;
      if (typeof form.active === 'boolean' && form.active !== row.active) ch.active = form.active;
    }
    return ch;
  }
  function userAddPayload(operationId, form) { return { kind: 'addUser', operationId: operationId, email: userMailText(form.email), displayName: userNameText(form.displayName), role: form.role }; }
  /** 直すの本文。expected は画面が読んだ行の 4 つ（§35.2 ── 4 つのどれかが変わっていれば受け口が VERSION_CONFLICT で断る） */
  function userEditPayload(operationId, row, changes) {
    return { kind: 'editUser', operationId: operationId, userId: row.userId, expected: { email: row.email, displayName: row.displayName, role: row.role, active: row.active }, changes: changes };
  }
  /** 確かめの窓の文（C0 7-6 A ── 無効にする・役割を変える。ほかは窓を出さない）。無ければ null */
  function userConfirmText(name, changes) {
    var lines = [];
    var who = (typeof name === 'string' && name !== '' ? name : 'この利用者') + 'さん';
    if (changes && changes.active === false) lines.push(who + 'を無効にします。この人は次の操作から使えなくなります。');
    if (changes && own(USER_ROLE_TEXT, changes.role)) lines.push(who + 'を' + USER_ROLE_TEXT[changes.role] + 'にします。');
    return lines.length === 0 ? null : lines.join('') + 'よろしいですか？';
  }
  /** 一覧の行の形（§38）。要確認・確認中の行は値を持たない */
  function userRowComplete(u) {
    if (!u || typeof u !== 'object') return false;
    if (u.needsReview === true) return keysAre(u, ['userId', 'needsReview']) && typeof u.userId === 'string'; // 要確認の行は ID が空でもよい（ID のセルが空の行 ── 受け口 readListUsers_。Codex tg-s4d-build 第1巡 S4D-B1-4）
    if (!str(u.userId)) return false;
    if (u.checking === true) return keysAre(u, ['userId', 'checking', 'self']) && typeof u.self === 'boolean';
    return keysAre(u, ['userId', 'email', 'displayName', 'role', 'active', 'signedIn', 'updatedAt', 'updatedByName', 'updatedByHidden', 'self']) &&
      typeof u.email === 'string' && typeof u.displayName === 'string' && own(USER_ROLE_TEXT, u.role) && typeof u.active === 'boolean' && typeof u.signedIn === 'boolean' &&
      typeof u.updatedAt === 'string' && typeof u.updatedByName === 'string' && typeof u.updatedByHidden === 'boolean' && typeof u.self === 'boolean';
  }
  function usersDataComplete(d) { return !!d && Array.isArray(d.users) && d.users.every(userRowComplete) && nonNegInt(d.checkingAdds); }
  /** 直す欄を開ける行か（要確認・確認中は開かない ── §40） */
  function userRowEditable(u) { return !!u && u.needsReview !== true && u.checking !== true; }
  /** 一覧の行の文（§38・C0 7-3 A ──「最後の更新」） */
  function userRowText(u) {
    if (u.needsReview === true) return '要確認（管理者が確かめます）';
    if (u.checking === true) return '確認中' + (u.self ? '（自分）' : '');
    var by = u.updatedByHidden ? '確認中' : u.updatedByName;
    return [u.displayName + (u.self ? '（自分）' : ''), u.email, USER_ROLE_TEXT[u.role], u.active ? '有効' : '無効', u.signedIn ? 'サインイン済み' : 'まだサインインしていません',
      '最後の更新 ' + hmDateText(u.updatedAt) + (by !== '' ? ' ' + by : '')].join('　');
  }
  function hmDateText(at) { var m = typeof at === 'string' ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(at) : null; return m ? m[2] + '/' + m[3] + ' ' + m[4] + ':' + m[5] : textOf0(at); }
  function textOf0(v) { return v === null || v === undefined ? '' : String(v); }
  function checkingAddsText(n) { return nonNegInt(n) && n > 0 ? '足している途中の利用者が ' + n + ' 人います（確認中）' : ''; }
  /** 段 4 の書き込みの種類か（生地の 4 つ・写真の 4 つ）。 */
  function isS4Kind(kind) { return own(S4_KINDS, kind); }
  function isPhotoKind(kind) { return kind === 'photoAdd' || kind === 'photoReplace' || kind === 'photoDelete' || kind === 'photoRestore'; }
  var PHOTO_NO_BODY_TEXT = '元の写真を送り直せません。もう一度写真を選んで登録してください'; // §7: 送り直せるのに本文が手元に無いときだけ
  /** 生地の見出し（確認中なら印 ── §8.1・§8.2）。 */
  /** 生地詳細の備考（読むだけ ── 設計書 §2.3・補遺 §8.2。確認中・空は出さない）。 */
  function fabricNoteText(f) { return f && f.fabricChecking !== true && typeof f.note === 'string' && f.note.trim() !== '' ? '備考: ' + f.note : ''; }
  function fabricTitle(f) {
    if (!f) return '';
    if (f.fabricChecking === true) return FABRIC_CHECKING_NAME;
    return String(f.fabricName === undefined || f.fabricName === null ? '' : f.fabricName) + (str(f.fabricCode) ? '（' + f.fabricCode + '）' : '');
  }
  // 写真の読み取りの文（§10 の読み取りの行）
  var PHOTO_TEXT = { checking: '確認中', invalid: '写真のデータの形が合いません。持ち主に知らせてください', unavailable: '写真を表示できません', notFound: '写真が見つかりません。読み直してください', loading: '読んでいます…' };
  /** 生地の写真の欄の印から、出す文（無ければ空）。 */
  function photoNoteText(f) {
    if (!f) return '';
    if (f.photosChecking === true) return PHOTO_TEXT.checking;
    if (f.photosInvalid === true) return PHOTO_TEXT.invalid;
    if (f.photosUnavailable === true) return PHOTO_TEXT.unavailable;
    return '';
  }
  /** getPhoto の答え（符号）から、その枠の文（OK は空）。 */
  function photoReadText(transport, code) {
    if (transport !== 'response') return PHOTO_TEXT.unavailable;
    if (code === 'OK') return '';
    if (code === 'CHECKING') return PHOTO_TEXT.checking;
    if (code === 'DATA_CONFLICT') return PHOTO_TEXT.invalid;
    if (code === 'NOT_FOUND') return PHOTO_TEXT.notFound;
    return PHOTO_TEXT.unavailable;
  }
  /** 写真の取り出しの返事が使える形か（base64 の文字）。 */
  function photoDataValid(d, photoId, size) { return !!d && d.photoId === photoId && d.size === size && d.mime === 'image/jpeg' && str(d.data) && /^[A-Za-z0-9+/]+={0,2}$/.test(d.data); }
  /**
   * まとめた取り出し（getPhotos ── 段 4 の補遺 §8.3a）の返事の項目を、photoId ごとに引ける形にする。
   * 形の違う項目（photoId の無いもの）は入れない。同じ photoId の項目が 2 つ以上あれば、その photoId は丸ごと入れない（どれを信じるか決められない ──
   * その写真は「読めない」。ほかの写真の項目は使う ── 往復 tg-photospeed 第1巡 PS1-3）。data.photos が配列でなければ空（どの写真も「読めない」になる）。
   */
  function photosItemsOf(d) {
    var out = {};
    var dup = {};
    if (!d || !Array.isArray(d.photos)) return out;
    d.photos.forEach(function (it) {
      if (!it || typeof it !== 'object' || !str(it.photoId)) return;
      if (Object.prototype.hasOwnProperty.call(out, it.photoId)) dup[it.photoId] = true;
      else out[it.photoId] = it;
    });
    Object.keys(dup).forEach(function (id) { delete out[id]; });
    return out;
  }
  /** 詳細の写真の欄が使える形か（表示中の [{ photoId, slot }] ── slot の順に並べ直して返す。形が違えば null）。 */
  function photosOf(f) {
    if (!f || !Array.isArray(f.photos)) return null;
    if (!f.photos.every(function (p) { return !!p && str(p.photoId) && slotOk(p.slot); })) return null;
    return f.photos.slice().sort(function (a, b) { return a.slot - b.slot; });
  }
  /** 退避の写真の 1 行の文（管理者 ── §8.2）。 */
  function retiredLine(p) {
    if (!p) return '';
    var at = hmText(p.retiredAt);
    var until = hmText(p.purgeAfter);
    return '退避（枠 ' + String(p.slot) + '）' + (at ? '　' + at + ' に外した' : '') + (p.expired === true ? '　戻せる期限を過ぎました' : (until ? '　' + until + ' まで戻せます' : ''));
  }
  // 生地マスタの入力（§3.1。受け口の確かめの写し ── 長さの上限は入荷登録の値を前提にした目安。正は受け口）
  var FABRIC_TEXT_MAX = 100;
  var FABRIC_NOTE_MAX = 500;
  var FABRIC_CODE = /^([A-Z])(0[1-9]|[1-9][0-9]|[1-9][0-9]{2})$/;
  /** 標準の長さの文字（m）を単位（0.1 m）へ。空は ''。読めなければ null。 */
  function stdFromText(s) {
    var t = typeof s === 'string' ? s.trim() : '';
    if (t === '') return '';
    if (!/^\d{1,4}(\.\d)?$/.test(t)) return null;
    var u = Math.round(Number(t) * 10);
    return u >= 1 ? u : null;
  }
  /** 単位（0.1 m）を入力の文字（m）へ。空・数でないは ''。 */
  function stdToText(u) { return nonNegInt(u) ? (u % 10 === 0 ? String(u / 10) : (u / 10).toFixed(1)) : ''; }
  function blank(v) { return typeof v !== 'string' || v.trim() === ''; }
  /**
   * 生地マスタの入力の問題（送る前 ── §3.1）。mode: 'register' ／ 'edit'。types: 登録の種類の選択肢（[{ name, letter }]）。返す: 文の並び（空なら送れる）
   * base: 直すときの詳細が返した生地。直すときは、変えた欄だけを確かめる（受け口は送った欄だけを確かめる ── 補遺 §3.1。
   *       古い生地の空の品番・カラー（§3.2）や標準の長さを、触れていなければ止めない ── S4BUI-R1-3）。base が無ければ全部の欄を確かめる
   */
  function fabricFormProblems(form, mode, types, base) {
    var out = [];
    var b = mode === 'edit' && base ? base : null;
    var changed = function (k) { return !b || (typeof form[k] === 'string' ? form[k] : '') !== (typeof b[k] === 'string' ? b[k] : ''); };
    if (['makerItemNo', 'fabricName', 'color'].some(function (k) { return changed(k) && blank(form[k]); }) || (mode === 'register' && blank(form.fabricType))) out.push(FABRIC_FAILED_TEXT.REQUIRED_MISSING);
    if (mode === 'register' && !blank(form.fabricType)) {
      var t = (types || []).filter(function (x) { return x.name === form.fabricType; })[0];
      var m = typeof form.fabricCode === 'string' ? FABRIC_CODE.exec(form.fabricCode) : null;
      if (!t) out.push(FABRIC_FAILED_TEXT.FABRIC_TYPE_UNKNOWN);
      else if (!m || m[1] !== t.letter) out.push(FABRIC_FAILED_TEXT.BAD_CODE);
    }
    var long = ['makerItemNo', 'fabricName', 'color', 'defaultSupplier'].some(function (k) { return changed(k) && typeof form[k] === 'string' && form[k].length > FABRIC_TEXT_MAX; }) || (changed('note') && typeof form.note === 'string' && form.note.length > FABRIC_NOTE_MAX);
    if (long) out.push(FABRIC_FAILED_TEXT.TOO_LONG);
    var keptStd = !!b && typeof form.std === 'string' && form.std.trim() === stdToText(b.standardLengthUnits); // 触れていない標準の長さ（空・古い 0 を含む）は確かめない（送らない）
    if (stdFromText(form.std) === null && !keptStd) out.push('標準の長さは m の数で入れてください（例 50 か 50.5。空でもよい）');
    if (mode === 'edit' && typeof form.reason === 'string' && form.reason.length > REASON_MAX) out.push('コメントが長すぎます');
    return out;
  }
  function fabricRegisterPayload(operationId, form) {
    return { kind: 'registerFabric', operationId: operationId, fabricCode: form.fabricCode, makerItemNo: form.makerItemNo, fabricType: form.fabricType, fabricName: form.fabricName, color: form.color, defaultSupplier: form.defaultSupplier || '', standardLengthUnits: stdFromText(form.std), note: form.note || '' };
  }
  /** 生地の変更で送る欄（変えた欄だけ ── §3.1）。base: 詳細が返した生地。返す: { makerItemNo: … }（空なら変わっていない） */
  function fabricEditFields(base, form) {
    var b = base || {};
    var out = {};
    [['makerItemNo', 'makerItemNo'], ['fabricName', 'fabricName'], ['color', 'color'], ['defaultSupplier', 'defaultSupplier'], ['note', 'note']].forEach(function (x) {
      var now = typeof form[x[0]] === 'string' ? form[x[0]] : '';
      var was = typeof b[x[1]] === 'string' ? b[x[1]] : '';
      if (now !== was) out[x[0]] = now;
    });
    var std = stdFromText(form.std);
    var wasStd = nonNegInt(b.standardLengthUnits) ? b.standardLengthUnits : '';
    if (std !== null && std !== wasStd) out.standardLengthUnits = std;
    return out;
  }
  function fabricEditPayload(operationId, fabricId, version, fields, reason) {
    var o = { kind: 'editFabric', operationId: operationId, fabricId: fabricId, version: version, fields: fields };
    if (typeof reason === 'string' && reason !== '') o.reason = reason;
    return o;
  }
  function fabricActivePayload(operationId, retire, fabricId, version) {
    return { kind: retire ? 'retireFabric' : 'unretireFabric', operationId: operationId, fabricId: fabricId, version: version };
  }
  /** 写真の 4 つの本文（§4.1）。 */
  function photoPayload(kind, operationId, fabricId, o) {
    var b = { kind: kind, operationId: operationId, fabricId: fabricId };
    if (kind !== 'addPhoto') b.photoId = o.photoId;
    if (kind === 'addPhoto' || kind === 'replacePhoto') { b.image = o.image; b.thumb = o.thumb; }
    if (kind === 'restorePhoto' && str(o.swapPhotoId)) b.swapPhotoId = o.swapPhotoId;
    return b;
  }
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
  function seriesDecision(transport, code, data, kind, expect) {
    var d = data && typeof data === 'object' ? data : null;
    if (saveOutcome(transport, code, d, kind, expect).outcome === 'success') return { next: 'continue', result: d.result };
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


  // ───────── 画面の見た目の仕上げ（計画 zc-2026-12-uilook の U3 ── 見た目の基準 第3版）─────────
  /** 2 つ以上を「 ・ 」でつなぐ（空は除く）。 */
  function dotJoin(parts) { return parts.filter(function (x) { return typeof x === 'string' && x !== ''; }).join(' ・ '); }
  function strOf(v) { return v === undefined || v === null ? '' : String(v); }
  /**
   * 一覧の 1 行の部品（E-2・E-3）。生地の欄（fabricChecking）と数（checking・conflict）を別に扱う（伏せ方は今のまま）。
   * 返す: { name, sub, total（数の文。数が確かなときだけ）, badge（'確認中' か '要確認'。数が確かなら ''）, gray（確認中の札か）}
   */
  function fabricRowParts(f) {
    if (!f) return { name: '', sub: '', total: '', badge: '', gray: false };
    var fc = f.fabricChecking === true;
    var name = fc ? FABRIC_CHECKING_NAME : strOf(f.fabricName);
    var numsOk = f.checking === false && typeof f.totalUnits === 'number' && typeof f.count === 'number';
    var bits = fc ? [] : [strOf(f.color), strOf(f.fabricCode)];
    if (numsOk) bits.push(String(f.count) + ' 本');
    var sub = dotJoin(bits);
    if (f.checking === true && f.conflict === true) sub = T.conflict;
    return { name: name, sub: sub, total: numsOk ? unitsNumber(f.totalUnits) : '', badge: numsOk ? '' : f.conflict === true ? '要確認' : '確認中', gray: !numsOk && f.conflict !== true };
  }
  /** 生地詳細の見出しの 2 行目（E-10）: 「カラー ・ 記号 ・ 品番」。生地の欄の確認中は空。 */
  function fabricHeadSub(f) { return !f || f.fabricChecking === true ? '' : dotJoin([strOf(f.color), strOf(f.fabricCode), strOf(f.makerItemNo)]); }
  /**
   * 検索（M-50）: 生地名・カラー・記号・仕入先（生地の種類の名前か、標準の仕入先）のどれかに q が含まれるか。大文字と小文字・全角と半角を区別しない（NFKC で揃える）。
   * q が空なら全部。生地の欄の確認中の行は、q が在るときは出さない。
   */
  function foldText(t) { var x = strOf(t); try { x = x.normalize('NFKC'); } catch (e) { /* 古い端末: そのまま */ } return x.toLowerCase(); }
  function fabricMatches(f, q) {
    var k = foldText(q).trim();
    if (k === '') return true;
    if (!f || f.fabricChecking === true) return false;
    return [f.fabricName, f.color, f.fabricCode, f.fabricType, f.defaultSupplier].some(function (v) { return foldText(v).indexOf(k) >= 0; });
  }
  /** 絞り込みの仕入先（M-50a）: 標準の仕入先。空なら生地の種類の名前。生地の欄の確認中は空（選択肢にも出さない・選んでいる間は行を出さない）。 */
  function fabricSupplier(f) { return !f || f.fabricChecking === true ? '' : strOf(f.defaultSupplier).trim() || strOf(f.fabricType).trim(); }
  /** 「在庫がある生地だけ表示」（M-50b）で隠してよいか: 総残量が 0 と確かなときだけ。数が確かめられない行（確認中・要確認）は隠さない。 */
  function fabricSurelyEmpty(f) { return !!f && f.checking === false && f.totalUnits === 0; }
  /** よく使う生地（M-50c）: 端末に残した文字を生地 ID の並びに解く。読めなければ空。 */
  function favoritesOf(text) {
    var a;
    try { a = JSON.parse(text); } catch (e) { return []; }
    return Array.isArray(a) ? a.filter(function (x, i) { return typeof x === 'string' && x !== '' && x.length <= 64 && a.indexOf(x) === i; }) : [];
  }
  /** 絞り込みの選択肢: 出ている生地の仕入先を、生地の多い順（同じなら名前順）に 1 つずつ。 */
  function supplierChoices(fabrics) {
    var n = {};
    (fabrics || []).forEach(function (f) { var s = fabricSupplier(f); if (s !== '') n['k:' + s] = (n['k:' + s] || 0) + 1; });
    return Object.keys(n).sort(function (a, b) { return n[b] - n[a] || (a < b ? -1 : 1); }).map(function (k) { return k.slice(2); });
  }
  /**
   * 目盛りの数（M-61・基準 第4版）。間は 10・20・50・100 m のうち、0 から入荷時の長さまでの内側の倍数（0 を含む）が 6 個以下になる最小のもの。
   * 入荷時の長さが間の倍数でなければ端の値も出し、端との差が「間 × 省く割合」より小さい内側の数は省く。0 と端の値は省かない。
   * 返す: [{ units, label, at（ゲージの左端からの割合 0〜1）, align（'start'・'center'・'end'）}]
   */
  var TICK_DROP_RATIO = 0.8; // 省く差の割合（U3 で幅 360 の全長さを測って決めた ── 基準 第4版 M-61・2026-12-17 ユーザー「A」）
  var TICK_MAX_INNER = 6; // 内側の数の上限（同じ ── 11 では割合を 1.0 まで上げても重なった）
  function ticksOf(initialUnits, ratio) {
    var u = initialUnits;
    if (typeof u !== 'number' || !(u >= 1)) return [];
    var r = typeof ratio === 'number' ? ratio : TICK_DROP_RATIO;
    var steps = [100, 200, 500, 1000];
    var step = steps[steps.length - 1];
    for (var i = 0; i < steps.length; i++) { if (Math.floor(u / steps[i]) + 1 <= TICK_MAX_INNER) { step = steps[i]; break; } }
    var out = [];
    var label = function (v, whole) { return whole ? String(v / 10) : (v / 10).toFixed(1); };
    for (var v = 0; v <= u; v += step) {
      if (v !== 0 && v !== u && u % step !== 0 && u - v < step * r) continue; // 端の近くの内側の数は省く（0 は省かない）
      out.push({ units: v, label: label(v, true) });
    }
    if (u % step !== 0) out.push({ units: u, label: label(u, false) });
    return out.map(function (t, k) { return { units: t.units, label: t.label, at: t.units / u, align: k === 0 ? 'start' : k === out.length - 1 ? 'end' : 'center' }; });
  }
  /** 入荷登録を離れるときの確かめの文（E-35 ── 4-5 A）。 */
  function intakeLeaveText(name, count) { return strOf(name) + ' の入荷登録（' + String(count) + ' 本）はまだ登録していません。入力を破棄して移りますか？'; }
  /**
   * 履歴の 1 件を 2 行に分ける（E-42）。項目は historyLineText と同じ（落とさない）。
   * 返す: { l1: [日時, ロール番号, 種別, 前 → 後（増減）], type, l2: [添え, 「理由」, 誰が] }（空は除く）
   */
  function historyParts(it, withLabel) {
    var h = historyFields(it, withLabel);
    if (!h) return { at: '', label: '', nums: '', l1: [], type: '', l2: [] };
    return {
      at: h.when, label: h.label, nums: h.nums, // 1 行目は 日時・ロール番号・（札）・前→後 の順（E-42）── 札は app.js が label の後に挿す
      l1: [h.when, h.label, h.nums].filter(function (x) { return x !== ''; }), type: h.type,
      l2: [h.extra, h.reason !== '' ? '「' + h.reason + '」' : '', h.actor].filter(function (x) { return x !== ''; })
    };
  }

  return {
    promptsReread: promptsReread, rollDetailComplete: rollDetailComplete, rollIdentified: rollIdentified, shownValue: shownValue, cacheNoteText: cacheNoteText, listDataComplete: listDataComplete, fabricDataComplete: fabricDataComplete, patchFabricMemo: patchFabricMemo,
    UI_VERSION: UI_VERSION, WAIT_MS: WAIT_MS, REASON_MAX: REASON_MAX, CROCKFORD: CROCKFORD, OP_ID_PATTERN: OP_ID_PATTERN, STEPS: STEPS, INTAKE_STEPS: INTAKE_STEPS, TEXT: T, SAVE_FAILED_TEXT: SAVE_FAILED_TEXT,
    REAUTH: REAUTH, ACCOUNT: ACCOUNT, VERIFIER: VERIFIER, SAVE_FAILED: SAVE_FAILED, REGISTER_FAILED: REGISTER_FAILED, REGISTER_FAILED_TEXT: REGISTER_FAILED_TEXT,
    validRegisterResult: validRegisterResult, registerOutcome: registerOutcome, lengthOk: lengthOk,
    CORRECT_FAILED: CORRECT_FAILED, EDIT_FAILED: EDIT_FAILED, CORRECT_FAILED_TEXT: CORRECT_FAILED_TEXT, EDIT_FAILED_TEXT: EDIT_FAILED_TEXT, validCorrectResult: validCorrectResult, validEditResult: validEditResult,
    writeNoun: writeNoun, isNotFoundText: isNotFoundText, correctProblems: correctProblems, correctLines: correctLines, correctPayload: correctPayload,
    infoFormOf: infoFormOf, infoChanges: infoChanges, infoProblems: infoProblems, infoLines: infoLines, editPayload: editPayload, editFieldCols: editFieldCols, changedLabels: changedLabels,
    INTAKE: INTAKE, countStep: countStep, lengthStep: lengthStep, stdOf: stdOf, lengthsForCount: lengthsForCount, intakeLengthText: intakeLengthText, intakeNextLabel: intakeNextLabel,
    outOfTolerance: outOfTolerance, todayText: todayText, calendarDate: calendarDate, intakeProblems: intakeProblems, registerPayload: registerPayload, intakeConfirmLines: intakeConfirmLines,
    longestIntakeForm: longestIntakeForm,
    PERSON_MAX: PERSON_MAX, personText: personText, personOk: personOk, personLabel: personLabel, personsOf: personsOf, personsWith: personsWith,
    changedFieldsValid: changedFieldsValid, ownerProblem: ownerProblem, OWNER_SELF: OWNER_SELF, FACE_SIDES: FACE_SIDES, widthText: widthText, isWidth: isWidth, WIDTH_STEPS: WIDTH_STEPS, widthStep: widthStep, widthChoiceButtons: widthChoiceButtons, widthSettingOf: widthSettingOf, intakeHeadProblems: intakeHeadProblems, // 基準 AC-RA-U-*
    INTAKE_SERIES: INTAKE_SERIES, INTAKE_SERIES_REPEAT: INTAKE_SERIES_REPEAT,
    isReply: isReply, readOutcome: readOutcome, signinOutcome: signinOutcome, saveOutcome: saveOutcome, queryOutcome: queryOutcome,
    newOperationId: newOperationId, unitsText: unitsText, stepValue: stepValue, canStep: canStep, saveTypeFor: saveTypeFor, canSave: canSave, adjustText: adjustText, reasonOk: reasonOk, savePayload: savePayload, formShape: formShape, saveFollowUp: saveFollowUp,
    rollStatusText: rollStatusText, rollEditable: rollEditable, fabricSummaryText: fabricSummaryText, deleteWaitText: deleteWaitText, saveButtonText: saveButtonText, defaultChosen: defaultChosen, zeroConfirmText: zeroConfirmText,
    historyLineText: historyLineText, historyNotes: historyNotes, historyDataComplete: historyDataComplete, opKindText: opKindText, opStatusText: opStatusText,
    tokenClaims: tokenClaims, resigninDecision: resigninDecision, validSaveResult: validSaveResult,
    RESTORE_FAILED: RESTORE_FAILED, RESOLVE_FAILED: RESOLVE_FAILED, RESTORE_FAILED_TEXT: RESTORE_FAILED_TEXT, RESOLVE_FAILED_TEXT: RESOLVE_FAILED_TEXT, NOT_RESTORABLE_TEXT: NOT_RESTORABLE_TEXT,
    validRestoreResult: validRestoreResult, validResolveResult: validResolveResult, notRestorableText: notRestorableText, restoreWindowText: restoreWindowText, restoreFailedText: restoreFailedText,
    restoreFollowUp: restoreFollowUp, previewDataValid: previewDataValid, previewLines: previewLines, restorePayload: restorePayload, restoreReasonOk: restoreReasonOk,
    flagsDataValid: flagsDataValid, flagLines: flagLines, flagResolvable: flagResolvable, resolvePayload: resolvePayload,
    TIMING_HEADER: TIMING_HEADER, timingRow: timingRow, fitLongSide: fitLongSide, seriesDecision: seriesDecision,
    SINK_LIMIT: SINK_LIMIT, SINK_CHARS: SINK_CHARS, sinkRow: sinkRow, sinkChunk: sinkChunk,
    // 段 4
    FABRIC_CHECKING_NAME: FABRIC_CHECKING_NAME, PHOTO_TEXT: PHOTO_TEXT, PHOTO_NO_BODY_TEXT: PHOTO_NO_BODY_TEXT, isS4Kind: isS4Kind, isPhotoKind: isPhotoKind, isUserKind: isUserKind, USER_ADD_FAILED: USER_ADD_FAILED, USER_EDIT_FAILED: USER_EDIT_FAILED, USER_CLEAR_INPUT: USER_CLEAR_INPUT, USER_REREAD: USER_REREAD, USER_FORBIDDEN_TEXT: USER_FORBIDDEN_TEXT, USER_ROLE_TEXT: USER_ROLE_TEXT,
    userOkText: userOkText, userStoppedQuery: userStoppedQuery, userFormProblems: userFormProblems, userEditChanges: userEditChanges, userAddPayload: userAddPayload, userEditPayload: userEditPayload, userConfirmText: userConfirmText,
    usersDataComplete: usersDataComplete, userRowEditable: userRowEditable, userRowText: userRowText, checkingAddsText: checkingAddsText, fabricTitle: fabricTitle,
    photoNoteText: photoNoteText, photoReadText: photoReadText, photoDataValid: photoDataValid, photosItemsOf: photosItemsOf, photosOf: photosOf, retiredLine: retiredLine,
    fabricNoteText: fabricNoteText, stdFromText: stdFromText, stdToText: stdToText, fabricFormProblems: fabricFormProblems, fabricRegisterPayload: fabricRegisterPayload, fabricEditFields: fabricEditFields,
    fabricEditPayload: fabricEditPayload, fabricActivePayload: fabricActivePayload, photoPayload: photoPayload,
    // 画面の見た目の仕上げ（U3）
    unitsNumber: unitsNumber, fabricRowParts: fabricRowParts, fabricHeadSub: fabricHeadSub, fabricMatches: fabricMatches, fabricSupplier: fabricSupplier, fabricSurelyEmpty: fabricSurelyEmpty, favoritesOf: favoritesOf, supplierChoices: supplierChoices, ticksOf: ticksOf, TICK_DROP_RATIO: TICK_DROP_RATIO,
    intakeLeaveText: intakeLeaveText, historyParts: historyParts,
    // 段 4 の補遺 第2部（廃棄・取消・戻しと削除待ちの一覧）
    RETIRE_FAILED: RETIRE_FAILED, UNRETIRE_FAILED: UNRETIRE_FAILED, RETIRE_FAILED_TEXT: RETIRE_FAILED_TEXT, UNRETIRE_FAILED_TEXT: UNRETIRE_FAILED_TEXT, RETIRE_MODES: RETIRE_MODES,
    validRetireResult: validRetireResult, validUnretireResult: validUnretireResult, MARK_FAILED: MARK_FAILED, MARK_TEXT: MARK_TEXT, markDecision: markDecision, retireForm: retireForm, retireReasonLabel: retireReasonLabel, retireReasonOk: retireReasonOk,
    retirePayload: retirePayload, retireLabel: retireLabel, rollStateText: rollStateText, whenText: whenText, retiredBlockText: retiredBlockText, deleteWaitDataValid: deleteWaitDataValid, deleteWaitRows: deleteWaitRows, unidentifiedText: unidentifiedText, deleteWaitLine: deleteWaitLine, retireConfirmText: retireConfirmText,
    jobsNoticeTexts: jobsNoticeTexts, jobsDataValid: jobsDataValid, jobsLines: jobsLines, JOB_REASON: JOB_REASON,
  };
});
