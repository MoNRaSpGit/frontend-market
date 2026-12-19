import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "react-toastify";
import { createCashPayment, listCashPayments } from "../market.api";
import { createRequestKeeper, parseAmountInput } from "../market.account";
import type { MarketCashPayment } from "../market.types";
import { sanitizePriceInput } from "../services/market.priceInput";

// Pestaña Pagos (18/12/2026, pedido explicito): lo que se paga con plata de la caja ("Coca-Cola",
// $1500). Se resta de la caja actual del turno (y del cierre) y aparece en los movimientos del Panel
// con una franja roja.
function formatCurrency(amount: number) {
  return new Intl.NumberFormat("es-UY", { style: "currency", currency: "UYU", maximumFractionDigits: 0 }).format(amount);
}

function formatTime(isoDate: string) {
  return new Date(isoDate).toLocaleTimeString("es-UY", { timeZone: "America/Montevideo", hour: "2-digit", minute: "2-digit" });
}

export function PagosScreen() {
  const [items, setItems] = useState<MarketCashPayment[] | null>(null);
  const [description, setDescription] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [saving, setSaving] = useState(false);
  const request = useRef(createRequestKeeper());
  const descriptionRef = useRef<HTMLInputElement>(null);

  function load() {
    return listCashPayments()
      .then(setItems)
      .catch((error) => toast.error(error instanceof Error ? error.message : "No se pudieron cargar los pagos."));
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const text = description.trim();
    const amount = parseAmountInput(amountInput);
    if (!text) return void toast.error("Poné qué se pagó.");
    if (amount === null) return void toast.error("Poné el monto.");
    setSaving(true);
    try {
      const saved = await createCashPayment(request.current.idFor(JSON.stringify([text, amount])), text, amount);
      request.current.done();
      setItems((current) => [saved, ...(current ?? []).filter((item) => item.id !== saved.id)]);
      setDescription("");
      setAmountInput("");
      toast.success("Pago anotado. Se descontó de la caja.");
      descriptionRef.current?.focus();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo guardar el pago.");
    } finally {
      setSaving(false);
    }
  }

  const total = (items ?? []).reduce((sum, item) => sum + item.amount, 0);

  return (
    <section className="market-pagos">
      <h2 className="market-dashboard-section-title">Pagos</h2>
      <p className="market-stock__hint">Lo que se paga con plata de la caja. Se resta de la caja actual.</p>
      <form className="market-pagos__form" onSubmit={(event) => void handleSubmit(event)}>
        <input ref={descriptionRef} value={description} maxLength={120} onChange={(event) => setDescription(event.target.value)} placeholder="Qué se pagó (ej: Coca-Cola)" autoComplete="off" />
        <input value={amountInput} inputMode="decimal" onChange={(event) => setAmountInput(sanitizePriceInput(event.target.value))} placeholder="Monto" autoComplete="off" />
        <button type="submit" className="market-button market-button--primary" disabled={saving}>
          {saving ? "Guardando..." : "Registrar pago"}
        </button>
      </form>

      <div className="market-dashboard-section-header">
        <h3 className="market-dashboard-section-title">Pagos de hoy</h3>
        {items && items.length > 0 ? <strong className="market-pagos__total">− {formatCurrency(total)}</strong> : null}
      </div>
      {items === null ? (
        <p className="market-scanner-status">Cargando...</p>
      ) : items.length === 0 ? (
        <section className="market-empty-state">
          <p>Todavía no hay pagos hoy.</p>
        </section>
      ) : (
        <ul className="market-dashboard-movements">
          {items.map((item) => (
            <li key={item.id} className="market-dashboard-movement market-dashboard-movement--payment">
              <div className="market-dashboard-movement__header">
                <span className="market-dashboard-movement__badge market-dashboard-movement__badge--payment">Pago</span>
                <span className="market-dashboard-movement__time">{formatTime(item.createdAt)}</span>
                <strong className="market-dashboard-movement__total market-pagos__amount">− {formatCurrency(item.amount)}</strong>
              </div>
              <p className="market-dashboard-movement__items">
                {item.description}
                {item.userName ? ` · ${item.userName}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
