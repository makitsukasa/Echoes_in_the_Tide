import dynamic from 'next/dynamic';
import { clearHiddenBottles } from '../utils/hiddenBottles';
import { toast } from 'sonner';
const WalletConnectButton=dynamic(()=>import('../components/common/WalletConnectButton'),{ssr:false});
import Navbar from '../components/common/Navbar';
import SettingForm from '../components/setting/SettingForm';
import WalletRpcDiagnostic from '../components/setting/WalletRpcDiagnostic';
import AppInfo from '../components/setting/AppInfo';

export default function Setting() {
  return (
    <div className="min-h-screen bg-gray-100">
      <Navbar />
      <main className="container mx-auto px-4 py-8">
        <div className="max-w-2xl mx-auto">
          <h1 className="text-3xl font-bold mb-8 text-center">設定</h1>
          <div className="mb-5 flex justify-center"><WalletConnectButton /></div>
          <SettingForm />
          <button type="button" className="mt-4 text-sm underline" onClick={()=>{if(clearHiddenBottles())toast.success('表示しない設定を解除しました');}}>表示しない設定を解除</button>
          <AppInfo />
          <WalletRpcDiagnostic />
        </div>
      </main>
    </div>
  );
}
