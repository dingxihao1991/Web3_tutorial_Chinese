/**
 * ============================================================
 * 配置文件：合约地址 + ABI + 网络信息
 * ============================================================
 *
 * 你在 Remix 部署成功后，只需要改本文件里的「地址」。
 * ABI 一般不用改（除非你改了合约函数名 / 参数）。
 *
 * 重要：为了让前端能读「剩余时间」，请在 Remix 里把 FundMe 的这两个变量改成 public：
 *   uint256 public deploymentTimestamp;
 *   uint256 public lockTime;
 * 改成 public 后，Solidity 会自动生成同名 getter，ABI 里已包含它们。
 */

window.APP_CONFIG = {
  // ---------- 网络：Sepolia 测试网 ----------
  // 十进制 chainId = 11155111，十六进制 = 0xaa36a7
  SEPOLIA_CHAIN_ID_HEX: "0xaa36a7",
  SEPOLIA_CHAIN_ID_DEC: 11155111,
  SEPOLIA_RPC_URL: "https://rpc.sepolia.org",
  SEPOLIA_EXPLORER: "https://sepolia.etherscan.io",

  // ---------- 合约地址（Remix 部署后粘贴到这里）----------
  // 例：FUNDME_ADDRESS: "0x1234abcd...."
  FUNDME_ADDRESS: "",
  // FundTokenERC20 部署时构造函数要传入 FundMe 地址
  FT_ADDRESS: "",

  /**
   * FundMe ABI（根据 lesson-3/FundMe3.sol 整理）
   * 只列出前端会用到的函数即可，ethers 不需要完整 ABI。
   */
  FUNDME_ABI: [
    // 读：owner 地址
    {
      type: "function",
      name: "owner",
      stateMutability: "view",
      inputs: [],
      outputs: [{ name: "", type: "address" }],
    },
    // 读：是否已提取成功（领取 FT 的前置条件）
    {
      type: "function",
      name: "getFundSuccess",
      stateMutability: "view",
      inputs: [],
      outputs: [{ name: "", type: "bool" }],
    },
    // 读：某地址累计募资的 ETH（单位 wei）
    {
      type: "function",
      name: "fundersToAmountMap",
      stateMutability: "view",
      inputs: [{ name: "", type: "address" }],
      outputs: [{ name: "", type: "uint256" }],
    },
    // 读：部署时间（秒）—— 变量需改成 public
    {
      type: "function",
      name: "deploymentTimestamp",
      stateMutability: "view",
      inputs: [],
      outputs: [{ name: "", type: "uint256" }],
    },
    // 读：锁定期时长（秒）—— 变量需改成 public
    {
      type: "function",
      name: "lockTime",
      stateMutability: "view",
      inputs: [],
      outputs: [{ name: "", type: "uint256" }],
    },
    // 读：最近一次换算用到的 ETH 美元价（8 位小数）
    {
      type: "function",
      name: "ethPrice",
      stateMutability: "view",
      inputs: [],
      outputs: [{ name: "", type: "uint256" }],
    },
    // 写：活动期间募资，需附带 msg.value（ETH）
    {
      type: "function",
      name: "fund",
      stateMutability: "payable",
      inputs: [],
      outputs: [],
    },
    // 写：活动期间退款
    {
      type: "function",
      name: "refund",
      stateMutability: "nonpayable",
      inputs: [],
      outputs: [],
    },
    // 写：活动结束后，仅 owner 提取合约余额
    {
      type: "function",
      name: "getFund",
      stateMutability: "nonpayable",
      inputs: [],
      outputs: [],
    },
    // 写：owner 绑定 FT 合约地址（部署后在 Remix 调一次即可）
    {
      type: "function",
      name: "setErc20Addr",
      stateMutability: "nonpayable",
      inputs: [{ name: "_erc20Addr", type: "address" }],
      outputs: [],
    },
  ],

  /**
   * FundTokenERC20 ABI（根据 lesson-3/FundTokenERC20.sol 整理）
   * mint 的 amount 单位与 fundersToAmountMap 相同（wei），链上是 1:1 铸造。
   */
  FT_ABI: [
    {
      type: "function",
      name: "name",
      stateMutability: "view",
      inputs: [],
      outputs: [{ name: "", type: "string" }],
    },
    {
      type: "function",
      name: "symbol",
      stateMutability: "view",
      inputs: [],
      outputs: [{ name: "", type: "string" }],
    },
    {
      type: "function",
      name: "decimals",
      stateMutability: "view",
      inputs: [],
      outputs: [{ name: "", type: "uint8" }],
    },
    {
      type: "function",
      name: "balanceOf",
      stateMutability: "view",
      inputs: [{ name: "account", type: "address" }],
      outputs: [{ name: "", type: "uint256" }],
    },
    // 按募资额度铸造 FT（需 getFundSuccess == true）
    {
      type: "function",
      name: "mint",
      stateMutability: "nonpayable",
      inputs: [{ name: "amountToMint", type: "uint256" }],
      outputs: [],
    },
    // 销毁已持有的 FT
    {
      type: "function",
      name: "claim",
      stateMutability: "nonpayable",
      inputs: [{ name: "amountToClaim", type: "uint256" }],
      outputs: [],
    },
  ],
};
