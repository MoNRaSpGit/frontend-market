import type { SaleTicket } from "./market.ticketFormat";

// Ticket del comercio con diseño (10/12/2026, pedido del usuario): misma
// estructura que el ticket de EME (logo arriba, franja negra, fecha y hora con
// iconos, detalle, TOTAL grande, forma de pago en recuadro negro, cierre y
// nuestro pie "Uso interno · Logic Lab"), adaptado al comercio: sin reparto ni
// direccion. Se dibuja en un canvas y se manda a la termica como imagen por QZ
// Tray. Ancho 576 puntos = papel de 80 mm.
//
// La marca sale del comercio de la sesion (MarketHomePage + tenantBrands.ts): nombre, telefono y
// logo propios; sin logo sale uno generico dibujado aca.
export const TICKET_BRAND = {
  name: "MARKET",
  tagline: "Gracias por elegirnos",
  // Contacto del comercio (vacio = no sale esa fila).
  phone: "",
  // Archivo del logo dentro de public/ (vacio = logo generico). Lo completa MarketHomePage.
  logoFile: "",
  instagram: "",
  thanks: "¡GRACIAS POR SU COMPRA!",
  sub: "Vuelva pronto.",
  ours: ["USO INTERNO", "Sistema Logic Lab · 092 945 696"],
  oursInstagram: "@logiclabsoluciones"
};

const WIDTH = 576;
const PAD = 22;
const FONT = '"Segoe UI", Arial, sans-serif';
const PAYMENT_TEXT = { efectivo: "EFECTIVO", tarjeta: "POS", credito: "CTA. CORRIENTE" } as const;

// ---------- iconos (dibujos en negro, viewBox 24x24) ----------
type Icon = (ctx: CanvasRenderingContext2D) => void;
const strokeIcon = (draw: (ctx: CanvasRenderingContext2D) => void): Icon => (ctx) => {
  ctx.lineWidth = 2.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#000";
  draw(ctx);
};
const circle = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill = false) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) ctx.fill();
  else ctx.stroke();
};
const WA_PATH =
  "M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 2a8 8 0 1 1-4.1 14.9l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 0 1 12 4zm-3.3 3.5c-.2 0-.6.1-.9.4-.3.3-1.1 1.1-1.1 2.6s1.1 3 1.3 3.2c.2.2 2.2 3.4 5.4 4.6 2.6 1 3.2.8 3.7.8.6-.1 1.8-.7 2-1.4.3-.7.3-1.3.2-1.4l-.5-.3-1.9-.9c-.3-.1-.5-.2-.7.1l-.9 1.1c-.2.2-.3.2-.6.1-1.2-.5-2.6-1.3-3.6-3.2-.3-.5.3-.5.8-1.5.1-.2 0-.4 0-.5l-.9-2.1c-.2-.5-.5-.5-.6-.5z";

const ICONS: Record<string, Icon> = {
  calendar: strokeIcon((ctx) => {
    ctx.strokeRect(3, 5, 18, 16);
    ctx.stroke(new Path2D("M3 10h18M8 3v4M16 3v4"));
  }),
  clock: strokeIcon((ctx) => {
    circle(ctx, 12, 12, 9);
    ctx.stroke(new Path2D("M12 7v5l3 2"));
  }),
  user: (ctx) => {
    circle(ctx, 12, 7, 4, true);
    ctx.fill(new Path2D("M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z"));
  },
  whatsapp: (ctx) => ctx.fill(new Path2D(WA_PATH), "evenodd"),
  card: strokeIcon((ctx) => {
    ctx.strokeRect(2, 5, 20, 14);
    ctx.stroke(new Path2D("M2 10h20M6 15h4"));
  }),
  receipt: strokeIcon((ctx) => {
    ctx.stroke(new Path2D("M5 3h14v18l-2.3-1.5L14.3 21 12 19.5 9.7 21l-2.4-1.5L5 21z"));
    ctx.stroke(new Path2D("M8.5 8h7M8.5 12h7"));
  }),
  instagram: strokeIcon((ctx) => {
    ctx.stroke(new Path2D("M8 3h8a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5z"));
    circle(ctx, 12, 12, 4);
    circle(ctx, 17.5, 6.5, 0.9, true);
  })
};

function drawIcon(ctx: CanvasRenderingContext2D, name: keyof typeof ICONS, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.fillStyle = "#000";
  ICONS[name](ctx);
  ctx.restore();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

// Precio: sin decimales si es entero ("$ 1.250"), con coma si no ("$ 12,50").
function money(value: number) {
  const rounded = Math.round(value * 100) / 100;
  const text = Number.isInteger(rounded)
    ? rounded.toLocaleString("es-UY")
    : rounded.toLocaleString("es-UY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return "$ " + text;
}

// Corta un texto en renglones que entren en "maxWidth".
function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(" ");
  const rows: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? current + " " + word : word;
    if (ctx.measureText(next).width > maxWidth && current) {
      rows.push(current);
      current = word;
    } else current = next;
  }
  if (current) rows.push(current);
  return rows;
}

// Logo generico (bolsa de compras) hasta que el comercio pase el suyo.
function drawPlaceholderLogo(ctx: CanvasRenderingContext2D, cx: number, top: number): number {
  const size = 150;
  ctx.save();
  ctx.translate(cx - size / 2, top);
  ctx.scale(size / 24, size / 24);
  ctx.lineWidth = 1.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#000";
  ctx.stroke(new Path2D("M5 8h14l-1 12H6z"));
  ctx.stroke(new Path2D("M9 8V6.5a3 3 0 0 1 6 0V8"));
  ctx.restore();
  return size;
}

// Dibuja el ticket y devuelve el PNG en base64 (sin el prefijo data:).
async function renderSaleTicketCanvas(ticket: SaleTicket): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = 4000;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo dibujar el ticket.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, WIDTH, canvas.height);
  ctx.fillStyle = "#000";
  ctx.strokeStyle = "#000";
  ctx.textBaseline = "alphabetic";

  const center = WIDTH / 2;
  const left = PAD;
  const right = WIDTH - PAD;
  let y = 14;

  const text = (value: string, x: number, size: number, weight = 700, align: CanvasTextAlign = "left", italic = false, color = "#000") => {
    ctx.font = `${italic ? "italic " : ""}${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
    ctx.fillStyle = "#000";
  };
  const rule = (thickness = 2) => {
    ctx.fillRect(left, y, right - left, thickness);
  };

  // "Fiado: Marta" = estado de cuenta de un cliente (ClientesScreen).
  const accountMatch = /^Fiado:\s*(.+)$/.exec(ticket.storeName ?? "");
  const isAccount = Boolean(accountMatch);
  const clientName = accountMatch?.[1]?.trim() ?? "";

  // Logo del comercio (tenantBrands.ts) si existe; si no, uno generico.
  const logo = TICKET_BRAND.logoFile ? await loadImage(import.meta.env.BASE_URL + TICKET_BRAND.logoFile) : null;
  if (logo) {
    // Tamano real (1:1), recortando 4 px de borde que trae la imagen original.
    const CROP = 4;
    const width = logo.width - CROP * 2;
    const height = logo.height - CROP * 2;
    ctx.drawImage(logo, CROP, CROP, width, height, Math.round(center - width / 2), y, width, height);
    y += height + 6;
  } else {
    y += drawPlaceholderLogo(ctx, center, y) + 6;
  }

  // Nombre del comercio (si hay) y frase
  if (TICKET_BRAND.name) {
    y += 40;
    text(TICKET_BRAND.name, center, 46, 900, "center");
    y += 32;
  } else {
    y += 26;
  }
  text(TICKET_BRAND.tagline, center, 22, 600, "center", true);

  // Franja negra
  y += 22;
  const bandHeight = 52;
  ctx.fillRect(left + 8, y, right - left - 16, bandHeight);
  y += 35;
  text(isAccount ? "ESTADO DE CUENTA" : "COMPROBANTE DE VENTA", center, 24, 800, "center", false, "#fff");
  y += 17;

  // Fecha y hora
  y += 16;
  rule();
  const when = ticket.chargedAtIso ? new Date(ticket.chargedAtIso) : new Date();
  const date = when.toLocaleDateString("es-UY", { timeZone: "America/Montevideo", day: "2-digit", month: "2-digit", year: "numeric" });
  const time = when.toLocaleTimeString("es-UY", { timeZone: "America/Montevideo", hour: "2-digit", minute: "2-digit", hour12: false }) + " hs";
  y += 34;
  drawIcon(ctx, "receipt", left, y - 24, 30);
  text(isAccount ? "Cuenta" : "Ticket", left + 38, 26, 800);
  text(date, right, 22, 700, "right");
  ctx.font = `700 22px ${FONT}`;
  drawIcon(ctx, "calendar", right - ctx.measureText(date).width - 30, y - 19, 24);
  y += 30;
  text(time, right, 22, 700, "right");
  ctx.font = `700 22px ${FONT}`;
  drawIcon(ctx, "clock", right - ctx.measureText(time).width - 30, y - 19, 24);
  y += 14;

  // Recuadro del cliente (solo en el estado de cuenta)
  if (isAccount && clientName) {
    const SIZE = 30;
    const textLeft = left + 54;
    ctx.font = `900 ${SIZE}px ${FONT}`;
    const labelWidth = ctx.measureText("Cliente: ").width;
    ctx.font = `700 ${SIZE}px ${FONT}`;
    const nameRows = wrapText(ctx, clientName, right - 14 - textLeft - labelWidth);
    const boxHeight = 16 + nameRows.length * 42;
    const boxTop = y;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(left, boxTop, right - left, boxHeight, 12);
    ctx.stroke();
    y += 8;
    nameRows.forEach((row, index) => {
      y += 42;
      if (index === 0) {
        drawIcon(ctx, "user", left + 14, y - 28, 32);
        text("Cliente:", textLeft, SIZE, 900);
        text(row, textLeft + labelWidth, SIZE, 700);
      } else {
        text(row, textLeft, SIZE, 700);
      }
    });
    y = boxTop + boxHeight + 12;
  }

  // Detalle
  rule();
  y += 30;
  text(isAccount ? "DETALLE DE LA CUENTA" : "DETALLE DE LA COMPRA", center, 22, 900, "center");
  y += 6;
  const items = Array.isArray(ticket.items) ? ticket.items : [];
  // Tres columnas (12/12): cantidad + producto | precio unitario | total del renglon.
  const rowsInfo = items.map((item) => {
    const qty = Number(item.quantity || 1);
    const subtotal = qty * Number(item.price || 0);
    return {
      item,
      qty,
      subtotal,
      price: (subtotal < 0 ? "- " : "") + money(Math.abs(subtotal)),
      unitText: qty > 1 && item.price > 0 ? money(item.price) : ""
    };
  });
  ctx.font = `700 21px ${FONT}`;
  const totalColWidth = Math.max(0, ...rowsInfo.map((info) => ctx.measureText(info.price).width));
  ctx.font = `600 20px ${FONT}`;
  const unitColWidth = Math.max(0, ...rowsInfo.map((info) => (info.unitText ? ctx.measureText(info.unitText).width : 0)));
  const unitRight = right - 4 - totalColWidth - 22;
  const nameRight = (unitColWidth > 0 ? unitRight - unitColWidth - 14 : right - 4 - totalColWidth - 16);
  for (const info of rowsInfo) {
    ctx.font = `600 21px ${FONT}`;
    const rows = wrapText(ctx, info.item.name, nameRight - (left + 50));
    rows.forEach((row, index) => {
      y += 30;
      // Los pagos (importe negativo) no llevan cantidad.
      if (index === 0 && info.subtotal >= 0) text(info.qty + "×", left + 4, 22, 800);
      text(row, left + 50, 21, 600);
      if (index === 0 && info.unitText) text(info.unitText, unitRight, 20, 600, "right");
      if (index === 0) text(info.price, right - 4, 21, 700, "right");
    });
  }
  if (items.length === 0) {
    y += 30;
    text("(sin productos)", center, 20, 400, "center", true);
  }

  // Total
  y += 16;
  rule(3);
  y += 50;
  text(isAccount ? "SALDO" : "TOTAL", left + 4, 44, 900);
  text(money(ticket.total), right - 4, 44, 900, "right");
  y += 16;
  rule(3);

  // Forma de pago (recuadro negro, bien a la vista). En el estado de cuenta no va.
  if (!isAccount) {
    y += 44;
    drawIcon(ctx, "card", left + 6, y - 26, 30);
    text("Pago:", left + 46, 28, 900);
    ctx.font = `900 28px ${FONT}`;
    const payX = left + 46 + ctx.measureText("Pago: ").width + 12;
    const payText = PAYMENT_TEXT[ticket.paymentMethod] ?? "EFECTIVO";
    const payWidth = ctx.measureText(payText).width;
    ctx.fillRect(payX - 6, y - 29, payWidth + 12, 38);
    text(payText, payX, 28, 900, "left", false, "#fff");
    y += 18;
    rule();
  }

  // Puntos (19/12/2026): el cliente ve lo que tenia, lo que sumo y lo que tiene ahora.
  if (!isAccount && ticket.points) {
    const points = ticket.points;
    y += 36;
    text("★ PUNTOS — " + points.clientName, center, 24, 900, "center");
    y += 32;
    text("Tenías", left + 10, 22, 600);
    text(String(points.before), right - 10, 22, 700, "right");
    y += 30;
    text("Sumaste", left + 10, 22, 600);
    text("+" + points.added, right - 10, 22, 800, "right");
    y += 10;
    ctx.fillRect(left + 10, y, right - left - 20, 2);
    y += 34;
    text("Ahora tenés", left + 10, 26, 900);
    text(String(points.after) + " puntos", right - 10, 26, 900, "right");
    y += 18;
    rule();
  }

  // Cierre
  y += 42;
  text(isAccount ? "¡GRACIAS!" : TICKET_BRAND.thanks, center, 28, 900, "center", true);
  y += 28;
  text(isAccount ? "Ante cualquier duda, consulte en el local." : TICKET_BRAND.sub, center, 18, 600, "center");
  if (TICKET_BRAND.phone) {
    y += 48;
    ctx.font = `900 36px ${FONT}`;
    const phoneW = ctx.measureText(TICKET_BRAND.phone).width;
    drawIcon(ctx, "whatsapp", center - (phoneW + 48) / 2, y - 34, 40);
    text(TICKET_BRAND.phone, center - (phoneW + 48) / 2 + 48, 36, 900);
  }
  if (TICKET_BRAND.instagram) {
    y += 38;
    ctx.font = `800 22px ${FONT}`;
    const igW = ctx.measureText(TICKET_BRAND.instagram).width;
    drawIcon(ctx, "instagram", center - (igW + 34) / 2, y - 21, 26);
    text(TICKET_BRAND.instagram, center - (igW + 34) / 2 + 34, 22, 800);
  }

  // Nuestro pie
  y += 24;
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(right, y);
  ctx.stroke();
  ctx.setLineDash([]);
  y += 26;
  text(TICKET_BRAND.ours[0], center, 16, 700, "center");
  y += 22;
  text(TICKET_BRAND.ours[1], center, 16, 700, "center");
  if (TICKET_BRAND.oursInstagram) {
    y += 26;
    ctx.font = `700 18px ${FONT}`;
    const ourW = ctx.measureText(TICKET_BRAND.oursInstagram).width;
    drawIcon(ctx, "instagram", center - (ourW + 28) / 2, y - 17, 20);
    text(TICKET_BRAND.oursInstagram, center - (ourW + 28) / 2 + 28, 18, 700);
  }
  y += 24;

  // Recorta al alto usado
  const out = document.createElement("canvas");
  out.width = WIDTH;
  out.height = Math.ceil(y);
  const outCtx = out.getContext("2d");
  if (!outCtx) throw new Error("No se pudo dibujar el ticket.");
  outCtx.drawImage(canvas, 0, 0);
  // Blanco y negro puro: los bordes grises del suavizado la termica los
  // imprimia como puntitos sueltos ("sin tinta"); asi sale nitido (mismo ajuste que EME).
  const pixels = outCtx.getImageData(0, 0, out.width, out.height);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const light = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const value = data[i + 3] < 128 || light > 170 ? 255 : 0;
    data[i] = data[i + 1] = data[i + 2] = value;
    data[i + 3] = 255;
  }
  outCtx.putImageData(pixels, 0, 0);
  return out;
}

export async function renderSaleTicketPng(ticket: SaleTicket): Promise<string> {
  return (await renderSaleTicketCanvas(ticket)).toDataURL("image/png").split(",")[1];
}

// El mismo ticket (con logo) como bytes ESC/POS de imagen ("GS v 0", blanco y negro), para las vias que
// mandan bytes directo a la impresora sin QZ: WebUSB (tablet) y RawBT. Devuelve un string binario
// (cada caracter = 1 byte). Incluye avance de papel, corte y, si se pide, el pulso del cajon.
export async function renderSaleTicketEscPos(ticket: SaleTicket, options: { drawerKick?: boolean } = {}): Promise<string> {
  const canvas = await renderSaleTicketCanvas(ticket);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo dibujar el ticket.");
  const width = canvas.width;
  const height = canvas.height;
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const bytesPerRow = Math.ceil(width / 8);
  const BAND_ROWS = 128; // franjas chicas: las termicas baratas se traban con imagenes de un solo bloque enorme
  const parts: string[] = ["\x1B\x40"];
  for (let top = 0; top < height; top += BAND_ROWS) {
    const rows = Math.min(BAND_ROWS, height - top);
    const band = new Array<string>(rows * bytesPerRow);
    for (let row = 0; row < rows; row += 1) {
      for (let byteIndex = 0; byteIndex < bytesPerRow; byteIndex += 1) {
        let value = 0;
        for (let bit = 0; bit < 8; bit += 1) {
          const x = byteIndex * 8 + bit;
          if (x < width && pixels[((top + row) * width + x) * 4] < 128) value |= 0x80 >> bit;
        }
        band[row * bytesPerRow + byteIndex] = String.fromCharCode(value);
      }
    }
    parts.push("\x1D\x76\x30\x00", String.fromCharCode(bytesPerRow & 0xff, bytesPerRow >> 8, rows & 0xff, rows >> 8), band.join(""));
  }
  parts.push("\n\n\n\n", "\x1D\x56\x41\x00");
  if (options.drawerKick ?? true) parts.push("\x1B\x70\x00\x19\xFA");
  return parts.join("");
}
