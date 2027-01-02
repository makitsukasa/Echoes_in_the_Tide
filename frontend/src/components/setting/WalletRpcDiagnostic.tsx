import { useState } from 'react';
import { useAccount, usePublicClient } from 'wagmi';
import { ECHOES_CHAIN, IS_AMOY } from '../../constants/network';
import { OCEAN_ABI, OCEAN_CONTRACT_ADDRESS, OCEAN_CONTRACT_VERSION } from '../../constants/contracts';
import { wagmiConfig } from '../../utils/wagmi';
import { mintRequest, asRpcProvider, checkWalletCall, assertLegacyContract, withAmoyMetaMaskFees } from '../../utils/walletRpcCheck';
import { assertIndexlessContract } from '../../utils/indexlessBottles';
import { transactionDiagnosis, type TransactionStage } from '../../utils/transactionDiagnostics';

export default function WalletRpcDiagnostic() {
  const { address,isConnected }=useAccount();
  const publicClient=usePublicClient({chainId:ECHOES_CHAIN.id});
  const [result,setResult]=useState('');
  const [busy,setBusy]=useState(false);
  if (!IS_AMOY) return null;
  async function diagnose(){
    if(!address||!publicClient||busy)return;
    setBusy(true);setResult('');
    let stage:TransactionStage='verify';
    try{
      const state=wagmiConfig.state;
      const connection=state.current && state.connections.get(state.current);
      if(!connection)throw Error('wallet disconnected');
      const ocean=OCEAN_CONTRACT_ADDRESS as `0x${string}`;
      if(OCEAN_CONTRACT_VERSION===1) await assertLegacyContract(publicClient,ocean,ECHOES_CHAIN.id);
      else await assertIndexlessContract(publicClient,ocean);
      // Public test metadata, not the user’s upload. No wallet signing/sending.
      const uri='ipfs://QmU8AhYHZycADB8Qr7S8CpyougGvVLm31EQi3KgsK2j5j5';
      stage='estimate';
      const estimate=await publicClient.estimateContractGas({address:ocean,abi:OCEAN_ABI,functionName:'mintAndAssign',args:[uri],account:address});
      const gas=estimate+estimate/BigInt(5);
      stage='wallet-check';
      const provider=asRpcProvider(await connection.connector.getProvider());
      let request=mintRequest(address,ocean,uri,gas);
      if(provider.isMetaMask===true){stage='estimate';request=await withAmoyMetaMaskFees(provider,publicClient,request);stage='wallet-check';}
      await checkWalletCall(provider,ECHOES_CHAIN.id,request);
      stage='wallet-estimate';
      await provider.request({method:'eth_estimateGas',params:[request]});
      setResult('公開RPC・ウォレットRPCともに確認成功。送信はしていません。');
    }catch(error){
      const d=transactionDiagnosis(error,stage,false);
      setResult(d.message+' 確認コード: '+d.code+(d.safeDetails?' / '+d.safeDetails:''));
    }finally{setBusy(false);}
  }
  return <div className="mt-8 bg-white rounded-lg shadow-md p-6">
    <button type="button" onClick={diagnose} disabled={busy||!isConnected} aria-busy={busy} className="btn-blue">ウォレットの接続先を確認（送信なし）</button>
    {result&&<p role="status" className="mt-2 text-sm text-gray-700">{result}</p>}
  </div>;
}
