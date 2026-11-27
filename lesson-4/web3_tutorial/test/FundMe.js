const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");

const { parseEther } = ethers;

const PRICE_FEED_DECIMALS = 8;
const INITIAL_ETH_PRICE = 2000n * 10n ** 8n; // 1 ETH = 2000 USD（8 位小数）
const LOCK_TIME = 60 * 60 * 24; // 锁定期 1 天（秒）

// 每个用例都会通过 loadFixture 在同一个快照上部署，互不影响
async function deployFundMeFixture() {
  const [owner, funder] = await ethers.getSigners();

  // 本地网络没有 Chainlink 价格源，先部署 Mock
  const mock = await ethers.deployContract("MockV3Aggregator", [
    PRICE_FEED_DECIMALS,
    INITIAL_ETH_PRICE,
  ]);
  await mock.waitForDeployment();

  const fundMe = await ethers.deployContract("FundMe", [LOCK_TIME, await mock.getAddress()]);
  await fundMe.waitForDeployment();

  return { owner, funder, mock, fundMe };
}

describe("FundMe", function () {
  it("部署者成为 owner，并正确记录锁定期", async function () {
    const { fundMe, owner } = await loadFixture(deployFundMeFixture);
    expect(await fundMe.owner()).to.equal(owner.address);
    expect(await fundMe.lockTime()).to.equal(LOCK_TIME);
  });

  it("出资少于 100 USD 时失败", async function () {
    const { fundMe, funder } = await loadFixture(deployFundMeFixture);
    // 2000 USD/ETH 时，100 USD = 0.05 ETH；这里只转 0.01 ETH（20 USD）
    await expect(fundMe.connect(funder).fund({ value: parseEther("0.01") }))
      .to.be.revertedWith("Send more ETH");
  });

  it("出资成功后记录金额，多次出资累加", async function () {
    const { fundMe, funder } = await loadFixture(deployFundMeFixture);
    await fundMe.connect(funder).fund({ value: parseEther("0.1") }); // 200 USD
    await fundMe.connect(funder).fund({ value: parseEther("0.1") });
    expect(await fundMe.fundersToAmount(funder.address)).to.equal(parseEther("0.2"));
  });

  it("锁定期结束后不能再出资", async function () {
    const { fundMe, funder } = await loadFixture(deployFundMeFixture);
    await time.increase(LOCK_TIME + 1);
    await expect(fundMe.connect(funder).fund({ value: parseEther("0.1") }))
      .to.be.revertedWith("window is closed");
  });

  it("锁定期结束前不能退款", async function () {
    const { fundMe, funder } = await loadFixture(deployFundMeFixture);
    await fundMe.connect(funder).fund({ value: parseEther("0.1") });
    await expect(fundMe.connect(funder).refund()).to.be.revertedWith("window is not closed");
  });

  it("未达到目标时，锁定期后投资人可以退款", async function () {
    const { fundMe, funder } = await loadFixture(deployFundMeFixture);
    await fundMe.connect(funder).fund({ value: parseEther("0.1") }); // 200 USD < 1000 USD
    await time.increase(LOCK_TIME + 1);

    const balanceBefore = await ethers.provider.getBalance(funder.address);
    await fundMe.connect(funder).refund();

    expect(await fundMe.fundersToAmount(funder.address)).to.equal(0);
    // 余额增加 0.1 ETH，扣除少量 gas
    expect(await ethers.provider.getBalance(funder.address)).to.be.closeTo(
      balanceBefore + parseEther("0.1"),
      parseEther("0.001")
    );
  });

  it("未达到目标时，owner 不能提款", async function () {
    const { fundMe, owner, funder } = await loadFixture(deployFundMeFixture);
    await fundMe.connect(funder).fund({ value: parseEther("0.1") });
    await time.increase(LOCK_TIME + 1);
    await expect(fundMe.connect(owner).getFund()).to.be.revertedWith("Target is not reached");
  });

  it("达到目标时，锁定期后 owner 可以提走全部资金", async function () {
    const { fundMe, owner, funder } = await loadFixture(deployFundMeFixture);
    // 目标 1000 USD，2000 USD/ETH → 0.5 ETH 即达标
    await fundMe.connect(funder).fund({ value: parseEther("0.5") });
    await time.increase(LOCK_TIME + 1);

    await fundMe.connect(owner).getFund();
    expect(await ethers.provider.getBalance(await fundMe.getAddress())).to.equal(0);
  });

  it("非 owner 不能提款", async function () {
    const { fundMe, funder } = await loadFixture(deployFundMeFixture);
    await fundMe.connect(funder).fund({ value: parseEther("0.5") });
    await time.increase(LOCK_TIME + 1);
    await expect(fundMe.connect(funder).getFund()).to.be.revertedWith(
      "Only owner can call this function"
    );
  });
});
