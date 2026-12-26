# XOIO 哈希 — 限制參數 + 代買功能 草案

_2026-09-27 · 草案(尚未實作、尚未上鏈)_

合約:`0x932B485e0cc57Ca23Ca735984f7846d6A3c638E0`(XOIOV4,Polygon,已驗證)

---

## Part A — 合約限制參數草案

**前情**:前端限制只是 UX,有心的客戶可從 Polygonscan「Write Contract」或腳本直接呼叫合約 → **只有合約層有約束力**。

### A-1 現在就能套用(owner setter,免重新部署)

[實測] 目前鏈上:`minBet 1 / maxBet 50`;`cooldownSeconds = 0`、`dailyPerPlayerLimit = 0`、`maxPoolBalance = 0`(三個防護都關著);`paused = false`;池子 ≈ 2.87 USDT。

| 參數 | 目前 | 建議 | 理由 |
|---|---|---|---|
| `minBet` | 1 USDT | 1 USDT | 保持 |
| `maxBet` | 50 USDT | **5 USDT**(保守)→ 池子養大後再調回 50 | 池子只有 ~2.87U;單雙 2x 賠率下,一注 50 中獎就要 100U 準備金 |
| `cooldownSeconds` | 0(關) | **15 秒** | 同地址連發間隔,擋機器人洗量 |
| `dailyPerPlayerLimit` | 0(關) | **100 USDT / 人 / 日** | 封頂單一玩家單日曝險 |
| `maxPoolBalance` | 0(關) | **1000 USDT** | 收注後池子不得超過 → 把「最大曝險」封頂 |
| `paused` | false | false | — |

> 對應 setter:`setBetLimits` / `setCooldownSeconds` / `setDailyPerPlayerLimit` / `setMaxPoolBalance` / `setPaused`
> ⚠️ 動這些要發交易(需 owner key),**我不會擅自動**。

### A-2 需要改合約(V5)才能做

1. **單筆總額上限** `maxBatchTotal`(例:200 USDT)→ 目前一次可送 20×50=1000U,沒有總額欄位。
2. **同注重複上限** `maxSameChoicePerBatch`(可選)→ 目前可同一個 `EVEN` 連買 20 注。
3. 🔴 **池子不足的安全派彩(重要)**:現在 `fulfillRandomWords` 內 `require(balanceOf >= payout, "Insufficient liquidity")` → 池子不足時**整個回調 revert → 該批卡住無法結算**。V5 建議改成:不足時「按可用餘額派彩 / 上限派彩」或標記 `pending` 待補,而不是 revert。
4. (可選)relayer 白名單、每玩家 per-round 上限。

---

## Part B — 代買(免 gas)功能 — 對齊 poly39 3U

### B-0 現況回顧:poly39 3U 是怎麼做的

- **合約**:`Lotto39_3U_PLUS.sol` 有
  ```solidity
  function buyMultipleTicketsFor(address buyer, uint8[5][] calldata numbersList,
                                 uint256 deadline, uint8 v, bytes32 r, bytes32 s) external
  {
      uint256 totalAmount = TICKET_PRICE * numbersList.length;
      IERC20Permit(address(usdtToken)).permit(buyer, address(this), totalAmount, deadline, v, r, s);
      _purchaseFor(buyer, numbersList);
  }
  ```
  用 **EIP-2612 permit 離線簽名**取得「精確金額」授權(即用即清、不留無限授權),再以 `buyer` 名義買票。
- **代送服務**:`/root/.openclaw/workspace/poly39-relayer/server.js`(Node,systemd `poly39-relayer.service`,listen `127.0.0.1:8795`)
  - `POST /relay-buy { buyer, numbersList, deadline, v, r, s }` → `c.methods.buyMultipleTicketsFor(...)` 代送並付 gas
  - 先 `eth.call` 模擬 → 再送;含 per-IP 限流、簽名去重、參數檢核、inflight 上限;私鑰在 `.env`(600)
- **nginx**:`location /relay/ { proxy_pass http://127.0.0.1:8795/; }`(同源轉發)
- **前端**:`relayBuy()` → 簽名 → POST `/relay/relay-buy` → 顯示「代送中…」

**✅ 關鍵確認 [實測]**:Polygon USDT(`0xc2132D…8e8F`)**支援 EIP-2612 permit** — `DOMAIN_SEPARATOR()` 有回值、`nonces(addr)` 可用。所以同一套可行。

### B-1 合約改動(XOIOV5)

```solidity
interface IERC20Permit {
    function permit(address owner, address spender, uint256 value, uint256 deadline,
                    uint8 v, bytes32 r, bytes32 s) external;
}

// 代買:任何人可代客戶送出(客戶只離線簽名,不花 gas / 不需 POL)
function buyMultipleBetsFor(
    address buyer,
    uint256[] calldata amounts,
    uint8[]   calldata choices,
    uint256 deadline, uint8 v, bytes32 r, bytes32 s
) external {
    require(amounts.length == choices.length, "Length mismatch");
    require(amounts.length > 0 && amounts.length <= MAX_BATCH, "Batch size");
    uint256 total = 0;
    for (uint256 i = 0; i < amounts.length; i++) total += amounts[i];
    IERC20Permit(USDT_ADDRESS).permit(buyer, address(this), total, deadline, v, r, s);
    _placeBetsFor(buyer, amounts, choices);   // 重構 _placeBets,改成吃 buyer 參數
}
```
- 直接下注的 `bet()` / `buyMultipleBets()`(自付 gas)保留,兩者共用 `_placeBetsFor` → **語意保證一致**、所有限制相同。
- 限制照舊套用(minBet/maxBet/批次/冷卻/每日/池子上限)。

### B-2 代送服務(新 `xoio-hash-relayer`)

沿用 poly39-relayer 骨架,端點改:
```
POST /relay-buy  { buyer, amounts:[...], choices:[...], deadline, v, r, s } → { ok, txHash }
GET  /health
```
檢核:address 格式、`choices ∈ [0,17]`、`amounts ∈ [minBet,maxBet]`、長度 ≤20、deadline 30 分內、v/r/s 格式、簽名去重、per-IP 限流、inflight 上限、`eth.call` 先模擬。
- systemd:`xoio-hash-relayer.service`,listen `127.0.0.1:8796`
- 私鑰:獨立 `.env`(600),需備 POL 付 gas

### B-3 nginx(xoio.io)
```nginx
location /relay-hash/ {
    limit_req zone=genreq burst=20 nodelay;
    proxy_pass http://127.0.0.1:8796/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_read_timeout 60s;
}
```

### B-4 前端(`hashguess.html`)
- 新增 `relayBuy()`:組 `amounts/choices` → 用 USDT 的 EIP-712 domain 簽 permit → `POST /relay-hash/relay-buy` → 顯示「簽名完成,代送中…」→ 收到 txHash 後顯示結果。
- 代買路徑**移除 approve 流程**(同 3U:`gasless relay needs no approval`)。
- 保留原本「自己付 gas」的下注路徑當備援。

### B-5 安全 / 營運
- relayer 私鑰隔離(600)、POL 餘額監控;模擬優先、限流、去重。
- 合約端限制(Part A)才是真正的防線;代買只是體驗。

---

## 落地步驟(需 John 確認)

1. 拍板 Part A 參數值。
2. 寫 XOIOV5 合約(代買 + A-2 三項)→ 測試網驗證 → **用你的 owner key 部署 + Polygonscan 驗證**。
3. 起 `xoio-hash-relayer` + nginx `/relay-hash/` + systemd。
4. 前端接代買、切到 V5 合約地址。
5. 端到端測試(手機 WalletConnect + 桌機)。

> 動合約 / 部署 / 發交易都需要你明確同意,我不會自作主張。
