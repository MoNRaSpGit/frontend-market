import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import { buildCloseRows, printCloseTicket } from "../services/market.closeTicket";
import type { MarketShiftReport } from "../market.types";
import { CloseRows } from "./CloseRows";

// El ticket de cierre en pantalla. Recien cerrado el turno se imprime SOLO ("printOnOpen", 30/12/2026) y
// queda a la vista por si hay que sacarlo de nuevo; desde Turnos y caja o el Panel solo se reimprime.
export function CloseReportModal({
  report,
  storeName,
  printOnOpen,
  onClose
}: {
  report: MarketShiftReport;
  storeName: string;
  printOnOpen?: boolean;
  onClose: () => void;
}) {
  const [isPrinting, setIsPrinting] = useState(false);
  const rows = useMemo(() => buildCloseRows(report, storeName), [report, storeName]);

  async function handlePrint() {
    setIsPrinting(true);
    try {
      await printCloseTicket(rows);
    } catch (printError) {
      toast.error(printError instanceof Error ? `No se pudo imprimir: ${printError.message}` : "No se pudo imprimir el ticket.");
    } finally {
      setIsPrinting(false);
    }
  }

  const printedRef = useRef(false);
  useEffect(() => {
    if (!printOnOpen || printedRef.current) return;
    printedRef.current = true;
    void handlePrint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printOnOpen]);

  return (
    <div className="market-modal-overlay" role="dialog" aria-modal="true" aria-label="Ticket de cierre de caja">
      <div className="market-modal-card market-close-report">
        <div className="market-close-report__paper">
          <CloseRows rows={rows} />
        </div>
        <div className="market-close-report__actions">
          <button type="button" className="market-button market-button--ghost" onClick={onClose}>
            {printOnOpen ? "Salir" : "Cerrar"}
          </button>
          <button type="button" className="market-button market-button--primary" disabled={isPrinting} onClick={() => void handlePrint()}>
            {isPrinting ? "Imprimiendo..." : printOnOpen ? "Imprimir de nuevo" : "Imprimir"}
          </button>
        </div>
      </div>
    </div>
  );
}
