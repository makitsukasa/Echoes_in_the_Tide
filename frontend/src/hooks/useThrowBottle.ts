import { useOceanTransaction } from './useOceanTransaction';

export const useThrowBottle = () => {
  const { execute, isLoading, uncertainHash } = useOceanTransaction();
  return { throwBottle: (uri: string) => execute({ type: 'mint', uri }), isLoading, uncertainHash };
};
