//SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {AggregatorV3Interface} from "@chainlink/contracts/src/v0.8/shared/interfaces/AggregatorV3Interface.sol";

// 1. 创建一个收款函数
// 2. 记录投资人并且查看
// 3. Owner 指定时长并开启活动；活动结束后可提款
// 4. 活动期间投资人可退款，活动结束后不可退款

contract FundMe {
    mapping(address => uint256) public fundersToAmountMap;

    uint256 constant MINIMUM_VALUE = 100 * 10 ** 18; //USD
    uint256 constant TARGET = 1000 * 10 ** 18;  //1000 usd（当前未强制使用）

    address public owner;

    AggregatorV3Interface internal dataFeed;

    uint256 public ethPrice;

    // 活动开始时间（秒）。为 0 表示尚未开启
    uint256 public deploymentTimestamp;
    // 活动持续时长（秒），由 Owner 在 startActivity 时指定
    uint256 public lockTime;

    address erc20Addr;

    bool public getFundSuccess = false;

    // 部署时不再传入时长；活动由 Owner 稍后开启
    constructor() {
        // sepolia testnet
        dataFeed = AggregatorV3Interface(0x694AA1769357215DE4FAC081bf1f309aDC325306);
        owner = msg.sender;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner can call this function");
        _;
    }

    modifier activityStarted() {
        require(deploymentTimestamp != 0, "activity not started");
        _;
    }

    modifier windowClosed() {
        require(deploymentTimestamp != 0, "activity not started");
        require(block.timestamp >= deploymentTimestamp + lockTime, "window is not closed");
        _;
    }

    modifier onlyDuringWindow() {
        require(deploymentTimestamp != 0, "activity not started");
        require(block.timestamp < deploymentTimestamp + lockTime, "window is closed");
        _;
    }

    /**
     * Owner 开启活动：传入持续秒数，从此刻开始计时
     * 只能开启一次
     */
    function startActivity(uint256 _lockTime) external onlyOwner {
        require(deploymentTimestamp == 0, "activity already started");
        require(_lockTime > 0, "lockTime must be > 0");
        lockTime = _lockTime;
        deploymentTimestamp = block.timestamp;
    }

    function setFunderToAmount(address funder, uint256 amountToUpdate) external {
        require(msg.sender == erc20Addr, "you do not have permission to call this funtion");
        fundersToAmountMap[funder] = amountToUpdate;
    }

    function setErc20Addr(address _erc20Addr) public onlyOwner {
        erc20Addr = _erc20Addr;
    }

    function fund() external payable onlyDuringWindow {
        // 单笔最低 100 USD 校验先注释掉
        // require(convertEthToUsd(msg.value) >= MINIMUM_VALUE, "Send more ETH");
        fundersToAmountMap[msg.sender] += msg.value;
    }

    function convertEthToUsd(uint256 ethAmount) internal returns (uint256) {
        ethPrice = uint256(getChainlinkDataFeedLatestAnswer());
        return (ethAmount * ethPrice) / (10 ** 8);
    }

    function getChainlinkDataFeedLatestAnswer() public view returns (int256) {
        (
            /* uint80 roundID */,
             int256 answer,
            /*uint startedAt*/,
            /*uint timeStamp*/,
            /*uint80 answeredInRound*/
        ) = dataFeed.latestRoundData();
        return answer;
    }

    function refund() external onlyDuringWindow {
        uint256 amount = fundersToAmountMap[msg.sender];
        require(amount != 0, "there is no fund for you");

        fundersToAmountMap[msg.sender] = 0;

        (bool success, ) = payable(msg.sender).call{value: amount}("");
        require(success, "transfer tx failed");
    }

    function getFund() external onlyOwner windowClosed {
        uint256 balance = address(this).balance;
        getFundSuccess = true;
        (bool success, ) = payable(msg.sender).call{value: balance}("");
        require(success, "transfer tx failed");
    }

    function transferOwnership(address newOwner) public onlyOwner {
        owner = newOwner;
    }
}
