//SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {AggregatorV3Interface} from "@chainlink/contracts/src/v0.8/shared/interfaces/AggregatorV3Interface.sol";

// 1. 创建一个收款函数
// 2. 记录投资人并且查看
// 3. 在锁定期内，达到目标值，生产商可以提款
// 4. 在锁定期内，没有达到目标值，投资人在锁定期以后退款

contract FundMe {
    mapping(address => uint256) public fundersToAmount;

    // uint256 constant MINIMUM_VALUE = 1 * 10 ** 18; //wei
    uint256 constant MINIMUM_VALUE = 100 * 10 ** 18; //USD

    uint256 constant TARGET = 1000 * 10 ** 18;  //1000 usd

    address public owner; //部署合约的钱包

    AggregatorV3Interface internal dataFeed;

    // 1 ETH 的美元价格（8 位小数）
    uint256 public ethPrice;

    uint256 deploymentTimestamp; //部署时间，单位秒
    uint256 lockTime; //秒，用户自己锁定时间

    address erc20Addr;

    bool public getFundSuccess = false;

    constructor(uint256 _lockTime) {
        // sepolia testnet
        dataFeed = AggregatorV3Interface(0x694AA1769357215DE4FAC081bf1f309aDC325306);
        owner = msg.sender; //构造函数执行时 msg.sender 就是部署者
        deploymentTimestamp = block.timestamp; // 合约交易所在的区块的时间
        lockTime = _lockTime;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner can call this function");
        _;
    }


    modifier windowClosed() {
        require(block.timestamp >= deploymentTimestamp + lockTime, "window is not closed");
        _;
    }

    function setFunderToAmount(address funder, uint256 amountToUpdate) external {
        require(msg.sender == erc20Addr, "you do not have permission to call this funtion");
        fundersToAmount[funder] = amountToUpdate;
    }

    function setErc20Addr(address _erc20Addr) public onlyOwner {
        erc20Addr = _erc20Addr;
    }
    
    //require(条件, "消息") 只在条件为 false 时 revert 并回滚；为 true 时继续执行，消息不消耗 gas 中的存储（仅 revert 时返回）。
    function fund() external payable {
        require(convertEthToUsd(msg.value) >= MINIMUM_VALUE, "Send more ETH");
        //在锁定期内
        require(block.timestamp < deploymentTimestamp + lockTime, "window is closed");
        fundersToAmount[msg.sender] += msg.value; // 累加，多次捐款不会覆盖
    }

    // eth数量 *  1 ETH 的美元价格 ， answer 就是 1 ETH 的美元价格 ， ethPrice / (10 ** 8) = 2500 * 10e8 / 10e8 = 2500 usd
    function convertEthToUsd(uint256 ethAmount) internal returns (uint256) {
        //eth 价格
        ethPrice = uint256(getChainlinkDataFeedLatestAnswer());
        return (ethAmount * ethPrice) / (10 ** 8);
    }

    function getChainlinkDataFeedLatestAnswer() public view returns (int256) {
        // prettier-ignore
        (
            /* uint80 roundID */,
             int256 answer,
            /*uint startedAt*/,
            /*uint timeStamp*/,
            /*uint80 answeredInRound*/
        ) = dataFeed.latestRoundData();
        return answer;
    }

    //退款
    function refund() external windowClosed{
        uint256 amount = fundersToAmount[msg.sender];
        require(amount != 0, "there is no fund for you");
        require(convertEthToUsd(address(this).balance) < TARGET,"Target is reached");

        // 先清零记账，再转账（CEI），防止重入
        fundersToAmount[msg.sender] = 0;

        (bool success, ) = payable(msg.sender).call{value: amount}("");
        require(success, "transfer tx failed");
    }

    //提取
    function getFund() external onlyOwner windowClosed{
        //如果目标没有达成，就会打印
        require(convertEthToUsd(address(this).balance) >= TARGET,"Target is not reached");
        //如果合约余额大于目标值就可以提取
        uint256 balance = address(this).balance;
        (bool success, ) = payable(msg.sender).call{value: balance}("");
        require(success, "transfer tx failed");
    }

    function transferOwnership(address newOwner) public onlyOwner {
        owner = newOwner;
    }
}
