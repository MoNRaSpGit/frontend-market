// Marca de cada comercio para el ticket (por slug del cliente). Lo que no figura aca sale con el
// nombre del comercio y un logo generico. El logo del ticket va en blanco y negro tramado (la
// termica no imprime color) y se dibuja a su tamano real, sin escalar.
export type TenantTicketBrand = {
  // Nombre para los tickets, si no es el del comercio en el sistema.
  name?: string;
  // Archivo dentro de public/ (por ejemplo "tenants/mauro-ticket.png").
  logoFile?: string;
  // WhatsApp / telefono del comercio (sale con el icono de WhatsApp).
  phone?: string;
  // true = el logo ya lleva el nombre, no se repite en texto debajo.
  logoHasName?: boolean;
};

export const TENANT_TICKET_BRANDS: Record<string, TenantTicketBrand> = {
  mauro: { logoFile: "tenants/mauro-ticket.png", phone: "092 225 326", logoHasName: true },
  // Todavia no paso nombre ni logo del comercio: sale el generico (30/12/2026). Al tenerlos, cambiarlo aca.
  leticia: { name: "TU NEGOCIO" }
};

export const ticketStoreName = (slug: string, tenantName: string) => TENANT_TICKET_BRANDS[slug]?.name ?? tenantName;
