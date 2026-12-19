import qz from "qz-tray";
import { API_BASE_URL } from "../../../shared/config/api";
import { buildRawBarcodeTicketLines, buildRawTicketLines, DRAWER_KICK_COMMAND, type BarcodeTicket, type SaleTicket } from "./market.ticketFormat";
import { renderSaleTicketPng } from "./market.ticketImage";

export type { SaleTicket };

// El nombre de la impresora se descubre una vez por PC y se recuerda
// (antes habia un nombre fijo, "ImpRamon", que en otra PC no existe y
// generaba un cartel de QZ de mas por intentar imprimir en una impresora
// inexistente).
const PRINTER_STORAGE_KEY = "market.printerName";

function readStoredPrinterName() {
  try {
    return window.localStorage.getItem(PRINTER_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

let cachedPrinterName = readStoredPrinterName();

export function getSelectedPrinterName() {
  return cachedPrinterName;
}

export function selectPrinterName(printerName: string) {
  cachedPrinterName = printerName;
  try {
    window.localStorage.setItem(PRINTER_STORAGE_KEY, printerName);
  } catch {
    // Sin storage no pasa nada: se vuelve a elegir la proxima vez.
  }
}

// Todas las impresoras que ve QZ Tray en esta PC (para el selector manual).
export async function listAvailablePrinters(): Promise<string[]> {
  await ensureQzConnected();
  const printers = await qz.printers.find();
  return Array.isArray(printers) ? printers : printers ? [String(printers)] : [];
}

// Firma cada conexion con el certificado del backend (ver
// market-printing.service.ts#getQzCertificate / signQzRequest, mismo
// mecanismo y mismo certificado que ya usan Joker y Ejemplo) para que QZ
// Tray confie en el sitio automaticamente: sin esto, QZ muestra un cartel
// de "Signature (missing) / Validity (invalid)" en cada conexion.
let qzSecurityConfigured = false;

function configureQzSecurity() {
  if (qzSecurityConfigured) return;
  qzSecurityConfigured = true;

  qz.security.setCertificatePromise((resolve, reject) => {
    fetch(`${API_BASE_URL}/market/qz-certificate`)
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error("No se pudo obtener el certificado."))))
      .then(resolve)
      .catch(reject);
  });

  qz.security.setSignatureAlgorithm("SHA512");
  qz.security.setSignaturePromise((toSign) => (resolve, reject) => {
    fetch(`${API_BASE_URL}/market/qz-sign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ toSign })
    })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("No se pudo firmar la conexion."))))
      .then((data: { signature: string }) => resolve(data.signature))
      .catch(reject);
  });
}

function pickPrinterName(printers: string[] = []) {
  const list = Array.isArray(printers) ? printers : [];
  const physical = list.filter((name) => !/pdf|xps|onenote|fax|microsoft print to pdf/i.test(String(name || "")));
  if (!physical.length) {
    return "";
  }

  const preferred = physical.find((name) => /ramon|xprinter|xp-|pos|thermal|receipt/i.test(String(name || "")));
  return preferred || physical[0];
}

async function ensureQzConnected() {
  configureQzSecurity();
  if (!qz.websocket.isActive()) {
    await qz.websocket.connect();
  }
}

// 10/12/2026: el ticket sale con diseño, como imagen (ver market.ticketImage.ts).
// Si no se puede dibujar o la termica no acepta la imagen, sale el ticket de
// texto de siempre. "drawerKick: false" = sin abrir el cajon (ticket de prueba).
export async function printSaleTicketByQz(ticket: SaleTicket, options: { drawerKick?: boolean } = {}) {
  const drawerKick = options.drawerKick ?? true;
  try {
    const png = await renderSaleTicketPng(ticket);
    return await printRawByQz([
      { type: "raw", format: "image", flavor: "base64", data: png, options: { language: "ESCPOS", dotDensity: "double" } },
      "\n\n\n\n",
      "\x1D\x56\x41\x00",
      ...(drawerKick ? [DRAWER_KICK_COMMAND] : [])
    ]);
  } catch (error) {
    console.warn("[market-print] ticket con imagen fallo, sale el de texto.", error);
  }
  return printRawByQz(buildRawTicketLines(ticket, { drawerKick }));
}

// Ticket de ejemplo para ver el diseño en la impresora, sin vender nada ni abrir el cajon.
export async function printSampleTicketByQz() {
  return printSaleTicketByQz(
    {
      externalId: "prueba",
      chargedAtIso: new Date().toISOString(),
      paymentMethod: "efectivo",
      items: [
        { productId: 0, name: "Pan flauta", price: 65, quantity: 2, imageUrl: null },
        { productId: 0, name: "Leche entera 1 L", price: 58.5, quantity: 1, imageUrl: null },
        { productId: 0, name: "Galletitas de agua con semillas y sal marina", price: 92, quantity: 3, imageUrl: null }
      ],
      total: 65 * 2 + 58.5 + 92 * 3
    },
    { drawerKick: false }
  );
}

// Tickets con codigo de barras (pestana "Tickets"): misma impresora y
// mismo mecanismo que el ticket de venta, sin abrir el cajon.
export async function printBarcodeTicketsByQz(ticket: BarcodeTicket, copies: number) {
  return printRawByQz(buildRawBarcodeTicketLines(ticket, copies));
}

export async function printRawByQz(data: Array<string | object>) {
  await ensureQzConnected();

  const attemptPrinter = async (printerName: string) => {
    const config = qz.configs.create(printerName, { encoding: "CP437" });
    await qz.print(config, data);
    selectPrinterName(printerName);
    return { printerName };
  };

  if (cachedPrinterName) {
    try {
      return await attemptPrinter(cachedPrinterName);
    } catch {
      // Si falla, intentar descubrimiento una sola vez.
    }
  }

  const printers = await qz.printers.find();
  const printerName = pickPrinterName(printers);
  if (!printerName) {
    const detected = Array.isArray(printers) && printers.length ? printers.join(", ") : "ninguna";
    throw new Error(`QZ no encontro una impresora termica (Xprinter/POS). Detectadas: ${detected}`);
  }

  return attemptPrinter(printerName);
}
