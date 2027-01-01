import { useAccount, useConnect, useDisconnect, useSwitchChain } from 'wagmi';
import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import dynamic from 'next/dynamic';
import { ECHOES_CHAIN, ECHOES_CHAIN_LABEL } from '../../constants/network';
import { wagmiConfig } from '../../utils/wagmi';

function WalletConnectButtonInner() {
  const [mounted, setMounted] = useState(false);
  const { address, isConnected, status, connector, chainId: accountChainId } = useAccount();
  const { connect, connectors, error: connectError } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();

  // ハイドレーション不一致を避けるためのマウント判定。
  // このコンポーネントは dynamic(..., { ssr: false }) で包まれているので
  // 理屈上は冗長だが、ウォレット接続まわりの初回描画に影響するため据え置く。
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  useEffect(() => {
    if (connectError) {
      console.error('接続エラー:', connectError);
    }
  }, [connectError]);

  // 接続後にチェーンが違う場合は自動で Polygon に切り替える
  useEffect(() => {
    if (!isConnected || !accountChainId || accountChainId === ECHOES_CHAIN.id || status !== 'connected') return;
    switchChain({ chainId: ECHOES_CHAIN.id });
  }, [isConnected, accountChainId, status, switchChain]);

  // WalletConnect セッションの namespace に polygon が含まれているか確認
  useEffect(() => {
    if (!isConnected || connector?.id !== 'walletConnect') return;

    const wcConnector = wagmiConfig.connectors.find(c => c.id === 'walletConnect');
    if (!wcConnector || typeof (wcConnector as { getProvider?: unknown }).getProvider !== 'function') return;
    (wcConnector as { getProvider: () => Promise<unknown> }).getProvider().then((provider: unknown) => {
      const p = provider as { session?: { namespaces?: { eip155?: { chains?: string[] } } } };
      const sessionChains = p?.session?.namespaces?.eip155?.chains ?? [];
      if (!sessionChains.includes(`eip155:${ECHOES_CHAIN.id}`)) {
        disconnect();
        toast.error(`セッションに ${ECHOES_CHAIN_LABEL} が含まれていません。${ECHOES_CHAIN_LABEL} をアクティブにして再接続してください`);
      }
    }).catch(console.error);
  }, [isConnected, connector, disconnect]);

  if (!mounted) return null;

  const isConnecting = status === 'connecting';
  const isWrongChain = isConnected && accountChainId !== ECHOES_CHAIN.id;
  const isWalletConnect = connector?.id === 'walletConnect';

  const metaMask = connectors.find(c => c.type === 'injected' && c.name === 'MetaMask');
  const walletConnect = connectors.find(c => c.id === 'walletConnect');

  if (isConnected && address) {
    if (isWrongChain) {
      return (
        <div className="flex gap-2 items-center">
          <button
            onClick={() => {
              switchChain(
                { chainId: ECHOES_CHAIN.id },
                {
                  onSuccess: () => {
                    toast.success(`${ECHOES_CHAIN_LABEL} に切り替えました`);
                  },
                  onError: () => {
                    if (isWalletConnect) {
                      toast.error(`切り替えに失敗しました。切断して ${ECHOES_CHAIN_LABEL} をアクティブにしてから再接続してください`);
                    } else {
                      toast.error(`${ECHOES_CHAIN_LABEL} への切り替えに失敗しました。ウォレット側で切り替えてください`);
                    }
                  },
                }
              );
            }}
            className="bg-yellow-500 text-white px-4 py-2 rounded hover:bg-yellow-600"
          >
            {ECHOES_CHAIN_LABEL}に切り替える
          </button>
          <button
            onClick={() => disconnect()}
            className="bg-red-500 text-white px-4 py-2 rounded hover:bg-red-600"
          >
            切断
          </button>
        </div>
      );
    }

    return (
      <button
        onClick={() => disconnect()}
        className="bg-red-500 text-white px-4 py-2 rounded hover:bg-red-600"
      >
        切断: {address.slice(0, 6)}...{address.slice(-4)}
      </button>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        {metaMask && (
          <button
            onClick={() => connect({ connector: metaMask })}
            disabled={isConnecting}
            className="bg-orange-500 text-white px-4 py-2 rounded hover:bg-orange-600 disabled:opacity-50"
          >
            {isConnecting ? '接続中...' : 'MetaMaskで接続'}
          </button>
        )}
        {walletConnect && (
          <button
            onClick={() => connect({ connector: walletConnect })}
            disabled={isConnecting}
            className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600 disabled:opacity-50"
          >
            {isConnecting ? '接続中...' : 'WalletConnectで接続'}
          </button>
        )}
      </div>
      {walletConnect && (
        <p className="text-xs text-gray-500">
          WalletConnect: QRコードを読む前に {ECHOES_CHAIN_LABEL} をアクティブにしてください
        </p>
      )}
    </div>
  );
}

const WalletConnectButton = dynamic(() => Promise.resolve(WalletConnectButtonInner), {
  ssr: false,
});

export default WalletConnectButton;
