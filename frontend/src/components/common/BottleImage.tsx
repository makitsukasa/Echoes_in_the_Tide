import { useState } from 'react';
import { gatewayCandidates } from '../../utils/ipfsGateways';

export default function BottleImage({ src, alt, className }: { src: string; alt: string; className: string }) {
  const sources = gatewayCandidates(src);
  const [index, setIndex] = useState(0);
  if (index >= sources.length) return <span className="text-sm text-gray-500">画像を取得できませんでした</span>;
  return <img key={sources[index]} src={sources[index]} alt={alt} className={className}
    onError={() => setIndex(current => current === index ? current + 1 : current)} />;
}
