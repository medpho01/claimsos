-- ==========================================================================
-- 084 — storage for the fields the hospital claim register needs
-- ==========================================================================
-- The Patients screen is getting an Excel export that hospitals will use as
-- their claim register — the sheet a finance team reconciles against the bank.
-- Four of the columns it needs have nowhere to live today.
--
-- WHY uhid IS NOT beneficiary_id
-- ------------------------------------------------------------------------
-- `ipds.beneficiary_id` already exists and is 100% NULL, but it is not the
-- same thing. A beneficiary id is the SCHEME's number for the patient — the
-- Ayushman card, the policy member id. A UHID is the HOSPITAL's own patient
-- number, the one printed on their file and the one their finance team
-- reconciles by. A hospital asked for the latter.
--
-- WHY THE PAYMENT FIELDS SIT ON claim_financials
-- ------------------------------------------------------------------------
-- That table already holds the four amounts this export reports
-- (preauth/final × claimed/approved). Money received belongs beside money
-- claimed, not on the admission record.
--
-- These are DELIBERATELY unconstrained and nullable. Nothing writes them yet
-- — the export surfaces them as empty columns a hospital can fill in, and a
-- later screen can capture them properly. A CHECK constraint on a vocabulary
-- nobody has agreed on would be a guess that costs a migration to undo.
-- ==========================================================================

ALTER TABLE hospital.ipds
  ADD COLUMN IF NOT EXISTS uhid VARCHAR(64);

COMMENT ON COLUMN hospital.ipds.uhid IS
  'The hospital''s own patient identifier (UHID/MRN), as printed on their file. '
  'Distinct from beneficiary_id, which is the scheme''s number for the patient.';

ALTER TABLE hospital.claim_financials
  ADD COLUMN IF NOT EXISTS payment_status VARCHAR(32);

COMMENT ON COLUMN hospital.claim_financials.payment_status IS
  'Where the money is: e.g. pending / part_paid / paid / rejected. Deliberately '
  'unconstrained — the vocabulary is not settled, and a CHECK on a guess costs '
  'a migration to undo.';

ALTER TABLE hospital.claim_financials
  ADD COLUMN IF NOT EXISTS settlement_date DATE;

COMMENT ON COLUMN hospital.claim_financials.settlement_date IS
  'Date the hospital actually received payment. NOT the date the insurer '
  'approved — the gap between those two is what a finance team chases.';

ALTER TABLE hospital.claim_financials
  ADD COLUMN IF NOT EXISTS payment_reference VARCHAR(128);

COMMENT ON COLUMN hospital.claim_financials.payment_reference IS
  'UTR / NEFT reference from the bank credit. What makes a settlement '
  'reconcilable against a statement.';

-- The export filters on admission date within one hospital, which is exactly
-- this index. Without it every export sequentially scans ipds.
CREATE INDEX IF NOT EXISTS idx_ipds_hospital_admitted
  ON hospital.ipds (hospital_id, admitted_at DESC);

-- ── Guard ─────────────────────────────────────────────────────────────────
DO $$
DECLARE
  missing TEXT;
BEGIN
  SELECT string_agg(x.t || '.' || x.c, ', ') INTO missing
    FROM (VALUES
      ('ipds', 'uhid'),
      ('claim_financials', 'payment_status'),
      ('claim_financials', 'settlement_date'),
      ('claim_financials', 'payment_reference')
    ) AS x(t, c)
   WHERE NOT EXISTS (
     SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'hospital' AND table_name = x.t AND column_name = x.c
   );

  IF missing IS NOT NULL THEN
    RAISE EXCEPTION '084: column(s) not created: %', missing;
  END IF;

  RAISE NOTICE '084 claim export placeholders: uhid + payment_status/settlement_date/payment_reference ready';
END $$;
