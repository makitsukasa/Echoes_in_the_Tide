import { useEffect, useState } from 'react';
import { useBottleStore } from '../stores/useBottleStore';
import { useAccount } from 'wagmi';
import { Bottle } from '../types/BottleType';

export const useMyBottles = () => {
  const { userBottles, userAddress, userLoading, userError, userWarning, fetchUserBottles } = useBottleStore();
  const { isConnected, address } = useAccount();
  const [selection, setSelection] = useState<{ id: string; viewer: string } | null>(null);
  useEffect(() => {
    void fetchUserBottles(isConnected ? address : undefined);
  }, [isConnected, address, fetchUserBottles]);
  const current = isConnected && address?.toLowerCase() === userAddress;
  const selectedBottle = current && selection?.viewer === address?.toLowerCase() ? userBottles.find(b => b.id === selection?.id) ?? null : null;
  const setSelectedBottle = (b: Bottle | null) => setSelection(b && address ? { id: b.id, viewer: address.toLowerCase() } : null);
  return {
    isConnected, isLoading: isConnected && (!current || userLoading), error: current ? userError : null,
    warning: current ? userWarning : null, bottles: current ? userBottles : [],
    selectedBottle: current ? selectedBottle : null, setSelectedBottle,
    reload: () => { setSelectedBottle(null); void fetchUserBottles(isConnected ? address : undefined); },
  };
};
