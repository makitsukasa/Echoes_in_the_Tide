import BottleImage from './BottleImage';
import { MouseEvent,useState } from 'react';
import dynamic from 'next/dynamic';
import { saveLetter } from '../../utils/localLetters';
import { toast } from 'sonner';
const WalletConnectButton=dynamic(()=>import('./WalletConnectButton'),{ssr:false});
import { ECHOES_CHAIN_LABEL } from '../../constants/network';
import { Bottle } from '../../types/BottleType';

interface BottleModalProps {
  bottle?: Bottle;
  sampleMessage?: string;
  generatedPreview?: boolean;
  localCreative?: boolean;
  localAlreadyPicked?: boolean;
  onClaimLocal?: ()=>void;
  onClaimGenerated?: () => void;
  onClose: () => void;
  showClaimButton?: boolean;
  isConnected?: boolean;
  onClaim?: (bottle: Bottle) => void;
  claimDisabled?: boolean;
  isClaiming?: boolean;
  isWrongChain?: boolean;
  onHide?: () => void;
  creatorUnknown?: boolean;
}

export default function BottleModal({ bottle, sampleMessage, generatedPreview = false, localCreative = false, localAlreadyPicked = false, onClaimLocal, onClaimGenerated, onClose, showClaimButton = false, isConnected = false, onClaim, claimDisabled = false, isClaiming = false, isWrongChain = false, onHide, creatorUnknown=false }: BottleModalProps) {
  const [showImage,setShowImage]=useState(false);
  const [showConnect,setShowConnect]=useState(false);
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
  const title = localCreative ? "創作の小瓶" : generatedPreview || bottle?.generated ? "海が紡いだ小瓶" : sampleMessage ? "見本の小瓶" : "小瓶の中身";
  const handleModalClick = (e: MouseEvent) => {
    if (!isClaiming && e.target === e.currentTarget) {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/20 backdrop-blur-[2px] flex items-center justify-center p-4 z-50"
      onClick={handleModalClick}
    >
      <div role="dialog" aria-modal="true" aria-label={title} className="bg-white rounded-lg p-6 max-w-md w-full shadow-xl max-h-[90vh] overflow-auto">
        <h2 className="text-xl font-bold mb-4">{title}</h2>
        {localCreative ? <p className="text-sm text-gray-600 mb-3">創作の小瓶です。拾うとこの端末だけに残り、NFTにはなりません。</p> : generatedPreview || bottle?.generated ? <p className="text-sm text-gray-600 mb-3">創作の言葉</p> : sampleMessage && <p className="text-sm text-gray-600 mb-3">見本・実際の海の小瓶ではありません</p>}
        <p className="text-gray-700 mb-4 whitespace-pre-wrap break-words">{sampleMessage || bottle?.description || "メッセージの内容を取得できませんでした。"}</p>
        {bottle?.image ? (showImage ? <BottleImage key={bottle.image}
            src={bottle.image}
            alt="小瓶の中身"
            className="w-full h-48 object-contain rounded-lg"
          /> : <button type="button" onClick={()=>setShowImage(true)} className="w-full h-24 rounded-lg border border-stone-200 text-stone-700">写真を見る</button>
        ) : <img src={`${basePath}/bottle.webp`} alt="小瓶" className="w-full h-48 object-contain rounded-lg" />}
        <div className="mt-4 flex flex-col gap-2">
          <div className="flex justify-between items-center">
            {!sampleMessage && bottle?.timestamp && (
              <p className="text-sm text-gray-500">{bottle.timestamp}</p>
            )}
            {localCreative && onClaimLocal && <button type="button" onClick={onClaimLocal} className="px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700">拾う</button>}
            {localCreative && localAlreadyPicked && <span className="text-sm text-stone-600">拾得済み</span>}
            {((!sampleMessage && bottle && showClaimButton) || (generatedPreview && onClaimGenerated)) && (
              <button
                onClick={() => { if (!isConnected) {setShowConnect(true);return;} if (generatedPreview) onClaimGenerated?.(); else if (bottle) onClaim?.(bottle); }}
                disabled={isConnected && (claimDisabled || creatorUnknown)} aria-busy={isClaiming}
                className="px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {creatorUnknown && isConnected ? '確認中' : isWrongChain ? `${ECHOES_CHAIN_LABEL} に切り替えてください` : '拾う'}
              </button>
            )}
            <button
              onClick={onClose}
              disabled={isClaiming}
              className="px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 transition-colors duration-200"
            >
              閉じる
            </button>
          </div>
          {showConnect&&!isConnected&&<div className="bg-stone-50 rounded-lg p-3 text-sm text-stone-700"><p>拾うにはウォレットとガス代が必要です。</p><WalletConnectButton /></div>}
          {bottle?.description&&showClaimButton&&<button type="button" className="text-xs underline text-stone-600 self-start" onClick={()=>{if(saveLetter(bottle.id,bottle.description!,bottle.name))toast.success('あとで読み返せるように保存しました');else toast.error('小瓶の内容を保存できませんでした');}}>あとで読み返す</button>}
          {onHide&&<button type="button" onClick={onHide} className="text-xs underline text-stone-600 self-start">この小瓶をもう見ないようにする</button>}
        </div>
      </div>
    </div>
  );
}
