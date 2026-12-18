import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "react-toastify";
import { listLowStockProducts, listProducts, setProductStock } from "../market.api";
import type { MarketProduct } from "../market.types";
import { sanitizePriceInput } from "../services/market.priceInput";

// Pestaña Stock. 18/12/2026 (pedido explicito): ya no muestra todos los productos, solo los que
// QUEDAN POCOS (de 1 a LOW_STOCK_LIMIT unidades). Cada uno tiene "Armar lista": lo suma a la lista de
// compras (segunda solapa). El buscador sigue: buscando (nombre o codigo) muestra cualquier producto,
// tambien los de 0, para cargarles stock. Cada venta descuenta sola: se refresca cada pocos segundos
// y resalta lo que bajo. Tocar el numero permite cambiarlo.
const LOW_STOCK_LIMIT = 5;
const REFRESH_MS = 4000;
const formatStock = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, ""));

type RestockItem = { id: number; name: string; stock: number };

// La lista de compras vive en este equipo (localStorage), una por comercio.
function useRestockList(tenantSlug: string) {
  const storageKey = `market-restock-list-${tenantSlug}`;
  const [list, setList] = useState<RestockItem[]>(() => {
    try {
      const parsed = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]") as RestockItem[];
      return Array.isArray(parsed) ? parsed.filter((item) => typeof item?.id === "number" && typeof item?.name === "string") : [];
    } catch {
      return [];
    }
  });
  const update = (next: RestockItem[]) => {
    setList(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Sin storage la lista dura mientras la pantalla siga abierta.
    }
  };
  return {
    list,
    has: (id: number) => list.some((item) => item.id === id),
    add: (product: MarketProduct) => update([...list.filter((item) => item.id !== product.id), { id: product.id, name: product.name, stock: product.stock }]),
    remove: (id: number) => update(list.filter((item) => item.id !== id)),
    clear: () => update([])
  };
}

export function StockScreen({ tenantSlug }: { tenantSlug: string }) {
  const [view, setView] = useState<"pocos" | "lista">("pocos");
  const restock = useRestockList(tenantSlug);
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
      const list = search.trim() ? await listProducts(search, false) : await listLowStockProducts(LOW_STOCK_LIMIT);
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

  async function copyList() {
    const text = restock.list.map((item) => `- ${item.name}`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Lista copiada.");
    } catch {
      toast.error("No se pudo copiar la lista.");
    }
  }

  const lowCount = search.trim() ? null : items.length;

  return (
    <section className="market-stock">
      <div className="market-stock__tabs" role="tablist">
        <button type="button" role="tab" aria-selected={view === "pocos"} className={view === "pocos" ? "market-stock__tab is-active" : "market-stock__tab"} onClick={() => setView("pocos")}>
          Quedan pocos{lowCount !== null ? ` (${lowCount})` : ""}
        </button>
        <button type="button" role="tab" aria-selected={view === "lista"} className={view === "lista" ? "market-stock__tab is-active" : "market-stock__tab"} onClick={() => setView("lista")}>
          Lista ({restock.list.length})
        </button>
      </div>

      {view === "lista" ? (
        <div className="market-stock__list">
          {restock.list.length === 0 ? (
            <p className="market-stock__empty">La lista está vacía. En "Quedan pocos" tocá "Armar lista" en los productos que hay que comprar.</p>
          ) : (
            <>
              {restock.list.map((item) => (
                <div key={item.id} className="market-stock__row">
                  <div className="market-stock__info">
                    <b>{item.name}</b>
                    <span>Cuando lo agregaste quedaban {formatStock(item.stock)}</span>
                  </div>
                  <button type="button" className="market-button" aria-label={`Quitar ${item.name}`} onClick={() => restock.remove(item.id)}>
                    ✕
                  </button>
                </div>
              ))}
              <div className="market-stock__list-actions">
                <button type="button" className="market-button market-button--primary" onClick={() => void copyList()}>
                  Copiar lista
                </button>
                <button
                  type="button"
                  className="market-button"
                  onClick={() => {
                    if (window.confirm("¿Vaciar toda la lista?")) restock.clear();
                  }}
                >
                  Vaciar
                </button>
              </div>
            </>
          )}
        </div>
      ) : (
        <>
          <input
            className="market-stock__search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar producto por nombre o código"
            autoComplete="off"
          />
          <p className="market-stock__hint">
            {search.trim()
              ? "Resultados de la búsqueda (tocá el número para cambiar el stock)."
              : `Productos que quedan pocos (${LOW_STOCK_LIMIT} o menos). Cada venta descuenta sola.`}
          </p>
          {error ? <p className="market-scanner-status market-scanner-status--error">{error}</p> : null}

          <div className="market-stock__list">
            {!loading && items.length === 0 ? (
              <p className="market-stock__empty">{search.trim() ? "No hay productos con esa búsqueda." : "Ningún producto está quedando con pocas unidades."}</p>
            ) : null}
            {items.map((product) => {
              const inList = restock.has(product.id);
              return (
                <div key={product.id} className={dropped.has(product.id) ? "market-stock__row is-dropped" : "market-stock__row"}>
                  <div className="market-stock__info">
                    <b>{product.name}</b>
                    <span>$ {product.price.toLocaleString("es-UY")}</span>
                    {editingId === product.id ? null : (
                      <button
                        type="button"
                        className={inList ? "market-stock__list-btn is-in" : "market-stock__list-btn"}
                        onClick={() => (inList ? restock.remove(product.id) : restock.add(product))}
                      >
                        {inList ? "✓ En la lista" : "Armar lista"}
                      </button>
                    )}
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
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
