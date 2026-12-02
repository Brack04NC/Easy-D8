import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { useSession } from "@/hooks/use-session";
import { call, errorMessage } from "@/lib/firebase/api";
import { firebaseServices } from "@/lib/firebase/client";
import { Dialog } from "./Dialog";

const exportStatuses: Record<string, string> = {
  open: "Richiesta di esportazione ricevuta.",
  processing: "Il gestore sta preparando la copia dei tuoi dati.",
  generated: "La copia dei dati è pronta e in attesa di consegna tramite il canale sicuro concordato.",
  complete: "Il gestore ha registrato la consegna della copia dei dati.",
  closed: "La richiesta di esportazione è stata chiusa. Puoi contattare il supporto per chiarimenti.",
  "legacy-complete": "La richiesta risulta completata. Per verificare l’effettiva consegna, contatta il supporto.",
};
const deletionStatuses: Record<string, string> = {
  queued: "Richiesta di cancellazione ricevuta.",
  processing: "Cancellazione in corso.",
  error: "Cancellazione in sospeso. Contatta il supporto per assistenza.",
  complete: "Cancellazione completata.",
};

type Action = "withdrawMatchingConsent" | "requestAccountDeletion" | "requestDataExport";

export function PrivacySettings({ uid, hasMatchingConsent, allowRequests = true }: {
  uid: string;
  hasMatchingConsent: boolean;
  allowRequests?: boolean;
}) {
  const { refresh } = useSession();
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [deletionStatus, setDeletionStatus] = useState<string | null>(null);
  const [statusError, setStatusError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<Exclude<Action, "requestDataExport"> | null>(null);

  useEffect(() => {
    const { db } = firebaseServices();
    const options = { includeMetadataChanges: true };
    const exportListener = onSnapshot(doc(db, "privacyRequests", uid), options, snapshot => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      const request = snapshot.data();
      const status = request?.status;
      setExportStatus(status === "complete" && !request?.deliveredAt ? "legacy-complete" : status ?? "");
    }, () => {
      setExportStatus(null);
      setStatusError("Lo stato dell’esportazione non è disponibile. Contatta il supporto se ti serve assistenza.");
    });
    const deletionListener = onSnapshot(doc(db, "deletionJobs", uid), options, snapshot => {
      if (!snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites) {
        setDeletionStatus(snapshot.data()?.status ?? "");
      }
    }, () => {
      setDeletionStatus(null);
      setStatusError("Lo stato della cancellazione non è disponibile. Contatta il supporto se ti serve assistenza.");
    });
    return () => {
      exportListener();
      deletionListener();
    };
  }, [uid]);

  async function submit(action: Action) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await call(action);
      setConfirmation(null);
      if (action === "withdrawMatchingConsent") {
        setNotice("Consenso al matching ritirato.");
        await refresh().catch(() => {
          setNotice("Consenso al matching ritirato. Ricarica la pagina per aggiornare la sessione.");
        });
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const exportPending = exportStatus === "open" || exportStatus === "processing" ||
    exportStatus === "generated" || exportStatus === "legacy-complete";
  const canRequestExport = exportStatus === "" || exportStatus === "complete" || exportStatus === "closed";
  const supportUrl = `${import.meta.env.BASE_URL}support/`;
  const awaitingDeletion = !allowRequests || Boolean(deletionStatus);

  return <section className="settings-group privacy-actions">
    <h2>Privacy e dati</h2>
    {!awaitingDeletion && <p>Puoi chiedere una copia dei tuoi dati o la cancellazione dell’account.</p>}
    {hasMatchingConsent && <button className="outline-button" type="button" disabled={busy || Boolean(deletionStatus)} onClick={() => setConfirmation("withdrawMatchingConsent")}>
      Ritira il consenso al matching
    </button>}
    {allowRequests && <>
      <button className="outline-button" type="button" disabled={busy || !canRequestExport || deletionStatus !== ""} onClick={() => void submit("requestDataExport")}>
        Richiedi una copia dei dati
      </button>
      <button className="outline-button danger-text" type="button" disabled={busy || deletionStatus !== ""} onClick={() => setConfirmation("requestAccountDeletion")}>
        Richiedi la cancellazione
      </button>
    </>}
    {exportStatus && exportStatuses[exportStatus] && <p className="form-notice" role="status">{exportStatuses[exportStatus]}</p>}
    {deletionStatus && deletionStatuses[deletionStatus] && <p className="form-notice" role="status">{deletionStatuses[deletionStatus]}</p>}
    {deletionStatus === "queued" && exportPending && <p>La cancellazione resta in attesa della consegna o della chiusura della richiesta di esportazione.</p>}
    {awaitingDeletion && <p>Puoi chiedere conferma della cancellazione tramite <a href={supportUrl}>Supporto e cancellazione</a>, anche dopo la chiusura dell’account.</p>}
    {notice && <p className="form-notice" role="status">{notice}</p>}
    {statusError && <p className="form-error" role="alert">{statusError}</p>}
    {!confirmation && error && <p className="form-error" role="alert">{error}</p>}
    {confirmation && <Dialog
      title={confirmation === "requestAccountDeletion" ? "Richiedere la cancellazione?" : "Ritirare il consenso al matching?"}
      onClose={() => {
        if (!busy) {
          setConfirmation(null);
          setError("");
        }
      }}
    >
      <div className="real-form">
        <p>{confirmation === "requestAccountDeletion"
          ? "Il tuo profilo verrà nascosto subito. Se hai richiesto una copia dei dati, la cancellazione inizierà dopo la consegna o la chiusura di quella richiesta. Puoi chiedere conferma dell’esito al supporto anche dopo la chiusura dell’account."
          : "Il ritiro del consenso nasconde il profilo e sospende l’accesso a Scopri, Match e Chat. Per partecipare di nuovo devi dare un nuovo consenso."}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary-cta" type="button" disabled={busy} onClick={() => void submit(confirmation)}>
          {busy ? "Attendi…" : "Conferma"}
        </button>
      </div>
    </Dialog>}
  </section>;
}
