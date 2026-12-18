# Operazioni della beta privata

## Collaudo tra coideatori

Avvia gli emulatori come in [Avvio in locale](../README.md#avvio-in-locale). Usa `alice@example.test` e `bob@example.test` in due profili browser della stessa istanza per provare incontro, chat, blocco e segnalazione. Usa `admin@example.test` in una sessione separata per verificare la moderazione. Il collaudo con dati fittizi può partire senza un account cloud o un record di approvazione della pubblicazione.

## Eventuale uso online con dati reali

Per questo percorso segui lo [screening e la build di rilascio](BETA_CLOUDFLARE.md). La persona o le persone che gestiranno il trattamento possono operare come persone fisiche. I ruoli e l’eventuale uso esclusivamente personale o domestico si valutano sulla situazione effettiva. Prima di usare i flussi seguenti con dati reali, identifica chi presidierà inviti, moderazione, sicurezza e richieste privacy. La CLI applica il limite tecnico di 20 inviti attivi, compresi quelli amministrativi.

## Aprire e revocare un invito

Prepara la configurazione Admin SDK su un terminale fidato, con `GOOGLE_CLOUD_PROJECT` impostato sul progetto beta e Application Default Credentials autorizzate. `firebase login` riguarda la CLI e ha un flusso distinto da queste credenziali. Vedi [Amministrazione](ADMIN.md) per preparare lo strumento e gestire i ruoli.

Esegui prima l’anteprima per controllare progetto, indirizzo e azione. L’applicazione dell’invito modifica Authentication e Firestore. Usa nella riga di comando solo l’indirizzo di una persona che hai concordato di invitare.

```sh
npm --prefix admin-tools ci
npm --prefix admin-tools run beta:invite -- --project ID_PROGETTO_BETA --email EMAIL_INVITATO
npm --prefix admin-tools run beta:invite -- --project ID_PROGETTO_BETA --email EMAIL_INVITATO --apply
```

Consegna i collegamenti soltanto alla persona invitata tramite il canale privato concordato, insieme all’URL della beta. Se il comando genera entrambi i link, chiedi di verificare prima l’email e poi di impostare la password. Tienili fuori da log condivisi e ticket. Gestisci nello stesso modo l’account che userai per amministrare la beta. Dopo aver verificato quell’email, assegna il ruolo seguendo [Amministrazione](ADMIN.md).

La data di nascita è autodichiarata e la verifica email conferma il controllo dell’indirizzo. Prima dell’invito conferma individualmente i requisiti e il canale di contatto concordato. Gestisci il sospetto di minore età con la procedura qui sotto. Verifica giornalmente gli inviti inutilizzati in vista della scadenza proposta di 14 giorni e revocali manualmente secondo la policy approvata.

Per ritirare un invito, verifica di nuovo l’anteprima e poi applica la revoca.

```sh
npm --prefix admin-tools run beta:invite -- --project ID_PROGETTO_BETA --email EMAIL_INVITATO --revoke
npm --prefix admin-tools run beta:invite -- --project ID_PROGETTO_BETA --email EMAIL_INVITATO --revoke --apply
```

La revoca interrompe l’accesso alla community e nasconde il profilo. Se la persona è anche bloccata per moderazione, riattiva prima l’invito e poi sblocca l’account nel pannello quando appropriato. Per cancellare l’account e i dati usa la procedura di eliminazione. Per un collaudo del comando su emulatori, sostituisci `ID_PROGETTO_BETA` con `demo-easy-d8` e aggiungi `--emulator`.

## Moderazione, blocco e riesame

Applica le regole della community a profili, bio, chat private e altri spazi Easy-D8. Sono vietati nudità, contenuti sessualmente espliciti e link destinati a mostrarli, oltre a coercizione, minacce, molestie, ricatti, sfruttamento e condivisione non consensuale di intimità. Sono consentite conversazioni rispettose tra adulti su limiti personali, consenso, salute e sicurezza. Gli avatar sono locali. La chat accetta solo testo e mostra gli URL come testo semplice. Le segnalazioni e il riesame umano servono a valutare il contenuto nel suo contesto. [Regole della community](../public/terms/index.html)

1. Accetta segnalazioni di profili o singoli messaggi nell’app. La ricevuta mostra un riferimento del caso utilizzabile anche dopo un blocco. Mantieni attivo il canale di assistenza per chi ha bloccato l’altra persona, non vede più il contenuto o è fuori dall’app. Raccogli il riferimento o i pochi dati necessari per individuare il caso, oltre a una descrizione breve. Evita richieste di trasmissione di materiale intimo o riguardante minori.
2. Controlla la coda aperta ogni giorno. Usa l’ordine dal caso meno recente e la paginazione fino a verificare tutte le richieste da esaminare. Verifica anche le categorie urgenti. Per un messaggio consulta il singolo elemento collegato al caso. Registra categoria, riferimento, orario, motivazione, misura adottata e operatore nella quantità necessaria. Proteggi l’identità di chi segnala nelle comunicazioni all’altra persona.
3. Decidi se archiviare il caso, risolverlo con motivazioni, rimuovere il testo del messaggio collegato, bloccare l’account o revocare l’invito. La rimozione del testo è irreversibile dal pannello. Verifica prima se il referente autorizzato deve conservare informazioni minime per un caso specifico. Informa le persone interessate con la motivazione e la misura adottata quando le regole e il caso lo consentono.
4. Offri il riesame tramite il contatto pubblicato in Assistenza. Conferma la ricezione, cerca il caso tramite il riferimento della ricevuta o verifica gli elementi minimi disponibili. Se possibile incarica una persona diversa da chi ha preso la prima decisione. Registra esito, motivazione e data. Comunica la decisione e le misure di correzione disponibili con le limitazioni del caso.

### Sospetti di minore età, materiale illecito o pericolo

- In caso di pericolo immediato in Italia indirizza al 112. Per sospetto di minore età, coercizione, sfruttamento o materiale illecito, proteggi subito chi è esposto. Sospendi l’accesso o nascondi il contenuto quando pertinente e porta il caso al referente autorizzato senza attendere la normale revisione della coda.
- Evita di scaricare, replicare o inoltrare materiale intimo o illecito. Conserva riferimenti e metadati indispensabili con accesso ristretto. Se una conservazione mirata è necessaria, documenta motivazione, caso, perimetro, accessi, scadenza e chi autorizza la rimozione del vincolo. Chiedi indicazioni ai referenti legali e alle autorità competenti per eventuali obblighi e modalità di comunicazione e conservazione. Interrompi la cancellazione del solo materiale coperto da un vincolo effettivo.
- Per materiale intimo diffuso senza consenso, indica il canale del Garante quando pertinente. Per segnalazioni di reati informatici usa il canale della Polizia Postale appropriato al caso. [Garante, revenge porn](https://www.garanteprivacy.it/temi/revengeporn) · [Commissariato di PS online](https://www.commissariatodips.it/) · [Commissione europea, numero 112](https://digital-strategy.ec.europa.eu/en/policies/112)

Lo strumento fidato `case:hold` registra una nota minima già verificata, il riferimento derivato dalla segnalazione e una data di riesame. Evita nella nota identificativi, testo dei messaggi, immagini e dati superflui. La registrazione è separata dai dati ordinari. Se serve conservare altro materiale, il referente determina il perimetro e la modalità autorizzata prima di eseguire le cancellazioni ordinarie. Vedi [Conservazione circoscritta](ADMIN.md#conservazione-circoscritta).

## Richieste privacy e cancellazione

- Controlla ogni giorno le richieste di esportazione e cancellazione. Usa il contatto privacy per chi ha perso l’accesso. Verifica l’identità con una modalità proporzionata, registra ricezione e scadenza e proteggi le informazioni su altre persone. Usa [lo strumento di esportazione](ADMIN.md#esportazione) e consegna il risultato tramite un canale concordato e sicuro. Distingui preparazione, consegna e chiusura autorizzata. Conserva il file di lavoro solo per il tempo necessario e registra l’esito della consegna.
- La revoca del consenso al matching è disponibile nell’area Privacy. Chiude scoperta, match e chat e nasconde il profilo. Usa il contatto privacy anche per il ritiro del consenso quando l’account è inaccessibile. Gestisci le richieste di cancellazione separatamente. Prima di eseguire `cleanup`, verifica lo stato in `deletionJobs`, le richieste di esportazione e l’eventuale conservazione circoscritta autorizzata. Registra le richieste esterne verificate anche se la cancellazione è già in coda, finché il job è `queued`. Se le due richieste sono pendenti, concorda una consegna sicura o registra una chiusura autorizzata per l’esportazione prima della rimozione. Usa l’anteprima descritta in [Amministrazione](ADMIN.md), esegui il job dal terminale fidato e registra rimozione e anomalie. Con `--all`, controlla i job rinviati o da verificare anche se altri risultano completati.
- Il GDPR prevede di rispondere di norma entro un mese dal ricevimento. Per estendere il termine nei casi consentiti, informa l’interessato entro il primo mese. In caso di violazione dei dati valuta tempestivamente rischio, comunicazione agli interessati ed eventuale notifica all’autorità, ove richiesta entro 72 ore da quando ne vieni a conoscenza, salvo ritardo motivato. [GDPR, artt. 12, 33 e 34](https://eur-lex.europa.eu/eli/reg/2016/679/oj)

### Conservazione da approvare

| Categoria | Proposta operativa per la beta |
| --- | --- |
| Invito inutilizzato | 14 giorni, con controllo e revoca manuali |
| Cancellazione richiesta | Obiettivo operativo di 7 giorni per completare il job, previa verifica e salvi vincoli documentati |
| Stato tecnico di esportazione o cancellazione conclusa | 30 giorni dalla consegna, chiusura autorizzata o completamento del job, con minimizzazione del job concluso |
| Segnalazione ordinaria chiusa e audit | 90 giorni dalla revisione per le segnalazioni e dalla creazione per gli eventi audit, salvo esigenza specifica motivata |
| Copie di recupero, se adottate | Massimo proposto di 30 giorni, con accesso circoscritto e procedura di riapplicazione delle cancellazioni in caso di ripristino |
| Account attivi, profili e chat | Definire in funzione della durata della beta e del periodo strettamente necessario per ogni finalità |
| Conservazione eccezionale | Termine, accesso e riesame per singolo caso. Rimuovi il vincolo quando la finalità che lo giustifica cessa |

Indica nell’informativa i tempi effettivamente approvati. Durante il controllo giornaliero riesamina gli inviti inutilizzati in base alla data di attivazione e allo stato di accesso disponibile. Ogni settimana avvia un’anteprima della manutenzione dei record ordinari. Gli argomenti qui riportano le finestre proposte. Sostituiscile con i tempi approvati prima di eseguire `--apply`.

```sh
npm --prefix admin-tools run build
npm --prefix admin-tools run retention:privacy -- --project ID_PROGETTO_BETA --privacy-days 30 --report-days 90 --audit-days 90
npm --prefix admin-tools run retention:privacy -- --project ID_PROGETTO_BETA --privacy-days 30 --report-days 90 --audit-days 90 --apply
```

La manutenzione elimina record terminali oltre il termine e riferimenti collegati alle segnalazioni ordinarie. Riduce i metadati storici rimasti dove previsto. Le richieste ancora aperte o in preparazione e le conservazioni eccezionali si riesaminano con i propri flussi. Il comando è manuale. Registra esecuzione, conteggi, anomalie e controllo delle scadenze. Prova anteprima, applicazione e ripetizione sugli emulatori con record sintetici ordinari, pendenti e soggetti a conservazione. Il registro deve coprire anche copie di recupero, file locali di export e residui dei fornitori, che hanno procedure separate.

## Sospensione o chiusura

Interrompi i nuovi inviti se le verifiche di rollout falliscono, la coda non è presidiata, c’è un incidente o non puoi proteggere i dati già raccolti. Rimuovi o revoca l’accesso interessato e verifica una sessione già aperta. In caso di chiusura informa gli invitati, lascia un canale per le richieste pendenti e applica le decisioni approvate sulla conservazione. Mantieni un referente con accesso fino all’ultima operazione necessaria.
