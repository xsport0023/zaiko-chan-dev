// zaiko-chan 段 1 の画面の設定（開発用）。★ どれも秘密ではない（ページは誰でも読める前提 ── 設計書 §3.2）。
// clientId: 開発用の OAuth クライアント（Cloud プロジェクト zaiko-chan-dev。手順書 §1 の E-2）
// gasUrl:   開発用の受け口のデプロイ（版 1）の /exec（手順書 §1 の E-10）
// pageUrl:  このページの置き場。ラベルの QR の中身の頭になり、読み取りもこの値と 1 字も違わないことを確かめる（段 5 の補遺 §2.1・§8）。
//           ★ 開いているページの URL からは組まない。変えると、前に刷ったラベルは読めなくなる
// devMarks: 開発用の印（?dev=1 のときだけ出る試験のボタン）を許すか。本番のページでは false にする（手順書 §7 の問い 1）
// label:    画面の上に出す、どの環境かの印
window.ZC_CONFIG = Object.freeze({
  clientId: '319840659516-vldu5ilbhdkce1ddh12bl4c1gsblec44.apps.googleusercontent.com',
  gasUrl: 'https://script.google.com/macros/s/AKfycbyTSO9UhpFS4498FItc4w6G0sdFOgBX2OjlYSer1xf045q6RAkJG4XYXvUIeSm3bGmK/exec',
  pageUrl: 'https://xsport0023.github.io/zaiko-chan-dev/',
  devMarks: true,
  label: '開発用（本番ではない）',
});
