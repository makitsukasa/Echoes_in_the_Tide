# 画像投稿検証 2027-01-01

実ブラウザ + Anvil 80002（独立ローカル）: 本物の設定画面、暗号化保存、PNGとメタデータのmultipart POST、メタデータ失敗時に発行しない、再試行で1件発行、EVMのtokenURI一致、未接続ゲストの日本語本文と画像decodeを確認。FilebaseとIPFS HTTPは合成応答。本物のFilebaseへの認証送信は未実施。

実Filebaseのlocalhost:8766 originへのOPTIONSは204、Authorization/POST許可。試験専用バケットトークンは本人のPCの専用画面でのみ入力し、公開CID2件を取得。ツールはウォレット・決済不要、トークンを保存・表示せずFilebase公式RPCへ直接送る。試験専用・無料枠の確認ができなければ実行しない。公開CID受領後、Amoy 80002のみで画像付きメタデータURIを発行し、ゲストが実IPFSから取得することを検証する。本番は別の署名手順であり、この試験は必須の本番デプロイ条件にしない。

再現: frontendで ANVIL_BIN=<anvil> PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=<chromium> node tests/image-browser-local.cjs。
