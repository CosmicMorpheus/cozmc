"""
A stand-in for Algorand's randomness beacon, for LocalNet only.

The real beacon (MainNet app 1615566206, TestNet 600011887) verifies a VRF proof for every
round that is a multiple of 8. LocalNet has no beacon, so this one lets its creator post any
value for a round. Everything a caller can see is the same as the real one:

  * must_get(round, user_data) rounds `round` up to a multiple of 8, fails unless that round
    is inside the kept window, and returns sha3_256(value | round | user_data);
  * values sit in global state exactly where the real beacon keeps them: 189 values, three
    per key, the key being (round / 8 mod 189) / 3;
  * the global key "" starts with the newest posted round, then the oldest one still kept.

NEVER point a MainNet or TestNet Slingshot at this: whoever posts the values picks the winners.
"""

from algopy import ARC4Contract, Bytes, Global, StateTotals, Txn, UInt64, arc4, op

SLOTS = 189          # values kept, as in the real beacon: 189 x 8 = 1,512 rounds
PER_KEY = 3


class MockBeacon(ARC4Contract, state_totals=StateTotals(global_bytes=64, global_uints=0)):
    @arc4.abimethod(create="require")
    def create(self) -> None:
        op.AppGlobal.put(Bytes(b""), op.bzero(80))

    @arc4.abimethod
    def submit(self, round: UInt64, value: Bytes) -> None:
        assert Txn.sender == Global.creator_address, "only the creator posts values"
        assert round % 8 == 0, "round must be a multiple of 8"
        assert value.length == 32, "a value is 32 bytes"
        meta = op.AppGlobal.get_bytes(Bytes(b""))
        last = op.extract_uint64(meta, 0)
        first = op.extract_uint64(meta, 8)
        assert round > last, "rounds must go up"

        index = round // 8 % SLOTS
        key = op.itob(index // PER_KEY)
        slot, exists = op.AppGlobal.get_ex_bytes(Global.current_application_id, key)
        if not exists:
            slot = op.bzero(96)
        op.AppGlobal.put(key, op.replace(slot, index % PER_KEY * 32, value))

        # like the real beacon: after a gap (an outage) the kept window starts again, so a round
        # that was skipped can never be read
        if first == 0 or round != last + 8:
            first = round
        elif round - first >= 1512:
            first = round - 1504
        op.AppGlobal.put(Bytes(b""), op.itob(round) + op.itob(first) + op.extract(meta, 16, 64))

    @arc4.abimethod
    def must_get(self, round: UInt64, user_data: Bytes) -> Bytes:
        posted = (round + 7) // 8 * 8
        meta = op.AppGlobal.get_bytes(Bytes(b""))
        assert posted <= op.extract_uint64(meta, 0), "that round has not been posted yet"
        assert posted >= op.extract_uint64(meta, 8), "that round is no longer kept"
        index = posted // 8 % SLOTS
        slot = op.AppGlobal.get_bytes(op.itob(index // PER_KEY))
        return op.sha3_256(op.extract(slot, index % PER_KEY * 32, 32) + op.itob(round) + user_data)
