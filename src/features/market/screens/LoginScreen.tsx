import { useState, type FormEvent } from "react";
import { TakeoverConfirm } from "../components/TakeoverConfirm";
import { loginRequest, SessionInUseError } from "../market.api";
import { saveSession } from "../market.session";
import type { MarketUser } from "../market.types";

// Entrada: usuario y contrasena. El comercio ve SU nombre despues de entrar; la marca de Logic
// Lab queda en la entrada (ver tambien la pantalla de apertura de index.html).
export function LoginScreen({ onLogin }: { onLogin: (user: MarketUser) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [inUseMessage, setInUseMessage] = useState("");

  async function enter(force: boolean) {
    setIsLoading(true);
    setError("");
    setInUseMessage("");
    try {
      const result = await loginRequest(username.trim(), password, force);
      saveSession(result.token, result.user);
      onLogin(result.user);
    } catch (loginError) {
      if (loginError instanceof SessionInUseError) setInUseMessage(loginError.message);
      else setError(loginError instanceof Error ? loginError.message : "No se pudo iniciar sesión.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!username.trim() || !password) return;
    await enter(false);
  }

  return (
    <main className="market-login">
      <form className="market-login__card" onSubmit={handleSubmit}>
        <div className="market-login__brand">
          <img src={`${import.meta.env.BASE_URL}logo-logiclab.png`} alt="Logic Lab" />
        </div>
        <h1>Logic Lab Market</h1>

        <label className="market-modal-field">
          <span>Usuario</span>
          <input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" autoCapitalize="none" autoFocus />
        </label>
        <label className="market-modal-field">
          <span>Contraseña</span>
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" />
        </label>

        {error ? <p className="market-scanner-status market-scanner-status--error">{error}</p> : null}

        {inUseMessage ? (
          <TakeoverConfirm message={inUseMessage} isLoading={isLoading} onConfirm={() => void enter(true)} onCancel={() => setInUseMessage("")} />
        ) : (
          <button type="submit" className="market-button market-button--primary market-button--big" disabled={isLoading}>
            {isLoading ? "Entrando..." : "Entrar"}
          </button>
        )}
      </form>
    </main>
  );
}
