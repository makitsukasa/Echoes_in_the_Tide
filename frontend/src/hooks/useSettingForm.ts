import { useState } from 'react';
import { toast } from 'sonner';
import { useAccount, useWalletClient } from 'wagmi';
import { useEncryptedFilebaseStore } from '../utils/encryption';

export const useSettingForm = () => {
  const { encryptedData, session, setWallet, save, unlock, clear } = useEncryptedFilebaseStore();
  const { isConnected, address } = useAccount();
  const { data: walletClient } = useWalletClient();
  const [draft, setDraft] = useState<{ address?: string; value: string }>({ value: '' });
  const apiKey = draft.address === address ? draft.value : '';
  const [isSaving, setIsSaving] = useState(false);
  const hasStored = !!address && encryptedData?.address === address.toLowerCase();
  const isUnlocked = !!address && session?.address === address.toLowerCase();
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => setDraft({ address, value: e.target.value });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isConnected || !walletClient?.account || !address) { toast.error('ウォレットを接続してください'); return; }
    if (!apiKey.trim()) { toast.error('APIキーを入力してください'); return; }
    setIsSaving(true);
    try {
      setWallet(address);
      await save({ apiKey: apiKey.trim() }, walletClient, walletClient.account);
      setDraft({ value: '' });
      toast.success('設定を保存しました');
    } catch {
      toast.error('設定を保存できませんでした');
    } finally { setIsSaving(false); }
  };
  const handleUnlock = async () => {
    if (!walletClient?.account || !address || !hasStored) return;
    setIsSaving(true);
    try {
      setWallet(address);
      await unlock(walletClient, walletClient.account);
      toast.success('画像投稿の設定を開きました');
    } catch {
      toast.error('設定を開けませんでした。署名できるウォレットで再試行するか、新しいキーを登録してください');
    } finally { setIsSaving(false); }
  };
  const handleClear = () => {
    clear();
    setDraft({ value: '' });
    toast.success('このブラウザに保存した設定を削除しました');
  };
  return { apiKey, isConnected, isSaving, hasStored, isUnlocked, handleChange, handleSubmit, handleClear, handleUnlock };
};
