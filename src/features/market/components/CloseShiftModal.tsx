import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "react-toastify";
import { closeShift, getShiftReport } from "../market.api";
import { formatAccountAmount, parseAmountInput } from "../market.account";
import { buildCashRows } from "../services/market.closeTicket";
import type { MarketShiftReport } from "../market.types";
import { CloseReportModal } from "./CloseReportModal";
import { CloseRows } from "./CloseRows";

// Cierre de turno (30/12/2026, pedido del usuario): primero la cuenta hecha (cuanto tiene que haber en la
// caja, POS, cuenta corriente) y abajo se escribe lo contado. Al cerrar sale el ticket y se imprime solo.
export function CloseShiftModal({
  sessionId,
  shiftName,
  storeName,
  onClosed,
  onCancel
}: {
  sessionId: number;
  shiftName: string;
  storeName: string;
  onClosed: () => void;
  onCancel: () => void;
}) {
  const [report, setReport] = useState<MarketShiftReport | null>(null);
  const [cashInput, setCashInput] = useState("");
  const [note, setNote] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [preview, setPreview] = useState<MarketShiftReport | null>(null);
  const [previewError, setPreviewError] = useState(false);
  const previewRows = useMemo(() => (preview ? buildCashRows(preview) : []), [preview]);

  // Si no se puede traer la cuenta (sin internet), igual se deja cerrar.
  useEffect(() => {
    let active = true;
    getShiftReport(sessionId)
      .then((data) => active && setPreview(data))
      .catch(() => active && setPreviewError(true));
    return () => {
      active = false;
    };
  }, [sessionId]);

  const typed = cashInput.trim() === "0" ? 0 : cashInput.trim() ? parseAmountInput(cashInput.trim()) : null;
  const difference = preview && typed !== null ? Math.round((typed - preview.expectedCash) * 100) / 100 : null;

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

  if (report) return <CloseReportModal report={report} storeName={storeName} printOnOpen onClose={onClosed} />;

  return (
    <div className="market-modal-overlay" role="dialog" aria-modal="true" aria-label="Cerrar turno">
      <div className="market-modal-card market-close-shift">
        <div className="market-modal-card__header">
          <h2>Cerrar {shiftName}</h2>
          <button type="button" className="market-modal-close" onClick={onCancel}>
            Cancelar
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="market-close-report__paper market-close-shift__preview">
            {preview ? <CloseRows rows={previewRows} /> : <p>{previewError ? "No se pudo traer la cuenta del turno. Podés cerrar igual." : "Haciendo la cuenta..."}</p>}
          </div>
          <label className="market-modal-field">
            <span>¿Cuánto efectivo contaste? ($)</span>
            <input value={cashInput} onChange={(event) => setCashInput(event.target.value)} inputMode="decimal" autoFocus placeholder="Contá y escribí el total" />
          </label>
          {difference === null ? null : (
            <p className={`market-close-shift__diff ${difference === 0 ? "is-ok" : "is-off"}`}>
              {difference === 0 ? "✓ La caja está justa" : `${difference > 0 ? "Sobran" : "Faltan"} ${formatAccountAmount(Math.abs(difference))}`}
            </p>
          )}
          <label className="market-modal-field">
            <span>Nota (opcional)</span>
            <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={200} />
          </label>
          <div className="market-modal-card__actions">
            <button type="submit" className="market-button market-button--primary" disabled={isLoading}>
              {isLoading ? "Cerrando..." : "Cerrar turno e imprimir"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
