// V4 退役:pause + 提領全部 USDT(legacy gasPrice)
const { ethers } = require('ethers');
const fs = require('fs');

const ENV_PATH = '/root/.openclaw/workspace/xoio-v2/.env';
const V4 = '0x932B485e0cc57Ca23Ca735984f7846d6A3c638E0';
const ABI = [
  'function owner() view returns (address)',
  'function paused() view returns (bool)',
  'function setPaused(bool)',
  'function withdrawAllUSDT()',
  'function getPoolBalance() view returns (uint256)'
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
  const c = new ethers.Contract(V4, ABI, wallet);

  const owner = await c.owner();
  console.log('V4 owner:', owner, '| wallet:', wallet.address);
  if (owner.toLowerCase() !== wallet.address.toLowerCase()) { console.error('❌ 不是 owner,中止'); process.exit(1); }

  const gasPrice = (await provider.getGasPrice()).mul(2);
  const poolBefore = await c.getPoolBalance();
  console.log('pool before:', ethers.utils.formatUnits(poolBefore, 6), 'USDT');

  // 1) pause
  if (!(await c.paused())) {
    const tx = await c.setPaused(true, { gasPrice, gasLimit: 120000 });
    console.log('🚀 pause tx:', tx.hash);
    await tx.wait(1);
    console.log('✅ paused =', await c.paused());
  } else console.log('already paused');

  // 2) withdraw all USDT
  if (poolBefore.gt(0)) {
    const est = await c.estimateGas.withdrawAllUSDT();
    const tx = await c.withdrawAllUSDT({ gasPrice, gasLimit: est.mul(150).div(100) });
    console.log('🚀 withdrawAllUSDT tx:', tx.hash);
    await tx.wait(1);
  } else console.log('pool = 0, skip withdraw');

  const poolAfter = await c.getPoolBalance();
  const usdt = new ethers.Contract('0xc2132D05D31c914a87C6611C10748AEb04B58e8F',
    ['function balanceOf(address) view returns (uint256)'], provider);
  const ownerBal = await usdt.balanceOf(wallet.address);
  console.log('pool after :', ethers.utils.formatUnits(poolAfter, 6), 'USDT (V4)');
  console.log('owner USDT :', ethers.utils.formatUnits(ownerBal, 6));
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
