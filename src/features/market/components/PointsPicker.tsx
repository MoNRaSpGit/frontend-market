import { useEffect, useRef, useState } from "react";
import { listPointsClients } from "../market.api";
import type { MarketPointsClient } from "../market.types";

// Puntos al cobrar (19/12/2026): linea dorada dentro de la ventana de pago. Es OPCIONAL y aparte del
// medio de pago: elegir al cliente de puntos NO fia nada; se cobra igual con Efectivo / POS / Cuenta.
type Props = {
  client: MarketPointsClient | null;
  onChange: (client: MarketPointsClient | null) => void;
  onPickingChange?: (picking: boolean) => void;
  disabled?: boolean;
};

export function PointsPicker({ client, onChange, onPickingChange, disabled = false }: Props) {
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<MarketPointsClient[] | null>(null);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  function setPick(next: boolean) {
    setPicking(next);
    onPickingChange?.(next);
    if (!next) {
      setSearch("");
      setResults(null);
    }
  }

  useEffect(() => {
    if (!picking) return;
    let cancelled = false;
    const timeoutId = window.setTimeout(() => {
      listPointsClients(search)
        .then((items) => {
          if (!cancelled) {
            setResults(items.slice(0, 8));
            setError("");
          }
        })
        .catch((loadError) => {
          if (!cancelled) setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar los clientes.");
        });
    }, search ? 250 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [picking, search]);

  useEffect(() => {
    if (picking) inputRef.current?.focus();
  }, [picking]);

  function choose(next: MarketPointsClient) {
    onChange(next);
    setPick(false);
  }

  if (!picking) {
    return (
      <div className="market-points-line">
        <button type="button" className="market-points-btn" disabled={disabled} onClick={() => setPick(true)}>
          ⭐ {client ? `Puntos: ${client.name} (${client.points} pts)` : "Sumar puntos a un cliente"}
        </button>
        {client ? (
          <button type="button" className="market-points-clear" aria-label="Sacar cliente de puntos" disabled={disabled} onClick={() => onChange(null)}>
            ✕
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="market-points-picker">
      <input
        ref={inputRef}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Nombre o teléfono del cliente"
        autoComplete="off"
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            if (results && results[0]) choose(results[0]);
          }
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            setPick(false);
          }
        }}
      />
      {error ? <p className="market-points-empty">{error}</p> : null}
      {results === null ? <p className="market-points-empty">Buscando...</p> : null}
      {results && results.length === 0 ? <p className="market-points-empty">No hay clientes de puntos con ese nombre o teléfono. Se agregan en la pestaña Puntos.</p> : null}
      {results && results.length > 0 ? (
        <ul className="market-points-results">
          {results.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => choose(item)}>
                <span>
                  <b>{item.name}</b>
                  {item.phone ? <small> · {item.phone}</small> : null}
                </span>
                <strong>{item.points} pts</strong>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <button type="button" className="market-pay-cancel" onClick={() => setPick(false)}>
        Volver
      </button>
    </div>
  );
}
