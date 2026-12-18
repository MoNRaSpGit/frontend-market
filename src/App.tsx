import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { getMe, logoutRequest } from "./features/market/market.api";
import { clearSession, getToken, onSessionExpired } from "./features/market/market.session";
import type { MarketShift, MarketShiftSession, MarketUser } from "./features/market/market.types";
import { MarketHomePage } from "./features/market/MarketHomePage";
import { LoginScreen } from "./features/market/screens/LoginScreen";
import { ShiftOpenScreen } from "./features/market/screens/ShiftOpenScreen";

type Me = { user: MarketUser; shifts: MarketShift[]; currentShift: MarketShiftSession | null };

// Entrada de Logic Lab Market: sin sesion -> login; con sesion se carga el usuario (rol y plan),
// los turnos y el turno abierto. Un operario de un comercio con turnos tiene que abrir el suyo
// (turno + caja inicial) antes de vender; el administrador entra directo.
export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [isChecking, setIsChecking] = useState(() => getToken() !== null);

  const loadMe = useCallback(async () => {
    try {
      setMe(await getMe());
    } catch (error) {
      // 401: la sesion venció (readJson ya la limpió); otro error: se avisa y se vuelve al login.
      if (getToken()) toast.error(error instanceof Error ? error.message : "No se pudo abrir la sesión.");
      clearSession();
      setMe(null);
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    if (getToken()) void loadMe();
  }, [loadMe]);

  useEffect(() => onSessionExpired(() => setMe(null)), []);

  const handleLogout = useCallback(async () => {
    await logoutRequest();
    clearSession();
    setMe(null);
  }, []);

  if (isChecking) return <p className="market-scanner-status market-boot">Cargando...</p>;
  if (!me) return <LoginScreen onLogin={() => void loadMe()} />;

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
