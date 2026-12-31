"""
SLINGSHOT: the COZMC house game.

A player stakes COZMC on one of a few multipliers ("how close do you skim the black hole?").
The result comes from Algorand's randomness beacon (a VRF oracle) for a round that does not
exist yet when the bet is placed (it is at least LEAD_ROUNDS blocks away), so nobody can know
it in advance: not the player, not the house, not the block proposer.

    roll = 1 + (first 8 bytes of beacon(round, bet key)  mod  1,000,000)       1 to 1,000,000
    win  = roll x multiplier <= rtp_bps x 100      (rtp_bps is 9,700 by default: a 97% return)

so a 2x pass wins 48.5% of the time, 5x 19.4%, 10x 9.7%, 100x 0.97%. The roll does not depend on
the multiplier, so every launch has one number that says how hard the hole pulled: any multiplier
up to 970,000 / roll would have escaped. At a multiplier that does not divide 970,000 the number
of winning rolls is rounded down, so the return to player is never above rtp_bps.

Money
  * The bankroll is this app's own COZMC balance. Nobody holds a key to it; the admin can
    only withdraw what is not owed to an open bet.
  * Every accepted bet reserves its full payout and its Bonfire share (`locked`), so a win
    can always be paid.
  * A slice of every stake (`burn_bps`, 1% by default) is owed to the Bonfire once the bet is
    decided (`burn_due`) and sent there by `flush_burn`, which anyone may call.
  * An open bet's storage is paid for by its bettor: BET_BOX_MBR microALGO sent with the bet and
    given back when the bet is closed. So open bets never use the house's own ALGO, and no
    number of them can stop the next player from betting.
  * A posted bet can always be settled, by anyone, whatever its player does in the meantime.
    A winner who has left the token is not paid (the transfer would fail and leave the bet stuck
    open, holding part of the bankroll), and a player whose account is closed does not get the
    storage deposit back.
  * Limits: a maximum stake per multiplier (`tiers`), and no single payout above
    `max_payout_bps` of the free bankroll (2% by default), so limits shrink by themselves if
    the house has a bad run.
  * A bet gets one result, ever. It can be settled for EXPIRY_ROUNDS rounds after its beacon
    round, while the beacon still holds that round's value; after that it can only be closed
    by the admin, never decided by a later value.

What the admin can and cannot do
  * Can: change the limits, the odds (for bets not yet placed), the burn share and the faucet;
    pause new bets; withdraw COZMC that no open bet is owed; close a bet nobody settled in time.
  * Cannot: touch an open bet's stake or winnings, change a placed bet's odds, change the token,
    the beacon or where the burn goes, or update or delete this program. Nobody can.

Faucet
  * `claim` gives each wallet `faucet_amount` COZMC once per UTC day.

Written in Algorand Python (PuyaPy). Compile with:  puyapy contracts/slingshot --out-dir artifacts
"""

from algopy import (
    ARC4Contract,
    Account,
    Application,
    Asset,
    BoxMap,
    Bytes,
    Global,
    GlobalState,
    Txn,
    UInt64,
    arc4,
    gtxn,
    itxn,
    op,
    subroutine,
    urange,
)

BPS = 10_000
ROLL_RANGE = 1_000_000
# The beacon posts one VRF output for every round that is a multiple of 8 and keeps the last
# 189 of them (rounds newest - 1,504 to newest, about 70 minutes).
BEACON_PERIOD = 8
# A bet is decided by the first beacon round at least this many rounds after the block it lands
# in, so 2 to 9 rounds ahead. Algorand's guidance for the beacon is to commit "several rounds in
# advance", with 2 as the floor for low-value uses: the nearer the round, the fewer block
# proposers someone holding the beacon's key would need on their side to know a result early.
LEAD_ROUNDS = 2
# A bet can be settled up to this many rounds after its beacon round, then only closed by the
# admin. It is shorter than the beacon's window on purpose: a round's slot in the beacon is
# reused 1,512 rounds later, and the house must never read a bet's result from a later value.
EXPIRY_ROUNDS = 1_500
# Minimum-balance cost of one faucet box: 2,500 + 400 x (1 prefix + 32 address + 8 day).
FAUCET_BOX_MBR = 18_900
# Minimum-balance cost of one bet box: 2,500 + 400 x (1 prefix + 40 key + 40 value).
BET_BOX_MBR = 34_900
# What someone who settles another player's bet keeps of that bet's storage deposit, toward
# their network fees. It is less than those fees (0.004 ALGO or more), so nobody profits from
# racing players to settle their bets, while flooding the house with bets to run the keeper
# out of ALGO costs the flooder several times what it costs the keeper.
SETTLE_SHARE = 3_000
TIER_SIZE = 16
MAX_TIERS = 7


class Bet(arc4.Struct):
    """An open bet. Its box key is the player's address followed by the player's nonce."""

    stake: arc4.UInt64
    multiplier: arc4.UInt64
    round: arc4.UInt64      # the beacon round that decides it
    rtp_bps: arc4.UInt64    # the odds in force when the bet was placed
    burn: arc4.UInt64       # the Bonfire's share of the stake


class Tier(arc4.Struct):
    multiplier: arc4.UInt64
    max_stake: arc4.UInt64


class Outcome(arc4.Struct):
    """What `settle` returns (and so logs on-chain). The bet won if payout > 0."""

    stake: arc4.UInt64
    multiplier: arc4.UInt64
    round: arc4.UInt64
    roll: arc4.UInt64
    payout: arc4.UInt64


class Slingshot(ARC4Contract):
    def __init__(self) -> None:
        self.admin = GlobalState(Account, key="admin")
        self.asset = GlobalState(UInt64, key="asset")
        self.beacon = GlobalState(UInt64, key="beacon")
        self.burn_to = GlobalState(Account, key="burn_to")
        # rules
        self.rtp_bps = GlobalState(UInt64, key="rtp_bps")
        self.burn_bps = GlobalState(UInt64, key="burn_bps")
        self.min_stake = GlobalState(UInt64, key="min_stake")
        self.max_payout_bps = GlobalState(UInt64, key="max_payout_bps")
        self.stale_rounds = GlobalState(UInt64, key="stale_rounds")
        self.faucet_amount = GlobalState(UInt64, key="faucet_amount")
        self.tiers = GlobalState(Bytes, key="tiers")
        self.paused = GlobalState(UInt64, key="paused")
        # money owed
        self.locked = GlobalState(UInt64, key="locked")
        self.burn_due = GlobalState(UInt64, key="burn_due")
        # running totals, for the site
        self.open_bets = GlobalState(UInt64, key="open_bets")
        self.bets = GlobalState(UInt64, key="bets")
        self.wagered = GlobalState(UInt64, key="wagered")
        self.paid = GlobalState(UInt64, key="paid")
        self.burned = GlobalState(UInt64, key="burned")
        self.faucet_paid = GlobalState(UInt64, key="faucet_paid")

        self.bet_boxes = BoxMap(Bytes, Bet, key_prefix=b"b")
        self.claim_boxes = BoxMap(Account, UInt64, key_prefix=b"f")

    # ------------------------------------------------------------------ setup

    @arc4.abimethod(create="require")
    def create(self, asset: UInt64, beacon: UInt64, burn_to: arc4.Address) -> None:
        self.admin.value = Txn.sender
        self.asset.value = asset
        self.beacon.value = beacon
        self.burn_to.value = burn_to.native
        self.rtp_bps.value = UInt64(9_700)
        self.burn_bps.value = UInt64(100)
        self.min_stake.value = UInt64(1_000_000)
        self.max_payout_bps.value = UInt64(200)
        self.stale_rounds.value = UInt64(24)
        self.faucet_amount.value = UInt64(1_000_000)
        self.tiers.value = Bytes()
        self.paused.value = UInt64(0)
        self.locked.value = UInt64(0)
        self.burn_due.value = UInt64(0)
        self.open_bets.value = UInt64(0)
        self.bets.value = UInt64(0)
        self.wagered.value = UInt64(0)
        self.paid.value = UInt64(0)
        self.burned.value = UInt64(0)
        self.faucet_paid.value = UInt64(0)

    @arc4.abimethod
    def bootstrap(self) -> None:
        """Opt the app into its token. Fund the app with ALGO first."""
        self._only_admin()
        itxn.AssetTransfer(
            xfer_asset=self.asset.value,
            asset_receiver=Global.current_application_address,
            asset_amount=0,
            fee=0,
        ).submit()

    # ------------------------------------------------------------------ play

    @arc4.abimethod
    def bet(
        self,
        deposit: gtxn.PaymentTransaction,
        stake: gtxn.AssetTransferTransaction,
        multiplier: UInt64,
        nonce: UInt64,
        rtp_bps: UInt64,
    ) -> UInt64:
        """Place a bet. `deposit` and `stake` are the two transactions just before this call in
        the same group: BET_BOX_MBR microALGO to this app (it pays for the bet's storage and comes
        back when the bet is closed), then the COZMC stake to this app. `nonce` is any number the
        player has not used for a bet that is still open. `rtp_bps` is the return to player the
        bettor was shown: if the admin has changed the odds since, the bet is refused instead of
        being taken at odds the player never saw. Returns the beacon round that will decide it."""
        assert self.paused.value == 0, "paused"
        assert rtp_bps == self.rtp_bps.value, "the odds have changed"
        assert stake.xfer_asset.id == self.asset.value, "wrong asset"
        assert stake.asset_receiver == Global.current_application_address, "stake must go to the app"
        assert stake.sender == Txn.sender, "stake must come from the player"
        assert deposit.receiver == Global.current_application_address, "bet deposit must go to the app"
        assert deposit.amount >= BET_BOX_MBR, "bet deposit too small"
        amount = stake.asset_amount
        assert amount >= self.min_stake.value, "stake too small"
        assert amount <= self._max_stake(multiplier), "stake above the limit for this multiplier"
        self._beacon_is_live()

        payout = amount * multiplier
        burn = amount * self.burn_bps.value // BPS
        # the stake has already arrived, so it counts toward what the house can pay from
        free = self._free()
        assert payout + burn <= free, "the house cannot cover this bet"
        assert self._fits(payout, free), "payout above the house limit"

        key = Txn.sender.bytes + op.itob(nonce)
        assert key not in self.bet_boxes, "nonce already in use"
        decided_at = ((Global.round + LEAD_ROUNDS - 1) // BEACON_PERIOD + 1) * BEACON_PERIOD
        self.bet_boxes[key] = Bet(
            stake=arc4.UInt64(amount),
            multiplier=arc4.UInt64(multiplier),
            round=arc4.UInt64(decided_at),
            rtp_bps=arc4.UInt64(self.rtp_bps.value),
            burn=arc4.UInt64(burn),
        )
        # both are held back until the bet is decided: the payout in case it wins, and the
        # Bonfire's share (which is not owed yet: an expired bet may still be refunded in full)
        self.locked.value += payout + burn
        self.open_bets.value += 1
        self.bets.value += 1
        self.wagered.value += amount
        return decided_at

    @arc4.abimethod
    def settle(self, player: arc4.Address, nonce: UInt64) -> Outcome:
        """Decide a bet and pay it if it won. Anyone may call this once the beacon has posted
        the bet's round, and for EXPIRY_ROUNDS rounds after that round. The bet's storage deposit
        goes back to its player (less SETTLE_SHARE for the caller, if that is someone else)."""
        key = player.bytes + op.itob(nonce)
        assert key in self.bet_boxes, "no such bet"
        bet = self.bet_boxes[key].copy()
        assert Global.round <= bet.round.native + EXPIRY_ROUNDS, "too late to settle"
        del self.bet_boxes[key]

        stake = bet.stake.native
        multiplier = bet.multiplier.native
        payout = stake * multiplier
        self.locked.value -= payout + bet.burn.native
        self.burn_due.value += bet.burn.native
        self.open_bets.value -= 1

        randomness, _txn = arc4.abi_call[arc4.DynamicBytes](
            "must_get(uint64,byte[])byte[]",
            bet.round.native,
            key,
            app_id=self.beacon.value,
            fee=0,
        )
        roll = op.extract_uint64(randomness.native, 0) % ROLL_RANGE + 1
        won = roll * multiplier <= bet.rtp_bps.native * (ROLL_RANGE // BPS)
        sent = UInt64(0)
        if won:
            # only a wallet that still holds the token can be paid; one that has left it forfeits
            # the win, so that no bet can be made impossible to settle
            _held, holds_token = op.AssetHoldingGet.asset_balance(player.native, self.asset.value)
            if holds_token:
                itxn.AssetTransfer(
                    xfer_asset=self.asset.value,
                    asset_receiver=player.native,
                    asset_amount=payout,
                    fee=0,
                ).submit()
                self.paid.value += payout
                sent = payout
        self._return_deposit(player.native, UInt64(SETTLE_SHARE))
        return Outcome(
            stake=bet.stake,
            multiplier=bet.multiplier,
            round=bet.round,
            roll=arc4.UInt64(roll),
            payout=arc4.UInt64(sent),
        )

    @arc4.abimethod
    def claim(self) -> UInt64:
        """The faucet: `faucet_amount` COZMC, once per wallet per UTC day. A wallet's first
        claim must follow a payment of FAUCET_BOX_MBR microALGO to the app in the same group
        (it pays for the box that remembers the wallet). Returns the amount sent."""
        amount = self.faucet_amount.value
        assert amount > 0, "the faucet is off"
        assert self.paused.value == 0, "paused"
        day = Global.latest_timestamp // 86_400
        if Txn.sender in self.claim_boxes:
            assert self.claim_boxes[Txn.sender] < day, "already claimed today"
        else:
            assert Txn.group_index > 0, "first claim needs the storage payment"
            deposit = gtxn.PaymentTransaction(Txn.group_index - 1)
            assert deposit.receiver == Global.current_application_address, "storage payment must go to the app"
            assert deposit.amount >= FAUCET_BOX_MBR, "storage payment too small"
        self.claim_boxes[Txn.sender] = day
        assert amount <= self._free(), "the faucet is dry"
        itxn.AssetTransfer(
            xfer_asset=self.asset.value,
            asset_receiver=Txn.sender,
            asset_amount=amount,
            fee=0,
        ).submit()
        self.faucet_paid.value += amount
        return amount

    @arc4.abimethod
    def flush_burn(self) -> UInt64:
        """Send everything set aside for the Bonfire. Anyone may call this."""
        amount = self.burn_due.value
        assert amount > 0, "nothing to burn"
        self.burn_due.value = UInt64(0)
        self.burned.value += amount
        itxn.AssetTransfer(
            xfer_asset=self.asset.value,
            asset_receiver=self.burn_to.value,
            asset_amount=amount,
            note=b"cozmc:burn:v1:Slingshot: the house share of every launch",
            fee=0,
        ).submit()
        return amount

    # ------------------------------------------------------------------ admin

    @arc4.abimethod
    def set_tiers(self, tiers: arc4.DynamicArray[Tier]) -> None:
        """Replace the multipliers on offer and the largest stake each one accepts. List them
        from the smallest multiplier to the largest."""
        self._only_admin()
        assert tiers.length <= MAX_TIERS, "too many tiers"
        previous = UInt64(1)
        for i in urange(tiers.length):
            tier = tiers[i].copy()
            assert tier.multiplier.native >= 2, "multiplier must be 2 or more"
            assert tier.multiplier.native > previous, "multipliers must be in rising order"
            assert tier.multiplier.native <= 10_000, "multiplier too large"
            assert tier.max_stake.native >= self.min_stake.value, "limit below the minimum stake"
            previous = tier.multiplier.native
        self.tiers.value = tiers.bytes[2:]

    @arc4.abimethod
    def set_rules(
        self,
        rtp_bps: UInt64,
        burn_bps: UInt64,
        min_stake: UInt64,
        max_payout_bps: UInt64,
        stale_rounds: UInt64,
        faucet_amount: UInt64,
    ) -> None:
        """Change the odds, the burn, the limits and the faucet. Open bets keep their odds."""
        self._only_admin()
        assert rtp_bps >= 5_000, "return to player too low"
        assert rtp_bps + burn_bps <= BPS, "the house would pay out more than it takes"
        assert min_stake > 0, "minimum stake must be more than zero"
        assert max_payout_bps > 0 and max_payout_bps <= BPS, "payout limit out of range"
        assert stale_rounds <= 1_000, "beacon check out of range"
        self.rtp_bps.value = rtp_bps
        self.burn_bps.value = burn_bps
        self.min_stake.value = min_stake
        self.max_payout_bps.value = max_payout_bps
        self.stale_rounds.value = stale_rounds
        self.faucet_amount.value = faucet_amount

    @arc4.abimethod
    def set_paused(self, paused: bool) -> None:
        """Stop (or resume) new bets and faucet claims. Open bets can always be settled."""
        self._only_admin()
        self.paused.value = UInt64(1) if paused else UInt64(0)

    @arc4.abimethod
    def set_admin(self, admin: arc4.Address) -> None:
        self._only_admin()
        self.admin.value = admin.native

    @arc4.abimethod
    def withdraw(self, amount: UInt64) -> None:
        """Take COZMC out of the bankroll. Never more than what no open bet or burn is owed."""
        self._only_admin()
        assert amount <= self._free(), "that much is not free"
        itxn.AssetTransfer(
            xfer_asset=self.asset.value,
            asset_receiver=self.admin.value,
            asset_amount=amount,
            fee=0,
        ).submit()

    @arc4.abimethod
    def withdraw_algo(self, amount: UInt64) -> None:
        """Take spare ALGO out. The network itself refuses to go below the minimum balance."""
        self._only_admin()
        itxn.Payment(receiver=self.admin.value, amount=amount, fee=0).submit()

    @arc4.abimethod
    def resolve_expired(self, player: arc4.Address, nonce: UInt64, refund: bool) -> None:
        """Close a bet that can no longer be decided (nobody settled it within EXPIRY_ROUNDS
        rounds, about 70 minutes, or the beacon skipped its round). `refund` returns the whole
        stake; otherwise the house keeps it and the Bonfire gets its share. Either way the
        storage deposit goes back to the player. Admin only: if players could refund themselves,
        they would let losing bets expire on purpose. For the same reason, refund only a bet
        whose round the beacon never posted."""
        self._only_admin()
        key = player.bytes + op.itob(nonce)
        assert key in self.bet_boxes, "no such bet"
        bet = self.bet_boxes[key].copy()
        assert Global.round > bet.round.native + EXPIRY_ROUNDS, "not expired yet"
        del self.bet_boxes[key]
        self.locked.value -= bet.stake.native * bet.multiplier.native + bet.burn.native
        self.open_bets.value -= 1
        if refund:
            self.wagered.value -= bet.stake.native
            itxn.AssetTransfer(
                xfer_asset=self.asset.value,
                asset_receiver=player.native,
                asset_amount=bet.stake.native,
                fee=0,
            ).submit()
        else:
            self.burn_due.value += bet.burn.native
        self._return_deposit(player.native, UInt64(0))

    # ------------------------------------------------------------------ helpers

    @subroutine
    def _only_admin(self) -> None:
        assert Txn.sender == self.admin.value, "admin only"

    @subroutine
    def _return_deposit(self, player: Account, share: UInt64) -> None:
        """Give a closed bet's storage deposit back (its box is gone, so the ALGO is free again):
        to the player, less `share` for the caller when the caller is someone else. An account
        with no ALGO at all has been closed and cannot receive so little, so the caller gets it."""
        # (not `player.balance`: that fails outright for an account that does not exist)
        _algo, exists = op.AcctParamsGet.acct_balance(player)
        if not exists:
            itxn.Payment(receiver=Txn.sender, amount=BET_BOX_MBR, fee=0).submit()
        elif share == 0 or Txn.sender == player:
            itxn.Payment(receiver=player, amount=BET_BOX_MBR, fee=0).submit()
        else:
            itxn.Payment(receiver=player, amount=BET_BOX_MBR - share, fee=0).submit()
            itxn.Payment(receiver=Txn.sender, amount=share, fee=0).submit()

    @subroutine
    def _free(self) -> UInt64:
        """COZMC the house holds that is not held for an open bet or owed to the Bonfire."""
        balance = Asset(self.asset.value).balance(Global.current_application_address)
        return balance - self.locked.value - self.burn_due.value

    @subroutine
    def _fits(self, payout: UInt64, free: UInt64) -> bool:
        """payout <= free x max_payout_bps / 10,000, without overflowing 64 bits."""
        want_high, want_low = op.mulw(payout, UInt64(BPS))
        have_high, have_low = op.mulw(free, self.max_payout_bps.value)
        return want_high < have_high or (want_high == have_high and want_low <= have_low)

    @subroutine
    def _max_stake(self, multiplier: UInt64) -> UInt64:
        tiers = self.tiers.value
        limit = UInt64(0)
        for i in urange(tiers.length // TIER_SIZE):
            if op.extract_uint64(tiers, i * TIER_SIZE) == multiplier:
                limit = op.extract_uint64(tiers, i * TIER_SIZE + 8)
                break
        assert limit > 0, "multiplier not on offer"
        return limit

    @subroutine
    def _beacon_is_live(self) -> None:
        """Refuse bets while the beacon has stopped posting, so none gets stuck undecided.
        The beacon keeps its newest round in the first 8 bytes of its global key ""."""
        if self.stale_rounds.value == 0:
            return
        state, exists = op.AppGlobal.get_ex_bytes(Application(self.beacon.value), b"")
        assert exists, "beacon state missing"
        assert op.extract_uint64(state, 0) + self.stale_rounds.value >= Global.round, "the randomness beacon is behind"
