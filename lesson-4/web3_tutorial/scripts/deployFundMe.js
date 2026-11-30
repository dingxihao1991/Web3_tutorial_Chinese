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

    // 注意：hardhat.config.js 的 sepolia 网络最好写上 chainId: 11155111，
    // 否则这里可能为 undefined
    if (hre.network.config.chainId == 11155111 
        && process.env.ETHERSCAN_API_KEY) {
        // 等 5 个区块确认，避免 Etherscan 还没索引到 bytecode 就去 verify
        console.log("Waiting for 5 confirmations")
        await fundMe.deploymentTransaction().wait(5)
        await verifyFundMe(fundMe.target, [300])
    } else {
        console.log("verification skipped..")
    }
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
