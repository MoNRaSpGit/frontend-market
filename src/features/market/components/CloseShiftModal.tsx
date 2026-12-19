import { useState, type FormEvent } from "react";
import { toast } from "react-toastify";
import { closeShift, getShiftReport } from "../market.api";
import { parseAmountInput } from "../market.account";
import type { MarketShiftReport } from "../market.types";
import { CloseReportModal } from "./CloseReportModal";

// Cierre de turno: el operario CUENTA la plata sin ver cuanto "deberia" haber (conteo a ciegas);
// ya cerrado (con lo contado guardado) sale el ticket con todo el detalle, para verlo e imprimirlo.
export function CloseShiftModal({
  shiftName,
  storeName,
  onClosed,
  onCancel
}: {
  shiftName: string;
  storeName: string;
  onClosed: () => void;
  onCancel: () => void;
}) {
  const [report, setReport] = useState<MarketShiftReport | null>(null);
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
      const session = await closeShift(cash, note.trim() || undefined);
      toast.success("Turno cerrado. ¡Gracias!");
      try {
        setReport(await getShiftReport(session.id));
      } catch {
        // El turno ya quedo cerrado: el administrador puede sacar el ticket en Turnos y caja.
        toast.error("No se pudo armar el ticket. Queda guardado en Turnos y caja.");
        onClosed();
      }
    } catch (closeError) {
      toast.error(closeError instanceof Error ? closeError.message : "No se pudo cerrar el turno.");
    } finally {
      setIsLoading(false);
    }
  }

  if (report) return <CloseReportModal report={report} storeName={storeName} exitAfterPrint onClose={onClosed} />;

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
