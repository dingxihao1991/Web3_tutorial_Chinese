// SPDX-License-Identifier: MIT
// 许可证声明：MIT 开源许可，编译器会把它写进字节码的 metadata
pragma solidity ^0.8.20;
// 指定编译器版本：需 >=0.8.20 且 <0.9.0（0.8 起算术默认带溢出检查）

// 合约定义：一个「买格子」的示例合约（100 个格子，每格可存一个颜色值）
contract BuyEarth {

    // 常量：购买一个格子的价格 0.001 ETH；constant 编译期写死，不占存储槽
    uint256 private constant PRICE = 0.001 ether;

    // 状态变量：合约所有者地址（部署者）；private 表示外部合约无法直接读取
    address private owner;

    // 状态变量：长度 100 的定长数组，squares[i] 记录第 i 个格子的颜色值
    uint [100] private squares;

    // 构造函数：仅在部署时执行一次；后面的数字是部署耗费的 gas 记录
    // 343418 gas 318800 gas
    constructor() {
        // 把部署者地址赋给 owner；msg.sender 即当前调用者（这里是部署者）
        owner = msg.sender;
    }

    // 公开只读函数：返回全部 100 个格子的颜色；view 表示不修改状态
    function getSquares() public view returns (uint[] memory) {
        // 在内存中新建长度为 100 的动态数组，作为返回值容器
        uint[] memory _squares = new uint[](100);

        // 循环遍历 0~99，把存储里的定长数组逐个拷贝到内存数组
        for (uint i = 0; i < 100; i++) {
            // 逐个赋值：从 storage（squares）读出写入 memory（_squares）
            _squares[i] = squares[i];
        }
        // for 循环结束

        // 返回内存数组；之所以拷贝是因为定长数组 uint[100] 不能直接作为返回值
        return _squares;
    }
    // getSquares 结束

    // 公开可支付函数：购买第 idx 个格子并写入颜色；payable 允许随交易转入 ETH
    function buySquare(uint8 idx, uint color) public payable {
        // 校验下标范围；注意 idx 是 uint8（无符号），idx >= 0 恒为真，这半句判断是多余的
        require(idx >= 0 && idx < 100, "Invalid index");

        // 校验支付金额：msg.value 是本次调用附带的 ETH，必须不低于 PRICE
        require(msg.value >= PRICE, "Insufficient payment");

        // 用 call 把收到的 ETH 全额转给 owner；返回 (是否成功, 返回数据)，后者忽略
        (bool sent, ) = owner.call{value: msg.value}("");
        // 转账失败则整笔交易回滚（revert），保证要么全成功要么全失败
        require(sent, "Failed to send Ether");

        // 写入状态：把第 idx 个格子的颜色更新为传入的 color
        squares[idx] = color;
    }
    // buySquare 结束
}
// 合约结束
