import dynamic from 'next/dynamic';
import Navbar from '../components/common/Navbar';
import BottleModal from '../components/common/BottleModal';
import { useMyBottles } from '../hooks/useMyBottles';

const BottleList = dynamic(
  () => import('../components/mybottles/BottleList').then(m => ({ default: m.BottleList })),
  { ssr: false }
);

export default function MyBottles() {
  const {
    isConnected,
    isLoading,
    error, warning, reload,
    bottles,
    selectedBottle,
    setSelectedBottle,
  } = useMyBottles();

  return (
    <div className="min-h-screen bg-gray-100">
      <Navbar />
      <main className="container mx-auto px-4 py-8">
        <h1 className="text-3xl font-bold mb-8 text-center">拾った小瓶</h1>
        <div className="flex justify-end mb-4"><button onClick={reload} disabled={isLoading || !isConnected} className="rounded bg-white px-3 py-2 text-sm disabled:opacity-50">読み込み直す</button></div>
        {error ? <p role="alert" className="text-red-700 text-center">{error.message}</p> : <>
        {warning && <p role="status" className="text-sm text-gray-700 mb-3">{warning}</p>}
        <BottleList
          bottles={bottles}
          isConnected={isConnected}
          isLoading={isLoading}
          onBottleClick={setSelectedBottle}
        />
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
