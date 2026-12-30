export type MarketProductStatus = "active" | "inactive";

export type MarketProduct = {
  id: number;
  name: string;
  barcode: string;
  price: number;
  stock: number;
  imageUrl: string | null;
  status: MarketProductStatus;
  createdAt: string;
  updatedAt: string;
};

export type MarketPaymentMethod = "efectivo" | "tarjeta" | "credito";

export type MarketSale = {
  id: number;
  totalAmount: number;
  itemsCount: number;
  paymentMethod: MarketPaymentMethod;
  createdAt: string;
};

export type CartItem = {
  productId: number;
  name: string;
  price: number;
  quantity: number;
  imageUrl: string | null;
  // Stock del producto del catalogo (las lineas manuales no tienen).
  stock?: number;
  // Codigo desconocido escaneado (si se usara): al editar la linea se crea el producto.
  pendingBarcode?: string | null;
};

// "Panel de control" -- Modo Pro (24/09/2026): ventas, ganancia (30% de
// las ventas) y el detalle de cada venta del dia ("Movimientos").
export type MarketSaleMovementItem = {
  name: string;
  quantity: number;
  // Pedido explicito (24/09/2026): "hacerle click a la venta que muestre
  // en detalle los productos, uno arriba del otro, con el precio".
  unitPrice: number;
  lineTotal: number;
};

export type MarketSaleMovement = {
  id: number;
  displayNumber: number;
  createdAt: string;
  totalAmount: number;
  paymentMethod: MarketPaymentMethod;
  items: MarketSaleMovementItem[];
};

export type MarketAccountPayment = {
  id: number;
  clientId: number;
  amount: number;
  createdAt: string;
  closedByPaymentId: number | null;
  voided: boolean;
};

export type MarketAccountHistory = {
  clients: MarketClient[];
  entries: MarketAccountEntry[];
  payments: MarketAccountPayment[];
};

export type MarketCashBox = {
  sessionId: number;
  shiftName: string;
  userName: string;
  isOpen: boolean;
  openedAt: string;
  closedAt: string | null;
  openingCash: number;
  cashSales: number;
  cardSales: number;
  creditSales: number;
  accountPayments: number;
  cashPayments?: number;
  expectedCash: number;
};

// Pago que salio de la caja (pestana Pagos, 18/12/2026): "Coca-Cola $1500".
export type MarketCashPayment = { id: number; description: string; amount: number; userName: string | null; createdAt: string };

export type MarketPaymentTotals = Record<MarketPaymentMethod, { amount: number; count: number }>;

export type MarketSalesSummary = {
  date: string;
  salesCount: number;
  totalAmount: number;
  // null = el operario no ve la ganancia (el servidor no la manda).
  profitAmount: number | null;
  profitMarginRatio: number | null;
  sales: MarketSaleMovement[];
  // Cobros de cuentas del dia (no suman a las ventas).
  accountPayments?: { id: number; clientName: string; amount: number; createdAt: string }[];
  accountPaymentsAmount?: number;
  byMethod?: MarketPaymentTotals;
  cashBoxes?: MarketCashBox[];
  cashPayments?: MarketCashPayment[];
  shiftClosures?: MarketShiftClosure[];
};

// Cierre de caja como movimiento del Panel (30/12/2026).
export type MarketShiftClosure = {
  sessionId: number;
  shiftName: string;
  userName: string;
  closedAt: string;
  expectedCash: number;
  countedCash: number | null;
  difference: number | null;
};

// Clientes / cuenta corriente (06/10/2026): venta a credito ligada a un
// cliente. El saldo es siempre la suma de sus boletas (account entries)
// abiertas -- no hay un numero de saldo guardado aparte.
export type MarketClient = {
  id: number;
  name: string;
  phone: string | null;
  address: string | null;
  createdAt: string;
  deletedAt?: string | null;
};

export type MarketAccountEntryItem = {
  productName: string;
  quantity: number;
  unitPrice: number;
};

export type MarketAccountEntry = {
  id: number;
  clientId: number;
  saleId: number | null;
  total: number;
  items: MarketAccountEntryItem[];
  createdAt: string;
  closedByPaymentId: number | null;
  voided: boolean;
};

// ---- Sesion, turnos, mes y monitoreo (Logic Lab Market, 18/12/2026) ----

export type MarketRole = "admin" | "operario";
export type MarketFeature = "sell" | "stock" | "account" | "panel" | "month" | "shifts" | "monitor" | "points";

export type MarketUser = {
  userId: number;
  username: string;
  fullName: string | null;
  role: MarketRole;
  tenantId: number;
  tenantSlug: string;
  tenantName: string;
  plan: string;
  features: MarketFeature[];
};

export type MarketShift = { id: number; name: string; sortOrder: number; active: boolean };

export type MarketShiftSession = {
  id: number;
  shiftId: number | null;
  shiftName: string;
  userId: number;
  userName: string;
  openingCash: number;
  openedAt: string;
  closedAt: string | null;
  countedCash: number | null;
  expectedCash: number | null;
  difference: number | null;
};

export type MarketShiftDaySession = MarketShiftSession & {
  cashSales: number;
  cardSales: number;
  creditSales: number;
  accountPayments: number;
  liveExpected: number;
};

export type MarketShiftDay = { date: string; sessions: MarketShiftDaySession[] };

// Ticket de cierre de caja de un turno (19/12/2026).
export type MarketShiftReport = {
  session: MarketShiftSession;
  note: string | null;
  expectedCash: number;
  cash: { total: number; count: number };
  card: { total: number; count: number };
  credit: { total: number; count: number };
  cashPayments: MarketCashPayment[];
  cashPaymentsTotal: number;
  credits: { clientName: string; amount: number }[];
  accountPayments: { clientName: string; amount: number }[];
  accountPaymentsTotal: number;
  totalOwed: number;
};

export type MarketMonthDay = { date: string; salesCount: number; totalAmount: number };

export type MarketMonthReport = {
  month: string;
  days: MarketMonthDay[];
  salesCount: number;
  totalAmount: number;
  profitAmount: number;
  profitMarginRatio: number;
};

export type MarketEvent = { id: number; kind: string; summary: string; userName: string | null; createdAt: string };

export type MarketLiveCart = {
  userName: string;
  items: { name: string; quantity: number; price: number }[];
  updatedAt: string;
};

// Puntos (19/12/2026): clientes de puntos, separados de los de cuenta corriente.
export type MarketPointsClient = { id: number; name: string; phone: string | null; points: number; createdAt: string };
// Lo que paso con los puntos en una venta (va al ticket): "Tenia 20, sumo +5, ahora 25".
export type MarketPointsAward = { clientId: number; clientName: string; before: number; added: number; after: number };
