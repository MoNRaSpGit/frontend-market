import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "react-toastify";
import { listProducts, setProductStock } from "../market.api";
import type { MarketProduct } from "../market.types";
import { sanitizePriceInput } from "../services/market.priceInput";

// Pestaña Stock (17/12/2026), version simple para mostrar el funcionamiento: lista de productos
// con su cantidad. Sin buscar muestra los que tienen stock; buscando (nombre o codigo) muestra
// tambien los de 0 para poder cargarles. Cada venta descuenta sola: la pantalla se refresca cada
// pocos segundos y resalta lo que bajo. Tocar el numero permite cambiarlo.
const REFRESH_MS = 4000;
const formatStock = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, ""));

export function StockScreen() {
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<MarketProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [dropped, setDropped] = useState<Set<number>>(new Set());
  const previous = useRef<Map<number, number>>(new Map());
  const editingRef = useRef<number | null>(null);
  editingRef.current = editingId;

  const load = useCallback(async () => {
    try {
      const list = await listProducts(search, !search.trim());
      const down = new Set<number>();
      for (const product of list) {
        const before = previous.current.get(product.id);
        if (before !== undefined && product.stock < before) down.add(product.id);
      }
      previous.current = new Map(list.map((product) => [product.id, product.stock]));
      setItems(list);
      setError("");
      if (down.size) {
        setDropped(down);
        window.setTimeout(() => setDropped(new Set()), 2500);
      }
    } catch {
      setError("No se pudo cargar el stock. Reintentando...");
    } finally {
      setLoading(false);
    }
  }, [search]);

  // Al cambiar la busqueda empieza de cero (no resalta como "bajo" lo que solo cambio de lista).
  useEffect(() => {
    previous.current = new Map();
    setLoading(true);
    const timeoutId = window.setTimeout(() => void load(), search ? 250 : 0);
    return () => window.clearTimeout(timeoutId);
  }, [load, search]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (document.hidden || editingRef.current !== null) return;
      void load();
    }, REFRESH_MS);
    return () => window.clearInterval(intervalId);
  }, [load]);

  function startEdit(product: MarketProduct) {
    setEditingId(product.id);
    setDraft(formatStock(product.stock));
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>, product: MarketProduct) {
    event.preventDefault();
    const value = Number(draft.replace(",", "."));
    if (!Number.isFinite(value) || value < 0 || value > 1000000) {
      toast.error("Ingresá un stock válido (0 o más).");
      return;
    }
    try {
      const saved = await setProductStock(product.id, value);
      previous.current.set(saved.id, saved.stock);
      setItems((current) => current.map((item) => (item.id === saved.id ? saved : item)));
      setEditingId(null);
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : "No se pudo guardar el stock.");
    }
  }

  return (
    <section className="market-stock">
      <input
        className="market-stock__search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Buscar producto por nombre o código"
        autoComplete="off"
      />
      <p className="market-stock__hint">
        {search.trim() ? "Resultados de la búsqueda (tocá el número para cambiar el stock)." : "Productos con stock cargado. Cada venta descuenta sola."}
      </p>
      {error ? <p className="market-scanner-status market-scanner-status--error">{error}</p> : null}

      <div className="market-stock__list">
        {!loading && items.length === 0 ? (
          <p className="market-stock__empty">
            {search.trim() ? "No hay productos con esa búsqueda." : "Todavía no hay productos con stock. Buscá uno y cargale la cantidad."}
          </p>
        ) : null}
        {items.map((product) => (
          <div key={product.id} className={dropped.has(product.id) ? "market-stock__row is-dropped" : "market-stock__row"}>
            <div className="market-stock__info">
              <b>{product.name}</b>
              <span>$ {product.price.toLocaleString("es-UY")}</span>
            </div>
            {editingId === product.id ? (
              <form className="market-stock__edit" onSubmit={(event) => void saveEdit(event, product)}>
                <input
                  autoFocus
                  value={draft}
                  inputMode="decimal"
                  onChange={(event) => setDraft(sanitizePriceInput(event.target.value))}
                  onFocus={(event) => event.target.select()}
                />
                <button type="submit" className="market-button market-button--primary">
                  Guardar
                </button>
                <button type="button" className="market-button" onClick={() => setEditingId(null)}>
                  ✕
                </button>
              </form>
            ) : (
              <button type="button" className={product.stock > 0 ? "market-stock__qty" : "market-stock__qty is-zero"} onClick={() => startEdit(product)}>
                {formatStock(product.stock)}
                <small>unidades</small>
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
