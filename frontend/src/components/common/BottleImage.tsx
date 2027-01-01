import { useState } from 'react';
import { gatewayCandidates } from '../../utils/ipfsGateways';

export default function BottleImage({ src, alt, className }: { src: string; alt: string; className: string }) {
  const sources = gatewayCandidates(src);
  const [index, setIndex] = useState(0);
  const [tiny, setTiny] = useState(false);
  if (index >= sources.length) return <span className="text-sm text-gray-500">画像を取得できませんでした</span>;
  return <img key={sources[index]} src={sources[index]} alt={alt} className={className} style={tiny ? {imageRendering:"pixelated"} : undefined}
    onLoad={e => { if (e.currentTarget.naturalWidth === 1 && e.currentTarget.naturalHeight === 1) setTiny(true); }}
    onError={() => {setTiny(false); setIndex(current => current === index ? current + 1 : current);}} />;
}
