import { buildRawTicketLines, type SaleTicket } from "./market.ticketFormat";
import { renderSaleTicketEscPos } from "./market.ticketImage";

export type { SaleTicket };

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- WebUSB no tiene tipos oficiales en TS.
type UsbDeviceLike = any;
type UsbPrinterPath = {
  interfaceNumber: number;
  alternateSetting: number;
  endpointNumber: number;
};

type UsbNavigatorLike = Navigator & {
  usb?: {
    getDevices(): Promise<UsbDeviceLike[]>;
    requestDevice(options: { filters: Array<Record<string, number>> }): Promise<UsbDeviceLike>;
  };
};

let cachedUsbPrinter: UsbDeviceLike | null = null;
let cachedUsbPath: UsbPrinterPath | null = null;

const COMBINING_DIACRITICS_REGEX = new RegExp("[\\u0300-\\u036f]", "g");

function getUsbApi() {
  if (typeof navigator === "undefined") {
    return null;
  }

  return (navigator as UsbNavigatorLike).usb ?? null;
}

// WebUSB manda los bytes crudos a la impresora, sin un encoding como CP437
// de por medio: sacamos acentos para que cada caracter entre en un byte.
function stripAccents(value: string) {
  return value.normalize("NFD").replace(COMBINING_DIACRITICS_REGEX, "");
}

function encodeAsBytes(text: string) {
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) {
    bytes[index] = text.charCodeAt(index) & 0xff;
  }
  return bytes;
}

function findUsbPrinterPath(device: UsbDeviceLike): UsbPrinterPath | null {
  const configuration = device?.configuration ?? device?.configurations?.[0] ?? null;
  const interfaces = configuration?.interfaces ?? [];

  for (const usbInterface of interfaces) {
    const alternates = usbInterface?.alternates ?? [];
    for (const alternate of alternates) {
      const endpoints = alternate?.endpoints ?? [];
      const outEndpoint = endpoints.find(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- WebUSB no tiene tipos oficiales en TS.
        (endpoint: any) => endpoint?.direction === "out" || endpoint?.type === "bulk" || endpoint?.endpointType === "bulk"
      );

      if (!outEndpoint) {
        continue;
      }

      return {
        interfaceNumber: Number(usbInterface?.interfaceNumber ?? usbInterface?.interface ?? 0),
        alternateSetting: Number(alternate?.alternateSetting ?? alternate?.alternate ?? 0),
        endpointNumber: Number(outEndpoint?.endpointNumber ?? outEndpoint?.endpoint ?? outEndpoint?.address ?? 0)
      };
    }
  }

  return null;
}

function pickAuthorizedUsbPrinter(devices: UsbDeviceLike[]) {
  const list = Array.isArray(devices) ? devices : [];
  if (!list.length) {
    return null;
  }

  const named = list.find((device) => {
    const label = `${device?.manufacturerName || ""} ${device?.productName || ""}`.toLowerCase();
    return /xprinter|xp-|thermal|receipt|pos/i.test(label);
  });

  return named || list[0] || null;
}

async function connectPrinter(device: UsbDeviceLike) {
  if (!device) {
    throw new Error("No se pudo acceder a la impresora USB.");
  }

  if (!device.opened) {
    await device.open();
  }

  if (device.configuration == null) {
    const configurationValue = device?.configurations?.[0]?.configurationValue ?? 1;
    await device.selectConfiguration(configurationValue);
  }

  const path = cachedUsbPath ?? findUsbPrinterPath(device);
  if (!path) {
    throw new Error("No encontramos un endpoint USB de salida para la impresora.");
  }

  try {
    await device.claimInterface(path.interfaceNumber);
  } catch {
    // Si ya estaba reclamada por una sesion previa, seguimos.
  }

  if (path.alternateSetting > 0 && typeof device.selectAlternateInterface === "function") {
    try {
      await device.selectAlternateInterface(path.interfaceNumber, path.alternateSetting);
    } catch {
      // Algunos dispositivos no exponen alternates seleccionables.
    }
  }

  cachedUsbPath = path;
  return { device, path };
}

// Se llama al montar la app: getDevices() no pide permiso, solo lista
// impresoras ya autorizadas en una sesion anterior desde este navegador.
export async function primeUsbPrinterConnection() {
  const usb = getUsbApi();
  if (!usb) {
    return null;
  }

  try {
    const devices = await usb.getDevices();
    cachedUsbPrinter = pickAuthorizedUsbPrinter(devices);
    return cachedUsbPrinter;
  } catch {
    return null;
  }
}

async function ensureUsbPrinter() {
  const usb = getUsbApi();
  if (!usb) {
    throw new Error("WebUSB no esta disponible en este navegador.");
  }

  if (!cachedUsbPrinter) {
    // Requiere gesto del usuario (click de "Cobrar"): la primera vez Android
    // muestra el picker de dispositivos USB, despues queda recordado.
    cachedUsbPrinter = await usb.requestDevice({ filters: [{ classCode: 7 }] });
  }
}

export async function printSaleTicketByWebUsb(ticket: SaleTicket) {
  await ensureUsbPrinter();

  const sanitizedTicket: SaleTicket = {
    ...ticket,
    storeName: ticket.storeName ? stripAccents(ticket.storeName) : ticket.storeName,
    items: ticket.items.map((item) => ({ ...item, name: stripAccents(item.name) }))
  };

  // Ticket con diseño y logo (imagen); si no se puede dibujar, sale el de texto de siempre.
  let lines: string[];
  try {
    lines = [await renderSaleTicketEscPos(ticket, { drawerKick: true })];
  } catch (renderError) {
    console.warn("[market-print] ticket con imagen fallo, sale el de texto.", renderError);
    lines = buildRawTicketLines(sanitizedTicket, { drawerKick: true });
  }
  return sendByWebUsb(lines);
}

// Lineas ESC/POS ya armadas (ticket de cierre de caja).
export async function printRawByWebUsb(lines: string[]) {
  await ensureUsbPrinter();
  return sendByWebUsb(lines);
}

async function sendByWebUsb(lines: string[]) {
  const { device, path } = await connectPrinter(cachedUsbPrinter);

  try {
    for (const line of lines) {
      if (!line) continue;
      const bytes = encodeAsBytes(line);
      // De a 4 KB: un solo transferOut gigante puede trabar la impresora.
      for (let offset = 0; offset < bytes.length; offset += 4096) {
        await device.transferOut(path.endpointNumber, bytes.slice(offset, offset + 4096));
      }
    }
  } catch (error) {
    cachedUsbPrinter = null;
    cachedUsbPath = null;
    try {
      await device.close();
    } catch {
      // Ignoramos el cierre si el dispositivo ya se desconecto.
    }

    throw error;
  }

  return { deviceName: device?.productName || device?.manufacturerName || "USB printer" };
}
