# Amoy wallet RPC differential check (R4)

R3's W-REVERT occurs **after** successful public-RPC gas estimation and before
a transaction hash exists. On 2027-01-02 the reported public account's latest
and pending nonce matched (70), after a successful text-only mint at nonce 69.
Public-RPC estimate using the same sender and a known on-chain IPFS metadata
URI also succeeded. The rejected image attempt was not observed on chain.
This does not prove the cause of the wallet refusal.

R4 adds a testnet-only Settings button that compares public estimate and the
connected wallet's own read-only RPC using identical sender, contract, calldata,
gas limit, value and chain. No IPFS write, signature, transaction or key is
required. Send path also checks the exact user URI through the wallet's RPC
before requesting signature; explicit unsupported method can fall back to
existing send flow, confirmed failures stop. Diagnostics expose only fixed
labels, bounded numeric RPC codes and first four revert-data bytes. No raw
messages, calldata, URLs, text contents, secrets or account information are
included.

- P-CALL-REVERT / P-EST-REVERT: wallet RPC disagrees with public RPC; check
  Amoy chain 80002 and wallet RPC configuration before another send.
- W-REVERT: both preflight calls passed, but wallet send procedure refused;
  the code and revert selector may help narrow whether the wallet or its
  provider is rejecting. Do not assume an on-chain revert or retry blindly.
- Known metadata URI is test-only; Settings success does not guarantee a
  particular new URI or MetaMask's own additional simulator will succeed.

The release remains Amoy-only, initial V3 contract unchanged. No mainnet
deployment, no live transaction, and no new Filebase upload were made.
