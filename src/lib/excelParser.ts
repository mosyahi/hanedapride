import * as XLSX from "xlsx";
import type { ParsedExcelPO, POItemDetail, PurchaseOrder } from "./types";

export interface ExcelParseReport {
  filesProcessed: number;
  rowsScanned: number;
  outstandingPOs: ParsedExcelPO[];
  skippedCompletedRows: number;
  skippedExcludedRows: number;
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
    // 0 or 1 in Excel serial date renders as "0-Jan" / 1899-12-31 -> treat as empty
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
    const yearNum = Number(isoMatch[1]);
    if (yearNum < 2000) return null;
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(
      2,
      "0"
    )}`;
  }

  const dmySlash = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dmySlash) {
    const year =
      dmySlash[3].length === 2 ? `20${dmySlash[3]}` : dmySlash[3];
    if (Number(year) < 2000) return null;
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
    if (Number(year) < 2000) return null;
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

function isExcludedStatus(raw: unknown): boolean {
  const s = normalizeHeader(raw);
  if (!s) return false;
  return (
    s === "cancel" ||
    s.startsWith("cancel") ||
    s === "hold" ||
    s.startsWith("hold") ||
    s.startsWith("stock") ||
    s === "include"
  );
}

function isValidPONumber(raw: unknown): string | null {
  const s = String(raw ?? "")
    .trim()
    .replace(/^'+/, "");
  if (!s) return null;
  const upper = s.toUpperCase();
  if (
    upper === "0" ||
    upper === "-" ||
    upper === "ORDER" ||
    upper === "PO" ||
    upper === "HOLD" ||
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
      items: POItemDetail[];
      eta_date: string | null;
      process_date: string | null;
      total_amount: number;
      mat_numbers: string[];
      total_outstanding_qty: number;
      source_file: string;
    }
  >();

  let rowsScanned = 0;
  let skippedCompletedRows = 0;
  let skippedExcludedRows = 0;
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
      const colMap = {
        po: -1,
        status: -1,
        supplier: -1,
        maker: -1,
        partName: -1,
        partNumber: -1,
        qty: -1,
        unit: -1,
        price: -1,
        amount: -1,
        outstanding: -1,
        eta: -1,
        processDate: -1,
        matNo: -1,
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
                h.includes("po. no") ||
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
            if (
              colMap.unit === -1 &&
              (h === "unit" || h === "satuan" || h === "uom")
            ) {
              colMap.unit = idx;
            }
            if (
              colMap.price === -1 &&
              (h === "price" || h.includes("unit price") || h.includes("harga"))
            ) {
              colMap.price = idx;
            }
            if (
              colMap.amount === -1 &&
              (h === "amount" || h.includes("total amount"))
            ) {
              colMap.amount = idx;
            }
            if (colMap.outstanding === -1 && h.includes("outstanding")) {
              colMap.outstanding = idx;
            }
            if (
              colMap.eta === -1 &&
              (h.includes("est. eta") ||
                h.includes("est eta") ||
                h === "eta" ||
                h.includes("lead time"))
            ) {
              colMap.eta = idx;
            }
            if (
              colMap.processDate === -1 &&
              (h.includes("process date") ||
                h.includes("proses date") ||
                h.includes("po date"))
            ) {
              colMap.processDate = idx;
            }
            if (
              colMap.matNo === -1 &&
              (h.includes("mat no") || h.includes("mat. no"))
            ) {
              colMap.matNo = idx;
            }
          });

          // In Work Order sheets, Unit (PCS/SET/LOT) is often an unlabeled column right after Qty
          if (
            colMap.unit === -1 &&
            colMap.qty >= 0 &&
            normalized[colMap.qty + 1] === ""
          ) {
            colMap.unit = colMap.qty + 1;
          }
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

        // Stop if we reach the RETURN section at the bottom of a Work Order sheet
        const firstCell = normalizeHeader(row[0]);
        if (firstCell === "return" || firstCell === "retur") {
          break;
        }

        const partName =
          colMap.partName >= 0 ? String(row[colMap.partName] ?? "").trim() : "";
        const partNumber =
          colMap.partNumber >= 0
            ? String(row[colMap.partNumber] ?? "").trim()
            : "";

        // Skip empty rows and repeated sub-table headers (e.g. NO CHARGE header)
        if (!partName && !partNumber) continue;
        if (
          normalizeHeader(partName) === "part name" ||
          normalizeHeader(partNumber).startsWith("part number")
        ) {
          continue;
        }

        rowsScanned += 1;

        const outstandingQty =
          colMap.outstanding >= 0 ? parseNumber(row[colMap.outstanding]) : 0;

        if (outstandingQty <= 0) {
          skippedCompletedRows += 1;
          continue;
        }

        // Skip HOLD / CANCEL / STOCK / INCLUDE statuses even if Outstanding > 0
        if (colMap.status >= 0 && isExcludedStatus(row[colMap.status])) {
          skippedExcludedRows += 1;
          continue;
        }

        // Try P.O. No. / PO Number column first, then fallback to Status column
        const poFromPOCol =
          colMap.po >= 0 ? isValidPONumber(row[colMap.po]) : null;
        const poFromStatus =
          colMap.status >= 0 ? isValidPONumber(row[colMap.status]) : null;
        const poNumber = poFromPOCol || poFromStatus;

        if (!poNumber) {
          // Item outstanding but has no PO number yet (e.g. ORDER / -)
          skippedExcludedRows += 1;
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
        const processDateParsed =
          colMap.processDate >= 0
            ? parseExcelDateToYMD(row[colMap.processDate])
            : null;

        const qtyOrdered =
          colMap.qty >= 0 ? parseNumber(row[colMap.qty]) : 0;
        const unitRaw =
          colMap.unit >= 0
            ? String(row[colMap.unit] ?? "").trim().toUpperCase()
            : "";
        const unit = unitRaw && unitRaw.length <= 8 && !/^\d+$/.test(unitRaw)
          ? unitRaw
          : "";
        const matNo =
          colMap.matNo >= 0 ? String(row[colMap.matNo] ?? "").trim() : "";

        const priceVal = colMap.price >= 0 ? parseNumber(row[colMap.price]) : 0;
        const amountVal =
          colMap.amount >= 0 ? parseNumber(row[colMap.amount]) : 0;
        const rowOutstandingAmount =
          priceVal > 0
            ? Math.round(priceVal * outstandingQty)
            : amountVal > 0 && qtyOrdered > 0
            ? Math.round((amountVal / qtyOrdered) * outstandingQty)
            : Math.round(amountVal);

        // Combine Part Number + Part Name cleanly without duplicating identical text
        const partTitle =
          partNumber &&
          partName &&
          partNumber.toLowerCase() !== partName.toLowerCase()
            ? `${partNumber} — ${partName}`
            : partName || partNumber;

        const qtyText =
          qtyOrdered > 0 && qtyOrdered !== outstandingQty
            ? `${outstandingQty}/${qtyOrdered}${unit ? ` ${unit}` : ""}`
            : `${outstandingQty}${unit ? ` ${unit}` : ""}`;

        const partLabel = `${partTitle} (${qtyText})`;
        const makerVal =
          colMap.maker >= 0 ? String(row[colMap.maker] ?? "").trim() : "";
        const statusVal =
          colMap.status >= 0 ? String(row[colMap.status] ?? "").trim() : "";

        const itemDetail: POItemDetail = {
          part_number: partNumber,
          part_name: partName || partNumber,
          maker: makerVal || undefined,
          qty: qtyOrdered || outstandingQty,
          unit: unit || undefined,
          outstanding: outstandingQty,
          price: priceVal > 0 ? Math.round(priceVal) : undefined,
          amount: rowOutstandingAmount > 0 ? rowOutstandingAmount : undefined,
          mat_no: matNo || undefined,
          status: statusVal || undefined,
        };

        const key = poNumber.toUpperCase();
        const existingGroup = grouped.get(key);

        if (existingGroup) {
          if (existingGroup.parts.length < 15) {
            existingGroup.parts.push(partLabel);
          }
          existingGroup.items.push(itemDetail);
          existingGroup.total_outstanding_qty += outstandingQty;
          existingGroup.total_amount += rowOutstandingAmount;
          if (matNo && !existingGroup.mat_numbers.includes(matNo)) {
            existingGroup.mat_numbers.push(matNo);
          }
          if (!existingGroup.eta_date && etaParsed) {
            existingGroup.eta_date = etaParsed;
          }
          if (!existingGroup.process_date && processDateParsed) {
            existingGroup.process_date = processDateParsed;
          }
        } else {
          grouped.set(key, {
            po_number: poNumber,
            supplier_name: supplierRaw,
            project_info: projectInfo,
            parts: [partLabel],
            items: [itemDetail],
            eta_date: etaParsed,
            process_date: processDateParsed,
            total_amount: rowOutstandingAmount,
            mat_numbers: matNo ? [matNo] : [],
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
        eta_from_excel: Boolean(g.eta_date),
        process_date: g.process_date,
        total_amount: g.total_amount,
        mat_numbers: g.mat_numbers,
        items: g.items,
        part_count: g.items.length,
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
    skippedExcludedRows,
    warnings,
  };
}
