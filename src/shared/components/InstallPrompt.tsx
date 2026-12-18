import { useEffect, useState } from "react";

// Cartel "Instalar" de Logic Lab (17/12/2026 primera version; 18/12/2026 version
// presentable, pedido explicito). Chrome/Edge/Android avisan con el evento
// beforeinstallprompt cuando la app se puede instalar: lo guardamos y lo
// disparamos con nuestro boton. En iPhone/iPad no existe ese evento, asi que
// se muestran los pasos ("Compartir > Agregar a inicio"). Si ya esta instalada
// (modo standalone) no se muestra nada. "Ahora no" lo oculta unos dias.
// Regla general (CONTEXTO-CODIGO.md, seccion 10): todo proyecto nuevo lo lleva.
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "logiclab-install-dismissed-at";
const DISMISS_DAYS = 3;

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function isIosSafari() {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
}

function wasDismissedRecently() {
  try {
    const at = Number(window.localStorage.getItem(DISMISS_KEY));
    return at > 0 && Date.now() - at < DISMISS_DAYS * 86400000;
  } catch {
    return false;
  }
}

type InstallPromptProps = {
  // Nombre del ícono en public/ (Market: icon-192.png; Reservas: icono-192.png).
  iconFile?: string;
  // false = sigue escuchando el aviso del navegador pero no se muestra (Reservas:
  // solo se muestra al dueño, no a las clientas que reservan).
  enabled?: boolean;
};

export function InstallPrompt({ iconFile = "icon-192.png", enabled = true }: InstallPromptProps) {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [showIosHelp, setShowIosHelp] = useState(false);
  const [hidden, setHidden] = useState(() => isStandalone() || wasDismissedRecently());

  useEffect(() => {
    if (hidden) return;
    function onBefore(event: Event) {
      event.preventDefault();
      setInstallEvent(event as InstallEvent);
    }
    function onInstalled() {
      setInstallEvent(null);
      setHidden(true);
    }
    window.addEventListener("beforeinstallprompt", onBefore);
    window.addEventListener("appinstalled", onInstalled);
    if (isIosSafari()) setShowIosHelp(true);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBefore);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [hidden]);

  if (!enabled || hidden || (!installEvent && !showIosHelp)) return null;

  function dismiss() {
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Si no se puede guardar, se oculta igual hasta recargar.
    }
    setHidden(true);
  }

  async function install() {
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    setInstallEvent(null);
    if (choice.outcome === "dismissed") dismiss();
  }

  return (
    <aside className="ll-install" role="dialog" aria-label="Instalar la aplicación">
      <div className="ll-install__head">
        <img className="ll-install__icon" src={`${import.meta.env.BASE_URL}${iconFile}`} alt="" width="40" height="40" />
        <div className="ll-install__text">
          <strong>Instalar Logic Lab</strong>
          {installEvent ? (
            <span>Se abre como una app, sin el navegador.</span>
          ) : (
            <span>
              Tocá <b>Compartir</b> <span aria-hidden="true">⬆️</span> y después <b>Agregar a inicio</b>.
            </span>
          )}
        </div>
      </div>
      <div className="ll-install__actions">
        <button type="button" className="ll-install__later" onClick={dismiss}>
          {installEvent ? "Ahora no" : "Cerrar"}
        </button>
        {installEvent ? (
          <button type="button" className="ll-install__btn" onClick={() => void install()}>
            Instalar
          </button>
        ) : null}
      </div>
    </aside>
  );
}
