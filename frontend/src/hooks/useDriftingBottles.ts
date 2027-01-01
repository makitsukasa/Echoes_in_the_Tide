import { useEffect, useState, useCallback } from 'react';
import { useAccount } from 'wagmi';
import { ECHOES_CHAIN } from '../constants/network';
import { useBottleStore } from '../stores/useBottleStore';
import { BottleData } from '../types/BottleType';
import { useClaimBottle } from './useClaimBottle';

export const useDriftingBottles = () => {
  const { bottles, oceanLoading, oceanError, oceanWarning, oceanViewer, fetchBottles } = useBottleStore();
  const [selection, setSelection] = useState<{ id: string; viewer: string | null } | null>(null);
  const { claimBottle, claimGenerated, isLoading: isClaiming, uncertainHash } = useClaimBottle();
  const { address: myAddress, isConnected, chainId } = useAccount();
  useEffect(() => {
    void fetchBottles(myAddress);
  }, [fetchBottles, myAddress]);

  const reload = useCallback(() => {
    setSelection(null);
    void fetchBottles(myAddress);
  }, [fetchBottles, myAddress]);

  const handleClaim = async (bottle: BottleData) => {
    try {
      await claimBottle(bottle.id);
      setSelection(null);
    } catch {
      // Error shown by the hook, including uncertain receipt status.
    } finally {
      void fetchBottles(useBottleStore.getState().oceanViewer ?? undefined);
    }
  };

  const handleGeneratedClaim = async (seed: number) => {
    try { await claimGenerated(seed); return true; }
    catch { return false; }
    finally { void fetchBottles(useBottleStore.getState().oceanViewer ?? undefined); }
  };

  // During an account change never make the previous user's selection actionable.
  const viewer = myAddress?.toLowerCase() ?? null;
  const current = oceanViewer === viewer;
  const selectedBottle = current && selection?.viewer === viewer ? bottles.find(b => b.id === selection.id) ?? null : null;
  const setSelectedBottle = (b: BottleData | null) => setSelection(b ? { id: b.id, viewer } : null);
  return {
    bottles: current ? bottles : [], isLoading: !current || oceanLoading,
    isConnected, isWrongChain: isConnected && chainId !== ECHOES_CHAIN.id, isClaiming, uncertainHash,
    error: oceanError, warning: oceanWarning,
    selectedBottle: current ? selectedBottle : null, setSelectedBottle, handleClaim, handleGeneratedClaim, viewer, reload,
  };
};
