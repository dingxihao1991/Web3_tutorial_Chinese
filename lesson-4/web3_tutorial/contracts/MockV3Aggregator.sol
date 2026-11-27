//SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {AggregatorV3Interface} from "@chainlink/contracts/src/v0.8/shared/interfaces/AggregatorV3Interface.sol";

/**
 * 本地测试用的 Chainlink 价格预言机 Mock
 * sepolia 等真实网络上用的是 Chainlink 部署好的 ETH/USD 价格源，
 * 本地 hardhat 网络上没有这些合约，所以自己部署一个可以手动改价格的 Mock 来代替。
 */
contract MockV3Aggregator is AggregatorV3Interface {
    uint8 public override decimals;
    int256 private _answer;

    constructor(uint8 _decimals, int256 _initialAnswer) {
        decimals = _decimals;
        _answer = _initialAnswer;
    }

    // 手动修改价格，用来模拟价格波动
    function updateAnswer(int256 _newAnswer) external {
        _answer = _newAnswer;
    }

    function description() external pure override returns (string memory) {
        return "Mock ETH/USD price feed";
    }

    function version() external pure override returns (uint256) {
        return 1;
    }

    function getRoundData(
        uint80 _roundId
    )
        external
        view
        override
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)
    {
        return (_roundId, _answer, block.timestamp, block.timestamp, _roundId);
    }

    function latestRoundData()
        external
        view
        override
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)
    {
        return (1, _answer, block.timestamp, block.timestamp, 1);
    }
}
