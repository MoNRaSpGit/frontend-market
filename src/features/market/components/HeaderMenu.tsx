import { useEffect, useRef, useState } from "react";

export type HeaderMenuItem<T extends string> = { id: T; label: string };

type HeaderMenuProps<T extends string> = {
  items: ReadonlyArray<HeaderMenuItem<T>>;
  activeId: T;
  onSelect: (id: T) => void;
};

// Menu de secciones arriba a la derecha (18/12/2026, pedido): un solo boton con
// el icono de usuario y las tres rayitas, que despliega la lista. Asi el
// encabezado no se llena de pestanas a medida que se suman pantallas
// (Stock, Panel de control, Clientes...). Se cierra al elegir, al tocar afuera
// o con Escape.
export function HeaderMenu<T extends string>({ items, activeId, onSelect }: HeaderMenuProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const activeLabel = items.find((item) => item.id === activeId)?.label ?? "";

  return (
    <div className="market-menu" ref={rootRef}>
      <button
        type="button"
        className={open ? "market-menu__button is-open" : "market-menu__button"}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Menú"
        onClick={() => setOpen((value) => !value)}
      >
        <svg className="market-menu__user" viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
          <circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M4 21c0-4.2 3.6-7 8-7s8 2.8 8 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <svg className="market-menu__burger" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </button>

      {open ? (
        <div className="market-menu__panel" role="menu" aria-label={`Secciones (ahora: ${activeLabel})`}>
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className={item.id === activeId ? "market-menu__item is-active" : "market-menu__item"}
              onClick={() => {
                setOpen(false);
                onSelect(item.id);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
