import { useOceanTransaction } from './useOceanTransaction';

export const useClaimBottle = () => {
  const { execute, isLoading, uncertainHash } = useOceanTransaction();
  return { claimBottle: (id: string) => execute({ type: 'claim', id }), isLoading, uncertainHash };
};
