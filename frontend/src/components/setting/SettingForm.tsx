import { useState } from 'react';
import { useSettingForm } from '../../hooks/useSettingForm';

export default function SettingForm() {
  const { apiKey, isConnected, isSaving, hasStored, isUnlocked, handleChange, handleSubmit, handleClear, handleUnlock } = useSettingForm();
  const [editing, setEditing] = useState(false);
  if (!isConnected) return <p className="text-center py-4 text-gray-600">画像投稿を設定するにはウォレットを接続してください。</p>;
  const showForm = !hasStored || editing;
  return (
    <div className="bg-white rounded-lg shadow-md p-6 space-y-4">
      {!showForm ? (
        <>
          <p role="status" className="text-sm text-gray-700">{isUnlocked ? '画像投稿を利用できます。' : '画像投稿の設定は保存済みです。'}</p>
          {!isUnlocked && <button type="button" onClick={handleUnlock} disabled={isSaving} className="btn-blue">画像投稿を有効にする</button>}
          <button type="button" onClick={()=>setEditing(true)} disabled={isSaving} className="block text-sm underline text-gray-600">設定を変更</button>
        </>
      ) : (
        <form onSubmit={async e=>{if (await handleSubmit(e)) setEditing(false);}} className="space-y-4">
          <div>
            <label htmlFor="filebaseApiKey" className="block text-sm font-medium text-gray-700 mb-2">Filebase IPFS RPC API Key</label>
            <input type="password" id="filebaseApiKey" autoComplete="off"
              className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm"
              placeholder="API Keyを入力してください"
              value={apiKey} onChange={handleChange} disabled={isSaving} />
          </div>
          <div className="flex flex-wrap justify-end gap-3">
            {hasStored && <button type="button" onClick={()=>{setEditing(false);}} disabled={isSaving} className="text-sm text-gray-600">キャンセル</button>}
            {hasStored && <button type="button" onClick={()=>{handleClear();setEditing(false);}} disabled={isSaving} className="btn-red">設定を削除</button>}
            <button type="submit" disabled={isSaving || !apiKey.trim()} className="btn-blue">{isSaving ? '処理中…' : hasStored ? '設定を更新' : '画像投稿を設定'}</button>
          </div>
        </form>
      )}
    </div>
  );
}
