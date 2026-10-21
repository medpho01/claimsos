/**
 * Claim register export.
 *
 * The sheet a hospital's finance team reconciles against their bank statement,
 * so it is built around what they chase: who the patient was, which TPA, what
 * was asked for, what came back, and whether the money has landed.
 *
 * The workbook is assembled in the browser. exceljs is already in this bundle,
 * so shipping JSON from the API and formatting here avoids adding a
 * spreadsheet dependency to the backend for a file the browser downloads
 * anyway — and it keeps column formatting (currency, dates, widths) next to
 * the people who will ask for it to change.
 *
 * FOUR COLUMNS ARE DELIBERATELY EMPTY.
 * UHID, Payment Status, Settlement Date and Payment Reference have storage
 * (migration 084) but nothing writes them yet. They export blank on purpose: a
 * finance team would rather see a column they can fill than not know the field
 * exists. The sheet says so in a note rather than leaving people guessing.
 */

import React, { useState, useRef, useEffect } from 'react';
import ExcelJS from 'exceljs';
import { Download, Loader2, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import apiService from '@/services/api';

type RangeKey = 'this_month' | 'last_month' | 'last_3_months' | 'all' | 'custom';

const RANGE_LABELS: Record<RangeKey, string> = {
  this_month: 'This month',
  last_month: 'Last month',
  last_3_months: 'Last 3 months',
  all: 'All time',
  custom: 'Custom range',
};

const iso = (d: Date) => {
  // Local calendar date, not UTC. toISOString() on an IST midnight lands on
  // the previous day, which would silently shift every month boundary.
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

function resolveRange(key: RangeKey): { from: string | null; to: string | null } {
  const now = new Date();
  switch (key) {
    case 'this_month':
      return {
        from: iso(new Date(now.getFullYear(), now.getMonth(), 1)),
        to: iso(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
      };
    case 'last_month':
      return {
        from: iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
        to: iso(new Date(now.getFullYear(), now.getMonth(), 0)),
      };
    case 'last_3_months':
      return {
        from: iso(new Date(now.getFullYear(), now.getMonth() - 2, 1)),
        to: iso(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
      };
    default:
      return { from: null, to: null };
  }
}

interface Column {
  header: string;
  key: string;
  width: number;
  /** 'money' and 'date' get Excel number formats so the sheet is sortable and
   *  sum-able rather than a wall of text. */
  kind?: 'money' | 'date' | 'number';
  note?: string;
}

const COLUMNS: Column[] = [
  { header: 'UHID', key: 'uhid', width: 14, note: 'Not captured yet' },
  { header: 'Patient Name', key: 'patient_name', width: 24 },
  { header: 'TPA / Panel', key: 'tpa', width: 18 },
  { header: 'Processor', key: 'processor', width: 12 },
  { header: 'Claim Type', key: 'claim_type', width: 18 },
  { header: 'Date of Admission', key: 'admission_date', width: 18, kind: 'date' },
  { header: 'Date of Discharge', key: 'discharge_date', width: 18, kind: 'date' },
  { header: 'Length of Stay (days)', key: 'length_of_stay_days', width: 18, kind: 'number' },
  { header: 'Stage', key: 'stage', width: 20 },
  { header: 'Final Status', key: 'final_status', width: 14 },
  { header: 'Pre-auth Initiated On', key: 'preauth_initiated_on', width: 20, kind: 'date' },
  { header: 'Pre-auth Claimed (₹)', key: 'preauth_claimed_amount', width: 18, kind: 'money' },
  { header: 'Pre-auth Approved (₹)', key: 'preauth_approved_amount', width: 18, kind: 'money' },
  { header: 'Pre-auth Deduction (₹)', key: 'preauth_deduction', width: 18, kind: 'money' },
  { header: 'Settlement Initiated On', key: 'settlement_initiated_on', width: 20, kind: 'date' },
  { header: 'Settlement Claimed (₹)', key: 'final_claimed_amount', width: 18, kind: 'money' },
  { header: 'Settlement Approved (₹)', key: 'final_approved_amount', width: 18, kind: 'money' },
  { header: 'Settlement Deduction (₹)', key: 'final_deduction', width: 18, kind: 'money' },
  { header: 'Payment Status', key: 'payment_status', width: 16, note: 'Not captured yet' },
  { header: 'Settlement Date', key: 'settlement_date', width: 16, kind: 'date', note: 'Not captured yet' },
  { header: 'Payment Reference / UTR', key: 'payment_reference', width: 22, note: 'Not captured yet' },
  { header: 'Insurer Claim ID', key: 'external_claim_id', width: 20 },
  { header: 'CCN', key: 'external_ccn', width: 18 },
  { header: 'ClaimOS ID', key: 'claim_id', width: 38 },
];

interface Props {
  hospitalId?: string;
  hospitalName?: string;
}

export const ExportRegisterButton: React.FC<Props> = ({ hospitalId, hospitalName }) => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [range, setRange] = useState<RangeKey>('this_month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onAway = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onAway);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onAway);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const download = async () => {
    if (!hospitalId) return;

    let from: string | null;
    let to: string | null;
    if (range === 'custom') {
      if (!customFrom || !customTo) {
        toast.error('Pick both a start and an end date');
        return;
      }
      if (customFrom > customTo) {
        toast.error('Start date is after the end date');
        return;
      }
      from = customFrom;
      to = customTo;
    } else {
      ({ from, to } = resolveRange(range));
    }

    setBusy(true);
    try {
      const res = await apiService.getClaimRegister(hospitalId, { from, to });
      const rows: any[] = res?.data?.data?.rows ?? [];

      if (rows.length === 0) {
        toast.error('No claims admitted in that period');
        setBusy(false);
        return;
      }

      const wb = new ExcelJS.Workbook();
      wb.creator = 'ClaimOS';
      wb.created = new Date();
      const ws = wb.addWorksheet('Claim Register', {
        // Freeze the header so a finance team scrolling 200 rows keeps its
        // bearings.
        views: [{ state: 'frozen', ySplit: 1 }],
      });

      ws.columns = COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }));

      const header = ws.getRow(1);
      header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      header.alignment = { vertical: 'middle' };
      header.height = 22;

      for (const r of rows) {
        ws.addRow(
          COLUMNS.reduce<Record<string, unknown>>((acc, c) => {
            const v = r[c.key];
            if (v === null || v === undefined || v === '') acc[c.key] = null;
            else if (c.kind === 'date') acc[c.key] = new Date(v);
            else if (c.kind === 'money' || c.kind === 'number') acc[c.key] = Number(v);
            else acc[c.key] = v;
            return acc;
          }, {}),
        );
      }

      COLUMNS.forEach((c, i) => {
        if (!c.kind) return;
        const col = ws.getColumn(i + 1);
        if (c.kind === 'date') col.numFmt = 'dd-mmm-yyyy';
        // Indian digit grouping, so 12,34,567 rather than 1,234,567.
        if (c.kind === 'money') col.numFmt = '##,##,##0.00';
      });

      // A note explaining the blank columns, so nobody reports them as a bug.
      const placeholders = COLUMNS.filter((c) => c.note).map((c) => c.header);
      const note = ws.addRow([]);
      note.getCell(1).value =
        `These columns have no source yet and are intentionally blank: ${placeholders.join(', ')}.`;
      note.getCell(1).font = { italic: true, color: { argb: 'FF64748B' }, size: 10 };
      ws.addRow([]).getCell(1).value =
        `${rows.length} claim(s) · admitted ${from ?? 'any time'} to ${to ?? 'today'} · exported ${new Date().toLocaleString('en-IN')}`;

      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNS.length } };

      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const slug = (hospitalName ?? 'hospital').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
      a.download = `claim-register-${slug}-${from ?? 'all'}-to-${to ?? iso(new Date())}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success(`Exported ${rows.length} claim${rows.length === 1 ? '' : 's'}`);
      setOpen(false);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Export failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative" ref={boxRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        disabled={!hospitalId}
        className="h-9 px-3 border border-slate-200 dark:border-slate-700 rounded-md text-sm
                   text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800
                   inline-flex items-center gap-2 disabled:opacity-50"
      >
        <Download className="h-3.5 w-3.5" />
        Export
        <ChevronDown className="h-3 w-3 opacity-60" />
      </button>

      {open && (
        <div
          className="absolute right-0 z-30 mt-2 w-72 rounded-lg border border-slate-200 bg-white p-3
                     shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Claim register
          </p>

          <div className="space-y-1">
            {(Object.keys(RANGE_LABELS) as RangeKey[]).map((k) => (
              <label
                key={k}
                className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm
                           text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <input
                  type="radio"
                  name="register-range"
                  checked={range === k}
                  onChange={() => setRange(k)}
                  className="accent-brand-600"
                />
                {RANGE_LABELS[k]}
              </label>
            ))}
          </div>

          {range === 'custom' && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="text-[11px] text-slate-500 dark:text-slate-400">
                From
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="mt-1 h-8 w-full rounded border border-slate-200 bg-white px-2 text-sm
                             text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <label className="text-[11px] text-slate-500 dark:text-slate-400">
                To
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="mt-1 h-8 w-full rounded border border-slate-200 bg-white px-2 text-sm
                             text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
            </div>
          )}

          <button
            onClick={download}
            disabled={busy}
            className="mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md
                       bg-brand-600 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            {busy ? 'Building…' : 'Download Excel'}
          </button>

          <p className="mt-2 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
            Filtered by date of admission. Payment columns are placeholders until
            settlement capture ships.
          </p>
        </div>
      )}
    </div>
  );
};

export default ExportRegisterButton;
