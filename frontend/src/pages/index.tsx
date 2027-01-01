import { useState } from 'react';
import { ECHOES_EXPLORER } from '../constants/network';
import Navbar from '../components/common/Navbar';
import BottleModal from '../components/common/BottleModal';
import { useDriftingBottles } from '../hooks/useDriftingBottles';

export default function Home() {
  const {
    bottles,
    isLoading,
    isConnected,
    isWrongChain,
    isClaiming,
    uncertainHash,
    warning,
    error,
    selectedBottle,
    setSelectedBottle,
    handleClaim,
    reload,
  } = useDriftingBottles();

  const [sampleOpen, setSampleOpen] = useState(false);
  const canShowSample = !error && !isLoading && !warning && !uncertainHash && !isClaiming && bottles.length === 0;
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';

  return (
    <div className="min-h-screen bg-gray-100">
      <Navbar />
      <main className="relative h-[calc(100vh-4rem)] overflow-hidden">
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${basePath}/ocean.webp)` }}
        />

        <button
          onClick={() => { setSampleOpen(false); reload(); }}
          disabled={isLoading || isClaiming}
          className="absolute top-4 right-4 z-10 px-3 py-1 bg-white/70 text-gray-700 text-sm rounded hover:bg-white/90 disabled:opacity-50"
        >
          読み込み直す
        </button>

        <div className="absolute top-16 left-3 right-3 bg-white/90 rounded p-3 text-sm text-gray-700" role="status">
          {uncertainHash && !isClaiming ? <>取引結果未確認。再送せず<a className="underline" href={`${ECHOES_EXPLORER}/tx/${uncertainHash}`} target="_blank" rel="noreferrer">取引を確認</a>してください。</>
            : error ? '海の状態を取得できません。読み込み直してください。'
            : warning ? warning
            : '海に流れ着いた小瓶を眺めてみましょう。拾う・流す操作にはウォレットとガス代が必要です。'}
        </div>
        <div className="absolute bottom-10 left-0 right-0 flex justify-center gap-2 sm:gap-12 px-2">
          {error ? (
            <p className="text-white drop-shadow">読み込みに失敗しました</p>
          ) : isLoading ? (
            <p className="text-white drop-shadow">読み込み中...</p>
          ) : bottles.length === 0 ? (
            <div className="flex flex-col items-center gap-3">
              <p className="text-white drop-shadow">{warning ? "表示できる小瓶を確認できませんでした" : "今は流れ着いている小瓶がありません"}</p>
              {canShowSample && <button type="button" onClick={() => setSampleOpen(true)} className="px-4 py-2 rounded bg-white/90 text-gray-700">見本の小瓶を読む</button>}
            </div>
          ) : (
            bottles.map((bottle, index) => (
              <button
                type="button"
                aria-label="小瓶の中身を見る"
                key={bottle.id}
                onClick={() => setSelectedBottle(bottle)}
                style={{ transform: `rotate(${index * 15 - 15}deg)` }}
                className="cursor-pointer transform hover:scale-110 transition-transform"
              >
                <img
                  src={`${basePath}/bottle.webp`}
                  alt="小瓶"
                  className="w-24 h-24 sm:w-32 sm:h-32 object-contain drop-shadow-lg"
                />
              </button>
            ))
          )}
        </div>

        {canShowSample && sampleOpen && (
          <BottleModal
            sampleMessage="波音を聞きながら、少しだけ肩の力を抜きました。これを読むあなたにも、穏やかな時間が訪れますように。"
            onClose={() => setSampleOpen(false)}
          />
        )}
        {selectedBottle && (
          <BottleModal
            bottle={{
              ...selectedBottle,
              tokenId: selectedBottle.id,
              tokenURI: selectedBottle.tokenURI || '',
              image: selectedBottle.image,
              status: '漂流中',
              timestamp: '',
              date: selectedBottle.date || '',
            }}
            onClose={() => setSelectedBottle(null)}
            showClaimButton={true}
            isConnected={isConnected}
            onClaim={handleClaim}
            claimDisabled={isWrongChain || isClaiming || !!uncertainHash}
            isClaiming={isClaiming}
            isWrongChain={isWrongChain}
          />
        )}
      </main>
    </div>
  );
}
