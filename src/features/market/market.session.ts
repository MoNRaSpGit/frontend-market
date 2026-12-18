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

// ---- Equipo vinculado (18/12/2026) ----
// Cuando el administrador entra con su clave, el servidor le da a este equipo una llave que SOLO
// sirve para abrir sesion de operario (sin clave) en este comercio. Con la llave guardada, la app
// muestra "Operario / Administrador" al abrir. La clave del administrador NUNCA se guarda.
const DEVICE_KEY = "market-device";
const ADMIN_LIVE_KEY = "market-admin-live";

export type MarketDevice = { deviceKey: string; adminUsername: string; tenantName: string; tenantSlug: string };

export function getDevice(): MarketDevice | null {
  try {
    const raw = window.localStorage.getItem(DEVICE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MarketDevice>;
    if (typeof parsed.deviceKey === "string" && typeof parsed.adminUsername === "string") {
      return {
        deviceKey: parsed.deviceKey,
        adminUsername: parsed.adminUsername,
        tenantName: String(parsed.tenantName ?? ""),
        tenantSlug: String(parsed.tenantSlug ?? "")
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveDevice(device: MarketDevice): void {
  try {
    window.localStorage.setItem(DEVICE_KEY, JSON.stringify(device));
  } catch {
    // ignore
  }
}

export function clearDevice(): void {
  try {
    window.localStorage.removeItem(DEVICE_KEY);
  } catch {
    // ignore
  }
}

// El administrador solo sigue "adentro" mientras la app esta abierta (sessionStorage): si el equipo
// esta vinculado y la app se vuelve a abrir, vuelve a pedir la eleccion (y la clave del administrador).
export function markAdminLive(): void {
  try {
    window.sessionStorage.setItem(ADMIN_LIVE_KEY, "1");
  } catch {
    // ignore
  }
}

export function clearAdminLive(): void {
  try {
    window.sessionStorage.removeItem(ADMIN_LIVE_KEY);
  } catch {
    // ignore
  }
}

export function isAdminLive(): boolean {
  try {
    return window.sessionStorage.getItem(ADMIN_LIVE_KEY) === "1";
  } catch {
    return false;
  }
}
