import { useState, type FormEvent } from "react";
import { toast } from "react-toastify";
import { closeShift } from "../market.api";
import { parseAmountInput } from "../market.account";

// Cierre de turno: el operario CUENTA la plata sin ver cuanto "deberia" haber (conteo a ciegas);
// la diferencia la ve el administrador en Turnos y caja.
export function CloseShiftModal({ shiftName, onClosed, onCancel }: { shiftName: string; onClosed: () => void; onCancel: () => void }) {
  const [cashInput, setCashInput] = useState("");
  const [note, setNote] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = cashInput.trim();
    const cash = trimmed === "0" ? 0 : parseAmountInput(trimmed);
    if (cash === null) {
      toast.error("Escribí cuánta plata hay en la caja.");
      return;
    }
    setIsLoading(true);
    try {
      await closeShift(cash, note.trim() || undefined);
      toast.success("Turno cerrado. ¡Gracias!");
      onClosed();
    } catch (closeError) {
      toast.error(closeError instanceof Error ? closeError.message : "No se pudo cerrar el turno.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="market-modal-overlay" role="dialog" aria-modal="true" aria-label="Cerrar turno">
      <div className="market-modal-card">
        <div className="market-modal-card__header">
          <h2>Cerrar {shiftName}</h2>
          <button type="button" className="market-modal-close" onClick={onCancel}>
            Cancelar
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <label className="market-modal-field">
            <span>Efectivo que hay en la caja ($)</span>
            <input value={cashInput} onChange={(event) => setCashInput(event.target.value)} inputMode="decimal" autoFocus placeholder="Contá y escribí el total" />
          </label>
          <label className="market-modal-field">
            <span>Nota (opcional)</span>
            <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={200} />
          </label>
          <div className="market-modal-card__actions">
            <button type="submit" className="market-button market-button--primary" disabled={isLoading}>
              {isLoading ? "Cerrando..." : "Cerrar turno"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
