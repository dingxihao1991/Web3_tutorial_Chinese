/**
 * ============================================================
 * FundMe DApp — Vue3 组合式 API (setup) + MetaMask + ethers.js
 * ============================================================
 *
 * 阅读顺序建议：
 *  1. connectWallet / ensureSepolia     —— 怎么连钱包、切 Sepolia
 *  2. getContracts / refreshStatus      —— 怎么读合约
 *  3. doFund / doRefund / doGetFund / doMintFt —— 怎么发交易
 *
 * 写法说明：
 *  - 使用 createApp({ setup() { ... } })，无构建工具也能跑 CDN Vue3
 *  - 状态用 ref，派生数据用 computed，生命周期用 onMounted / onBeforeUnmount
 *  - setup 里读写 ref 要加 .value；return 给模板后模板里不用写 .value
 */

const { createApp, ref, computed, onMounted, onBeforeUnmount } = Vue;

createApp({
  setup() {
    // ----- 钱包状态 -----
    const connected = ref(false);
    const account = ref("");
    const ownerAddress = ref("");
    const isOwner = ref(false);

    // ----- 链上活动状态 -----
    const deploymentTimestamp = ref(0); // 秒；0 = 未开启
    const lockTime = ref(0);
    const windowOpen = ref(false);
    const getFundSuccess = ref(false);
    const contractBalanceWei = ref(0n);
    const myFundWei = ref(0n);
    const walletBalanceWei = ref(0n);
    const ftBalanceWei = ref(0n);
    const nowSec = ref(Math.floor(Date.now() / 1000));

    // ----- 表单 / UI -----
    const lockTimeInput = ref("120");
    const fundAmount = ref("");
    const busy = ref(false);
    const busyAction = ref("");
    const errorMsg = ref("");
    const txStatus = ref("");
    const history = ref([]);

    // 倒计时定时器、选定的钱包 provider
    let timerId = null;
    const ethProvider = ref(null);

    // =========================================================
    // computed（模板里用到的派生状态）
    // =========================================================
    const configReady = computed(() => {
      const addr = window.APP_CONFIG && window.APP_CONFIG.FUNDME_ADDRESS;
      return !!(addr && addr.startsWith("0x") && addr.length === 42);
    });

    const ftConfigured = computed(() => {
      const addr = window.APP_CONFIG && window.APP_CONFIG.FT_ADDRESS;
      return !!(addr && addr.startsWith("0x") && addr.length === 42);
    });

    const walletLabel = computed(() => {
      if (!connected.value) return "连接钱包";
      return shortAddr(account.value);
    });

    const activityStarted = computed(() => Number(deploymentTimestamp.value) > 0);

    const statusText = computed(() => {
      if (!configReady.value) return "未配置地址";
      if (!connected.value) return "未连接钱包";
      if (!activityStarted.value) return "未开启";
      return windowOpen.value ? "进行中" : "已结束";
    });

    const statusClass = computed(() => {
      if (!activityStarted.value) return "";
      return windowOpen.value ? "success" : "warn";
    });

    const endTimestamp = computed(
      () => Number(deploymentTimestamp.value) + Number(lockTime.value)
    );

    const remainingSeconds = computed(() => {
      if (!activityStarted.value) return 0;
      return Math.max(0, endTimestamp.value - nowSec.value);
    });

    const remainingText = computed(() => {
      if (!activityStarted.value) return "--";
      if (!windowOpen.value) return "00:00";
      return formatTime(remainingSeconds.value);
    });

    const lockTimeText = computed(() => {
      if (!activityStarted.value) return "--";
      return lockTime.value + " 秒";
    });

    const startTimeText = computed(() => {
      if (!activityStarted.value) return "--";
      return new Date(Number(deploymentTimestamp.value) * 1000).toLocaleString();
    });

    const startBtnText = computed(() => {
      if (busyAction.value === "start") return "交易确认中…";
      if (activityStarted.value) return "活动已开启";
      return "开启活动";
    });

    const contractBalanceEth = computed(() => formatEth(contractBalanceWei.value));
    const walletEth = computed(() => formatEth(walletBalanceWei.value));
    const myFundEth = computed(() => formatEth(myFundWei.value));
    // 1 ETH = 1000 FT
    const claimableFt = computed(() => formatEth(myFundWei.value * 1000n));
    const myFt = computed(() => formatEth(ftBalanceWei.value));

    const canStartActivity = computed(
      () =>
        connected.value &&
        configReady.value &&
        isOwner.value &&
        !activityStarted.value &&
        !busy.value
    );

    const canFund = computed(
      () =>
        connected.value &&
        configReady.value &&
        activityStarted.value &&
        windowOpen.value &&
        !busy.value
    );

    const canRefund = computed(
      () =>
        connected.value &&
        configReady.value &&
        activityStarted.value &&
        windowOpen.value &&
        myFundWei.value > 0n &&
        !busy.value
    );

    const canGetFund = computed(
      () =>
        connected.value &&
        configReady.value &&
        isOwner.value &&
        activityStarted.value &&
        !windowOpen.value &&
        contractBalanceWei.value > 0n &&
        !busy.value
    );

    const canMintFt = computed(
      () =>
        connected.value &&
        ftConfigured.value &&
        getFundSuccess.value &&
        myFundWei.value > 0n &&
        !busy.value
    );

    const refundHintShow = computed(() => true);

    const refundHint = computed(() => {
      if (!connected.value) return "请先连接钱包";
      if (!activityStarted.value) return "活动尚未开启，不能退款";
      if (!windowOpen.value) return "活动已结束，不能退款";
      if (myFundWei.value <= 0n) return "活动进行中，但您暂无募资额度";
      return "活动进行中，可退款";
    });

    // =========================================================
    // 工具函数
    // =========================================================

    /**
     * 多钱包并存时优先挑 MetaMask，避免 OKX 劫持 window.ethereum
     * 导致 evmAsk.js Unexpected error
     */
    function pickWalletProvider() {
      const eth = window.ethereum;
      if (!eth) return null;

      if (Array.isArray(eth.providers) && eth.providers.length > 0) {
        const metamask = eth.providers.find(
          (p) => p && p.isMetaMask && !p.isOkxWallet && !p.isOkxUIWallet
        );
        if (metamask) {
          ethProvider.value = metamask;
          return metamask;
        }
        ethProvider.value = eth.providers[0];
        return ethProvider.value;
      }

      ethProvider.value = eth;
      return eth;
    }

    function getWalletProvider() {
      return ethProvider.value || pickWalletProvider();
    }

    function shortAddr(addr) {
      if (!addr) return "--";
      return addr.slice(0, 6) + "..." + addr.slice(-4);
    }

    function formatEth(wei) {
      try {
        return Number(ethers.formatEther(wei || 0n)).toFixed(4);
      } catch (e) {
        return "0.0000";
      }
    }

    function formatTime(s) {
      const m = Math.floor(s / 60);
      const sec = s % 60;
      return String(m).padStart(2, "0") + ":" + String(sec).padStart(2, "0");
    }

    function addHistory(type, amount, dir) {
      history.value.unshift({
        type,
        amount,
        dir,
        time: new Date().toLocaleTimeString(),
      });
      if (history.value.length > 8) history.value.pop();
    }

    function friendlyError(e) {
      if (!e) return "未知错误";
      if (e.code === 4001 || e.code === "ACTION_REJECTED") {
        return "你在 MetaMask 里拒绝了请求";
      }
      const raw = e.shortMessage || e.reason || e.message || String(e);
      if (/Unexpected error/i.test(raw) || /evmAsk/i.test(String(e.stack || ""))) {
        return (
          "钱包扩展冲突（常见于同时安装了 OKX/其它钱包）。" +
          "请在浏览器扩展里先禁用 OKX 等，只保留 MetaMask，刷新页面后再连接。"
        );
      }
      return raw;
    }

    function resetWallet() {
      connected.value = false;
      account.value = "";
      isOwner.value = false;
      ownerAddress.value = "";
      walletBalanceWei.value = 0n;
      myFundWei.value = 0n;
      ftBalanceWei.value = 0n;
    }

    // =========================================================
    // 1. 连接钱包 + 切换 Sepolia
    // =========================================================

    async function connectWallet() {
      errorMsg.value = "";
      txStatus.value = "";

      if (location.protocol === "file:") {
        const tip =
          "请不要直接双击打开 HTML。请在 project 目录运行：python -m http.server 8080 ，然后用浏览器打开 http://localhost:8080";
        errorMsg.value = tip;
        alert(tip);
        return;
      }

      const wallet = pickWalletProvider();
      if (!wallet) {
        const tip =
          "未检测到钱包扩展。请用已安装 MetaMask 的 Chrome/Edge 打开本页，并刷新后再点连接。";
        errorMsg.value = tip;
        alert(tip);
        return;
      }
      if (!configReady.value) {
        errorMsg.value = "请先在 config.js 填写 FUNDME_ADDRESS";
        alert(errorMsg.value);
        return;
      }

      try {
        txStatus.value =
          "正在请求连接钱包…（若装了多个钱包，代码会优先走 MetaMask；请看右上角弹窗）";

        // eth_requestAccounts：弹出授权框，返回地址数组
        const accounts = await wallet.request({
          method: "eth_requestAccounts",
        });
        if (!accounts || accounts.length === 0) {
          throw new Error("未获取到账户");
        }

        await ensureSepolia();

        account.value = accounts[0];
        connected.value = true;
        txStatus.value = "钱包已连接：" + shortAddr(account.value);

        await refreshStatus();
      } catch (e) {
        errorMsg.value = friendlyError(e);
        txStatus.value = "连接失败";
        alert("连接失败：" + errorMsg.value);
      }
    }

    async function ensureSepolia() {
      const cfg = window.APP_CONFIG;
      const wallet = getWalletProvider();
      const current = await wallet.request({ method: "eth_chainId" });

      if (current === cfg.SEPOLIA_CHAIN_ID_HEX) return;

      txStatus.value = "正在切换到 Sepolia…";
      try {
        await wallet.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: cfg.SEPOLIA_CHAIN_ID_HEX }],
        });
      } catch (switchError) {
        // 4902 = 钱包里还没有 Sepolia，先添加
        if (switchError.code === 4902) {
          await wallet.request({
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
    }

    // =========================================================
    // 2. 创建合约实例 + 读取状态
    // =========================================================

    async function getContracts() {
      const cfg = window.APP_CONFIG;
      const wallet = getWalletProvider();
      if (!wallet) throw new Error("钱包未连接");

      const provider = new ethers.BrowserProvider(wallet);
      const signer = await provider.getSigner();
      const fundMe = new ethers.Contract(cfg.FUNDME_ADDRESS, cfg.FUNDME_ABI, signer);

      let ft = null;
      if (ftConfigured.value) {
        ft = new ethers.Contract(cfg.FT_ADDRESS, cfg.FT_ABI, signer);
      }

      return { provider, signer, fundMe, ft };
    }

    async function refreshStatus() {
      if (!connected.value || !configReady.value) return;

      try {
        const cfg = window.APP_CONFIG;
        const { provider, fundMe, ft } = await getContracts();

        const [owner, deployedAt, lock, success, myFund] = await Promise.all([
          fundMe.owner(),
          fundMe.deploymentTimestamp(),
          fundMe.lockTime(),
          fundMe.getFundSuccess(),
          fundMe.fundersToAmountMap(account.value),
        ]);

        ownerAddress.value = owner;
        isOwner.value = owner.toLowerCase() === account.value.toLowerCase();
        deploymentTimestamp.value = Number(deployedAt);
        lockTime.value = Number(lock);
        getFundSuccess.value = success;
        myFundWei.value = myFund;

        nowSec.value = Math.floor(Date.now() / 1000);
        windowOpen.value =
          activityStarted.value && nowSec.value < endTimestamp.value;

        contractBalanceWei.value = await provider.getBalance(cfg.FUNDME_ADDRESS);
        walletBalanceWei.value = await provider.getBalance(account.value);

        // FT 单独读：地址填错或未部署时，不要让整个页面状态读取失败
        if (ft) {
          try {
            const code = await provider.getCode(cfg.FT_ADDRESS);
            if (!code || code === "0x") {
              ftBalanceWei.value = 0n;
              errorMsg.value =
                "FT_ADDRESS 在链上没有合约代码，请重新部署 FundTokenERC20 并更新 config.js";
            } else {
              ftBalanceWei.value = await ft.balanceOf(account.value);
              errorMsg.value = "";
            }
          } catch (ftErr) {
            ftBalanceWei.value = 0n;
            errorMsg.value = "读取 FT 失败：" + friendlyError(ftErr);
          }
        } else {
          ftBalanceWei.value = 0n;
          errorMsg.value = "";
        }
      } catch (e) {
        errorMsg.value =
          "读取 FundMe 失败：" +
          friendlyError(e) +
          "。请确认 FUNDME_ADDRESS 是最新部署的地址。";
      }
    }

    // =========================================================
    // 3. 写操作
    // =========================================================

    async function doStartActivity() {
      errorMsg.value = "";
      const seconds = parseInt(lockTimeInput.value, 10);
      if (!seconds || seconds <= 0) {
        errorMsg.value = "请输入有效的活动时长（秒）";
        return;
      }

      busy.value = true;
      busyAction.value = "start";
      txStatus.value = "请在 MetaMask 确认「开启活动」…";

      try {
        const { fundMe } = await getContracts();
        const tx = await fundMe.startActivity(seconds);
        txStatus.value = "已提交，等待上链： " + tx.hash;
        await tx.wait();

        addHistory("开启活动", seconds + " 秒", "in");
        txStatus.value = "活动已开启，持续 " + seconds + " 秒";
        await refreshStatus();
      } catch (e) {
        errorMsg.value = friendlyError(e);
        txStatus.value = "开启活动失败";
      } finally {
        busy.value = false;
        busyAction.value = "";
      }
    }

    async function doFund() {
      errorMsg.value = "";
      const eth = parseFloat(fundAmount.value);
      if (!eth || eth <= 0) {
        errorMsg.value = "请输入有效的 ETH 数量";
        return;
      }

      busy.value = true;
      busyAction.value = "fund";
      txStatus.value = "请在 MetaMask 确认募资交易…";

      try {
        const { fundMe } = await getContracts();
        const valueWei = ethers.parseEther(String(fundAmount.value));
        const tx = await fundMe.fund({ value: valueWei });

        txStatus.value = "已提交，等待上链： " + tx.hash;
        await tx.wait();

        addHistory("募资", "-" + Number(fundAmount.value).toFixed(4) + " ETH", "out");
        fundAmount.value = "";
        txStatus.value = "募资成功";
        await refreshStatus();
      } catch (e) {
        errorMsg.value = friendlyError(e);
        txStatus.value = "募资失败";
      } finally {
        busy.value = false;
        busyAction.value = "";
      }
    }

    async function doRefund() {
      errorMsg.value = "";
      busy.value = true;
      busyAction.value = "refund";
      txStatus.value = "请在 MetaMask 确认退款交易…";

      try {
        const amountEth = formatEth(myFundWei.value);
        const { fundMe } = await getContracts();
        const tx = await fundMe.refund();
        txStatus.value = "已提交，等待上链： " + tx.hash;
        await tx.wait();

        addHistory("退款", "+" + amountEth + " ETH", "in");
        txStatus.value = "退款成功";
        await refreshStatus();
      } catch (e) {
        errorMsg.value = friendlyError(e);
        txStatus.value = "退款失败";
      } finally {
        busy.value = false;
        busyAction.value = "";
      }
    }

    async function doGetFund() {
      errorMsg.value = "";
      busy.value = true;
      busyAction.value = "getFund";

      try {
        const amountEth = formatEth(contractBalanceWei.value);
        const { fundMe } = await getContracts();
        const cfg = window.APP_CONFIG;

        // 提取前自动绑定 FT，避免之后 mint 因 erc20Addr 未设置而失败
        // MetaMask 会弹两次确认：先 setErc20Addr，再 getFund
        if (ftConfigured.value) {
          txStatus.value = "请在 MetaMask 确认「绑定 FT 合约」…";
          const bindTx = await fundMe.setErc20Addr(cfg.FT_ADDRESS);
          txStatus.value = "绑定已提交，等待上链： " + bindTx.hash;
          await bindTx.wait();
          addHistory("绑定 FT", shortAddr(cfg.FT_ADDRESS), "in");
        }

        txStatus.value = "请在 MetaMask 确认提取交易…";
        const tx = await fundMe.getFund();
        txStatus.value = "已提交，等待上链： " + tx.hash;
        await tx.wait();

        addHistory("提取余额", "-" + amountEth + " ETH", "out");
        txStatus.value = ftConfigured.value
          ? "提取成功，FT 已绑定，参与者可领取"
          : "提取成功（getFundSuccess = true）";
        await refreshStatus();
      } catch (e) {
        errorMsg.value = friendlyError(e);
        txStatus.value = "提取失败";
      } finally {
        busy.value = false;
        busyAction.value = "";
      }
    }

    async function doMintFt() {
      errorMsg.value = "";
      if (!ftConfigured.value) {
        errorMsg.value = "请先在 config.js 填写 FT_ADDRESS";
        return;
      }

      busy.value = true;
      busyAction.value = "mint";
      txStatus.value = "请在 MetaMask 确认领取 FT 交易…";

      try {
        const amount = myFundWei.value * 1000n;
        if (amount <= 0n) throw new Error("没有可领取的额度");

        const { ft } = await getContracts();
        const tx = await ft.mint(amount);
        txStatus.value = "已提交，等待上链： " + tx.hash;
        await tx.wait();

        addHistory("领取 FT", formatEth(amount) + " FT", "in");
        txStatus.value = "领取 FT 成功";
        await refreshStatus();
      } catch (e) {
        errorMsg.value = friendlyError(e);
        txStatus.value = "领取失败";
      } finally {
        busy.value = false;
        busyAction.value = "";
      }
    }

    /**
     * 刷新后静默恢复连接：
     * eth_accounts 只读「已经授权过」的账户，不会弹窗。
     * 若用户从未点过连接，accounts 为空，保持未连接即可。
     */
    async function tryAutoConnect() {
      if (location.protocol === "file:") return;
      if (!configReady.value) return;

      const wallet = pickWalletProvider();
      if (!wallet) return;

      try {
        const accounts = await wallet.request({ method: "eth_accounts" });
        if (!accounts || accounts.length === 0) return;

        // 已授权过：直接当作已连接，并尽量切到 Sepolia
        await ensureSepolia();
        account.value = accounts[0];
        connected.value = true;
        txStatus.value = "已自动恢复钱包连接：" + shortAddr(account.value);
        await refreshStatus();
      } catch (e) {
        // 自动恢复失败不打扰用户，仍可手动点「连接钱包」
        console.warn("自动连接失败", e);
      }
    }

    // =========================================================
    // 生命周期
    // =========================================================
    onMounted(() => {
      timerId = setInterval(() => {
        nowSec.value = Math.floor(Date.now() / 1000);
        if (
          deploymentTimestamp.value &&
          windowOpen.value &&
          remainingSeconds.value === 0
        ) {
          refreshStatus();
        }
      }, 1000);

      const provider = pickWalletProvider();
      if (provider && provider.on) {
        provider.on("accountsChanged", (accounts) => {
          if (!accounts || accounts.length === 0) {
            resetWallet();
          } else {
            account.value = accounts[0];
            connected.value = true;
            refreshStatus();
          }
        });
        provider.on("chainChanged", () => {
          window.location.reload();
        });
      }

      // 页面加载后尝试自动连上（需曾经手动授权过）
      tryAutoConnect();
    });

    onBeforeUnmount(() => {
      if (timerId) clearInterval(timerId);
    });

    // 必须 return，模板里的 {{ }} / @click 才能用到
    return {
      // state
      connected,
      account,
      ownerAddress,
      isOwner,
      deploymentTimestamp,
      lockTime,
      windowOpen,
      getFundSuccess,
      lockTimeInput,
      fundAmount,
      busy,
      busyAction,
      errorMsg,
      txStatus,
      history,
      // computed
      configReady,
      ftConfigured,
      walletLabel,
      activityStarted,
      statusText,
      statusClass,
      remainingText,
      lockTimeText,
      startTimeText,
      startBtnText,
      contractBalanceEth,
      walletEth,
      myFundEth,
      claimableFt,
      myFt,
      canStartActivity,
      canFund,
      canRefund,
      canGetFund,
      canMintFt,
      refundHintShow,
      refundHint,
      // methods
      shortAddr,
      connectWallet,
      doStartActivity,
      doFund,
      doRefund,
      doGetFund,
      doMintFt,
    };
  },
}).mount("#app");
