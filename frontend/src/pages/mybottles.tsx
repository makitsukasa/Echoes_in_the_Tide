import dynamic from 'next/dynamic';
import Navbar from '../components/common/Navbar';
import BottleModal from '../components/common/BottleModal';
import { useMyBottles } from '../hooks/useMyBottles';
import { IS_AMOY } from '../constants/network';
import { OCEAN_CONTRACT_VERSION } from '../constants/contracts';

const BottleList = dynamic(
  () => import('../components/mybottles/BottleList').then(m => ({ default: m.BottleList })),
  { ssr: false }
);

export default function MyBottles() {
  const base = process.env.NEXT_PUBLIC_BASE_PATH || '';
  const archive = !IS_AMOY && process.env.NEXT_PUBLIC_ECHOES_LEGACY_ARCHIVE === '1';
  const hasLegacy = !IS_AMOY && OCEAN_CONTRACT_VERSION === 4 && process.env.NEXT_PUBLIC_ECHOES_LEGACY_INCLUDED === '1';
  const peerHref = archive ? base.replace(/\/legacy$/, '') + '/mybottles' : base + '/legacy/mybottles';
  const {
    isConnected,
    isLoading,
    error, warning, reload, remaining, isLoadingMore, loadMore,
    bottles,
    selectedBottle,
    setSelectedBottle,
  } = useMyBottles();

  return (
    <div className="min-h-screen bg-gray-100">
      <Navbar />
      <main className="container mx-auto px-4 py-8">
        <h1 className="text-3xl font-bold mb-8 text-center">拾った小瓶</h1>
        {(archive || hasLegacy) && <div className="text-right mb-3"><a href={peerHref} className="text-sm underline">{archive ? '今の小瓶を見る' : '以前の小瓶を見る'}</a></div>}
        <div className="flex justify-end mb-4"><button onClick={reload} disabled={isLoading || !isConnected} className="rounded bg-white px-3 py-2 text-sm disabled:opacity-50">読み込み直す</button></div>
        {error ? <p role="alert" className="text-red-700 text-center">{error.message}</p> : <>
        {warning && <p role="status" className="text-sm text-gray-700 mb-3">{warning}</p>}
        <BottleList
          bottles={bottles}
          isConnected={isConnected}
          isLoading={isLoading}
          onBottleClick={setSelectedBottle}
        />
        {remaining && <div className="text-center mt-6">
          <p className="text-sm text-gray-600 mb-2">{bottles.length} / {remaining} 件を表示中（読み込み開始時点・日付順）</p>
          <button onClick={loadMore} disabled={isLoadingMore} className="btn-blue">{isLoadingMore ? '読み込み中…' : 'もっと読む'}</button>
        </div>}
        </>}
        {selectedBottle && (
          <BottleModal
            bottle={selectedBottle}
            onClose={() => setSelectedBottle(null)}
            showClaimButton={false}
          />
        )}
      </main>
    </div>
  );
}
