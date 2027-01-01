// These are public, read-only gateways. No storage keys are needed by readers.
// Only known IPFS URLs are retried; arbitrary HTTPS resources remain as supplied.
const GATEWAYS = ['https://ipfs.io/ipfs/', 'https://ipfs.filebase.io/ipfs/', 'https://gateway.pinata.cloud/ipfs/'];

export function gatewayCandidates(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  const prefix = ['ipfs://', ...GATEWAYS].find(p => value.startsWith(p));
  if (prefix) {
    const path = value.slice(prefix.length).replace(/^ipfs\//, '');
    if (!path || path.startsWith('/') || path.includes('\\') || path.split('/').some(s => s === '..' || s === '.')) return [];
    return GATEWAYS.map(g => g + path);
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? [value] : [];
  } catch { return []; }
}
