import { create } from 'zustand';
import { BottleData, Bottle } from '../types/BottleType';
import { fetchDriftingBottles, fetchUserClaimedBottles } from '../utils/subgraph';
import { hiddenBottleIds } from '../utils/hiddenBottles';
import type { BottleContinuation } from '../utils/chainBottles';

interface BottleStore {
  bottles: BottleData[];
  userBottles: Bottle[];
  oceanLoading: boolean;
  userLoading: boolean;
  userMoreLoading: boolean;
  userContinuation: BottleContinuation | null;
  oceanError: Error | null;
  userError: Error | null;
  oceanWarning: string | null;
  userWarning: string | null;
  userAddress: string | null;
  oceanViewer: string | null;
  fetchBottles: (viewer?: string, preferredId?: string) => Promise<void>;
  fetchUserBottles: (address?: string) => Promise<void>;
  fetchMoreUserBottles: () => Promise<void>;
}

let oceanRequest = 0;
let userRequest = 0;
export const useBottleStore = create<BottleStore>()((set, get) => ({
  bottles: [], userBottles: [],
  oceanLoading: true, userLoading: false, userMoreLoading: false, userContinuation: null,
  oceanError: null, userError: null,
  oceanWarning: null, userWarning: null, userAddress: null, oceanViewer: null,
  fetchBottles: async (viewer, preferredId) => {
    const request = ++oceanRequest;
    set({ bottles: [], oceanViewer: viewer?.toLowerCase() ?? null, oceanLoading: true, oceanError: null, oceanWarning: null });
    try {
      const { bottles, warning } = await fetchDriftingBottles(viewer, preferredId, hiddenBottleIds());
      if (request === oceanRequest) set({ bottles, oceanWarning: warning, oceanLoading: false });
    } catch {
      if (request === oceanRequest) set({ oceanError: new Error('海の状態を取得できません。通信状況を確認し、読み込み直してください。'), oceanLoading: false });
    }
  },
  fetchUserBottles: async address => {
    const request = ++userRequest;
    set({ userBottles: [], userAddress: address?.toLowerCase() ?? null, userLoading: !!address, userMoreLoading: false, userContinuation: null, userError: null, userWarning: null });
    if (!address) return;
    try {
      const { bottles, warning, continuation } = await fetchUserClaimedBottles(address);
      if (request === userRequest) set({ userBottles: bottles, userWarning: warning, userContinuation: continuation ?? null, userLoading: false });
    } catch {
      if (request === userRequest) set({ userError: new Error('所有する小瓶を取得できません。読み込み直してください。'), userLoading: false });
    }
  },
  fetchMoreUserBottles: async () => {
    const { userAddress, userContinuation, userLoading, userMoreLoading } = get();
    if (!userAddress || !userContinuation || userLoading || userMoreLoading) return;
    const request = userRequest;
    set({ userMoreLoading: true });
    try {
      const { bottles, warning, continuation } = await fetchUserClaimedBottles(userAddress, userContinuation);
      if (request !== userRequest) return;
      const merged = new Map(get().userBottles.map(b => [b.id, b]));
      for (const bottle of bottles) merged.set(bottle.id, bottle);
      const sorted = [...merged.values()].sort((a,b) => (b.claimedAt ?? 0) - (a.claimedAt ?? 0));
      set({ userBottles: sorted, userWarning: warning, userContinuation: continuation ?? null, userMoreLoading: false });
    } catch {
      if (request === userRequest) set({ userWarning: '続きの取得に失敗しました。最初から読み込み直すと最新の所有状態になります。', userMoreLoading: false });
    }
  },
}));
