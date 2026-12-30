import { useEffect, useRef, useState, type FormEvent } from "react";
import { fetchSuggestion } from "../market.api";
import { useEscapeToCancel } from "../hooks/useEscapeToCancel";
import { sanitizePriceInput } from "../services/market.priceInput";

type ScannerQuickAddModalProps = {
  barcode: string;
  onClose: () => void;
  onConfirm: (name: string, price: number, stock: number) => Promise<boolean>;
};

export function ScannerQuickAddModal({ barcode, onClose, onConfirm }: ScannerQuickAddModalProps) {
  const [name, setName] = useState("");
  const [priceInput, setPriceInput] = useState("");
  const [stockInput, setStockInput] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [suggestedName, setSuggestedName] = useState<string | null>(null);
  const [suggestedPrice, setSuggestedPrice] = useState<string | null>(null);
  const priceInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  // ESC = Cancelar (pedido explicito, 22/09/2026) -- no cancela mientras
  // se esta guardando, igual que el boton Cancelar (ver disabled mas abajo).
  useEscapeToCancel(!isSubmitting, onClose);

  // El cursor va directo al precio: es el unico dato obligatorio para dar de alta rapido.
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      priceInputRef.current?.focus();
      priceInputRef.current?.select();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  // Base general (28/12/2026): si el codigo ya lo conoce otro comercio, se sugieren nombre y, desde el
  // 30/12/2026, precio (se pueden cambiar; nunca pisan lo ya escrito). Si no hay sugerencia o falla, todo sigue como antes.
  useEffect(() => {
    let cancelled = false;
    void fetchSuggestion(barcode).then(({ name: nextName, price }) => {
      if (cancelled) return;
      if (nextName) {
        setSuggestedName(nextName);
        setName((current) => current || nextName);
      }
      if (price !== null) {
        const nextPrice = String(price);
        setSuggestedPrice(nextPrice);
        setPriceInput((current) => current || nextPrice);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [barcode]);

  // Precio sugerido recien puesto: queda seleccionado, asi al escribir otro lo reemplaza.
  useEffect(() => {
    if (suggestedPrice && priceInputRef.current?.value === suggestedPrice && document.activeElement === priceInputRef.current) {
      priceInputRef.current.select();
    }
  }, [suggestedPrice]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    // Enter desde el Nombre con el Precio todavia vacio: el siguiente paso
    // logico es ir al Precio (no mostrar un error) -- pedido explicito
    // (20/09/2026): Enter siempre lleva al siguiente paso.
    if (!priceInput.trim() && document.activeElement === nameInputRef.current) {
      priceInputRef.current?.focus();
      return;
    }

    const parsedPrice = Number(priceInput.replace(",", "."));
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setError("Ingresa un precio valido mayor a 0.");
      priceInputRef.current?.focus();
      priceInputRef.current?.select();
      return;
    }

    // Stock (17/12/2026): opcional; vacio = 0.
    const parsedStock = stockInput.trim() ? Number(stockInput.replace(",", ".")) : 0;
    if (!Number.isFinite(parsedStock) || parsedStock < 0 || parsedStock > 1000000) {
      setError("Ingresa un stock valido (0 o mas).");
      return;
    }

    setError("");
    setIsSubmitting(true);
    const ok = await onConfirm(name.trim() || "S/N", parsedPrice, parsedStock);
    setIsSubmitting(false);

    if (!ok) {
      setError("No se pudo guardar el producto. Intenta de nuevo.");
    }
  }

  return (
    <div className="market-modal-overlay" role="dialog" aria-modal="true" aria-label="Producto no encontrado">
      <div className="market-modal-card">
        <div className="market-modal-card__header">
          <h2>Producto no encontrado</h2>
          <button type="button" className="market-modal-close" onClick={onClose} disabled={isSubmitting}>
            Cerrar
          </button>
        </div>

        <p className="market-modal-card__label">Codigo escaneado: {barcode}</p>

        <form onSubmit={handleSubmit}>
          <label className="market-modal-field">
            <span>Nombre (opcional)</span>
            <input
              ref={nameInputRef}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="S/N"
              disabled={isSubmitting}
              autoComplete="off"
            />
            {suggestedName && name === suggestedName ? <small className="market-enter-hint">Nombre sugerido (otros comercios lo cargaron asi). Podes cambiarlo.</small> : null}
          </label>

          <label className="market-modal-field">
            <span>Precio</span>
            <input
              ref={priceInputRef}
              value={priceInput}
              onChange={(event) => setPriceInput(sanitizePriceInput(event.target.value))}
              inputMode="decimal"
              placeholder="Ej: 150"
              disabled={isSubmitting}
            />
            {suggestedPrice && priceInput === suggestedPrice ? <small className="market-enter-hint">Precio sugerido. Fijate si es el tuyo antes de guardar.</small> : null}
          </label>

          <label className="market-modal-field">
            <span>Stock (cantidad)</span>
            <input
              value={stockInput}
              onChange={(event) => setStockInput(sanitizePriceInput(event.target.value))}
              inputMode="decimal"
              placeholder="Ej: 12"
              disabled={isSubmitting}
            />
          </label>

          {error ? <p className="market-scanner-status market-scanner-status--error">{error}</p> : null}

          <div className="market-modal-card__actions">
            <button type="button" className="market-button market-button--danger" onClick={onClose} disabled={isSubmitting}>
              Cancelar
            </button>
            <button type="submit" className="market-button market-button--primary" disabled={isSubmitting}>
              {isSubmitting ? "Guardando..." : "Agregar"}
            </button>
          </div>
          <p className="market-enter-hint">Tecla Enter = Guardar y agregar</p>
        </form>
      </div>
    </div>
  );
}
