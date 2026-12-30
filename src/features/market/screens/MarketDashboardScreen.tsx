import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { cancelSale, changeSalePayment, getSalesSummary, getShiftReport } from "../market.api";
import { formatAccountAmount } from "../market.account";
import type { MarketCashPayment, MarketSalesSummary, MarketSaleMovement, MarketShiftClosure, MarketShiftReport } from "../market.types";
import { CloseRows } from "../components/CloseRows";
import { buildCloseRows, printCloseTicket } from "../services/market.closeTicket";
import { printSaleTicketByQz } from "../services/market.qzPrint";

// "Panel de control" -- Modo Pro (24/09/2026, pedido explicito): "las
// ventas, o sea la suma de las ventas, y al lado la ganancia que seria
// un 30% de esa venta, y luego un sector que diga movimientos que es el
// que va a mostrar las ventas realizadas... venta #1, articulo, leche,
// pan, etc". Por ahora muestra el dia de hoy (sin selector de fecha
// todavia -- se puede agregar despues si hace falta).
function formatCurrency(amount: number) {
  return new Intl.NumberFormat("es-UY", {
    style: "currency",
    currency: "UYU",
    maximumFractionDigits: 0
  }).format(amount);
}

function formatTime(isoDate: string) {
  return new Date(isoDate).toLocaleTimeString("es-UY", {
    timeZone: "America/Montevideo",
    hour: "2-digit",
    minute: "2-digit"
  });
}

// Mostrar solo las primeras 5 y esconder el resto detras de un boton
// (24/09/2026, pedido explicito: "muy similar al panel de control de el
// Joker") -- mismo patron que JokerPanelScreen: una constante, un
// booleano showAll, slice, y un boton "Ver todos"/"Ver menos" al lado
// del titulo de la seccion, solo si hay algo escondido.
const MOVEMENTS_PREVIEW_COUNT = 5;

// hideAccountPayments (15/12/2026): el Panel de control del Mostrador no
// muestra cobros de cuentas (pedido explicito); el del Pro si.
export function MarketDashboardScreen({ hideAccountPayments = false, isAdmin = false, storeName }: { hideAccountPayments?: boolean; isAdmin?: boolean; storeName: string }) {
  const [summary, setSummary] = useState<MarketSalesSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showAllMovements, setShowAllMovements] = useState(false);
  // Detalle de una venta (24/09/2026, pedido explicito): "hacerle click a
  // la venta que muestre en detalle los productos, uno arriba del otro,
  // con el precio". Cada venta se abre/cierra independiente de las
  // demas -- un Set en vez de "solo una a la vez".
  const [expandedSaleIds, setExpandedSaleIds] = useState<Set<number>>(new Set());
  // Reimprimir desde el panel (pedido explicito): "por si se me escapa
  // imprimir, poder ir a la venta que hice y reimprimir" -- reusa el
  // mismo camino que ya usa el cobro en Modo Pro (solo QZ, sin el
  // fallback RawBT/WebUSB de la version no-Pro).
  const [reprintingSaleId, setReprintingSaleId] = useState<number | null>(null);
  // Cambiar medio de pago (19/12/2026): el cliente dijo "efectivo" y termino pagando con POS (o al reves).
  const [changingSaleId, setChangingSaleId] = useState<number | null>(null);

  // Eliminar una venta mal hecha (20/12/2026): solo el administrador, con confirmacion.
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingSaleId, setDeletingSaleId] = useState<number | null>(null);

  async function handleDelete(sale: MarketSaleMovement) {
    if (deletingSaleId !== null) return;
    setDeletingSaleId(sale.id);
    try {
      await cancelSale(sale.id);
      setSummary(await getSalesSummary());
      toast.success(`Venta #${sale.displayNumber} eliminada.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo eliminar la venta.");
    } finally {
      setDeletingSaleId(null);
      setConfirmDeleteId(null);
    }
  }

  async function handleChangePayment(event: React.MouseEvent, sale: MarketSaleMovement) {
    event.stopPropagation();
    if (changingSaleId !== null) return;
    const next = sale.paymentMethod === "efectivo" ? "tarjeta" : "efectivo";
    setChangingSaleId(sale.id);
    try {
      await changeSalePayment(sale.id, next);
      // Sin tapar la pantalla: se vuelve a leer el resumen (totales, caja y movimientos).
      setSummary(await getSalesSummary());
      toast.success(`Venta #${sale.displayNumber}: ahora figura en ${next === "tarjeta" ? "POS" : "Efectivo"}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo cambiar el medio de pago.");
    } finally {
      setChangingSaleId(null);
    }
  }

  function handleReprint(event: React.MouseEvent, sale: MarketSaleMovement) {
    event.stopPropagation();
    if (reprintingSaleId !== null) return;
    setReprintingSaleId(sale.id);
    printSaleTicketByQz({
      externalId: `market-${sale.id}-reimpresion-${Date.now()}`,
      chargedAtIso: sale.createdAt,
      paymentMethod: sale.paymentMethod,
      items: sale.items.map((item) => ({
        productId: 0,
        name: item.name,
        price: item.unitPrice,
        quantity: item.quantity,
        imageUrl: null
      })),
      total: sale.totalAmount
    })
      .then(() => toast.success(`Venta #${sale.displayNumber} reimpresa.`))
      .catch((error) => toast.error(error instanceof Error ? `No se pudo reimprimir: ${error.message}` : "No se pudo reimprimir el ticket."))
      .finally(() => setReprintingSaleId(null));
  }

  function toggleSaleDetail(saleId: number) {
    setExpandedSaleIds((current) => {
      const next = new Set(current);
      if (next.has(saleId)) {
        next.delete(saleId);
      } else {
        next.add(saleId);
      }
      return next;
    });
  }

  function loadSummary() {
    setIsLoading(true);
    setLoadError(null);
    return getSalesSummary()
      .then(setSummary)
      .catch((error) => {
        const message = error instanceof Error ? error.message : "No se pudo cargar el panel.";
        setLoadError(message);
        toast.error(message);
      })
      .finally(() => setIsLoading(false));
  }

  useEffect(() => {
    void loadSummary();
  }, []);

  if (isLoading) {
    return <p className="market-scanner-status">Cargando panel...</p>;
  }

  if (loadError || !summary) {
    return (
      <section className="market-empty-state">
        <p>No se pudo cargar el panel: {loadError}</p>
        <button type="button" className="market-manual-btn" onClick={loadSummary}>
          Reintentar
        </button>
      </section>
    );
  }

  return (
    <div className="market-dashboard">
      <p className="market-dashboard-date">Hoy, {summary.date}</p>

      {(() => {
        // Caja = la de los turnos ABIERTOS (el operario ve la suya; el administrador, la suma de las abiertas).
        // Caja actual = caja inicial + efectivo + cobros de cuenta (POS y cuenta corriente no entran en la caja).
        const openBoxes = (summary.cashBoxes ?? []).filter((box) => box.isOpen);
        const hasBox = openBoxes.length > 0;
        const openingCash = openBoxes.reduce((sum, box) => sum + box.openingCash, 0);
        const currentCash = openBoxes.reduce((sum, box) => sum + box.expectedCash, 0);
        const boxHint = hasBox ? openBoxes.map((box) => box.shiftName).join(" + ") : "Sin turno abierto";
        const byMethod = summary.byMethod;
        return (
          <div className="market-dashboard-stats market-dashboard-stats--grid">
            <div className="market-dashboard-stat">
              <span className="market-dashboard-stat__label">Ventas</span>
              <strong className="market-dashboard-stat__value">{formatCurrency(summary.totalAmount)}</strong>
              <span className="market-dashboard-stat__hint">{summary.salesCount} venta(s)</span>
            </div>
            {/* Operario: la cajita queda vacia (el servidor no le manda la ganancia), para no desarmar la grilla. */}
            {summary.profitAmount === null ? (
              <div className="market-dashboard-stat" aria-hidden="true" />
            ) : (
              <div className="market-dashboard-stat market-dashboard-stat--profit">
                <span className="market-dashboard-stat__label">Ganancia ({Math.round((summary.profitMarginRatio ?? 0) * 100)}%)</span>
                <strong className="market-dashboard-stat__value">{formatCurrency(summary.profitAmount)}</strong>
                <span className="market-dashboard-stat__hint">Estimada</span>
              </div>
            )}
            <div className="market-dashboard-stat">
              <span className="market-dashboard-stat__label">Caja inicial</span>
              <strong className="market-dashboard-stat__value">{hasBox ? formatCurrency(openingCash) : "—"}</strong>
              <span className="market-dashboard-stat__hint">{boxHint}</span>
            </div>
            <div className="market-dashboard-stat">
              <span className="market-dashboard-stat__label">Caja actual</span>
              <strong className="market-dashboard-stat__value">{hasBox ? formatCurrency(currentCash) : "—"}</strong>
              <span className="market-dashboard-stat__hint">
                {(summary.cashPayments ?? []).length > 0
                  ? `Inicial + efectivo − pagos (${formatCurrency((summary.cashPayments ?? []).reduce((sum, item) => sum + item.amount, 0))})`
                  : "Inicial + efectivo"}
              </span>
            </div>
            {byMethod ? (
              <>
                <div className="market-dashboard-stat market-dashboard-stat--cash">
                  <span className="market-dashboard-stat__label">Efectivo</span>
                  <strong className="market-dashboard-stat__value">{formatCurrency(byMethod.efectivo.amount)}</strong>
                  <span className="market-dashboard-stat__hint">{byMethod.efectivo.count} venta(s)</span>
                </div>
                <div className="market-dashboard-stat market-dashboard-stat--pos">
                  <span className="market-dashboard-stat__label">POS</span>
                  <strong className="market-dashboard-stat__value">{formatCurrency(byMethod.tarjeta.amount)}</strong>
                  <span className="market-dashboard-stat__hint">{byMethod.tarjeta.count} venta(s)</span>
                </div>
                {hideAccountPayments ? null : (
                  <div className="market-dashboard-stat market-dashboard-stat--wide">
                    <span className="market-dashboard-stat__label">Cuenta corriente</span>
                    <strong className="market-dashboard-stat__value">{formatCurrency(byMethod.credito.amount)}</strong>
                    <span className="market-dashboard-stat__hint">
                      {byMethod.credito.count} venta(s) · Cobrado hoy: {formatAccountAmount(summary.accountPaymentsAmount ?? 0)}
                    </span>
                  </div>
                )}
              </>
            ) : null}
          </div>
        );
      })()}

      {!hideAccountPayments && summary.accountPayments?.length ? (
        <>
          <div className="market-dashboard-section-header">
            <h2 className="market-dashboard-section-title">Cobros de hoy</h2>
          </div>
          <ul className="market-dashboard-movements">
            {summary.accountPayments.map((payment) => (
              <li key={payment.id} className="market-dashboard-movement">
                <div className="market-dashboard-movement__header">
                  <span className="market-dashboard-movement__time">{formatTime(payment.createdAt)}</span>
                  <span>{payment.clientName}</span>
                  <strong className="market-dashboard-movement__total">{formatAccountAmount(payment.amount)}</strong>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {(() => {
        // La numeracion "Venta #1, #2..." va en orden cronologico (la
        // que ya trae summary.sales), pero para MOSTRAR se invierte --
        // la mas reciente primero, igual que en Joker -- asi el recorte
        // de 5 muestra lo que acaba de pasar, no lo mas viejo del dia.
        // 18/12/2026: los pagos (pestaña Pagos) van mezclados con las ventas, por hora, con franja roja.
        type Movement = { kind: "sale"; at: string; sale: MarketSaleMovement } | { kind: "payment"; at: string; payment: MarketCashPayment } | { kind: "closure"; at: string; closure: MarketShiftClosure };
        const recentFirst: Movement[] = [
          ...summary.sales.map((sale) => ({ kind: "sale" as const, at: sale.createdAt, sale })),
          ...(summary.cashPayments ?? []).map((payment) => ({ kind: "payment" as const, at: payment.createdAt, payment })),
          // Cierres de caja (30/12/2026): un movimiento mas; al tocarlo se ve todo el detalle.
          ...(summary.shiftClosures ?? []).map((closure) => ({ kind: "closure" as const, at: closure.closedAt, closure }))
        ].sort((a, b) => b.at.localeCompare(a.at));
        const hasHiddenMovements = recentFirst.length > MOVEMENTS_PREVIEW_COUNT;
        const visibleMovements = showAllMovements ? recentFirst : recentFirst.slice(0, MOVEMENTS_PREVIEW_COUNT);

        return (
          <>
            <div className="market-dashboard-section-header">
              <h2 className="market-dashboard-section-title">Movimientos</h2>
              {hasHiddenMovements ? (
                <button type="button" className="market-dashboard-toggle-btn" onClick={() => setShowAllMovements((current) => !current)}>
                  {showAllMovements ? "Ver menos" : "Ver todos"}
                </button>
              ) : null}
            </div>

            {visibleMovements.length ? (
              <ul className="market-dashboard-movements">
                {visibleMovements.map((movement) => {
                  if (movement.kind === "payment") {
                    const payment = movement.payment;
                    return (
                      <li key={"pago-" + payment.id} className="market-dashboard-movement market-dashboard-movement--payment">
                        <div className="market-dashboard-movement__header">
                          <span className="market-dashboard-movement__badge market-dashboard-movement__badge--payment">Pago</span>
                          <span className="market-dashboard-movement__time">{formatTime(payment.createdAt)}</span>
                          <strong className="market-dashboard-movement__total market-pagos__amount">− {formatCurrency(payment.amount)}</strong>
                        </div>
                        <p className="market-dashboard-movement__items">{payment.description}</p>
                      </li>
                    );
                  }
                  if (movement.kind === "closure") return <ClosureMovement key={"cierre-" + movement.closure.sessionId} closure={movement.closure} storeName={storeName} />;
                  const sale = movement.sale;
                  const isExpanded = expandedSaleIds.has(sale.id);
                  return (
                    <li
                      key={sale.id}
                      className={isExpanded ? "market-dashboard-movement is-expanded" : "market-dashboard-movement"}
                      role="button"
                      tabIndex={0}
                      aria-expanded={isExpanded}
                      onClick={() => toggleSaleDetail(sale.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          toggleSaleDetail(sale.id);
                        }
                      }}
                    >
                      <div className="market-dashboard-movement__header">
                        <span className={isExpanded ? "market-dashboard-movement__chevron is-open" : "market-dashboard-movement__chevron"}>
                          ›
                        </span>
                        <span className="market-dashboard-movement__badge">#{sale.displayNumber}</span>
                        <span className="market-dashboard-movement__time">{formatTime(sale.createdAt)}</span>
                        <strong className="market-dashboard-movement__total">{formatCurrency(sale.totalAmount)}</strong>
                      </div>

                      {isExpanded ? (
                        <div className="market-dashboard-receipt">
                          <ul className="market-dashboard-movement__detail">
                            {sale.items.map((item, index) => (
                              <li key={index}>
                                <span className="market-dashboard-movement__item-name">
                                  {item.quantity > 1 ? <span className="market-dashboard-movement__qty">{item.quantity}×</span> : null}
                                  {item.name}
                                </span>
                                <span className="market-dashboard-movement__item-price">{formatCurrency(item.lineTotal)}</span>
                              </li>
                            ))}
                          </ul>
                          <div className="market-dashboard-receipt__total">
                            <span>Total</span>
                            <strong>{formatCurrency(sale.totalAmount)}</strong>
                          </div>
                          <div className="market-dashboard-pay">
                            <span>
                              Pagó con <strong>{sale.paymentMethod === "tarjeta" ? "POS" : sale.paymentMethod === "credito" ? "Cuenta corriente" : "Efectivo"}</strong>
                            </span>
                            {sale.paymentMethod === "credito" ? null : (
                              <button type="button" className="market-dashboard-pay__btn" disabled={changingSaleId !== null} onClick={(event) => void handleChangePayment(event, sale)}>
                                {changingSaleId === sale.id ? "Cambiando..." : sale.paymentMethod === "efectivo" ? "Cambiar a POS" : "Cambiar a Efectivo"}
                              </button>
                            )}
                          </div>
                          <button
                            type="button"
                            className="market-dashboard-reprint-btn"
                            disabled={reprintingSaleId === sale.id}
                            onClick={(event) => handleReprint(event, sale)}
                          >
                            {reprintingSaleId === sale.id ? "Imprimiendo..." : "Reimprimir"}
                          </button>
                          {!isAdmin ? null : confirmDeleteId === sale.id ? (
                            <div className="market-dashboard-delete" onClick={(event) => event.stopPropagation()}>
                              <p>
                                ¿Eliminar la venta #{sale.displayNumber} de {formatCurrency(sale.totalAmount)}?
                                {sale.paymentMethod === "credito" ? " Se saca de la cuenta del cliente." : ""}
                              </p>
                              <button type="button" className="market-dashboard-delete__yes" disabled={deletingSaleId !== null} onClick={() => void handleDelete(sale)}>
                                {deletingSaleId === sale.id ? "Eliminando..." : "Sí, eliminar"}
                              </button>
                              <button type="button" className="market-dashboard-delete__no" disabled={deletingSaleId !== null} onClick={() => setConfirmDeleteId(null)}>
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="market-dashboard-delete-btn"
                              onClick={(event) => {
                                event.stopPropagation();
                                setConfirmDeleteId(sale.id);
                              }}
                            >
                              Eliminar venta
                            </button>
                          )}
                        </div>
                      ) : (
                        <p className="market-dashboard-movement__items">
                          {sale.items.map((item) => (item.quantity > 1 ? `${item.quantity}x ${item.name}` : item.name)).join(", ")}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <section className="market-empty-state">
                <p>Todavia no hay ventas hoy.</p>
              </section>
            )}
          </>
        );
      })()}
    </div>
  );
}

// Cierre de caja en los Movimientos: resumen en una linea y, al tocarlo, el mismo detalle del ticket.
function ClosureMovement({ closure, storeName }: { closure: MarketShiftClosure; storeName: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [report, setReport] = useState<MarketShiftReport | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const { countedCash, difference } = closure;
  const result = countedCash === null ? "Sin conteo" : !difference ? "Caja justa" : `${difference > 0 ? "Sobran" : "Faltan"} ${formatCurrency(Math.abs(difference))}`;

  function toggle() {
    setIsOpen((current) => !current);
    if (isOpen || report) return;
    getShiftReport(closure.sessionId)
      .then(setReport)
      .catch((error) => {
        setIsOpen(false);
        toast.error(error instanceof Error ? error.message : "No se pudo traer el cierre.");
      });
  }

  async function reprint(event: React.MouseEvent) {
    event.stopPropagation();
    if (!report) return;
    setIsPrinting(true);
    try {
      await printCloseTicket(buildCloseRows(report, storeName));
    } catch (error) {
      toast.error(error instanceof Error ? `No se pudo imprimir: ${error.message}` : "No se pudo imprimir el ticket.");
    } finally {
      setIsPrinting(false);
    }
  }

  return (
    <li
      className={`market-dashboard-movement market-dashboard-movement--closure${isOpen ? " is-expanded" : ""}`}
      role="button"
      tabIndex={0}
      aria-expanded={isOpen}
      onClick={toggle}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          toggle();
        }
      }}
    >
      <div className="market-dashboard-movement__header">
        <span className={isOpen ? "market-dashboard-movement__chevron is-open" : "market-dashboard-movement__chevron"}>›</span>
        <span className="market-dashboard-movement__badge market-dashboard-movement__badge--closure">Cierre de caja</span>
        <span className="market-dashboard-movement__time">{formatTime(closure.closedAt)}</span>
        <strong className="market-dashboard-movement__total">{formatCurrency(countedCash ?? closure.expectedCash)}</strong>
      </div>
      {isOpen ? (
        <div className="market-dashboard-receipt">
          <div className="market-close-report__paper">{report ? <CloseRows rows={buildCloseRows(report, storeName)} /> : <p>Cargando...</p>}</div>
          <button type="button" className="market-dashboard-reprint-btn" disabled={!report || isPrinting} onClick={(event) => void reprint(event)}>
            {isPrinting ? "Imprimiendo..." : "Reimprimir"}
          </button>
        </div>
      ) : (
        <p className="market-dashboard-movement__items">
          {closure.shiftName} · {result}
        </p>
      )}
    </li>
  );
}
