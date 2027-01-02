const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const files = ['utils/walletRpcCheck.ts','utils/transactionDiagnostics.ts','utils/filebase.ts','utils/chainBottles.ts','utils/legacyHistory.ts','constants/legacyHistorySeeds.ts','utils/hiddenBottles.ts','utils/localLetters.ts','utils/localCreativeBottles.ts','utils/indexlessBottles.ts','utils/subgraph.ts','utils/ipfsGateways.ts','utils/encryption.ts','constants/network.ts','constants/contracts.ts','constants/sampleMessages.ts','types/BottleType.ts','stores/useBottleStore.ts'];
for (const file of files) {
  const target = path.join('.test-build', file.replace(/\.ts$/, '.js'));
  fs.mkdirSync(path.dirname(target), { recursive:true });
  const result = ts.transpileModule(fs.readFileSync(path.join('src',file),'utf8'), {
    compilerOptions: { module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, esModuleInterop:true },
    fileName:file,
  });
  fs.writeFileSync(target,result.outputText);
}
