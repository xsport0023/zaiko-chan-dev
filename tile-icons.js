// 入り口のボタンの絵（計画 zc-2026-12-count ── 2026-12-23 ユーザーが用意した 3 枚）。
// 品種の名前と絵の対応だけを書く。書いていない品種は、絵なしの名前だけのボタンになる（登録も保存も、この表に関係なく動く）。
// 足すとき: 透明な背景・240×240 の WebP を icon/tile/ に置き、groups に 1 行足す（web/preview/build.js の APP_FILES にも）。名前は、全角半角・大文字小文字・空白の違いを同じと見る。
window.ZC_TILE_ICONS = Object.freeze({
  fabric: 'icon/tile/fabric.webp', // 「生地」のボタン
  groups: Object.freeze({
    'タオル': 'icon/tile/towel.webp',
    'マグカップ': 'icon/tile/mug.webp',
  }),
});
