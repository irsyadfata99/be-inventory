import type { Response } from "express";
import ExcelJS from "exceljs";

export interface SheetSpec<T> {
  name: string;
  columns: { header: string; key: string; width?: number }[];
  rows: T[];
}

/** Buat workbook dengan header tebal, filter otomatis, dan baris header dibekukan */
export function buildWorkbook(sheets: SheetSpec<Record<string, unknown>>[]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Motionegg Inventory";
  wb.created = new Date();

  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name, {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    ws.columns = s.columns.map((c) => ({ ...c, width: c.width ?? 18 }));
    ws.addRows(s.rows);

    const header = ws.getRow(1);
    header.font = { bold: true, color: { argb: "FF1A1A2E" } };
    header.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE8C468" },
    };
    header.alignment = { vertical: "middle" };
    if (s.columns.length) {
      ws.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: s.columns.length },
      };
    }
  }
  return wb;
}

export async function sendWorkbook(
  res: Response,
  wb: ExcelJS.Workbook,
  baseName: string,
) {
  const stamp = new Date().toLocaleDateString("sv-SE", {
    timeZone: "Asia/Jakarta",
  }); // YYYY-MM-DD
  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${baseName}-${stamp}.xlsx"`,
  );
  await wb.xlsx.write(res);
  res.end();
}

/** Format tanggal untuk sel Excel (WIB) */
export function fmtDate(d: Date | null | undefined, withTime = true): string {
  if (!d) return "";
  return d.toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    dateStyle: "medium",
    ...(withTime && { timeStyle: "short" }),
  });
}
