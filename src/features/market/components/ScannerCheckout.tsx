import { useEffect, useRef, useState } from "react";
import { useEscapeToCancel } from "../hooks/useEscapeToCancel";
import type { MarketPaymentMethod } from "../market.types";

type ScannerCheckoutProps = {
  total: number;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  // Cobra con el medio elegido (y el ticket sale de una). Devuelve true si se cobro: el modal se
  // cierra. En "credito" abre el selector de cliente: devuelve true tambien para cerrar este modal.
  onCharge: (method: MarketPaymentMethod) => Promise<boolean>;
};

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("es-UY", {
    style: "currency",
    currency: "UYU",
    maximumFractionDigits: 0
  }).format(amount);
}

// Iconos simples (trazo, sin librerias) para las fichas de pago.
function PayIcon({ method }: { method: MarketPaymentMethod }) {
  const common = { width: 40, height: 40, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (method === "efectivo") {
    return (
      <svg {...common}>
        <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
        <circle cx="12" cy="12" r="2.8" />
        <path d="M6 9.5v.01M18 14.5v.01" />
      </svg>
    );
  }
  if (method === "tarjeta") {
    return (
      <svg {...common}>
        <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
        <path d="M2.5 10h19M6.5 15h4" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M8 3.5h8l3 3V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1h2z" />
      <path d="M8.5 11h7M8.5 14.5h7M8.5 18h4" />
    </svg>
  );
}

// Cobrar (18/12/2026, pedido explicito): ya no hay "Confirmar cobro" / "Confirmar e imprimir". Al
// tocar Cobrar se elige el medio de pago (Efectivo por defecto, POS o Cuenta corriente) y al tocarlo
// se cobra e imprime de una. Enter = Efectivo.
export function ScannerCheckout({ total, isOpen, onOpen, onClose, onCharge }: ScannerCheckoutProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const defaultButtonRef = useRef<HTMLButtonElement>(null);

  // Autofocus en Efectivo al abrir: camino feliz por teclado (Enter en el escaner abre el modal,
  // un segundo Enter cobra en efectivo).
  useEffect(() => {
    if (!isOpen) return;
    const timeoutId = window.setTimeout(() => defaultButtonRef.current?.focus(), 0);
    return () => window.clearTimeout(timeoutId);
  }, [isOpen]);

  useEscapeToCancel(isOpen && !isSubmitting, onClose);

  // Guarda contra doble cobro: state no alcanza (dos Enter en el mismo instante leen el mismo valor
  // viejo), asi que se usa un ref.
  const isChargingRef = useRef(false);

  async function handleChoose(method: MarketPaymentMethod) {
    if (isChargingRef.current) return;
    isChargingRef.current = true;
    setIsSubmitting(true);
    const ok = await onCharge(method);
    setIsSubmitting(false);
    isChargingRef.current = false;
    if (ok) onClose();
  }

  // Con el modal abierto, Enter cobra en EFECTIVO aunque el foco se haya perdido; si el foco esta
  // en un boton, Enter hace lo de siempre sobre ese boton. Siempre llama a la ultima version de
  // handleChoose (via ref) para no cobrar un carrito viejo.
  const latestChooseRef = useRef(handleChoose);
  useEffect(() => {
    latestChooseRef.current = handleChoose;
  });

  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Enter" || event.repeat) return;
      if ((event.target as HTMLElement | null)?.tagName === "BUTTON") return;
      event.preventDefault();
      void latestChooseRef.current("efectivo");
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  return (
    <>
      <div className="market-checkout">
        <div className="market-checkout__total-row">
          <span>Total</span>
          <strong>{formatCurrency(total)}</strong>
        </div>

        <div className="market-checkout__buttons-row">
          <button type="button" className="market-charge-btn" onClick={onOpen}>
            Cobrar
          </button>
        </div>
      </div>

      {isOpen ? (
        <div className="market-modal-overlay" role="dialog" aria-modal="true" aria-label="Elegir medio de pago">
          <div className="market-modal-card market-modal-card--checkout">
            <p className="market-modal-card__total-label">Total a cobrar</p>
            <p className="market-modal-card__total market-modal-card__total--big">{formatCurrency(total)}</p>

            <div className="market-pay-tiles">
              <button
                ref={defaultButtonRef}
                type="button"
                className="market-pay-tile market-pay-tile--cash"
                onClick={() => void handleChoose("efectivo")}
                disabled={isSubmitting}
              >
                <PayIcon method="efectivo" />
                <span>{isSubmitting ? "Cobrando..." : "Efectivo"}</span>
              </button>
              <button type="button" className="market-pay-tile market-pay-tile--pos" onClick={() => void handleChoose("tarjeta")} disabled={isSubmitting}>
                <PayIcon method="tarjeta" />
                <span>POS</span>
              </button>
            </div>
            <button type="button" className="market-pay-wide" onClick={() => void handleChoose("credito")} disabled={isSubmitting}>
              <PayIcon method="credito" />
              <span>Cuenta corriente</span>
            </button>
            <button type="button" className="market-pay-cancel" onClick={onClose} disabled={isSubmitting}>
              Cancelar
            </button>
            <p className="market-enter-hint">Enter = Efectivo</p>
          </div>
        </div>
      ) : null}
    </>
  );
}
