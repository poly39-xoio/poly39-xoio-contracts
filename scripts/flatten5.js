// Flatten XOIOV5.sol → 單一檔案(供 Polygonscan 驗證)
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
function resolveImport(importPath, fromFile) {
  const rel = path.resolve(path.dirname(fromFile), importPath);
  if (fs.existsSync(rel)) return rel;
  const p = path.join(ROOT, 'node_modules', importPath);
  if (fs.existsSync(p)) return p;
  if (importPath.startsWith('../../')) {
    const base = path.join(ROOT, 'node_modules', '@chainlink', 'contracts', 'src', 'v0.8');
    const candidate = path.resolve(base, importPath.replace('../../', ''));
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('Cannot resolve: ' + importPath + ' (from ' + fromFile + ')');
}
const seen = new Set();
function flatten(filePath) {
  const resolved = path.resolve(filePath);
  if (seen.has(resolved)) return '';
  seen.add(resolved);
  let src = fs.readFileSync(resolved, 'utf8');
  src = src.replace(/\/\/ SPDX-License-Identifier:[\s\S]*?\n/g, '');
  src = src.replace(/import\s*\{[^}]*\}\s*from\s*['"]([^'"]+)['"]\s*;/g, (m, imp) => flatten(resolveImport(imp, resolved)));
  src = src.replace(/import\s*['"]([^'"]+)['"]\s*;/g, (m, imp) => flatten(resolveImport(imp, resolved)));
  src = src.replace(/pragma solidity[^;]*;/g, '');
  return src;
}
const mainFile = path.join(ROOT, 'contracts', 'xoio', 'XOIOV5.sol');
let out = flatten(mainFile);
const header = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// ============ FLATTENED SOURCE (Polygonscan 驗證用) ============
// 合約: XOIOV5 — Chainlink VRF 單雙/數字/字母 猜哈希遊戲(整批單一隨機數 + EIP-2612 代買)
// 包含: @chainlink/contracts VRF v2.5 + @openzeppelin/contracts IERC20

`;
out = (header + out).replace(/\n{3,}/g, '\n\n');
const outPath = path.join(ROOT, 'build', 'XOIOV5_flattened.sol');
fs.writeFileSync(outPath, out);
console.log('✅ flattened:', outPath, out.length, 'chars,', out.split('\n').length, 'lines');

// 建構參數(ABI-encoded)
const { ethers } = require('ethers');
const envRaw = fs.readFileSync('/root/.openclaw/workspace/xoio-v2/.env', 'utf8');
const env = {}; envRaw.split('\n').forEach(l => { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ''); });
const args = ethers.utils.defaultAbiCoder.encode(
  ['address', 'uint256', 'bytes32', 'uint32'],
  ['0xec0Ed46f36576541C75739E915ADbCb3DE24bD77', ethers.BigNumber.from(env.SUBSCRIPTION_ID),
   '0x719ed7d7664abc3001c18aac8130a2265e1e70b7e036ae20f3ca8b92b3154d86', 1500000]
).slice(2);
fs.writeFileSync(path.join(ROOT, 'build', 'XOIOV5_constructor_args.txt'), args);
console.log('✅ constructor args:', args.length, 'chars');
