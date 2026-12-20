import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { getShiftReport, getShiftsDay, saveShifts } from "../market.api";
import { CloseReportModal } from "../components/CloseReportModal";
import { formatAccountAmount } from "../market.account";
import type { MarketShift, MarketShiftDay, MarketShiftReport } from "../market.types";

// Turnos y caja (solo administrador): el cierre de caja de cada turno del dia (lo esperado contra
// lo que conto el operario) y la configuracion de los turnos del comercio (Turno 1 / Turno 2,
// Mañana / Noche...).
function todayLabel() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Montevideo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function formatTime(isoDate: string) {
  return new Date(isoDate).toLocaleTimeString("es-UY", { timeZone: "America/Montevideo", hour: "2-digit", minute: "2-digit" });
}

export function ShiftsScreen({
  shifts,
  storeName,
  onShiftsChange
}: {
  shifts: MarketShift[];
  storeName: string;
  onShiftsChange: (shifts: MarketShift[]) => void;
}) {
  const [report, setReport] = useState<MarketShiftReport | null>(null);
  // "" = hoy segun el servidor (el dia corta a las 4:00, no a medianoche).
  const [date, setDate] = useState("");
  const [day, setDay] = useState<MarketShiftDay | null>(null);
  const [names, setNames] = useState<string[]>(shifts.map((shift) => shift.name));
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getShiftsDay(date || undefined)
      .then((data) => {
        if (!cancelled) setDay(data);
      })
      .catch((error) => toast.error(error instanceof Error ? error.message : "No se pudo cargar la caja."));
    return () => {
      cancelled = true;
    };
  }, [date]);

  async function handleShowTicket(sessionId: number) {
    try {
      setReport(await getShiftReport(sessionId));
    } catch (reportError) {
      toast.error(reportError instanceof Error ? reportError.message : "No se pudo armar el ticket.");
    }
  }

  async function handleSave() {
    const clean = names.map((name) => name.trim()).filter(Boolean);
    setIsSaving(true);
    try {
      const saved = await saveShifts(clean);
      onShiftsChange(saved);
      setNames(saved.map((shift) => shift.name));
      toast.success("Turnos guardados.");
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : "No se pudieron guardar los turnos.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="market-dashboard">
      {report ? <CloseReportModal report={report} storeName={storeName} onClose={() => setReport(null)} /> : null}
      <div className="market-dashboard-section-header">
        <h2 className="market-dashboard-section-title">Cierre de caja</h2>
        <input type="date" value={date || day?.date || todayLabel()} max={todayLabel()} onChange={(event) => event.target.value && setDate(event.target.value)} />
      </div>

      {!day ? (
        <p className="market-scanner-status">Cargando caja...</p>
      ) : day.sessions.length ? (
        <div className="market-cash-list">
          {day.sessions.map((session) => {
            const isOpen = session.closedAt === null;
            const diff = session.difference;
            return (
              <section key={session.id} className="market-cash-card">
                <header>
                  <strong>{session.shiftName}</strong>
                  <span>
                    {session.userName} · {formatTime(session.openedAt)}
                    {session.closedAt ? ` a ${formatTime(session.closedAt)}` : " · abierto"}
                  </span>
                </header>
                <dl>
                  <div>
                    <dt>Caja inicial</dt>
                    <dd>{formatAccountAmount(session.openingCash)}</dd>
                  </div>
                  <div>
                    <dt>Ventas en efectivo</dt>
                    <dd>{formatAccountAmount(session.cashSales)}</dd>
                  </div>
                  <div>
                    <dt>Cobros de cuentas</dt>
                    <dd>{formatAccountAmount(session.accountPayments)}</dd>
                  </div>
                  <div>
                    <dt>Tarjeta</dt>
                    <dd>{formatAccountAmount(session.cardSales)}</dd>
                  </div>
                  <div>
                    <dt>Fiado</dt>
                    <dd>{formatAccountAmount(session.creditSales)}</dd>
                  </div>
                  <div className="market-cash-card__strong">
                    <dt>Debería haber</dt>
                    <dd>{formatAccountAmount(isOpen ? session.liveExpected : (session.expectedCash ?? session.liveExpected))}</dd>
                  </div>
                  {isOpen ? null : session.countedCash === null ? (
                    <div className="market-cash-card__strong">
                      <dt>Cierre</dt>
                      <dd>Automático (4:00), sin contar</dd>
                    </div>
                  ) : (
                    <>
                      <div className="market-cash-card__strong">
                        <dt>Contó</dt>
                        <dd>{formatAccountAmount(session.countedCash ?? 0)}</dd>
                      </div>
                      <div className={diff === 0 ? "market-cash-card__diff is-ok" : "market-cash-card__diff is-bad"}>
                        <dt>Diferencia</dt>
                        <dd>{diff === 0 ? "Caja justa" : diff && diff > 0 ? `Sobran ${formatAccountAmount(diff)}` : `Faltan ${formatAccountAmount(Math.abs(diff ?? 0))}`}</dd>
                      </div>
                    </>
                  )}
                </dl>
                <button type="button" className="market-button market-button--ghost" onClick={() => void handleShowTicket(session.id)}>
                  Ver ticket
                </button>
              </section>
            );
          })}
        </div>
      ) : (
        <section className="market-empty-state">
          <p>No hay turnos ese día.</p>
        </section>
      )}

      <div className="market-dashboard-section-header">
        <h2 className="market-dashboard-section-title">Turnos del comercio</h2>
      </div>
      <section className="market-shifts-config">
        {names.map((name, index) => (
          <div key={index} className="market-shifts-config__row">
            <input
              value={name}
              maxLength={60}
              onChange={(event) => setNames((current) => current.map((item, i) => (i === index ? event.target.value : item)))}
              aria-label={`Turno ${index + 1}`}
            />
            <button type="button" className="market-button market-button--danger" onClick={() => setNames((current) => current.filter((_, i) => i !== index))}>
              Quitar
            </button>
          </div>
        ))}
        <div className="market-shifts-config__actions">
          <button type="button" className="market-button market-button--ghost" disabled={names.length >= 10} onClick={() => setNames((current) => [...current, ""])}>
            + Agregar turno
          </button>
          <button type="button" className="market-button market-button--primary" disabled={isSaving} onClick={() => void handleSave()}>
            {isSaving ? "Guardando..." : "Guardar turnos"}
          </button>
        </div>
        <p className="market-enter-hint">Ej.: Turno 1 y Turno 2, o Mañana y Noche. Los operarios eligen uno al entrar.</p>
      </section>
    </div>
  );
}
