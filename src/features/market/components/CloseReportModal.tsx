import { useMemo, useState } from "react";
import { toast } from "react-toastify";
import { buildCloseRows, printCloseTicket } from "../services/market.closeTicket";
import type { MarketShiftReport } from "../market.types";

// El ticket de cierre en pantalla, con la opcion de imprimirlo. Recien cerrado el turno, al
// imprimir se sale ("exitAfterPrint"); desde Turnos y caja solo se reimprime.
export function CloseReportModal({
  report,
  storeName,
  exitAfterPrint,
  onClose
}: {
  report: MarketShiftReport;
  storeName: string;
  exitAfterPrint?: boolean;
  onClose: () => void;
}) {
  const [isPrinting, setIsPrinting] = useState(false);
  const rows = useMemo(() => buildCloseRows(report, storeName), [report, storeName]);

  async function handlePrint() {
    setIsPrinting(true);
    try {
      await printCloseTicket(rows);
      if (exitAfterPrint) onClose();
    } catch (printError) {
      toast.error(printError instanceof Error ? `No se pudo imprimir: ${printError.message}` : "No se pudo imprimir el ticket.");
    } finally {
      setIsPrinting(false);
    }
  }

  return (
    <div className="market-modal-overlay" role="dialog" aria-modal="true" aria-label="Ticket de cierre de caja">
      <div className="market-modal-card market-close-report">
        <div className="market-close-report__paper">
          {rows.map((row, index) => {
            if (row.kind === "divider") return <hr key={index} />;
            if (row.kind === "row") {
              return (
                <p key={index} className={row.strong ? "market-close-report__row is-strong" : "market-close-report__row"}>
                  <span>{row.label}</span>
                  <span>{row.value}</span>
                </p>
              );
            }
            return (
              <p key={index} className={`market-close-report__${row.kind}`}>
                {row.text}
              </p>
            );
          })}
        </div>
        <div className="market-close-report__actions">
          <button type="button" className="market-button market-button--ghost" onClick={onClose}>
            {exitAfterPrint ? "Salir sin imprimir" : "Cerrar"}
          </button>
          <button type="button" className="market-button market-button--primary" disabled={isPrinting} onClick={() => void handlePrint()} autoFocus>
            {isPrinting ? "Imprimiendo..." : exitAfterPrint ? "Imprimir y salir" : "Imprimir"}
          </button>
        </div>
      </div>
    </div>
  );
}
