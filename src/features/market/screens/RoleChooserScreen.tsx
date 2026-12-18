import { useState, type FormEvent } from "react";
import { TenantLogo } from "../components/TenantLogo";
import type { MarketDevice } from "../market.session";

// "¿Cómo querés entrar?" (18/12/2026, pedido explicito). Se muestra al entrar el administrador (ya
// identificado) y cada vez que se abre la app en un equipo vinculado. Operario: sin clave.
// Administrador: con clave (si ya la puso recien, entra directo).
export function RoleChooserScreen({
  device,
  adminSessionActive,
  onOperator,
  onAdmin,
  onAdminWithPassword,
  onSwitchUser
}: {
  device: MarketDevice;
  adminSessionActive: boolean;
  onOperator: () => Promise<void>;
  onAdmin: () => void;
  onAdminWithPassword: (password: string) => Promise<void>;
  onSwitchUser: () => void;
}) {
  const [askPassword, setAskPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  async function run(action: () => Promise<void>) {
    setIsLoading(true);
    setError("");
    try {
      await action();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "No se pudo entrar.");
    } finally {
      setIsLoading(false);
    }
  }

  function handleAdmin() {
    if (adminSessionActive) onAdmin();
    else setAskPassword(true);
  }

  function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!password) return;
    void run(() => onAdminWithPassword(password));
  }

  return (
    <main className="market-login">
      <div className="market-login__card market-chooser">
        <div className="market-chooser__logo">
          <TenantLogo slug={device.tenantSlug} name={device.tenantName} className="market-chooser__logo-img" />
        </div>
        <h1>¿Cómo querés entrar?</h1>

        {askPassword ? (
          <form className="market-chooser__password" onSubmit={handlePasswordSubmit}>
            <label className="market-modal-field">
              <span>Contraseña del administrador</span>
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" autoFocus />
            </label>
            {error ? <p className="market-scanner-status market-scanner-status--error">{error}</p> : null}
            <button type="submit" className="market-button market-button--primary market-button--big" disabled={isLoading}>
              {isLoading ? "Entrando..." : "Entrar como administrador"}
            </button>
            <button type="button" className="market-chooser__link" onClick={() => { setAskPassword(false); setPassword(""); setError(""); }}>
              Volver
            </button>
          </form>
        ) : (
          <>
            <button type="button" className="market-chooser__choice" disabled={isLoading} onClick={() => void run(onOperator)}>
              <strong>Operario</strong>
              <span>Vender, stock y clientes. Sin contraseña.</span>
            </button>
            <button type="button" className="market-chooser__choice market-chooser__choice--admin" disabled={isLoading} onClick={handleAdmin}>
              <strong>Administrador</strong>
              <span>Todo el sistema. Con contraseña.</span>
            </button>
            {error ? <p className="market-scanner-status market-scanner-status--error">{error}</p> : null}
            <button type="button" className="market-chooser__link" onClick={onSwitchUser}>
              Entrar con otro usuario
            </button>
          </>
        )}
      </div>
    </main>
  );
}
