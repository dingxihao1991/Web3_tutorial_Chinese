//SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {AggregatorV3Interface} from "@chainlink/contracts/src/v0.8/shared/interfaces/AggregatorV3Interface.sol";

// 1. 创建一个收款函数
// 2. 记录投资人并且查看
// 3. 活动结束后，生产商可以提款
// 4. 活动期间投资人可退款，活动结束后不可退款

contract FundMe {
    mapping(address => uint256) public fundersToAmount;

    // uint256 constant MINIMUM_VALUE = 1 * 10 ** 18; //wei
    uint256 constant MINIMUM_VALUE = 100 * 10 ** 18; //USD

    uint256 constant TARGET = 1000 * 10 ** 18;  //1000 usd

    address public owner; //部署合约的钱包

    AggregatorV3Interface internal dataFeed;

    // 1 ETH 的美元价格（8 位小数）
    uint256 public ethPrice;

    uint256 public deploymentTimestamp; //部署时间，单位秒（public 方便前端读剩余时间）
    uint256 public lockTime; //秒，用户自己锁定时间（public 方便前端读）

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
        // 只有 owner 可以调用这个函数
        require(msg.sender == owner, "Only owner can call this function");
        _;
    }


    modifier windowClosed() {
        // 活动结束后可以提款
        require(block.timestamp >= deploymentTimestamp + lockTime, "window is not closed");
        _;
    }

    // 设置投资人捐款金额，只有 ERC20 代币地址可以调用
    function setFunderToAmount(address funder, uint256 amountToUpdate) external {
        require(msg.sender == erc20Addr, "you do not have permission to call this funtion");
        fundersToAmount[funder] = amountToUpdate;
    }

    // 设置 ERC20 代币地址，只有 owner 可以调用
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

    // 只在锁定期内可以退款
    modifier onlyDuringWindow() {
        require(block.timestamp < deploymentTimestamp + lockTime, "window is closed");
        _;
    }

    // 退款：活动期间可退，活动结束不可退（由 onlyDuringWindow 保证）
    function refund() external onlyDuringWindow {
        uint256 amount = fundersToAmount[msg.sender];
        require(amount != 0, "there is no fund for you");
        // 不再校验是否达到 1000 USD，活动期间均可退款
        // require(convertEthToUsd(address(this).balance) < TARGET,"Target is reached");

        // 先清零记账，再转账（CEI），防止重入
        fundersToAmount[msg.sender] = 0;

        (bool success, ) = payable(msg.sender).call{value: amount}("");
        require(success, "transfer tx failed");
    }

    //提取
    function getFund() external onlyOwner windowClosed{
        // 合约金额必须到 1000 USD 的校验先注释掉
        // require(convertEthToUsd(address(this).balance) >= TARGET,"Target is not reached");
        uint256 balance = address(this).balance;
        getFundSuccess = true; // 标记募资成功，允许领取 FT
        (bool success, ) = payable(msg.sender).call{value: balance}("");
        require(success, "transfer tx failed");
    }

    function transferOwnership(address newOwner) public onlyOwner {
        owner = newOwner;
    }
}
