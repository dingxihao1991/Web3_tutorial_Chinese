# FundMe Vue3 + MetaMask 前端

基于 `ui-prototype.html` 的 Sepolia 募资 DApp。用 CDN 引入 Vue3 与 ethers.js，连接 MetaMask，读写你在 Remix 部署的合约。

## 文件说明

| 文件 | 作用 |
|------|------|
| `index.html` | 页面结构与样式（对齐原型） |
| `config.js` | **你要改的地方**：合约地址、ABI、Sepolia 配置 |
| `app.js` | 钱包连接、读合约、发交易（注释较全，建议对照阅读） |
| `README.md` | 本说明 |

## 使用前准备

1. 浏览器安装 [MetaMask](https://metamask.io/)
2. MetaMask 添加 Sepolia，并领一些测试 ETH
3. 用 Remix 部署合约（见下一节）
4. 把地址填进 `config.js`

## Remix 部署检查清单

### 1. 部署 FundMe

- 合约内容可参考 `../FundMe3.sol`
- **务必**保证这两个变量是 `public`（前端要读剩余时间）：

```solidity
uint256 public deploymentTimestamp;
uint256 public lockTime;
```

- 构造函数参数 `_lockTime`：活动持续秒数，例如 `300`（5 分钟）
- Environment 选 `Injected Provider - MetaMask`，网络选 Sepolia
- 部署成功后复制合约地址 → 填到 `config.js` 的 `FUNDME_ADDRESS`

### 2. 部署 FundTokenERC20

- 参考 `../FundTokenERC20.sol`
- 构造函数传入上一步的 **FundMe 地址**
- 复制 FT 合约地址 → 填到 `config.js` 的 `FT_ADDRESS`

### 3. 绑定 FT 到 FundMe

在 Remix 已部署的 FundMe 上调用：

```text
setErc20Addr(你的 FT 地址)
```

否则参与者 `mint` 时无法扣减 `fundersToAmountMap`。

### 4. ABI 要不要改？

`config.js` 里已放好常用 ABI。若你在 Remix 改了函数名/参数，请到：

**Solidity Compiler → Compilation Details → ABI**

复制后替换 `FUNDME_ABI` / `FT_ABI`。

## 本地打开页面

不要用 `file://` 直接双击（部分环境会限制扩展或脚本）。在 `project` 目录起一个静态服务：

```bash
# 任选一种
npx --yes serve .
# 或
python -m http.server 8080
```

浏览器打开提示的地址（例如 `http://localhost:3000` 或 `http://localhost:8080`）。

## 前端操作流程

```text
连接 MetaMask（自动切 Sepolia）
        ↓
活动进行中：参与募资 / 申请退款
        ↓
活动结束后：Owner 点「提取合约余额」
        ↓
getFundSuccess = true 后：参与者「领取 FT 代币」
```

## 和钱包 / 合约交互的本质

前端**不会**自动部署合约。交互需要三样东西：

1. **合约地址**（Remix 部署后给你）
2. **ABI**（描述有哪些函数）
3. **MetaMask 签名**（用户确认交易）

对应代码（见 `app.js`）：

```js
const provider = new ethers.BrowserProvider(window.ethereum);
const signer = await provider.getSigner();
const fundMe = new ethers.Contract(地址, ABI, signer);
await fundMe.fund({ value: ethers.parseEther("0.05") });
```

## 业务规则（与当前合约一致）

| 阶段 | 募资 | 退款 | Owner 提取 | 领取 FT |
|------|------|------|------------|---------|
| 进行中 | 可以 | 可以 | 不可以 | 不可以 |
| 已结束 | 不可以 | 不可以 | 可以 | 提取成功后可以 |

- 最低参与额：合约侧约 **100 USD**（Chainlink 换算），不是前端写死的 0.1 ETH
- FT `mint`：额度与 `fundersToAmountMap` **wei 1:1**，页面「可领取」按 ETH 小数位展示

## 常见问题

**读取合约失败 / deploymentTimestamp 报错**  
Remix 合约里 `deploymentTimestamp`、`lockTime` 还没改成 `public`。

**募资一直失败 Send more ETH**  
金额折合美元不足 100，多加点 ETH 再试。

**领取 FT 失败 The fundme is not completed yet**  
Owner 还没成功调用 `getFund()`。

**mint 失败 you do not have permission**  
还没在 FundMe 上调用 `setErc20Addr(FT地址)`。
