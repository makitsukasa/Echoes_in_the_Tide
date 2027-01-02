# Integrated candidate: V4 generated bottles, R5 image path and settings

This review branch combines the V4 96-message catalogue and R5 checked
wallet send. The original production site and deployed V3 Amoy address
are not modified. V4 contract must be deployed explicitly; never change
the existing address in place.

## Build selection

- Testnet: NEXT_PUBLIC_ECHOES_NETWORK=amoy, NEXT_PUBLIC_AMOY_OCEAN_V4_ADDRESS
- Mainnet (after separate explicit deployment approval): set
  NEXT_PUBLIC_ECHOES_NETWORK=mainnet, NEXT_PUBLIC_OCEAN_V4_ADDRESS and
  NEXT_PUBLIC_ECHOES_INLINE_IMAGE_METADATA=1. No Amoy address or RPC is
  used by mainnet build. Existing V3/older selection stays compatible.
- Image bytes are Filebase/IPFS; caption + IPFS CID form inline JSON
  using the same text-only data URI format. Old external metadata still
  reads unchanged. Image upload does not require an additional metadata pin.
- One wallet send request with identical preflight parameters; no
  automatic retry after refusal. Normal wallet confirmation remains.
- Setting UX: initial registration saves and enables in one action;
  saved-but-locked has a single unlock button also available in the image
  form; enabled displays status and a separate optional settings change.

## Evidence

2027-01-02: single authorized disposable Filebase credential was used in
the actual R5 browser with a synthetic 128×80 PNG. Browser's direct
outbound HTTP failed in the cloud environment (ERR_EMPTY_RESPONSE);
a test-only HTTP relay preserved the actual app multipart request and
real Filebase response. HTTP 200 and public CID:
`QmVqM9MrHZDoTHgiQWBFMCoiK5ZnZVWJg1qjYDNwexd7xa`.
Real public IPFS response decoded to original PNG on anonymous browser
view with exact UTF-8 caption after actual local-chain receipt.
Token was deleted immediately following that test; no secret in this repo.

Public Amoy read-only estimate of the exact inline metadata for this
image succeeded: 428976 gas, 514771 gas cap, EIP-1559 fee estimate at
that time cap ~0.03198 test POL, and eth_call returned success. User's
previous failed send did not increment observed nonce. This does not
prove the real MetaMask send rejection is fixed: actual injected-wallet
provider needs separate verification on a test-only account as below.

## Acceptance before production

1. Local Solidity 15 tests, frontend 26 tests, TypeScript, V4 all 96
   onchain messages + exact preview/claim URI, real browser generated claim.
2. Real browser image form registration/reload/unlock, upload (public CID
   equivalent fixture after disposable token revoked), verify single
   preflight/send payload, actual local V4 mint, independent claim, owned
   text/PNG from actual public gateway, text-only mint with no upload.
3. Real MetaMask (new isolated account, no user wallet), local Anvil or
   funded Amoy testnet account. Distinguish local-network from public
   Amoy verification and never disable security settings. Public testnet
   send requires free test POL. Live MetaMask behaviour is not implied
   by a mocked-wallet browser test.
4. Obtain explicit user approval before V4 production deployment/signing,
   check chain 137, actual deployed code/version, address, gas estimates,
   data transition decision and production build with tested image path.
   No automatic migration of old bottles.

## Integrated regression result

All 26 frontend and 15 Solidity tests passed, TypeScript passed. Actual
local V4 browser generated preview/pickup/owned text passed. Actual local
V4 image browser test used the public CID above (upload fixture after
revocation): exact public PNG downloaded from a gateway, second account
claimed, ownerOf matched and owned text/image rendered. Text-only mint
needed no upload. Static mainnet candidate built with explicit fixture
V4 address 0x000000000000000000000000000000000000ee11 and candidate flag.
`tests/production-v4-browser-smoke.cjs` passed all four pages, generated
modal, error recovery, UTF-8, unauthenticated controls; zero Amoy HTTP
requests and no test-only diagnostic exposure. This fixture is not a
deployment address.

## Production build wiring

The review workflow reads only public GitHub repository variables
NEXT_PUBLIC_OCEAN_V4_ADDRESS and NEXT_PUBLIC_ECHOES_INLINE_IMAGE_METADATA.
If V4 address is configured, the latter must be 1; CI verifies Polygon
chain 137, Ocean version 4 and deployed code at the Ocean and Bottle
addresses before static build. Existing mainnet stays on original contract
if V4 address is unset. The review branch does not publish or change repo
variables; publication is still tied to an approved main change.

## Real official MetaMask extension isolation follow-up (2027-01-02)

Official extension v13.61.1 (not modified/no LavaMoat disabled) on an
independent Chrome for Testing profile, a newly generated disposable
wallet and loopback Anvil. The new import route succeeded using normal
keyboard input/tab in the recovery phrase UI. EIP-6963 detected the
genuine io.metamask provider, the DApp was focused/visible, and its
eth_requestAccounts request was pending. Browser target showed a
sidepanel.html; the extension's normal notification.html UI opened
the actual pending connection approval. Approving it returned exactly
the independent test wallet (case-insensitive comparison). Real
MetaMask connection thus succeeded.

- Local chain ID 80002 (not public Amoy): version4 and deployed local
  code verified, local balance 100 test POL equivalent. For candidate
  inline metadata and old IPFS metadata the same transaction object
  (from, to, data, value=0x0, gas=public estimate plus 20%; no explicit
  fees or nonce) was sent to read-only call, wallet estimate and the
  normal send method. Both read-only checks succeeded (wallet estimates
  383000 and 245042 respectively). Both send attempts were rejected
  without a visible confirmation/receipt. The first test runner did
  not capture error code; these are NOT a reproduction of the user's
  W-REVERT/-32603.
- Separately configured explicit local chain ID 31337: again actual
  official MetaMask connection and network addition passed. The
  candidate transaction public/wallet estimates were both 383000,
  capped at 459600. eth_sendTransaction rejected immediately (~15ms)
  with code 4100 (unauthorized), no confirmation, nonce latest/pending
  remained 0/0. Post-switch eth_accounts returned one account matching
  the test wallet case-insensitively. Exact address case and scoped
  authorization were not conclusively examined. This is a different
  error from the user's -32603; do not conflate them. No actual
  transaction receipt or broadcast was demonstrated.
- Ordinary UI did not clearly expose the local site's permission-edit
  route. The test runner did not expose a safe explicit permission
  re-request/case-sensitive check in the existing process. No state
  injection, security disablement, or additional unchecked send was
  attempted. Future isolated test should authorize after network
  selection using the normal wallet permissions UI and compare exact
  returned sending address, retaining safe error codes and nonce.

Public Amoy remains read-only tested only for the candidate image path.
No live V4 public contract was deployed, no actual current-MetaMask
transaction success verified, no user wallet or real funds used. The
test account and Chrome profile are disposable isolated artifacts.

## Pending broadcast storage regression (2027-01-02)

The hook previously ignored its in-memory broadcast hash if storage reads succeeded
but writes failed. The regression was reproduced offline through the actual hook
execute/receipt-timeout path (2 of 4 new tests failed, including a repriced hash).
Only unsaved broadcasts now take precedence over storage; successful storage
writes still follow cross-tab changes. A verified receipt clears the same-session
fallback. If persistence is unavailable, memory cannot survive a full reload;
check the wallet before retrying. The four new fake-wallet tests and all 31
frontend tests passed, TypeScript and lint passed (six existing image warnings).
No live wallet send or public-chain transaction was performed; this does not
explain or resolve the earlier MetaMask -32603 and does not lift the production hold.


## Pre-hash concurrent submission guard (2027-01-02)

Reproduced two wallet sends when a second independently mounted transaction
hook called execute while the first was awaiting the wallet's confirmation
(no hash yet). The original guard was per hook; navigation can remount a
form and discard that guard. Use one module-level active submission per
chain/contract/account, reflected by the existing loading UI, and the
browser's same-origin Web Locks API when available. A competing request is
rejected, not queued. Durable pending-hash storage is checked after acquiring
the lock. A declined or confirmed request releases the lock. No automatic
retry or additional wallet permissions are granted.

Actual hook regression tests (two instances, two independent VM documents
with a shared mock Web Locks/storage, release on rejection and success)
plus existing pending/diagnosis tests: 34/34 passed, types passed, lint
0 errors (six existing image warnings). Web Locks availability is limited
to supported secure contexts. The same-document guard works without Web
Locks; this does not guarantee pre-hash exclusion across tabs or browsers.
If storage itself cannot write, a full reload or different document may
not know the unresolved hash; no claim is made otherwise.

An additional independent MetaMask test was attempted with the official
Chrome for Testing 159 and official MetaMask release 13.61.1
(checksum matched vendor SHA256SUMS), a freshly generated disposable
wallet and local chain 31337. Local OceanV4 deployment succeeded; Chrome
could not start its isolated persistent profile because process singleton
AF_UNIX socket creation was denied (EPERM) by the current environment.
No wallet connection, signed send or image receipt occurred in this trial.
No live user wallet, credential or public network used. Do not treat this
as a reproduction or correction of the user's -32603. The next practical
step is a supported isolated extension environment with normal permissions,
re-authorize the test account after network selection, verify account and
chain, execute the same preflight/send request once and verify the actual
receipt/tokenURI. Public Amoy remains separate and requires independent
free test funds. Mainnet deployment and public image posting remain held.


## Genuine MetaMask local signed transaction success (2027-01-02 17:45–17:47 JST)

The cloud Chrome socket limitation was avoided by using a supported
separate Windows test environment, not by defeating the sandbox. A new
isolated Chrome for Testing 159.0.8154.112 profile loaded the official
MetaMask 13.61.1 release (vendor SHA256SUMS verified). A freshly generated
test-only wallet was imported via the ordinary onboarding UI and connected
to an isolated loopback Anvil chain 31337. No production or user browser
profile, user wallet, live RPC, Filebase credential or real funds were used.

After normal network addition and verification of the local chain, exact
V4 deployed bytecode, test account and local test balance, the DApp requested
`wallet_requestPermissions([{eth_accounts:{}}])` again and the normal
MetaMask connection confirmation was approved. The actual matching
account and transaction RPC were verified again. Two separate signed
image-metadata transactions then succeeded, each with the identical
preflight and send object (from, to, data, value, gas):

- Exact address representation returned by `eth_accounts`; local public
  and wallet estimate both 383,000 gas, cap 459,600. The real extension's
  normal confirmation UI appeared and was approved. Local receipt success,
  token 0 exact inline UTF-8 JSON tokenURI (including fixture public IPFS
  image reference), hash
  `0xdebcc7d49ea86aad38769124c3318126a051e36428a85974c921c272310e25c5`.
- Same account with the original checksummed address representation (which
  differed in letter case from `eth_accounts`); estimate both 394,200,
  cap 473,040; nonce 1 before send. Normal confirmation and actual local
  receipt succeeded, token 1 exact tokenURI, local hash
  `0xe6747991d59f411605216cd6f8b4adb27fb1ac459107adaf6206b083e1d1bf82`.
  The local fixture balance was replenished between tests solely using
  the verified loopback Anvil test RPC.

Thus the real current MetaMask signing/send path for the same candidate
image metadata is now verified on a local EVM, and changing checksum case
is not necessary once the permissions have been re-approved. This was a
provider-level DApp test, not a new full React browser/ImageUploader
acceptance or public Amoy trial. Previous actual React-level local EVM
image form/guest view/second-wallet claim verification remains separate.
The test was stopped, disposable profile deleted. No user action required.
The original user's Amoy RPC -32603 is still not reproduced or proven
fixed; a public Amoy image mint through real MetaMask and a new V4 public
contract are still unverified. Do not represent these local hashes as
Polygonscan transactions; mainnet remains on hold.


## Controlled permission comparison and narrow 4100 recovery (2027-01-02 17:52–17:53 JST)

Repeated in another completely new disposable MetaMask profile/account,
same test chain 31337 and V4 contract. Before re-approval, the ordinary
`wallet_getPermissions` response already listed permitted chain 0x7a69,
and `eth_accounts` matched the test sender. With the exact address
representation returned by the provider, both public and wallet
preflight/estimation succeeded (383,000; padded 459,600). Nonetheless
the actual `eth_sendTransaction` returned explicit 4100 in 15ms and
local nonce stayed latest/pending 0/0. Thus checking addresses and
reported permitted chains alone is insufficient in this observed case.

On the same account and chain, without changing the transaction
parameters, wallet, contract, balance or nonce, the ordinary
`wallet_requestPermissions` connection prompt was approved. The same
candidate request again estimated 383,000, reached the real confirmation
UI, was signed and broadcast, and local receipt/tokenURI for token 0
matched exactly:
`0xfc7bc3d590d58d760eebef3f3e7ab2bd851364b5353f10315be5cd992df15395`.
Both test profiles and local processes were stopped and removed. This
is a controlled demonstration of the local 4100 recovery, not a
demonstration of the user's separate Amoy -32603 failure.

The app now distinguishes a direct 4100 from the genuine MetaMask
provider's checked mint send from unrelated or local validation
errors. Only that case adds one explicit action to the existing error
toast: 接続を確認. Its user-invoked callback holds the same submission
lock, refuses a changed connector/account/chain or outstanding hash,
requests standard account permissions, and checks chain/account before
and after. It never retries sending. After success the user may choose
to submit again. Normal mint, other wallets, generic -32603, account
mismatch, receipt-unknown and declined permissions do not automatically
request new permissions or submit. No additional prompt on normal
connection, no additional permanent interface text.

Four new regression tests exercise the actual helper and hook: direct
4100-only recovery, chain/account changes and declined permissions,
explicit toast action then manual new send, stale action with a pending
hash, other wallets and -32603. All 38 frontend tests passed, TypeScript
passed, lint 0 errors/6 existing image warnings. Production-shaped
static Next build (fixture address, chain 137, inline candidate) exported
all pages with pre-existing optional connector dependency warnings; no
publication or live RPC send. The new toast action is tested at the
actual hook entrypoint with mock provider; its real browser rendering
was not re-exercised. The genuine extension confirmation, refusal and
successful local transaction were verified independently as detailed
above. Public Amoy image mint and user -32603 remain unverified.


## Actual browser UI recovery acceptance (2027-01-02)

The previously untested real rendering of the new toast action was
then exercised using the actual branch's Next static app in a separate
Windows Chrome for Testing profile (no real wallet extension in this
UI test; see the actual MetaMask transaction trials above separately).
Generated static ZIP transferred with verified SHA-256
bdb065051ebd6a3487aee00a84ce33d7fc76cbd4b47750da054c5fcc0928a004
(823,233 bytes). Local Anvil with chain ID 80002, **loopback only**,
deployed V4 at deterministic fixture address. Injected test provider
and Filebase HTTP/multipart fixture were synthetic; all nonlocal
network requests were blocked or fulfilled with fixtures.

Actual UI clicks confirmed: image form and caption; first mint only
one send returns 4100 and renders the action, no automatic permission
request. Click action, simulate permission rejection, no extra send;
click send intentionally again, receive 4100; click action, simulate
permission approval; no additional send, image upload count stays one,
caption remains intact. Click send manually, exactly one successful
local EVM transaction, actual token 0 inline UTF-8 message/image URI
matched. Zero JavaScript page errors. Full UI passed twice, including the portable test saved below after
replacing timing assumptions with explicit send-event waits.

Replay (never use a real network or production fixture):
```sh
# from frontend, with compiled contracts/out and available Anvil + Playwright
NEXT_PUBLIC_ECHOES_NETWORK=amoy \
NEXT_PUBLIC_AMOY_OCEAN_V4_ADDRESS=0xc5806EA76348d369460284F39E7b65027e6052Ba \
NEXT_PUBLIC_AMOY_RPC_URL=http://127.0.0.1:55247 \
NEXT_PUBLIC_BASE_PATH=/Echoes_in_the_Tide npm run build -- --webpack
node tests/metamask-recovery-browser-local.cjs
```
Set ANVIL_BIN and PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH when not on PATH;
optional ECHOES_RECOVERY_TEST_ROOT and ECHOES_RECOVERY_SITE_ROOT select
a disposable profile workspace and built static site, and
ECHOES_RECOVERY_OCEAN_ARTIFACT/BOTTLE_ARTIFACT override the compiled
contract fixture paths. Port availability is checked before starting
the local chain, exact deterministic address checked after deployment.
All browser and chain processes were shut down and the disposable
test profile removed. This supplements the real MetaMask **local**
permission comparison, not a real public Amoy test. Mainnet remains
on hold pending independent public testnet verification.
