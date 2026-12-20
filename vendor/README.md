# web/app/vendor ── 外から写した部品

QR を作る部品と、カメラの画像から QR を読む部品。**中身を直さない**（直すと下の SHA-256 と合わなくなり、自動試験 `web/app/test/label.test.js` が落ちる）。
ページは外（CDN）から読み込まず、この写しを使う（計画 `zc-2026-12-s5` の C0 7-1 A・基準 AC-QR-U-14）。

| ファイル | 部品と版 | 役目 | 出どころ | SHA-256 | ライセンス |
|---|---|---|---|---|---|
| `qrcode.js` | qrcode-generator 1.4.4 | QR を作る | `https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js` | `18ae399f81182bc9de916e9c77b195df20cc58d6f2d55a62b085a299f1bf1780` | MIT（`LICENSE-qrcode-generator.txt`） |
| `jsQR.js` | jsQR 1.4.0 | 画像から QR を読む | `https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js` | `bc40c8a15196236b2314db0856f72ca0b49980cd5413b8c852a7349f5fee0859` | Apache-2.0（`LICENSE-jsQR.txt`） |

- 写した日: 2026-12-20。SHA-256 は、技術検証（`gas/o06-qr-verify/src/index.html` の `integrity`。2026-11-19 に jsDelivr の公開の一覧から写した値）と同じ
- `LICENSE-jsQR.txt` は配布物の `LICENSE` の写し。qrcode-generator の配布物（npm）にはライセンスの文のファイルが無い（`package.json` の `license` が MIT、`qrcode.js` の頭に MIT と著作権の表示）ので、MIT の文に、その著作権の表示を入れた
- 版を上げるときは、出どころ・SHA-256・ライセンスをこの表で替え、T-24・T-30 の読み取りを確かめ直す
