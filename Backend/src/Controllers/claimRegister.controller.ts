import type { Request, Response } from 'express';
import claimRegisterExportService from '../Services/claimRegisterExport.service.js';
import { logger } from '../Utils/logger.js';

/**
 * GET /api/v1/hospitals/:hospitalId/claim-register
 *   ?from=YYYY-MM-DD&to=YYYY-MM-DD&panel_id=<uuid>
 *
 * Returns the rows; the client builds the workbook. exceljs is already in the
 * webapp bundle, so shipping JSON avoids adding a spreadsheet dependency to
 * the API for a file the browser is about to download anyway.
 */
export const exportClaimRegister = async (req: Request, res: Response) => {
  try {
    const { hospitalId } = req.params;
    if (!hospitalId) {
      return res.status(400).json({ success: false, error: 'hospitalId is required' });
    }

    const { from, to, panel_id } = req.query;

    // Reject a malformed date rather than letting Postgres raise on the cast —
    // the operator gets a usable message instead of a 500.
    const asDate = (v: unknown, label: string): string | null => {
      if (v === undefined || v === null || v === '') return null;
      const s = String(v);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(`${label} must be YYYY-MM-DD`);
      return s;
    };

    const fromDate = asDate(from, 'from');
    const toDate = asDate(to, 'to');

    if (fromDate && toDate && fromDate > toDate) {
      return res.status(400).json({ success: false, error: '`from` is after `to`' });
    }

    const rows = await claimRegisterExportService.rows({
      hospitalId,
      from: fromDate,
      to: toDate,
      panelId: panel_id ? String(panel_id) : null,
    });

    return res.status(200).json({
      message: 'Claim register fetched',
      data: { rows, count: rows.length, from: fromDate, to: toDate },
    });
  } catch (err: any) {
    logger.error({ err }, 'claimRegister: export failed');
    const badInput = /must be YYYY-MM-DD/.test(err?.message ?? '');
    return res.status(badInput ? 400 : 500).json({
      success: false,
      error: badInput ? err.message : 'Failed to build the claim register',
    });
  }
};

export default { exportClaimRegister };
