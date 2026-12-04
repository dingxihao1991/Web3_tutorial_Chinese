/**
 * ============================================================
 * 学习笔记（精简版）：钱包怎么连、合约怎么调
 * ============================================================
 * 本文件不挂页面，只用来看懂原理。真正运行的代码在 app.js。
 *
 * 记住三样东西：
 *   地址 = 合约在哪
 *   ABI  = 合约有哪些函数
 *   钱包 = MetaMask，负责弹窗、签名、发交易
 */

// ---------- 1. 连接钱包 ----------
// MetaMask 会往页面注入 window.ethereum
async function connectWallet() {
  // 向钱包要账户，会弹授权框
  const accounts = await window.ethereum.request({
    method: "eth_requestAccounts",
  });
  const account = accounts[0]; // 例如 0xaa75...
  return account;
}

// 刷新后静默恢复（不弹窗）：用 eth_accounts
// const accounts = await window.ethereum.request({ method: "eth_accounts" });


// ---------- 2. 用 ethers 接到合约 ----------
async function getFundMe() {
  // BrowserProvider：接上 MetaMask
  const provider = new ethers.BrowserProvider(window.ethereum);
  // Signer：当前账户，能发交易
  const signer = await provider.getSigner();
  // Contract：地址 + ABI + signer
  const fundMe = new ethers.Contract(
    window.APP_CONFIG.FUNDME_ADDRESS,
    window.APP_CONFIG.FUNDME_ABI,
    signer
  );
  return { provider, fundMe };
}


// ---------- 3. 读数据（不改链，一般不弹窗）----------
async function readStatus(fundMe, account, provider) {
  const start = await fundMe.deploymentTimestamp(); // 开始时间，0=未开
  const lock = await fundMe.lockTime();             // 持续秒数
  const success = await fundMe.getFundSuccess();    // Owner 是否已提取
  const myFund = await fundMe.fundersToAmountMap(account); // 我的募资额度(wei)
  const bal = await provider.getBalance(window.APP_CONFIG.FUNDME_ADDRESS);

  // 倒计时大家看到一样：都用链上 start + lock，不是各自本地随便计时
  const end = Number(start) + Number(lock);
  const left = Math.max(0, end - Math.floor(Date.now() / 1000));
  return { success, myFund, bal, left };
}


// ---------- 4. 写数据（会弹 MetaMask，要付 gas）----------

// Owner 开启活动
async function startActivity(fundMe, seconds) {
  const tx = await fundMe.startActivity(seconds);
  await tx.wait(); // 等上链
}

// 募资：ETH 放在 value 里，不是函数参数
async function fund(fundMe, ethStr) {
  const tx = await fundMe.fund({
    value: ethers.parseEther(ethStr), // "0.1" → wei
  });
  await tx.wait();
}

// 退款（仅活动进行中）
async function refund(fundMe) {
  const tx = await fundMe.refund();
  await tx.wait();
}

// Owner 提取：先绑定 FT，再提款（页面 doGetFund 就是这两步）
async function getFund(fundMe) {
  await (await fundMe.setErc20Addr(window.APP_CONFIG.FT_ADDRESS)).wait();
  await (await fundMe.getFund()).wait(); // 之后 getFundSuccess = true
}

// 领取 FT：1 ETH 额度 = 1000 FT；必须先 getFund 成功
async function mintFt(ft, fundMe, account) {
  const myFund = await fundMe.fundersToAmountMap(account);
  const amount = myFund * 1000n; // FT 数量（wei）
  const tx = await ft.mint(amount);
  await tx.wait();
}


// ---------- 5. 业务流程（对照合约）----------
/**
 * 1. 部署 FundMe（无参）→ 部署 FT(fundMe地址) → 填进 config.js
 * 2. Owner：startActivity(60)
 * 3. 用户：fund({ value })
 * 4. 窗口内可 refund；窗口结束后不能退
 * 5. Owner：setErc20Addr + getFund
 * 6. 用户：mint（活动结束还不够，必须第 5 步完成）
 *
 * 常见坑：
 * - 没 getFund 就点领取 → getFundSuccess 还是 false
 * - 没 setErc20Addr → mint 报没权限
 * - Remix 调非 payable 时 VALUE 忘了改成 0
 */
