import { useEffect, useState, useCallback, useRef } from 'react';
import { useAccount } from 'wagmi';
import { ECHOES_CHAIN } from '../constants/network';
import { useBottleStore } from '../stores/useBottleStore';
import { confirmV1PickupCreator } from '../utils/chainBottles';
import { toast } from 'sonner';
import { BottleData } from '../types/BottleType';
import { useClaimBottle } from './useClaimBottle';

export const useDriftingBottles = () => {
  const { bottles, oceanLoading, oceanError, oceanWarning, oceanViewer, fetchBottles } = useBottleStore();
  const [selection, setSelection] = useState<{ id: string; viewer: string | null; bottle: BottleData } | null>(null);
  const { claimBottle, claimGenerated, isLoading: isClaiming, uncertainHash } = useClaimBottle();
  const { address: myAddress, isConnected, chainId } = useAccount();
  const selectionRef = useRef(selection);
  useEffect(() => { selectionRef.current=selection; }, [selection]);
  useEffect(() => {
    const previous=selectionRef.current;
    const next=myAddress?.toLowerCase()??null;
    const preferred=previous&&previous.viewer===null&&next ? previous.id : undefined;
    void fetchBottles(myAddress,preferred).then(()=>{
      if(useBottleStore.getState().oceanViewer!==next)return;
      if(preferred){const match=useBottleStore.getState().bottles.find(x=>x.id===preferred);
        setSelection(old=>old?.viewer===null&&old.id===preferred&&match?{id:preferred,viewer:next,bottle:match}:old?.viewer===null?null:old);
      }else if(previous?.viewer!==next) setSelection(old=>old?.viewer!==next?null:old);
    });
  }, [fetchBottles, myAddress]);

  const reload = useCallback(() => {
    setSelection(null);
    void fetchBottles(myAddress);
  }, [fetchBottles, myAddress]);

  const handleClaim = async (bottle: BottleData) => {
    if(bottle.claimable===false)return;
    try {
      if(!myAddress||!await confirmV1PickupCreator(bottle.id,myAddress)){toast.error('この小瓶の送り主を確認できません');return;}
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
  const guestTransition=!!viewer&&selection?.viewer===null;
  const selectedBottle = current && (selection?.viewer===viewer||guestTransition) ? bottles.find(b => b.id === selection?.id) ?? (guestTransition&&oceanLoading?{...selection!.bottle,claimable:false}:null) : guestTransition?{...selection!.bottle,claimable:false}:null;
  const setSelectedBottle = (b: BottleData | null) => setSelection(b ? { id: b.id, viewer,bottle:b } : null);
  return {
    bottles: current ? bottles : [], isLoading: !current || oceanLoading,
    isConnected, isWrongChain: isConnected && chainId !== ECHOES_CHAIN.id, isClaiming, uncertainHash,
    error: oceanError, warning: oceanWarning,
    selectedBottle, setSelectedBottle, handleClaim, handleGeneratedClaim, viewer, reload,
  };
};
