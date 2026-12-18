import { printSaleTicketByQz } from "./market.qzPrint";
import { printSaleTicketByRawBt } from "./market.rawbtPrint";
import type { SaleTicket } from "./market.ticketFormat";
import { printSaleTicketByWebUsb } from "./market.webusbPrint";

export type { SaleTicket };

// Orden: WebUSB primero (impresora por USB sin ningun software de por
// medio, lo que ya andaba en la tablet), QZ Tray como respaldo (PC de
// escritorio), y RawBT como ultimo recurso si ninguno de los dos anda.
export async function printSaleTicket(ticket: SaleTicket) {
  try {
    await printSaleTicketByWebUsb(ticket);
    return { method: "webusb" as const };
  } catch (webUsbError) {
    console.warn("[market-print] WebUSB fallo, probando QZ.", webUsbError);
  }

  try {
    await printSaleTicketByQz(ticket);
    return { method: "qz" as const };
  } catch (qzError) {
    console.warn("[market-print] QZ fallo, probando RawBT.", qzError);
  }

  await printSaleTicketByRawBt(ticket);
  return { method: "rawbt" as const };
}
