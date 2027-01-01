import "@/styles/globals.css";
import type { AppProps } from "next/app";
import { Toaster } from 'sonner';
import { WagmiProvider, useAccount } from 'wagmi';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { wagmiConfig } from '../utils/wagmi';
import { IS_AMOY } from '../constants/network';
import { useEffect, useState } from 'react';
import { useEncryptedFilebaseStore } from '../utils/encryption';

function WalletSession() {
  const { address, isConnected } = useAccount();
  const setWallet = useEncryptedFilebaseStore(state => state.setWallet);
  useEffect(() => { setWallet(isConnected ? address : undefined); }, [address, isConnected, setWallet]);
  useEffect(() => {
    // Retire the old duplicate plaintext persistent store without reading its value.
    try { localStorage.removeItem('bottle-store'); } catch { /* storage disabled */ }
  }, []);
  return null;
}

export default function App({ Component, pageProps }: AppProps) {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <WalletSession />
        {IS_AMOY && <div className="bg-amber-100 text-amber-900 text-center text-sm py-2" role="status">テストネット（Polygon Amoy）・テスト用POLのみ。本番の小瓶とは別です。</div>}
        <Component {...pageProps} />
        <Toaster position="top-right" />
      </QueryClientProvider>
    </WagmiProvider>
  );
}
