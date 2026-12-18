import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { getSalesSummary } from "../market.api";
import { formatAccountAmount } from "../market.account";
import type { MarketSalesSummary, MarketSaleMovement } from "../market.types";
import { PayIcon } from "../components/PayIcon";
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
export function MarketDashboardScreen({ hideAccountPayments = false }: { hideAccountPayments?: boolean }) {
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

      <div className="market-dashboard-stats">
        <div className="market-dashboard-stat">
          <span className="market-dashboard-stat__label">Ventas</span>
          <strong className="market-dashboard-stat__value">{formatCurrency(summary.totalAmount)}</strong>
          <span className="market-dashboard-stat__hint">{summary.salesCount} venta(s)</span>
        </div>
        <div className="market-dashboard-stat market-dashboard-stat--profit">
          {summary.profitAmount === null || summary.profitMarginRatio === null ? (
            <>
              <span className="market-dashboard-stat__label">Ganancia</span>
              <strong className="market-dashboard-stat__value" aria-label="Oculto">•••</strong>
              <span className="market-dashboard-stat__hint">Solo la ve el administrador</span>
            </>
          ) : (
            <>
              <span className="market-dashboard-stat__label">Ganancia ({Math.round(summary.profitMarginRatio * 100)}%)</span>
              <strong className="market-dashboard-stat__value">{formatCurrency(summary.profitAmount)}</strong>
              <span className="market-dashboard-stat__hint">Estimada sobre las ventas</span>
            </>
          )}
        </div>
        {hideAccountPayments ? null : (
          <div className="market-dashboard-stat">
            <span className="market-dashboard-stat__label">Cobros de cuentas</span>
            <strong className="market-dashboard-stat__value">{formatAccountAmount(summary.accountPaymentsAmount ?? 0)}</strong>
            <span className="market-dashboard-stat__hint">Aparte: el fiado ya cuenta en Ventas</span>
          </div>
        )}
      </div>

      {summary.byMethod ? (
        <>
          <div className="market-dashboard-section-header">
            <h2 className="market-dashboard-section-title">Cómo se cobró</h2>
          </div>
          <div className="market-dash-pay">
            <div className="market-dash-pay__tile market-dash-pay__tile--cash">
              <PayIcon method="efectivo" size={30} />
              <span className="market-dash-pay__label">Efectivo</span>
              <strong className="market-dash-pay__amount">{formatCurrency(summary.byMethod.efectivo.amount)}</strong>
              <span className="market-dash-pay__count">{summary.byMethod.efectivo.count} venta(s)</span>
            </div>
            <div className="market-dash-pay__tile market-dash-pay__tile--pos">
              <PayIcon method="tarjeta" size={30} />
              <span className="market-dash-pay__label">POS</span>
              <strong className="market-dash-pay__amount">{formatCurrency(summary.byMethod.tarjeta.amount)}</strong>
              <span className="market-dash-pay__count">{summary.byMethod.tarjeta.count} venta(s)</span>
            </div>
            <div className="market-dash-pay__tile market-dash-pay__tile--account">
              <PayIcon method="credito" size={30} />
              <span className="market-dash-pay__label">Cuenta corriente</span>
              <strong className="market-dash-pay__amount">{formatCurrency(summary.byMethod.credito.amount)}</strong>
              <span className="market-dash-pay__count">{summary.byMethod.credito.count} venta(s)</span>
            </div>
          </div>
        </>
      ) : null}

      {summary.cashBoxes?.length ? (
        <>
          <div className="market-dashboard-section-header">
            <h2 className="market-dashboard-section-title">Caja</h2>
          </div>
          <div className="market-dash-boxes">
            {summary.cashBoxes.map((box) => (
              <section key={box.sessionId} className="market-dash-box">
                <header className="market-dash-box__head">
                  <div>
                    <strong>{box.shiftName}</strong>
                    <span>{box.userName}</span>
                  </div>
                  <span className={box.isOpen ? "market-dash-box__state is-open" : "market-dash-box__state"}>{box.isOpen ? "Abierta" : "Cerrada"}</span>
                </header>
                <dl className="market-dash-box__rows">
                  <div>
                    <dt>Caja inicial</dt>
                    <dd>{formatCurrency(box.openingCash)}</dd>
                  </div>
                  <div>
                    <dt>+ Ventas en efectivo</dt>
                    <dd>{formatCurrency(box.cashSales)}</dd>
                  </div>
                  {box.accountPayments > 0 ? (
                    <div>
                      <dt>+ Cobros de cuentas</dt>
                      <dd>{formatCurrency(box.accountPayments)}</dd>
                    </div>
                  ) : null}
                </dl>
                <div className="market-dash-box__expected">
                  <span>Debería haber en caja</span>
                  <strong>{formatCurrency(box.expectedCash)}</strong>
                </div>
                <p className="market-dash-box__aside">POS y cuenta corriente no entran en la caja: {formatCurrency(box.cardSales)} y {formatCurrency(box.creditSales)}.</p>
              </section>
            ))}
          </div>
        </>
      ) : null}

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
        const recentFirst = [...summary.sales].reverse();
        const hasHiddenMovements = recentFirst.length > MOVEMENTS_PREVIEW_COUNT;
        const visibleSales = showAllMovements ? recentFirst : recentFirst.slice(0, MOVEMENTS_PREVIEW_COUNT);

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

            {visibleSales.length ? (
              <ul className="market-dashboard-movements">
                {visibleSales.map((sale) => {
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
                          <button
                            type="button"
                            className="market-dashboard-reprint-btn"
                            disabled={reprintingSaleId === sale.id}
                            onClick={(event) => handleReprint(event, sale)}
                          >
                            {reprintingSaleId === sale.id ? "Imprimiendo..." : "Reimprimir"}
                          </button>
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
