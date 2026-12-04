//SPDX-License-Identifier: MIT

pragma solidity ^0.8.20;

// FundMe
// 1. 让FundMe的参与者，基于 mapping 来领取相应数量的通证
// 2. 让FundMe的参与者，transfer 通证
// 3. 在使用完成以后，需要burn 通证

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {FundMe} from "./FundMe3.sol";

contract FundTokenERC20 is ERC20 {
    // 1 ETH（1e18 wei）可兑换 1000 FT（1000e18 wei）=> FT数量 = ETH_wei * 1000
    uint256 public constant FT_PER_ETH = 1000;

    FundMe fundMe;
    constructor(address fundMeAddr) ERC20("FundToken", "FT") {
        fundMe = FundMe(fundMeAddr);
    }

    // amountToMint：要铸造的 FT 数量（含 18 位小数，即 FT_wei）
    function mint(uint256 amountToMint) public {
        require(amountToMint > 0, "amount is zero");
        require(amountToMint % FT_PER_ETH == 0, "amount must be multiple of rate");

        // 换算成需要扣减的募资 ETH 额度（wei）
        uint256 ethNeeded = amountToMint / FT_PER_ETH;
        uint256 funded = fundMe.fundersToAmountMap(msg.sender);
        require(funded >= ethNeeded, "You cannot mint this many tokens");
        require(fundMe.getFundSuccess(), "The fundme is not completed yet");

        // 先扣额度再铸造，避免重复领取
        fundMe.setFunderToAmount(msg.sender, funded - ethNeeded);
        _mint(msg.sender, amountToMint);
    }

    function claim(uint256 amountToClaim) public {
        // complete cliam
        require(balanceOf(msg.sender) >= amountToClaim, "You dont have enough ERC20 tokens");
        require(fundMe.getFundSuccess(), "The fundme is not completed yet");
        /*to add */
        // burn amountToClaim Tokens       
        _burn(msg.sender, amountToClaim);
    }
}