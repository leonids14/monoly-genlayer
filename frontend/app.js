/* ============================================================================
   MONOLY! — 28-Tile (8x8) 1-Die 3D Toy-Box Classic Board Game
   Upgrades from Playtest #1:
   - Single oversized 3D voxel die (1-6) -> ~1 full lap per 8 daily rolls, real 1/6 Jail escape
   - Equal-sized 3D figurines (0.86 scale) with subtle golden selection ring under YOU
   - Distinct Orange/Black JAIL tile + 3D iron jail cage bars that physically drop when jailed!
   - 28-Tile balanced board: 15 Exclusive NFTs + 4 AI Chance + 2 Spin Wheel mini-games
     + 2 Coin Flip mini-games + Free Lotto + Tax Office + Jail + Go To Jail + GO
   ============================================================================ */

(() => {
  'use strict';

  const MAX_WORLDS_PER_WALLET = 5;
  const SAVE_KEY = 'monoly_classic_v3d18_save';
  const BOARD_SIZE = 28;
  const FREE_ROLLS_PER_DAY = 8;
  const ROLL_RECHARGE_MS = 2 * 60 * 60 * 1000; // +1 free roll every 2 hours (up to 8)
  const MAX_EXTRA_ROLLS = 5;
  const FIG_SCALE = 0.56;
  // Clean 6-slot offsets inside a tile so all 6 players NEVER overlap or clip!
  const SLOT_OFFSETS = [
    [-0.46, -0.34], [0.0, -0.34], [0.46, -0.34],
    [-0.46,  0.34], [0.0,  0.34], [0.46,  0.34]
  ];
  const TARGET_WORLD_ROLLERS = 6;
  const TILE_STEP = 1.9; // 8x8 perimeter = 15.2 x 15.2 board
  const TOTAL_NFTS = 15;

  const COLLECTION_SUPPLY = 499;
  const GENLAYER_CONTRACT_ADDRESS = '0xe3B2248A06D83b733fb9E0B7F51a5d2e21cBf5D3';
  const GENLAYER_TESTNET_HEX = '0x107d'; // 4221 (GenLayer Testnet Bradbury/Clarke — 100 GEN faucet!)
  const ALLOWED_GENLAYER_CHAIN_IDS = new Set([4221]); // STRICTLY GenLayer Testnet (4221) — NOT StudioNet (61999) or Mainnet!
  const GEN_TESTNET_FEE_WEI = '0x5af3107a4000'; // 0.0001 GEN testnet fee tx

  // Scaled Testnet GEN prices (20% OFF tier): First 2 Brown NFTs = 5 GEN, scaling up to 40 GEN (Diamond Tower)
  const GEN_PRICE_BY_TILE = {
    1: 5, 3: 5, 5: 8, 6: 9, 8: 11, 10: 12, 12: 15, 13: 16,
    15: 19, 17: 21, 19: 24, 20: 26, 22: 30, 24: 33, 27: 40
  };

  function genToWeiHex(genAmount) {
    const units = BigInt(Math.round(genAmount * 10000));
    const wei = units * 100000000000000n;
    return '0x' + wei.toString(16);
  }

  function parseChainIdNum(cid) {
    if (typeof cid === 'number') return cid;
    const s = String(cid || '').trim().toLowerCase();
    if (!s) return -1;
    return s.startsWith('0x') ? parseInt(s, 16) : parseInt(s, 10);
  }

  const CFG = {
    name: 'CLASSIC', currency: 'MONOLY',
    starter: 450, starterUsdc: 25.0, passGo: 260, discovery: 35, bail: 120, extraRollCost: 60,
    usdcNftDiscountPct: 20, ethPriceUsd: 3000, genPriceUsd: 0.10,
    minWithdrawUsd: 1, minWithdrawLaps: 5, bankDiscountPct: 5,
    poolSeedMonoly: 50000, poolSeedGen: 1000, poolSeedUsdc: 100.0
  };

  // 499-NFT 5-Tier Collection Registry: Basic -> Uncommon -> Rare -> Epic -> Legendary
  const RARITY_BY_COLOR = {
    brown:  { tier: 'Basic',     cls: 'tier-basic',     mult: 1.00, baseIdx: 1   },
    sky:    { tier: 'Basic',     cls: 'tier-basic',     mult: 1.00, baseIdx: 91  },
    pink:   { tier: 'Uncommon',  cls: 'tier-uncommon',  mult: 1.15, baseIdx: 181 },
    orange: { tier: 'Uncommon',  cls: 'tier-uncommon',  mult: 1.15, baseIdx: 251 },
    red:    { tier: 'Rare',      cls: 'tier-rare',      mult: 1.35, baseIdx: 321 },
    yellow: { tier: 'Rare',      cls: 'tier-rare',      mult: 1.35, baseIdx: 371 },
    green:  { tier: 'Epic',      cls: 'tier-epic',      mult: 1.60, baseIdx: 421 },
    blue:   { tier: 'Legendary', cls: 'tier-legendary', mult: 2.00, baseIdx: 476 }
  };

  function nftMeta(tile, worldId) {
    const r = RARITY_BY_COLOR[tile.color] || RARITY_BY_COLOR.brown;
    const propIdx = TILES.filter(t => t.type === 'prop').findIndex(t => t.id === tile.id);
    const tokenId = Math.min(COLLECTION_SUPPLY, r.baseIdx + ((worldId - 1) * 5) + (propIdx % 5));
    const tokenStr = `#${String(tokenId).padStart(3, '0')}/${COLLECTION_SUPPLY}`;
    return { tokenId, tokenStr, tier: r.tier, cls: r.cls, rarityMult: r.mult };
  }

  // Wallet State (EIP-1193 MetaMask / Rabby REQUIRED before playing + REAL Testnet GEN balance & tx!)
  let connectedWallet = null;
  let walletGenBal = 0;
  let walletOnGenLayer = false;
  let genTxCount = 0;

  async function refreshWalletGenBalance() {
    if (!connectedWallet || typeof window.ethereum === 'undefined') {
      walletGenBal = 0;
      walletOnGenLayer = false;
      syncWalletUI();
      return 0;
    }
    try {
      const cidNum = parseChainIdNum(await window.ethereum.request({ method: 'eth_chainId' }));
      walletOnGenLayer = ALLOWED_GENLAYER_CHAIN_IDS.has(cidNum);
      if (!walletOnGenLayer) {
        walletGenBal = 0;
        syncWalletUI();
        return 0;
      }
      const hexBal = await window.ethereum.request({
        method: 'eth_getBalance',
        params: [connectedWallet, 'latest']
      });
      const wei = BigInt(hexBal || '0x0');
      walletGenBal = Number(wei / 100000000000000n) / 10000;
      syncWalletUI();
      return walletGenBal;
    } catch (e) {
      return walletGenBal;
    }
  }

  function syncWalletUI() {
    const startConnect = document.getElementById('btnStartConnect');
    const startGame = document.getElementById('btnStartGame');
    const hudBtn = document.getElementById('btnConnectWallet');
    const skinObj = SKINS.find(s => s.id === selectedSkin) || SKINS[0];
    if (connectedWallet) {
      const short = `${connectedWallet.slice(0, 6)}…${connectedWallet.slice(-4)}`;
      const genTag = walletOnGenLayer ? `${walletGenBal.toFixed(1)} GEN` : 'Switch to 4221';
      if (startConnect) {
        startConnect.textContent = `✅ ${short} (${genTag})`;
        startConnect.classList.remove('btn-blue');
        startConnect.classList.add('btn-yellow');
      }
      if (startGame) {
        startGame.disabled = false;
        startGame.textContent = `▶ PLAY AS ${skinObj.name.toUpperCase()}!`;
      }
      if (hudBtn) {
        hudBtn.textContent = `🦊 ${short} · ${genTag}`;
        hudBtn.classList.remove('btn-blue');
        hudBtn.classList.add(walletOnGenLayer ? 'btn-green' : 'btn-orange');
      }
    } else {
      if (startConnect) {
        startConnect.textContent = '🦊 CONNECT WALLET';
        startConnect.classList.remove('btn-yellow');
        startConnect.classList.add('btn-blue');
      }
      if (startGame) {
        startGame.disabled = true;
        startGame.textContent = '🔒 CONNECT WALLET TO PLAY';
      }
    }
  }

  async function ensureGenLayerTestnet() {
    if (typeof window.ethereum === 'undefined') return false;
    try {
      let cidNum = parseChainIdNum(await window.ethereum.request({ method: 'eth_chainId' }));
      if (ALLOWED_GENLAYER_CHAIN_IDS.has(cidNum)) {
        walletOnGenLayer = true;
        return true;
      }
      try {
        await window.ethereum.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: GENLAYER_TESTNET_HEX }]
        });
      } catch (switchErr) {
        try {
          await window.ethereum.request({
            method: 'wallet_addEthereumChain',
            params: [{
              chainId: GENLAYER_TESTNET_HEX,
              chainName: 'GenLayer Testnet',
              nativeCurrency: { name: 'GEN', symbol: 'GEN', decimals: 18 },
              rpcUrls: ['https://rpc.testnet-chain.genlayer.com']
            }]
          });
        } catch (addErr) {}
      }
      cidNum = parseChainIdNum(await window.ethereum.request({ method: 'eth_chainId' }));
      walletOnGenLayer = ALLOWED_GENLAYER_CHAIN_IDS.has(cidNum);
      return walletOnGenLayer;
    } catch (e) {
      walletOnGenLayer = false;
      return false;
    }
  }

  async function connectGenWallet() {
    if (typeof window.ethereum === 'undefined') {
      showToast('Please install MetaMask or Rabby wallet to play MONOLY on GenLayer!');
      return;
    }
    try {
      const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
      if (accounts && accounts[0]) {
        connectedWallet = accounts[0];
        const onGen = await ensureGenLayerTestnet();
        await refreshWalletGenBalance();
        const short = `${connectedWallet.slice(0, 6)}…${connectedWallet.slice(-4)}`;
        if (getW()) addLog(`🦊 Wallet connected: ${short} (${onGen ? `${walletGenBal.toFixed(2)} GEN on GenLayer ✅` : 'Switch to GenLayer Testnet 4221!'})`, 'good');
        showToast(onGen ? `🦊 Connected ${short} (${walletGenBal.toFixed(2)} GEN)!` : `🦊 Connected ${short} — switch wallet to GenLayer Testnet (4221)!`);
      }
    } catch (e) {
      showToast('Wallet connection required to enter the board!');
    }
  }

  async function checkExistingWallet() {
    if (typeof window.ethereum === 'undefined') return;
    try {
      const accounts = await window.ethereum.request({ method: 'eth_accounts' });
      if (accounts && accounts[0]) {
        connectedWallet = accounts[0];
        await refreshWalletGenBalance();
      }
    } catch (e) {}
  }

  // STRICT GEN PAYMENT (Used for 20% OFF GEN NFT Mint & Real GEN Loan Collateral — MUST SUCCEED ON GENLAYER 4221/61999!)
  async function sendStrictGenPayment(genAmount, actionLabel) {
    if (!connectedWallet || typeof window.ethereum === 'undefined') {
      showToast('🦊 Connect your wallet on GenLayer Testnet first!');
      return { ok: false };
    }
    const onGen = await ensureGenLayerTestnet();
    const finalCidNum = parseChainIdNum(await window.ethereum.request({ method: 'eth_chainId' }));
    if (!onGen || !ALLOWED_GENLAYER_CHAIN_IDS.has(finalCidNum)) {
      showToast(`🛡️ SAFETY BLOCK: Switch wallet to GenLayer Testnet (4221) — chain ${finalCidNum} blocked!`);
      return { ok: false };
    }
    if (genAmount >= 1) {
      const bal = await refreshWalletGenBalance();
      if (bal < genAmount) {
        const msg = `❌ Need ${genAmount} GEN (you have ${bal.toFixed(2)} GEN). Claim free GEN from testnet-faucet.genlayer.foundation!`;
        showToast(msg);
        return { ok: false, error: msg };
      }
    }
    try {
      const txHash = await window.ethereum.request({
        method: 'eth_sendTransaction',
        params: [{
          from: connectedWallet,
          to: GENLAYER_CONTRACT_ADDRESS,
          value: genToWeiHex(genAmount),
          gas: '0x5208'
        }]
      });
      genTxCount += 1;
      setTimeout(refreshWalletGenBalance, 2500);
      addLog(`⚡ Paid ${genAmount} GEN (chain ${finalCidNum}) for ${actionLabel} (${String(txHash).slice(0, 10)}…)`, 'good');
      return { ok: true, txHash };
    } catch (e) {
      const errDetail = (e && (e.message || e.code)) ? ` (${e.code || ''} ${e.message || ''})`.trim() : '';
      const msg = (e && e.code === -32002)
        ? '⏳ Rabby already has a pending popup open — open/close Rabby extension first!'
        : `❌ ${genAmount} GEN tx cancelled or failed${errDetail}`;
      showToast(msg);
      return { ok: false, error: msg };
    }
  }

  async function requestGenTestnetFee(actionLabel) {
    if (!connectedWallet || typeof window.ethereum === 'undefined') return true;
    const onGen = await ensureGenLayerTestnet();
    const finalCidNum = parseChainIdNum(await window.ethereum.request({ method: 'eth_chainId' }));
    if (!onGen || !ALLOWED_GENLAYER_CHAIN_IDS.has(finalCidNum)) {
      showToast(`🛡️ SAFETY BLOCK: Wallet is on chain ${finalCidNum} — switch to GenLayer Testnet (4221 / 61999). Mainnet tx blocked!`);
      addLog(`🛡️ Blocked non-GenLayer tx (chain ${finalCidNum}) for ${actionLabel}.`, 'ai');
      return true;
    }
    try {
      const txHash = await window.ethereum.request({
        method: 'eth_sendTransaction',
        params: [{
          from: connectedWallet,
          to: GENLAYER_CONTRACT_ADDRESS,
          value: GEN_TESTNET_FEE_WEI
        }]
      });
      genTxCount += 1;
      setTimeout(refreshWalletGenBalance, 2500);
      addLog(`⚡ GEN Testnet Fee (chain ${finalCidNum}) → ${GENLAYER_CONTRACT_ADDRESS.slice(0, 8)}… for ${actionLabel} (${String(txHash).slice(0, 10)}…)`, 'ai');
      return true;
    } catch (e) {
      showToast(`GEN fee tx skipped for ${actionLabel} (continuing locally).`);
      return true;
    }
  }

  // Exact Lap Streak Bonus Ladder:
  // 0L->+0, 1L->+0.25, 2L->+0.50, 3-4L->+0.75, 5-9L->+1.0, 10-19L->+1.5, 20-49L->+2.0, 50+L->+3.0 MAX
  function lapBonus(laps) {
    const l = laps || 0;
    if (l >= 50) return 3.0;
    if (l >= 20) return 2.0;
    if (l >= 10) return 1.5;
    if (l >= 5)  return 1.0;
    if (l >= 3)  return 0.75;
    if (l >= 2)  return 0.5;
    if (l >= 1)  return 0.25;
    return 0.0;
  }

  function lapMult(laps) {
    return +(1.0 + lapBonus(laps)).toFixed(2);
  }

  function monolySpotUsd(w) {
    const usdcRes = Math.max(10, w.poolUsdc || CFG.poolSeedUsdc);
    const monRes = Math.max(10000, w.poolMonoly || CFG.poolSeedMonoly);
    return usdcRes / monRes; // e.g. $100 / 1,000,000 M = $0.000100 / M
  }

  const COLOR_HEX = {
    brown: '#c58b58', sky: '#5ec9f8', pink: '#f460ab', orange: '#fb8c24',
    red: '#ef4444', yellow: '#facc15', green: '#38d36b', blue: '#3b82f6',
    special: '#9fe6b8', jail: '#f97316', danger: '#dc2626', mini: '#a855f7', chance: '#fde047'
  };

  const SKINS = [
    { id: 'hat',    name: 'Top Hat',   trait: 'Classic Mogul', img: 'assets/hat.png?v=3d4' },
    { id: 'car',    name: 'Race Car',  trait: 'Speedster',     img: 'assets/car.png?v=3d4' },
    { id: 'dog',    name: 'Lucky Dog', trait: 'Shiba Scout',   img: 'assets/dog.png?v=3d4' },
    { id: 'boot',   name: 'Gold Boot', trait: 'Heavy Stepper', img: 'assets/boot.png?v=3d4' },
    { id: 'rocket', name: 'Rocket',    trait: 'Moon Baron',    img: 'assets/rocket.png?v=3d4' }
  ];

  const BOT_HANDLES = ['CryptoFox', 'Mina_K', 'Vortex99', 'SatoshiKid', 'BlockBaron'];

  // 8x8 perimeter (28 tiles), clockwise from bottom-left GO (col=0, row=7)
  const PERIMETER = [
    [0,7],[1,7],[2,7],[3,7],[4,7],[5,7],[6,7],[7,7],
    [7,6],[7,5],[7,4],[7,3],[7,2],[7,1],[7,0],
    [6,0],[5,0],[4,0],[3,0],[2,0],[1,0],[0,0],
    [0,1],[0,2],[0,3],[0,4],[0,5],[0,6]
  ];

  // 28 Balanced Tiles: Starter (420 M) buys lowest Brown NFT; Mid/High NFTs take 2-3+ laps + AI Luck!
  const TILES = [
    { id: 0,  type: 'go',       name: 'START / GO',    icon: '🏁', color: 'special' },
    { id: 1,  type: 'prop',     name: 'Pixel Bakery',  icon: '🥐', color: 'brown',  price: 400,  baseRent: 65 },
    { id: 2,  type: 'chance',   name: 'AI CHANCE',     icon: '❓', color: 'chance' },
    { id: 3,  type: 'prop',     name: 'Mint Coffee',   icon: '☕', color: 'brown',  price: 480,  baseRent: 80 },
    { id: 4,  type: 'spin',     name: 'SPIN WHEEL',    icon: '🎡', color: 'mini' },
    { id: 5,  type: 'prop',     name: 'Comic Shop',    icon: '📚', color: 'sky',    price: 720,  baseRent: 120 },
    { id: 6,  type: 'prop',     name: 'Burger DAO',    icon: '🍔', color: 'sky',    price: 820,  baseRent: 140 },
    { id: 7,  type: 'jail',     name: 'JUST VISITING', icon: '🚔', color: 'jail' },
    { id: 8,  type: 'prop',     name: 'Neon Arcade',   icon: '🕹️', color: 'pink',   price: 960,  baseRent: 165 },
    { id: 9,  type: 'chance',   name: 'AI CHANCE',     icon: '❓', color: 'chance' },
    { id: 10, type: 'prop',     name: 'GEN Blvd',      icon: '🧠', color: 'pink',   price: 1080, baseRent: 190, liveAsset: 'GEN' },
    { id: 11, type: 'coinflip', name: 'COIN FLIP',     icon: '🪙', color: 'mini' },
    { id: 12, type: 'prop',     name: 'ETH Plaza',     icon: '💎', color: 'orange', price: 1280, baseRent: 230, liveAsset: 'ETH' },
    { id: 13, type: 'prop',     name: 'Pizza Vault',   icon: '🍕', color: 'orange', price: 1400, baseRent: 255 },
    { id: 14, type: 'parking',  name: 'FREE LOTTO',    icon: '🎁', color: 'special' },
    { id: 15, type: 'prop',     name: 'USDC Marina',   icon: '💵', color: 'red',    price: 1620, baseRent: 300, liveAsset: 'USDC' },
    { id: 16, type: 'chance',   name: 'AI CHANCE',     icon: '❓', color: 'chance' },
    { id: 17, type: 'prop',     name: 'Cyber Mall',    icon: '🛍️', color: 'red',    price: 1780, baseRent: 335 },
    { id: 18, type: 'spin',     name: 'SPIN WHEEL',    icon: '🎡', color: 'mini' },
    { id: 19, type: 'prop',     name: 'Gold Cinema',   icon: '🎬', color: 'yellow', price: 1980, baseRent: 375 },
    { id: 20, type: 'prop',     name: 'Lucky Casino',  icon: '🎰', color: 'yellow', price: 2150, baseRent: 415 },
    { id: 21, type: 'gotojail', name: 'GO TO JAIL',    icon: '🚨', color: 'danger' },
    { id: 22, type: 'prop',     name: 'Emerald Spa',   icon: '🌿', color: 'green',  price: 2450, baseRent: 480 },
    { id: 23, type: 'tax',      name: 'CITY TAX',      icon: '🏦', color: 'danger' },
    { id: 24, type: 'prop',     name: 'Yacht Club',    icon: '⛵', color: 'green',  price: 2700, baseRent: 530 },
    { id: 25, type: 'coinflip', name: 'COIN FLIP',     icon: '🪙', color: 'mini' },
    { id: 26, type: 'chance',   name: 'AI CHANCE',     icon: '❓', color: 'chance' },
    { id: 27, type: 'prop',     name: 'Diamond Tower', icon: '🏰', color: 'blue',   price: 3200, baseRent: 650 }
  ];

  const CHANCE_CARDS = [
    // Core AI Oracle rewards & fees
    { weight: 10, text: 'AI Oracle: MEGA Bull Run Jackpot!', delta: 450 },
    { weight: 10, text: 'AI Oracle: Early Airdrop Windfall!', delta: 320 },
    { weight: 10, text: 'AI Oracle: NFT Royalty Drop!', delta: 240 },
    { weight: 10, text: 'AI Oracle: Crypto Bull Surge Dividend!', delta: 220 },
    { weight: 10, text: 'AI Oracle: CITY OVERTAX!', type: 'overtax' },
    { weight: 8,  text: 'AI Oracle: Gas Spike! Pay fee.', delta: -85 },
    // Lap-wide modifiers
    { weight: 10, text: 'AI Bank Mistake! 2× MONOLY Booster this lap!', type: 'lap_mult', mult: 2.0 },
    { weight: 10, text: 'AI City Construction! Earnings 50% this lap.', type: 'lap_mult', mult: 0.5 },
    // Creative GenLayer AI-judged board events
    { weight: 9,  text: 'AI Smart Tech Grant! Free +1 Property Upgrade!', type: 'tech_grant' },
    { weight: 8,  text: 'AI Neighborhood Festival! Collect +75 M from rivals!', type: 'festival' },
    { weight: 8,  text: 'AI Clean City Inspector! Clean record bonus!', type: 'inspector' },
    // Low-chance (~9% total) Teleport Events
    { weight: 3,  text: 'AI Warp: Express Taxi to FREE LOTTO / Parking!', type: 'teleport', dest: 14 },
    { weight: 3,  text: 'AI Warp: Police Audit — Straight to JAIL!', type: 'teleport_jail' },
    { weight: 3,  text: 'AI Warp: Random Property Helicopter Drop!', type: 'teleport_prop' }
  ];

  function pickWeightedChance() {
    const tot = CHANCE_CARDS.reduce((s, c) => s + (c.weight || 10), 0);
    let r = Math.random() * tot;
    for (const c of CHANCE_CARDS) {
      r -= (c.weight || 10);
      if (r <= 0) return c;
    }
    return CHANCE_CARDS[0];
  }

  function overtaxInfo(nftCount) {
    // 0->0x, 1->0.5x, 2->1x, 3->1.5x, 4->2x, 5->3x, 6+ -> +0.5x each, capped at 30% (6x of 5%)
    const ladder = [0, 0.5, 1, 1.5, 2, 3];
    const mult = nftCount < ladder.length ? ladder[nftCount] : (3 + (nftCount - 5) * 0.5);
    const pct = Math.min(30, +(mult * 5).toFixed(1));
    return { mult: +(pct / 5).toFixed(2), pct };
  }

  const LOAN_OFFERS = {
    GEN_5:  { asset: 'GEN', genAmount: 5,  collateral: '5 GEN',  principal: 400,  interestPct: 8, termDays: 7 },
    GEN_15: { asset: 'GEN', genAmount: 15, collateral: '15 GEN', principal: 1200, interestPct: 8, termDays: 7 },
    GEN_30: { asset: 'GEN', genAmount: 30, collateral: '30 GEN', principal: 2500, interestPct: 8, termDays: 7 }
  };

  let selectedSkin = 'hat';
  let playerName = 'Leonix';
  const worlds = {};
  let currentWorldId = 1;
  let animating = false;

  function saveAllProgress() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        playerName,
        selectedSkin,
        currentWorldId,
        savedAt: Date.now(),
        worlds
      }));
    } catch (_) {}
  }

  function loadSavedProgress() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || !data.worlds) return null;
      playerName = data.playerName || playerName;
      selectedSkin = data.selectedSkin || selectedSkin;
      currentWorldId = Number(data.currentWorldId) || 1;
      Object.entries(data.worlds).forEach(([k, v]) => {
        worlds[Number(k)] = v;
      });
      return data;
    } catch (_) {
      return null;
    }
  }

  // Simulate rival turns while the user was away so you earn offline rent!
  function simulateOfflineActivity(w, savedAtMs) {
    if (!savedAtMs) return;
    const elapsedMin = (Date.now() - savedAtMs) / 60000;
    const cycles = Math.min(10, Math.floor(elapsedMin / 2));
    if (cycles <= 0) return;

    const beforeBal = w.player.balance;
    for (let c = 0; c < cycles; c++) {
      w.rivals.forEach(r => {
        const die = Math.floor(Math.random() * 6) + 1;
        if (r.inJail) {
          if (die === 6) r.inJail = false;
          else if (r.balance >= CFG.bail) { r.balance -= CFG.bail; collectActionTax(CFG.bail); r.inJail = false; }
          else return;
        }
        if (r.pos + die >= BOARD_SIZE) r.balance += CFG.passGo;
        r.pos = (r.pos + die) % BOARD_SIZE;
        const tile = TILES[r.pos];
        if (tile.type === 'prop') {
          const pr = w.properties[tile.id];
          if (pr && pr.ownerId === 'YOU' && w.player.debt === 0) {
            const rent = calcRent(tile, pr.level, 'YOU');
            const { tax: pf } = collectActionTax(rent);
            const share = rent - pf;
            if (r.balance >= rent) { r.balance -= rent; w.player.balance += share; }
          }
        }
      });
    }
    const gained = w.player.balance - beforeBal;
    if (gained > 0) {
      addLog(`🌙 While you were away (${cycles} rival rounds): earned +${gained} M in rent!`, 'good');
      showToast(`🌙 Offline Rent Earned: +${gained} MONOLY!`);
    }
  }

  // ---- THREE.JS GLOBALS ----
  let scene, camera, renderer, raycaster;
  let camAngle = 0.0, camPitch = 0.72, camDist = 19.8;
  let isDragging = false, prevX = 0, dragMoved = 0;

  const tileMeshes = [];
  const upgradeGroups = {};
  const actorMeshes = {};
  const activeHops = [];
  let dieMesh;          // SINGLE oversized 3D die!
  let dieAnim = null;
  let jailCageGroup;    // 3D Iron Jail Bars that slam down when YOU are in jail!
  let jailTargetY = 4.5;

  function skinSvg(id) {
    const s = SKINS.find(x => x.id === id) || SKINS[0];
    return `<img class="skin-img" src="${s.img}" alt="${s.name}" />`;
  }
  function getW() { return worlds[currentWorldId]; }
  function tileWorldPos(tileId) {
    const [col, row] = PERIMETER[tileId];
    return { x: (col - 3.5) * TILE_STEP, z: (row - 3.5) * TILE_STEP };
  }

  function colorSetInfo(color, ownerId) {
    const w = getW();
    const tilesInColor = TILES.filter(t => t.type === 'prop' && t.color === color);
    const ownedInColor = tilesInColor.filter(t => w.properties[t.id] && w.properties[t.id].ownerId === ownerId);
    return {
      owned: ownedInColor.length,
      total: tilesInColor.length,
      isFullSet: tilesInColor.length > 0 && ownedInColor.length === tilesInColor.length
    };
  }

  // Collect small 5% action tax -> 70% feeds Board Staking Pool, 30% permanently Burned!
  // Anti-farm guard: ONLY real human actions (isHumanAction=true) feed Pool & Burn (bots cannot print fake pool yield!).
  function collectActionTax(grossAmount, isHumanAction = true) {
    const w = getW();
    const tax = Math.max(1, Math.floor(grossAmount * 0.05));
    const burned = Math.max(1, Math.floor(tax * 0.30));
    const toPool = Math.max(0, tax - burned);
    if (isHumanAction) {
      w.boardPool += toPool;
      w.burnedTotal += burned;
    }
    return { tax, toPool: isHumanAction ? toPool : 0, burned: isHumanAction ? burned : 0 };
  }

  function rentBreakdown(tile, lvl, ownerId) {
    const lvlMap = { 1: 1.0, 2: 1.8, 3: 2.8, 4: 4.2, 5: 6.0 };
    const lvlMult = lvlMap[lvl] || 1.0;
    const cs = ownerId ? colorSetInfo(tile.color, ownerId) : { owned: 0, total: 2, isFullSet: false };
    const setMult = cs.isFullSet ? 2.0 : 1.0;
    const rarMult = (RARITY_BY_COLOR[tile.color] || RARITY_BY_COLOR.brown).mult;
    const btcMult = (tile.liveAsset && getW().liveBoost) ? 1.5 : 1.0;
    const totalMult = +(lvlMult * setMult * rarMult * btcMult).toFixed(2);
    const rent = Math.floor(tile.baseRent * totalMult);
    return { lvlMult, setMult, rarMult, btcMult, totalMult, rent, cs };
  }

  function calcRent(tile, lvl, ownerId = null) {
    return rentBreakdown(tile, lvl, ownerId).rent;
  }

  const STAKE_LOCK_MS = 3 * 24 * 60 * 60 * 1000; // 3-day (72h) unstake cooldown

  function stakeLockRemainingMs(pr) {
    if (!pr || !pr.staked || !pr.stakedAt) return 0;
    return Math.max(0, STAKE_LOCK_MS - (Date.now() - pr.stakedAt));
  }

  function formatLockTime(ms) {
    const hrs = Math.floor(ms / 3600000);
    const mins = Math.ceil((ms % 3600000) / 60000);
    return `${hrs}h ${mins}m`;
  }

  function stakeWeight(tileId, pr) {
    if (!pr || !pr.staked) return 0;
    const cs = colorSetInfo(TILES[tileId].color, pr.ownerId);
    return pr.level * (cs.isFullSet ? 2 : 1);
  }

  function myPendingDailyYield() {
    const w = getW();
    if (w.player.debt > 0 || w.boardPool <= 0) return 0;
    let totalW = 0, myW = 0;
    Object.entries(w.properties).forEach(([tid, pr]) => {
      const wt = stakeWeight(Number(tid), pr);
      totalW += wt;
      if (pr.ownerId === 'YOU') myW += wt;
    });
    if (totalW <= 0 || myW <= 0) return 0;
    // Daily distribution = 25% of current Board Pool split pro-rata by staked weight
    const dailyDist = Math.floor(w.boardPool * 0.25);
    return Math.floor((dailyDist * myW) / totalW);
  }
  function upCost(tile, lvl) { return Math.floor((tile.price * lvl) / 2); }
  function sellVal(tile, lvl) { return Math.floor((tile.price * (10 + (lvl - 1) * 4) * 7) / 100); }

  function addLog(text, cls = '') {
    const w = getW();
    w.logs.unshift({ text, cls });
    if (w.logs.length > 35) w.logs.pop();
  }

  const popupQueue = [];
  let popupBusy = false;

  function drainPopupQueue() {
    if (popupBusy || !popupQueue.length) return;
    popupBusy = true;
    const text = popupQueue.shift();
    const layer = document.getElementById('floatLayer');
    const el = document.createElement('div');
    el.className = 'float-pop';
    el.textContent = text;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 2650);
    setTimeout(() => { popupBusy = false; drainPopupQueue(); }, 750);
  }

  function floatPopup(text) {
    popupQueue.push(text);
    drainPopupQueue();
    const tf = document.getElementById('turnFeed');
    if (tf) tf.innerHTML = `<strong>${text}</strong>`;
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.add('hidden'), 3600);
  }

  // ---- CRISP CANVAS TEXTURES ----
  function makeTileTexture(tile) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');

    if (tile.type === 'jail') {
      // Classic Monopoly split tile: inner orange/black JAIL CELL + outer cream JUST VISITING strip!
      ctx.fillStyle = '#fffdf5';
      ctx.fillRect(0, 0, 256, 256);
      // Inner Jail Cell box (top-left 62%)
      ctx.fillStyle = '#ffedd5';
      ctx.fillRect(10, 10, 158, 158);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(10, 10, 158, 42);
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 8;
      for (let bx = 36; bx <= 148; bx += 28) {
        ctx.beginPath(); ctx.moveTo(bx, 54); ctx.lineTo(bx, 166); ctx.stroke();
      }
      ctx.strokeRect(10, 10, 158, 158);
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, 246, 246);
      ctx.fillStyle = '#fff'; ctx.font = '900 26px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('JAIL', 89, 40);
      ctx.fillStyle = '#111'; ctx.font = '900 22px sans-serif';
      ctx.fillText('JUST VISITING', 128, 224);
      return new THREE.CanvasTexture(c);
    }

    if (tile.type === 'gotojail') {
      ctx.fillStyle = '#fee2e2';
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(8, 8, 240, 62);
      ctx.strokeStyle = '#111'; ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, 246, 246);
      ctx.fillStyle = '#fff'; ctx.font = '900 32px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('GO TO JAIL', 128, 50);
      ctx.fillStyle = '#dc2626'; ctx.font = '900 62px sans-serif';
      ctx.fillText('🚨', 128, 175);
      return new THREE.CanvasTexture(c);
    }

    ctx.fillStyle = tile.type === 'chance' ? '#fef9c3' : (tile.type === 'spin' || tile.type === 'coinflip' ? '#f3e8ff' : '#fffdf5');
    ctx.fillRect(0, 0, 256, 256);

    ctx.fillStyle = COLOR_HEX[tile.color] || '#9fe6b8';
    ctx.fillRect(8, 8, 240, 56);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 246);
    ctx.beginPath(); ctx.moveTo(5, 64); ctx.lineTo(251, 64); ctx.stroke();

    ctx.fillStyle = (tile.color === 'mini' || tile.color === 'danger' || tile.color === 'blue' || tile.color === 'red' || tile.color === 'brown' || tile.color === 'pink') ? '#ffffff' : '#111111';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`#${tile.id}`, 18, 44);
    if (tile.liveAsset) {
      ctx.textAlign = 'right';
      ctx.fillText(`⚡${tile.liveAsset}`, 238, 44);
    }

    ctx.fillStyle = '#111111';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    const words = tile.name.split(' ');
    if (words.length >= 2) {
      ctx.fillText(words[0], 128, 122);
      ctx.fillText(words.slice(1).join(' '), 128, 158);
    } else {
      ctx.fillText(tile.name, 128, 144);
    }

    if (tile.type === 'prop') {
      ctx.fillStyle = '#ffe047';
      ctx.fillRect(46, 186, 164, 44);
      ctx.lineWidth = 5;
      ctx.strokeRect(46, 186, 164, 44);
      ctx.fillStyle = '#111111';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(`${tile.price} M`, 128, 218);
    } else if (tile.type === 'spin' || tile.type === 'coinflip') {
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(36, 186, 184, 42);
      ctx.lineWidth = 5; ctx.strokeRect(36, 186, 184, 42);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 24px sans-serif';
      ctx.fillText('MINI-GAME!', 128, 216);
    } else if (tile.type === 'tax') {
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(54, 186, 148, 42);
      ctx.lineWidth = 5; ctx.strokeRect(54, 186, 148, 42);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 26px sans-serif';
      ctx.fillText('-75 M', 128, 216);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 8;
    return tex;
  }

  function makeCenterTexture() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#d8f2dc';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 10;
    ctx.setLineDash([20, 14]);
    ctx.strokeRect(18, 18, 476, 476);
    ctx.setLineDash([]);

    ctx.save();
    ctx.translate(256, 195);
    ctx.rotate(-0.07);
    ctx.fillStyle = '#ffe047';
    ctx.fillRect(-190, -68, 380, 120);
    ctx.lineWidth = 10; ctx.strokeRect(-190, -68, 380, 120);
    ctx.fillStyle = '#ff2e2e';
    ctx.font = '900 88px Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MONOLY!', 0, 22);
    ctx.lineWidth = 4; ctx.strokeText('MONOLY!', 0, 22);
    ctx.restore();

    ctx.fillStyle = '#111111';
    ctx.font = 'bold 25px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('28-TILE CLASSIC · 1 DIE · GENLAYER', 256, 370);

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 8;
    return tex;
  }

  function makeDieFaceTexture(num) {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fffdf5';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 118, 118);

    const pips = {
      1: [[64,64]], 2: [[34,34],[94,94]], 3: [[34,34],[64,64],[94,94]],
      4: [[34,34],[94,34],[34,94],[94,94]], 5: [[34,34],[94,34],[64,64],[34,94],[94,94]],
      6: [[34,30],[94,30],[34,64],[94,64],[34,98],[94,98]]
    };
    ctx.fillStyle = num === 6 ? '#ef4444' : '#111111';
    (pips[num] || pips[1]).forEach(([x, y]) => {
      ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fill();
    });
    return new THREE.CanvasTexture(c);
  }

  function makeVoxelShop(tile) {
    const g = new THREE.Group();
    const roofCol = COLOR_HEX[tile.color] || '#ff9c38';
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.65, 0.72),
      new THREE.MeshStandardMaterial({ color: '#fff8e7', roughness: 0.45 })
    );
    wall.position.y = 0.325; wall.castShadow = true; wall.receiveShadow = true; g.add(wall);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(1.06, 0.28, 0.86),
      new THREE.MeshStandardMaterial({ color: roofCol, roughness: 0.3 })
    );
    roof.position.y = 0.78; roof.castShadow = true; g.add(roof);

    const door = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.05), new THREE.MeshStandardMaterial({ color: '#334155' }));
    door.position.set(0, 0.17, 0.37); g.add(door);

    if (tile.id >= 22) {
      const spire = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.55, 0.54), new THREE.MeshStandardMaterial({ color: roofCol, roughness: 0.25 }));
      spire.position.y = 1.15; spire.castShadow = true; g.add(spire);
    }
    return g;
  }

  // Equal size for ALL players (0.86 scale) + golden ring under YOU so you spot yourself cleanly!
  function make3DFigurine(skinId, isMe = false) {
    const g = new THREE.Group();
    const gloss = (col) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.22, metalness: 0.12 });

    if (isMe) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.54, 0.68, 24),
        new THREE.MeshBasicMaterial({ color: '#facc15', side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      g.add(ring);
    }

    if (skinId === 'hat') {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.54, 0.12, 18), gloss('#1e293b'));
      brim.position.y = 0.06; brim.castShadow = true; g.add(brim);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.17, 18), gloss('#ef4444'));
      band.position.y = 0.2; band.castShadow = true; g.add(band);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.33, 0.58, 18), gloss('#273449'));
      crown.position.y = 0.55; crown.castShadow = true; g.add(crown);
    } else if (skinId === 'car') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.28, 0.54), gloss('#ef4444'));
      body.position.y = 0.24; body.castShadow = true; g.add(body);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.24, 0.46), gloss('#bae6fd'));
      cab.position.set(-0.04, 0.48, 0); cab.castShadow = true; g.add(cab);
      [[-0.26, 0.28], [0.26, 0.28], [-0.26, -0.28], [0.26, -0.28]].forEach(([wx, wz]) => {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.1, 12), gloss('#111'));
        w.rotation.x = Math.PI / 2; w.position.set(wx, 0.13, wz); w.castShadow = true; g.add(w);
      });
    } else if (skinId === 'dog') {
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.4, 0.44), gloss('#f59e0b'));
      torso.position.y = 0.3; torso.castShadow = true; g.add(torso);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.46), gloss('#fbbf24'));
      head.position.set(0.18, 0.64, 0); head.castShadow = true; g.add(head);
      [-0.15, 0.15].forEach(ez => {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 4), gloss('#d97706'));
        ear.position.set(0.16, 0.92, ez); g.add(ear);
      });
    } else if (skinId === 'boot') {
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.42), gloss('#92400e'));
      sole.position.set(0.08, 0.07, 0); sole.castShadow = true; g.add(sole);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.26, 0.38), gloss('#facc15'));
      foot.position.set(0.08, 0.25, 0); foot.castShadow = true; g.add(foot);
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.52, 0.36), gloss('#facc15'));
      shaft.position.set(-0.08, 0.6, 0); shaft.castShadow = true; g.add(shaft);
    } else {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.68, 14), gloss('#3b82f6'));
      tube.position.y = 0.46; tube.castShadow = true; g.add(tube);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.34, 14), gloss('#ef4444'));
      nose.position.y = 0.96; nose.castShadow = true; g.add(nose);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.22, 10), gloss('#facc15'));
      flame.rotation.x = Math.PI; flame.position.y = 0.07; g.add(flame);
    }

    g.scale.setScalar(FIG_SCALE);
    return g;
  }

  // 3D Iron Jail Cage covering ONLY the inner Jail Cell corner (leaving outer Just Visiting space clear!)
  function make3DJailCage() {
    const g = new THREE.Group();
    const iron = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.7 });
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.12, 1.02), new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.4 }));
    topCap.position.y = 1.25; topCap.castShadow = true; g.add(topCap);

    const coords = [
      [-0.46,-0.46],[0,-0.46],[0.46,-0.46],
      [-0.46, 0.46],[0, 0.46],[0.46, 0.46],
      [-0.46, 0],[0.46, 0]
    ];
    coords.forEach(([bx, bz]) => {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 1.22, 8), iron);
      bar.position.set(bx, 0.62, bz);
      bar.castShadow = true;
      g.add(bar);
    });
    const jp = tileWorldPos(7);
    g.position.set(jp.x - 0.32, 4.5, jp.z - 0.32);
    g.visible = false;
    return g;
  }

  function init3DScene() {
    const canvas = document.getElementById('canvas3d');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100);
    raycaster = new THREE.Raycaster();

    scene.add(new THREE.HemisphereLight('#fffdf5', '#d9a066', 0.95));
    const sun = new THREE.DirectionalLight('#fff9e6', 1.05);
    sun.position.set(11, 24, 13);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const d = 14;
    sun.shadow.camera.left = -d; sun.shadow.camera.right = d;
    sun.shadow.camera.top = d; sun.shadow.camera.bottom = -d;
    scene.add(sun);

    const table = new THREE.Mesh(new THREE.BoxGeometry(40, 0.8, 40), new THREE.MeshStandardMaterial({ color: '#d49658', roughness: 0.78 }));
    table.position.y = -0.82; table.receiveShadow = true; scene.add(table);

    const boardSlab = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.55, 16.0), new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.6 }));
    boardSlab.position.y = -0.28; boardSlab.castShadow = true; boardSlab.receiveShadow = true; scene.add(boardSlab);

    const boardTop = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.12, 15.6), new THREE.MeshStandardMaterial({ color: '#cde8d0', roughness: 0.55 }));
    boardTop.position.y = 0.0; boardTop.receiveShadow = true; scene.add(boardTop);

    const centerMat = new THREE.Mesh(new THREE.PlaneGeometry(11.1, 11.1), new THREE.MeshStandardMaterial({ map: makeCenterTexture(), roughness: 0.6 }));
    centerMat.rotation.x = -Math.PI / 2; centerMat.position.y = 0.07; centerMat.receiveShadow = true; scene.add(centerMat);

    // 28 Perimeter Tiles + 3D Pop-Up Shops on outer rim
    TILES.forEach(tile => {
      const { x, z } = tileWorldPos(tile.id);
      const tileMesh = new THREE.Mesh(
        new THREE.BoxGeometry(1.82, 0.14, 1.82),
        new THREE.MeshStandardMaterial({ map: makeTileTexture(tile), roughness: 0.5 })
      );
      tileMesh.position.set(x, 0.07, z);
      tileMesh.receiveShadow = true;
      tileMesh.userData = { tileId: tile.id };
      scene.add(tileMesh);
      tileMeshes.push(tileMesh);

      if (tile.type === 'prop') {
        const shop = makeVoxelShop(tile);
        const [col, row] = PERIMETER[tile.id];
        let ox = 0, oz = 0, rotY = 0;
        if (row === 7) { oz = 0.82; rotY = Math.PI; }
        else if (row === 0) { oz = -0.82; rotY = 0; }
        else if (col === 7) { ox = 0.82; rotY = -Math.PI / 2; }
        else if (col === 0) { ox = -0.82; rotY = Math.PI / 2; }
        shop.position.set(x + ox, 0.14, z + oz);
        shop.rotation.y = rotY;
        shop.scale.setScalar(0.55);
        scene.add(shop);

        const upGrp = new THREE.Group();
        upGrp.position.set(x, 0.14, z);
        scene.add(upGrp);
        upgradeGroups[tile.id] = upGrp;
      }
    });

    // 3D Iron Jail Cage (drops down onto Tile #7 when player is jailed!)
    jailCageGroup = make3DJailCage();
    scene.add(jailCageGroup);

    // SINGLE Oversized 3D Voxel Die in Center
    const diceMats = [1, 2, 3, 4, 5, 6].map(n => new THREE.MeshStandardMaterial({ map: makeDieFaceTexture(n), roughness: 0.28 }));
    dieMesh = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.45, 1.45), diceMats);
    dieMesh.position.set(0, 0.82, 1.2);
    dieMesh.castShadow = true;
    scene.add(dieMesh);

    // Drag-to-orbit & Click-to-inspect
    canvas.addEventListener('pointerdown', (e) => { isDragging = true; prevX = e.clientX; dragMoved = 0; });
    window.addEventListener('pointermove', (e) => {
      if (!isDragging) return;
      const dx = e.clientX - prevX; prevX = e.clientX; dragMoved += Math.abs(dx);
      camAngle -= dx * 0.006;
    });
    window.addEventListener('pointerup', (e) => {
      if (!isDragging) return;
      isDragging = false;
      if (dragMoved < 6) {
        const rect = canvas.getBoundingClientRect();
        const mouse = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
        raycaster.setFromCamera(mouse, camera);
        const hits = raycaster.intersectObjects(tileMeshes);
        if (hits.length) openDeedModal(hits[0].object.userData.tileId);
      }
    });

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    animateLoop();
  }

  function sync3DUpgrades() {
    const w = getW();
    Object.keys(upgradeGroups).forEach(tidStr => {
      const tid = Number(tidStr), grp = upgradeGroups[tid];
      while (grp.children.length) grp.remove(grp.children[0]);
      const pr = w.properties[tid];
      if (!pr) return;

      // Sleek thin 4-sided 3D border frame around owned NFT tile (Green=YOU, Red=Rival, Blue=Frozen)
      const isMe = pr.ownerId === 'YOU';
      const ownerObj = isMe ? w.player : w.rivals.find(r => r.id === pr.ownerId);
      const frozen = ownerObj && ownerObj.debt > 0;
      const frameCol = frozen ? '#60a5fa' : (isMe ? '#22c55e' : '#ef4444');
      const frameMat = new THREE.MeshStandardMaterial({
        color: frameCol,
        emissive: frameCol,
        emissiveIntensity: 0.22,
        roughness: 0.35
      });
      const s = 1.76, thick = 0.045, hgt = 0.035;
      [
        [s, hgt, thick, 0, hgt / 2, -s / 2],
        [s, hgt, thick, 0, hgt / 2,  s / 2],
        [thick, hgt, s, -s / 2, hgt / 2, 0],
        [thick, hgt, s,  s / 2, hgt / 2, 0]
      ].forEach(([w0, h0, d0, x0, y0, z0]) => {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(w0, h0, d0), frameMat);
        bar.position.set(x0, y0, z0);
        grp.add(bar);
      });

      if (pr.level === 5) {
        const hotel = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 0.34), new THREE.MeshStandardMaterial({ color: '#ef4444' }));
        hotel.position.set(0, 0.26, -0.32); hotel.castShadow = true; grp.add(hotel);
      } else {
        for (let h = 0; h < pr.level; h++) {
          const house = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), new THREE.MeshStandardMaterial({ color: '#22c55e' }));
          house.position.set(-0.38 + h * 0.25, 0.12, -0.32); house.castShadow = true; grp.add(house);
        }
      }
    });

    // Animate 3D Jail Cage dropping down if YOU are in jail!
    if (jailCageGroup) {
      if (w.player.inJail) {
        jailCageGroup.visible = true;
        jailTargetY = 0.14;
      } else {
        jailTargetY = 4.5;
      }
    }
  }

  function actorSlotCoords(actorId, tileId, inJail = false) {
    const base = tileWorldPos(tileId);
    if (tileId === 7) {
      if (inJail) {
        // Inside the inner orange/black Jail Cell cage!
        return { x: base.x - 0.32, z: base.z - 0.32 };
      }
      // Outer Just Visiting L-strip so visitors never clip into the Jail cage!
      const visitSlots = [
        [0.48, -0.45], [0.48, 0.05], [0.48, 0.52],
        [0.05, 0.52], [-0.42, 0.52], [0.3, 0.3]
      ];
      const idx = actorId === 'YOU' ? 3 : ((actorId.charCodeAt(1) || 1) % visitSlots.length);
      return { x: base.x + visitSlots[idx][0], z: base.z + visitSlots[idx][1] };
    }
    const idx = actorId === 'YOU' ? 4 : ((actorId.charCodeAt(1) || 0) % SLOT_OFFSETS.length);
    const [ox, oz] = SLOT_OFFSETS[idx];
    return { x: base.x + ox, z: base.z + oz };
  }

  function sync3DActors() {
    if (!scene) return;
    const w = getW();
    const all = [w.player, ...w.rivals];
    const keepIds = new Set(all.map(a => a.id));

    Object.keys(actorMeshes).forEach(id => {
      if (!keepIds.has(id)) { scene.remove(actorMeshes[id]); delete actorMeshes[id]; }
    });

    all.forEach((a) => {
      if (!actorMeshes[a.id]) {
        const mesh = make3DFigurine(a.skin, a.id === 'YOU');
        const c = actorSlotCoords(a.id, a.pos, a.inJail);
        mesh.position.set(c.x, 0.14, c.z);
        scene.add(mesh);
        actorMeshes[a.id] = mesh;
      }
    });
  }

  function queueSmoothHop(actorId, fromTile, toTile, durationMs = 380, destInJail = false) {
    return new Promise(resolve => {
      const mesh = actorMeshes[actorId];
      if (!mesh) { resolve(); return; }
      const p0 = { x: mesh.position.x, z: mesh.position.z };
      const p1 = actorSlotCoords(actorId, toTile, destInJail);
      activeHops.push({
        mesh,
        x0: p0.x, z0: p0.z,
        x1: p1.x, z1: p1.z,
        start: performance.now(),
        dur: durationMs,
        peak: actorId === 'YOU' ? 1.25 : 0.85,
        resolve
      });
    });
  }

  function animateLoop(now = performance.now()) {
    requestAnimationFrame(animateLoop);
    if (!renderer) return;

    camera.position.x = Math.sin(camAngle) * camDist;
    camera.position.z = Math.cos(camAngle) * camDist;
    camera.position.y = camDist * camPitch;
    camera.lookAt(0, 0.2, 0);

    // Smoothly drop / lift 3D Iron Jail Cage!
    if (jailCageGroup && jailCageGroup.visible) {
      jailCageGroup.position.y += (jailTargetY - jailCageGroup.position.y) * 0.14;
      if (jailTargetY > 4 && jailCageGroup.position.y > 4.2) jailCageGroup.visible = false;
    }

    // Smooth 60fps parabolic hops
    for (let i = activeHops.length - 1; i >= 0; i--) {
      const h = activeHops[i];
      const rawT = Math.min(1, (now - h.start) / h.dur);
      const t = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;
      h.mesh.position.x = h.x0 + (h.x1 - h.x0) * t;
      h.mesh.position.z = h.z0 + (h.z1 - h.z0) * t;
      h.mesh.position.y = 0.14 + Math.sin(rawT * Math.PI) * h.peak;

      const stretch = 1 + Math.sin(rawT * Math.PI) * 0.12;
      h.mesh.scale.set(FIG_SCALE / Math.sqrt(stretch), FIG_SCALE * stretch, FIG_SCALE / Math.sqrt(stretch));

      if (rawT >= 1) {
        h.mesh.position.set(h.x1, 0.14, h.z1);
        h.mesh.scale.setScalar(FIG_SCALE);
        activeHops.splice(i, 1);
        h.resolve();
      }
    }

    // Single 3D Die Tumble
    if (dieAnim) {
      const elapsed = (now - dieAnim.start) / dieAnim.dur;
      if (elapsed < 1) {
        const bounce = Math.abs(Math.sin(elapsed * Math.PI * 3)) * (1 - elapsed) * 2.5;
        dieMesh.position.y = 0.82 + bounce;
        dieMesh.rotation.x += 0.23;
        dieMesh.rotation.y += 0.2;
      } else {
        dieMesh.position.y = 0.82;
        const faceRot = {
          1: [0, 0, Math.PI / 2],
          2: [0, 0, -Math.PI / 2],
          3: [0, 0, 0],
          4: [Math.PI, 0, 0],
          5: [-Math.PI / 2, 0, 0],
          6: [Math.PI / 2, 0, 0]
        };
        const r = faceRot[dieAnim.val] || [0, 0, 0];
        dieMesh.rotation.set(r[0], r[1], r[2]);
        const done = dieAnim.resolve;
        dieAnim = null;
        done();
      }
    }

    renderer.render(scene, camera);
  }

  // ---- WORLD MANAGEMENT ----
  function createWorld(wid) {
    const w = {
      worldId: wid, day: 1, liveBoost: false, boardPool: 100, burnedTotal: 0, extraHumans: 0,
      lastYieldClaimDay: 0,
      loan: null,      // { collateral, principal, repayTotal, dueDay }
      auctions: {},    // tileId -> { tileId, sellerId, minBid, topBid, topBidder }
      player: {
        id: 'YOU', name: playerName, skin: selectedSkin, isBot: false,
        pos: 0, balance: CFG.starter, debt: 0, debtCreditor: '',
        inJail: false, laps: 0, rollsUsed: 0, extraBought: 0, nextRechargeAt: 0
      },
      rivals: [], properties: {},
      logs: [{ cls: 'good', text: `Entered Classic World #${wid} with 1,500 MONOLY! (5% action tax -> 70% Pool / 30% Burned)` }]
    };
    worlds[wid] = w;
    syncRivals(w);
    saveAllProgress();
    return w;
  }

  function syncRivals(w) {
    const totalHumans = 1 + w.extraHumans;
    const neededBots = Math.max(0, TARGET_WORLD_ROLLERS - totalHumans);
    const humans = w.rivals.filter(r => !r.isBot);
    const bots = w.rivals.filter(r => r.isBot);

    while (humans.length < w.extraHumans) {
      const i = humans.length + 1;
      humans.push({ id: `H${i}`, name: `Mogul_${100 + i}`, isBot: false, skin: SKINS[i % SKINS.length].id, pos: 0, balance: CFG.starter, debt: 0, inJail: false });
    }
    while (humans.length > w.extraHumans) humans.pop();

    while (bots.length < neededBots) {
      const i = bots.length;
      bots.push({ id: `B${i + 1}`, name: BOT_HANDLES[i % BOT_HANDLES.length], isBot: true, skin: SKINS[(i + 1) % SKINS.length].id, pos: 0, balance: CFG.starter, debt: 0, inJail: false });
    }
    while (bots.length > neededBots) bots.pop();

    w.rivals = [...humans, ...bots];
    sync3DActors();
  }

  // ---- INTERACTIVE MINI-GAMES (SPIN WHEEL & COIN FLIP!) ----
  function openSpinMiniGame() {
    const w = getW(), p = w.player;
    const lm = lapMult(p.laps);
    const p1 = Math.round(90 * lm), p2 = Math.round(190 * lm), p3 = Math.round(340 * lm);
    document.getElementById('deedStrip').className = 'deed-strip strip-pink';
    document.getElementById('deedStrip').textContent = '🎡 LUCKY SPIN WHEEL MINI-GAME!';
    document.getElementById('deedVisual').textContent = '🎡';
    document.getElementById('deedStats').innerHTML = `<strong>FREE BONUS SPIN! (Lap Streak ${lm}× applied!)</strong><br>Win <strong>+${p1} M</strong>, <strong>+${p2} M</strong>, <strong>+${p3} M</strong>, or <strong>+1 FREE ROLL!</strong>`;

    const acts = document.getElementById('deedActions');
    acts.innerHTML = '';
    const spinBtn = document.createElement('button');
    spinBtn.className = 'comic-btn btn-green';
    spinBtn.textContent = '🎡 SPIN NOW!';
    spinBtn.onclick = () => {
      const prizes = [
        { lbl: `+${p1} MONOLY!`, fn: () => { p.balance += p1; } },
        { lbl: `+${p2} MONOLY!`, fn: () => { p.balance += p2; } },
        { lbl: `+${p3} JACKPOT!`, fn: () => { p.balance += p3; } },
        { lbl: '+1 FREE ROLL!', fn: () => { p.rollsUsed = Math.max(0, p.rollsUsed - 1); } }
      ];
      const pick = prizes[Math.floor(Math.random() * prizes.length)];
      pick.fn();
      addLog(`🎡 Spin Wheel (${lm}× Lap Bonus): ${pick.lbl}`, 'good');
      floatPopup(`🎡 ${pick.lbl}`);
      closeDeedModal();
      renderHUD();
    };
    acts.appendChild(spinBtn);
    document.getElementById('deedModal').classList.remove('hidden');
  }

  function openCoinFlipMiniGame() {
    const w = getW(), p = w.player;
    document.getElementById('deedStrip').className = 'deed-strip strip-blue';
    document.getElementById('deedStrip').textContent = '🪙 DOUBLE-OR-NOTHING COIN FLIP!';
    document.getElementById('deedVisual').textContent = '🪙';
    document.getElementById('deedStats').innerHTML = 'Bet <strong>50 MONOLY</strong> on a fair 50/50 flip to win <strong>+100 MONOLY</strong> — or pass safely!';

    const acts = document.getElementById('deedActions');
    acts.innerHTML = '';
    const flip = (choice) => {
      if (p.balance < 50) return;
      p.balance -= 50;
      const win = Math.random() < 0.5;
      if (win) {
        p.balance += 100;
        addLog(`🪙 Coin Flip (${choice}): WON +50 M net!`, 'good');
        floatPopup('🪙 WON +100 M!');
      } else {
        collectActionTax(50);
        addLog(`🪙 Coin Flip (${choice}): Lost 50 M.`, 'bad');
        floatPopup('🪙 -50 M');
      }
      closeDeedModal();
      renderHUD();
    };
    const bH = document.createElement('button');
    bH.className = 'comic-btn btn-yellow'; bH.textContent = '🪙 HEADS (50 M)'; bH.disabled = p.balance < 50;
    bH.onclick = () => flip('HEADS');
    const bT = document.createElement('button');
    bT.className = 'comic-btn btn-orange'; bT.textContent = '🪙 TAILS (50 M)'; bT.disabled = p.balance < 50;
    bT.onclick = () => flip('TAILS');
    const bP = document.createElement('button');
    bP.className = 'comic-btn btn-white'; bP.textContent = 'PASS'; bP.onclick = closeDeedModal;
    acts.append(bH, bT, bP);
    document.getElementById('deedModal').classList.remove('hidden');
  }

  // ---- UI RENDERING ----
  function renderSelectScreen() {
    const stage = document.getElementById('selectStage');
    stage.innerHTML = '';
    SKINS.forEach(s => {
      const card = document.createElement('div');
      card.className = 'pedestal-card' + (selectedSkin === s.id ? ' selected' : '');
      card.innerHTML = `
        <div class="pedestal-tag">${selectedSkin === s.id ? '★ SELECTED' : '&nbsp;'}</div>
        <div class="pedestal-fig"><img src="${s.img}" alt="${s.name}" /></div>
        <div class="pedestal-name">${s.name}</div>
        <div class="pedestal-trait">${s.trait}</div>
      `;
      card.onclick = () => { selectedSkin = s.id; renderSelectScreen(); };
      stage.appendChild(card);
    });
    const cur = SKINS.find(x => x.id === selectedSkin) || SKINS[0];
    const selW = document.getElementById('selectStartWorld');
    if (selW) {
      const prevVal = Number(selW.value) || currentWorldId || 1;
      selW.innerHTML = '';
      for (let i = 1; i <= MAX_WORLDS_PER_WALLET; i++) {
        const wk = worlds[i];
        const opt = document.createElement('option');
        opt.value = String(i);
        if (wk) {
          const myCnt = Object.values(wk.properties || {}).filter(p => p.ownerId === 'YOU').length;
          opt.textContent = `💾 World #${i} (Continue: ${wk.player.balance.toLocaleString()} M · ${myCnt} NFTs)`;
        } else {
          opt.textContent = `✨ World #${i} (New Game · 15/15 NFTs Free)`;
        }
        if (i === prevVal) opt.selected = true;
        selW.appendChild(opt);
      }
    }
    const sb = document.getElementById('btnStartGame');
    if (sb) {
      if (!connectedWallet) {
        sb.disabled = true;
        sb.textContent = '🔒 CONNECT WALLET TO PLAY';
      } else {
        const chosenW = selW ? Number(selW.value) : 1;
        sb.disabled = false;
        sb.textContent = worlds[chosenW] ? `▶ CONTINUE AS ${cur.name.toUpperCase()}!` : `▶ PLAY AS ${cur.name.toUpperCase()}!`;
      }
    }
  }

  function renderHUD() {
    const w = getW(), p = w.player;
    const sel = document.getElementById('worldSelect');
    const opts = [];
    for (let i = 1; i <= MAX_WORLDS_PER_WALLET; i++) {
      const wk = worlds[i];
      if (wk) {
        const free = TOTAL_NFTS - Object.keys(wk.properties).length;
        opts.push(`<option value="${i}" ${i === currentWorldId ? 'selected' : ''}>World #${i} (${free}/${TOTAL_NFTS})</option>`);
      } else {
        opts.push(`<option value="${i}" ${i === currentWorldId ? 'selected' : ''}>World #${i} (New)</option>`);
      }
    }
    sel.innerHTML = opts.join('');

    document.getElementById('hudAvatar').innerHTML = skinSvg(p.skin);
    document.getElementById('hudName').textContent = p.name;
    document.getElementById('hudBalance').textContent = `${p.balance.toLocaleString()} MONOLY`;

    const maxRolls = FREE_ROLLS_PER_DAY + p.extraBought;
    const left = Math.max(0, maxRolls - p.rollsUsed);
    const freeLeft = Math.max(0, FREE_ROLLS_PER_DAY - p.rollsUsed);
    const bonusLeft = Math.max(0, left - freeLeft);
    document.getElementById('hudRolls').textContent = `${freeLeft}/8 Free + ${bonusLeft} Bonus (Max 13)`;
    document.getElementById('hudLaps').textContent = `${p.laps} (+${lapBonus(p.laps)}×)`;
    document.getElementById('hudExtra').textContent = `${p.extraBought}/5`;
    document.getElementById('hudExtraMain').textContent = `${p.extraBought}/5`;
    document.getElementById('hudBoostPill').classList.toggle('hidden', !w.liveBoost);

    const myIds = Object.keys(w.properties).filter(id => w.properties[id].ownerId === 'YOU');
    document.getElementById('hudOwned').textContent = `${myIds.length}/${TOTAL_NFTS}`;
    document.getElementById('hudPool').textContent = `${w.boardPool.toLocaleString()} M`;
    document.getElementById('hudBurned').textContent = `${w.burnedTotal.toLocaleString()} M`;
    const pend = myPendingDailyYield();
    const alreadyClaimed = w.lastYieldClaimDay === w.day;
    const rollsDone = p.rollsUsed >= FREE_ROLLS_PER_DAY;
    const claimBtn = document.getElementById('btnClaimYield');
    if (alreadyClaimed) {
      claimBtn.textContent = '✅ CLAIMED TODAY';
      claimBtn.disabled = true;
    } else if (!rollsDone) {
      claimBtn.textContent = `🔒 DO 8 ROLLS TO CLAIM (${p.rollsUsed}/8 · ${pend} M)`;
      claimBtn.disabled = true;
    } else {
      claimBtn.textContent = `💰 CLAIM STAKED YIELD (${pend} M)`;
      claimBtn.disabled = pend <= 0 || p.debt > 0;
    }

    document.getElementById('lbSub').textContent = `Top Moguls in World #${w.worldId}`;
    const lb = [p, ...w.rivals].map(a => ({
      id: a.id, name: a.name, skin: a.skin, balance: a.balance, inJail: a.inJail,
      nfts: Object.values(w.properties).filter(pr => pr.ownerId === a.id).length
    })).sort((a, b) => (b.balance + b.nfts * 200) - (a.balance + a.nfts * 200));

    document.getElementById('leaderboardList').innerHTML = lb.map((r, i) => `
      <div class="lb-row ${r.id === 'YOU' ? 'is-me' : ''}">
        <div class="lb-left">
          <span class="lb-rank">#${i + 1}</span>
          <span class="lb-icon">${skinSvg(r.skin)}</span>
          <strong>${r.name}${r.id === 'YOU' ? ' (You)' : ''}</strong> ${r.inJail ? '🚔' : ''}
        </div>
        <div class="lb-right"><div>${r.balance.toLocaleString()} M</div><div class="lb-nfts">${r.nfts} NFTs</div></div>
      </div>
    `).join('');

    document.getElementById('jailAlert').classList.toggle('hidden', !p.inJail);
    document.getElementById('btnPayBail').disabled = p.balance < CFG.bail;
    const da = document.getElementById('debtAlert');
    if (p.debt > 0) {
      da.classList.remove('hidden');
      document.getElementById('debtText').innerHTML = `❄️ <strong>FROZEN!</strong> Owed ${p.debt} M — sell an NFT or pay debt!`;
      document.getElementById('btnPayDebt').disabled = p.balance < p.debt;
    } else da.classList.add('hidden');

    document.getElementById('btnRoll').disabled = animating || left <= 0 || p.debt > 0;
    const canBuyExtra = p.extraBought < MAX_EXTRA_ROLLS && p.balance >= CFG.extraRollCost;
    document.getElementById('btnBuyRoll').disabled = !canBuyExtra;
    document.getElementById('btnBuyRollMain').disabled = !canBuyExtra;
    updateRollTimerUI();

    const mpl = document.getElementById('myPropsList');
    if (!myIds.length) {
      mpl.innerHTML = `<div class="empty-note">No NFTs yet! Land on any unowned colored shop to buy it exclusively.</div>`;
    } else {
      mpl.innerHTML = myIds.map(idStr => {
        const id = Number(idStr), tile = TILES[id], pr = w.properties[id];
        const meta = nftMeta(tile, w.worldId);
        const rb = rentBreakdown(tile, pr.level, 'YOU');
        const uc = upCost(tile, pr.level), sv = sellVal(tile, pr.level);
        const hotelLocked = pr.level === 4 && !rb.cs.isFullSet;
        const hasTkt = (p.upgradeTickets || 0) > 0;
        const upLabel = pr.level >= 5 ? 'MAX 🏨' : (hotelLocked ? `🔒 ${rb.cs.owned}/${rb.cs.total}` : (hasTkt ? `🎟️ FREE UP (${p.upgradeTickets})` : (pr.level === 4 ? `🏨 +${uc}` : `UP +${uc}`)));
        const lockMs = stakeLockRemainingMs(pr);
        const stakeStatusTxt = pr.staked ? (lockMs > 0 ? `🔒 Locked (${formatLockTime(lockMs)})` : '🔒 Staked (Unlockable)') : 'Unstaked';
        const stakeBtnTxt = pr.staked ? (lockMs > 0 ? `🔒 ${Math.ceil(lockMs / 3600000)}h` : '🔓 Unstake') : '🔒 Stake (3d)';
        return `<div class="prop-item">
          <div class="prop-item-top strip-${tile.color}">
            <span>${meta.tokenStr} · ${tile.icon} ${tile.name}</span>
            <span>Rent: ${p.debt > 0 ? '0❄️' : rb.rent + ' M'}</span>
          </div>
          <div class="prop-item-meta">
            <span><span class="tier-badge ${meta.cls}">${meta.tier} ${meta.rarityMult}×</span> · W#${w.worldId} · Lv.${pr.level} (${rb.totalMult}×)</span>
            <span>${stakeStatusTxt}</span>
          </div>
          <div class="prop-item-bot">
            <button class="comic-btn ${pr.staked ? 'btn-yellow' : 'btn-white'}" data-stake="${id}">${stakeBtnTxt}</button>
            <button class="comic-btn btn-blue" data-bid="${id}" ${pr.staked ? 'disabled title="Unstake first (3-day lock)"' : 'title="List for Player Bids"'}>🔨 Bid</button>
            <button class="comic-btn btn-green" data-up="${id}" ${pr.level >= 5 || hotelLocked || (!hasTkt && p.balance < uc) || p.debt > 0 ? 'disabled' : ''}>${upLabel}</button>
            <button class="comic-btn btn-red" data-sell="${id}" ${pr.staked ? 'disabled title="Unstake first (3-day lock)"' : 'title="Instant sell to Bank Wallet"'}>🏦 +${sv}</button>
          </div>
        </div>`;
      }).join('');
      mpl.querySelectorAll('[data-stake]').forEach(b => b.onclick = () => toggleStake(Number(b.dataset.stake)));
      mpl.querySelectorAll('[data-bid]').forEach(b => b.onclick = () => listNftForBids(Number(b.dataset.bid)));
      mpl.querySelectorAll('[data-up]').forEach(b => b.onclick = () => upgradeProp(Number(b.dataset.up)));
      mpl.querySelectorAll('[data-sell]').forEach(b => b.onclick = () => sellProp(Number(b.dataset.sell)));
    }

    document.getElementById('eventLog').innerHTML = w.logs.map(l => `<div class="log-entry ${l.cls}">${l.text}</div>`).join('');
    const btnNW = document.getElementById('btnNewWorld');
    if (btnNW) btnNW.disabled = Object.keys(worlds).length >= MAX_WORLDS_PER_WALLET;
    sync3DUpgrades();
    renderGM();
    renderBankModal();
    saveAllProgress();
  }

  // ---- BANK OF MONOLY: LOANS & NFT AUCTIONS ----
  function renderBankModal() {
    const w = getW();
    if (!w) return;
    const statusEl = document.getElementById('bankLoanStatus');
    const takeBtn = document.getElementById('btnTakeLoan');
    const repayBtn = document.getElementById('btnRepayLoan');
    if (!statusEl) return;

    if (!w.loan) {
      statusEl.innerHTML = `Wallet GEN: <strong>${walletOnGenLayer ? walletGenBal.toFixed(2) + ' GEN' : 'Switch to GenLayer Testnet (4221)'}</strong><br>No active loan. Lock real Testnet <strong>GEN</strong> collateral below to borrow MONOLY for 7 days (8% interest).`;
      takeBtn.disabled = !walletOnGenLayer || walletGenBal < 5;
      repayBtn.disabled = true;
    } else {
      const daysLeft = Math.max(0, w.loan.dueDay - w.day);
      statusEl.innerHTML = `🔒 Active Loan: <strong>${w.loan.principal} M</strong> (Collateral: <strong>${w.loan.collateral}</strong>) · Repay: <strong>${w.loan.repayTotal} M</strong> · Due in <strong>${daysLeft} day(s)</strong> (Day ${w.loan.dueDay})`;
      takeBtn.disabled = true;
      repayBtn.disabled = w.player.balance < w.loan.repayTotal;
    }

    // Cash Out & Testnet MONOLY/GEN/USDC Pool UI (5+ laps, min $10 eq., 5% Bank discount, floating treasury price!)
    const wdEl = document.getElementById('bankWithdrawStatus');
    const wdBtn = document.getElementById('btnWithdraw');
    if (wdEl && wdBtn) {
      const p = w.player;
      if (w.poolMonoly == null) w.poolMonoly = CFG.poolSeedMonoly;
      if (w.poolGen == null) w.poolGen = CFG.poolSeedGen;
      if (w.poolUsdc == null) w.poolUsdc = CFG.poolSeedUsdc;
      if (p.usdcBal == null) p.usdcBal = CFG.starterUsdc;

      const spot = monolySpotUsd(w); // e.g. $0.000100 / M
      const minM = Math.ceil(CFG.minWithdrawUsd / spot);
      const lapsOk = p.laps >= CFG.minWithdrawLaps;
      const balOk = p.balance >= minM;
      const asset = (document.getElementById('withdrawAsset') || { value: 'USDC' }).value;
      const amtInput = document.getElementById('withdrawAmt');
      const reqM = Math.max(100, Number(amtInput ? amtInput.value : minM) || minM);
      const netM = reqM * (1 - CFG.bankDiscountPct / 100);
      const netUsd = Math.min(w.poolUsdc * 0.5, netM * spot);
      const preview = asset === 'ETH'
        ? `${(netUsd / CFG.ethPriceUsd).toFixed(5)} ETH ($${netUsd.toFixed(2)})`
        : (asset === 'GEN'
          ? `${(netUsd / CFG.genPriceUsd).toFixed(1)} GEN ($${netUsd.toFixed(2)})`
          : `$${netUsd.toFixed(2)} USDC`);
      const totalOut = (w.withdrawnUsd || 0).toFixed(2);
      wdEl.innerHTML =
        `🌊 <strong>Testnet Pool:</strong> ${(w.poolMonoly / 1000).toFixed(1)}k M / ${w.poolGen.toFixed(0)} GEN / <strong>$${w.poolUsdc.toFixed(2)} USDC</strong> · Spot: <strong>$${spot.toFixed(4)}/M</strong><br>` +
        `🧠 Wallet GEN: <strong>${walletOnGenLayer ? walletGenBal.toFixed(2) + ' GEN' : 'Switch to 4221'}</strong> · ${lapsOk ? '✅' : '🔒'} Laps: <strong>${p.laps}/${CFG.minWithdrawLaps}</strong> · ${balOk ? '✅' : '🔒'} Min $${CFG.minWithdrawUsd}: <strong>${minM.toLocaleString()} M</strong><br>` +
        `Bank Buyback (95%): <strong>${preview}</strong> · Withdrawn: <strong>$${totalOut}</strong>`;
      // Keep button clickable so clicking always explains any unmet requirement inline instead of silent no-op!
      wdBtn.disabled = false;
      const fpBtn = document.getElementById('btnFundPool');
      if (fpBtn) fpBtn.disabled = !walletOnGenLayer || walletGenBal < 10;
    }

    const aucEl = document.getElementById('bankAuctionsList');
    const aucs = Object.values(w.auctions || {});
    if (!aucs.length) {
      aucEl.innerHTML = '<div class="empty-note">No live auctions yet. Open any NFT you own and click <strong>🔨 LIST FOR BIDS</strong> to receive player offers!</div>';
    } else {
      aucEl.innerHTML = aucs.map(a => {
        const tile = TILES[a.tileId];
        return `<div class="auction-row">
          <div>
            <strong>${tile.icon} ${tile.name}</strong><br>
            <span class="mini-sub">Top Bid: <strong>${a.topBid} M</strong> by <strong>${a.topBidder}</strong></span>
          </div>
          <div style="display:flex;gap:5px;">
            <button class="comic-btn btn-green" data-accept="${a.tileId}">✅ ACCEPT (${a.topBid} M)</button>
            <button class="comic-btn btn-red" data-cancel="${a.tileId}">✕</button>
          </div>
        </div>`;
      }).join('');
      aucEl.querySelectorAll('[data-accept]').forEach(b => b.onclick = () => acceptAuctionBid(Number(b.dataset.accept)));
      aucEl.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => cancelAuction(Number(b.dataset.cancel)));
    }
  }

  function setBankMsg(msg, isOk = false) {
    const el = document.getElementById('bankWithdrawMsg');
    if (el) {
      el.textContent = msg;
      el.style.color = isOk ? '#15803d' : '#b91c1c';
    }
    if (msg) showToast(msg);
  }

  async function withdrawToCrypto() {
    const w = getW(), p = w.player;
    if (w.poolMonoly == null) w.poolMonoly = CFG.poolSeedMonoly;
    if (w.poolGen == null) w.poolGen = CFG.poolSeedGen;
    if (w.poolUsdc == null) w.poolUsdc = CFG.poolSeedUsdc;
    const spot = monolySpotUsd(w);
    const minM = Math.ceil(CFG.minWithdrawUsd / spot);
    if (p.laps < CFG.minWithdrawLaps) {
      setBankMsg(`🔒 Complete ${CFG.minWithdrawLaps} laps first (${p.laps}/${CFG.minWithdrawLaps}) to unlock Cash Out!`);
      return;
    }
    if (p.debt > 0) { setBankMsg('❌ Pay your debt before withdrawing!'); return; }
    const amtInput = document.getElementById('withdrawAmt');
    const reqM = Math.floor(Number(amtInput ? amtInput.value : minM) || 0);
    if (reqM < minM) {
      setBankMsg(`❌ Minimum cash-out is ${minM.toLocaleString()} M ($${CFG.minWithdrawUsd} eq.) — enter at least ${minM}!`);
      if (amtInput) amtInput.value = minM;
      return;
    }
    if (p.balance < reqM) { setBankMsg(`❌ Not enough MONOLY (you have ${p.balance.toLocaleString()} M, asked for ${reqM.toLocaleString()} M)!`); return; }

    const asset = (document.getElementById('withdrawAsset') || { value: 'GEN' }).value;
    const netM = reqM * (1 - CFG.bankDiscountPct / 100);
    const netUsd = Math.min(w.poolUsdc * 0.5, netM * spot);
    const genOut = +(netUsd / CFG.genPriceUsd).toFixed(2);
    if (asset === 'GEN' && (genOut <= 0 || genOut > w.poolGen)) {
      setBankMsg(`🛡️ Pool GEN reserve too low! Need ${genOut} GEN, Pool has ${w.poolGen.toFixed(2)} GEN.`);
      addLog(`🛡️ Cash-out blocked: Pool GEN reserve too low (${w.poolGen.toFixed(2)} GEN available).`, 'bad');
      return;
    }
    if (netUsd <= 0 || netUsd > w.poolUsdc) {
      setBankMsg(`🛡️ Pool reserve too low! Available: $${w.poolUsdc.toFixed(2)}.`);
      return;
    }

    const outTxt = `${genOut.toFixed(2)} GEN ($${netUsd.toFixed(2)})`;
    setBankMsg(`⏳ Opening Rabby Wallet to confirm ${reqM.toLocaleString()} M → ${outTxt}...`, true);

    // STRICT WALLET CONFIRMATION — if user clicks Cancel in Rabby, ZERO MONOLY is deducted!
    const paid = await sendStrictGenPayment(0.0001, `Cash out ${reqM.toLocaleString()} MONOLY -> ${outTxt}`);
    if (!paid || !paid.ok) {
      setBankMsg((paid && paid.error) ? paid.error : '❌ Cancelled in wallet — 0 MONOLY deducted.');
      return;
    }

    p.balance -= reqM;
    w.poolMonoly += reqM;
    w.poolUsdc = Math.max(0, +(w.poolUsdc - netUsd).toFixed(2));
    if (asset === 'GEN') w.poolGen = Math.max(0, +(w.poolGen - genOut).toFixed(2));
    collectActionTax(reqM, true);
    w.withdrawnUsd = +((w.withdrawnUsd || 0) + netUsd).toFixed(2);
    setBankMsg(`✅ Sold ${reqM.toLocaleString()} M → ${outTxt} (Testnet pool ledger updated!)`, true);
    addLog(`💸 POOL CASHOUT: Sold ${reqM.toLocaleString()} M (5% discount) → ${outTxt} (Testnet pool ledger; on-chain GEN payout activates on Chain 4221 contract deploy)!`, 'good');
    floatPopup(`💸 +${outTxt}!`);
    renderHUD();
  }

  async function fundLiquidityPool() {
    const w = getW();
    const paid = await sendStrictGenPayment(10, 'Fund Liquidity Pool (+10 GEN)');
    if (!paid.ok) return;
    w.poolGen = +((w.poolGen || CFG.poolSeedGen) + 10).toFixed(2);
    w.poolUsdc = +((w.poolUsdc || CFG.poolSeedUsdc) + 10 * CFG.genPriceUsd).toFixed(2);
    addLog(`🌊 FUNDED POOL: Added +10 GEN to Liquidity Pool (Now ${w.poolGen.toFixed(0)} GEN · Spot $${monolySpotUsd(w).toFixed(4)}/M)!`, 'good');
    floatPopup('🌊 +10 GEN ADDED TO POOL!');
    renderHUD();
  }

  async function takeBankLoan() {
    const w = getW();
    if (w.loan) return;
    const key = document.getElementById('loanAsset').value;
    const offer = LOAN_OFFERS[key];
    if (!offer) { showToast('ETH & USDC collateral coming soon — select a GEN tier!'); return; }
    const paid = await sendStrictGenPayment(offer.genAmount, `Loan Collateral (${offer.collateral})`);
    if (!paid.ok) return;
    const repayTotal = Math.ceil(offer.principal * (1 + offer.interestPct / 100));
    w.loan = { collateral: offer.collateral, genAmount: offer.genAmount, principal: offer.principal, repayTotal, dueDay: w.day + offer.termDays };
    w.poolGen = +((w.poolGen || CFG.poolSeedGen) + offer.genAmount).toFixed(2);
    w.player.balance += offer.principal;
    addLog(`🏦 Bank Loan: Locked ${offer.collateral} on-chain → Borrowed +${offer.principal} M (Repay ${repayTotal} M by Day ${w.loan.dueDay})`, 'ai');
    floatPopup(`🏦 +${offer.principal} M LOAN!`);
    renderHUD();
  }

  function repayBankLoan() {
    const w = getW();
    if (!w.loan || w.player.balance < w.loan.repayTotal) return;
    const interest = w.loan.repayTotal - w.loan.principal;
    w.player.balance -= w.loan.repayTotal;
    collectActionTax(interest * 4); // interest feeds Board Pool + Burn!
    const col = w.loan.collateral;
    w.loan = null;
    addLog(`✅ Repaid Bank Loan! ${col} collateral unlocked.`, 'good');
    floatPopup('🔓 COLLATERAL FREE!');
    renderHUD();
  }

  function checkLoanLiquidation(w) {
    if (w.loan && w.day > w.loan.dueDay) {
      const col = w.loan.collateral;
      collectActionTax(w.loan.principal);
      w.loan = null;
      addLog(`💥 LOAN DEFAULTED PAST DAY 7! Bank liquidated your ${col} collateral!`, 'bad');
      floatPopup('💥 COLLATERAL LIQUIDATED!');
    }
  }

  function propMarketVal(tileId, pr) {
    const tile = TILES[tileId];
    return Math.floor(tile.price * (1 + ((pr ? pr.level : 1) - 1) * 0.45));
  }

  function listNftForBids(tileId) {
    const w = getW(), pr = w.properties[tileId], tile = TILES[tileId];
    if (!pr || pr.ownerId !== 'YOU') return;
    if (!w.auctions) w.auctions = {};
    // Bots & rivals compete with strong offers: 1.15x to 1.55x of upgraded property value!
    const baseVal = propMarketVal(tileId, pr);
    const bidder = w.rivals[Math.floor(Math.random() * w.rivals.length)] || { name: 'CryptoFox' };
    const mult = +(1.15 + Math.random() * 0.40).toFixed(2);
    const bidAmt = Math.floor(baseVal * mult);
    w.auctions[tileId] = { tileId, sellerId: 'YOU', topBid: bidAmt, topBidder: bidder.name, mult };
    addLog(`🔨 Listed ${tile.name} for bids! ${bidder.name} bid ${bidAmt} M (${mult}×).`, 'ai');
    showToast(`🔨 ${bidder.name} bid ${bidAmt} M (${mult}×) on ${tile.name}! Open 🏦 Bank or click property to accept.`);
    renderHUD();
  }

  function maybeBotBidOnMyNft() {
    const w = getW();
    const myIds = Object.keys(w.properties).filter(id => w.properties[id].ownerId === 'YOU');
    if (!myIds.length || Math.random() > 0.25) return;
    if (!w.auctions) w.auctions = {};
    const tid = Number(myIds[Math.floor(Math.random() * myIds.length)]);
    const pr = w.properties[tid], tile = TILES[tid];
    const baseVal = propMarketVal(tid, pr);
    const mult = +(1.25 + Math.random() * 0.30).toFixed(2); // 1.25x .. 1.55x!
    const bidAmt = Math.floor(baseVal * mult);
    const existing = w.auctions[tid];
    if (existing && existing.topBid >= bidAmt) return;
    const bidder = w.rivals[Math.floor(Math.random() * w.rivals.length)] || { name: 'CryptoFox' };
    w.auctions[tid] = { tileId: tid, sellerId: 'YOU', topBid: bidAmt, topBidder: bidder.name, mult };
    addLog(`🔥 OFFER: ${bidder.name} bid ${bidAmt} M (${mult}×) for your ${tile.name}!`, 'ai');
    showToast(`🔥 ${bidder.name} bid ${bidAmt} M (${mult}×) on ${tile.name}!`);
  }

  function bidOnRivalNft(tileId, bidAmt) {
    const w = getW(), p = w.player, pr = w.properties[tileId], tile = TILES[tileId];
    if (!pr || pr.ownerId === 'YOU' || p.debt > 0) return;
    if (p.balance < bidAmt) { showToast(`Need ${bidAmt} M to place this bid!`); return; }
    const baseVal = propMarketVal(tileId, pr);
    const ratio = bidAmt / Math.max(1, baseVal);
    // Acceptance odds scale cleanly with bid premium: 1.15x -> 35%, 1.35x -> 70%, 1.50x -> 95%
    const acceptProb = ratio >= 1.48 ? 0.95 : (ratio >= 1.30 ? 0.70 : 0.35);
    if (Math.random() < acceptProb) {
      const { tax } = collectActionTax(bidAmt, true);
      const sellerNet = bidAmt - tax;
      p.balance -= bidAmt;
      const oldOwner = w.rivals.find(r => r.id === pr.ownerId);
      const oldName = pr.ownerName;
      if (oldOwner) oldOwner.balance += sellerNet;
      pr.ownerId = 'YOU';
      pr.ownerName = p.name;
      pr.staked = false;
      pr.stakedAt = 0;
      addLog(`🤝 BOUGHT ${tile.name} from ${oldName} for ${bidAmt} M (${ratio.toFixed(2)}×)!`, 'good');
      floatPopup(`🤝 WON ${tile.name}!`);
      closeDeedModal();
      renderHUD();
    } else {
      addLog(`❌ ${pr.ownerName} declined your ${bidAmt} M bid on ${tile.name}. Try a higher bid!`, 'bad');
      showToast(`❌ ${pr.ownerName} declined ${bidAmt} M — try 1.35× or 1.5×!`);
      renderHUD();
    }
  }

  function toHexUtf8(str) {
    return '0x' + Array.from(new TextEncoder().encode(str)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async function confirmWalletAction(actionLabel) {
    // Use strict 0.0001 GEN tx on GenLayer Testnet (4221) — Rabby always renders clean Sign/Cancel buttons!
    const paid = await sendStrictGenPayment(0.0001, actionLabel);
    return !!(paid && paid.ok);
  }

  async function acceptAuctionBid(tileId) {
    const w = getW(), auc = (w.auctions || {})[tileId], pr = w.properties[tileId];
    if (!auc || !pr || pr.ownerId !== 'YOU') return;
    if (pr.staked) {
      addLog(`⏳ Unstake ${TILES[tileId].name} first before selling!`, 'bad');
      return;
    }
    const ok = await confirmWalletAction(`Confirm sale of ${TILES[tileId].name} to ${auc.topBidder} for ${auc.topBid} MONOLY`);
    if (!ok) return;
    const { tax } = collectActionTax(auc.topBid);
    const net = auc.topBid - tax;
    w.player.balance += net;
    const buyer = w.rivals.find(r => r.name === auc.topBidder);
    pr.ownerId = buyer ? buyer.id : 'B1';
    pr.ownerName = auc.topBidder;
    delete w.auctions[tileId];
    addLog(`🤝 Sold ${TILES[tileId].name} to ${auc.topBidder} for ${auc.topBid} M (+${net} M net after 5% pool/burn tax)!`, 'good');
    floatPopup(`🤝 SOLD +${net} M!`);
    if (w.player.debt > 0 && w.player.balance >= w.player.debt) payDebt();
    renderHUD();
  }

  function cancelAuction(tileId) {
    const w = getW();
    if (w.auctions) delete w.auctions[tileId];
    renderHUD();
  }

  function renderGM() {
    const w = getW();
    const bots = w.rivals.filter(r => r.isBot);
    document.getElementById('gmHumans').textContent = String(1 + w.extraHumans);
    document.getElementById('gmBots').textContent = String(bots.length);
    document.getElementById('gmTreasury').textContent = `${w.boardPool.toLocaleString()} M`;
    document.getElementById('gmBurned').textContent = `${w.burnedTotal.toLocaleString()} M`;
    document.getElementById('btnGmAddHuman').disabled = w.extraHumans >= 5;
    document.getElementById('btnGmRemHuman').disabled = w.extraHumans <= 0;
    document.getElementById('gmRoster').innerHTML = [w.player, ...w.rivals].map(a => {
      const cnt = Object.values(w.properties).filter(pr => pr.ownerId === a.id).length;
      return `<div class="gm-roster-row"><span>${a.isBot ? '🤖 AUTO-BOT' : '👤 HUMAN'} · <strong>${a.name}</strong></span><span>#${a.pos} · ${a.balance} M · ${cnt} NFTs</span></div>`;
    }).join('');
  }

  function openDeedModal(tileId) {
    const w = getW(), tile = TILES[tileId];
    if (!tile || tile.type !== 'prop') return;
    const pr = w.properties[tileId];
    document.getElementById('deedStrip').className = `deed-strip strip-${tile.color}`;
    document.getElementById('deedStrip').textContent = `${tile.name.toUpperCase()} · EXCLUSIVE NFT`;
    document.getElementById('deedVisual').textContent = tile.icon;

    const lv5Full = Math.floor(tile.baseRent * 6.0 * 2.0);
    const boost = tile.liveAsset ? `<br>⚡ <strong>${tile.liveAsset} Live Oracle Tile (+50% when active)</strong>` : '';
    const stats = document.getElementById('deedStats');
    const acts = document.getElementById('deedActions');
    acts.innerHTML = '';

    if (!pr) {
      const cs = colorSetInfo(tile.color, 'YOU');
      const meta = nftMeta(tile, w.worldId);
      const genCost = GEN_PRICE_BY_TILE[tile.id] || 5;
      const canGen = walletOnGenLayer && walletGenBal >= genCost;
      stats.innerHTML = `<strong>${meta.tokenStr}</strong> <span class="tier-badge ${meta.cls}">${meta.tier} ${meta.rarityMult}×</span> · <strong>${tile.color.toUpperCase()} SET (${cs.owned}/${cs.total})</strong><br>Full Price: <strong>${tile.price} MONOLY</strong> · 🧠 Testnet GEN (<strong>20% OFF</strong>): <strong>${genCost} GEN</strong> (Wallet: <strong>${walletOnGenLayer ? walletGenBal.toFixed(2) + ' GEN' : 'Not on 4221'}</strong>)<br>Base Rent: <strong>${Math.floor(tile.baseRent * meta.rarityMult)}</strong> · Full Set: <strong>2× + Lv.5 HOTEL (${lv5Full} M!)</strong>${boost}`;
      if (w.player.pos === tileId && w.player.debt === 0) {
        const b = document.createElement('button');
        b.className = 'comic-btn btn-green';
        b.textContent = `🏠 BUY (${tile.price} M)`;
        b.disabled = w.player.balance < tile.price;
        b.onclick = () => { buyProperty(tileId, false, 0); closeDeedModal(); };
        acts.appendChild(b);

        const bg = document.createElement('button');
        bg.className = 'comic-btn btn-blue';
        bg.textContent = canGen ? `🧠 BUY (${genCost} GEN · 20% OFF)` : `🔒 NEED ${genCost} GEN`;
        bg.disabled = !canGen;
        bg.onclick = async () => { const ok = await buyProperty(tileId, true, genCost); if (ok) closeDeedModal(); };
        acts.appendChild(bg);
      }
      const p = document.createElement('button');
      p.className = 'comic-btn btn-white'; p.textContent = 'PASS / CLOSE'; p.onclick = closeDeedModal;
      acts.appendChild(p);
    } else {
      const rb = rentBreakdown(tile, pr.level, pr.ownerId);
      const ownerObj = pr.ownerId === 'YOU' ? w.player : w.rivals.find(r => r.id === pr.ownerId);
      const isFrozen = ownerObj && ownerObj.debt > 0;
      const hotelLocked = pr.level === 4 && !rb.cs.isFullSet;
      stats.innerHTML = `
        🔒 Owner: <strong>${pr.ownerName}</strong> (${isFrozen ? '❄️ FROZEN' : (pr.staked ? '🔒 STAKED' : 'ACTIVE')})<br>
        Level: <strong>Lv.${pr.level} (${rb.lvlMult}×)</strong> · ${tile.color.toUpperCase()} Set: <strong>${rb.cs.owned}/${rb.cs.total} (${rb.setMult}×)</strong>${tile.liveAsset ? ` · BTC: <strong>${rb.btcMult}×</strong>` : ''}<br>
        <strong>Total Multiplier: ${rb.totalMult}×</strong> → Current Rent: <strong>${isFrozen ? 0 : rb.rent} MONOLY</strong><br>
        🏦 Staked Yield Weight: <strong>${stakeWeight(tileId, pr)} pts</strong> (Board Pool: ${w.boardPool} M · 🔥 Burned: ${w.burnedTotal} M)
      `;
      if (pr.ownerId === 'YOU' && w.player.debt === 0) {
        const activeAuc = (w.auctions || {})[tileId];
        if (activeAuc) {
          const accBtn = document.createElement('button');
          accBtn.className = 'comic-btn btn-green';
          accBtn.textContent = `💰 ACCEPT ${activeAuc.topBid} M (${activeAuc.topBidder})`;
          accBtn.onclick = async () => { await acceptAuctionBid(tileId); closeDeedModal(); };
          acts.appendChild(accBtn);
        } else {
          const bidBtn = document.createElement('button');
          bidBtn.className = 'comic-btn btn-green';
          bidBtn.textContent = '🔨 LIST FOR BIDS';
          bidBtn.onclick = () => { listNftForBids(tileId); openDeedModal(tileId); };
          acts.appendChild(bidBtn);
        }

        const stBtn = document.createElement('button');
        const lockMs = stakeLockRemainingMs(pr);
        stBtn.className = `comic-btn ${pr.staked ? 'btn-orange' : 'btn-blue'}`;
        stBtn.textContent = pr.staked ? (lockMs > 0 ? `🔒 LOCKED (${formatLockTime(lockMs)})` : '🔓 UNSTAKE') : '🔒 STAKE (3-DAY LOCK)';
        stBtn.onclick = async () => { await toggleStake(tileId); openDeedModal(tileId); };
        acts.appendChild(stBtn);
      } else if (pr.ownerId !== 'YOU' && w.player.debt === 0) {
        const mv = propMarketVal(tileId, pr);
        const b1 = Math.floor(mv * 1.15), b2 = Math.floor(mv * 1.35), b3 = Math.floor(mv * 1.50);
        stats.innerHTML += `<br>🔨 <strong>Make Buyout Bid</strong> (Est. Value: ${mv} M):`;
        [
          { lbl: `1.15× (${b1} M)`, amt: b1, cls: 'btn-yellow' },
          { lbl: `1.35× (${b2} M)`, amt: b2, cls: 'btn-orange' },
          { lbl: `🔥 1.5× (${b3} M)`, amt: b3, cls: 'btn-green' }
        ].forEach(opt => {
          const bb = document.createElement('button');
          bb.className = `comic-btn ${opt.cls}`;
          bb.textContent = opt.lbl;
          bb.disabled = w.player.balance < opt.amt;
          bb.onclick = () => bidOnRivalNft(tileId, opt.amt);
          acts.appendChild(bb);
        });
      }
      if (pr.ownerId === 'YOU' && pr.level < 5 && w.player.debt === 0) {
        const uc = upCost(tile, pr.level);
        const u = document.createElement('button');
        u.className = 'comic-btn btn-yellow';
        u.textContent = hotelLocked ? `🔒 NEED FULL ${tile.color.toUpperCase()} SET` : (pr.level === 4 ? `🏨 HOTEL (${uc} M)` : `⬆️ LV.${pr.level + 1} (${uc} M)`);
        u.disabled = hotelLocked || w.player.balance < uc;
        u.onclick = () => { upgradeProp(tileId); closeDeedModal(); };
        acts.appendChild(u);
      }
      const c = document.createElement('button');
      c.className = 'comic-btn btn-white'; c.textContent = 'CLOSE'; c.onclick = closeDeedModal;
      acts.appendChild(c);
    }
    document.getElementById('deedModal').classList.remove('hidden');
  }
  function closeDeedModal() { document.getElementById('deedModal').classList.add('hidden'); }

  async function buyProperty(tileId, useGen = false, genCost = 0) {
    const w = getW(), p = w.player, tile = TILES[tileId];
    if (w.properties[tileId] || p.debt > 0) return false;
    const meta = nftMeta(tile, w.worldId);
    if (useGen) {
      // STRICT REAL TESTNET GEN PAYMENT — blocks if insufficient GEN or tx cancelled or non-GenLayer chain!
      const paid = await sendStrictGenPayment(genCost, `Mint ${meta.tokenStr} ${tile.name}`);
      if (!paid.ok) return false;
      w.poolGen = +((w.poolGen || CFG.poolSeedGen) + genCost).toFixed(2);
      w.poolUsdc = +((w.poolUsdc || CFG.poolSeedUsdc) + genCost * CFG.genPriceUsd).toFixed(2);
      collectActionTax(tile.price, true);
      w.properties[tileId] = { ownerId: 'YOU', ownerName: p.name, level: 1, staked: false, stakedAt: 0, tokenId: meta.tokenId, tier: meta.tier };
      addLog(`🧠 Minted ${meta.tokenStr} [${meta.tier}] ${tile.name} for ${genCost} GEN! Go to My NFTs to 🔒 Stake (3d lock) for daily Pool yield.`, 'good');
      floatPopup(`🧠 MINTED ${meta.tokenStr}!`);
    } else {
      if (p.balance < tile.price) return false;
      await requestGenTestnetFee(`Mint ${tile.name}`);
      p.balance -= tile.price;
      collectActionTax(tile.price, true);
      w.properties[tileId] = { ownerId: 'YOU', ownerName: p.name, level: 1, staked: false, stakedAt: 0, tokenId: meta.tokenId, tier: meta.tier };
      addLog(`🏠 Minted ${meta.tokenStr} [${meta.tier}] ${tile.name} (${tile.price} M)! Go to My NFTs to 🔒 Stake (3d lock) for Pool yield.`, 'good');
      floatPopup(`🏠 MINTED ${meta.tokenStr}!`);
    }
    renderHUD();
    return true;
  }

  async function toggleStake(tileId) {
    const w = getW(), pr = w.properties[tileId];
    if (!pr || pr.ownerId !== 'YOU') return;
    if (pr.staked) {
      const rem = stakeLockRemainingMs(pr);
      if (rem > 0) {
        addLog(`⏳ ${TILES[tileId].name} is locked for ${formatLockTime(rem)} (3-day stake cooldown)!`, 'bad');
        floatPopup(`⏳ LOCKED ${Math.ceil(rem / 3600000)}H LEFT!`);
        return;
      }
      const ok = await confirmWalletAction(`Unstake ${TILES[tileId].name} from Board Pool`);
      if (!ok) return;
      pr.staked = false;
      pr.stakedAt = 0;
      addLog(`🔓 Unstaked ${TILES[tileId].name} — now free to list or sell!`, 'ai');
      floatPopup('🔓 UNSTAKED!');
    } else {
      const ok = await confirmWalletAction(`Stake ${TILES[tileId].name} in Board Pool (3-day / 72h lock)`);
      if (!ok) return;
      pr.staked = true;
      pr.stakedAt = Date.now();
      addLog(`🔒 Staked ${TILES[tileId].name} (3-day / 72h lock) — earning daily Board Pool yield!`, 'good');
      floatPopup('🔒 STAKED (3D LOCK)!');
    }
    renderHUD();
  }

  function claimStakedYield() {
    const w = getW(), p = w.player;
    if (w.lastYieldClaimDay === w.day || p.debt > 0) return;
    if (p.rollsUsed < FREE_ROLLS_PER_DAY) {
      showToast(`Complete all ${FREE_ROLLS_PER_DAY} daily rolls first (${p.rollsUsed}/8) to claim NFT Pool!`);
      return;
    }
    const amt = myPendingDailyYield();
    if (amt <= 0) return;
    w.boardPool = Math.max(0, w.boardPool - amt);
    p.balance += amt;
    w.lastYieldClaimDay = w.day;
    addLog(`💰 Claimed +${amt} MONOLY daily staked NFT pool yield!`, 'good');
    floatPopup(`💰 +${amt} POOL YIELD!`);
    renderHUD();
  }

  function settleRivalPoolClaims(w) {
    if (w.boardPool <= 0) return;
    let totalW = 0;
    const byOwner = {};
    Object.entries(w.properties).forEach(([tid, pr]) => {
      const wt = stakeWeight(Number(tid), pr);
      if (wt > 0) {
        totalW += wt;
        byOwner[pr.ownerId] = (byOwner[pr.ownerId] || 0) + wt;
      }
    });
    if (totalW <= 0) return;
    const dailyDist = Math.floor(w.boardPool * 0.25);
    w.rivals.forEach(r => {
      const rw = byOwner[r.id] || 0;
      if (rw <= 0 || r.debt > 0) return;
      const share = Math.min(w.boardPool, Math.floor((dailyDist * rw) / totalW));
      if (share > 0) {
        w.boardPool -= share;
        r.balance += share;
        addLog(`💰 ${r.name} claimed +${share} M daily staked pool yield.`, '');
      }
    });
  }

  async function upgradeProp(tileId) {
    const w = getW(), p = w.player, pr = w.properties[tileId], tile = TILES[tileId];
    if (!pr || pr.ownerId !== 'YOU' || pr.level >= 5 || p.debt > 0) return;
    if (pr.level === 4 && !colorSetInfo(tile.color, 'YOU').isFullSet) {
      showToast(`Own all ${tile.color.toUpperCase()} NFTs to unlock Lv.5 HOTEL!`);
      return;
    }
    if ((p.upgradeTickets || 0) > 0) {
      const ok = await confirmWalletAction(`Redeem 1 Free Upgrade Ticket on ${tile.name} (Lv.${pr.level} -> Lv.${pr.level + 1})`);
      if (!ok) return;
      p.upgradeTickets -= 1;
      pr.level += 1;
      addLog(`🎟️ Used Free Upgrade Ticket on ${tile.name} → Lv.${pr.level}! (${p.upgradeTickets} ticket(s) left)`, 'good');
      floatPopup(pr.level === 5 ? '🎟️ FREE HOTEL BUILT!' : `🎟️ FREE UPGRADE LV.${pr.level}!`);
      renderHUD();
      return;
    }
    const c = upCost(tile, pr.level);
    if (p.balance < c) return;
    p.balance -= c; collectActionTax(c); pr.level += 1;
    addLog(pr.level === 5 ? `🏨 Built HOTEL on ${tile.name}!` : `⬆️ Upgraded ${tile.name} to Lv.${pr.level}`, 'good');
    floatPopup(pr.level === 5 ? '🏨 HOTEL BUILT!' : `⬆️ LV.${pr.level}!`);
    renderHUD();
  }

  function sellProp(tileId) {
    const w = getW(), p = w.player, pr = w.properties[tileId], tile = TILES[tileId];
    if (!pr || pr.ownerId !== 'YOU') return;
    const sv = sellVal(tile, pr.level);
    delete w.properties[tileId]; p.balance += sv;
    addLog(`💰 Sold ${tile.name} (+${sv} M)`, 'ai');
    if (p.debt > 0 && p.balance >= p.debt) { payDebt(); return; }
    renderHUD();
  }

  function payDebt() {
    const w = getW(), p = w.player;
    if (p.debt <= 0 || p.balance < p.debt) return;
    const owed = p.debt; p.balance -= owed;
    if (p.debtCreditor) { const r = w.rivals.find(x => x.id === p.debtCreditor); if (r) r.balance += owed; }
    else collectActionTax(owed);
    p.debt = 0; p.debtCreditor = '';
    addLog(`✅ Paid ${owed} M debt — NFTs UNFROZEN!`, 'good');
    renderHUD();
  }

  function applyLanding(actor, isMe) {
    const w = getW(), tile = TILES[actor.pos];
    if (tile.type === 'jail') {
      if (isMe && !actor.inJail) {
        addLog(`👀 ${actor.name} is Just Visiting Jail — totally safe!`, '');
      }
      return;
    }
    if (tile.type === 'gotojail') {
      const old = actor.pos; actor.pos = 7; actor.inJail = true;
      queueSmoothHop(actor.id, old, 7, 450, true);
      addLog(`🚨 ${actor.name} sent to JAIL CELL! Roll a 6 or pay 150 M bail.`, 'bad');
      if (isMe) floatPopup('🚔 LOCKED IN JAIL!');
      return;
    }
    if (tile.type === 'tax') {
      const fee = actor.balance > 0 ? Math.min(actor.balance, Math.max(25, Math.floor(actor.balance * 0.05))) : 0;
      const isHuman = isMe || !actor.isBot;
      if (fee > 0) {
        actor.balance -= fee;
        collectActionTax(fee, isHuman);
        addLog(`🏦 ${actor.name} paid 5% City Tax (-${fee} M).`, 'bad');
        if (isMe) floatPopup(`-${fee} M (5% TAX)`);
      } else {
        addLog(`🏦 ${actor.name} hit City Tax with 0 M balance.`, '');
      }
      return;
    }
    if (tile.type === 'spin') {
      if (isMe) openSpinMiniGame();
      else { actor.balance += 80; addLog(`🎡 ${actor.name} spun the wheel (+80 M)`, 'ai'); }
      return;
    }
    if (tile.type === 'coinflip') {
      if (isMe) openCoinFlipMiniGame();
      else if (Math.random() < 0.5) { actor.balance += 50; addLog(`🪙 ${actor.name} won Coin Flip (+50 M)`, 'ai'); }
      return;
    }
    if (tile.type === 'parking') {
      const lm = lapMult(actor.laps || 0);
      const em = actor.lapEarnMult || 1;
      const b = Math.round((CFG.passGo / 2) * lm * em);
      actor.balance += b;
      addLog(`🎁 ${actor.name} won Free Lotto (${lm}×${em !== 1 ? ' · ' + em + '× lap' : ''})! +${b} M`, 'good');
      if (isMe) floatPopup(`+${b} LOTTO!`);
      return;
    }
    if (tile.type === 'chance') {
      const card = pickWeightedChance();
      const isHuman = isMe || !actor.isBot;
      const em = actor.lapEarnMult || 1;
      if (card.type === 'lap_mult') {
        actor.lapEarnMult = card.mult;
        const isGood = card.mult > 1;
        addLog(`${isGood ? '🏦' : '🚧'} ${actor.name} — ${card.text}`, isGood ? 'good' : 'bad');
        if (isMe) floatPopup(isGood ? '🏦 BANK ERROR: 2× LAP!' : '🚧 CONSTRUCTION: 50% LAP!');
        return;
      }
      if (card.type === 'teleport') {
        const oldPos = actor.pos;
        actor.pos = card.dest;
        queueSmoothHop(isMe ? 'YOU' : actor.id, oldPos, actor.pos, 650, false);
        addLog(`🚕 ${actor.name} — ${card.text}`, 'ai');
        if (isMe) floatPopup('🚕 WARPED TO FREE LOTTO!');
        applyLanding(actor, isMe);
        return;
      }
      if (card.type === 'teleport_jail') {
        const oldPos = actor.pos;
        actor.pos = 7;
        actor.jailed = true;
        actor.jailedThisLap = true;
        actor.jailTurns = 2;
        queueSmoothHop(isMe ? 'YOU' : actor.id, oldPos, 7, 650, true);
        addLog(`🚔 ${actor.name} — ${card.text}`, 'bad');
        if (isMe) floatPopup('🚔 AI WARP TO JAIL!');
        return;
      }
      if (card.type === 'teleport_prop') {
        const oldPos = actor.pos;
        const propTiles = TILES.filter(t => t.type === 'prop');
        const destTile = propTiles[Math.floor(Math.random() * propTiles.length)];
        actor.pos = destTile.id;
        queueSmoothHop(isMe ? 'YOU' : actor.id, oldPos, actor.pos, 650, false);
        addLog(`🚁 ${actor.name} — Warped to ${destTile.name}!`, 'ai');
        if (isMe) floatPopup(`🚁 WARPED TO ${destTile.name.toUpperCase()}!`);
        applyLanding(actor, isMe);
        return;
      }
      if (card.type === 'tech_grant') {
        if (isMe) {
          actor.upgradeTickets = (actor.upgradeTickets || 0) + 1;
          addLog(`🧠 ${actor.name} — AI Tech Grant! Won 🎟️ +1 Free Upgrade Ticket (total: ${actor.upgradeTickets})! Redeem on ANY 1 shop in My NFTs.`, 'good');
          floatPopup('🎟️ +1 FREE UPGRADE TICKET!');
        } else {
          const bonus = Math.round(250 * em);
          actor.balance += bonus;
          addLog(`🧠 ${actor.name} — AI Tech Grant! +${bonus} M`, 'good');
        }
        return;
      }
      if (card.type === 'festival') {
        const others = [w.player, ...w.rivals].filter(x => x && x.id !== actor.id);
        let collected = 0;
        others.forEach(o => {
          const tip = Math.min(o.balance, 75);
          o.balance -= tip;
          collected += tip;
        });
        const finalGain = Math.round(collected * em);
        actor.balance += finalGain;
        addLog(`🎉 ${actor.name} — AI Neighborhood Festival! Collected +${finalGain} M from rivals!`, 'good');
        if (isMe) floatPopup(`🎉 +${finalGain} M FESTIVAL!`);
        return;
      }
      if (card.type === 'inspector') {
        if (!actor.jailedThisLap) {
          const bonus = Math.round(300 * em);
          actor.balance += bonus;
          addLog(`🏅 ${actor.name} — Clean City Award (0 jail this lap)! +${bonus} M`, 'good');
          if (isMe) floatPopup(`🏅 +${bonus} M CLEAN AWARD!`);
        } else {
          const fine = Math.min(actor.balance, 90);
          actor.balance -= fine;
          collectActionTax(fine, isHuman);
          addLog(`📋 ${actor.name} — City Inspector Fine (jailed this lap): -${fine} M`, 'bad');
          if (isMe) floatPopup(`📋 INSPECTOR -${fine} M!`);
        }
        return;
      }
      if (card.type === 'overtax') {
        const nftCount = Object.values(w.properties).filter(pr => pr.ownerId === actor.id).length;
        const { mult, pct } = overtaxInfo(nftCount);
        const fee = Math.floor(actor.balance * (pct / 100));
        if (nftCount === 0 || fee <= 0) {
          addLog(`🏛️ ${actor.name} — CITY OVERTAX! 0 NFTs → 0% tax (SAFE!)`, 'good');
          if (isMe) floatPopup('🏛️ 0 NFTs — $0 TAX!');
        } else {
          actor.balance -= fee;
          collectActionTax(fee, isHuman);
          addLog(`🏛️ ${actor.name} — CITY OVERTAX! ${nftCount} NFT(s) (${mult}× = ${pct}% cap 30%) → -${fee} M!`, 'bad');
          if (isMe) floatPopup(`🏛️ OVERTAX -${fee} M (${pct}%)!`);
        }
        return;
      }
      if (card.delta >= 0) {
        const lm = lapMult(actor.laps || 0);
        const gain = Math.round(card.delta * lm * em);
        actor.balance += gain;
        addLog(`❓ ${actor.name} — ${card.text} (+${gain} M · ${lm}×${em !== 1 ? ' · ' + em + '× lap' : ''})`, 'ai');
        if (isMe) floatPopup(`+${gain} CHANCE!`);
      } else {
        const fee = -card.delta;
        if (actor.balance >= fee) { actor.balance -= fee; collectActionTax(fee, isHuman); addLog(`❓ ${actor.name} — ${card.text} (-${fee})`, 'bad'); if (isMe) floatPopup(`-${fee} TAX!`); }
        else { actor.debt += fee - actor.balance; actor.debtCreditor = ''; collectActionTax(actor.balance, isHuman); actor.balance = 0; addLog(`❄️ ${actor.name} owes ${actor.debt} M — FROZEN!`, 'bad'); }
      }
      return;
    }
    if (tile.type === 'prop') {
      const pr = w.properties[tile.id];
      if (!pr) {
        actor.balance += CFG.discovery;
        if (isMe) {
          addLog(`✨ Discovery Bonus on ${tile.name}: +${CFG.discovery} M!`, 'good');
          floatPopup(`+${CFG.discovery} M!`);
          openDeedModal(tile.id);
        } else {
          const cnt = Object.values(w.properties).filter(x => x.ownerId === actor.id).length;
          if (cnt < (actor.isBot ? 1 : 3) && actor.balance >= tile.price + 200 && Math.random() < (actor.isBot ? 0.16 : 0.4)) {
            actor.balance -= tile.price; collectActionTax(tile.price, !actor.isBot);
            w.properties[tile.id] = { ownerId: actor.id, ownerName: actor.name, level: 1, staked: true };
            addLog(`🏠 ${actor.name} claimed ${tile.name}!`, '');
          }
        }
        return;
      }
      if (pr.ownerId !== actor.id) {
        const ownerObj = pr.ownerId === 'YOU' ? w.player : w.rivals.find(r => r.id === pr.ownerId);
        if (ownerObj && ownerObj.debt > 0) { addLog(`❄️ ${actor.name} on ${tile.name} — ${pr.ownerName} FROZEN ($0 rent)`, 'ai'); return; }
        const rent = calcRent(tile, pr.level, pr.ownerId);
        const involvesHuman = isMe || !actor.isBot || pr.ownerId === 'YOU' || (ownerObj && !ownerObj.isBot);
        const { tax: pf } = collectActionTax(rent, involvesHuman);
        const share = rent - pf;
        if (actor.balance >= rent) {
          actor.balance -= rent; if (ownerObj) ownerObj.balance += share;
          addLog(`💸 ${actor.name} paid ${rent} M rent on ${tile.name} to ${pr.ownerName}!`, pr.ownerId === 'YOU' ? 'good' : 'bad');
          if (pr.ownerId === 'YOU') floatPopup(`🤑 +${share} RENT FROM ${actor.name}!`);
          else if (isMe) floatPopup(`💸 PAID ${rent} M RENT TO ${pr.ownerName}!`);
        } else {
          const paid = actor.balance; actor.balance = 0; if (ownerObj) ownerObj.balance += paid;
          actor.debt += rent - paid; actor.debtCreditor = pr.ownerId;
          addLog(`❄️ ${actor.name} defaulted on ${rent} M rent — FROZEN!`, 'bad');
        }
      }
    }
  }

  async function stepRivalsSmooth() {
    const w = getW();
    for (const r of w.rivals) {
      const die = Math.floor(Math.random() * 6) + 1;
      if (r.inJail) {
        if (die === 6) r.inJail = false;
        else if (r.balance >= CFG.bail) { r.balance -= CFG.bail; collectActionTax(CFG.bail, !r.isBot); r.inJail = false; }
        else continue;
      }
      const oldPos = r.pos;
      if (oldPos + die >= BOARD_SIZE) r.balance += CFG.passGo;
      r.pos = (oldPos + die) % BOARD_SIZE;
      queueSmoothHop(r.id, oldPos, r.pos, 480);
      applyLanding(r, false);
      renderHUD();
      await new Promise(res => setTimeout(res, 320));
    }
    maybeBotBidOnMyNft();
  }

  async function handleRoll() {
    if (animating) return;
    const w = getW(), p = w.player;
    const maxRolls = FREE_ROLLS_PER_DAY + p.extraBought;
    if (p.rollsUsed >= maxRolls || p.debt > 0) return;

    animating = true;
    p.rollsUsed += 1;
    if (p.rollsUsed > 0 && !p.nextRechargeAt) p.nextRechargeAt = Date.now() + ROLL_RECHARGE_MS;
    closeDeedModal();
    renderHUD();

    const val = Math.floor(Math.random() * 6) + 1;

    // Single 3D Die Tumble (950ms — clear and readable!)
    await new Promise(resolve => {
      dieAnim = { start: performance.now(), dur: 950, val, resolve };
    });

    if (p.inJail) {
      if (val === 6) {
        p.inJail = false;
        addLog(`🎉 Rolled a 6! Escaped JAIL for free!`, 'good');
        floatPopup('🔓 ROLLED 6 — FREE!');
        sync3DUpgrades();
      } else {
        addLog(`🚔 Rolled ${val} in JAIL. Need a 6 or pay ${CFG.bail} M bail.`, 'bad');
        document.getElementById('turnFeed').textContent = `Rolled ${val} — still locked in JAIL! Need a 6 or pay bail.`;
        await stepRivalsSmooth();
        animating = false;
        renderHUD();
        return;
      }
    }

    document.getElementById('turnFeed').innerHTML = `Rolled a <strong>${val}</strong> — hopping smoothly...`;

    // Slower, super-readable tile-by-tile parabolic 3D hop (460ms per tile!)
    for (let s = 0; s < val; s++) {
      const prev = p.pos;
      p.pos = (p.pos + 1) % BOARD_SIZE;
      await queueSmoothHop('YOU', prev, p.pos, 460);
      if (prev === BOARD_SIZE - 1 && p.pos === 0) {
        p.laps += 1;
        const lm = lapMult(p.laps);
        const em = p.lapEarnMult || 1;
        const goReward = Math.round(CFG.passGo * lm * em);
        p.balance += goReward;
        p.lapEarnMult = 1;
        p.jailedThisLap = false;
        addLog(`🏁 Passed GO (Lap #${p.laps} · ${lm}× Streak${em !== 1 ? ' · ' + em + '× Lap Mod' : ''})! +${goReward} MONOLY`, 'good');
        floatPopup(`🏁 +${goReward} GO (${lm}×)!`);
        renderHUD();
      }
    }

    document.getElementById('turnFeed').innerHTML = `Landed on <strong>${TILES[p.pos].name}</strong>!`;
    applyLanding(p, true);
    renderHUD();
    await new Promise(res => setTimeout(res, 500));
    await stepRivalsSmooth();

    animating = false;
    renderHUD();
  }

  function updateRollTimerUI() {
    const w = getW();
    if (!w) return;
    const p = w.player;
    const el = document.getElementById('rollTimerText');
    if (!el) return;
    if (p.rollsUsed <= 0) {
      p.nextRechargeAt = 0;
      el.textContent = '⏱ Free rolls full (8/8) · +1 every 2h';
      return;
    }
    if (!p.nextRechargeAt) p.nextRechargeAt = Date.now() + ROLL_RECHARGE_MS;
    const rem = p.nextRechargeAt - Date.now();
    if (rem <= 0) {
      p.rollsUsed = Math.max(0, p.rollsUsed - 1);
      p.nextRechargeAt = p.rollsUsed > 0 ? Date.now() + ROLL_RECHARGE_MS : 0;
      addLog('⏱ +1 Free Roll recharged!', 'good');
      renderHUD();
      return;
    }
    const hrs = Math.floor(rem / 3600000);
    const mins = Math.floor((rem % 3600000) / 60000);
    const secs = Math.floor((rem % 60000) / 1000);
    el.textContent = `⏱ +1 free roll in ${hrs}h ${String(mins).padStart(2,'0')}m ${String(secs).padStart(2,'0')}s`;
  }

  function buyExtraRoll() {
    const w = getW(), p = w.player;
    if (p.extraBought >= MAX_EXTRA_ROLLS || p.balance < CFG.extraRollCost) return;
    p.balance -= CFG.extraRollCost; collectActionTax(CFG.extraRollCost); p.extraBought += 1;
    addLog(`🎲 Bought +1 bonus roll (${p.extraBought}/5 today)`, 'ai');
    floatPopup('🎲 +1 BONUS ROLL!');
    renderHUD();
  }

  function init() {
    const saved = loadSavedProgress();
    document.getElementById('inputMogulName').value = playerName;
    renderSelectScreen();
    setInterval(updateRollTimerUI, 1000);

    document.getElementById('selectStartWorld').onchange = () => renderSelectScreen();

    document.getElementById('btnStartGame').onclick = () => {
      if (!connectedWallet) {
        showToast('🦊 Please connect your wallet first to play MONOLY!');
        return;
      }
      playerName = document.getElementById('inputMogulName').value.trim() || 'Leonix';
      currentWorldId = Number(document.getElementById('selectStartWorld').value) || 1;
      document.getElementById('screenSelect').classList.add('hidden');
      document.getElementById('screenGame').classList.remove('hidden');
      init3DScene();
      Object.values(actorMeshes).forEach(m => scene.remove(m));
      Object.keys(actorMeshes).forEach(k => delete actorMeshes[k]);
      if (!worlds[currentWorldId]) {
        createWorld(currentWorldId);
      } else {
        worlds[currentWorldId].player.name = playerName;
        worlds[currentWorldId].player.skin = selectedSkin;
        if (saved && saved.savedAt) simulateOfflineActivity(worlds[currentWorldId], saved.savedAt);
      }
      sync3DActors();
      renderHUD();
    };

    document.getElementById('btnRoll').onclick = handleRoll;
    document.getElementById('btnPayDebt').onclick = payDebt;
    document.getElementById('btnPayBail').onclick = () => {
      const w = getW();
      if (!w.player.inJail || w.player.balance < CFG.bail) return;
      w.player.balance -= CFG.bail; collectActionTax(CFG.bail); w.player.inJail = false;
      addLog(`🔓 Paid 150 M bail — Jail bars lifted!`, 'ai');
      floatPopup('🔓 BAILED OUT!');
      renderHUD();
    };
    document.getElementById('btnClaimYield').onclick = claimStakedYield;
    document.getElementById('btnBuyRoll').onclick = buyExtraRoll;
    document.getElementById('btnBuyRollMain').onclick = buyExtraRoll;
    const btnNWEl = document.getElementById('btnNewWorld');
    if (btnNWEl) {
      btnNWEl.onclick = () => {
        if (Object.keys(worlds).length >= MAX_WORLDS_PER_WALLET) {
          showToast(`Max ${MAX_WORLDS_PER_WALLET} Worlds per wallet reached!`);
          return;
        }
        let nextId = 1;
        while (worlds[nextId] && nextId <= MAX_WORLDS_PER_WALLET) nextId++;
        currentWorldId = nextId;
        createWorld(nextId);
        Object.values(actorMeshes).forEach(m => scene.remove(m));
        Object.keys(actorMeshes).forEach(k => delete actorMeshes[k]);
        sync3DActors();
        closeDeedModal();
        renderHUD();
        showToast(`Opened fresh Classic World #${nextId} (${TOTAL_NFTS}/${TOTAL_NFTS} NFTs free)!`);
      };
    }
    document.getElementById('btnOpenBank').onclick = () => {
      const w = getW();
      if (w) {
        const minM = Math.ceil(CFG.minWithdrawUsd / monolySpotUsd(w));
        const inp = document.getElementById('withdrawAmt');
        if (inp && Number(inp.value) < minM) inp.value = minM;
      }
      setBankMsg('');
      renderBankModal();
      document.getElementById('bankModal').classList.remove('hidden');
    };
    document.getElementById('btnCloseBank').onclick = () => document.getElementById('bankModal').classList.add('hidden');
    document.getElementById('btnTakeLoan').onclick = takeBankLoan;
    document.getElementById('btnRepayLoan').onclick = repayBankLoan;
    const wdBtnEl = document.getElementById('btnWithdraw');
    if (wdBtnEl) wdBtnEl.onclick = withdrawToCrypto;
    const fpBtnEl = document.getElementById('btnFundPool');
    if (fpBtnEl) fpBtnEl.onclick = fundLiquidityPool;
    const wdAssetEl = document.getElementById('withdrawAsset');
    if (wdAssetEl) wdAssetEl.onchange = renderBankModal;
    const wdAmtEl = document.getElementById('withdrawAmt');
    if (wdAmtEl) wdAmtEl.oninput = renderBankModal;
    const scEl = document.getElementById('btnStartConnect');
    if (scEl) scEl.onclick = connectGenWallet;
    const cwEl = document.getElementById('btnConnectWallet');
    if (cwEl) cwEl.onclick = connectGenWallet;
    syncWalletUI();
    checkExistingWallet();
    const helpBtn = document.getElementById('btnOpenHelp');
    if (helpBtn) helpBtn.onclick = () => document.getElementById('helpModal').classList.remove('hidden');
    const closeHelp = document.getElementById('btnCloseHelp');
    if (closeHelp) closeHelp.onclick = () => document.getElementById('helpModal').classList.add('hidden');
    document.getElementById('worldSelect').onchange = (e) => {
      const nextId = Number(e.target.value);
      const isNew = !worlds[nextId];
      currentWorldId = nextId;
      if (isNew) createWorld(nextId);
      Object.values(actorMeshes).forEach(m => scene.remove(m));
      Object.keys(actorMeshes).forEach(k => delete actorMeshes[k]);
      sync3DActors();
      closeDeedModal();
      renderHUD();
      if (isNew) showToast(`Opened fresh Classic World #${nextId} (${TOTAL_NFTS}/${TOTAL_NFTS} NFTs free)!`);
    };

    document.getElementById('btnToggleLB').onclick = () => document.getElementById('drawerLB').classList.toggle('hidden');
    document.getElementById('btnTogglePool').onclick = () => {
      document.getElementById('drawerNFTs').classList.add('hidden');
      document.getElementById('drawerPool').classList.toggle('hidden');
    };
    document.getElementById('btnToggleNFTs').onclick = () => {
      document.getElementById('drawerPool').classList.add('hidden');
      document.getElementById('drawerLog').classList.add('hidden');
      document.getElementById('drawerNFTs').classList.toggle('hidden');
    };
    document.getElementById('btnToggleLog').onclick = () => {
      document.getElementById('drawerNFTs').classList.add('hidden');
      document.getElementById('drawerLog').classList.toggle('hidden');
    };
    document.querySelectorAll('.close-x').forEach(b => b.onclick = () => document.getElementById(b.dataset.close).classList.add('hidden'));

    document.getElementById('btnOpenGM').onclick = () => { renderGM(); document.getElementById('gmModal').classList.remove('hidden'); };
    document.getElementById('btnCloseGM').onclick = () => document.getElementById('gmModal').classList.add('hidden');
    document.getElementById('btnGmAddHuman').onclick = () => { const w = getW(); if (w.extraHumans < 5) { w.extraHumans++; syncRivals(w); renderHUD(); } };
    document.getElementById('btnGmRemHuman').onclick = () => { const w = getW(); if (w.extraHumans > 0) { w.extraHumans--; syncRivals(w); renderHUD(); } };
    document.getElementById('btnGmBoost').onclick = () => { const w = getW(); w.liveBoost = !w.liveBoost; addLog(w.liveBoost ? '⚡ GEN/ETH/USDC Oracle Boost +50% ON!' : '⚡ GEN/ETH/USDC Oracle Boost OFF.', 'ai'); renderHUD(); };
    document.getElementById('btnGmNextDay').onclick = () => {
      const w = getW();
      settleRivalPoolClaims(w);
      w.day++;
      w.player.rollsUsed = 0;
      w.player.extraBought = 0;
      checkLoanLiquidation(w);
      addLog(`☀️ Day ${w.day} — 8 fresh rolls unlocked!`, 'good');
      renderHUD();
    };
    document.getElementById('btnGmReset').onclick = () => {
      createWorld(currentWorldId);
      Object.values(actorMeshes).forEach(m => scene.remove(m));
      Object.keys(actorMeshes).forEach(k => delete actorMeshes[k]);
      sync3DActors(); closeDeedModal(); renderHUD();
    };
  }

  window.addEventListener('DOMContentLoaded', init);
})();
