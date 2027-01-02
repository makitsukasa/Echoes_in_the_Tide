# 契約を変えない小瓶の候補（2027-01-02）

本番Ocean V1の固定アドレス `0x8A8fBCf8134fc217314e251700636d09855c5700` とBottle `0x2704F5E809F29664D071432474e864fA270BC484` をそのまま使用する。公開Polygon dRPCとAllnodesで同一の実行bytecode SHAを確認した。CIもchain 137、正確なバイトコード・相互参照を検査し、新契約アドレス指定・ローカルfixture・Amoy公開を拒否する。契約発行やデータ移行を行わない。

## 変わるもの

- 画像アップロードは1回、画像CIDを含むUTF-8のinline metadata。旧IPFS metadataも引き続き読める。V1もV3も `mintAndAssign(string)` なので、この修正は契約交換不要。
- Filebase設定の保存/解除、ウォレットの送信前確認、4100時の明示接続回復、二重送信防止、画像ゲートウェイ切替、砂浜と小瓶の位置合わせ、画面表示の修正はアプリ側。
- 暫定の空浜見本（実際のNFTではない）は独立した96創作文からランダムに読む。前回と同じ文を続けて出さない。実物の「拾う」と区別する。

## 変えられないもの

現V1は `mintAndAssign(string)` で海へ流し、`claim(uint256)` で存在する小瓶を拾う契約。空のとき新規生成NFTを直接拾う機能はない。V3（実Amoyのみ）は512種の組合せを契約内で生成し、V4候補は96独立文を契約内に持つ。V3/V4の画面で任意の別の文を見せて拾うとNFTの実本文と違うので禁止。V1で2取引（生成文をまず流してから拾う）をすれば途中の横取りや残留、発行者記録の違いがあり、1取引の生成拾得とは同じにならない。実装・送信しない。

本番の契約発行を保留したうえで、アプリ修正のみの候補。2027-01-02に公開Amoy V3で新規独立試験財布の画像投稿（token 5、取引 0x37fb0880872eaf07a6e38843562205011a8c020a449ebc19e4b19179b9d46734）は成功。画像396B・SHA256 c2653fa1f50adcbfa12907fdf0bc9a4943fb51618cdd92301c584d251c90c092、実frontendのゲスト読取も成功した。viemによる試験でありMetaMask -32603が実Amoy上で解消したという意味ではない。V4は発行していない。本人承認なしに本番公開しない。

## 受入試験の記録

- 実Polygonチェーン137の公開dRPC/Allnodesのbytecode SHAは一致：V1 Ocean `eef28ef8c824e6e1cc1c981c0804df07676ccc57fcc3d10a4eb64e81a7528243`、Bottle `254e36cd9cb017dd823ee69eafc56dd3bf8399bf584f0eaf51dace2767bd7d49`、相互参照一致、観測時点の発行数0。実読み取りだけ。公開用静的ビルドは成功、公開操作なし。
- Node回帰47件、型検査、lint 0エラー（既存画像警告6）。`tests/existing-v1-local.cjs` は実Anvil chain137 の固定V1アドレスに別のローカルfixtureを用意し、旧IPFS URIとinline画像URI両方の流す/拾う/所有・本文・V1-only静的出力を確認。実本番取引ではない。
- `tests/existing-v1-browser.cjs` は meiling の隔離Chrome headless（playwright-core、`ECHOES_TEST_CHROME` に試験専用Chromeを指定）で、公開用V1-only静的出力を読み取り専用V1 fixture RPC・実公開IPFSに接続。空浜の見本が連続で変わる、拾う操作なし、旧画像1×1と新画像128×80を本文一致で実PNG表示、ゲストに誤ってウォレット操作を許さず、Amoy通信0、JSエラー0。実本番契約への送信や本人ウォレットを使っていない。
