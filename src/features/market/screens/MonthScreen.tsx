import { useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import { getMonthReport } from "../market.api";
import { formatAccountAmount } from "../market.account";
import type { MarketMonthDay, MarketMonthReport } from "../market.types";

// Pestaña Mes: cuánto se vendió y cuánto se ganó en el mes, semana por semana y día por día
// ("semana 3, el martes vendí $30.000"). Las semanas van de lunes a domingo.
const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function currentMonthLabel() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Montevideo", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
}

function shiftMonth(label: string, delta: number) {
  const [year, month] = label.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

// Semana del mes (lunes a domingo): la 1 es la que contiene el dia 1.
function weekOfMonth(dateLabel: string) {
  const [year, month, day] = dateLabel.split("-").map(Number);
  const firstWeekday = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7; // 0 = lunes
  return Math.floor((day - 1 + firstWeekday) / 7) + 1;
}

function weekdayName(dateLabel: string) {
  const [year, month, day] = dateLabel.split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

export function MonthScreen() {
  const [month, setMonth] = useState(currentMonthLabel);
  const [report, setReport] = useState<MarketMonthReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    getMonthReport(month)
      .then((data) => {
        if (!cancelled) setReport(data);
      })
      .catch((error) => toast.error(error instanceof Error ? error.message : "No se pudo cargar el mes."))
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [month]);

  const weeks = useMemo(() => {
    const byWeek = new Map<number, MarketMonthDay[]>();
    for (const day of report?.days ?? []) {
      const week = weekOfMonth(day.date);
      byWeek.set(week, [...(byWeek.get(week) ?? []), day]);
    }
    return [...byWeek.entries()].sort((a, b) => a[0] - b[0]);
  }, [report]);

  const [year, monthNumber] = month.split("-").map(Number);
  const isCurrentMonth = month === currentMonthLabel();

  return (
    <div className="market-dashboard">
      <div className="market-month-nav">
        <button type="button" className="market-button market-button--ghost" onClick={() => setMonth(shiftMonth(month, -1))}>
          ‹
        </button>
        <strong>
          {MONTHS[monthNumber - 1]} {year}
        </strong>
        <button type="button" className="market-button market-button--ghost" disabled={isCurrentMonth} onClick={() => setMonth(shiftMonth(month, 1))}>
          ›
        </button>
      </div>

      {isLoading || !report ? (
        <p className="market-scanner-status">Cargando mes...</p>
      ) : (
        <>
          <div className="market-dashboard-stats">
            <div className="market-dashboard-stat">
              <span className="market-dashboard-stat__label">Vendido en el mes</span>
              <strong className="market-dashboard-stat__value">{formatAccountAmount(report.totalAmount)}</strong>
              <span className="market-dashboard-stat__hint">{report.salesCount} venta(s)</span>
            </div>
            <div className="market-dashboard-stat market-dashboard-stat--profit">
              <span className="market-dashboard-stat__label">Ganancia ({Math.round(report.profitMarginRatio * 100)}%)</span>
              <strong className="market-dashboard-stat__value">{formatAccountAmount(report.profitAmount)}</strong>
              <span className="market-dashboard-stat__hint">Estimada sobre las ventas</span>
            </div>
          </div>

          {weeks.length ? (
            weeks.map(([week, days]) => {
              const weekTotal = days.reduce((sum, day) => sum + Math.round(day.totalAmount * 100), 0) / 100;
              return (
                <section key={week} className="market-week">
                  <div className="market-dashboard-section-header">
                    <h2 className="market-dashboard-section-title">Semana {week}</h2>
                    <strong>{formatAccountAmount(weekTotal)}</strong>
                  </div>
                  <ul className="market-dashboard-movements">
                    {days.map((day) => (
                      <li key={day.date} className="market-dashboard-movement">
                        <div className="market-dashboard-movement__header">
                          <span className="market-week__day">
                            {weekdayName(day.date)} {Number(day.date.slice(8))}
                          </span>
                          <span className="market-dashboard-movement__time">{day.salesCount} venta(s)</span>
                          <strong className="market-dashboard-movement__total">{formatAccountAmount(day.totalAmount)}</strong>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })
          ) : (
            <section className="market-empty-state">
              <p>No hay ventas en este mes.</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
