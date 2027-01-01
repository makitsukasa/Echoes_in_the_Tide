import { useState, useRef } from 'react';
import { OCEAN_CONTRACT_VERSION } from '../constants/contracts';
import { readGeneratedMessage, readGeneratedVariantCount } from '../utils/chainBottles';
import { uniformBelow } from '../utils/indexlessBottles';
import { toast } from 'sonner';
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
    handleGeneratedClaim, viewer,
    reload,
  } = useDriftingBottles();

  const [sample, setSample] = useState<{ seed: number; message: string; viewer: string | null } | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);
  const lastSeed = useRef(-1);
  const sampleRequest = useRef(0);
  const generatedEnabled = OCEAN_CONTRACT_VERSION >= 3;
  const canShowSample = !error && !isLoading && !warning && !uncertainHash && !isClaiming && bottles.length === 0;
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';
  const closeSample = () => { ++sampleRequest.current; setSample(null); setSampleLoading(false); };
  async function openSample() {
    const request = ++sampleRequest.current;
    setSampleLoading(true);
    try {
      // Draw again without repeating the preceding choice.
      const variants = generatedEnabled ? await readGeneratedVariantCount() : 4;
      if (lastSeed.current >= variants) lastSeed.current = -1;
      let seed = Number(uniformBelow(BigInt(lastSeed.current < 0 ? variants : variants - 1)));
      if (lastSeed.current >= 0 && seed >= lastSeed.current) ++seed;
      lastSeed.current = seed;
      const message = generatedEnabled ? await readGeneratedMessage(seed) : [
        '波音を聞きながら、少しだけ肩の力を抜きました。これを読むあなたにも、穏やかな時間が訪れますように。',
        '遠くの灯りが、波の間で揺れています。次の波まで、ひと息ついて。',
        '潮が引いた砂浜に、小さな模様が残りました。あなたの歩幅で進めますように。',
        '夕暮れの海は、きょうの色を少しずつ手放します。よい一日を。',
      ][seed % 4];
      if (request === sampleRequest.current) setSample({ seed, message, viewer });
    } catch {
      if (request === sampleRequest.current) toast.error('生成された小瓶を読み込めませんでした');
    } finally {
      if (request === sampleRequest.current) setSampleLoading(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col bg-gray-100">
      <Navbar />
      <main className="relative flex-1 min-h-0 overflow-hidden">
        <div
          className="absolute inset-0 bg-cover bg-bottom"
          style={{ backgroundImage: `url(${basePath}/ocean.webp)` }}
        />

        <button
          onClick={() => { closeSample(); reload(); }}
          disabled={isLoading || isClaiming}
          aria-label="読み込み直す" title="読み込み直す" className="absolute top-4 right-4 z-10 p-2 bg-white/50 text-gray-700 rounded-full hover:bg-white/90 disabled:opacity-50"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5 10a8 8 0 0 1 14-3l1 5M19 14a8 8 0 0 1-14 3l-1-5"/></svg>
        </button>

        {(uncertainHash || error || warning) && <div className="absolute top-16 left-3 right-3 bg-white/90 rounded p-3 text-sm text-gray-700" role="status">
          {uncertainHash && !isClaiming ? <>取引結果未確認。再送せず<a className="underline" href={`${ECHOES_EXPLORER}/tx/${uncertainHash}`} target="_blank" rel="noreferrer">取引を確認</a>してください。</>
            : error ? '海の状態を取得できません。読み込み直してください。'
            : warning ? warning
            : null}
        </div>}
        <div className="absolute bottom-[5%] left-0 right-0 flex justify-center gap-2 sm:gap-12 px-2">
          {error ? (
            <p className="text-white drop-shadow">読み込みに失敗しました</p>
          ) : isLoading ? (
            <p className="text-white drop-shadow">読み込み中...</p>
          ) : bottles.length === 0 ? (
            <div className="flex flex-col items-center gap-3">
              <p className={warning ? "text-white drop-shadow" : "sr-only"}>{warning ? "表示できる小瓶を確認できませんでした" : "今は流れ着いている小瓶がありません"}</p>
              {canShowSample && <button type="button" onClick={openSample} disabled={sampleLoading} aria-busy={sampleLoading} aria-label={generatedEnabled ? "生成された小瓶を読む" : "見本の小瓶を読む"} className="cursor-pointer transition-transform hover:scale-110 disabled:opacity-50"><img src={`${basePath}/bottle.webp`} alt="" className="w-24 h-24 sm:w-32 sm:h-32 object-contain drop-shadow-lg -rotate-12" /></button>}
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

        {(canShowSample || isClaiming) && sample && sample.viewer === viewer && (
          <BottleModal
            sampleMessage={sample.message}
            generatedPreview={generatedEnabled}
            onClaimGenerated={generatedEnabled ? async () => { await handleGeneratedClaim(sample.seed); closeSample(); } : undefined}
            onClose={closeSample}
            isConnected={isConnected}
            claimDisabled={isWrongChain || isClaiming || !!uncertainHash}
            isClaiming={isClaiming}
            isWrongChain={isWrongChain}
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
