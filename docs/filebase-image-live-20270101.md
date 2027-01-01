# Filebase画像の実機確認 2027-01-01

本人が試験用の画像とメタデータをFilebaseに送信し公開CIDのみを提供。認証値は利用・読取・保存なし。画像 QmQKaXH1WPCgxuqMxXqfPcgNpuvfTunxyvLrxXAFENWyY2、metadata QmU8AhYHZycADB8Qr7S8CpyougGvVLm31EQi3KgsK2j5j5。ipfs.ioとdweb.linkは429。FilebaseとPinataの公開ゲートウェイから一致する日本語本文、69-byte PNG (1x1)を取得。Filebase CORS origin * を確認。

修正：既存のipfs.ioが失敗したときFilebase、Pinataへ順に切替。メタデータと画像の両方。任意の外部HTTPSは勝手に別サイトへ転送しない。18テスト、typecheck、lint(警告3、エラー0)、静的ビルド合格。

実Polygon Amoy 80002 OceanV3 0xafe5c7d2075e3fe80bcd957f309db8e3b6ba2192、Bottle 0x863006BAF7c647B656789Ca6666689b625467B96、token 3。mint tx 0xfc08f1507f0a895c5a4fb2dea96f759bc527ee86fc2274cf1b0f993235845368、block 56980963、gas 297422、0.01933243 test POL。2つの公開RPCでtokenURI=ipfs://QmU8AhYHZycADB8Qr7S8CpyougGvVLm31EQi3KgsK2j5j5、発行者・Ocean所有を確認。実資産を使用していない。

未接続ゲストのChromeで、静的アプリをAmoyに向け、実際のRPCと公開IPFSの応答を使用。クラウドChrome直通はプロキシの証明書/通信エラー、システムCAでTLS検証する読み取り専用の開発用HTTPリレーを通し（TLS検証無効化なし、応答の偽装なし、実サービスへの送信や鍵なし）、実Amoy読み取り、ipfs.io 429→Filebase 200 (metadataとimage両方)、正確な架空日本語本文とPNGのdecode/naturalWidth=1を実際のUIで確認。ブラウザ直通のネットワークは未確認。

再現: frontendで NEXT_PUBLIC_ECHOES_NETWORK=amoy NEXT_PUBLIC_AMOY_OCEAN_V3_ADDRESS=0xafe5c7d2075e3fe80bcd957f309db8e3b6ba2192 NEXT_PUBLIC_AMOY_RPC_URL=https://polygon-amoy-bor-rpc.publicnode.com NEXT_PUBLIC_BASE_PATH=/Echoes_in_the_Tide npm run build -- --webpack ; PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=<chromium> node tests/image-browser-amoy.cjs [--verified-https-bridge]。walletなしの読取のみ。amoy-image-live.cjsの送信試験は既に実施済み、再送しない。
