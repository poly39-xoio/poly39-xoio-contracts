// Polygonscan 驗證提交 + 輪詢(XOIOV5)
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CONTRACT_ADDRESS = '0xf39E2beAe8329c0C8b605c8164849eD5FE0E5CBa';
const SOLC_VERSION = 'v0.8.25+commit.b61c2a91';   // 對應部署時 solcjs 0.8.25
const OPTIMIZER_USED = '0';                        // 部署時 solcjs 預設 = 未開優化
const CONTRACT_NAME = 'XOIOV5';

function loadKey() {
  const env = {};
  fs.readFileSync('/root/.openclaw/workspace/xoio-v2/.env', 'utf8').split('\n').forEach(l => {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
  return env.POLYGONSCAN_API_KEY || env.ETHERSCAN_API_KEY;
}

(async () => {
  const apiKey = loadKey();
  if (!apiKey) { console.error('❌ 缺 API key'); process.exit(1); }
  const sourceCode = fs.readFileSync(path.join(ROOT, 'build', 'XOIOV5_flattened.sol'), 'utf8');
  const ctor = fs.readFileSync(path.join(ROOT, 'build', 'XOIOV5_constructor_args.txt'), 'utf8').trim();

  const params = new URLSearchParams({
    chainid: '137',
    module: 'contract',
    action: 'verifysourcecode',
    contractaddress: CONTRACT_ADDRESS,
    sourceCode,
    codeformat: 'solidity-single-file',
    contractname: CONTRACT_NAME,
    compilerversion: SOLC_VERSION,
    optimizationUsed: OPTIMIZER_USED,
    runs: '200',
    constructorArguements: ctor,
    apikey: apiKey
  });

  console.log('🚀 提交驗證…', CONTRACT_ADDRESS, '|', SOLC_VERSION, '| opt', OPTIMIZER_USED);
  const res = await fetch('https://api.etherscan.io/v2/api?chainid=137', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: params.toString()
  });
  const data = await res.json();
  console.log('回應:', JSON.stringify(data));
  if (data.status !== '1') { console.log('⚠️ 提交未成功:', data.result); return; }

  const guid = data.result;
  console.log('GUID:', guid);
  for (let i = 0; i < 12; i++) {
    await new Promise(r => setTimeout(r, 7000));
    const q = new URLSearchParams({ chainid: '137', module: 'contract', action: 'checkverifystatus', guid, apikey: apiKey });
    const rr = await fetch('https://api.etherscan.io/v2/api?chainid=137&' + q.toString());
    const dd = await rr.json();
    console.log(`[${i}]`, dd.status, dd.result);
    if (dd.result && /Pass|Verified|Already/i.test(String(dd.result))) break;
    if (dd.result && /Fail|Error|mismatch/i.test(String(dd.result))) break;
  }
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
