/* The tables of the Holo cards from the Studio (holo-mint.mjs), a part of schema.mjs: the same text as the migration 20270101120000_holo_cards.sql. Like every part it can be
   applied to any earlier version, and again. */
export const HOLO_SCHEMA = `
-- Holo cards from the Studio (version 12, Jan 2027; netlify/cozmling/holo-mint.mjs): whoever holds a copy of the Zodiac editions can have it as a Holo card in a look of
-- their own, once for each copy: an asset of its own ("Framed Aries #7").

-- A look of an artwork, known by the fingerprint of both. It never changes, nor do its picture and its video
CREATE TABLE IF NOT EXISTS holo_looks (
  look text PRIMARY KEY CHECK (look ~ '^[a-f0-9]{32}$'),
  artwork_id text NOT NULL,
  design jsonb NOT NULL,
  wallet_address text NOT NULL CHECK (wallet_address ~ '^[A-Z2-7]{58}$'),   -- who asked for it first
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS holo_looks_by_wallet ON holo_looks (wallet_address, created_at);
CREATE TABLE IF NOT EXISTS holo_media (
  look text NOT NULL REFERENCES holo_looks (look),
  kind text NOT NULL CHECK (kind IN ('image', 'video')),
  sha256 text CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  bytes integer,
  tries integer NOT NULL DEFAULT 0,
  last_try_at timestamptz,
  last_error text,
  made_at timestamptz,
  PRIMARY KEY (look, kind)
);

-- A card: one for each copy of the Zodiac editions, ever (copy_asset_id). It is the minting wallet's (wallet_address) until it is sold. offer_ref: the offer that sold it,
-- which says in what look
CREATE TABLE IF NOT EXISTS holo_mints (
  network text NOT NULL CHECK (network IN ('testnet', 'mainnet')),
  companion_id text NOT NULL CHECK (companion_id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
  wallet_address text NOT NULL CHECK (wallet_address ~ '^[A-Z2-7]{58}$'),
  serial bigserial UNIQUE,
  mint_ref text NOT NULL UNIQUE CHECK (mint_ref ~ '^[a-f0-9]{24}$'),
  status text NOT NULL CHECK (status IN ('queued', 'submitted', 'confirmed')),
  public_name text,
  traits jsonb NOT NULL,
  copy_asset_id bigint NOT NULL REFERENCES zodiac_mints (asset_id),
  txid text,
  first_valid bigint,
  last_valid bigint,
  signed_txn bytea,
  asset_id bigint UNIQUE,
  confirmed_round bigint,
  offer_ref text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (network, companion_id),
  CONSTRAINT holo_mints_copy UNIQUE (network, copy_asset_id)
);

-- What a buyer is offered: a copy's card in one look, for one wallet, at one price, until the round last_valid. It is one group of four transactions, whose fourth, the card to
-- its buyer, the server has signed (signed). Only one offer of a card can ever go through: it leaves the minting wallet once
CREATE TABLE IF NOT EXISTS holo_offers (
  ref text PRIMARY KEY CHECK (ref ~ '^[a-f0-9]{24}$'),
  network text NOT NULL CHECK (network IN ('testnet', 'mainnet')),
  serial bigint NOT NULL REFERENCES holo_mints (serial),
  look text NOT NULL REFERENCES holo_looks (look),
  wallet_address text NOT NULL CHECK (wallet_address ~ '^[A-Z2-7]{58}$'),
  price_micro bigint NOT NULL CHECK (price_micro > 0),
  price_receiver text NOT NULL CHECK (price_receiver ~ '^[A-Z2-7]{58}$'),
  fee_micro integer NOT NULL CHECK (fee_micro > 0),   -- the network's fee for each of the buyer's three transactions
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
  CONSTRAINT holo_offers_window CHECK (last_valid > first_valid),
  CONSTRAINT holo_offers_sold CHECK (num_nonnulls(sold_round, sold_at) = CASE status WHEN 'sold' THEN 2 ELSE 0 END)
);
CREATE INDEX IF NOT EXISTS holo_offers_open ON holo_offers (serial) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS holo_offers_by_wallet ON holo_offers (wallet_address, status);
ALTER TABLE holo_mints DROP CONSTRAINT IF EXISTS holo_mints_offer;
ALTER TABLE holo_mints ADD CONSTRAINT holo_mints_offer FOREIGN KEY (offer_ref) REFERENCES holo_offers (ref);
-- its own instant pause (scripts/starprint-pause.mjs --holo)
ALTER TABLE cozmc_runtime_flags DROP CONSTRAINT IF EXISTS cozmc_runtime_flags_name_check;
ALTER TABLE cozmc_runtime_flags ADD CONSTRAINT cozmc_runtime_flags_name_check CHECK (name IN ('starprint_paused', 'card_paused', 'zodiac_paused', 'holo_paused'));
`
