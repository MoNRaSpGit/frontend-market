import type { MarketPaymentMethod } from "../market.types";

// Iconos simples (trazo, sin librerias) para las fichas de pago.
export function PayIcon({ method, size = 40 }: { method: MarketPaymentMethod; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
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
