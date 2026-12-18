import type { MarketUser } from "./market.types";

// Sesion del usuario (token opaco que entrega el servidor). Vive en localStorage: asi el comercio
// no tiene que volver a entrar cada vez que abre la app; vence a los 30 dias o al tocar "Salir".
const TOKEN_KEY = "market-session-token";
const USER_KEY = "market-session-user";
const EXPIRED_EVENT = "market:session-expired";

export function getToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveSession(token: string, user: MarketUser): void {
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
    window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // sin almacenamiento: la sesion dura mientras la pagina siga abierta
  }
}

export function clearSession(): void {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(USER_KEY);
  } catch {
    // ignore
  }
}

export function notifySessionExpired(): void {
  window.dispatchEvent(new Event(EXPIRED_EVENT));
}

export function onSessionExpired(handler: () => void): () => void {
  window.addEventListener(EXPIRED_EVENT, handler);
  return () => window.removeEventListener(EXPIRED_EVENT, handler);
}
