require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config();

module.exports = {
  solidity: {
    version: "0.8.20",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  networks: {
    hardhat: {},
    sepolia: {
      url: process.env.SEPOLIA_RPC_URL || "",
      ...(process.env.SEPOLIA_PRIVATE_KEY ? { accounts: [process.env.SEPOLIA_PRIVATE_KEY] } : {}),
    },
  },
};
