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
