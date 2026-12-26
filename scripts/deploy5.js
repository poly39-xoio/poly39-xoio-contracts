// XOIO V5 部署(ethers v5,legacy gasPrice)
// 用法: node scripts/deploy5.js
const { ethers } = require('ethers');
const fs = require('fs');
const path = require('path');

const ENV_PATH = '/root/.openclaw/workspace/xoio-v2/.env';
function loadEnv() {
  const env = {};
  fs.readFileSync(ENV_PATH, 'utf8').split('\n').forEach(l => {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
  return env;
}

const NET = {
  name: 'Polygon Mainnet',
  chainId: 137,
  rpc: 'https://xoio.io/rpc-hash',
  coordinator: '0xec0Ed46f36576541C75739E915ADbCb3DE24bD77',
  keyHash: '0x719ed7d7664abc3001c18aac8130a2265e1e70b7e036ae20f3ca8b92b3154d86',
  explorer: 'https://polygonscan.com'
};

(async () => {
  const env = loadEnv();
  const wallet = new ethers.Wallet(env.PRIVATE_KEY);
  const provider = new ethers.providers.JsonRpcProvider(NET.rpc, NET.chainId);
  const signer = wallet.connect(provider);
  console.log('deployer :', signer.address);

  const abi = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'build', 'XOIOV5.abi.json'), 'utf8'));
  const bc = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'build', 'XOIOV5.bytecode.json'), 'utf8'));
  const iface = new ethers.utils.Interface(abi);
  const ctor = iface.encodeDeploy([NET.coordinator, ethers.BigNumber.from(env.SUBSCRIPTION_ID), NET.keyHash, 1500000]);
  const data = '0x' + bc.bytecode + ctor.slice(2);

  const gp = await provider.getGasPrice();
  let gasPrice = gp.mul(2);
  const minGp = ethers.utils.parseUnits('60', 'gwei');
  if (gasPrice.lt(minGp)) gasPrice = minGp;

  const nonce = await provider.getTransactionCount(signer.address, 'latest');
  const bal = await signer.getBalance();
  console.log('nonce    :', nonce, '| gasPrice:', ethers.utils.formatUnits(gasPrice, 'gwei'), 'gwei | POL:', ethers.utils.formatEther(bal));
  console.log('subId    :', env.SUBSCRIPTION_ID);

  const tx = await signer.sendTransaction({ data, gasLimit: 4000000, gasPrice, nonce });
  console.log('🚀 tx:', tx.hash);
  const rc = await tx.wait(1);
  console.log('✅ status:', rc.status, '| block:', rc.blockNumber);
  console.log('✅ XOIOV5:', rc.contractAddress);
  fs.writeFileSync(path.join(__dirname, '..', 'build', 'XOIOV5.address.txt'), rc.contractAddress + '\n');
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
