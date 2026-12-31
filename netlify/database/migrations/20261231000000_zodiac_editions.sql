-- Zodiac limited editions (version 11, Dec 2026; netlify/cozmling/zodiac-mint.mjs): 100 numbered copies of each of the
-- twelve Zodiac artworks, each copy its own one-of-one asset ("Zodiac Aries #7"), sold for 20 ALGO, minted by their own
-- issuer. traits holds the sign, and the copy's number once its payment is accepted. 'refund_due': paid when its sign
-- had sold out (or the wallet already had that sign); the team refunds it by hand.
CREATE TABLE IF NOT EXISTS zodiac_mints (
  network text NOT NULL CHECK (network IN ('testnet', 'mainnet')),
  companion_id text NOT NULL CHECK (companion_id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
  wallet_address text NOT NULL CHECK (wallet_address ~ '^[A-Z2-7]{58}$'),
  serial bigserial UNIQUE,
  mint_ref text NOT NULL UNIQUE CHECK (mint_ref ~ '^[a-f0-9]{24}$'),
  status text NOT NULL CHECK (status IN ('awaiting_fee', 'queued', 'submitted', 'confirmed', 'refund_due')),
  public_name text,
  traits jsonb NOT NULL CHECK (NOT traits ? 'edition' OR ((traits->>'edition')::int BETWEEN 1 AND 100)),
  txid text,
  first_valid bigint,
  last_valid bigint,
  signed_txn bytea,
  asset_id bigint UNIQUE,
  confirmed_round bigint,
  fee_txid text UNIQUE,
  delivery_status text CHECK (delivery_status IN ('sending', 'delivered')),
  delivery_txid text,
  delivery_last_valid bigint,
  delivery_signed bytea,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (network, companion_id)
);
CREATE INDEX IF NOT EXISTS zodiac_mints_by_wallet ON zodiac_mints (wallet_address, status);
CREATE INDEX IF NOT EXISTS zodiac_mints_by_sign ON zodiac_mints (network, (traits->>'sign'), status);
-- each copy's number once per sign, and one paid copy of each sign per wallet
CREATE UNIQUE INDEX IF NOT EXISTS zodiac_mints_edition ON zodiac_mints (network, (traits->>'sign'), ((traits->>'edition')::int)) WHERE traits ? 'edition';
CREATE UNIQUE INDEX IF NOT EXISTS zodiac_mints_one_per_sign ON zodiac_mints (network, wallet_address, (traits->>'sign'))
  WHERE status IN ('queued', 'submitted', 'confirmed');
-- its own instant pause
ALTER TABLE cozmc_runtime_flags DROP CONSTRAINT IF EXISTS cozmc_runtime_flags_name_check;
ALTER TABLE cozmc_runtime_flags ADD CONSTRAINT cozmc_runtime_flags_name_check CHECK (name IN ('starprint_paused', 'card_paused', 'zodiac_paused'));

INSERT INTO cozmc_schema_version (singleton, version) VALUES (TRUE, 11)
  ON CONFLICT (singleton) DO UPDATE SET version = GREATEST(cozmc_schema_version.version, EXCLUDED.version), applied_at = now();
