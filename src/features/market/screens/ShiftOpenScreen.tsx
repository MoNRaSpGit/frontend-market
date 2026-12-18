import { useState, type FormEvent } from "react";
import { toast } from "react-toastify";
import { openShift } from "../market.api";
import { parseAmountInput } from "../market.account";
import type { MarketShift, MarketShiftSession } from "../market.types";

// El operario elige su turno y declara la caja inicial (efectivo con el que arranca) antes de vender.
export function ShiftOpenScreen({
  shifts,
  userName,
  onOpened,
  onLogout
}: {
  shifts: MarketShift[];
  userName: string;
  onOpened: (session: MarketShiftSession) => void;
  onLogout: () => void;
}) {
  const [shiftId, setShiftId] = useState<number | null>(shifts.length === 1 ? shifts[0].id : null);
  const [cashInput, setCashInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (shiftId === null) {
      toast.error("Elegí tu turno.");
      return;
    }
    // Caja inicial vacia o 0 es valida (se arranca sin cambio).
    const trimmed = cashInput.trim();
    const cash = trimmed === "" || trimmed === "0" ? 0 : parseAmountInput(trimmed);
    if (cash === null) {
      toast.error("No se entiende la caja inicial.");
      return;
    }
    setIsLoading(true);
    try {
      onOpened(await openShift(shiftId, cash));
    } catch (openError) {
      toast.error(openError instanceof Error ? openError.message : "No se pudo abrir el turno.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="market-login">
      <form className="market-login__card" onSubmit={handleSubmit}>
        <h1>Hola, {userName}</h1>
        <p className="market-login__hint">Elegí tu turno y contá la plata con la que arrancás la caja.</p>

        <div className="market-shift-choices" role="radiogroup" aria-label="Turno">
          {shifts.map((shift) => (
            <button
              key={shift.id}
              type="button"
              role="radio"
              aria-checked={shiftId === shift.id}
              className={shiftId === shift.id ? "market-shift-choice is-selected" : "market-shift-choice"}
              onClick={() => setShiftId(shift.id)}
            >
              {shift.name}
            </button>
          ))}
        </div>

        <label className="market-modal-field">
          <span>Caja inicial ($)</span>
          <input value={cashInput} onChange={(event) => setCashInput(event.target.value)} inputMode="decimal" placeholder="Ej: 2000" />
        </label>

        <button type="submit" className="market-button market-button--primary market-button--big" disabled={isLoading}>
          {isLoading ? "Abriendo..." : "Abrir turno"}
        </button>
        <button type="button" className="market-button market-button--ghost" onClick={onLogout}>
          Salir
        </button>
      </form>
    </main>
  );
}
