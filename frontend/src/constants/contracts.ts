import { IS_AMOY } from './network';

// The existing public contract remains the default. A V2 build requires an
// explicit, reviewed address; no automatic replacement or on-chain migration.
export const LEGACY_OCEAN_CONTRACT_ADDRESS = '0x8A8fBCf8134fc217314e251700636d09855c5700';
const configuredV4 = (IS_AMOY ? process.env.NEXT_PUBLIC_AMOY_OCEAN_V4_ADDRESS : process.env.NEXT_PUBLIC_OCEAN_V4_ADDRESS)?.trim();
const configuredV3 = (IS_AMOY ? process.env.NEXT_PUBLIC_AMOY_OCEAN_V3_ADDRESS : process.env.NEXT_PUBLIC_OCEAN_V3_ADDRESS)?.trim();
const configuredV2 = (IS_AMOY
  ? process.env.NEXT_PUBLIC_AMOY_OCEAN_V2_ADDRESS
  : process.env.NEXT_PUBLIC_OCEAN_V2_ADDRESS)?.trim();
if ([configuredV2,configuredV3,configuredV4].filter(Boolean).length > 1) throw new Error("Configure only one Ocean address");
const configured = configuredV4 || configuredV3 || configuredV2;
// There is no legacy Ocean on Amoy. Never fall through to a production address.
if (IS_AMOY && !configured) throw new Error('Amoy requires its own Ocean V2/V3/V4 address');
if (IS_AMOY && configured?.toLowerCase() === LEGACY_OCEAN_CONTRACT_ADDRESS.toLowerCase()) throw new Error('Legacy mainnet address is not an Amoy contract');
if (configured && (!/^0x[0-9a-fA-F]{40}$/.test(configured) || /^0x0{40}$/i.test(configured))) throw new Error('Invalid Ocean address');
export const OCEAN_CONTRACT_VERSION = configuredV4 ? 4 : configuredV3 ? 3 : configuredV2 ? 2 : 1;
export const OCEAN_CONTRACT_ADDRESS = configured || LEGACY_OCEAN_CONTRACT_ADDRESS;

export const OCEAN_ABI = [
  { "type": "error", "name": "RealBottleAvailable", "inputs": [] },
  { "type": "function", "name": "claimGenerated", "inputs": [{"name":"seed","type":"uint256"}], "outputs": [], "stateMutability": "nonpayable" },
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
