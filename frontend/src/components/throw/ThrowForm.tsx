import { FormEvent, useState, useRef, useEffect } from 'react';
import { toast } from 'sonner';
import { useRouter } from 'next/router';
import { ImageUploader } from './ImageUploader';
import { useThrowBottle } from '../../hooks/useThrowBottle';
import { uploadImageToFilebase, uploadMetadataToFilebase } from '../../utils/filebase';
import { useFilebaseConfig } from '../../utils/encryption';
import { ECHOES_CHAIN, ECHOES_CHAIN_LABEL, ECHOES_EXPLORER, USE_INLINE_IMAGE_METADATA } from '../../constants/network';
import { BottleUploadMetadata } from '../../types/BottleType';
import { useAccount } from 'wagmi';
import { Base64 } from 'js-base64';
import dynamic from 'next/dynamic';
const WalletConnectButton=dynamic(()=>import('../common/WalletConnectButton'),{ssr:false});

const MAX_DESCRIPTION_LENGTH = 200;
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

export const ThrowForm = () => {
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [connectIntent,setConnectIntent]=useState(false);
  const [image, setImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const { isConnected, address, chainId } = useAccount();
  const busy = useRef(false);
  const uploaded = useRef<{file: File; address?: string; imageURI: string; message?: string; uri?: string} | null>(null);

  const filebaseConfig = useFilebaseConfig(address);
  const { throwBottle, isLoading, uncertainHash } = useThrowBottle();
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const handleImageChange = (file: File | null) => {
    uploaded.current = null;
    setImage(file);
    if (file) {
      setPreviewUrl(URL.createObjectURL(file));
    } else {
      setPreviewUrl(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (busy.current || uncertainHash) return;
    if (!isConnected) {
      setConnectIntent(true);
      return;
    }

    if (chainId !== ECHOES_CHAIN.id) { toast.error(`${ECHOES_CHAIN_LABEL} に切り替えてください`); return; }

    if (!message.trim()) {
      toast.error('メッセージを入力してください');
      return;
    }
    if (message.length > MAX_DESCRIPTION_LENGTH) {
      toast.error(`メッセージは${MAX_DESCRIPTION_LENGTH}文字以内で入力してください`);
      return;
    }
    if (image) {
      if (!image.type.startsWith('image/')) {
        toast.error('画像ファイルを選択してください');
        return;
      }
      if (image.size > MAX_IMAGE_SIZE) {
        toast.error('画像は5MB以下にしてください');
        return;
      }
    }

    if (!filebaseConfig && image) {
      toast.error('画像をアップロードするにはFilebaseの設定が必要です');
      return;
    }

    try {
      busy.current = true;
      setIsUploading(true);
      let uri: string;
      const metadata: BottleUploadMetadata = {
        name: 'Echoes in the Tide',
        description: message,
        image: '',
      };

      if (image && filebaseConfig) {
        const cached = uploaded.current;
        if (!cached || cached.file !== image || cached.address !== address) {
          uploaded.current = {file:image,address,imageURI:await uploadImageToFilebase(image,filebaseConfig)};
        }
        const saved = uploaded.current!;
        metadata.image = saved.imageURI;
        // Amoy candidate: use the same data-URI metadata route as successful
        // text-only posts. The image itself stays in IPFS, not on-chain.
        if (USE_INLINE_IMAGE_METADATA) {
          uri = 'data:application/json;base64,' + Base64.fromUint8Array(new TextEncoder().encode(JSON.stringify(metadata)));
        } else if (saved.message === message && saved.uri) uri = saved.uri;
        else {
          uri = await uploadMetadataToFilebase(metadata, filebaseConfig);
          saved.uri = uri;
          saved.message = message;
        }
      } else {
        // Text-only bottles must not depend on optional image storage,
        // even for returning users with an unlocked Filebase configuration.
        const metadataJson = JSON.stringify(metadata);
        const utf8Bytes = new TextEncoder().encode(metadataJson);
        const base64String = Base64.fromUint8Array(utf8Bytes);
        uri = `data:application/json;base64,${base64String}`;
      }

      await throwBottle(uri);
      uploaded.current = null;
      setMessage('');
      setImage(null);
      setPreviewUrl(null);
      router.push('/');
    } catch (error) {
      // Avoid logging request errors that could include a Filebase Authorization header.
      if (error instanceof Error && error.message.includes('Chain not configured')) {
        toast.error(`ウォレットに ${ECHOES_CHAIN_LABEL} ネットワークを追加してから接続し直してください（チェーンID: ${ECHOES_CHAIN.id}）`);
      } else if (error instanceof Error && error.message.toLowerCase().includes('user rejected')) {
        toast.error('トランザクションがキャンセルされました');
      }
    } finally {
      busy.current = false;
      setIsUploading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <label htmlFor="message" className="block text-sm font-medium text-gray-700 mb-2">
          メッセージ
        </label>
        <textarea
          id="message"
          rows={4}
          className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500"
          placeholder="今日見た景色や、ふと思ったこと。"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={MAX_DESCRIPTION_LENGTH}
          disabled={isLoading || isUploading}
        />
        <p className="text-right text-sm text-gray-400">{message.length} / {MAX_DESCRIPTION_LENGTH}</p>
      </div>

      <ImageUploader
        image={image}
        previewUrl={previewUrl}
        filebaseConfig={filebaseConfig}
        isLoading={isLoading || isUploading}
        onImageChange={handleImageChange}
      />

      <p className="text-xs text-gray-500">誰でも読むことができ、流した内容は後から消せません。個人情報は書かないでください。</p>
      {uncertainHash && !isLoading && !isUploading && <p role="alert" className="text-sm text-red-700">取引結果未確認です。再送せず<a className="underline" href={`${ECHOES_EXPLORER}/tx/${uncertainHash}`} target="_blank" rel="noreferrer">取引を確認</a>してください。</p>}
      {connectIntent&&!isConnected&&<div className="bg-stone-50 rounded p-3 text-sm"><p>流すにはウォレットとガス代が必要です。</p><WalletConnectButton /></div>}
      <div className="flex justify-center">
        <button
          type="submit"
          className="px-6 py-3 bg-blue-500 text-white font-medium rounded-md hover:bg-blue-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50"
          disabled={isLoading || isUploading || !!uncertainHash} aria-busy={isLoading || isUploading}
        >
          流す
        </button>
      </div>
    </form>
  );
};
