// 把 XOIOV5 加入 Chainlink VRF subscription 的 consumer
const { ethers } = require('ethers');
const fs = require('fs');

const ENV_PATH = '/root/.openclaw/workspace/xoio-v2/.env';
const COORDINATOR = '0xec0Ed46f36576541C75739E915ADbCb3DE24bD77';
const V5 = '0xf39E2beAe8329c0C8b605c8164849eD5FE0E5CBa';
const ABI = [
  'function getSubscription(uint256) view returns (uint96 balance, uint96 nativeBalance, uint64 reqCount, address owner, address[] consumers)',
  'function addConsumer(uint256 subId, address consumer)'
];

function loadEnv() {
  const env = {};
  fs.readFileSync(ENV_PATH, 'utf8').split('\n').forEach(l => {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
  return env;
}

(async () => {
  const env = loadEnv();
  const provider = new ethers.providers.JsonRpcProvider('https://xoio.io/rpc-hash', 137);
  const wallet = new ethers.Wallet(env.PRIVATE_KEY, provider);
  const subId = ethers.BigNumber.from(env.SUBSCRIPTION_ID);
  const c = new ethers.Contract(COORDINATOR, ABI, wallet);

  const s = await c.getSubscription(subId);
  console.log('sub owner :', s.owner, '| wallet:', wallet.address);
  console.log('LINK      :', ethers.utils.formatEther(s.balance));
  console.log('consumers :', s.consumers);

  if (s.owner.toLowerCase() !== wallet.address.toLowerCase()) { console.error('❌ 不是 sub owner'); process.exit(1); }
  if (s.consumers.map(x => x.toLowerCase()).includes(V5.toLowerCase())) { console.log('✅ 已是 consumer'); return; }

  const gp = await provider.getGasPrice();
  let gasPrice = gp.mul(2);
  const min = ethers.utils.parseUnits('60', 'gwei');
  if (gasPrice.lt(min)) gasPrice = min;

  console.log('🚀 addConsumer… gasPrice', ethers.utils.formatUnits(gasPrice, 'gwei'), 'gwei');
  const tx = await c.addConsumer(subId, V5, { gasPrice });
  console.log('tx:', tx.hash);
  await tx.wait(1);
  const s2 = await c.getSubscription(subId);
  console.log('✅ consumers now:', s2.consumers);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
