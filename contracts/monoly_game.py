# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }
import hashlib
import json
from genlayer import *


SKINS = ("hat", "car", "dog", "boot", "rocket")
BOARD_SIZE = 28
FREE_ROLLS_PER_DAY = 8
MAX_EXTRA_ROLLS_PER_DAY = 5
MAX_WORLDS_PER_WALLET = 5
COLLECTION_SUPPLY = 499

STARTER_MONOLY = 450
STARTER_USDC_CENTS = 2500  # $25.00 testnet USDC
PASS_GO_BASE = 260
DISCOVERY_BONUS = 35
BAIL_COST = 120
EXTRA_ROLL_COST = 60
USDC_NFT_DISCOUNT_PCT = 20
MIN_WITHDRAW_LAPS = 5
MIN_WITHDRAW_USD_CENTS = 100  # $1.00 testnet min cashout
BANK_DISCOUNT_PCT = 5

RARITY_BY_COLOR = {
    "brown":  {"tier": "Basic",     "mult_pct": 100, "base_idx": 1},
    "sky":    {"tier": "Basic",     "mult_pct": 100, "base_idx": 91},
    "pink":   {"tier": "Uncommon",  "mult_pct": 115, "base_idx": 181},
    "orange": {"tier": "Uncommon",  "mult_pct": 115, "base_idx": 251},
    "red":    {"tier": "Rare",      "mult_pct": 135, "base_idx": 321},
    "yellow": {"tier": "Rare",      "mult_pct": 135, "base_idx": 371},
    "green":  {"tier": "Epic",      "mult_pct": 160, "base_idx": 421},
    "blue":   {"tier": "Legendary", "mult_pct": 200, "base_idx": 476},
}

TILES = [
    {"id": 0,  "type": "go",       "name": "START / GO"},
    {"id": 1,  "type": "prop",     "name": "Pixel Bakery",  "color": "brown",  "price": 400,  "base_rent": 65},
    {"id": 2,  "type": "chance",   "name": "AI CHANCE"},
    {"id": 3,  "type": "prop",     "name": "Mint Coffee",   "color": "brown",  "price": 480,  "base_rent": 80},
    {"id": 4,  "type": "spin",     "name": "SPIN WHEEL"},
    {"id": 5,  "type": "prop",     "name": "Comic Shop",    "color": "sky",    "price": 720,  "base_rent": 120},
    {"id": 6,  "type": "prop",     "name": "Burger DAO",    "color": "sky",    "price": 820,  "base_rent": 140},
    {"id": 7,  "type": "jail",     "name": "JUST VISITING"},
    {"id": 8,  "type": "prop",     "name": "Neon Arcade",   "color": "pink",   "price": 960,  "base_rent": 165},
    {"id": 9,  "type": "chance",   "name": "AI CHANCE"},
    {"id": 10, "type": "prop",     "name": "GEN Blvd",      "color": "pink",   "price": 1080, "base_rent": 190, "live_asset": "GEN"},
    {"id": 11, "type": "coinflip", "name": "COIN FLIP"},
    {"id": 12, "type": "prop",     "name": "ETH Plaza",     "color": "orange", "price": 1280, "base_rent": 230, "live_asset": "ETH"},
    {"id": 13, "type": "prop",     "name": "Pizza Vault",   "color": "orange", "price": 1400, "base_rent": 255},
    {"id": 14, "type": "parking",  "name": "FREE LOTTO"},
    {"id": 15, "type": "prop",     "name": "USDC Marina",   "color": "red",    "price": 1620, "base_rent": 300, "live_asset": "USDC"},
    {"id": 16, "type": "chance",   "name": "AI CHANCE"},
    {"id": 17, "type": "prop",     "name": "Cyber Mall",    "color": "red",    "price": 1780, "base_rent": 335},
    {"id": 18, "type": "spin",     "name": "SPIN WHEEL"},
    {"id": 19, "type": "prop",     "name": "Gold Cinema",   "color": "yellow", "price": 1980, "base_rent": 375},
    {"id": 20, "type": "prop",     "name": "Lucky Casino",  "color": "yellow", "price": 2150, "base_rent": 415},
    {"id": 21, "type": "gotojail", "name": "GO TO JAIL"},
    {"id": 22, "type": "prop",     "name": "Emerald Spa",   "color": "green",  "price": 2450, "base_rent": 480},
    {"id": 23, "type": "tax",      "name": "CITY TAX"},
    {"id": 24, "type": "prop",     "name": "Yacht Club",    "color": "green",  "price": 2700, "base_rent": 530},
    {"id": 25, "type": "coinflip", "name": "COIN FLIP"},
    {"id": 26, "type": "chance",   "name": "AI CHANCE"},
    {"id": 27, "type": "prop",     "name": "Diamond Tower", "color": "blue",   "price": 3200, "base_rent": 650},
]

PROP_TILE_IDS = [t["id"] for t in TILES if t["type"] == "prop"]

CHANCE_CARDS = [
    {"text": "AI Oracle: MEGA Bull Run Jackpot!", "delta": 450},
    {"text": "AI Oracle: Early Airdrop Windfall!", "delta": 320},
    {"text": "AI Oracle: NFT Royalty Drop!", "delta": 240},
    {"text": "AI Oracle: Bull Run Dividend!", "delta": 180},
    {"text": "AI Oracle: Lucky Trader Bonus!", "delta": 140},
    {"text": "AI Oracle: Community Grant!", "delta": 200},
    {"text": "AI Oracle: CITY OVERTAX!", "type": "overtax"},
    {"text": "AI Oracle: CITY OVERTAX!", "type": "overtax"},
    {"text": "AI Oracle: Gas Spike! Pay fee.", "delta": -85},
    {"text": "AI Oracle: Shop Roof Repair! Pay fee.", "delta": -70},
]


def lap_bonus_pct(laps: int) -> int:
    """Returns Lap Streak Bonus in percent: 0->0%, 1->25%, 2->50%, 3-4->75%, 5-9->100%, 10-19->150%, 20-49->200%, 50+->300% MAX."""
    if laps >= 50:
        return 300
    if laps >= 20:
        return 200
    if laps >= 10:
        return 150
    if laps >= 5:
        return 100
    if laps >= 3:
        return 75
    if laps >= 2:
        return 50
    if laps >= 1:
        return 25
    return 0


def overtax_pct(nft_count: int) -> float:
    """Progressive anti-whale tax: 0->0%, 1->2.5%, 2->5%, 3->7.5%, 4->10%, 5->15%, 6+->+2.5%/NFT, hard-capped at 30%."""
    ladder = [0.0, 0.5, 1.0, 1.5, 2.0, 3.0]
    mult = ladder[nft_count] if nft_count < len(ladder) else (3.0 + (nft_count - 5) * 0.5)
    return min(30.0, mult * 5.0)


def nft_collection_meta(tile: dict, world_id: int) -> dict:
    r = RARITY_BY_COLOR[tile["color"]]
    prop_idx = PROP_TILE_IDS.index(tile["id"])
    token_id = min(COLLECTION_SUPPLY, r["base_idx"] + ((world_id - 1) * 5) + (prop_idx % 5))
    return {
        "token_id": token_id,
        "token_label": f"#{token_id:03d}/{COLLECTION_SUPPLY}",
        "tier": r["tier"],
        "rarity_mult_pct": r["mult_pct"],
    }


class MonolyGame(gl.Contract):
    """GenLayer Python Intelligent Contract for MONOLY (499-NFT Collection + Floating Pool)."""

    state_json: str

    def __init__(self):
        initial = {
            "nonce": 0,
            "players": {},       # player_id -> dict
            "properties": {},    # f"{world_id}:{tile_id}" -> nft deed dict
            "bids": {},          # f"{world_id}:{tile_id}" -> {"bidder": str, "amount": int}
            "board_pool": 0,     # 70% of 5% human action tax
            "burned_total": 0,   # 30% of 5% human action tax
            "pool_monoly": 50000,
            "pool_gen": 1000,
            "pool_usdc_cents": 10000,  # $100.00 testnet seed liquidity
            "live_boost_pct": 0,       # +50 when GEN/ETH/USDC live oracle triggers
        }
        self.state_json = json.dumps(initial)

    def _load(self) -> dict:
        return json.loads(self.state_json)

    def _save(self, st: dict) -> None:
        self.state_json = json.dumps(st)

    def _deterministic_die(self, st: dict, player_id: str, salt: str = "") -> int:
        st["nonce"] += 1
        raw = f"{st['nonce']}:{player_id}:{salt}".encode("utf-8")
        h = int(hashlib.sha256(raw).hexdigest()[:8], 16)
        return (h % 6) + 1

    def _collect_action_tax(self, st: dict, gross: int) -> int:
        if gross <= 0:
            return 0
        tax = max(1, (gross * 5) // 100)
        burned = max(1, (tax * 30) // 100)
        to_pool = max(0, tax - burned)
        st["board_pool"] += to_pool
        st["burned_total"] += burned
        return tax

    def _reset_day_if_needed(self, p: dict, day_index: int) -> None:
        if p["last_day"] != day_index:
            p["last_day"] = day_index
            p["rolls_used"] = 0
            p["extra_rolls_bought"] = 0

    def _color_set_full(self, st: dict, world_id: int, color: str, owner_id: str) -> bool:
        same_color = [t["id"] for t in TILES if t["type"] == "prop" and t["color"] == color]
        return all(
            st["properties"].get(f"{world_id}:{tid}", {}).get("owner") == owner_id
            for tid in same_color
        )

    def _calc_rent(self, st: dict, tile: dict, world_id: int, prop: dict) -> int:
        lvl_map = {1: 100, 2: 180, 3: 280, 4: 420, 5: 600}
        lvl_pct = lvl_map.get(prop["level"], 100)
        rar_pct = RARITY_BY_COLOR[tile["color"]]["mult_pct"]
        set_pct = 200 if self._color_set_full(st, world_id, tile["color"], prop["owner"]) else 100
        boost_pct = (100 + st["live_boost_pct"]) if (tile.get("live_asset") and st["live_boost_pct"] > 0) else 100
        rent = (tile["base_rent"] * lvl_pct * rar_pct * set_pct * boost_pct) // (100 ** 4)
        return max(1, rent)

    @gl.public.write
    def join_game(self, player_id: str, skin: str, world_id: int, day_index: int) -> str:
        if skin not in SKINS:
            raise ValueError(f"Invalid skin '{skin}'. Choose from {SKINS}")
        if not (1 <= world_id <= MAX_WORLDS_PER_WALLET):
            raise ValueError(f"world_id must be 1..{MAX_WORLDS_PER_WALLET}")
        st = self._load()
        if player_id in st["players"]:
            st["players"][player_id]["skin"] = skin
            st["players"][player_id]["world_id"] = world_id
            self._save(st)
            return json.dumps({"status": "updated", "player": st["players"][player_id]})

        player = {
            "id": player_id,
            "skin": skin,
            "world_id": world_id,
            "pos": 0,
            "balance": STARTER_MONOLY,
            "usdc_cents": STARTER_USDC_CENTS,
            "debt": 0,
            "debt_creditor": "",
            "in_jail": False,
            "laps": 0,
            "last_day": day_index,
            "rolls_used": 0,
            "extra_rolls_bought": 0,
            "last_pool_claim_day": 0,
            "withdrawn_usdc_cents": 0,
        }
        st["players"][player_id] = player
        self._save(st)
        return json.dumps({"status": "joined", "player": player})

    @gl.public.write
    def buy_extra_rolls(self, player_id: str, count: int, day_index: int) -> str:
        st = self._load()
        p = st["players"].get(player_id)
        if not p:
            raise ValueError("Player not joined")
        self._reset_day_if_needed(p, day_index)
        if count <= 0 or p["extra_rolls_bought"] + count > MAX_EXTRA_ROLLS_PER_DAY:
            raise ValueError(f"Max {MAX_EXTRA_ROLLS_PER_DAY} extra rolls per day")
        cost = EXTRA_ROLL_COST * count
        if p["balance"] < cost:
            raise ValueError("Insufficient balance for extra rolls")
        p["balance"] -= cost
        p["extra_rolls_bought"] += count
        self._collect_action_tax(st, cost)
        self._save(st)
        return json.dumps({"status": "ok", "extra_rolls_bought": p["extra_rolls_bought"], "balance": p["balance"]})

    @gl.public.write
    def pay_bail(self, player_id: str) -> str:
        st = self._load()
        p = st["players"].get(player_id)
        if not p or not p["in_jail"]:
            raise ValueError("Player is not in jail")
        if p["balance"] < BAIL_COST:
            raise ValueError("Insufficient balance for bail")
        p["balance"] -= BAIL_COST
        p["in_jail"] = False
        self._collect_action_tax(st, BAIL_COST)
        self._save(st)
        return json.dumps({"status": "bailed_out", "balance": p["balance"]})

    @gl.public.write
    def pay_debt(self, player_id: str) -> str:
        st = self._load()
        p = st["players"].get(player_id)
        if not p or p["debt"] <= 0:
            raise ValueError("No debt owed")
        if p["balance"] < p["debt"]:
            raise ValueError("Insufficient balance to clear debt; sell an NFT first")
        owed = p["debt"]
        creditor_id = p["debt_creditor"]
        p["balance"] -= owed
        p["debt"] = 0
        p["debt_creditor"] = ""
        if creditor_id and creditor_id in st["players"]:
            st["players"][creditor_id]["balance"] += owed
        else:
            self._collect_action_tax(st, owed)
        self._save(st)
        return json.dumps({"status": "debt_cleared", "paid": owed, "balance": p["balance"]})

    @gl.public.write
    def roll_dice(self, player_id: str, day_index: int, forced_die: int, forced_chance_idx: int) -> str:
        st = self._load()
        p = st["players"].get(player_id)
        if not p:
            raise ValueError("Player not joined")
        if p["debt"] > 0:
            raise ValueError("Debt active: pay debt or sell an NFT to continue rolling")
        self._reset_day_if_needed(p, day_index)
        max_today = FREE_ROLLS_PER_DAY + p["extra_rolls_bought"]
        if p["rolls_used"] >= max_today:
            raise ValueError("Daily roll limit reached; buy extra rolls (max 5/day) or wait until tomorrow")

        p["rolls_used"] += 1
        die = forced_die if 1 <= forced_die <= 6 else self._deterministic_die(st, player_id, str(day_index))
        events = []

        if p["in_jail"]:
            if die == 6:
                p["in_jail"] = False
                events.append("Rolled a 6! Escaped JAIL for free!")
            else:
                events.append(f"Rolled {die} in JAIL. Need a 6 or pay {BAIL_COST} M bail.")
                self._save(st)
                return json.dumps({"die": die, "pos": p["pos"], "events": events, "player": p})

        old_pos = p["pos"]
        new_pos = (old_pos + die) % BOARD_SIZE
        if old_pos + die >= BOARD_SIZE:
            p["laps"] += 1
            mult_pct = 100 + lap_bonus_pct(p["laps"])
            go_reward = (PASS_GO_BASE * mult_pct) // 100
            p["balance"] += go_reward
            events.append(f"Passed GO (Lap #{p['laps']} · +{lap_bonus_pct(p['laps'])}%)! +{go_reward} MONOLY")
        p["pos"] = new_pos

        tile = TILES[new_pos]
        ttype = tile["type"]
        wid = p["world_id"]

        if ttype == "gotojail":
            p["pos"] = 7
            p["in_jail"] = True
            events.append("Landed on GO TO JAIL! Sent to Jail (roll 6 or pay bail).")
        elif ttype == "tax":
            fee = min(p["balance"], max(25, (p["balance"] * 5) // 100)) if p["balance"] > 0 else 0
            p["balance"] -= fee
            if fee > 0:
                self._collect_action_tax(st, fee)
            events.append(f"5% City Tax paid: -{fee} MONOLY")
        elif ttype == "parking":
            mult_pct = 100 + lap_bonus_pct(p["laps"])
            bonus = ((PASS_GO_BASE // 2) * mult_pct) // 100
            p["balance"] += bonus
            events.append(f"Free Lotto Jackpot! +{bonus} MONOLY")
        elif ttype == "chance":
            cidx = forced_chance_idx if 0 <= forced_chance_idx < len(CHANCE_CARDS) else ((st["nonce"] + new_pos) % len(CHANCE_CARDS))
            card = CHANCE_CARDS[cidx]
            if card.get("type") == "overtax":
                nft_count = sum(1 for pr in st["properties"].values() if pr["owner"] == player_id)
                pct = overtax_pct(nft_count)
                fee = int((p["balance"] * pct) // 100)
                if nft_count == 0 or fee <= 0:
                    events.append("AI CHANCE: CITY OVERTAX! 0 NFTs -> 0% tax (SAFE!)")
                else:
                    p["balance"] -= fee
                    self._collect_action_tax(st, fee)
                    events.append(f"AI CHANCE: CITY OVERTAX! {nft_count} NFTs ({pct}% cap 30%) -> -{fee} M")
            elif card["delta"] >= 0:
                mult_pct = 100 + lap_bonus_pct(p["laps"])
                gain = (card["delta"] * mult_pct) // 100
                p["balance"] += gain
                events.append(f"AI CHANCE: {card['text']} (+{gain} M)")
            else:
                fee = -card["delta"]
                if p["balance"] >= fee:
                    p["balance"] -= fee
                    self._collect_action_tax(st, fee)
                    events.append(f"AI CHANCE: {card['text']} (-{fee} M)")
                else:
                    shortfall = fee - p["balance"]
                    self._collect_action_tax(st, p["balance"])
                    p["balance"] = 0
                    p["debt"] = shortfall
                    p["debt_creditor"] = ""
                    events.append(f"AI CHANCE: {card['text']} — DEBT {shortfall}! Properties FROZEN!")
        elif ttype == "prop":
            pkey = f"{wid}:{new_pos}"
            prop = st["properties"].get(pkey)
            if not prop:
                p["balance"] += DISCOVERY_BONUS
                events.append(f"Discovery Bonus on {tile['name']}! +{DISCOVERY_BONUS} MONOLY")
            elif prop["owner"] != player_id:
                owner = st["players"].get(prop["owner"])
                if owner and owner["debt"] > 0:
                    events.append(f"Landed on {tile['name']} (Owner {owner['id']} is in DEBT — FROZEN, $0 rent!)")
                else:
                    rent = self._calc_rent(st, tile, wid, prop)
                    tax = self._collect_action_tax(st, rent)
                    owner_share = rent - tax
                    if p["balance"] >= rent:
                        p["balance"] -= rent
                        if owner:
                            owner["balance"] += owner_share
                        events.append(f"Paid {rent} rent on {tile['name']} (Lv.{prop['level']}) to {prop['owner']}")
                    else:
                        paid = p["balance"]
                        shortfall = rent - paid
                        p["balance"] = 0
                        if owner:
                            owner["balance"] += paid
                        p["debt"] = shortfall
                        p["debt_creditor"] = prop["owner"]
                        events.append(f"Couldn't pay {rent} rent on {tile['name']}! DEBT {shortfall} — FROZEN!")

        self._save(st)
        return json.dumps({"die": die, "pos": p["pos"], "tile": tile["name"], "events": events, "player": p})

    @gl.public.write
    def buy_property(self, player_id: str, pay_with_usdc: bool) -> str:
        st = self._load()
        p = st["players"].get(player_id)
        if not p or p["debt"] > 0:
            raise ValueError("Cannot buy while in debt or not joined")
        tile = TILES[p["pos"]]
        if tile["type"] != "prop":
            raise ValueError("Current tile is not a buyable NFT")
        wid = p["world_id"]
        pkey = f"{wid}:{tile['id']}"
        if pkey in st["properties"]:
            raise ValueError("NFT already exclusively owned in this world")

        meta = nft_collection_meta(tile, wid)
        if pay_with_usdc:
            usdc_full_cents = (tile["price"] * 50) // 100  # 400 M -> 200 cents ($2.00)
            usdc_cost_cents = (usdc_full_cents * (100 - USDC_NFT_DISCOUNT_PCT)) // 100
            if p["usdc_cents"] < usdc_cost_cents:
                raise ValueError("Insufficient testnet USDC balance")
            p["usdc_cents"] -= usdc_cost_cents
            st["pool_usdc_cents"] += usdc_cost_cents
            self._collect_action_tax(st, tile["price"])
            paid_info = f"${usdc_cost_cents / 100:.2f} USDC (20% OFF)"
        else:
            if p["balance"] < tile["price"]:
                raise ValueError("Insufficient MONOLY balance")
            p["balance"] -= tile["price"]
            self._collect_action_tax(st, tile["price"])
            paid_info = f"{tile['price']} MONOLY"

        st["properties"][pkey] = {
            "owner": player_id,
            "level": 1,
            "staked": True,
            "token_id": meta["token_id"],
            "token_label": meta["token_label"],
            "tier": meta["tier"],
        }
        self._save(st)
        return json.dumps({"status": "minted", "tile": tile["name"], "paid": paid_info, "nft": st["properties"][pkey]})

    @gl.public.write
    def upgrade_property(self, player_id: str, tile_id: int) -> str:
        st = self._load()
        p = st["players"].get(player_id)
        if not p or p["debt"] > 0:
            raise ValueError("Cannot upgrade while in debt or not joined")
        wid = p["world_id"]
        pkey = f"{wid}:{tile_id}"
        prop = st["properties"].get(pkey)
        if not prop or prop["owner"] != player_id:
            raise ValueError("You do not own this NFT")
        if prop["level"] >= 5:
            raise ValueError("Already at max Lv.5 HOTEL")
        tile = TILES[tile_id]
        if prop["level"] == 4 and not self._color_set_full(st, wid, tile["color"], player_id):
            raise ValueError("Own full color set to unlock Lv.5 HOTEL")
        cost = (tile["price"] * prop["level"]) // 2
        if p["balance"] < cost:
            raise ValueError("Insufficient balance for upgrade")
        p["balance"] -= cost
        self._collect_action_tax(st, cost)
        prop["level"] += 1
        self._save(st)
        return json.dumps({"status": "upgraded", "tile": tile["name"], "level": prop["level"], "cost": cost})

    @gl.public.write
    def sell_property(self, player_id: str, tile_id: int) -> str:
        st = self._load()
        p = st["players"].get(player_id)
        if not p:
            raise ValueError("Player not joined")
        pkey = f"{p['world_id']}:{tile_id}"
        prop = st["properties"].get(pkey)
        if not prop or prop["owner"] != player_id:
            raise ValueError("You do not own this NFT")
        tile = TILES[tile_id]
        refund = (tile["price"] * (10 + (prop["level"] - 1) * 4) * 7) // 100
        del st["properties"][pkey]
        p["balance"] += refund
        cleared = False
        if p["debt"] > 0 and p["balance"] >= p["debt"]:
            owed = p["debt"]
            cred = p["debt_creditor"]
            p["balance"] -= owed
            p["debt"] = 0
            p["debt_creditor"] = ""
            if cred and cred in st["players"]:
                st["players"][cred]["balance"] += owed
            else:
                self._collect_action_tax(st, owed)
            cleared = True
        self._save(st)
        return json.dumps({"status": "sold", "refund": refund, "debt_cleared": cleared, "balance": p["balance"]})

    @gl.public.write
    def place_nft_bid(self, bidder_id: str, world_id: int, tile_id: int, amount: int) -> str:
        st = self._load()
        bidder = st["players"].get(bidder_id)
        pkey = f"{world_id}:{tile_id}"
        prop = st["properties"].get(pkey)
        if not bidder or not prop:
            raise ValueError("Invalid bidder or unowned NFT")
        if prop["owner"] == bidder_id:
            raise ValueError("Cannot bid on your own NFT")
        if bidder["balance"] < amount or amount <= 0:
            raise ValueError("Insufficient balance for bid")
        existing = st["bids"].get(pkey)
        if existing and amount <= existing["amount"]:
            raise ValueError("Bid must beat current top bid")
        st["bids"][pkey] = {"bidder": bidder_id, "amount": amount}
        self._save(st)
        return json.dumps({"status": "bid_placed", "pkey": pkey, "bid": st["bids"][pkey]})

    @gl.public.write
    def accept_nft_bid(self, owner_id: str, world_id: int, tile_id: int) -> str:
        st = self._load()
        pkey = f"{world_id}:{tile_id}"
        prop = st["properties"].get(pkey)
        bid = st["bids"].get(pkey)
        if not prop or prop["owner"] != owner_id or not bid:
            raise ValueError("No valid bid to accept")
        buyer = st["players"].get(bid["bidder"])
        seller = st["players"].get(owner_id)
        if not buyer or not seller or buyer["balance"] < bid["amount"]:
            raise ValueError("Buyer lacks balance")
        amt = bid["amount"]
        tax = self._collect_action_tax(st, amt)
        buyer["balance"] -= amt
        seller["balance"] += (amt - tax)
        prop["owner"] = buyer["id"]
        del st["bids"][pkey]
        self._save(st)
        return json.dumps({"status": "transferred", "new_owner": buyer["id"], "amount": amt, "seller_net": amt - tax})

    @gl.public.write
    def claim_staked_pool(self, player_id: str, day_index: int) -> str:
        st = self._load()
        p = st["players"].get(player_id)
        if not p or p["debt"] > 0:
            raise ValueError("Cannot claim while in debt or not joined")
        self._reset_day_if_needed(p, day_index)
        if p["rolls_used"] < FREE_ROLLS_PER_DAY:
            raise ValueError(f"Complete all {FREE_ROLLS_PER_DAY} daily rolls first ({p['rolls_used']}/{FREE_ROLLS_PER_DAY})")
        if p["last_pool_claim_day"] == day_index:
            raise ValueError("Already claimed daily pool yield today")
        if st["board_pool"] <= 0:
            raise ValueError("Board pool is empty")

        total_w = 0
        my_w = 0
        for pr in st["properties"].values():
            if pr.get("staked"):
                wt = pr["level"]
                total_w += wt
                if pr["owner"] == player_id:
                    my_w += wt
        if total_w <= 0 or my_w <= 0:
            raise ValueError("No staked NFTs")
        daily_dist = (st["board_pool"] * 25) // 100
        payout = (daily_dist * my_w) // total_w
        st["board_pool"] -= payout
        p["balance"] += payout
        p["last_pool_claim_day"] = day_index
        self._save(st)
        return json.dumps({"status": "claimed", "payout": payout, "pool_remaining": st["board_pool"]})

    @gl.public.write
    def swap_monoly_to_pool(self, player_id: str, monoly_amount: int, asset: str) -> str:
        """Treasury-backed floating swap (cannot go insolvent): requires 5+ laps, >= $1 testnet eq., 5% Bank discount."""
        st = self._load()
        p = st["players"].get(player_id)
        if not p or p["debt"] > 0:
            raise ValueError("Not eligible to withdraw")
        if p["laps"] < MIN_WITHDRAW_LAPS:
            raise ValueError(f"Complete at least {MIN_WITHDRAW_LAPS} laps first ({p['laps']}/{MIN_WITHDRAW_LAPS})")
        if monoly_amount <= 0 or p["balance"] < monoly_amount:
            raise ValueError("Insufficient MONOLY balance")

        net_monoly = (monoly_amount * (100 - BANK_DISCOUNT_PCT)) // 100
        # Floating USD cents backed by pool_usdc_cents / pool_monoly (capped at 50% of pool per tx)
        usd_cents_out = min(st["pool_usdc_cents"] // 2, (net_monoly * st["pool_usdc_cents"]) // max(1, st["pool_monoly"]))
        if usd_cents_out < MIN_WITHDRAW_USD_CENTS:
            raise ValueError(f"Minimum cashout is ${MIN_WITHDRAW_USD_CENTS / 100:.2f} equivalent")

        p["balance"] -= monoly_amount
        st["pool_monoly"] += monoly_amount
        st["pool_usdc_cents"] = max(100, st["pool_usdc_cents"] - usd_cents_out)
        p["withdrawn_usdc_cents"] += usd_cents_out
        self._collect_action_tax(st, monoly_amount)
        self._save(st)
        return json.dumps({
            "status": "swapped",
            "asset": asset,
            "monoly_sold": monoly_amount,
            "usd_cents_out": usd_cents_out,
            "pool_usdc_cents": st["pool_usdc_cents"],
        })

    @gl.public.write
    def sync_live_market_boost(self) -> str:
        """GenLayer Intelligent Contract Oracle: checks live ETH 24h change to boost GEN/ETH/USDC tiles (+50%)."""
        st = self._load()

        def fetch_eth_green() -> str:
            raw = gl.nondet.web.render(
                "https://api.binance.com/api/v3/ticker/24hr?symbol=ETHUSDT",
                mode="text",
            )
            data = json.loads(raw)
            return "BULL" if float(data.get("priceChangePercent", 0)) >= 0 else "BEAR"

        regime = gl.eq_principle.strict_eq(fetch_eth_green)
        st["live_boost_pct"] = 50 if regime == "BULL" else 0
        self._save(st)
        return json.dumps({"live_boost_pct": st["live_boost_pct"]})

    @gl.public.view
    def get_state(self) -> str:
        return self.state_json
