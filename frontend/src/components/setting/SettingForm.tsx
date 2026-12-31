import { useSettingForm } from '../../hooks/useSettingForm';

export default function SettingForm() {
  const { apiKey, isConnected, isSaving, hasStored, isUnlocked, handleChange, handleSubmit, handleClear, handleUnlock } = useSettingForm();
  if (!isConnected) return <p className="text-center py-4 text-gray-600">設定を保存するにはウォレットを接続してください。テキストだけの投稿にFilebase設定は不要です。</p>;
  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-lg shadow-md p-6 space-y-6">
      <div>
        <label htmlFor="filebaseApiKey" className="block text-sm font-medium text-gray-700 mb-2">Filebase IPFS RPC API Key</label>
        <input type="password" id="filebaseApiKey" autoComplete="off"
          className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm"
          placeholder={hasStored ? '保存済み（更新する場合のみ入力）' : 'API Keyを入力してください'}
          value={apiKey} onChange={handleChange} disabled={isSaving} />
        <p className="mt-2 text-sm text-gray-500">画像投稿用の設定です。キーはウォレット署名から導出した鍵で暗号化し、署名と復号値は保存しません。ページの再読み込み後は署名で設定を開いてください。</p>
        <p role="status" className="text-sm mt-3 text-gray-700">{isUnlocked ? 'このセッションで画像投稿を利用できます。' : hasStored ? '保存済み。利用する場合は設定を開いてください。' : 'このウォレットの設定は未登録です。'}</p>
        <p className="mt-3 text-sm text-gray-600">旧方式で登録していた方は、Filebase側で古いキーを無効にして新しいキーを登録してください。</p>
      </div>
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" onClick={handleClear} disabled={isSaving} className="btn-red">設定を削除</button>
        {hasStored && !isUnlocked && <button type="button" onClick={handleUnlock} disabled={isSaving} className="btn-blue">署名して設定を開く</button>}
        <button type="submit" disabled={isSaving || !apiKey.trim()} className="btn-blue">{isSaving ? '処理中…' : '保存'}</button>
      </div>
    </form>
  );
}
