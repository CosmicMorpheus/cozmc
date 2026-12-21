-- Starprints, separate from the Cozmlings (Dec 21, 2026): a birth chart for a chosen birthday, kept in a verified
-- wallet and cast once by the server. Additive: the previous code runs unchanged on these tables.
CREATE TABLE IF NOT EXISTS starprints (
  starprint_id text PRIMARY KEY CHECK (starprint_id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
  wallet_address text NOT NULL CHECK (wallet_address ~ '^[A-Z2-7]{58}$'),
  record jsonb NOT NULL CHECK (jsonb_typeof(record) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS starprints_by_wallet ON starprints (wallet_address, created_at);

INSERT INTO cozmc_schema_version (singleton, version) VALUES (TRUE, 9)
  ON CONFLICT (singleton) DO UPDATE SET version = GREATEST(cozmc_schema_version.version, EXCLUDED.version), applied_at = now();
