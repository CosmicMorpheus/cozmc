-- Star readings written for a wallet's Cozmlings, kept so each is written once. Additive.
CREATE TABLE IF NOT EXISTS cozmc_star_readings (
  companion_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('birth', 'daily')),
  day text NOT NULL,
  wallet_address text NOT NULL CHECK (wallet_address ~ '^[A-Z2-7]{58}$'),
  title text NOT NULL,
  paragraphs jsonb NOT NULL,
  model text NOT NULL,
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  cost_usd numeric(12, 6) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (companion_id, kind, day)
);
CREATE INDEX IF NOT EXISTS cozmc_star_readings_month ON cozmc_star_readings (created_at);

INSERT INTO cozmc_schema_version (singleton, version) VALUES (TRUE, 8)
  ON CONFLICT (singleton) DO UPDATE SET version = GREATEST(cozmc_schema_version.version, EXCLUDED.version), applied_at = now();
