const { buildModule } = require("@nomicfoundation/hardhat-ignition/modules");
const { network } = require("hardhat");

// Chainlink ETH/USD 价格源（sepolia 测试网，8 位小数）
const SEPOLIA_ETH_USD_FEED = "0x694AA1769357215DE4FAC081bf1f309aDC325306";

// 本地 Mock 的初始价格：2000 USD（8 位小数）
const MOCK_ETH_PRICE = 2000n * 10n ** 8n;

module.exports = buildModule("FundMeModule", (m) => {
  // 锁定期（秒），默认 1 天；部署时可用 --parameters 覆盖
  const lockTime = m.getParameter("lockTime", 60 * 60 * 24);

  let dataFeed;
  if (network.name === "sepolia") {
    // 真实网络：直接用 Chainlink 部署好的价格源
    dataFeed = SEPOLIA_ETH_USD_FEED;
  } else {
    // 本地网络：先部署一个 Mock 价格源，再把地址传给 FundMe
    dataFeed = m.contract("MockV3Aggregator", [8, MOCK_ETH_PRICE]);
  }

  const fundMe = m.contract("FundMe", [lockTime, dataFeed]);

  return { fundMe };
});
