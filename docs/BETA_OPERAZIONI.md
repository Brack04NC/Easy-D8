# Operazioni della beta privata

La prima coorte è limitata operativamente a 20 persone. Prima di abilitare un nuovo partecipante, controlla il numero di inviti attivi nel registro privato. Definisci chi gestisce inviti, segnalazioni, cancellazioni e richieste privacy, e mantieni il registro accessibile solo ai responsabili.

## Aprire e revocare un invito

Prepara la configurazione Admin SDK su un terminale fidato, con `GOOGLE_CLOUD_PROJECT` impostato sul progetto beta e Application Default Credentials autorizzate. `firebase login` riguarda la CLI e ha un flusso distinto da queste credenziali. Vedi [Amministrazione](ADMIN.md) per preparare lo strumento e gestire i ruoli.

Esegui prima l’anteprima per controllare progetto, indirizzo e azione. L’applicazione dell’invito modifica Authentication e Firestore. Usa nella riga di comando solo l’indirizzo di una persona che hai concordato di invitare.

```sh
npm --prefix admin-tools ci
npm --prefix admin-tools run beta:invite -- --project ID_PROGETTO_BETA --email EMAIL_INVITATO
npm --prefix admin-tools run beta:invite -- --project ID_PROGETTO_BETA --email EMAIL_INVITATO --apply
```

Consegna i collegamenti soltanto alla persona invitata tramite il canale privato concordato, insieme all’URL della beta. Se il comando genera entrambi i link, chiedi di verificare prima l’email e poi di impostare la password. Tienili fuori da log condivisi e ticket. Gestisci nello stesso modo l’account che userai per amministrare la beta. Dopo aver verificato quell’email, assegna il ruolo seguendo [Amministrazione](ADMIN.md).

Per ritirare un invito, verifica di nuovo l’anteprima e poi applica la revoca.

```sh
npm --prefix admin-tools run beta:invite -- --project ID_PROGETTO_BETA --email EMAIL_INVITATO --revoke
npm --prefix admin-tools run beta:invite -- --project ID_PROGETTO_BETA --email EMAIL_INVITATO --revoke --apply
```

La revoca interrompe l’accesso alla community e nasconde il profilo. Se la persona è anche bloccata per moderazione, riattiva prima l’invito e poi sblocca l’account nel pannello quando appropriato. Per cancellare l’account e i dati usa la procedura di eliminazione. Per un collaudo del comando su emulatori, sostituisci `ID_PROGETTO_BETA` con `demo-easy-d8` e aggiungi `--emulator`.

## Moderazione, privacy e chiusura

- Una segnalazione va esaminata da un amministratore. Registra l’esito con la quantità minima di dati necessaria. Distingui la revoca dell’invito, il blocco amministrativo e la rimozione definitiva dell’identità e dei dati.
- Controlla la coda `deletionJobs` durante la beta e completa le richieste con `cleanup`, a partire dalla modalità di anteprima descritta in [Amministrazione](ADMIN.md). Registra l’esito e verifica eventuali riferimenti da gestire presso terzi, ad esempio una foto ospitata su un servizio esterno.
- Completa le bozze informative con il titolare e i contatti, le basi giuridiche per finalità, i fornitori e i trasferimenti eventualmente applicabili, i tempi concreti per ogni categoria di dati e le modalità di esercizio dei diritti. Valuta con il gestore i rischi del contesto di incontri, i dati eventualmente sensibili e l’eventuale necessità di una valutazione d’impatto. Imposta un processo per richieste, incidenti e chiusura della beta prima di usare dati reali.
- In caso di sospensione, interrompi l’apertura di nuovi inviti, revoca quelli necessari e verifica l’effetto su sessioni già attive. In caso di chiusura, comunicala agli invitati e applica le decisioni sulla conservazione. Le bozze si trovano nelle tre pagine collegate prima dell’accesso e vanno completate con i dati effettivi del gestore.
