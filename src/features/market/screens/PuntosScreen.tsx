import { useEffect, useState, type FormEvent } from "react";
import { toast } from "react-toastify";
import { createPointsClient, listPointsClients } from "../market.api";
import type { MarketPointsClient } from "../market.types";

// Pestaña Puntos (19/12/2026, pedido explicito para Mauro): clientes que juntan puntos, con nombre y
// telefono (sin cedula). Lista PROPIA, separada de la cuenta corriente. Los puntos se suman al cobrar
// (⭐ en la ventana de pago): 1 punto cada $100 de la compra.
export function PuntosScreen() {
  const [items, setItems] = useState<MarketPointsClient[] | null>(null);
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timeoutId = window.setTimeout(() => {
      listPointsClients(search)
        .then((list) => {
          if (!cancelled) setItems(list);
        })
        .catch((error) => toast.error(error instanceof Error ? error.message : "No se pudieron cargar los clientes."));
    }, search ? 250 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [search]);

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (name.trim().length < 2) return void toast.error("Poné el nombre del cliente.");
    setSaving(true);
    try {
      const created = await createPointsClient(name, phone);
      setItems((current) => [created, ...(current ?? []).filter((item) => item.id !== created.id)]);
      setName("");
      setPhone("");
      toast.success(`${created.name} ya junta puntos.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo agregar el cliente.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="market-pagos">
      <h2 className="market-dashboard-section-title">Puntos</h2>
      <p className="market-stock__hint">Clientes que juntan puntos: 1 punto cada $100 de compra. Al cobrar, tocá ⭐ y elegí al cliente.</p>

      <form className="market-pagos__form" onSubmit={(event) => void handleAdd(event)}>
        <input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="Nombre (ej: Ramón)" autoComplete="off" />
        <input value={phone} maxLength={30} inputMode="tel" onChange={(event) => setPhone(event.target.value)} placeholder="Teléfono" autoComplete="off" />
        <button type="submit" className="market-button market-button--primary" disabled={saving}>
          {saving ? "Guardando..." : "Agregar cliente"}
        </button>
      </form>

      <input className="market-stock__search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nombre o teléfono" autoComplete="off" />

      {items === null ? (
        <p className="market-scanner-status">Cargando...</p>
      ) : items.length === 0 ? (
        <section className="market-empty-state">
          <p>{search.trim() ? "No hay clientes con esa búsqueda." : "Todavía no hay clientes de puntos. Agregá el primero arriba."}</p>
        </section>
      ) : (
        <ul className="market-points-list">
          {items.map((item) => (
            <li key={item.id}>
              <span>
                <b>{item.name}</b>
                {item.phone ? <small>{item.phone}</small> : null}
              </span>
              <strong>⭐ {item.points}</strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
