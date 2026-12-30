import type { CloseRow } from "../services/market.closeTicket";

// Las filas del cierre de caja en pantalla (ventana de cierre, ticket y Panel).
export function CloseRows({ rows }: { rows: CloseRow[] }) {
  return (
    <>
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
    </>
  );
}
