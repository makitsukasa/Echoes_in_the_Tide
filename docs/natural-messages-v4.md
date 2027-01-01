# Ocean V4 — 独立した創作の小瓶（候補・未発行）

V3の3句合成を廃止し、96通の独立した短文を用意した。日常の出来事、景色、忘れ物、覚え書き、問い、少しのユーモア。人の実体験を装わず「海が紡いだ小瓶」「創作の言葉」と示す。本文は[全96件](../contracts/data/natural-messages-v4.json)を確認してから採用できる。句の機械的連結・LLM・外部APIなし。

`contracts/data/natural-messages-v4.json` を正本とし、`python contracts/tools/build-natural-catalog.py` でUTF-8の連結バイトと各文の開始位置を再現する。V4は種0～95から1通を直接取り出す。連続プレビューで同じ種を選ばないが、全利用期間での重複を禁止するものではない。プレビュー・拾ったNFT本文は同じ生成関数の出力。元契約V3（512種類）に保存された本文を書き換える仕組みは追加していない。

V4はV3の通常mint/claim、claimGenerated、generatedMessage/URI、GENERATED_VARIANTS、ownedPage、ownedAtIndices、履歴・所有APIと互換。versionは4。フロントでV4の公開アドレスを明示した場合だけ、同じ契約の生成総数を取得して候補を抽選する。V3は従来の512個、V1/V2も既存動作。Amoy V3のアドレスやユーザー所有物は残る。

## 検証（2027-01-02）

- Forge: V4 3件合格。全96種重複なし、不正seed拒否、生成URIと所有NFT一致、自己の通常小瓶以外の通常小瓶が優先、取得・譲渡。
- 実ローカルAnvil: フロントの読取APIから全96通とJSON正本のUTF-8完全一致、全generatedURIのJSON本文一致、重複0、不正96拒否、普通の小瓶mint→別利用者取得→創作小瓶取得→所有一覧本文一致。
- フロントのV1/V2/V3/V4明示設定・chain/versionガード含む回帰21件、型検査、V4実ブラウザから生成候補の閲覧・ローカル拾得・所有一覧本文一致も合格。

## サイズとガス（ローカル、Solidity 0.8.30・非最適化）

| | V3 | V4 |
| --- | ---: | ---: |
| creation bytecode | 23,904 bytes | 29,944 bytes |
| runtime bytecode | 10,622 bytes | 16,662 bytes |
| 新規発行のガス見積 | 4,969,727 | 6,275,999 |

V4のruntimeは24,576 bytes未満、creationは49,152 bytes未満。V4のローカル実発行は6,275,999 gas。創作小瓶取得の代表・最短・最長4種のestimate: seed0 452,965、seed95 443,644、seed59 386,707、seed17 480,773 gas。seed95のローカル実取得451,282 gas。これらはローカル観測であり実ネットワークの費用を保証しない。発行ガスはV3より増える一方、選択した短文により拾得ガスは変わる。

## 再現（ローカルのみ）

```sh
python contracts/tools/build-natural-catalog.py
cd contracts
forge test --use 0.8.30
cd ../frontend
npm test
npm run typecheck
npm run test:natural-local
ECHOES_LOCAL_V4=1 node tests/generated-browser-local.cjs
```

発行用のシミュレーションレシピは `contracts/script/DeployV4.s.sol`。実デプロイやガス支出、本番公開はしていない。現在のAmoy V3に新本文を反映するには別のV4契約を新規発行し、`NEXT_PUBLIC_AMOY_OCEAN_V4_ADDRESS` を確認したアドレスに明示設定する必要がある。本番には `NEXT_PUBLIC_OCEAN_V4_ADDRESS`。既存版のV3とV4を同時指定したビルドは拒否する。発行・切替・旧データのアクセス方針は本人の別承認後とする。
