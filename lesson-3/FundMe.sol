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

    AggregatorV3Interface internal dataFeed;

    // 1 ETH 的美元价格（8 位小数）
    uint256 public ethPrice;

    constructor() {
        // sepolia testnet
        dataFeed = AggregatorV3Interface(
            0x694AA1769357215DE4FAC081bf1f309aDC325306
        );
    }

    function fund() external payable {
        require(convertEthToUsd(msg.value) >= MINIMUM_VALUE, "Send more ETH");
        fundersToAmount[msg.sender] = msg.value;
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
}