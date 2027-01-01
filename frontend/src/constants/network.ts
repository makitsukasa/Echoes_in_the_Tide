import { polygon, polygonAmoy } from 'viem/chains';

// A preview must explicitly choose Amoy; unset remains the old production network.
const network = process.env.NEXT_PUBLIC_ECHOES_NETWORK || 'mainnet';
if (network !== 'mainnet' && network !== 'amoy') throw new Error('Invalid Echoes network');
export const IS_AMOY = network === 'amoy';
export const ECHOES_CHAIN = IS_AMOY ? polygonAmoy : polygon;
export const ECHOES_CHAIN_LABEL = IS_AMOY ? 'Polygon Amoy' : 'Polygon';
export const ECHOES_EXPLORER = IS_AMOY ? 'https://amoy.polygonscan.com' : 'https://polygonscan.com';

// Testnet uses the candidate by default. The approved production build can
// select exactly the same code path without changing chain/network guards.
export const USE_INLINE_IMAGE_METADATA = IS_AMOY || process.env.NEXT_PUBLIC_ECHOES_INLINE_IMAGE_METADATA === '1';
