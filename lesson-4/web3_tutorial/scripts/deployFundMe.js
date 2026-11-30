// import ethers.js
// create main function
// execute main function

const { ethers } = require("hardhat")

async function main() {
    // create factory 
    const fundMeFactory = await ethers.getContractFactory("FundMe")
    console.log("contract deploying")
    // deploy contract from factory（构造参数 lockTime = 300 秒）
    const fundMe = await fundMeFactory.deploy(300)
    await fundMe.waitForDeployment()
    console.log(`contract has been deployed successfully, contract address is ${fundMe.target}`);

    // 注意：hardhat.config.js 的 sepolia 网络最好写上 chainId: 11155111 + ETHERSCAN_API_KEY存在
    if (hre.network.config.chainId == 11155111 
        && process.env.ETHERSCAN_API_KEY) {
        // 等 5 个区块确认，避免 Etherscan 还没索引到 bytecode 就去 verify
        console.log("Waiting for 5 confirmations")
        await fundMe.deploymentTransaction().wait(5)
        //验证合约
        await verifyFundMe(fundMe.target, [300])
    } else {
        console.log("verification skipped..")
    }

    // init 2 accounts
    const [firstAccount, secondAccount] = await ethers.getSigners()

    // fund contract with first account （使用 firstAccount）
    const fundTx = await fundMe.fund({value: ethers.parseEther("0.5")})
    await fundTx.wait() // 等待交易确认

    console.log(`2 accounts are ${firstAccount.address} and ${secondAccount.address}`)

    // check balance of contract 
    const balanceOfContract = await ethers.provider.getBalance(fundMe.target) // 获取合约余额
    console.log(`Balance of the contract is ${balanceOfContract}`)

    // fund contract with second account （使用 connect 方法切换到 secondAccount）
    console.log(`Funding contract with second account ${secondAccount.address}`)
    const fundTxWithSecondAccount = await fundMe.connect(secondAccount).fund({value: ethers.parseEther("0.5")})
    await fundTxWithSecondAccount.wait()

    // check balance of contract （检查 secondAccount 是否成功 fund 了 0.5 ETH）
    const balanceOfContractAfterSecondFund = await ethers.provider.getBalance(fundMe.target)
    console.log(`Balance of the contract is ${balanceOfContractAfterSecondFund}`)

    // check mapping  （检查 firstAccount 和 secondAccount 是否成功 fund 了 0.5 ETH）
    const firstAccountbalanceInFundMe = await fundMe.fundersToAmount(firstAccount.address)
    const secondAccountbalanceInFundMe = await fundMe.fundersToAmount(secondAccount.address)
    console.log(`Balance of first account ${firstAccount.address} is ${firstAccountbalanceInFundMe}`)
    console.log(`Balance of second account ${secondAccount.address} is ${secondAccountbalanceInFundMe}`)
    console.log("FundMe contract checked successfully")



}

// 调用 hardhat-verify 插件，把源码提交到 Etherscan
async function verifyFundMe(fundMeAddr, args) {
    await hre.run("verify:verify", {
        address: fundMeAddr,
        constructorArguments: args,
    });
}

main().then().catch(error => {
    console.error(error)
    process.exit(1)
})
