// Ticket de cierre de caja (19/12/2026). Las filas se arman UNA vez y sirven para las dos cosas:
// lo que se ve en pantalla (CloseReportModal) y lo que sale por la impresora.
import { formatAccountAmount } from "../market.account";
import type { MarketShiftReport } from "../market.types";
import { printRawByQz } from "./market.qzPrint";
import { printRawByRawBt } from "./market.rawbtPrint";
import { printRawByWebUsb } from "./market.webusbPrint";

export type CloseRow =
  | { kind: "title" | "center" | "section" | "text"; text: string }
  | { kind: "row"; label: string; value: string; strong?: boolean }
  | { kind: "divider" };

const WIDTH = 42;

// El espacio "duro" del formato de moneda no existe en la impresora.
const money = (amount: number) => formatAccountAmount(amount).replace(/\s/g, " ");

function when(isoDate: string) {
  return new Date(isoDate).toLocaleString("es-UY", {
    timeZone: "America/Montevideo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
}

// La cuenta de la caja y lo vendido: lo que ve el operario ANTES de cerrar (30/12/2026) y lo primero del ticket.
export function buildCashRows(report: MarketShiftReport): CloseRow[] {
  const total = Math.round((report.cash.total + report.card.total + report.credit.total) * 100) / 100;
  const row = (label: string, value: string, strong = false): CloseRow => ({ kind: "row", label, value, strong });
  return [
    { kind: "section", text: "EFECTIVO EN CAJA" },
    row("Caja inicial", money(report.session.openingCash)),
    row(`+ Ventas en efectivo (${report.cash.count})`, money(report.cash.total)),
    row("+ Cobros de cuentas", money(report.accountPaymentsTotal)),
    row("- Pagos de la caja", money(report.cashPaymentsTotal)),
    row("TIENE QUE HABER", money(report.expectedCash), true),
    ...countedRows(report),
    { kind: "divider" },
    { kind: "section", text: "VENTAS DEL TURNO" },
    row(`Efectivo (${report.cash.count})`, money(report.cash.total)),
    row(`POS (${report.card.count})`, money(report.card.total)),
    row(`Cuenta corriente (${report.credit.count})`, money(report.credit.total)),
    row(`TOTAL VENDIDO (${report.cash.count + report.card.count + report.credit.count})`, money(total), true)
  ];
}

function countedRows({ session }: MarketShiftReport): CloseRow[] {
  if (session.closedAt === null || session.countedCash === null) return [];
  const diff = session.difference ?? 0;
  return [
    { kind: "row", label: "CONTADO", value: money(session.countedCash), strong: true },
    diff === 0
      ? { kind: "row", label: "CAJA JUSTA", value: "OK", strong: true }
      : { kind: "row", label: diff > 0 ? "SOBRAN" : "FALTAN", value: money(Math.abs(diff)), strong: true }
  ];
}

export function buildCloseRows(report: MarketShiftReport, storeName: string): CloseRow[] {
  const { session } = report;
  const isOpen = session.closedAt === null;
  const rows: CloseRow[] = [];
  const row = (label: string, value: string, strong = false) => rows.push({ kind: "row", label, value, strong });
  const section = (text: string) => rows.push({ kind: "divider" }, { kind: "section", text });

  rows.push({ kind: "title", text: storeName.toUpperCase() });
  rows.push({ kind: "center", text: isOpen ? "RESUMEN DE CAJA (turno abierto)" : "CIERRE DE CAJA" });
  rows.push({ kind: "center", text: `${session.shiftName} - ${session.userName}` });
  row("Abrió", when(session.openedAt));
  if (session.closedAt) row("Cerró", when(session.closedAt));

  rows.push({ kind: "divider" }, ...buildCashRows(report));

  if (report.cashPayments.length) {
    section("PAGOS DE LA CAJA");
    report.cashPayments.forEach((payment) => row(payment.description, money(payment.amount)));
    row("Total pagado", money(report.cashPaymentsTotal), true);
  }

  section("CUENTAS CORRIENTES");
  if (report.credits.length) {
    rows.push({ kind: "text", text: "Fiado en el turno:" });
    report.credits.forEach((credit) => row(`  ${credit.clientName}`, money(credit.amount)));
  }
  if (report.accountPayments.length) {
    rows.push({ kind: "text", text: "Cobrado en el turno:" });
    report.accountPayments.forEach((payment) => row(`  ${payment.clientName}`, money(payment.amount)));
  }
  row("Fiado del turno", money(report.credit.total));
  row("Cobrado del turno", money(report.accountPaymentsTotal));
  row("Deben en total (todos)", money(report.totalOwed), true);

  if (report.note) {
    rows.push({ kind: "divider" }, { kind: "text", text: `Nota: ${report.note}` });
  }
  return rows;
}

const stripAccents = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
// Solo caracteres que la impresora entiende: un nombre raro no puede colar comandos.
const printable = (value: string) => stripAccents(value).replace(/[^\x20-\x7E]/g, " ");

function buildRawLines(rows: CloseRow[]) {
  const lines: string[] = ["\x1B\x40"];
  const align = (center: boolean) => (center ? "\x1B\x61\x01" : "\x1B\x61\x00");
  const bold = (on: boolean) => (on ? "\x1B\x45\x01" : "\x1B\x45\x00");

  for (const item of rows) {
    if (item.kind === "divider") {
      lines.push(`${align(false)}${"-".repeat(WIDTH)}\n`);
    } else if (item.kind === "title") {
      lines.push(`${align(true)}${bold(true)}${printable(item.text)}\n${bold(false)}`);
    } else if (item.kind === "center") {
      lines.push(`${align(true)}${printable(item.text)}\n`);
    } else if (item.kind === "section" || item.kind === "text") {
      lines.push(`${align(false)}${bold(item.kind === "section")}${printable(item.text)}\n${bold(false)}`);
    } else if (item.kind === "row") {
      const value = printable(item.value);
      const label = printable(item.label).slice(0, WIDTH - value.length - 1);
      lines.push(`${align(false)}${bold(Boolean(item.strong))}${label.padEnd(WIDTH - value.length)}${value}\n${bold(false)}`);
    }
  }

  lines.push(`\n\n${align(false)}Firma: ______________________\n`);
  lines.push("\n\n\n\n", "\x1D\x56\x41\x00");
  return lines;
}

// Mismo orden que el ticket de venta: USB directo, QZ Tray y RawBT. No abre el cajón.
export async function printCloseTicket(rows: CloseRow[]) {
  const lines = buildRawLines(rows);
  try {
    await printRawByWebUsb(lines);
    return;
  } catch (webUsbError) {
    console.warn("[market-print] WebUSB fallo, probando QZ.", webUsbError);
  }
  try {
    await printRawByQz(lines);
    return;
  } catch (qzError) {
    console.warn("[market-print] QZ fallo, probando RawBT.", qzError);
  }
  printRawByRawBt(lines);
}
