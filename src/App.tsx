import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { deviceAdminLoginRequest, getMe, linkDeviceRequest, logoutRequest, logoutToken, operatorLoginRequest, pingSession } from "./features/market/market.api";
import {
  clearAdminLive,
  clearDevice,
  clearSession,
  getDevice,
  getToken,
  consumeForceRelogin,
  isAdminLive,
  markAdminLive,
  onSessionExpired,
  saveDevice,
  saveSession,
  type MarketDevice
} from "./features/market/market.session";
import type { MarketShift, MarketShiftSession, MarketUser } from "./features/market/market.types";
import { MarketHomePage } from "./features/market/MarketHomePage";
import { LoginScreen } from "./features/market/screens/LoginScreen";
import { RoleChooserScreen } from "./features/market/screens/RoleChooserScreen";
import { ShiftOpenScreen } from "./features/market/screens/ShiftOpenScreen";

// Actualizacion "importante" (restart-level.json): cierra la sesion una sola vez, ANTES de arrancar.
// El equipo sigue vinculado, asi que el operario vuelve a entrar con un toque.
const forcedRelogin = consumeForceRelogin();
if (forcedRelogin?.token) void logoutToken(forcedRelogin.token).catch(() => undefined);

type Me = { user: MarketUser; shifts: MarketShift[]; currentShift: MarketShiftSession | null };

// Cada cuanto la app avisa que sigue abierta (y se entera si otro equipo entro con su usuario).
const PING_MS = 30000;

// Entrada de Logic Lab Market.
// - Sin equipo vinculado: usuario y contraseña. Si entra un ADMINISTRADOR, el equipo queda vinculado
//   (el servidor le da una llave que solo abre sesion de operario) y aparece "Operario / Administrador".
// - Con equipo vinculado: al abrir la app se elige. Operario entra SIN clave (con la llave del equipo);
//   Administrador pide su clave (la clave nunca se guarda). El administrador no queda "abierto" al
//   cerrar y volver a abrir la app.
// Un operario de un comercio con turnos tiene que abrir el suyo (turno + caja inicial) antes de vender.
export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [device, setDevice] = useState<MarketDevice | null>(getDevice);
  const [showChooser, setShowChooser] = useState(false);
  const [isChecking, setIsChecking] = useState(() => getToken() !== null);

  // Carga el usuario de la sesion. Devuelve el resultado (o null si no hay sesion valida).
  const loadMe = useCallback(async (): Promise<Me | null> => {
    try {
      const data = await getMe();
      setMe(data);
      return data;
    } catch (error) {
      // 401: la sesion venció (readJson ya la limpió); otro error: se avisa y se vuelve a la entrada.
      if (getToken()) toast.error(error instanceof Error ? error.message : "No se pudo abrir la sesión.");
      clearSession();
      setMe(null);
      return null;
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    if (!getToken()) return;
    void (async () => {
      const data = await loadMe();
      // Equipo vinculado + administrador que no entro en esta apertura: se vuelve a pedir la eleccion.
      if (data && getDevice() && data.user.role === "admin" && !isAdminLive()) {
        await logoutRequest();
        clearSession();
        setMe(null);
      }
    })();
  }, [loadMe]);

  useEffect(
    () =>
      onSessionExpired((message) => {
        clearAdminLive();
        setShowChooser(false);
        setMe(null);
        if (message?.includes("otro equipo")) toast.warn(message, { toastId: "session-replaced", autoClose: false });
      }),
    []
  );

  const isLoggedIn = me !== null;
  useEffect(() => {
    if (!isLoggedIn) return;
    const ping = () => void pingSession().catch(() => undefined); // sin internet: se reintenta despues
    const onVisible = () => {
      if (document.visibilityState === "visible") ping();
    };
    const timer = window.setInterval(ping, PING_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isLoggedIn]);

  const handleLogout = useCallback(async () => {
    await logoutRequest();
    clearSession();
    clearAdminLive();
    setShowChooser(false);
    setMe(null);
  }, []);

  // Entro alguien con usuario y contraseña.
  async function handleLogin(user: MarketUser) {
    const isAdmin = user.role === "admin";
    // Administrador: entro con SU clave, queda adentro. Operario (usuario de ENTRADA del comercio, 27/12/2026):
    // la clave solo abre la puerta; despues elige Operario (sin clave) o Administrador (pide la clave del administrador).
    if (isAdmin) markAdminLive();
    let linked: MarketDevice | null = getDevice();
    if (!linked || linked.tenantSlug !== user.tenantSlug) {
      try {
        const deviceKey = await linkDeviceRequest();
        linked = { deviceKey, adminUsername: user.username, tenantName: user.tenantName, tenantSlug: user.tenantSlug };
        saveDevice(linked);
        setDevice(linked);
      } catch {
        linked = null; // sin vincular: entra directo con su rol
      }
    }
    await loadMe();
    setShowChooser(linked !== null);
  }

  async function handleOperator(force: boolean) {
    if (!device) return;
    // Ya entro como operario con la clave de entrada: seguir, sin abrir otra sesion.
    if (me?.user.role === "operario") {
      setShowChooser(false);
      return;
    }
    const previousToken = getToken();
    try {
      const result = await operatorLoginRequest(device.deviceKey, force);
      saveSession(result.token, result.user);
      if (previousToken) await logoutToken(previousToken); // se cierra la sesion del administrador
    } catch (error) {
      // Llave ya no valida (equipo desvinculado): se vuelve al ingreso con usuario y contraseña.
      if (error instanceof Error && /vinculado/i.test(error.message)) {
        clearDevice();
        setDevice(null);
      }
      throw error;
    }
    clearAdminLive();
    setShowChooser(false);
    await loadMe();
  }

  // La clave dice cual de los administradores del comercio es.
  async function handleAdminWithPassword(password: string, force: boolean) {
    if (!device) return;
    const previousToken = getToken();
    const result = await deviceAdminLoginRequest(device.deviceKey, password, force);
    saveSession(result.token, result.user);
    if (previousToken && me?.user.role === "operario") await logoutToken(previousToken); // se cierra la sesion de entrada (operario)
    markAdminLive();
    setShowChooser(false);
    await loadMe();
  }

  function handleSwitchUser() {
    const token = getToken();
    if (token) void logoutToken(token);
    clearSession();
    clearAdminLive();
    clearDevice();
    setDevice(null);
    setShowChooser(false);
    setMe(null);
  }

  if (isChecking) return <p className="market-scanner-status market-boot">Cargando...</p>;

  if (!me || showChooser) {
    if (device) {
      return (
        <RoleChooserScreen
          device={device}
          adminSessionActive={Boolean(me && me.user.role === "admin")}
          onOperator={handleOperator}
          onAdmin={() => setShowChooser(false)}
          onAdminWithPassword={handleAdminWithPassword}
          onSwitchUser={handleSwitchUser}
        />
      );
    }
    return <LoginScreen onLogin={(user) => void handleLogin(user)} />;
  }

  const needsShift = me.user.role === "operario" && me.user.features.includes("shifts") && me.shifts.length > 0 && !me.currentShift;
  if (needsShift) {
    return (
      <ShiftOpenScreen
        shifts={me.shifts}
        userName={me.user.fullName || me.user.username}
        onOpened={(session) => setMe({ ...me, currentShift: session })}
        onLogout={() => void handleLogout()}
      />
    );
  }

  return (
    <MarketHomePage
      user={me.user}
      shifts={me.shifts}
      currentShift={me.currentShift}
      onShiftsChange={(shifts) => setMe({ ...me, shifts })}
      onLogout={() => void handleLogout()}
    />
  );
}
