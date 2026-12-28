# MONOLY! — 3D Toy-Box Board Game on GenLayer

- **Deployed GenLayer Testnet Contract:** `0xe3B2248A06D83b733fb9E0B7F51a5d2e21cBf5D3`
- **Live Playable App:** Deployed via Vercel (`frontend/`)

**MONOLY!** is an AI-powered 3D Toy-Box Classic Board Game built for **GenLayer** featuring a Python Intelligent Contract (`gl.Contract`), a **499-NFT 5-Tier Exclusive Collection**, live P2P bidding, anti-whale progressive taxes, and a self-running testnet `MONOLY / GEN / USDC` floating liquidity pool.

## Highlights & GenLayer Intelligent Contract Features
- **Live Web Oracle (`gl.nondet.web.render` + `gl.eq_principle.strict_eq`):** Reads live market data to trigger `+50%` rent boosts on `GEN Blvd`, `ETH Plaza`, and `USDC Marina`.
- **499-NFT 5-Tier Collection (`#001/499` .. `#499/499`):**
  - **Basic (`1.00×`)** · **Uncommon (`1.15×`)** · **Rare (`1.35×`)** · **Epic (`1.60×`)** · **Legendary (`2.00×`)**
  - Mint with **MONOLY** (full price) or **USDC (`20% OFF`)** — 100% of USDC mint proceeds fund the Liquidity Pool Treasury.
- **28-Tile 3D Three.js Tabletop (`frontend/`):** Single 3D voxel die, smooth tile-by-tile hopping, 5 playable figurines, Spin Wheel & Coin Flip mini-games, split `JAIL CELL / JUST VISITING` with 3D bars, and MetaMask/Rabby wallet connect (`0.0001 GEN` testnet fee tx).
- **Anti-Whale & Solvent Tokenomics:**
  - **Lap Streak Bonus:** `+0.25×` (1L) → `+0.5×` (2L) → `+0.75×` (3–4L) → `+1.0×` (5L) → `+1.5×` (10L) → `+2.0×` (20L) → `+3.0× MAX` (50L).
  - **5% Action Tax:** `70%` Board Staking Pool / `30%` Permanent Burn (requires **8/8 daily rolls** to claim Pool yield).
  - **5% Balance City Tax** + **AI Chance `CITY OVERTAX`** (`0%` if 0 NFTs, progressive up to `30%` cap for whales).
  - **Floating `MONOLY / GEN / USDC` Pool:** Treasury-backed floating rate (cannot go insolvent), requires `5+` laps & `5%` Bank buyback discount.

## Repository Structure
- `contracts/monoly_game.py` — GenLayer Python Intelligent Contract (`gl.Contract`)
- `tests/test_monoly_game.py` — Unit tests (`python -m unittest discover -s tests -v`)
- `frontend/` — Standalone 3D Three.js web app (`index.html`, `style.css`, `app.js`, `three.min.js`, `assets/`)

## Local Run & Test
```bash
# Run contract unit tests
python -m unittest discover -s tests -v

# Serve frontend locally
python -m http.server 8765 --directory frontend
```
