import type { WalletClient, Account, Hex } from 'viem';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface FilebaseConfig { apiKey: string }
export interface EncryptedConfig {
  version: 2;
  address: string;
  iv: string;
  ciphertext: string;
}
interface SessionConfig extends FilebaseConfig { address: string }

const bytes = (value: string) => Uint8Array.from(atob(value), ch => ch.charCodeAt(0));
const base64 = (value: ArrayBuffer | Uint8Array) => {
  const array = value instanceof Uint8Array ? value : new Uint8Array(value);
  return btoa(String.fromCharCode(...array));
};
export const signingMessage = (address: string) =>
  'Echoes in the Tide: unlock private Filebase settings (v2). This is not a transaction. Do not share this signature. Wallet: ' + address.toLowerCase();

async function deriveKey(signature: Hex) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(signature.toLowerCase()));
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptConfig(config: FilebaseConfig, address: string, signature: Hex): Promise<EncryptedConfig> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(address.toLowerCase()) }, await deriveKey(signature), new TextEncoder().encode(JSON.stringify(config)));
  return { version: 2, address: address.toLowerCase(), iv: base64(iv), ciphertext: base64(cipher) };
}

export async function decryptConfig(record: EncryptedConfig, address: string, signature: Hex): Promise<FilebaseConfig> {
  if (record.version !== 2 || record.address !== address.toLowerCase()) throw new Error('wallet mismatch');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(record.iv), additionalData: new TextEncoder().encode(address.toLowerCase()) }, await deriveKey(signature), bytes(record.ciphertext));
  const config: unknown = JSON.parse(new TextDecoder().decode(plain));
  if (!config || typeof config !== 'object' || !('apiKey' in config) || typeof config.apiKey !== 'string' || !config.apiKey.trim()) throw new Error('invalid config');
  return { apiKey: config.apiKey };
}

interface ConfigStore {
  encryptedData: EncryptedConfig | null;
  session: SessionConfig | null;
  activeAddress: string | null;
  setWallet: (address?: string) => void;
  unlock: (walletClient: WalletClient, account: Account) => Promise<void>;
  save: (config: FilebaseConfig, walletClient: WalletClient, account: Account) => Promise<void>;
  clear: () => void;
}
let generation = 0;
export const useEncryptedFilebaseStore = create<ConfigStore>()(persist((set, get) => ({
  encryptedData: null, session: null, activeAddress: null,
  setWallet: address => {
    const normalized = address?.toLowerCase() ?? null;
    if (get().activeAddress !== normalized) {
      generation++;
      set({ activeAddress: normalized, session: null });
    }
  },
  unlock: async (walletClient, account) => {
    const address = account.address.toLowerCase();
    const record = get().encryptedData;
    if (!record || record.address !== address || get().activeAddress !== address) throw new Error('wallet mismatch');
    const request = ++generation;
    const signature = await walletClient.signMessage({ account, message: signingMessage(address) });
    const config = await decryptConfig(record, address, signature);
    if (request !== generation || get().activeAddress !== address) throw new Error('account changed');
    set({ session: { ...config, address } });
  },
  save: async (config, walletClient, account) => {
    const address = account.address.toLowerCase();
    if (get().activeAddress !== address) throw new Error('wallet mismatch');
    const request = ++generation;
    const signature = await walletClient.signMessage({ account, message: signingMessage(address) });
    const encryptedData = await encryptConfig(config, address, signature);
    if (request !== generation || get().activeAddress !== address) throw new Error('account changed');
    set({ encryptedData, session: { ...config, address } });
  },
  clear: () => {
    generation++;
    set({ encryptedData: null, session: null });
  },
}), {
  name: 'encrypted-filebase-storage', version: 2,
  storage: createJSONStorage(() => localStorage),
  // The old format persisted plaintext and a decrypting signature. Never migrate
  // either into the new format; require a fresh, ideally rotated Filebase key.
  migrate: () => ({ encryptedData: null }),
  partialize: state => ({ encryptedData: state.encryptedData }),
}));

export function useFilebaseConfig(address?: string): FilebaseConfig | null {
  const session = useEncryptedFilebaseStore(state => state.session);
  return session && session.address === address?.toLowerCase() ? session : null;
}
