// Aviso antes de sacar de la sesion a quien esta usando ese usuario (20/12/2026).
export function TakeoverConfirm({ message, isLoading, onConfirm, onCancel }: { message: string; isLoading: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="market-takeover">
      <p>
        <strong>{message}</strong> Si entrás, se le cierra la sesión.
      </p>
      <button type="button" className="market-button market-button--primary market-button--big" disabled={isLoading} onClick={onConfirm}>
        Sí, entrar igual
      </button>
      <button type="button" className="market-chooser__link" disabled={isLoading} onClick={onCancel}>
        Cancelar
      </button>
    </div>
  );
}
