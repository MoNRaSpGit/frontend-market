import type { CartItem, MarketPaymentMethod } from "../market.types";

export type SaleTicket = {
  externalId: string;
  chargedAtIso: string;
  paymentMethod: MarketPaymentMethod;
  items: CartItem[];
  total: number;
  storeName?: string;
  // Puntos (19/12/2026): "Ramón — tenía 20, sumó +5, ahora 25".
  points?: { clientName: string; before: number; added: number; after: number } | null;
};

const TICKET_WIDTH = 42;
const PRODUCT_COL = 24;
const QTY_COL = 6;
const SUBTOTAL_COL = 12;

// Pulso de apertura del cajon de dinero conectado a la impresora (puerto
// RJ11/RJ12 de drawer-kick): pin 2, 25*100ms encendido, 250*10ms apagado.
export const DRAWER_KICK_COMMAND = "\x1B\x70\x00\x19\xFA";

function money(value: number) {
  return Number(value || 0).toFixed(2);
}

function formatWhen(isoDate?: string) {
  const date = isoDate ? new Date(isoDate) : new Date();
  return date.toLocaleString("es-UY", {
    timeZone: "America/Montevideo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function padLine(left = "", rightValue = "", width = TICKET_WIDTH) {
  const leftText = String(left || "");
  const rightText = String(rightValue || "");
  const free = Math.max(1, width - rightText.length);
  const leftTrimmed = leftText.slice(0, free);
  return `${leftTrimmed}${" ".repeat(Math.max(1, width - leftTrimmed.length - rightText.length))}${rightText}`;
}

function formatCols(product: string, qty: string | number, subtotal: string) {
  const productText = String(product || "").slice(0, PRODUCT_COL).padEnd(PRODUCT_COL, " ");
  const qtyText = String(qty || "").slice(0, QTY_COL).padStart(QTY_COL, " ");
  const subtotalText = String(subtotal || "").slice(0, SUBTOTAL_COL).padStart(SUBTOTAL_COL, " ");
  return `${productText}${qtyText}${subtotalText}`;
}

function divider() {
  return "-".repeat(TICKET_WIDTH);
}

export function paymentMethodLabel(method: MarketPaymentMethod) {
  if (method === "tarjeta") return "POS";
  if (method === "credito") return "Cuenta corriente";
  return "Efectivo";
}

export function buildRawTicketLines(ticket: SaleTicket, options: { drawerKick?: boolean } = {}) {
  const items = Array.isArray(ticket.items) ? ticket.items : [];
  const lines: string[] = [];

  lines.push("\x1B\x40");
  lines.push("\x1B\x61\x01");
  lines.push(`${String(ticket.storeName || "Market")}\n`);
  lines.push(`Ticket: ${ticket.externalId || "-"}\n`);
  lines.push(`Fecha: ${formatWhen(ticket.chargedAtIso)}\n`);
  lines.push(`Pago: ${paymentMethodLabel(ticket.paymentMethod)}\n`);
  lines.push("\x1B\x61\x00");
  lines.push(`${divider()}\n`);
  lines.push(`${formatCols("Produc.", "Cant.", "Subtotal")}\n`);
  lines.push(`${divider()}\n`);

  items.forEach((item) => {
    const qty = Number(item.quantity || 1);
    const subtotal = qty * Number(item.price || 0);
    lines.push(`${formatCols(item.name, qty, `$${money(subtotal)}`)}\n`);
  });

  lines.push(`${divider()}\n`);
  lines.push(`${padLine("TOTAL", `$${money(ticket.total)}`)}\n`);
  lines.push(`${divider()}\n`);
  lines.push("\x1B\x61\x01");
  lines.push("Gracias por su compra\n");
  lines.push("\n\n\n");
  lines.push("\x1D\x56\x41\x00");

  if (options.drawerKick) {
    lines.push(DRAWER_KICK_COMMAND);
  }

  return lines;
}

// Tickets con codigo de barras (pestana "Tickets", 24/10/2026; 27/10/2026
// pedido explicito: "que diga solo el codigo de barra nomas" -- se saco el
// nombre y el precio grandes, queda solo el codigo (CODE128 con el numero
// impreso debajo), y se corta. El lector lo lee como cualquier producto.
export type BarcodeTicket = { barcode: string; name: string; price: number };

export function buildRawBarcodeTicketLines(ticket: BarcodeTicket, copies: number) {
  const code = `{B${ticket.barcode}`;
  const lines: string[] = [];
  for (let copy = 0; copy < copies; copy += 1) {
    lines.push("\x1B\x40");
    lines.push("\x1B\x61\x01");
    // Alto 80 puntos, ancho de barra 2, numero debajo del codigo.
    lines.push("\x1D\x68\x50");
    lines.push("\x1D\x77\x02");
    lines.push("\x1D\x48\x02");
    lines.push(`\x1D\x6B\x49${String.fromCharCode(code.length)}${code}`);
    lines.push("\n\n\n\n");
    lines.push("\x1D\x56\x41\x00");
  }
  return lines;
}
