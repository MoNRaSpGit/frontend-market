import { useEffect, useRef, useState } from "react";
import { getMonitorEvents, getMonitorLive } from "../market.api";
import { formatAccountAmount } from "../market.account";
import type { MarketEvent, MarketLiveCart } from "../market.types";

// Monitoreo (solo administrador): arriba, lo que cada operario tiene escaneado AHORA; abajo, el
// historial de cambios importantes (precios, altas, cobros de cuenta, turnos). Las ventas comunes
// no se anotan. Se actualiza solo cada 5 s mientras la pestaña esta a la vista; pide solo lo nuevo
// para gastar poco internet.
const POLL_MS = 5000;

function formatTime(isoDate: string) {
  return new Date(isoDate).toLocaleTimeString("es-UY", { timeZone: "America/Montevideo", hour: "2-digit", minute: "2-digit" });
}

function formatDay(isoDate: string) {
  return new Date(isoDate).toLocaleDateString("es-UY", { timeZone: "America/Montevideo", day: "2-digit", month: "2-digit" });
}

const KIND_ICONS: Record<string, string> = {
  price_changed: "💲",
  name_changed: "✏️",
  stock_changed: "📦",
  product_created: "➕",
  client_created: "👤",
  client_deleted: "🗑️",
  account_payment: "💵",
  credit_sale: "📒",
  shift_open: "🟢",
  shift_close: "🔴",
  shifts_config: "⚙️",
  login: "🔑"
};

export function MonitorScreen() {
  const [events, setEvents] = useState<MarketEvent[]>([]);
  const [carts, setCarts] = useState<MarketLiveCart[]>([]);
  const [error, setError] = useState("");
  const lastIdRef = useRef(0);

  useEffect(() => {
    let cancelled = false;

    async function tick() {
      if (document.visibilityState === "hidden") return;
      try {
        const [liveCarts, newEvents] = await Promise.all([getMonitorLive(), getMonitorEvents(lastIdRef.current || undefined)]);
        if (cancelled) return;
        setCarts(liveCarts);
        if (newEvents.length) {
          lastIdRef.current = Math.max(lastIdRef.current, ...newEvents.map((event) => event.id));
          setEvents((current) => [...newEvents, ...current].slice(0, 300));
        }
        setError("");
      } catch (pollError) {
        if (!cancelled) setError(pollError instanceof Error ? pollError.message : "Sin conexión.");
      }
    }

    void tick();
    const intervalId = window.setInterval(() => void tick(), POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, []);

  return (
    <div className="market-dashboard">
      <div className="market-dashboard-section-header">
        <h2 className="market-dashboard-section-title">En vivo</h2>
        <span className="market-monitor-dot" title="Se actualiza solo" />
      </div>
      {carts.length ? (
        <div className="market-monitor-carts">
          {carts.map((cart) => {
            const total = cart.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
            return (
              <section key={cart.userName} className="market-monitor-cart">
                <header>
                  <strong>{cart.userName}</strong>
                  <span>{formatAccountAmount(total)}</span>
                </header>
                <ul>
                  {cart.items.map((item, index) => (
                    <li key={index}>
                      <span>
                        {item.quantity > 1 ? `${item.quantity}× ` : ""}
                        {item.name}
                      </span>
                      <span>{formatAccountAmount(item.price * item.quantity)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <section className="market-empty-state">
          <p>Nadie está escaneando en este momento.</p>
        </section>
      )}

      <div className="market-dashboard-section-header">
        <h2 className="market-dashboard-section-title">Historial de cambios</h2>
      </div>
      {error ? <p className="market-scanner-status market-scanner-status--error">{error}</p> : null}
      {events.length ? (
        <ul className="market-dashboard-movements">
          {events.map((event) => (
            <li key={event.id} className="market-dashboard-movement">
              <div className="market-dashboard-movement__header">
                <span aria-hidden="true">{KIND_ICONS[event.kind] ?? "•"}</span>
                <span className="market-dashboard-movement__time">
                  {formatDay(event.createdAt)} {formatTime(event.createdAt)}
                </span>
                <span className="market-monitor-summary">{event.summary}</span>
              </div>
              {event.userName ? <p className="market-dashboard-movement__items">{event.userName}</p> : null}
            </li>
          ))}
        </ul>
      ) : (
        <section className="market-empty-state">
          <p>Todavía no hay cambios anotados.</p>
        </section>
      )}
    </div>
  );
}
