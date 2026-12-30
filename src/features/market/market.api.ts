import { API_BASE_URL } from "../../shared/config/api";
import { clearSession, getToken, notifySessionExpired } from "./market.session";
import type {
  CartItem,
  MarketAccountEntry,
  MarketCashPayment,
  MarketPointsAward,
  MarketPointsClient,
  MarketAccountHistory,
  MarketAccountPayment,
  MarketClient,
  MarketPaymentMethod,
  MarketProduct,
  MarketEvent,
  MarketLiveCart,
  MarketMonthReport,
  MarketSale,
  MarketSalesSummary,
  MarketShift,
  MarketShiftDay,
  MarketShiftReport,
  MarketShiftSession,
  MarketUser
} from "./market.types";

// Sin imagenes (pedido del usuario, 17/12/2026): el backend de Market no las
// maneja; aca el producto siempre trae imageUrl null.
type RawMarketProduct = Omit<MarketProduct, "imageUrl">;

type ProductResponse = {
  item: MarketProduct;
};

function mapProduct(raw: RawMarketProduct): MarketProduct {
  return { ...raw, imageUrl: null };
}

type SaleResponse = {
  item: MarketSale;
  // Puntos (19/12/2026): si se eligio cliente de puntos, lo que sumo (null = no sumo o fallo).
  points?: MarketPointsAward | null;
};

export function normalizeBarcode(barcode: string) {
  return barcode.trim().replace(/\s+/g, "");
}

// Todos los pedidos a Market llevan el token de la sesion. Si el servidor dice 401 (sesion
// vencida o invalida) se limpia la sesion y la app vuelve al login.
export function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = getToken();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(`${API_BASE_URL}${path}`, { ...init, headers });
}

async function readJson<T>(response: Response): Promise<T> {
  if (response.status === 401 && getToken()) {
    const data = (await response.clone().json().catch(() => null)) as { message?: string } | null;
    clearSession();
    notifySessionExpired(data?.message);
  }
  if (!response.ok) {
    if (response.status === 404 && response.url.includes("/products/barcode/")) {
      throw new Error("Producto no encontrado.");
    }

    const fallbackText = await response.text().catch(() => "");
    let parsedMessage: string | undefined;
    try {
      const parsed = JSON.parse(fallbackText) as { message?: string | string[] };
      parsedMessage = Array.isArray(parsed.message) ? parsed.message[0] : parsed.message;
    } catch {
      // El cuerpo no era JSON, se usa el texto crudo como fallback.
    }
    throw new Error(parsedMessage || fallbackText || `HTTP ${response.status}`);
  }

  return (await response.json()) as T;
}

export async function findProductByBarcode(barcode: string): Promise<ProductResponse> {
  const normalizedBarcode = normalizeBarcode(barcode);

  const response = await authFetch(`/market/products/barcode/${encodeURIComponent(normalizedBarcode)}`, {
    cache: "no-store"
  });
  const raw = await readJson<{ item: RawMarketProduct }>(response);
  return { item: mapProduct(raw.item) };
}

// Nombre sugerido de la base general para un codigo que este comercio no tiene (28/12/2026). null = no lo conoce
// o fallo (en ese caso se sigue como siempre: la persona escribe el nombre).
export type ProductSuggestion = { name: string | null; price: number | null };

export async function fetchSuggestion(barcode: string): Promise<ProductSuggestion> {
  const nothing = { name: null, price: null };
  try {
    const response = await authFetch(`/market/products/suggest/${encodeURIComponent(normalizeBarcode(barcode))}`, { cache: "no-store" });
    if (!response.ok) return nothing;
    const data = (await response.json()) as { name?: string | null; price?: number | null };
    return {
      name: typeof data.name === "string" && data.name.trim() ? data.name.trim() : null,
      price: typeof data.price === "number" && data.price > 0 ? data.price : null
    };
  } catch {
    return nothing;
  }
}

export async function createProduct(barcode: string, name: string, price: number, stock = 0): Promise<ProductResponse> {
  const response = await authFetch(`/market/products`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ barcode: normalizeBarcode(barcode), name, price, stock })
  });

  const raw = await readJson<{ item: RawMarketProduct }>(response);
  return { item: mapProduct(raw.item) };
}

// Pestaña Stock: productos (solo con stock, o los que coinciden con el texto: nombre o codigo).
export async function listProducts(search: string, withStock: boolean): Promise<MarketProduct[]> {
  const params = new URLSearchParams();
  if (search.trim()) params.set("search", search.trim());
  if (withStock) params.set("withStock", "1");
  const response = await authFetch(`/market/products?${params.toString()}`, { headers: { Accept: "application/json" } });
  const raw = await readJson<{ items: RawMarketProduct[] }>(response);
  return raw.items.map(mapProduct);
}

// Productos que quedan pocos (de 1 hasta maxStock unidades), los mas bajos primero.
export async function listLowStockProducts(maxStock: number): Promise<MarketProduct[]> {
  const response = await authFetch(`/market/products?maxStock=${maxStock}`, { headers: { Accept: "application/json" } });
  const raw = await readJson<{ items: RawMarketProduct[] }>(response);
  return raw.items.map(mapProduct);
}

export async function setProductStock(productId: number, stock: number): Promise<MarketProduct> {
  const response = await authFetch(`/market/products/${productId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stock })
  });
  const raw = await readJson<{ item: RawMarketProduct }>(response);
  return mapProduct(raw.item);
}

export async function updateProduct(productId: number, name: string, price: number, stock?: number): Promise<ProductResponse> {
  const response = await authFetch(`/market/products/${productId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, price, ...(stock === undefined ? {} : { stock }) })
  });

  const raw = await readJson<{ item: RawMarketProduct }>(response);
  return { item: mapProduct(raw.item) };
}

function toSaleItems(items: CartItem[]) {
  return items.map((item) => ({
    // Los ids negativos son lineas manuales locales (sin codigo, nunca guardadas
    // como producto real): el backend los recibe sin productId.
    productId: item.productId > 0 ? item.productId : null,
    name: item.name,
    price: item.price,
    quantity: item.quantity
  }));
}

export async function createSale(items: CartItem[], paymentMethod: MarketPaymentMethod, pointsClientId?: number | null) {
  const response = await authFetch(`/market/sales`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ paymentMethod, items: toSaleItems(items), ...(pointsClientId ? { pointsClientId } : {}) })
  });

  return readJson<SaleResponse>(response);
}

// Corregir efectivo <-> POS de una venta ya cobrada (19/12/2026).
export async function changeSalePayment(saleId: number, paymentMethod: "efectivo" | "tarjeta"): Promise<void> {
  const response = await authFetch(`/market/sales/${saleId}/payment`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ paymentMethod })
  });
  await readJson<{ ok: true }>(response);
}

// Panel de control: ventas, ganancia estimada y detalle de cada venta del
// dia. Sin `date` (YYYY-MM-DD), es hoy.
export async function getSalesSummary(date?: string): Promise<MarketSalesSummary> {
  const query = date ? `?date=${encodeURIComponent(date)}` : "";
  const response = await authFetch(`/market/sales/summary${query}`, { cache: "no-store" });
  return readJson<MarketSalesSummary>(response);
}

// Pagos que salen de la caja (18/12/2026). Con el mismo requestId no se anota dos veces.
export async function createCashPayment(requestId: string, description: string, amount: number): Promise<MarketCashPayment> {
  const response = await authFetch(`/market/cash-payments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requestId, description, amount })
  });
  return (await readJson<{ item: MarketCashPayment }>(response)).item;
}

export async function listCashPayments(): Promise<MarketCashPayment[]> {
  const response = await authFetch(`/market/cash-payments`, { cache: "no-store" });
  return (await readJson<{ items: MarketCashPayment[] }>(response)).items;
}

// Clientes / cuenta corriente: "Fiar" en vez de "Cobrar".
export async function listClients(): Promise<MarketClient[]> {
  const response = await authFetch(`/market/clients`, { cache: "no-store" });
  return readJson<MarketClient[]>(response);
}

export async function createClient(name: string, phone?: string, address?: string): Promise<MarketClient> {
  const response = await authFetch(`/market/clients`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, phone, address })
  });
  return readJson<MarketClient>(response);
}

export async function deleteClient(clientId: number): Promise<void> {
  const response = await authFetch(`/market/clients/${clientId}`, { method: "DELETE" });
  await readJson<{ ok: true }>(response);
}

export async function listAccountEntries(clientId?: number): Promise<MarketAccountEntry[]> {
  const query = clientId ? `?clientId=${clientId}` : "";
  const response = await authFetch(`/market/account-entries${query}`, { cache: "no-store" });
  return readJson<MarketAccountEntry[]>(response);
}

// Fiar: venta y boleta en un solo paso. Con el mismo requestId no se repite.
export async function createCreditSale(requestId: string, clientId: number, items: CartItem[], pointsClientId?: number | null): Promise<MarketAccountEntry & { points?: MarketPointsAward | null }> {
  const response = await authFetch(`/market/credit-sales`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requestId, clientId, items: toSaleItems(items), ...(pointsClientId ? { pointsClientId } : {}) })
  });
  return readJson<MarketAccountEntry & { points?: MarketPointsAward | null }>(response);
}

// Puntos (19/12/2026): clientes de puntos (lista propia, no la de cuenta corriente).
export async function listPointsClients(search = ""): Promise<MarketPointsClient[]> {
  const query = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
  const response = await authFetch(`/market/points/clients${query}`, { cache: "no-store" });
  return (await readJson<{ items: MarketPointsClient[] }>(response)).items;
}

export async function createPointsClient(name: string, phone: string): Promise<MarketPointsClient> {
  const response = await authFetch(`/market/points/clients`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: name.trim(), ...(phone.trim() ? { phone: phone.trim() } : {}) })
  });
  return (await readJson<{ item: MarketPointsClient }>(response)).item;
}

export async function listAccountPayments(): Promise<MarketAccountPayment[]> {
  const response = await authFetch(`/market/account-payments`, { cache: "no-store" });
  return readJson<MarketAccountPayment[]>(response);
}

// Pago total (settle) o parcial de una cuenta.
export async function registerAccountPayment(payment: {
  requestId: string;
  clientId: number;
  amount: number;
  settle: boolean;
}): Promise<{ payment: MarketAccountPayment; balanceAfter: number }> {
  const response = await authFetch(`/market/account-payments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payment)
  });
  return readJson<{ payment: MarketAccountPayment; balanceAfter: number }>(response);
}

export async function getAccountHistory(): Promise<MarketAccountHistory> {
  const response = await authFetch(`/market/account-history`, { cache: "no-store" });
  return readJson<MarketAccountHistory>(response);
}

// ---- Sesion ----

// Una sola sesion por usuario (20/12/2026): 409 al entrar = hay alguien usandola; con force se lo saca.
export class SessionInUseError extends Error {}

async function postLogin(path: string, body: Record<string, unknown>): Promise<{ token: string; user: MarketUser }> {
  const response = await fetch(`${API_BASE_URL}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (response.status === 409) {
    const data = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new SessionInUseError(data?.message ?? "Este usuario ya está adentro en otro equipo.");
  }
  return readJson<{ token: string; user: MarketUser }>(response);
}

// "force" solo viaja cuando es true (asi el pedido normal no cambia).
const withForce = (force: boolean) => (force ? { force: true } : {});

export function loginRequest(username: string, password: string, force = false) {
  return postLogin("/market/auth/login", { username, password, ...withForce(force) });
}

export function operatorLoginRequest(deviceKey: string, force = false) {
  return postLogin("/market/auth/operator", { deviceKey, ...withForce(force) });
}

export function deviceAdminLoginRequest(deviceKey: string, password: string, force = false) {
  return postLogin("/market/auth/device-admin", { deviceKey, password, ...withForce(force) });
}

// Aviso de "sigo abierto". Si otro entro con este usuario, el servidor contesta 401 y se sale.
export async function pingSession(): Promise<void> {
  const token = getToken();
  if (!token) return;
  const response = await fetch(`${API_BASE_URL}/market/session/ping`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  // Solo si la sesion sigue siendo la misma (pudo cambiar mientras tanto en este equipo).
  if (response.status === 401 && getToken() === token) {
    const data = (await response.json().catch(() => null)) as { message?: string } | null;
    clearSession();
    notifySessionExpired(data?.message);
  }
}

export async function cancelSale(saleId: number): Promise<void> {
  await readJson<{ ok: boolean }>(await authFetch(`/market/sales/${saleId}`, { method: "DELETE" }));
}


// Equipo vinculado: el administrador (con su sesion) pide la llave del equipo...
export async function linkDeviceRequest(): Promise<string> {
  const response = await authFetch("/market/auth/device", { method: "POST" });
  return (await readJson<{ deviceKey: string }>(response)).deviceKey;
}

// Cierra una sesion puntual (la del administrador, al pasar a operario).
export async function logoutToken(token: string): Promise<void> {
  await fetch(`${API_BASE_URL}/market/auth/logout`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(() => undefined);
}

export async function logoutRequest(): Promise<void> {
  await authFetch("/market/auth/logout", { method: "POST" }).catch(() => undefined);
}

// Lo que la app necesita al abrir: usuario, turnos configurados y turno abierto (si lo hay).
export async function getMe(): Promise<{ user: MarketUser; shifts: MarketShift[]; currentShift: MarketShiftSession | null }> {
  const response = await authFetch("/market/me", { cache: "no-store" });
  return readJson(response);
}

// ---- Turnos y caja ----

export async function openShift(shiftId: number, openingCash: number): Promise<MarketShiftSession> {
  const response = await authFetch("/market/shifts/open", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ shiftId, openingCash })
  });
  return (await readJson<{ session: MarketShiftSession }>(response)).session;
}

export async function closeShift(countedCash: number, note?: string): Promise<MarketShiftSession> {
  const response = await authFetch("/market/shifts/close", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ countedCash, ...(note ? { note } : {}) })
  });
  return (await readJson<{ session: MarketShiftSession }>(response)).session;
}

export async function saveShifts(names: string[]): Promise<MarketShift[]> {
  const response = await authFetch("/market/shifts", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ shifts: names.map((name) => ({ name })) })
  });
  return (await readJson<{ shifts: MarketShift[] }>(response)).shifts;
}

export async function getShiftReport(sessionId: number): Promise<MarketShiftReport> {
  const response = await authFetch(`/market/shifts/sessions/${sessionId}/report`, { cache: "no-store" });
  return readJson<MarketShiftReport>(response);
}

export async function getShiftsDay(date?: string): Promise<MarketShiftDay> {
  const query = date ? `?date=${encodeURIComponent(date)}` : "";
  const response = await authFetch(`/market/shifts/day${query}`, { cache: "no-store" });
  return readJson<MarketShiftDay>(response);
}

// ---- Mes ----

export async function getMonthReport(month?: string): Promise<MarketMonthReport> {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  const response = await authFetch(`/market/report/month${query}`, { cache: "no-store" });
  return readJson<MarketMonthReport>(response);
}

// ---- Monitoreo ----

export async function getMonitorEvents(sinceId?: number): Promise<MarketEvent[]> {
  const query = sinceId ? `?sinceId=${sinceId}` : "";
  const response = await authFetch(`/market/monitor/events${query}`, { cache: "no-store" });
  return (await readJson<{ events: MarketEvent[] }>(response)).events;
}

export async function getMonitorLive(): Promise<MarketLiveCart[]> {
  const response = await authFetch("/market/monitor/live", { cache: "no-store" });
  return (await readJson<{ carts: MarketLiveCart[] }>(response)).carts;
}

// El operario manda lo que tiene escaneado para que el administrador lo vea en vivo. Nunca
// molesta: si falla, se ignora.
export function pushLiveCart(items: CartItem[]): void {
  void authFetch("/market/live-cart", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items: items.map((item) => ({ name: item.name, quantity: item.quantity, price: item.price })) })
  }).catch(() => undefined);
}
