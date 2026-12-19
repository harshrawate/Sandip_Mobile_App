import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import type { Invoice } from "../api/types";

export interface PdfShop {
  name: string;
  address: string;
  phone: string;
  gstin: string;
}

/** 2 decimals with Indian digit grouping (1,23,456.78), no symbol: same as backend pdf.py `fmt_inr`. */
export function fmtInr(value: string | number): string {
  const [whole, frac] = Number(value).toFixed(2).replace("-", "").split(".");
  const neg = Number(value) < 0 ? "-" : "";
  if (whole.length <= 3) return `${neg}${whole}.${frac}`;
  let head = whole.slice(0, -3);
  const parts: string[] = [];
  while (head.length > 2) {
    parts.unshift(head.slice(-2));
    head = head.slice(0, -2);
  }
  if (head) parts.unshift(head);
  return `${neg}${[...parts, whole.slice(-3)].join(",")}.${frac}`;
}

/** Standard PDF fonts only cover Latin-1; anything else becomes "?" and control characters a space. */
const safe = (t: string): string =>
  Array.from(t ?? "")
    .map((c) => {
      const n = c.charCodeAt(0);
      return n < 32 || n === 127 ? " " : n > 255 || c.length > 1 ? "?" : c;
    })
    .join("");
const esc = (t: string): string => safe(t).replace(/[\\()]/g, (c) => `\\${c}`);

const pad = (t: string, w: number): string => (t.length > w ? `${t.slice(0, w - 1)}.` : t.padEnd(w));
const padL = (t: string, w: number): string => t.padStart(w);

/** The text lines of the invoice (monospaced layout), in print order. */
export function invoiceLines(inv: Invoice, shop: PdfShop): string[] {
  const out: string[] = [];
  out.push(shop.name || "Shop", shop.address, shop.phone ? `Phone: ${shop.phone}` : "");
  if (shop.gstin) out.push(`GSTIN: ${shop.gstin}`);
  out.push("");
  out.push(shop.gstin ? "TAX INVOICE" : "INVOICE");
  if (inv.status === "cancelled") out.push("*** CANCELLED ***");
  const [y, m, d] = inv.date.split("-");
  out.push(`No: ${inv.number}`, `Date: ${d}-${m}-${y}`, "");
  out.push("Bill to", inv.customer_name, `Phone: ${inv.customer_phone}`);
  if (inv.customer_address) out.push(inv.customer_address);
  out.push("");
  out.push(`${pad("Description", 34)}${padL("Qty", 7)}${padL("Rate", 13)}${padL("Tax %", 8)}${padL("Amount", 14)}`);
  for (const it of [...inv.items].sort((a, b) => a.position - b.position)) {
    out.push(
      `${pad(it.description, 34)}${padL(String(it.quantity), 7)}${padL(fmtInr(it.unit_price), 13)}${padL(String(Number(it.tax_rate)), 8)}${padL(fmtInr(it.line_subtotal), 14)}`,
    );
  }
  out.push("");
  const row = (label: string, value: string) => out.push(`${padL(label, 40)}${padL(value, 16)}`);
  row("Subtotal", `Rs. ${fmtInr(inv.subtotal)}`);
  if (Number(inv.tax_total) > 0) row("Tax (GST)", `Rs. ${fmtInr(inv.tax_total)}`);
  if (Number(inv.discount) > 0) row("Discount (after tax)", `- Rs. ${fmtInr(inv.discount)}`);
  row("Total", `Rs. ${fmtInr(inv.total)}`);
  row("Paid", `Rs. ${fmtInr(inv.amount_paid)}`);
  row("Balance due", `Rs. ${fmtInr(Math.max(0, Number(inv.total) - Number(inv.amount_paid)))}`);
  out.push("", "Thank you for your purchase.");
  return out;
}

const LINES_PER_PAGE = 52;

/** A small but valid PDF (Helvetica text only, no compression) with the invoice laid out in monospace. */
export function buildInvoicePdf(inv: Invoice, shop: PdfShop): Uint8Array {
  const lines = invoiceLines(inv, shop);
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += LINES_PER_PAGE) pages.push(lines.slice(i, i + LINES_PER_PAGE));
  if (!pages.length) pages.push([""]);

  // Objects: 1 catalog, 2 pages, 3 font, then (page, content) pairs.
  const objs: string[] = [];
  const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ");
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`;
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>";
  pages.forEach((pg, i) => {
    const stream = `BT /F1 9 Tf 12 TL 40 800 Td ${pg.map((l) => `(${esc(l)}) Tj T*`).join(" ")} ET`;
    objs[4 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`;
    objs[5 + i * 2] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let n = 1; n < objs.length; n++) {
    offsets[n] = body.length;
    body += `${n} 0 obj\n${objs[n]}\nendobj\n`;
  }
  const xref = body.length;
  body += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let n = 1; n < objs.length; n++) body += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  const bytes = new Uint8Array(body.length);
  for (let i = 0; i < body.length; i++) bytes[i] = body.charCodeAt(i) & 0xff;
  return bytes;
}

/** Local URI for PDF bytes: a blob URL on web, a cache file on a device (what `download()` returns). */
export function pdfUri(bytes: Uint8Array, filename: string): string {
  if (Platform.OS === "web") return URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  file.write(bytes);
  return file.uri;
}
