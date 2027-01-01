# Polygon Amoyでの本番前検証（2027-01-01）

**本番Polygonには送信しない。** 本番用 V1/V2 と Amoy は契約・アドレス・RPC・チェーンID・取引履歴を分ける。Amoy はチェーンID 80002、テスト用POL（換金価値なし）。[Polygon公式のネットワーク情報](https://docs.polygon.technology/pos/reference/rpc-endpoints)を参照。

## 既に確認したこと

- 2027-01-01、公開 RPC `https://polygon-amoy.drpc.org` で実チェーンID 80002 とブロック 56,966,356 を確認。最新V2の実際のコンパイル済みbytecodeを `eth_call` で契約作成シミュレーションし、6057バイトのruntimeコードの返却を確認。`eth_estimateGas` は4,024,912 gas、観測65 gweiで約0.26162 **テスト用POL**（契約新規発行だけ、将来の金額ではない）。これはAmoy上の実RPCによる事前実行であり、デプロイ取引を送ったことではない。
- 事前検証時点の専用テストウォレット残高は0。無料配布は公式ページが人間確認待ち、QuickNodeの現行ページとAlchemyは既存メインネット残高条件、他に確認した配布は資金切れ/少額。実資産購入・送金・ユーザー秘密鍵の利用はしない。テスト用POLを確保した後にのみ下記の送信を行う。
- mainnet（137）とAmoy（80002）の両方についてローカルAnvilで実V2発行・3件mint・自身の小瓶除外・claim・二重claim拒否・譲渡・201件ページ分割まで通過。Graphアクセス0。フロント回帰16件、型検査、lintエラー0（既存画像警告4）合格。静的ビルドは本番V1、本番V2、Amoy V2の3通りとも合格。4画面の通信模擬ブラウザでAmoy専用のバナー・探索失敗/空/復旧・見本・日本語を確認した。この時点では実ウォレット、実Filebase、Amoyの本物のトランザクションは未確認。以下に実チェーン試験結果を追記する。

## Amoy専用実行

専用の資産価値のないテストウォレットを二つ用意し、その用途以外には使わない。本番や既存のウォレットの鍵・dotenvを読み込まない。秘密値はレポジトリに記録しない。送信前に資金とチェーンIDを毎回確認する。

既存のForge手順で同じソース・依存・コンパイラのartifactを生成し、`frontend`で以下を実行する。

```sh
# 読み取り・契約作成シミュレーションだけ。公開アドレス以外は不要。
node tests/amoy-live.cjs --address <専用テストウォレットの公開アドレス>
# 明示的にAmoyの実取引を行う場合のみ。専用の生成済みfixtureを使用。
node tests/amoy-live.cjs --broadcast-amoy-only --test-wallet-file <専用fixtureの絶対パス> --result-file <まだ存在しない検証ログの絶対パス>
```

後者は新規テスト取引を送る機能で、実行する場合だけ先に十分な**テストPOL**と本人の承認範囲を確認する。チェーンIDが違う、資金不足、結果ログが既存なら中止する。部署・個人情報・実ファイルを使わない。架空の日本語本文で、発行・空・mint・自己除外・二重claim拒否・他者claim・譲渡・所有一覧を検証する。結果ログは公開チェーンのハッシュと合否だけで秘密値なし。不明な送信結果はハッシュを手掛かりに確認し、最初から再実行しない。

確認したAmoyの新規Ocean V2アドレスを使用し、ローカル/隔離プレビューでだけ次のようにビルドする。

```sh
NEXT_PUBLIC_ECHOES_NETWORK=amoy \
NEXT_PUBLIC_AMOY_OCEAN_V2_ADDRESS=<確認したAmoy契約アドレス> \
npm run build
```

Amoy は専用アドレス必須で、本番設定や旧契約を代用しない。誤ったRPCのチェーンID、V2でない契約は拒否する。`NEXT_PUBLIC_AMOY_RPC_URL` を指定した場合はそのRPCだけ使う。通常の本番ビルドは `NEXT_PUBLIC_ECHOES_NETWORK` 未指定のまま既存mainnet。テスト画面には全ページにAmoyの明示が出て、ウォレットと取引ExplorerもAmoyを指す。実受け入れ試験はMetaMaskをテスト専用ウォレットで行い、画像を扱う場合は別途用意した試験用Filebaseでのみ行う。本番Pagesへの反映は別の判断とする。


## 実Amoy受け入れ試験結果（2027-01-01 17:23–17:24 JST）

対象コード: `aebaa5c957bbe1952055c00de69f8e8886a8d294`。公式faucetから専用ウォレットに1 test POL着金後、実際のAmoyで実施した。

- Ocean V2: [0x5ae6336660d5689157491e680c0cfe79a75fc755](https://amoy.polygonscan.com/address/0x5ae6336660d5689157491e680c0cfe79a75fc755)
- Bottle V2: [0x914A278f340860D0907aeB62d3a2D7B3c3c59BCe](https://amoy.polygonscan.com/address/0x914A278f340860D0907aeB62d3a2D7B3c3c59BCe)

| 試験 | 結果 | gas |
| --- | --- | ---: |
| [新規発行](https://amoy.polygonscan.com/tx/0xad955254f3f7f2d53ee3582f95f9742067e4ea6beb856d55f842d62cec31d680) | 成功、block 56968940 | 3,992,062 |
| [日本語の架空小瓶を投稿](https://amoy.polygonscan.com/tx/0x1a5bb2be7450dac9b59ccf0787b2f580bb1f012abad914cb7b6f768e23302ea5) | 成功、block 56968981 | 368,892 |
| [第二テストウォレットへの試験資金移動](https://amoy.polygonscan.com/tx/0xbaf967ade0e356b33f1333f10ab87d0656ec35d14879a7aa294db65c8d3afd65) | 成功、block 56968985 | 21,000 |
| [別ウォレットで拾得](https://amoy.polygonscan.com/tx/0x501090be4d14c8686f2b4c24fd785ef398131caaf066470050d590bcc6ab60a4) | 成功、block 56968988 | 122,809 |
| [譲渡](https://amoy.polygonscan.com/tx/0x300c3a8560e049be3029d75c43682f6ab3864a478ec09354764df238a10e438b) | 成功、block 56968992 | 81,679 |

発行直後の空状態、UTF-8本文とtokenURI、自己の小瓶の除外・自己拾得拒否、二重拾得拒否、譲渡後の所有者と所有一覧も合格。公開RPCで5件全ての成功receiptを再照合し、実消費は合計0.29811873 test POL、2ウォレット残高合計0.70188127 test POL。第一RPCで発行直後のreceipt取得に失敗したが、公開済みハッシュを別RPCでも照合して発行成功を確認し、再発行せずそのアドレスから検証を再開した。これはテスト用通貨のみ。既存ウォレット・mainnet・本番Pages・実Filebaseに変更なし。

実Amoyのコントラクト検証は合格。ブラウザの実ウォレット接続・実Filebase画像送信は未検証（通信模擬ブラウザ試験のみ完了）。本番のアドレス切り替えと公開は未実施。手動E2Eに使う場合は上記Ocean V2をAmoy専用ローカルビルドに明示し、秘密値を共有しない。
