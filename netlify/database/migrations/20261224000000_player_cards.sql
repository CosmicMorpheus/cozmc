-- Player card NFTs (Dec 24, 2026; netlify/cozmling/card-mint.mjs): a snapshot of a player's card minted as a
-- one-of-one Algorand asset by the COZMC issuer, like a Starprint, with its own serials. Additive: the previous code
-- runs unchanged on these tables.
CREATE TABLE IF NOT EXISTS playercard_mints (
  network text NOT NULL CHECK (network IN ('testnet', 'mainnet')),
  companion_id text NOT NULL CHECK (companion_id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
  wallet_address text NOT NULL CHECK (wallet_address ~ '^[A-Z2-7]{58}$'),
  serial bigserial UNIQUE,
  mint_ref text NOT NULL UNIQUE CHECK (mint_ref ~ '^[a-f0-9]{24}$'),
  status text NOT NULL CHECK (status IN ('awaiting_fee', 'queued', 'submitted', 'confirmed')),
  public_name text,
  traits jsonb NOT NULL,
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
CREATE INDEX IF NOT EXISTS playercard_mints_by_wallet ON playercard_mints (wallet_address, status);
-- its own instant pause (scripts/starprint-pause.mjs --cards)
ALTER TABLE cozmc_runtime_flags DROP CONSTRAINT IF EXISTS cozmc_runtime_flags_name_check;
ALTER TABLE cozmc_runtime_flags ADD CONSTRAINT cozmc_runtime_flags_name_check CHECK (name IN ('starprint_paused', 'card_paused'));

INSERT INTO cozmc_schema_version (singleton, version) VALUES (TRUE, 10)
  ON CONFLICT (singleton) DO UPDATE SET version = GREATEST(cozmc_schema_version.version, EXCLUDED.version), applied_at = now();
