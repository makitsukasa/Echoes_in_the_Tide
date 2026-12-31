import { create } from 'zustand';
import { BottleData, Bottle } from '../types/BottleType';
import { fetchDriftingBottles, fetchUserClaimedBottles } from '../utils/subgraph';

interface BottleStore {
  bottles: BottleData[];
  userBottles: Bottle[];
  oceanLoading: boolean;
  userLoading: boolean;
  oceanError: Error | null;
  userError: Error | null;
  oceanWarning: string | null;
  userWarning: string | null;
  userAddress: string | null;
  oceanViewer: string | null;
  fetchBottles: (viewer?: string) => Promise<void>;
  fetchUserBottles: (address?: string) => Promise<void>;
}

let oceanRequest = 0;
let userRequest = 0;
export const useBottleStore = create<BottleStore>()(set => ({
  bottles: [], userBottles: [],
  oceanLoading: true, userLoading: false,
  oceanError: null, userError: null,
  oceanWarning: null, userWarning: null, userAddress: null, oceanViewer: null,
  fetchBottles: async viewer => {
    const request = ++oceanRequest;
    set({ bottles: [], oceanViewer: viewer?.toLowerCase() ?? null, oceanLoading: true, oceanError: null, oceanWarning: null });
    try {
      const { bottles, warning } = await fetchDriftingBottles(viewer);
      if (request === oceanRequest) set({ bottles, oceanWarning: warning, oceanLoading: false });
    } catch {
      if (request === oceanRequest) set({ oceanError: new Error('海の状態を取得できません。通信状況を確認し、読み込み直してください。'), oceanLoading: false });
    }
  },
  fetchUserBottles: async address => {
    const request = ++userRequest;
    set({ userBottles: [], userAddress: address?.toLowerCase() ?? null, userLoading: !!address, userError: null, userWarning: null });
    if (!address) return;
    try {
      const { bottles, warning } = await fetchUserClaimedBottles(address);
      if (request === userRequest) set({ userBottles: bottles, userWarning: warning, userLoading: false });
    } catch {
      if (request === userRequest) set({ userError: new Error('所有する小瓶を取得できません。読み込み直してください。'), userLoading: false });
    }
  },
}));
