const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { runInThisContext } = require('node:vm');

// Exercise the actual form submit handler with controlled hook state and I/O.
// No real wallet, signatures, storage provider, RPC or network are used.
const filename = path.join(__dirname, '../src/components/throw/ThrowForm.tsx');
const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  fileName: filename,
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
  },
}).outputText;
const load = runInThisContext(`(function(require, module, exports) { ${compiled}\n })`, { filename });
const text = '海からこんにちは🌊';
const config = { apiKey: 'fixture-not-a-credential' };
const image = new File(['fixture'], 'bottle.png', { type: 'image/png' });

async function submit({ image = null, config = null, failAt, amoy = false } = {}) {
  const calls = [];
  const state = [text, false, image, null, false];
  const setState = () => {};
  const modules = {
    react: {
      useState: () => [state.shift(), setState],
      useRef: value => ({ current: value }),
      useEffect: () => {},
    },
    sonner: { toast: { error: message => calls.push(['error', message]) } },
    'next/router': { useRouter: () => ({ push: route => calls.push(['route', route]) }) },
    './ImageUploader': { ImageUploader: () => null },
    '../../hooks/useThrowBottle': {
      useThrowBottle: () => ({
        throwBottle: async uri => calls.push(['mint', uri]),
        isLoading: false,
        uncertainHash: null,
      }),
    },
    '../../utils/filebase': {
      uploadImageToFilebase: async (file, cfg) => {
        calls.push(['image', file, cfg]);
        if (failAt === 'image') throw new Error('mock upload failed');
        return 'ipfs://fixture-image';
      },
      uploadMetadataToFilebase: async (metadata, cfg) => {
        calls.push(['metadata', metadata, cfg]);
        if (failAt === 'metadata') throw new Error('mock upload failed');
        return 'ipfs://fixture-metadata';
      },
    },
    '../../utils/encryption': { useFilebaseConfig: () => config },
    '../../constants/network': { USE_INLINE_IMAGE_METADATA: amoy, ECHOES_CHAIN: { id: 137 }, ECHOES_CHAIN_LABEL: 'Polygon', ECHOES_EXPLORER: 'https://polygonscan.com' },
    wagmi: { useAccount: () => ({ isConnected: true, chainId: 137, address: '0x-fixture' }) },
  };
  const module = { exports: {} };
  load(name => Object.hasOwn(modules, name) ? modules[name] : require(name), module, module.exports);
  const form = module.exports.ThrowForm();
  assert.equal(form.type, 'form');
  assert.equal(state.length, 0);
  await form.props.onSubmit({ preventDefault() {} });
  return calls;
}

function checkInline(calls) {
  assert.deepEqual(calls.map(call => call[0]), ['mint', 'route']);
  const uri = calls[0][1];
  assert.match(uri, /^data:application\/json;base64,/);
  assert.deepEqual(JSON.parse(Buffer.from(uri.split(',')[1], 'base64').toString('utf8')), {
    name: 'Echoes in the Tide', description: text, image: '',
  });
  assert.equal(calls[1][1], '/');
}

test('text-only form without Filebase config mints inline UTF-8 metadata', async () => {
  checkInline(await submit());
});
test('text-only form with saved Filebase config still mints inline, never uploads', async () => {
  checkInline(await submit({ config, failAt: 'metadata' }));
});
test('image without Filebase config is blocked instead of silently dropping the image', async () => {
  const calls = await submit({ image });
  assert.deepEqual(calls, [['error', '画像をアップロードするにはFilebaseの設定が必要です']]);
});
test('image with Filebase config uploads image and metadata then mints the returned URI', async () => {
  const calls = await submit({ image, config });
  assert.deepEqual(calls, [
    ['image', image, config],
    ['metadata', { name: 'Echoes in the Tide', description: text, image: 'ipfs://fixture-image' }, config],
    ['mint', 'ipfs://fixture-metadata'],
    ['route', '/'],
  ]);
});
test('image or metadata upload failure never falls back to text mint or navigates', async () => {
  const imageFailure = await submit({ image, config, failAt: 'image' });
  assert.deepEqual(imageFailure.map(call => call[0]), ['image']);
  const metadataFailure = await submit({ image, config, failAt: 'metadata' });
  assert.deepEqual(metadataFailure.map(call => call[0]), ['image', 'metadata']);
});

test('Candidate image form uses inline metadata with original image CID and no second upload', async () => {
  const calls=await submit({image,config,amoy:true,failAt:'metadata'});
  assert.deepEqual(calls.map(x=>x[0]),['image','mint','route']);
  assert.deepEqual(JSON.parse(Buffer.from(calls[1][1].split(',')[1],'base64').toString('utf8')),{name:'Echoes in the Tide',description:text,image:'ipfs://fixture-image'});
});
