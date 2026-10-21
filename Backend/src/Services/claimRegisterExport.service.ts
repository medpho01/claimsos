/**
 * The claim register — one row per claim, for the hospital's finance team.
 *
 * This is the sheet a hospital reconciles against its bank statement, so it is
 * built around what they chase rather than what we happen to store: who the
 * patient was, which TPA, what was asked for, what was approved, and whether
 * the money has landed.
 *
 * WHAT IS REAL AND WHAT IS A PLACEHOLDER
 * Several columns have no source yet and export empty on purpose, because a
 * finance team would rather see a blank column they can fill than not know the
 * field exists:
 *   uhid, payment_status, settlement_date, payment_reference  (added in 084)
 * Nothing writes them today. They are columns waiting for a screen.
 *
 * WHY BOTH AMOUNTS AND DATES FOR EACH STAGE
 * "Pre-auth initiated" reads either way — the amount asked for, or the day it
 * went out. A hospital chasing a payment needs both: the amount to reconcile,
 * the date to measure the delay. Reporting one and omitting the other would
 * have made the sheet answer half the question.
 */

import { pool as defaultPool } from '../DB/db.js';
import type { Pool } from 'pg';

export interface ClaimRegisterRow {
  uhid: string | null;
  claim_id: string;
  patient_name: string;
  tpa: string | null;
  processor: string | null;
  claim_type: string | null;
  admission_date: string | null;
  discharge_date: string | null;
  length_of_stay_days: number | null;
  stage: string | null;
  final_status: string;
  preauth_initiated_on: string | null;
  preauth_claimed_amount: string | null;
  preauth_approved_amount: string | null;
  preauth_deduction: string | null;
  settlement_initiated_on: string | null;
  final_claimed_amount: string | null;
  final_approved_amount: string | null;
  final_deduction: string | null;
  payment_status: string | null;
  settlement_date: string | null;
  payment_reference: string | null;
  external_claim_id: string | null;
  external_ccn: string | null;
}

export interface RegisterFilters {
  hospitalId: string;
  /** Inclusive, on admission date. */
  from?: string | null;
  to?: string | null;
  panelId?: string | null;
}

class ClaimRegisterExportService {
  constructor(private readonly pool: Pool = defaultPool as Pool) {}

  async rows(filters: RegisterFilters): Promise<ClaimRegisterRow[]> {
    const params: unknown[] = [filters.hospitalId];
    const where: string[] = ['i.hospital_id = $1'];

    // Filter on ADMISSION date, not created_at. A hospital thinks in terms of
    // when the patient came in; when we happened to create the row is an
    // artefact of when they started using the system.
    if (filters.from) {
      params.push(filters.from);
      where.push(`i.admitted_at >= $${params.length}::date`);
    }
    if (filters.to) {
      params.push(filters.to);
      // End of the chosen day, so a range ending "31 Oct" includes 31 Oct.
      where.push(`i.admitted_at < ($${params.length}::date + INTERVAL '1 day')`);
    }
    if (filters.panelId) {
      params.push(filters.panelId);
      where.push(`i.panel_id = $${params.length}`);
    }

    const { rows } = await this.pool.query(
      `
      WITH preauth AS (
        -- Earliest dispatch per claim. A resubmission does not reset the clock
        -- the hospital is measuring; the first attempt is when the insurer was
        -- first asked.
        SELECT s.ipd_id,
               MIN(s.sent_at)                      AS first_sent_at,
               MIN(s.submitted_via)                AS submitted_via,
               MIN(s.external_claim_id)            AS external_claim_id,
               MIN(s.external_ccn)                 AS external_ccn
          FROM hospital.insurance_submissions s
         WHERE s.sent_at IS NOT NULL
         GROUP BY s.ipd_id
      )
      SELECT
        i.uhid,
        i.id                                        AS claim_id,
        TRIM(COALESCE(i.first_name,'') || ' ' || COALESCE(i.last_name,'')) AS patient_name,
        COALESCE(p.name, p.code)                    AS tpa,
        pa.submitted_via                            AS processor,
        i.claim_filing_route                        AS claim_type,
        i.admitted_at                               AS admission_date,
        i.discharged_at                             AS discharge_date,
        -- Still-admitted patients measure to today, which is what a hospital
        -- means by "length of stay so far".
        CASE
          WHEN i.admitted_at IS NULL THEN NULL
          ELSE GREATEST(0, DATE_PART('day',
                 COALESCE(i.discharged_at, NOW()) - i.admitted_at)::int)
        END                                         AS length_of_stay_days,
        i.stage,
        CASE
          WHEN i.is_active IS FALSE        THEN 'Deactivated'
          WHEN i.discharged_at IS NOT NULL THEN 'Discharged'
          ELSE                                  'Admitted'
        END                                         AS final_status,
        pa.first_sent_at                            AS preauth_initiated_on,
        cf.preauth_claimed_amount,
        cf.preauth_approved_amount,
        CASE WHEN cf.preauth_claimed_amount IS NOT NULL
              AND cf.preauth_approved_amount IS NOT NULL
             THEN cf.preauth_claimed_amount - cf.preauth_approved_amount END
                                                    AS preauth_deduction,
        -- No settlement-submission record exists yet (insurance_submissions
        -- only tracks pre-auth), so this is sourced from the claim's own
        -- closure for now and will be empty for most rows.
        cd.closed_at                                AS settlement_initiated_on,
        cf.final_claimed_amount,
        cf.final_approved_amount,
        CASE WHEN cf.final_claimed_amount IS NOT NULL
              AND cf.final_approved_amount IS NOT NULL
             THEN cf.final_claimed_amount - cf.final_approved_amount END
                                                    AS final_deduction,
        cf.payment_status,
        cf.settlement_date,
        cf.payment_reference,
        pa.external_claim_id,
        pa.external_ccn
      FROM hospital.ipds i
      LEFT JOIN hospital.panels p            ON p.id  = i.panel_id
      LEFT JOIN hospital.claim_financials cf ON cf.claim_id = i.id
      LEFT JOIN hospital.claim_dossiers cd   ON cd.claim_id = i.id
      LEFT JOIN preauth pa                   ON pa.ipd_id  = i.id
      WHERE ${where.join(' AND ')}
      ORDER BY i.admitted_at DESC NULLS LAST
      `,
      params,
    );

    return rows as ClaimRegisterRow[];
  }
}

export default new ClaimRegisterExportService();
export { ClaimRegisterExportService };
