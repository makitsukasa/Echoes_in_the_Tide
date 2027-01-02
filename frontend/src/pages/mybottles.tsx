import dynamic from 'next/dynamic';
import { useEffect,useState } from 'react';
import { useAccount } from 'wagmi';
import { readLegacySentBottles } from '../utils/chainBottles';
import { fetchBottleMetadata } from '../utils/subgraph';
import { readLetters,removeLetter } from '../utils/localLetters';
import { readCreativePickups,releaseCreative } from '../utils/localCreativeBottles';
import Navbar from '../components/common/Navbar';
import BottleModal from '../components/common/BottleModal';
import { useMyBottles } from '../hooks/useMyBottles';
import { IS_AMOY } from '../constants/network';
import { OCEAN_CONTRACT_VERSION } from '../constants/contracts';

const WalletConnectButton=dynamic(()=>import('../components/common/WalletConnectButton'),{ssr:false});
const BottleList = dynamic(
  () => import('../components/mybottles/BottleList').then(m => ({ default: m.BottleList })),
  { ssr: false }
);

export default function MyBottles() {
  const { address }=useAccount();
  type SentRow={id:string;description?:string;status:string};
  const [sentState,setSentState]=useState<{viewer:string;rows:SentRow[];problem:boolean}|null>(null);
  const sent=sentState?.viewer===address?sentState?.rows??[]:[];
  const sentProblem=sentState?.viewer===address&&sentState?.problem;
  useEffect(()=>{let cancelled=false;if(address&&OCEAN_CONTRACT_VERSION===1){
    void readLegacySentBottles(address).then(rows=>Promise.all(rows.map(async r=>({...r,description:(await fetchBottleMetadata(r.tokenURI)).description})))).then(rows=>{if(!cancelled)setSentState({viewer:address,rows,problem:false})}).catch(()=>{if(!cancelled)setSentState({viewer:address,rows:[],problem:true})});
  }return()=>{cancelled=true}},[address]);
  const [creative,setCreative]=useState<ReturnType<typeof readCreativePickups>>([]);
  useEffect(()=>{let cancelled=false;const update=()=>{if(!cancelled)setCreative(readCreativePickups())};queueMicrotask(update);window.addEventListener('storage',update);return()=>{cancelled=true;window.removeEventListener('storage',update)}},[]);
  const [letters,setLetters]=useState<ReturnType<typeof readLetters>>([]);
  useEffect(()=>{let cancelled=false;queueMicrotask(()=>{if(!cancelled)setLetters(readLetters())});return()=>{cancelled=true}},[]);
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
        {!isConnected&&<div className="flex justify-center mb-4"><WalletConnectButton /></div>}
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
        {address&&OCEAN_CONTRACT_VERSION===1&&<section className="mt-10 max-w-2xl mx-auto"><h2 className="text-xl font-semibold">流した小瓶</h2><p className="text-xs text-stone-600 mb-3">確認できた記録だけを表示しています。</p>{sentProblem&&<p>記録を読み込めませんでした。</p>}{!sent.length&&!sentProblem&&<p>確認できた小瓶はありません。</p>}{sent.map(x=><article key={x.id} className="bg-stone-50 border border-stone-200 rounded-lg p-4 mb-3"><p className="text-xs text-stone-500 mb-2">{x.status}</p><p className="whitespace-pre-wrap break-words">{x.description||'内容を確認できませんでした'}</p></article>)}</section>}
        {OCEAN_CONTRACT_VERSION<3&&creative.length>0&&<section className="mt-10 max-w-2xl mx-auto" aria-label="創作の小瓶"><h2 className="text-xl font-semibold">創作の小瓶</h2><p className="text-sm text-stone-600 mb-4">この端末だけに保存した創作です。NFTとは別です。</p>
          {creative.map(x=><article key={x.seed} className="bg-stone-50 border border-stone-200 rounded-lg p-4 mb-3"><p className="whitespace-pre-wrap break-words">{x.description}</p><button type="button" className="mt-2 text-xs underline text-stone-600" onClick={()=>{if(releaseCreative(x.seed))setCreative(readCreativePickups())}}>削除</button></article>)}
        </section>}
        <section className="mt-10 max-w-2xl mx-auto"><h2 className="text-xl font-semibold">あとで読み返す小瓶</h2><p className="text-sm text-stone-600 mb-4">拾った小瓶とは別に、この端末だけに保存しています。</p>
          {!letters.length&&<p className="text-stone-600 text-sm">保存した小瓶はありません。</p>}
          {letters.map(letter=><article key={letter.id} className="bg-stone-50 border border-stone-200 rounded-lg p-4 mb-3"><p className="whitespace-pre-wrap break-words">{letter.description}</p><button type="button" className="mt-2 text-xs underline text-stone-600" onClick={()=>{if(removeLetter(letter.id))setLetters(readLetters());}}>保存を取り消す</button></article>)}
        </section>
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
