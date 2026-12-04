/**
 * ============================================================
 * FundMe DApp — Vue3 + MetaMask + ethers.js
 * ============================================================
 *
 * 阅读顺序建议：
 *  1. connectWallet / ensureSepolia     —— 怎么连钱包、切 Sepolia
 *  2. getContracts / refreshStatus      —— 怎么读合约
 *  3. doFund / doRefund / doGetFund / doMintFt —— 怎么发交易
 *
 * MetaMask 会向页面注入 window.ethereum
 * ethers.js 用它创建 BrowserProvider，再拿到 Signer 发交易
 */

const { createApp } = Vue;

createApp({
  data() {
    return {
      // ----- 钱包状态 -----
      connected: false,
      account: "",           // 当前 MetaMask 账户，完整地址
      ownerAddress: "",      // 合约 owner
      isOwner: false,

      // ----- 链上读出来的活动状态 -----
      deploymentTimestamp: 0, // 秒
      lockTime: 0,            // 秒
      windowOpen: false,      // 是否仍在活动窗口内
      getFundSuccess: false,
      contractBalanceWei: 0n, // bigint，合约 ETH 余额（wei）
      myFundWei: 0n,          // 我的 fundersToAmountMap
      walletBalanceWei: 0n,
      ftBalanceWei: 0n,
      nowSec: Math.floor(Date.now() / 1000),

      // ----- 表单 / UI -----
      fundAmount: "",
      busy: false,
      busyAction: "",
      errorMsg: "",
      txStatus: "",
      history: [],

      // 倒计时定时器 id
      _timer: null,
    };
  },

  computed: {
    // config.js 是否填了 FundMe 地址
    configReady() {
      const addr = window.APP_CONFIG && window.APP_CONFIG.FUNDME_ADDRESS;
      return !!(addr && addr.startsWith("0x") && addr.length === 42);
    },
    ftConfigured() {
      const addr = window.APP_CONFIG && window.APP_CONFIG.FT_ADDRESS;
      return !!(addr && addr.startsWith("0x") && addr.length === 42);
    },
    walletLabel() {
      if (!this.connected) return "连接钱包";
      return this.shortAddr(this.account);
    },
    statusText() {
      if (!this.configReady || !this.deploymentTimestamp) return "未连接/未配置";
      return this.windowOpen ? "进行中" : "已结束";
    },
    statusClass() {
      if (!this.deploymentTimestamp) return "";
      return this.windowOpen ? "success" : "warn";
    },
    // 活动结束时间戳（秒）
    endTimestamp() {
      return Number(this.deploymentTimestamp) + Number(this.lockTime);
    },
    remainingSeconds() {
      if (!this.deploymentTimestamp) return 0;
      return Math.max(0, this.endTimestamp - this.nowSec);
    },
    remainingText() {
      if (!this.deploymentTimestamp) return "--";
      if (!this.windowOpen) return "00:00";
      return this.formatTime(this.remainingSeconds);
    },
    lockTimeText() {
      if (!this.lockTime) return "--";
      return this.lockTime + " 秒";
    },
    startTimeText() {
      if (!this.deploymentTimestamp) return "--";
      return new Date(Number(this.deploymentTimestamp) * 1000).toLocaleString();
    },
    contractBalanceEth() {
      return this.formatEth(this.contractBalanceWei);
    },
    walletEth() {
      return this.formatEth(this.walletBalanceWei);
    },
    myFundEth() {
      return this.formatEth(this.myFundWei);
    },
    // 链上 mint 按 wei 1:1，可领取数量用 ether 单位展示
    claimableFt() {
      return this.formatEth(this.myFundWei);
    },
    myFt() {
      return this.formatEth(this.ftBalanceWei);
    },

    // ----- 按钮可用性（对齐需求说明书）-----
    canFund() {
      return this.connected && this.configReady && this.windowOpen && !this.busy;
    },
    canRefund() {
      // 活动期间可退，结束后不可退；还要自己有募资额度
      return (
        this.connected &&
        this.configReady &&
        this.windowOpen &&
        this.myFundWei > 0n &&
        !this.busy
      );
    },
    canGetFund() {
      // 仅 Owner + 窗口已关闭 + 合约还有余额
      return (
        this.connected &&
        this.configReady &&
        this.isOwner &&
        !this.windowOpen &&
        this.contractBalanceWei > 0n &&
        !this.busy
      );
    },
    canMintFt() {
      // Owner 已 getFund 成功，且还有募资额度，且配置了 FT 地址
      return (
        this.connected &&
        this.ftConfigured &&
        this.getFundSuccess &&
        this.myFundWei > 0n &&
        !this.busy
      );
    },
    refundHintShow() {
      return true;
    },
    refundHint() {
      if (!this.connected) return "请先连接钱包";
      if (!this.windowOpen) return "活动已结束，不能退款";
      if (this.myFundWei <= 0n) return "活动进行中，但您暂无募资额度";
      return "活动进行中，可退款";
    },
  },

  // 页面加载后：若 MetaMask 已授权过，可尝试静默恢复；并启动每秒刷新倒计时
  async mounted() {
    this._timer = setInterval(() => {
      this.nowSec = Math.floor(Date.now() / 1000);
      // 倒计时跨过结束点时，自动再读一次链上状态
      if (this.deploymentTimestamp && this.windowOpen && this.remainingSeconds === 0) {
        this.refreshStatus();
      }
    }, 1000);

    if (window.ethereum) {
      // 监听用户在 MetaMask 里切换账户
      window.ethereum.on("accountsChanged", (accounts) => {
        if (!accounts || accounts.length === 0) {
          this.resetWallet();
        } else {
          this.account = accounts[0];
          this.connected = true;
          this.refreshStatus();
        }
      });
      // 监听用户切换链；切链后建议整页刷新最稳妥
      window.ethereum.on("chainChanged", () => {
        window.location.reload();
      });
    }
  },

  beforeUnmount() {
    if (this._timer) clearInterval(this._timer);
  },

  methods: {
    // =========================================================
    // 工具函数
    // =========================================================
    shortAddr(addr) {
      if (!addr) return "--";
      return addr.slice(0, 6) + "..." + addr.slice(-4);
    },

    formatEth(wei) {
      try {
        // ethers.formatEther 把 wei(bigint/string) 转成 "1.0" 这种 ETH 字符串
        return Number(ethers.formatEther(wei || 0n)).toFixed(4);
      } catch (e) {
        return "0.0000";
      }
    },

    formatTime(s) {
      const m = Math.floor(s / 60);
      const sec = s % 60;
      return String(m).padStart(2, "0") + ":" + String(sec).padStart(2, "0");
    },

    addHistory(type, amount, dir) {
      this.history.unshift({
        type,
        amount,
        dir,
        time: new Date().toLocaleTimeString(),
      });
      if (this.history.length > 8) this.history.pop();
    },

    /**
     * 把 ethers / MetaMask 抛出的错误转成可读中文
     * - 用户点拒绝：code 4001
     * - 合约 require 失败：shortMessage / reason
     */
    friendlyError(e) {
      if (!e) return "未知错误";
      if (e.code === 4001 || e.code === "ACTION_REJECTED") {
        return "你在 MetaMask 里拒绝了请求";
      }
      if (e.shortMessage) return e.shortMessage;
      if (e.reason) return e.reason;
      if (e.message) return e.message;
      return String(e);
    },

    resetWallet() {
      this.connected = false;
      this.account = "";
      this.isOwner = false;
      this.ownerAddress = "";
      this.walletBalanceWei = 0n;
      this.myFundWei = 0n;
      this.ftBalanceWei = 0n;
    },

    // =========================================================
    // 1. 连接钱包 + 切换 Sepolia
    // =========================================================

    /**
     * 点击「连接钱包」时调用
     * MetaMask 会弹出授权窗口，允许网站读取账户地址
     */
    async connectWallet() {
      this.errorMsg = "";
      this.txStatus = "";

      // 1) 检测有没有安装 MetaMask（或其它兼容钱包）
      if (!window.ethereum) {
        this.errorMsg = "未检测到 MetaMask，请先安装浏览器扩展后再试";
        return;
      }
      if (!this.configReady) {
        this.errorMsg = "请先在 config.js 填写 FUNDME_ADDRESS";
        return;
      }

      try {
        this.txStatus = "正在请求连接 MetaMask…";

        // 2) 请求账户授权。会弹出 MetaMask「连接」弹窗
        //    返回值是地址数组，例如 ["0xabc..."]
        const accounts = await window.ethereum.request({
          method: "eth_requestAccounts",
        });
        if (!accounts || accounts.length === 0) {
          throw new Error("未获取到账户");
        }

        // 3) 确保当前网络是 Sepolia，否则引导切换/添加
        await this.ensureSepolia();

        this.account = accounts[0];
        this.connected = true;
        this.txStatus = "钱包已连接：" + this.shortAddr(this.account);

        // 4) 读一遍链上状态，刷新 UI
        await this.refreshStatus();
      } catch (e) {
        this.errorMsg = this.friendlyError(e);
        this.txStatus = "连接失败";
      }
    },

    /**
     * 若当前不是 Sepolia，调用钱包切换；
     * 若钱包里还没有这条链，则添加 Sepolia 网络配置
     */
    async ensureSepolia() {
      const cfg = window.APP_CONFIG;
      const current = await window.ethereum.request({ method: "eth_chainId" });

      if (current === cfg.SEPOLIA_CHAIN_ID_HEX) {
        return; // 已经在 Sepolia，什么都不用做
      }

      this.txStatus = "正在切换到 Sepolia…";
      try {
        // 让 MetaMask 弹出「切换网络」
        await window.ethereum.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: cfg.SEPOLIA_CHAIN_ID_HEX }],
        });
      } catch (switchError) {
        // 4902 = 钱包里还没有这条链，需要先添加
        if (switchError.code === 4902) {
          await window.ethereum.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: cfg.SEPOLIA_CHAIN_ID_HEX,
                chainName: "Sepolia",
                nativeCurrency: { name: "SepoliaETH", symbol: "ETH", decimals: 18 },
                rpcUrls: [cfg.SEPOLIA_RPC_URL],
                blockExplorerUrls: [cfg.SEPOLIA_EXPLORER],
              },
            ],
          });
        } else {
          throw switchError;
        }
      }
    },

    // =========================================================
    // 2. 创建合约实例 + 读取状态
    // =========================================================

    /**
     * 每次发交易 / 读数据前，用当前钱包创建 provider、signer、合约对象
     *
     * BrowserProvider：包一层 window.ethereum，用来读链、发 RPC
     * Signer：代表「当前账户」，签名并发交易时必须用它
     * Contract：把地址 + ABI + signer/provider 绑在一起，就能直接 fundMe.fund()
     */
    async getContracts() {
      const cfg = window.APP_CONFIG;

      // 只读 / 发交易都从 MetaMask 走
      const provider = new ethers.BrowserProvider(window.ethereum);
      // getSigner() 对应当前授权账户
      const signer = await provider.getSigner();

      // 读操作用 provider 或 signer 都行；写操作必须用带 signer 的 Contract
      const fundMe = new ethers.Contract(cfg.FUNDME_ADDRESS, cfg.FUNDME_ABI, signer);

      let ft = null;
      if (this.ftConfigured) {
        ft = new ethers.Contract(cfg.FT_ADDRESS, cfg.FT_ABI, signer);
      }

      return { provider, signer, fundMe, ft };
    },

    /**
     * 从链上刷新页面展示的所有数据
     * 对应 Solidity：
     *   owner() / deploymentTimestamp() / lockTime()
     *   fundersToAmountMap(addr) / getFundSuccess()
     *   balanceOf(addr)（FT）
     *   以及 provider.getBalance(合约地址)
     */
    async refreshStatus() {
      if (!this.connected || !this.configReady) return;

      try {
        const cfg = window.APP_CONFIG;
        const { provider, fundMe, ft } = await this.getContracts();

        // ---- 读 FundMe 基本信息 ----
        // 注意：deploymentTimestamp / lockTime 必须在合约里是 public，否则这里会报错
        const [owner, deployedAt, lock, success, myFund] = await Promise.all([
          fundMe.owner(),
          fundMe.deploymentTimestamp(),
          fundMe.lockTime(),
          fundMe.getFundSuccess(),
          fundMe.fundersToAmountMap(this.account),
        ]);

        this.ownerAddress = owner;
        this.isOwner = owner.toLowerCase() === this.account.toLowerCase();
        this.deploymentTimestamp = Number(deployedAt);
        this.lockTime = Number(lock);
        this.getFundSuccess = success;
        this.myFundWei = myFund; // bigint

        this.nowSec = Math.floor(Date.now() / 1000);
        this.windowOpen = this.nowSec < this.endTimestamp;

        // ---- 读 ETH 余额 ----
        this.contractBalanceWei = await provider.getBalance(cfg.FUNDME_ADDRESS);
        this.walletBalanceWei = await provider.getBalance(this.account);

        // ---- 读 FT 余额（若配置了地址）----
        if (ft) {
          this.ftBalanceWei = await ft.balanceOf(this.account);
        } else {
          this.ftBalanceWei = 0n;
        }

        this.errorMsg = "";
      } catch (e) {
        this.errorMsg =
          "读取合约失败：" +
          this.friendlyError(e) +
          "。请确认地址正确，且 Remix 合约已把 deploymentTimestamp、lockTime 设为 public。";
      }
    },

    // =========================================================
    // 3. 写操作：募资 / 退款 / 提取 / 领取 FT
    // =========================================================

    /**
     * 参与募资 —— 调用 Solidity: fund() payable
     * 关键点：要把 ETH 作为交易的 value 带上
     */
    async doFund() {
      this.errorMsg = "";
      const eth = parseFloat(this.fundAmount);
      if (!eth || eth <= 0) {
        this.errorMsg = "请输入有效的 ETH 数量";
        return;
      }

      this.busy = true;
      this.busyAction = "fund";
      this.txStatus = "请在 MetaMask 确认募资交易…";

      try {
        const { fundMe } = await this.getContracts();

        // parseEther("0.05") => 50000000000000000n（wei）
        const valueWei = ethers.parseEther(String(this.fundAmount));

        // 这里会弹出 MetaMask：显示要发送的 ETH 数量和 gas
        const tx = await fundMe.fund({ value: valueWei });

        this.txStatus = "已提交，等待上链： " + tx.hash;
        // wait() 等到交易被打包进区块
        await tx.wait();

        this.addHistory("募资", "-" + Number(this.fundAmount).toFixed(4) + " ETH", "out");
        this.fundAmount = "";
        this.txStatus = "募资成功";
        await this.refreshStatus();
      } catch (e) {
        this.errorMsg = this.friendlyError(e);
        this.txStatus = "募资失败";
      } finally {
        this.busy = false;
        this.busyAction = "";
      }
    },

    /**
     * 申请退款 —— 调用 Solidity: refund()
     * 仅活动窗口内可成功；结束后合约会 revert "window is closed"
     */
    async doRefund() {
      this.errorMsg = "";
      this.busy = true;
      this.busyAction = "refund";
      this.txStatus = "请在 MetaMask 确认退款交易…";

      try {
        const amountEth = this.formatEth(this.myFundWei);
        const { fundMe } = await this.getContracts();
        const tx = await fundMe.refund();
        this.txStatus = "已提交，等待上链： " + tx.hash;
        await tx.wait();

        this.addHistory("退款", "+" + amountEth + " ETH", "in");
        this.txStatus = "退款成功";
        await this.refreshStatus();
      } catch (e) {
        this.errorMsg = this.friendlyError(e);
        this.txStatus = "退款失败";
      } finally {
        this.busy = false;
        this.busyAction = "";
      }
    },

    /**
     * Owner 提取合约余额 —— 调用 Solidity: getFund()
     * 成功后 getFundSuccess 变为 true，参与者才能 mint FT
     */
    async doGetFund() {
      this.errorMsg = "";
      this.busy = true;
      this.busyAction = "getFund";
      this.txStatus = "请在 MetaMask 确认提取交易…";

      try {
        const amountEth = this.formatEth(this.contractBalanceWei);
        const { fundMe } = await this.getContracts();
        const tx = await fundMe.getFund();
        this.txStatus = "已提交，等待上链： " + tx.hash;
        await tx.wait();

        this.addHistory("提取余额", "-" + amountEth + " ETH", "out");
        this.txStatus = "提取成功（getFundSuccess = true）";
        await this.refreshStatus();
      } catch (e) {
        this.errorMsg = this.friendlyError(e);
        this.txStatus = "提取失败";
      } finally {
        this.busy = false;
        this.busyAction = "";
      }
    },

    /**
     * 领取 FT —— 调用 Solidity: mint(amountToMint)
     * amount 单位与 fundersToAmountMap 相同（wei），合约按 1:1 铸造后扣减额度
     * 这里默认「一键领取全部可领额度」
     */
    async doMintFt() {
      this.errorMsg = "";
      if (!this.ftConfigured) {
        this.errorMsg = "请先在 config.js 填写 FT_ADDRESS";
        return;
      }

      this.busy = true;
      this.busyAction = "mint";
      this.txStatus = "请在 MetaMask 确认领取 FT 交易…";

      try {
        const amount = this.myFundWei; // 全部额度
        if (amount <= 0n) {
          throw new Error("没有可领取的额度");
        }

        const { ft } = await this.getContracts();
        const tx = await ft.mint(amount);
        this.txStatus = "已提交，等待上链： " + tx.hash;
        await tx.wait();

        this.addHistory("领取 FT", this.formatEth(amount) + " FT", "in");
        this.txStatus = "领取 FT 成功";
        await this.refreshStatus();
      } catch (e) {
        this.errorMsg = this.friendlyError(e);
        this.txStatus = "领取失败";
      } finally {
        this.busy = false;
        this.busyAction = "";
      }
    },
  },
}).mount("#app");
