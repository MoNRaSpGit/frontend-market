import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { App } from "./App";
import { AppUpdateNotice } from "./shared/components/AppUpdateNotice";
import { InstallPrompt } from "./shared/components/InstallPrompt";
import "./styles/global.css";
import "./styles.css";
import "./styles/market-extra.css";

// PWA solo en produccion (mismo criterio que frontend-planilla).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  });
}

// Saca la pantalla de apertura de Logic Lab (ver index.html): se queda ~1 s desde que abrio
// la pagina para que se alcance a ver el efecto aunque cargue rapido.
const splash = document.getElementById("splash");
if (splash) {
  window.setTimeout(() => {
    splash.classList.add("splash--out");
    window.setTimeout(() => splash.remove(), 450);
  }, Math.max(0, 1100 - performance.now()));
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    <AppUpdateNotice />
    <InstallPrompt />
    <ToastContainer position="bottom-right" autoClose={3200} hideProgressBar newestOnTop closeButton pauseOnFocusLoss={false} pauseOnHover draggable={false} theme="light" />
  </StrictMode>
);
