# 既存V1の空浜補充・一度の設定で稼働する手順（2027-01-02）

現在は運営財布作成・資金・秘密登録・タスク登録・主網署名・公開を**実行していない**。本番契約の交換不要。専用運営者が創作文の普通の小瓶を先に海へ流し、読者は別財布で普通に拾う。運営が稼働しなければ空浜見本は読むだけで拾えない。1日1本までのため、同日すぐに空になった時は見本に戻る。実運営者のガスは必要だが、96短文のinline URIなので新規有料AI・IPFS画像保管・サーバー課金不要。

## 費用判断

公開Polygon 137 block 100124221 で既存Ocean/Bottle runtime SHA/ペア一致、minted 0、漂流0。96文から最長クラスの3本の読み取り専用 eth_estimateGas: 365267/365267/365219 gas、gasPrice 280 Gwei、base 250 Gwei。最大見積+20%余裕の上限 0.12272988 POL。CoinGeckoの参照レート約8.65円/POL（https://www.coingecko.com/ja/コイン/polygon/jpy）では約1.06円/1本。レート・ガスは変動し、見積は保証ではない。推奨する試験運用の選択肢は1回上限0.20 POL（約1.73円）・累計上限1 POL（約8.65円）、予算上限を超えれば止まる。実運用時は専用財布へ1 POLだけの送金と、その送金自体のガス代が別途必要。本人の具体承認なしに決めない。Pick up のガスは普通の読者自身のwallet承認あり。

## 守り

frontend/tools/legacy-refill.mjs は従来の署名しないplanner。新規 legacy-refill-runner.mjs は有効化を明示した専用operator以外拒否、chain/実ペア/bytecode/空の確認、日次と累計および1回額の上限、nonce latest/pending確認、実署名内容と署名者再照合。予約/nonce/予定hashを順にatomic/fsync ledgerへ先行保存し、署名済生データを保存しない。broadcastは一度だけ（no retry）。不明なら次の実行も既知hashを読むだけ、成功・revert receiptを実検証して actual fee を累計、二重送信しない。排他lockは他タスクがあれば拒否。再起動で未確定になっても手順を戻さない。クラッシュでlockが残ったときは同プロセス終了確認後、手動で解除/受領結果の確認が必要。hashのない保留も自動解除不可。V1に「空ならmint」を原子的に強制する関数がないため最後の確認直後の人間mintとの競合は完全には止められないが、他人の小瓶は取得しない。契約差し替え不要。

独立ローカルAnvil chain31337実署名fixture、実V1 mint、送信後応答が消える負例→次回receipt回復、send回数1、別財布拾得とURI/owner一致、予算/日/空/lock/署名者guard合格 (tests/legacy-refill-runner-local.cjs)。Windows両PowerShell parser、実WindowsのダミーDPAPI暗号往復、Task Schedulerの一時オブジェクト生成検証、タスク登録なし。実主網の署名やsendは実行していない。

## 運営先と設定

現リポジトリはGitHub Pages静的サイト（deploy/Dependabotのみ）、Cloudflareの既存運営基盤なし。GitHub Actionsを新設するとサービスsecret登録と署名前永続台帳の別仕組みが要り、公開repositoryのCIから署名させる必要がない。既に常用するmeilingのWindowsタスクに限定するのが最も少ない新規設定と費用。PCが停止/ログオフしている間は補充されない。ログオン後の次回チェックから再開する。運営コードを固定済みレビューcommitのfrontendとしてDocuments/dot-work配下の独立checkoutに置く、Node22+、PowerShell7、レビュー済みlockfileの依存関係。専用のワークディレクトリもDocuments/dot-workだけ。ユーザーの既存dotenv/通常財布の鍵は読まない。

承認後に限り（以下は未実行）:
1. 例: PowerShellで frontend/tools/refill-operator-setup.ps1 -Mode Prepare -MaxFeeWei 200000000000000000 -TotalBudgetWei 1000000000000000000。新規少額operator専用秘密値をWindows DPAPI/current userで暗号化してローカル保存、公開アドレスだけを表示。初期状態 disabled、台帳作成のみ。既存台帳・walletを上書きしない。
2. 本人は専用公開アドレスへPolygon主網の1 POLを一度資金入れ（自分のウォレットで送金内容を承認）。既存日常walletの鍵を渡さない。承認額や資金到着は公開残高で確認可能。
3. -Mode Activate で read-only plan・資金・未確定/予算をチェックし、1時間毎のWindowsタスクを明示登録。タスクはログオン中だけ、重複開始なし。署名実行は明示有効設定 + 専用環境値 + 一回予約が揃った場合のみ。本番に手を入れる許可と運営費の許可が揃うまで実Task登録/実署名しない。
4. -Mode Status は読み取り、-Mode Stop は disabled とタスク停止、後から確認済receiptだけを整理する --reconcile。実行中に既にbroadcastされたものは取消できない。確認不明の送信を再送しない。budget/空判定なし/不正契約/ネット不調時は支出なし又は保留、勝手に上限増額をしない。予算を増やす場合は本人の明示承認を取り直す。
