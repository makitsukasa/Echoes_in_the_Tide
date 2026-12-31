// The existing public contract remains the default. A V2 build requires an
// explicit, reviewed address; no automatic replacement or on-chain migration.
export const LEGACY_OCEAN_CONTRACT_ADDRESS = '0x8A8fBCf8134fc217314e251700636d09855c5700';
const configuredV2 = process.env.NEXT_PUBLIC_OCEAN_V2_ADDRESS?.trim();
if (configuredV2 && (!/^0x[0-9a-fA-F]{40}$/.test(configuredV2) || /^0x0{40}$/i.test(configuredV2))) throw new Error('Invalid Ocean V2 address');
export const OCEAN_CONTRACT_VERSION = configuredV2 ? 2 : 1;
export const OCEAN_CONTRACT_ADDRESS = configuredV2 || LEGACY_OCEAN_CONTRACT_ADDRESS;

export const OCEAN_ABI = [
  { "type": "error", "name": "OwnBottle", "inputs": [] },
  { "type": "error", "name": "NotDrifting", "inputs": [] },
  {
    "inputs": [
      {
        "internalType": "string",
        "name": "uri",
        "type": "string"
      }
    ],
    "name": "mintAndAssign",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "tokenId",
        "type": "uint256"
      }
    ],
    "name": "claim",
    "outputs": [],
    "stateMutability": "payable",
    "type": "function"
  }
] as const;
