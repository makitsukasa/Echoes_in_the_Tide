# 小瓶 V4 本番切替（現在は保留）

**実AmoyでMetaMaskから画像付き小瓶を流し、成功した取引・tokenURI・画像の公開取得を独立に確認するまで、本番署名・公開はしない。** ローカルの成功とは別。旧V3署名ZIPは使わない。秘密鍵やFilebaseトークンを共有しない。現在の本番V1はそのまま動かす。

## 確認後に用意するもの

1. Amoyの実取引の公開記録を保全：chainId=80002、OceanV4アドレス、取引ハッシュ、tokenId、画像SHA-256、独立実MetaMask試験記録。JSONの項目は `chainId,ocean,txHash,tokenId,imageSha256,independentlyVerifiedMetaMask,testRecord`。署名ソフトそのものは取引から判別できないため、独立試験記録も必要。
2. レビュー済みソースと依存関係で `cd contracts && forge build --use 0.8.30`。作成コードは29944バイト・SHA256 `00dba7aa66a3ff3d76caeb139aec4a6a67d3d412835899131d3c9f55869f878e` と一致必須。リポジトリルートで依存が導入済みなら以下を実行。**本人の本番発行承認を得てから**。
   ```
   node contracts/tools/create-deploy-v4-page.cjs --release proof.json deploy-v4.html --user-approved
   node contracts/tools/start-local-v4.cjs deploy-v4.html
   ```
   生成時に固定の公開Amoy RPCとIPFSゲートウェイで実記録を再検証する。失敗なら発行画面を生成しない。
3. Chromeの `http://127.0.0.1:8766/` を開き、MetaMaskのPolygon（137）で接続・見積もり。実際のガス料金とアカウントは本人が確認し、契約作成1回のみ署名。送金額0 POL、手数料は別。Amoy不可。失敗・不明なら再送せずウォレット履歴を確認し、公開取引ハッシュだけdotへ渡す。ローカル測定ガスは実料金の確定ではない。
4. dotは公開RPCでハッシュ・成功receipt・新アドレス・V4/BottleV2バイトコードと相互参照・96種を照合する。旧V1とBottle参照、既存所有件数も取得。別契約を指定したら停止。署名とサイト切替は別の操作。

## 公開切替

- 変更前の公開ページ静的版と対応するコミット・設定（公開情報のみ）を保全する。gh-pagesは履歴を残さない設定なので先に確保する。
- 本番公開の承認後、レビュー済みコードをmainに取り込み、公開設定 `NEXT_PUBLIC_OCEAN_V4_ADDRESS` に確認済み実アドレス、`NEXT_PUBLIC_ECHOES_INLINE_IMAGE_METADATA=1` を設定。Amoy・V2・V3への切替変数は使わない。
- CIはPolygon 137、正確な実行バイトコード、V4/Bottle相互参照、旧V1を確認。新V4をルート、元のV1を `/legacy/` に全機能のまま静的公開し、所有一覧同士を往復可能にする。別の契約を付け替えて旧小瓶が消えたようにしない。新旧tokenIdが同じでも別の所有物。
- 公開後は `release-info.json`、両所有一覧、画像/資産、実RPC chain 137、実アドレスを読み取りのみで検査。本人の新しい実取引は要求しない。
- 切替前の失敗なら公開を中止し旧V1を保持。切替後はV4アドレスを変えず、旧V1入口も維持した最後の正常なV4静的版/フロントに戻す。旧V1のみへ戻すと新所有への入口が消えるので不可。CIは既公開V4アドレスの削除・変更を拒否する。

## 試験用と実行用の区別

`--held` は実コードを含むが全RPCを停止する保留画面。`--fixture` は偽バイトコード、テスト専用プロバイダのみ使用可。公開・署名不可。ローカル二重ルート出力も `fixture:true` で公開不可。実用の `--release` 版は現時点では生成しない。実Amoy確認と本人承認待ち。
