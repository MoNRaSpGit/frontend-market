import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "react-toastify";
import { createClient, deleteClient, listAccountEntries, listAccountPayments, listClients, registerAccountPayment } from "../market.api";
import { accountBalance, createRequestKeeper, formatAccountAmount as formatCurrency, formatAccountDate as formatDate } from "../market.account";
import { AccountPaymentModal } from "../components/AccountPaymentModal";
import { printSaleTicketByQz } from "../services/market.qzPrint";
import type { CartItem, MarketAccountEntry, MarketAccountPayment, MarketClient } from "../market.types";

// "Clientes" / cuenta corriente (06/10/2026, pedido explicito: "hacerlo
// con tres columnas, como habiamos hecho en el Joker" -- izquierda para
// ingresar, medio con el listado, derecha con el detalle de lo que llevo
// ese cliente). En mobile (ver CSS) las 3 columnas se apilan una abajo
// de la otra -- a la izquierda el formulario, en el medio la lista, y la
// de la derecha solo aparece cuando hay alguien elegido.
// isAdmin: solo el administrador puede borrar clientes (el servidor tambien lo verifica).
export function ClientesScreen({ onClose, isAdmin }: { onClose: () => void; isAdmin: boolean }) {
  const [clients, setClients] = useState<MarketClient[] | null>(null);
  const [entries, setEntries] = useState<MarketAccountEntry[]>([]);
  const [search, setSearch] = useState("");
  const [selectedClientId, setSelectedClientId] = useState<number | null>(null);

  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  const [payments, setPayments] = useState<MarketAccountPayment[]>([]);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [isPaying, setIsPaying] = useState(false);
  const paymentRequest = useRef(createRequestKeeper());
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);

  function reload() {
    Promise.all([listClients(), listAccountEntries(), listAccountPayments()])
      .then(([clientsData, entriesData, paymentsData]) => {
        setClients(clientsData);
        setEntries(entriesData);
        setPayments(paymentsData);
      })
      .catch((error) => toast.error(error instanceof Error ? error.message : "No se pudo cargar clientes."));
  }

  useEffect(reload, []);

  const saldoPorCliente = useMemo(() => {
    const map = new Map<number, number>();
    for (const clientId of new Set(entries.map((entry) => entry.clientId))) {
      map.set(
        clientId,
        accountBalance(
          entries.filter((entry) => entry.clientId === clientId),
          payments.filter((payment) => payment.clientId === clientId)
        )
      );
    }
    return map;
  }, [entries, payments]);

  const visibleClients = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = clients ?? [];
    return term ? list.filter((client) => client.name.toLowerCase().includes(term)) : list;
  }, [clients, search]);

  const selectedClient = clients?.find((client) => client.id === selectedClientId) ?? null;
  const selectedEntries = entries
    .filter((entry) => entry.clientId === selectedClientId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const selectedPayments = payments.filter((payment) => payment.clientId === selectedClientId);
  const selectedSaldo = selectedClientId !== null ? saldoPorCliente.get(selectedClientId) ?? 0 : 0;
  // Boletas y pagos de la cuenta abierta, lo mas nuevo arriba.
  const movements = [
    ...selectedEntries.map((entry) => ({ key: `f${entry.id}`, createdAt: entry.createdAt, entry, payment: null })),
    ...selectedPayments.map((payment) => ({ key: `p${payment.id}`, createdAt: payment.createdAt, entry: null, payment }))
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  async function handleCreateClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newName.trim()) {
      setCreateError("Ingresa el nombre del cliente.");
      return;
    }

    setIsCreating(true);
    setCreateError("");
    try {
      await createClient(newName.trim(), newPhone.trim() || undefined, newAddress.trim() || undefined);
      setNewName("");
      setNewPhone("");
      setNewAddress("");
      toast.success("Cliente creado.");
      reload();
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "No se pudo crear el cliente.");
    } finally {
      setIsCreating(false);
    }
  }

  async function handlePayment(amount: number) {
    if (selectedClientId === null) return;
    // Si paga todo, el servidor comprueba que el saldo no haya cambiado.
    const settle = amount === selectedSaldo;
    setIsPaying(true);
    try {
      const requestId = paymentRequest.current.idFor(`${selectedClientId}|${amount}|${selectedSaldo}`);
      const { balanceAfter } = await registerAccountPayment({ requestId, clientId: selectedClientId, amount, settle });
      paymentRequest.current.done();
      toast.success(balanceAfter === 0 ? "Cuenta saldada." : `Pago anotado. Queda debiendo ${formatCurrency(balanceAfter)}.`);
      setIsPaymentOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo registrar el pago.");
    } finally {
      setIsPaying(false);
      reload();
    }
  }

  async function handleDeleteClient() {
    if (selectedClientId === null) return;
    try {
      await deleteClient(selectedClientId);
      toast.success("Cliente borrado.");
      setIsConfirmingDelete(false);
      setSelectedClientId(null);
      reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo borrar el cliente.");
    }
  }

  // "Imprimir" (06/10/2026, pedido explicito: "no sea reimprimir sino
  // imprimir, un boton aparte, al lado del saldar cuenta -- va a ser una
  // sola factura larga, no una por boleta"). Junta TODAS las boletas
  // abiertas del cliente en un solo ticket, items uno abajo del otro.
  async function handlePrintAccount() {
    if (!selectedClient || movements.length === 0) return;

    setIsPrinting(true);
    try {
      const items: CartItem[] = selectedEntries.flatMap((entry) =>
        entry.items.map((item) => ({
          productId: 0,
          name: item.productName,
          price: item.unitPrice,
          quantity: item.quantity,
          imageUrl: null
        }))
      );
      // Los pagos parciales van restando, asi el total del ticket cierra.
      for (const payment of selectedPayments) {
        items.push({
          productId: 0,
          name: `Pago ${formatDate(payment.createdAt).slice(0, 5)}`,
          price: -payment.amount,
          quantity: 1,
          imageUrl: null
        });
      }
      await printSaleTicketByQz({
        externalId: `market-cuenta-${selectedClient.id}`,
        chargedAtIso: new Date().toISOString(),
        paymentMethod: "credito",
        items,
        total: selectedSaldo,
        storeName: `Fiado: ${selectedClient.name}`
      });
      toast.success("Cuenta impresa.");
    } catch (printError) {
      toast.error(printError instanceof Error ? `No se pudo imprimir: ${printError.message}` : "No se pudo imprimir la cuenta.");
    } finally {
      setIsPrinting(false);
    }
  }

  return (
    <div className="market-clientes">
      <button type="button" className="market-clientes-back" onClick={onClose}>
        {"‹"} Volver a Productos
      </button>

      <div className="market-clientes-columns">
        <section className="market-clientes-col market-clientes-col--form">
          <h2 className="market-clientes-col-title">Nuevo cliente</h2>
          <form onSubmit={handleCreateClient} className="market-clientes-form">
            <label className="market-modal-field">
              <span>Nombre</span>
              <input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="Ej: Pablo Porto" disabled={isCreating} />
            </label>
            <label className="market-modal-field">
              <span>Telefono (opcional)</span>
              <input value={newPhone} onChange={(event) => setNewPhone(event.target.value)} placeholder="Ej: 099123456" disabled={isCreating} />
            </label>
            <label className="market-modal-field">
              <span>Direccion (opcional)</span>
              <input value={newAddress} onChange={(event) => setNewAddress(event.target.value)} placeholder="Ej: Calle y numero" disabled={isCreating} />
            </label>
            {createError ? <p className="market-scanner-status market-scanner-status--error">{createError}</p> : null}
            <button type="submit" className="market-button market-button--primary" disabled={isCreating}>
              {isCreating ? "Creando..." : "Crear cliente"}
            </button>
          </form>
        </section>

        <section className="market-clientes-col market-clientes-col--list">
          <h2 className="market-clientes-col-title">Clientes</h2>
          <input
            type="search"
            className="market-clientes-search"
            placeholder="Buscar cliente..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />

          {!clients ? (
            <p className="market-scanner-status">Cargando...</p>
          ) : visibleClients.length === 0 ? (
            <section className="market-empty-state">
              <p>No hay clientes que coincidan.</p>
            </section>
          ) : (
            <ul className="market-clientes-list">
              {visibleClients.map((client) => {
                const saldo = saldoPorCliente.get(client.id) ?? 0;
                const isActive = client.id === selectedClientId;
                return (
                  <li key={client.id}>
                    <button
                      type="button"
                      className={isActive ? "market-clientes-row is-active" : "market-clientes-row"}
                      onClick={() => {
                        setSelectedClientId(client.id);
                        setIsPaymentOpen(false);
                        setIsConfirmingDelete(false);
                      }}
                    >
                      <span className="market-clientes-row__name">{client.name}</span>
                      <span className={saldo > 0 ? "market-clientes-row__debt market-clientes-row__debt--owes" : "market-clientes-row__debt"}>
                        {saldo > 0 ? `Debe ${formatCurrency(saldo)}` : "Al dia"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="market-clientes-col market-clientes-col--detail">
          <h2 className="market-clientes-col-title">Detalle</h2>

          {!selectedClient ? (
            <section className="market-empty-state">
              <p>Elegi un cliente de la lista para ver lo que lleva.</p>
            </section>
          ) : (
            <>
              <div className="market-clientes-detail-header">
                <h3>{selectedClient.name}</h3>
                {selectedClient.phone ? <p className="market-clientes-meta">{selectedClient.phone}</p> : null}
                {selectedClient.address ? <p className="market-clientes-meta">{selectedClient.address}</p> : null}
              </div>

              <div className={selectedSaldo > 0 ? "market-clientes-saldo market-clientes-saldo--owes" : "market-clientes-saldo"}>
                <span>Debe</span>
                <strong>{formatCurrency(selectedSaldo)}</strong>
              </div>

              <div className="market-clientes-actions">
                <button type="button" className="market-button market-button--primary" onClick={() => setIsPaymentOpen(true)} disabled={selectedSaldo <= 0}>
                  Saldar cuenta
                </button>
                <button
                  type="button"
                  className="market-button market-button--ghost"
                  onClick={() => void handlePrintAccount()}
                  disabled={movements.length === 0 || isPrinting}
                >
                  {isPrinting ? "Imprimiendo..." : "Imprimir"}
                </button>
              </div>

              <h4 className="market-clientes-section-title">Boletas</h4>
              {movements.length === 0 ? (
                <section className="market-empty-state">
                  <p>No tiene boletas abiertas.</p>
                </section>
              ) : (
                <ul className="market-clientes-entries">
                  {movements.map(({ key, entry, payment }) =>
                    entry ? (
                      <li key={key} className="market-clientes-entry">
                        {/* Como una boleta (04/12/2026): fecha arriba, productos y el total al final. */}
                        <div className="market-clientes-entry__header">
                          <strong>{formatDate(entry.createdAt)}</strong>
                        </div>
                        <ul className="market-clientes-entry__items">
                          {entry.items.map((item, index) => (
                            // Con precio (04/12/2026): "4x Fanta chica ($60 c/u)    $240".
                            <li key={index} className="market-clientes-entry__item">
                              <span>
                                {item.quantity > 1 ? `${item.quantity}x ` : ""}
                                {item.productName}
                                {item.quantity > 1 ? <small> ({formatCurrency(item.unitPrice)} c/u)</small> : null}
                              </span>
                              <span>{formatCurrency(item.unitPrice * item.quantity)}</span>
                            </li>
                          ))}
                        </ul>
                        <div className="market-clientes-entry__total">
                          <span>Total</span>
                          <strong>{formatCurrency(entry.total)}</strong>
                        </div>
                      </li>
                    ) : (
                      <li key={key} className="market-clientes-entry market-clientes-entry--payment">
                        <div className="market-clientes-entry__header">
                          <strong>Pagó · {formatDate(payment!.createdAt)}</strong>
                          <strong>- {formatCurrency(payment!.amount)}</strong>
                        </div>
                      </li>
                    )
                  )}
                </ul>
              )}

              {isPaymentOpen ? (
                <AccountPaymentModal
                  clientName={selectedClient.name}
                  balance={selectedSaldo}
                  isSubmitting={isPaying}
                  onClose={() => setIsPaymentOpen(false)}
                  onConfirm={(amount) => void handlePayment(amount)}
                />
              ) : null}

              {isAdmin ? (
              <div className="market-clientes-danger-zone">
                {isConfirmingDelete ? (
                  <>
                    <span className="market-clientes-confirm-text">¿Borrar a {selectedClient.name}?</span>
                    <button type="button" className="market-button market-button--danger" onClick={handleDeleteClient}>
                      Si, borrar
                    </button>
                    <button type="button" className="market-button market-button--ghost" onClick={() => setIsConfirmingDelete(false)}>
                      No
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="market-button market-button--ghost"
                    onClick={() => setIsConfirmingDelete(true)}
                    disabled={selectedSaldo !== 0}
                  >
                    {selectedSaldo !== 0 ? "No se puede borrar: tiene saldo" : "Borrar cliente"}
                  </button>
                )}
              </div>
              ) : null}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
