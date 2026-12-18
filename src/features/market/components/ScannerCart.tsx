import { useEffect, useRef, useState, type FormEvent } from "react";
import { useEscapeToCancel } from "../hooks/useEscapeToCancel";
import type { CartItem } from "../market.types";
import { sanitizePriceInput } from "../services/market.priceInput";

type ScannerCartProps = {
  items: CartItem[];
  lastScannedProductId: number | null;
  onAddOne: (productId: number) => void;
  onRemoveOne: (productId: number) => void;
  onEdit: (productId: number, changes: { name: string; price: number; stock?: number }) => Promise<boolean>;
  // Se maneja en el padre (MarketHomePage), no adentro de este
  // componente, para que el efecto general que devuelve el foco al
  // buscador tambien se entere de cuando este modal se abre/cierra
  // (pedido explicito, 16/09/2026: "cierro un producto... siempre el
  // cursor vuelve al input").
  editingProductId: number | null;
  onSetEditingProductId: (productId: number | null) => void;
};

const MAX_PRICE = 100000;

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("es-UY", {
    style: "currency",
    currency: "UYU",
    maximumFractionDigits: 0
  }).format(amount);
}

function ProductThumb({ name, imageUrl }: { name: string; imageUrl: string | null }) {
  if (imageUrl) {
    return (
      <div className="market-thumb-frame">
        <img src={imageUrl} alt={name} loading="lazy" className="market-thumb" />
      </div>
    );
  }

  return (
    <div className="market-thumb-frame market-thumb-placeholder">
      <span>IMG</span>
    </div>
  );
}

function EditItemModal({
  item,
  onClose,
  onSave
}: {
  item: CartItem;
  onClose: () => void;
  onSave: (changes: { name: string; price: number; stock?: number }) => Promise<boolean>;
}) {
  // "S/N" (Sin Nombre) es el valor que se guarda cuando el producto se creo
  // sin nombre (ver ScannerQuickAddModal, mas abajo en este mismo archivo)
  // -- pedido explicito (21/09/2026): que nunca aparezca como texto real
  // dentro del input, siempre como placeholder, para no tener que borrarlo
  // a mano antes de escribir el nombre real.
  const [name, setName] = useState(item.name === "S/N" ? "" : item.name);
  const [price, setPrice] = useState(String(item.price));
  // Stock (17/12/2026): solo productos del catalogo (las lineas manuales no tienen).
  const hasStock = item.productId > 0;
  const [stock, setStock] = useState(item.stock === undefined ? "" : String(item.stock));
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const priceInputRef = useRef<HTMLInputElement>(null);

  // ESC = Cancelar (pedido explicito, 22/09/2026) -- no cancela mientras
  // se esta guardando, igual que el boton Cancelar (ver disabled mas abajo).
  useEscapeToCancel(!isSaving, onClose);

  useEffect(() => {
    setName(item.name === "S/N" ? "" : item.name);
    setPrice(String(item.price));
    setStock(item.stock === undefined ? "" : String(item.stock));
    setError("");
  }, [item]);

  // Pedido explicito (20/09/2026): "editar producto -> completar los campos
  // -> Enter = confirmar/guardar". El cursor arranca en el PRECIO (lo que
  // mas se corrige en un POS), seleccionado, listo para tipear encima.
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      priceInputRef.current?.focus();
      priceInputRef.current?.select();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  // Es un <form>: Enter en cualquiera de los dos campos guarda. Si falta un
  // dato obligatorio, el cursor va directo a ese campo en vez de solo
  // mostrar el cartel.
  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving) return;

    // Sin nombre se guarda como "S/N" (mismo criterio que ScannerQuickAddModal,
    // mas abajo) -- pedido explicito (21/09/2026): "S/N" nunca se carga como
    // texto editable en el input (ver el useState de name, arriba), pero se
    // sigue pudiendo guardar sin nombre igual que antes.
    const trimmedName = name.trim() || "S/N";
    const parsedPrice = Number(price.replace(",", "."));

    // Tope (26/11/2026): si alguien escanea con esta ventana abierta, el
    // codigo de barras cae en el precio y el Enter del lector lo guardaria.
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || parsedPrice > MAX_PRICE) {
      setError(parsedPrice > MAX_PRICE ? "Ese precio es demasiado alto (¿se escaneó un código?)." : "Ingresa un precio valido mayor a 0.");
      priceInputRef.current?.focus();
      priceInputRef.current?.select();
      return;
    }

    // Vacio = no se toca el stock guardado (por si la linea se cargo antes de que existiera este campo).
    const sendStock = hasStock && stock.trim() !== "";
    const parsedStock = sendStock ? Number(stock.replace(",", ".")) : 0;
    if (sendStock && (!Number.isFinite(parsedStock) || parsedStock < 0 || parsedStock > 1000000)) {
      setError("Ingresa un stock valido (0 o mas).");
      return;
    }

    setError("");
    setIsSaving(true);
    const ok = await onSave({ name: trimmedName, price: parsedPrice, ...(sendStock ? { stock: parsedStock } : {}) });
    setIsSaving(false);

    if (ok) {
      onClose();
    } else {
      setError("No se pudo guardar el cambio. Intenta de nuevo.");
    }
  }

  return (
    <div className="market-modal-overlay" role="dialog" aria-modal="true" aria-label="Editar producto">
      <div className="market-modal-card">
        <div className="market-modal-card__header">
          <h2>Editar producto</h2>
          <button type="button" className="market-modal-close" onClick={onClose} disabled={isSaving}>
            Cerrar
          </button>
        </div>

        <form onSubmit={handleSave}>
          <label className="market-modal-field">
            <span>Nombre</span>
            <input
              ref={nameInputRef}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="S/N"
              disabled={isSaving}
              autoComplete="off"
            />
          </label>

          <label className="market-modal-field">
            <span>Precio</span>
            <input
              ref={priceInputRef}
              value={price}
              onChange={(event) => setPrice(sanitizePriceInput(event.target.value))}
              inputMode="decimal"
              disabled={isSaving}
            />
          </label>

          {hasStock ? (
            <label className="market-modal-field">
              <span>Stock (cantidad)</span>
              <input value={stock} onChange={(event) => setStock(sanitizePriceInput(event.target.value))} inputMode="decimal" disabled={isSaving} />
            </label>
          ) : null}

          {error ? <p className="market-scanner-status market-scanner-status--error">{error}</p> : null}

          <div className="market-modal-card__actions">
            <button type="button" className="market-button market-button--danger" onClick={onClose} disabled={isSaving}>
              Cancelar
            </button>
            <button type="submit" className="market-button market-button--primary" disabled={isSaving}>
              {isSaving ? "Guardando..." : "Guardar"}
            </button>
          </div>
          <p className="market-enter-hint">Tecla Enter = Guardar</p>
        </form>
      </div>
    </div>
  );
}

export function ScannerCart({
  items,
  lastScannedProductId,
  onAddOne,
  onRemoveOne,
  onEdit,
  editingProductId,
  onSetEditingProductId
}: ScannerCartProps) {
  const editingItem = items.find((item) => item.productId === editingProductId) ?? null;

  if (!items.length) {
    return null;
  }

  return (
    <>
      <section className="market-cart-panel">
        <table className="market-cart-table">
          <thead>
            <tr>
              <th>Producto</th>
              <th className="text-center">Editar</th>
              <th className="text-center">Cant.</th>
              <th className="text-end">Total</th>
              <th className="text-center market-cart-table__remove-col">Quitar</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const isLatest = item.productId === lastScannedProductId;
              const lineTotal = item.price * item.quantity;

              return (
                <tr key={item.productId} className={isLatest ? "is-latest" : ""}>
                  <td className="market-cart-table__product">
                    <ProductThumb name={item.name} imageUrl={item.imageUrl} />
                    <div>
                      <div className="market-product-name">{item.name}</div>
                      <div className="market-price-badge">{formatCurrency(item.price)}</div>
                    </div>
                  </td>
                  <td className="text-center">
                    <button type="button" className="market-edit-btn" onClick={() => onSetEditingProductId(item.productId)}>
                      Editar
                    </button>
                  </td>
                  <td className="text-center market-cart-table__strong">
                    {/* Pedido explicito (25/09/2026): "- 20 +" con botones
                        grandes, para sumar/restar sin apuntar al producto. */}
                    <div className="market-qty-stepper">
                      <button
                        type="button"
                        className="market-qty-btn"
                        onClick={() => onRemoveOne(item.productId)}
                        aria-label={`Quitar una unidad de ${item.name}`}
                      >
                        −
                      </button>
                      <span className="market-qty-value">{item.quantity}</span>
                      <button
                        type="button"
                        className="market-qty-btn"
                        onClick={() => onAddOne(item.productId)}
                        aria-label={`Sumar una unidad de ${item.name}`}
                      >
                        +
                      </button>
                    </div>
                  </td>
                  <td className="text-end market-cart-table__strong">{formatCurrency(lineTotal)}</td>
                  <td className="market-cart-table__remove-col">
                    <button
                      type="button"
                      className="market-cart-row__remove"
                      onClick={() => onRemoveOne(item.productId)}
                      aria-label={`Quitar una unidad de ${item.name}`}
                      title="Quitar"
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {editingItem ? (
        <EditItemModal
          item={editingItem}
          onClose={() => onSetEditingProductId(null)}
          onSave={(changes) => onEdit(editingItem.productId, changes)}
        />
      ) : null}
    </>
  );
}
