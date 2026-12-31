/* The tables of the Zodiac sale (zodiac-sale.mjs), a part of schema.mjs: the same text as the migration 20261231220000_zodiac_sale.sql. Like every part it can be
   applied to any earlier version, and again. */
export const ZODIAC_SCHEMA = `
-- The sale of the Zodiac editions (version 11, Dec 2026; netlify/cozmling/zodiac-sale.mjs, docs/zodiac-sale.md): 100 numbered copies of each of the twelve
-- Zodiac artworks, each copy an asset of its own ("Zodiac Aries #7"), sold for ALGO in one step.

-- A copy: written down with its sign and number when it is to be made, before it is offered. It is the minting wallet's (wallet_address) until it is sold.
-- making_for: the wallet that it is being made for just now, until making_until, so that the next one is offered another. offer_ref: the offer that sold it. A
-- number is given once and never again
CREATE TABLE IF NOT EXISTS zodiac_mints (
  network text NOT NULL CHECK (network IN ('testnet', 'mainnet')),
  companion_id text NOT NULL CHECK (companion_id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
  wallet_address text NOT NULL CHECK (wallet_address ~ '^[A-Z2-7]{58}$'),
  serial bigserial UNIQUE,
  mint_ref text NOT NULL UNIQUE CHECK (mint_ref ~ '^[a-f0-9]{24}$'),
  status text NOT NULL CHECK (status IN ('queued', 'submitted', 'confirmed')),
  public_name text,
  traits jsonb NOT NULL,
  sign text NOT NULL CHECK (sign IN ('aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces')),
  copy_number integer NOT NULL CHECK (copy_number BETWEEN 1 AND 100),
  txid text,
  first_valid bigint,
  last_valid bigint,
  signed_txn bytea,
  asset_id bigint UNIQUE,
  confirmed_round bigint,
  making_for text CHECK (making_for ~ '^[A-Z2-7]{58}$'),
  making_until timestamptz,
  offer_ref text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (network, companion_id),
  CONSTRAINT zodiac_mints_copy UNIQUE (network, sign, copy_number),
  CONSTRAINT zodiac_mints_making CHECK (num_nonnulls(making_for, making_until) IN (0, 2))
);

-- What a buyer is offered: one copy, for one wallet, at one price, until the round last_valid. It is one group of three transactions, whose third, the copy to its
-- buyer, the server has signed (signed). ref stands in the notes of two of them. Several wallets can be offered the same copy: whoever pays first has it
CREATE TABLE IF NOT EXISTS zodiac_offers (
  ref text PRIMARY KEY CHECK (ref ~ '^[a-f0-9]{24}$'),
  network text NOT NULL CHECK (network IN ('testnet', 'mainnet')),
  serial bigint NOT NULL REFERENCES zodiac_mints (serial),
  wallet_address text NOT NULL CHECK (wallet_address ~ '^[A-Z2-7]{58}$'),
  -- the price, set when the offer is made and never changed, and who is paid
  price_micro bigint NOT NULL CHECK (price_micro > 0),
  price_receiver text NOT NULL CHECK (price_receiver ~ '^[A-Z2-7]{58}$'),
  fee_micro integer NOT NULL CHECK (fee_micro > 0),   -- the network's fee for each of the buyer's two transactions
  first_valid bigint NOT NULL,
  last_valid bigint NOT NULL,
  pay_txid text NOT NULL UNIQUE CHECK (pay_txid ~ '^[A-Z2-7]{52}$'),
  send_txid text NOT NULL UNIQUE CHECK (send_txid ~ '^[A-Z2-7]{52}$'),
  signed bytea NOT NULL,
  -- sold: the chain has shown it, in the round sold_round. over: it can't go through any more
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'sold', 'over')),
  sold_round bigint,
  sold_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT zodiac_offers_window CHECK (last_valid > first_valid),
  CONSTRAINT zodiac_offers_sold CHECK (num_nonnulls(sold_round, sold_at) = CASE status WHEN 'sold' THEN 2 ELSE 0 END)
);
CREATE INDEX IF NOT EXISTS zodiac_offers_open ON zodiac_offers (serial) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS zodiac_offers_by_wallet ON zodiac_offers (wallet_address, status);
ALTER TABLE zodiac_mints DROP CONSTRAINT IF EXISTS zodiac_mints_offer;
ALTER TABLE zodiac_mints ADD CONSTRAINT zodiac_mints_offer FOREIGN KEY (offer_ref) REFERENCES zodiac_offers (ref);
-- its own instant pause (scripts/starprint-pause.mjs --zodiac)
ALTER TABLE cozmc_runtime_flags DROP CONSTRAINT IF EXISTS cozmc_runtime_flags_name_check;
ALTER TABLE cozmc_runtime_flags ADD CONSTRAINT cozmc_runtime_flags_name_check CHECK (name IN ('starprint_paused', 'card_paused', 'zodiac_paused', 'holo_paused'));
`
