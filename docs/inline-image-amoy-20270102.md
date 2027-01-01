# R5 candidate: Amoy image mint without external metadata storage

The reported R4 error W-REVERT / RPC -32603 follows successful public RPC
gas estimation and connected wallet eth_call. Latest and pending sender
nonce still 70, so no additional transaction was observed. MetaMask's own
send stage cannot be reproduced without the actual wallet; do not infer
an on-chain rejection or turn off its security features.

The known existing IPFS example URI passed publicnode read-only estimate
284843 gas and eth_call with explicit gas cap 341811 and current EIP1559
fees, approx upper bound 0.04649 test POL. Inline UTF-8 JSON with an IPFS
image CID and short test caption passed estimate 404873, cap 485847,
upper bound 0.06608 test POL. Inline text sample 356764 gas/cap 428116.
Actual user's text-only transaction (nonce69) succeeded with 368681 gas
used. Another endpoint dRPC was not responsive during this check. No
transaction was sent for these tests.

Amoy candidate uses existing successful data-URI metadata format for both
text and image, keeping the image bytes in Filebase/IPFS and the image
CID in inline JSON. Only one upload; no second metadata pin. Older
ipfs:// metadata remains readable. Gas rises depending on caption/URI
length; wallet retains final user-controlled fee approval.

Amoy submission now uses the same JSON-RPC request object for eth_call,
eth_estimateGas and a single conventional eth_sendTransaction via
connected wallet. Recheck chain and account immediately before sending.
Fees/nonce are left to wallet as before. No alternate sending method,
automatic retries or security settings changes. A genuinely unsupported
read-only method can still proceed to the wallet; deterministic revert stops.
Default mainnet code continues original metadata pin and wagmi send path.
Build with NEXT_PUBLIC_ECHOES_INLINE_IMAGE_METADATA=1 to select exactly
the same candidate metadata and wallet-send route on chain 137 after review.
Network and contract address guards remain independent.

Saved Filebase settings remain encrypted in localStorage. After refresh,
decrypted key stays absent as designed; image form "画像投稿を有効にする"
opens the existing settings by wallet message signature (no gas or tx).
No key re-entry is required. User can select image immediately afterward.

Local browser + Anvil + synthetic Filebase/IPFS verify the candidate;
actual MetaMask send behavior still requires one user-approved test.
Do not describe this as confirmed live repair; live production unchanged.
