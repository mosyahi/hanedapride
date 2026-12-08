import * as XLSX from "xlsx";
import type { ParsedExcelPO, PurchaseOrder } from "./types";

export interface ExcelParseReport {
  filesProcessed: number;
  rowsScanned: number;
  outstandingPOs: ParsedExcelPO[];
  skippedCompletedRows: number;
  warnings: string[];
}

function normalizeHeader(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getTodayYMD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseExcelDateToYMD(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;

  if (typeof raw === "number") {
    // 0 or negative in Excel serial date renders as "0-Jan" -> treat as empty
    if (raw <= 1) return null;
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (!parsed || !parsed.y || parsed.y < 2000) return null;
    const mm = String(parsed.m).padStart(2, "0");
    const dd = String(parsed.d).padStart(2, "0");
    return `${parsed.y}-${mm}-${dd}`;
  }

  const str = String(raw).trim();
  if (!str || /^0[-/\s]?jan/i.test(str) || str === "0" || str === "-") {
    return null;
  }

  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(
      2,
      "0"
    )}`;
  }

  const dmySlash = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dmySlash) {
    const year =
      dmySlash[3].length === 2 ? `20${dmySlash[3]}` : dmySlash[3];
    return `${year}-${dmySlash[2].padStart(2, "0")}-${dmySlash[1].padStart(
      2,
      "0"
    )}`;
  }

  const months: Record<string, string> = {
    jan: "01",
    feb: "02",
    mar: "03",
    apr: "04",
    may: "05",
    mei: "05",
    jun: "06",
    jul: "07",
    aug: "08",
    agu: "08",
    sep: "09",
    oct: "10",
    okt: "10",
    nov: "11",
    dec: "12",
    des: "12",
  };

  const dMon = str.match(/^(\d{1,2})[-\s]([a-z]{3,})(?:[-\s](\d{2,4}))?$/i);
  if (dMon) {
    const dayNum = Number(dMon[1]);
    if (dayNum <= 0) return null;
    const monKey = dMon[2].slice(0, 3).toLowerCase();
    const mm = months[monKey];
    if (!mm) return null;
    const yearRaw = dMon[3];
    const year = yearRaw
      ? yearRaw.length === 2
        ? `20${yearRaw}`
        : yearRaw
      : String(new Date().getFullYear());
    return `${year}-${mm}-${String(dayNum).padStart(2, "0")}`;
  }

  return null;
}

function parseNumber(raw: unknown): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
  const cleaned = String(raw ?? "")
    .replace(/,/g, "")
    .trim();
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function isValidPONumber(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const upper = s.toUpperCase();
  if (
    upper === "0" ||
    upper === "-" ||
    upper === "ORDER" ||
    upper === "PO" ||
    upper.startsWith("STOCK") ||
    upper.startsWith("INCLUDE") ||
    upper.startsWith("CANCEL")
  ) {
    return null;
  }
  if (s.length < 4) return null;
  return s;
}

function extractHeaderMeta(rows: unknown[][], fileName: string): string {
  let customer = "";
  let projectNo = "";
  let projectName = "";

  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const row = rows[r] || [];
    for (let c = 0; c < Math.min(row.length, 8); c++) {
      const label = normalizeHeader(row[c]);
      const nextVal = String(row[c + 1] ?? row[c + 2] ?? "").trim();
      if (!nextVal) continue;

      if (label === "customer" && !customer) customer = nextVal;
      if ((label === "project no." || label === "project no") && !projectNo) {
        projectNo = nextVal;
      }
      if (label === "project name" && !projectName) projectName = nextVal;
    }
  }

  const parts = [projectNo, projectName].filter(Boolean).join(" - ");
  if (parts && customer) return `${parts} (${customer})`;
  if (parts) return parts;
  if (customer) return customer;
  return fileName.replace(/\.(xlsx|xls|csv)$/i, "");
}

export async function parsePurchaseExcelFiles(
  files: File[],
  existingPOs: PurchaseOrder[]
): Promise<ExcelParseReport> {
  // Build lookup of known supplier contacts from existing POs
  const supplierContactMap = new Map<
    string,
    { email: string; phone: string }
  >();
  for (const po of existingPOs) {
    const key = po.supplier_name.trim().toLowerCase();
    if (!supplierContactMap.has(key) && po.supplier_email) {
      supplierContactMap.set(key, {
        email: po.supplier_email,
        phone: po.supplier_phone || "",
      });
    }
  }

  const grouped = new Map<
    string,
    {
      po_number: string;
      supplier_name: string;
      project_info: string;
      parts: string[];
      eta_date: string | null;
      total_outstanding_qty: number;
      source_file: string;
    }
  >();

  let rowsScanned = 0;
  let skippedCompletedRows = 0;
  const warnings: string[] = [];
  const today = getTodayYMD();

  for (const file of files) {
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });

      const sheetName =
        workbook.SheetNames.find((name) =>
          name.toLowerCase().includes("purchase part")
        ) || workbook.SheetNames[0];

      if (!sheetName) {
        warnings.push(`${file.name}: tidak memiliki sheet.`);
        continue;
      }

      const sheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: "",
        raw: true,
      });

      const projectInfo = extractHeaderMeta(rows, file.name);

      // Find table header row dynamically
      let headerIdx = -1;
      let colMap = {
        po: -1,
        status: -1,
        supplier: -1,
        maker: -1,
        partName: -1,
        partNumber: -1,
        qty: -1,
        outstanding: -1,
        eta: -1,
      };

      for (let r = 0; r < Math.min(rows.length, 35); r++) {
        const row = rows[r] || [];
        const normalized = row.map(normalizeHeader);
        const hasOutstanding = normalized.some((h) =>
          h.includes("outstanding")
        );
        const hasPart = normalized.some(
          (h) => h.includes("part name") || h.includes("part number")
        );
        if (hasOutstanding && hasPart) {
          headerIdx = r;
          normalized.forEach((h, idx) => {
            if (
              colMap.po === -1 &&
              (h.includes("p.o. no") ||
                h.includes("po no") ||
                h.includes("no po") ||
                h.includes("po number"))
            ) {
              colMap.po = idx;
            }
            if (colMap.status === -1 && h === "status") colMap.status = idx;
            if (colMap.supplier === -1 && h.includes("supplier")) {
              colMap.supplier = idx;
            }
            if (colMap.maker === -1 && h.includes("maker")) {
              colMap.maker = idx;
            }
            if (colMap.partName === -1 && h.includes("part name")) {
              colMap.partName = idx;
            }
            if (colMap.partNumber === -1 && h.includes("part number")) {
              colMap.partNumber = idx;
            }
            if (colMap.qty === -1 && h === "qty") colMap.qty = idx;
            if (colMap.outstanding === -1 && h.includes("outstanding")) {
              colMap.outstanding = idx;
            }
            if (
              colMap.eta === -1 &&
              (h.includes("est. eta") || h.includes("est eta") || h === "eta")
            ) {
              colMap.eta = idx;
            }
          });
          break;
        }
      }

      if (headerIdx === -1) {
        warnings.push(
          `${file.name}: kolom tabel (Part Name & Outstanding) tidak ditemukan.`
        );
        continue;
      }

      for (let r = headerIdx + 1; r < rows.length; r++) {
        const row = rows[r] || [];
        const partName =
          colMap.partName >= 0 ? String(row[colMap.partName] ?? "").trim() : "";
        const partNumber =
          colMap.partNumber >= 0
            ? String(row[colMap.partNumber] ?? "").trim()
            : "";

        if (!partName && !partNumber) continue;
        rowsScanned += 1;

        const outstandingQty =
          colMap.outstanding >= 0 ? parseNumber(row[colMap.outstanding]) : 0;

        if (outstandingQty <= 0) {
          skippedCompletedRows += 1;
          continue;
        }

        // Try P.O. No. column first, then fallback to Status column (for Incoming format)
        const poFromPOCol =
          colMap.po >= 0 ? isValidPONumber(row[colMap.po]) : null;
        const poFromStatus =
          colMap.status >= 0 ? isValidPONumber(row[colMap.status]) : null;
        const poNumber = poFromPOCol || poFromStatus;

        if (!poNumber) {
          // Item outstanding but has no PO yet -> skip from PO tracker
          continue;
        }

        const supplierRaw =
          (colMap.supplier >= 0
            ? String(row[colMap.supplier] ?? "").trim()
            : "") ||
          (colMap.maker >= 0 ? String(row[colMap.maker] ?? "").trim() : "") ||
          "Supplier Belum Diisi";

        const etaParsed =
          colMap.eta >= 0 ? parseExcelDateToYMD(row[colMap.eta]) : null;

        const partLabel = `${partName || partNumber} (Out: ${outstandingQty})`;
        const key = poNumber.toUpperCase();
        const existingGroup = grouped.get(key);

        if (existingGroup) {
          if (existingGroup.parts.length < 15) {
            existingGroup.parts.push(partLabel);
          }
          existingGroup.total_outstanding_qty += outstandingQty;
          if (!existingGroup.eta_date && etaParsed) {
            existingGroup.eta_date = etaParsed;
          }
        } else {
          grouped.set(key, {
            po_number: poNumber,
            supplier_name: supplierRaw,
            project_info: projectInfo,
            parts: [partLabel],
            eta_date: etaParsed,
            total_outstanding_qty: outstandingQty,
            source_file: file.name,
          });
        }
      }
    } catch {
      warnings.push(`${file.name}: gagal membaca file Excel.`);
    }
  }

  const outstandingPOs: ParsedExcelPO[] = Array.from(grouped.values()).map(
    (g) => {
      const known = supplierContactMap.get(g.supplier_name.toLowerCase());
      return {
        po_number: g.po_number,
        supplier_name: g.supplier_name,
        supplier_email: known?.email || "",
        supplier_phone: known?.phone || "",
        project_info: g.project_info,
        item_summary: g.parts.join(", "),
        eta_date: g.eta_date || today,
        part_count: g.parts.length,
        total_outstanding_qty: g.total_outstanding_qty,
        source_file: g.source_file,
      };
    }
  );

  return {
    filesProcessed: files.length,
    rowsScanned,
    outstandingPOs,
    skippedCompletedRows,
    warnings,
  };
}
