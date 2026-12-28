"""Unit tests verifying ALL v3d18 MONOLY GenLayer contract rules."""
import json
import os
import sys
import types
import unittest

# Stub genlayer SDK for local unit testing while keeping contracts/monoly_game.py 100% pure GenLayer Studio code
if "genlayer" not in sys.modules:
    _mod = types.ModuleType("genlayer")

    class _Pub:
        @staticmethod
        def write(fn):
            return fn

        @staticmethod
        def view(fn):
            return fn

    class _GL:
        Contract = object
        public = _Pub()

    _mod.gl = _GL()
    _mod.__all__ = ["gl"]
    sys.modules["genlayer"] = _mod

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "contracts"))
from monoly_game import MonolyGame, lap_bonus_pct, overtax_pct


class TestMonolyGameV3d18(unittest.TestCase):
    def test_499_nft_mint_monoly_and_usdc_discount_plus_rent(self):
        g = MonolyGame()
        g.join_game("alice", "hat", world_id=1, day_index=1)
        g.join_game("bob", "car", world_id=1, day_index=1)

        # Alice moves to tile 1 (Pixel Bakery, Basic 1.0x, 400 M) and mints with MONOLY
        g.roll_dice("alice", 1, 1, -1)
        res_m = json.loads(g.buy_property("alice", False))
        self.assertEqual(res_m["status"], "minted")
        self.assertEqual(res_m["nft"]["tier"], "Basic")
        self.assertTrue(res_m["nft"]["token_label"].endswith("/499"))

        # Bob moves to tile 3 (Mint Coffee, 480 M) and mints with USDC at 20% OFF (feeds Pool Treasury!)
        pool_before = json.loads(g.get_state())["pool_usdc_cents"]
        g.roll_dice("bob", 1, 3, -1)
        res_u = json.loads(g.buy_property("bob", True))
        self.assertEqual(res_u["status"], "minted")
        self.assertIn("20% OFF", res_u["paid"])
        pool_after = json.loads(g.get_state())["pool_usdc_cents"]
        self.assertGreater(pool_after, pool_before)

    def test_lap_streak_ladder_and_overtax_anti_whale(self):
        self.assertEqual(lap_bonus_pct(0), 0)
        self.assertEqual(lap_bonus_pct(1), 25)
        self.assertEqual(lap_bonus_pct(2), 50)
        self.assertEqual(lap_bonus_pct(4), 75)
        self.assertEqual(lap_bonus_pct(5), 100)
        self.assertEqual(lap_bonus_pct(10), 150)
        self.assertEqual(lap_bonus_pct(20), 200)
        self.assertEqual(lap_bonus_pct(50), 300)

        # Anti-whale CITY OVERTAX: 0 NFTs -> 0%, 5 NFTs -> 15%, 15 NFTs -> capped at 30%
        self.assertEqual(overtax_pct(0), 0.0)
        self.assertEqual(overtax_pct(1), 2.5)
        self.assertEqual(overtax_pct(5), 15.0)
        self.assertEqual(overtax_pct(15), 30.0)

        # Verify on-chain AI Chance Overtax charges 0% to 0-NFT player
        g = MonolyGame()
        g.join_game("grinder", "dog", world_id=1, day_index=1)
        bal_before = json.loads(g.get_state())["players"]["grinder"]["balance"]
        res = json.loads(g.roll_dice("grinder", day_index=1, forced_die=2, forced_chance_idx=6))
        self.assertTrue(any("0% tax (SAFE!)" in e for e in res["events"]))
        self.assertEqual(res["player"]["balance"], bal_before)

    def test_8_rolls_gate_for_pool_claim(self):
        g = MonolyGame()
        g.join_game("alice", "rocket", 1, 1)
        g.roll_dice("alice", 1, 1, -1)
        g.buy_property("alice", False)  # seeds board_pool via 5% tax

        # Cannot claim before 8 rolls
        with self.assertRaises(ValueError):
            g.claim_staked_pool("alice", 1)

        # Complete remaining 7 rolls (total 8/8)
        for _ in range(7):
            st = json.loads(g.get_state())
            st["players"]["alice"]["pos"] = 0
            st["players"]["alice"]["in_jail"] = False
            g.state_json = json.dumps(st)
            g.roll_dice("alice", 1, 1, -1)

        res = json.loads(g.claim_staked_pool("alice", 1))
        self.assertEqual(res["status"], "claimed")
        self.assertGreater(res["payout"], 0)

    def test_p2p_nft_bidding_and_floating_pool_cashout_guardrails(self):
        g = MonolyGame()
        g.join_game("alice", "hat", world_id=1, day_index=1)
        g.join_game("bob", "boot", world_id=1, day_index=1)

        # Alice mints tile 1
        g.roll_dice("alice", 1, 1, -1)
        g.buy_property("alice", False)

        # Bob bids 600 M (1.5x) on Alice's NFT -> Alice accepts!
        st = json.loads(g.get_state())
        st["players"]["bob"]["balance"] = 1000
        g.state_json = json.dumps(st)
        g.place_nft_bid("bob", world_id=1, tile_id=1, amount=600)
        res_acc = json.loads(g.accept_nft_bid("alice", world_id=1, tile_id=1))
        self.assertEqual(res_acc["new_owner"], "bob")
        self.assertEqual(res_acc["seller_net"], 570)  # 600 - 5% tax

        # Cashout guardrail: fails before 5 laps
        with self.assertRaises(ValueError):
            g.swap_monoly_to_pool("alice", 600, asset="GEN")

        # Give Alice 5 laps + 1000 M -> floating pool cashout succeeds!
        st = json.loads(g.get_state())
        st["players"]["alice"]["laps"] = 5
        st["players"]["alice"]["balance"] = 1000
        g.state_json = json.dumps(st)
        res_sw = json.loads(g.swap_monoly_to_pool("alice", 1000, asset="GEN"))
        self.assertEqual(res_sw["status"], "swapped")
        self.assertGreaterEqual(res_sw["usd_cents_out"], 100)


if __name__ == "__main__":
    unittest.main()
