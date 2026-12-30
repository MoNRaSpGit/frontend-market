import { useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { createCreditSale, createProduct, createSale, findProductByBarcode, listClients, normalizeBarcode, pushLiveCart, updateProduct } from "./market.api";
import { TenantLogo } from "./components/TenantLogo";
import { CloseShiftModal } from "./components/CloseShiftModal";
import { HeaderMenu } from "./components/HeaderMenu";
import { ManualProductModal } from "./components/ManualProductModal";
import { ScannerCart } from "./components/ScannerCart";
import { ScannerCheckout } from "./components/ScannerCheckout";
import { ScannerInput } from "./components/ScannerInput";
import { StockScreen } from "./screens/StockScreen";
import { ScannerQuickAddModal } from "./components/ScannerQuickAddModal";
import { SelectClientModal } from "./components/SelectClientModal";
import { useMarketCart } from "./hooks/useMarketCart";
import { createRequestKeeper } from "./market.account";
import type { CartItem, MarketClient, MarketPaymentMethod, MarketPointsAward, MarketPointsClient, MarketShift, MarketShiftSession, MarketUser } from "./market.types";
import { printSaleTicket } from "./services/market.print";
import { TICKET_BRAND } from "./services/market.ticketImage";
import { TENANT_TICKET_BRANDS, ticketStoreName } from "./tenantBrands";
import { ClientesScreen } from "./screens/ClientesScreen";
import { MarketDashboardScreen } from "./screens/MarketDashboardScreen";
import { PagosScreen } from "./screens/PagosScreen";
import { PuntosScreen } from "./screens/PuntosScreen";
import { MonitorScreen } from "./screens/MonitorScreen";
import { MonthScreen } from "./screens/MonthScreen";
import { ShiftsScreen } from "./screens/ShiftsScreen";
import { setAppBusy } from "../../shared/state/appActivity";

// Logic Lab Market (18/12/2026): version completa -- escaner, carrito, cobrar (con ticket), fiar a
// cuenta corriente, clientes, stock; y para el administrador: panel de control, mes, turnos y
// cierre de caja, monitoreo. Las pestañas dependen del ROL (administrador / operario) y del PLAN
// del comercio (user.features). El servidor verifica ambas cosas; aca solo se esconde lo que no va.
type MarketTopTab = "productos" | "stock" | "panel" | "pagos" | "puntos" | "clientes" | "mes" | "turnos" | "monitoreo";

// Productos sin codigo (18/12/2026, pedido explicito): en vez de "Producto Manual", 4 botones. El nombre
// del boton es el que sale en la venta y en el ticket ("Fruta y verdura $120").
const MANUAL_CATEGORIES = ["Fruta y verdura", "Carne", "Pan", "Otros"];

const NOT_FOUND_MESSAGE = "Producto no encontrado.";
// Atajo de teclado: cualquiera de las 4 flechas abre "Producto manual". Arriba
// y abajo abren incluso escribiendo; izquierda y derecha se dejan para mover
// el cursor dentro de un campo de texto.
const DOMINANT_ARROW_KEYS = new Set(["ArrowUp", "ArrowDown"]);
const ARROW_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
// Una sola caja (Caja 1).
const SINGLE_REGISTER = [1];

const ACTIVE_TAB_STORAGE_KEY = "market-active-top-tab";

// Pestañas siempre a la vista arriba a la derecha (el resto va en el menu).
const QUICK_TABS: MenuId[] = ["productos", "clientes"];

// Acciones del menu que no son pestañas.
type MenuId = MarketTopTab | "__cerrar-turno" | "__salir";

// Secciones del menu de arriba a la derecha, segun rol y plan.
function buildMenuItems(user: MarketUser): { id: MenuId; label: string }[] {
  const has = (feature: MarketUser["features"][number]) => user.features.includes(feature);
  const isAdmin = user.role === "admin";
  const items: { id: MenuId; label: string }[] = [{ id: "productos", label: "Productos" }];
  if (has("stock")) items.push({ id: "stock", label: "Stock" });
  if (has("account")) items.push({ id: "clientes", label: "Clientes" });
  // El operario ve el panel pero sin la ganancia (el servidor se la oculta).
  if (has("panel")) items.push({ id: "panel", label: "Panel de control" });
  // Pagos que salen de la caja (18/12/2026): los anota quien este vendiendo.
  if (has("sell")) items.push({ id: "pagos", label: "Pagos" });
  // Puntos (19/12/2026): clientes que juntan puntos (lista propia, no la de cuenta corriente).
  if (has("points")) items.push({ id: "puntos", label: "Puntos" });
  if (isAdmin && has("month")) items.push({ id: "mes", label: "Mes" });
  if (isAdmin && has("shifts")) items.push({ id: "turnos", label: "Turnos y caja" });
  if (isAdmin && has("monitor")) items.push({ id: "monitoreo", label: "Monitoreo" });
  if (!isAdmin && has("shifts")) items.push({ id: "__cerrar-turno", label: "Cerrar turno" });
  items.push({ id: "__salir", label: "Salir" });
  return items;
}

function loadStoredTopTab(allowed: MenuId[]): MarketTopTab | null {
  try {
    const stored = window.localStorage.getItem(ACTIVE_TAB_STORAGE_KEY);
    return stored && allowed.includes(stored as MenuId) && !stored.startsWith("__") ? (stored as MarketTopTab) : null;
  } catch {
    return null;
  }
}

type MarketHomePageProps = {
  user: MarketUser;
  shifts: MarketShift[];
  currentShift: MarketShiftSession | null;
  onShiftsChange: (shifts: MarketShift[]) => void;
  onLogout: () => void;
};

export function MarketHomePage({ user, shifts, currentShift, onShiftsChange, onLogout }: MarketHomePageProps) {
  const menuItems = buildMenuItems(user);
  const [barcodeInput, setBarcodeInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [focusSignal, setFocusSignal] = useState(0);
  const [quickAddBarcode, setQuickAddBarcode] = useState<string | null>(null);
  // Categoria del producto sin codigo que se esta cargando (null = ventanita cerrada).
  const [manualCategory, setManualCategory] = useState<string | null>(null);
  // Puntos (19/12/2026): cliente de puntos elegido en la ventana de cobro (se suelta al terminar la venta).
  const [pointsClient, setPointsClient] = useState<MarketPointsClient | null>(null);
  const isManualOpen = manualCategory !== null;
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [activeTopTab, setActiveTopTab] = useState<MarketTopTab>(() => loadStoredTopTab(menuItems.map((item) => item.id)) ?? "productos");
  const [fiarClients, setFiarClients] = useState<MarketClient[] | null>(null);
  const [isFiarSubmitting, setIsFiarSubmitting] = useState(false);
  const [isClosingShift, setIsClosingShift] = useState(false);
  const creditRequest = useRef(createRequestKeeper());

  const { cartItems, lastScannedProductId, addProduct, addManualItem, addOne, removeOne, updateItem, clearCart, total } =
    useMarketCart(SINGLE_REGISTER);

  // Monitoreo en vivo: lo que el usuario tiene escaneado se le manda al servidor (en memoria, no se
  // guarda) para que el administrador lo vea. Con una breve espera para no mandar cada toque.
  const monitorEnabled = user.features.includes("monitor");
  const lastLiveCount = useRef(0);
  useEffect(() => {
    if (!monitorEnabled) return;
    // Un carrito que ya estaba vacio y sigue vacio no necesita avisar nada.
    if (!cartItems.length && lastLiveCount.current === 0) return;
    const timeoutId = window.setTimeout(() => {
      lastLiveCount.current = cartItems.length;
      pushLiveCart(cartItems);
    }, 700);
    return () => window.clearTimeout(timeoutId);
  }, [cartItems, monitorEnabled]);

  // El ticket sale con la marca del comercio de la sesion (cada cliente la suya: nombre, telefono y logo).
  useEffect(() => {
    const brand = TENANT_TICKET_BRANDS[user.tenantSlug] ?? {};
    TICKET_BRAND.name = brand.logoHasName ? "" : ticketStoreName(user.tenantSlug, user.tenantName).toUpperCase();
    TICKET_BRAND.phone = brand.phone ?? "";
    TICKET_BRAND.logoFile = brand.logoFile ?? "";
  }, [user.tenantName, user.tenantSlug]);

  function handleMenuSelect(id: MenuId) {
    if (id === "__salir") {
      onLogout();
    } else if (id === "__cerrar-turno") {
      setIsClosingShift(true);
    } else {
      setActiveTopTab(id);
    }
  }

  useEffect(() => {
    try {
      window.localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, activeTopTab);
    } catch {
      // ignore
    }
  }, [activeTopTab]);

  // Al cerrarse cualquier modal, el foco vuelve al campo del escaner para
  // seguir escaneando sin tocar nada.
  useEffect(() => {
    if (!isCheckoutOpen && !quickAddBarcode && !isManualOpen && editingProductId === null && fiarClients === null) {
      setFocusSignal((signal) => signal + 1);
    }
  }, [isCheckoutOpen, quickAddBarcode, isManualOpen, editingProductId, fiarClients]);

  // Al volver a "Productos", el cursor queda en el campo del escaner.
  useEffect(() => {
    if (activeTopTab === "productos") {
      setFocusSignal((signal) => signal + 1);
    }
  }, [activeTopTab]);

  // Le avisa a AppUpdateNotice si es seguro actualizar solo: "ocupada" =
  // hay un modal abierto o productos cargados en el carrito.
  const hasPendingProducts = cartItems.length > 0;
  useEffect(() => {
    setAppBusy(hasPendingProducts || isCheckoutOpen || !!quickAddBarcode || isManualOpen || editingProductId !== null);
    return () => setAppBusy(false);
  }, [hasPendingProducts, isCheckoutOpen, quickAddBarcode, isManualOpen, editingProductId]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (activeTopTab !== "productos" || !ARROW_KEYS.has(event.key)) return;

      const target = event.target as HTMLElement | null;
      const isEditable =
        !!target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      if (isEditable && !DOMINANT_ARROW_KEYS.has(event.key)) return;

      if (isCheckoutOpen || quickAddBarcode || editingProductId !== null || fiarClients !== null) return;

      event.preventDefault();
      setManualCategory("Otros");
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeTopTab, isCheckoutOpen, quickAddBarcode, editingProductId, fiarClients]);

  function handleEmptyEnter() {
    if (!cartItems.length) return;
    setIsCheckoutOpen(true);
  }

  function handleRemoveOne(productId: number) {
    removeOne(productId);
    setFocusSignal((signal) => signal + 1);
  }

  function handleAddOne(productId: number) {
    addOne(productId);
    setFocusSignal((signal) => signal + 1);
  }

  // Escanear: si el codigo existe se suma al carrito; si no, se abre el alta
  // rapida para cargarlo (nombre y precio) y queda en el carrito.
  async function handleSearch(barcode: string) {
    setIsLoading(true);
    setError("");

    try {
      const response = await findProductByBarcode(barcode);
      addProduct(response.item);
    } catch (searchError) {
      const message = searchError instanceof Error ? searchError.message : "No se pudo buscar el producto.";
      if (message === NOT_FOUND_MESSAGE) {
        setQuickAddBarcode(normalizeBarcode(barcode));
      } else {
        setError(message);
      }
    } finally {
      setIsLoading(false);
      setBarcodeInput("");
    }
  }

  async function handleQuickAddConfirm(name: string, price: number, stock: number) {
    if (!quickAddBarcode) return false;

    try {
      const response = await createProduct(quickAddBarcode, name, price, stock);
      addProduct(response.item);
      setQuickAddBarcode(null);
      setFocusSignal((signal) => signal + 1);
      return true;
    } catch (createError) {
      toast.error(createError instanceof Error ? createError.message : "No se pudo guardar el producto.");
      return false;
    }
  }

  // Editar nombre/precio de un producto del carrito: se guarda en el catalogo.
  async function handleEditCartItem(productId: number, changes: { name: string; price: number; stock?: number }) {
    // Ids negativos o cero son lineas manuales locales (sin producto en el
    // catalogo): solo se actualiza el carrito.
    if (productId <= 0) {
      updateItem(productId, changes);
      return true;
    }

    try {
      await updateProduct(productId, changes.name, changes.price, changes.stock);
      updateItem(productId, changes);
      toast.success("Producto actualizado.");
      return true;
    } catch (updateError) {
      toast.error(updateError instanceof Error ? updateError.message : "No se pudo guardar el producto.");
      return false;
    }
  }

  function handleManualConfirm(price: number) {
    addManualItem(price, manualCategory ?? "Otros");
    setManualCategory(null);
  }

  // Imprime el ticket aparte, sin esperar: un problema de impresora nunca traba la venta.
  function printTicketAsync(items: CartItem[], total: number, paymentMethod: MarketPaymentMethod, points: MarketPointsAward | null = null) {
    void printSaleTicket({
      externalId: `market-${Date.now()}`,
      chargedAtIso: new Date().toISOString(),
      paymentMethod,
      items,
      total,
      points
    }).catch((printError) => {
      toast.error(printError instanceof Error ? `No se pudo imprimir: ${printError.message}` : "No se pudo imprimir el ticket.");
    });
  }

  // Puntos (19/12/2026): aviso en pantalla y el cliente de puntos se suelta para la proxima venta.
  function announcePoints(points: MarketPointsAward | null) {
    if (pointsClient && !points) toast.error("La venta quedó hecha, pero no se pudieron sumar los puntos.");
    if (points) toast.success(`⭐ ${points.clientName}: tenía ${points.before}, sumó +${points.added}, ahora ${points.after}.`);
    setPointsClient(null);
  }

  // Cobrar (18/12/2026): el medio de pago se elige en el modal y el ticket sale de una. Efectivo y
  // POS cobran y listo; Cuenta corriente abre el selector de cliente (y al confirmar, imprime).
  async function handleCharge(method: MarketPaymentMethod) {
    if (method === "credito") {
      await handleOpenFiar();
      return true;
    }
    try {
      const ticketItems = cartItems;
      const ticketTotal = total;
      const result = await createSale(cartItems, method, pointsClient?.id ?? null);
      clearCart();
      toast.success("Venta confirmada.");
      announcePoints(result.points ?? null);
      printTicketAsync(ticketItems, ticketTotal, method, result.points ?? null);
      return true;
    } catch (chargeError) {
      toast.error(chargeError instanceof Error ? chargeError.message : "No se pudo confirmar la venta.");
      return false;
    }
  }

  // Cuenta corriente: venta y boleta se guardan juntas.
  async function handleOpenFiar() {
    try {
      const clients = await listClients();
      setFiarClients(clients);
    } catch (fiarError) {
      toast.error(fiarError instanceof Error ? fiarError.message : "No se pudieron cargar los clientes.");
    }
  }

  async function handleConfirmFiar(clientId: number) {
    setIsFiarSubmitting(true);
    try {
      // Misma venta + mismo cliente = mismo identificador: reintentar despues
      // de un corte no la anota dos veces.
      const requestId = creditRequest.current.idFor(
        JSON.stringify([clientId, cartItems.map((item) => [item.productId, item.name, item.price, item.quantity])])
      );
      const ticketItems = cartItems;
      const ticketTotal = total;
      const entry = await createCreditSale(requestId, clientId, cartItems, pointsClient?.id ?? null);
      creditRequest.current.done();
      clearCart();
      setFiarClients(null);
      toast.success("Venta a cuenta corriente registrada.");
      announcePoints(entry.points ?? null);
      printTicketAsync(ticketItems, ticketTotal, "credito", entry.points ?? null);
    } catch (chargeError) {
      toast.error(chargeError instanceof Error ? chargeError.message : "No se pudo registrar la venta a credito.");
    } finally {
      setIsFiarSubmitting(false);
    }
  }

  return (
    <main className={activeTopTab === "clientes" ? "market-shell market-shell--wide" : "market-shell"}>
      <header className="market-header market-header--with-nav">
        <span className="market-kicker">
          <TenantLogo slug={user.tenantSlug} name={user.tenantName} />
          <small className="market-kicker__user">
            {user.fullName || user.username}
            {currentShift ? ` · ${currentShift.shiftName}` : ""}
          </small>
        </span>

        <div className="market-header-right">
          {/* Productos y Clientes quedan a la vista como pestañas; el resto, en el menu. */}
          <nav className="market-header-nav" role="tablist" aria-label="Secciones principales">
            {menuItems
              .filter((item) => QUICK_TABS.includes(item.id))
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTopTab === item.id}
                  className={activeTopTab === item.id ? "market-header-nav-tab is-active" : "market-header-nav-tab"}
                  onClick={() => handleMenuSelect(item.id)}
                >
                  {item.label}
                </button>
              ))}
          </nav>
          <HeaderMenu
            items={menuItems.filter((item) => !QUICK_TABS.includes(item.id))}
            activeId={activeTopTab}
            onSelect={handleMenuSelect}
          />
        </div>
      </header>

      {isClosingShift && currentShift ? (
        <CloseShiftModal sessionId={currentShift.id} shiftName={currentShift.shiftName} storeName={ticketStoreName(user.tenantSlug, user.tenantName)} onCancel={() => setIsClosingShift(false)} onClosed={onLogout} />
      ) : null}

      {activeTopTab === "clientes" ? (
        <ClientesScreen onClose={() => setActiveTopTab("productos")} isAdmin={user.role === "admin"} />
      ) : activeTopTab === "stock" ? (
        <StockScreen tenantSlug={user.tenantSlug} />
      ) : activeTopTab === "panel" ? (
        <MarketDashboardScreen storeName={ticketStoreName(user.tenantSlug, user.tenantName)} isAdmin={user.role === "admin"} />
      ) : activeTopTab === "pagos" ? (
        <PagosScreen />
      ) : activeTopTab === "puntos" ? (
        <PuntosScreen />
      ) : activeTopTab === "mes" ? (
        <MonthScreen />
      ) : activeTopTab === "turnos" ? (
        <ShiftsScreen shifts={shifts} storeName={ticketStoreName(user.tenantSlug, user.tenantName)} onShiftsChange={onShiftsChange} />
      ) : activeTopTab === "monitoreo" ? (
        <MonitorScreen />
      ) : (
        <>
          <ScannerInput
            value={barcodeInput}
            onChange={setBarcodeInput}
            onSubmit={handleSearch}
            onEmptyEnter={handleEmptyEnter}
            isLoading={isLoading}
            error={error}
            focusSignal={focusSignal}
          />

          <div className="market-manual-categories">
            {MANUAL_CATEGORIES.map((category) => (
              <button key={category} type="button" className="market-manual-btn market-manual-btn--category" onClick={() => setManualCategory(category)}>
                {category}
              </button>
            ))}
          </div>

          {cartItems.length ? (
            <>
              <ScannerCart
                items={cartItems}
                lastScannedProductId={lastScannedProductId}
                onAddOne={handleAddOne}
                onRemoveOne={handleRemoveOne}
                onEdit={handleEditCartItem}
                editingProductId={editingProductId}
                onSetEditingProductId={setEditingProductId}
              />
              <ScannerCheckout
                total={total}
                isOpen={isCheckoutOpen}
                onOpen={() => setIsCheckoutOpen(true)}
                onClose={() => setIsCheckoutOpen(false)}
                onCharge={handleCharge}
                pointsEnabled={user.features.includes("points")}
                pointsClient={pointsClient}
                onPointsClientChange={setPointsClient}
              />
            </>
          ) : (
            <section className="market-empty-state">
              <p>Todavia no escaneaste ningun producto.</p>
            </section>
          )}

          {quickAddBarcode ? (
            <ScannerQuickAddModal barcode={quickAddBarcode} onClose={() => setQuickAddBarcode(null)} onConfirm={handleQuickAddConfirm} />
          ) : null}

          {isManualOpen ? (
            <ManualProductModal title={manualCategory ?? "Otros"} onClose={() => setManualCategory(null)} onConfirm={handleManualConfirm} />
          ) : null}

          {fiarClients !== null ? (
            <SelectClientModal
              clients={fiarClients}
              total={total}
              isSubmitting={isFiarSubmitting}
              onClose={() => setFiarClients(null)}
              onConfirm={handleConfirmFiar}
            />
          ) : null}
        </>
      )}
    </main>
  );
}
