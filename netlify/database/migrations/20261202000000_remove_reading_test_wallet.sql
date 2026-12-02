-- Remove Claude's test data from the live site (Mark's request, Dec 2, 2026): the throwaway wallet used on Nov 30
-- to check star readings on cozmc.us, its test Cozmling "Orbi" and its two readings. No real player is touched:
-- only this one generated test wallet. Its sign-in sessions expire by themselves.
DELETE FROM cozmc_star_readings WHERE wallet_address = 'XUA7ZF4Q5G22KLSK7XCDWW4WC2FJ7BQBDON6XLZDXBAS3UET34SB45KFCM';
DELETE FROM cozmling_account_companions WHERE wallet_address = 'XUA7ZF4Q5G22KLSK7XCDWW4WC2FJ7BQBDON6XLZDXBAS3UET34SB45KFCM';

-- the schema itself is unchanged (version 8)
INSERT INTO cozmc_schema_version (singleton, version) VALUES (TRUE, 8)
  ON CONFLICT (singleton) DO UPDATE SET version = GREATEST(cozmc_schema_version.version, EXCLUDED.version), applied_at = now();
