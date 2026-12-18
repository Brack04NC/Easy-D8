# Amministrazione senza un server pubblico

Il pannello lavora direttamente su Firestore con ruolo e claim verificati dalle regole. Lo strumento locale usa Firebase Admin SDK per assegnare ruoli e completare le cancellazioni di Authentication; non deve restare in esecuzione.

## Primo amministratore

Usa un PC fidato e avvia i comandi dalla cartella del progetto.

```sh
npm --prefix admin-tools ci
npm --prefix admin-tools run build
```

Usa Application Default Credentials con un'identità autorizzata su Authentication e Firestore. Se usi una chiave di servizio autorizzata, conservala fuori dal progetto e limita l'accesso al tuo utente. Configura il percorso della chiave in `GOOGLE_APPLICATION_CREDENTIALS`. Questa credenziale resta separata dalla configurazione Web pubblica.

Copia admin-tools/.env.example in admin-tools/.env.admin:

```powershell
Copy-Item admin-tools/.env.example admin-tools/.env.admin
```

Su Linux:

```sh
cp admin-tools/.env.example admin-tools/.env.admin
```

Imposta `GOOGLE_CLOUD_PROJECT` con l’ID effettivo del progetto beta. Il file viene caricato automaticamente dagli script. `firebase login` gestisce le credenziali della CLI separatamente. Apri un [invito](BETA_OPERAZIONI.md) per il tuo account e completa la verifica email prima di assegnare il ruolo.

```sh
npm --prefix admin-tools run admin -- --project ID_PROGETTO_BETA --email LA_TUA_EMAIL
```

L’assegnazione richiede un utente già esistente e attivo in Authentication, un’email verificata e un invito attivo. Lo script controlla l’invito e l’assenza di un job di cancellazione nella transazione che assegna il ruolo Firestore. Assegna anche il claim admin=true. Esci e rientra nell’app. Per revocare:

```sh
npm --prefix admin-tools run admin -- --project ID_PROGETTO_BETA --email LA_TUA_EMAIL --revoke
```

La revoca del ruolo nel database blocca l'accesso admin anche se un token precedente contiene ancora il claim. Non esiste una password admin predefinita in produzione. Non caricare .env.admin o la chiave nel sito, nello ZIP da condividere o in Git e non inviarli in chat.

## Funzioni del pannello

- Coda delle segnalazioni aperte e ricerca per riferimento di caso.
- Scheda di moderazione per UID, raggiungibile anche dalla segnalazione. Mostra il profilo disponibile, le ultime 50 segnalazioni associate e lo stato dell’eventuale cancellazione.
- Consultazione del singolo messaggio collegato al caso, decisione motivata su una segnalazione e oscuramento del messaggio tramite risoluzione.
- Blocco/sblocco con motivo; registro delle azioni immutabile dai client.
- Richiesta di eliminazione con conferma dell'UID e stato del job.

Le regole Firestore riservano il documento privato dell’account al suo titolare anche in presenza del ruolo di moderatore. La lettura amministrativa dei messaggi è limitata al singolo elemento collegato al caso aperto. Il segnalante riceve il riferimento e lo stato del caso. La motivazione interna e l’identificativo del moderatore rimangono nel documento riservato. Le regole proteggono gli amministratori da blocco e cancellazione tramite pannello.

Per bloccare o chiedere la cancellazione di un account senza profilo, apri la scheda usando l’UID già verificato dal gestore. La consultazione dell’email e la gestione delle sole identità Authentication richiedono l’accesso fidato del gestore. Lo sblocco riporta l’account in attesa. La sessione verificata dell’utente controlla nuovamente invito, profilo e consenso prima di ripristinare la visibilità.

## Esportazione

Verifica l’identità del richiedente e lo stato della richiesta. Su un terminale fidato, usa un percorso assoluto a un nuovo file `.json` in una cartella privata fuori dal repository.

```sh
npm --prefix admin-tools run privacy:export -- --project ID_PROGETTO_BETA --uid UID --output /percorso/privato/esportazione.json
npm --prefix admin-tools run privacy:export -- --project ID_PROGETTO_BETA --uid UID --output /percorso/privato/esportazione.json --apply
```

L’anteprima verifica che `privacyRequests/UID` sia aperta. Una sola esecuzione può riservare la richiesta in stato `processing`. Il file viene scritto in modo esclusivo con accesso ristretto e la richiesta passa a `generated`. Usa una cartella protetta anche dalle autorizzazioni del sistema operativo e gestisci il file con la durata approvata. Il file contiene un insieme delimitato di dati propri, compresi i messaggi scritti dall’utente. Valuta separatamente segnalazioni e registri amministrativi. Verifica la completezza rispetto alla richiesta e l’eventuale impatto sui diritti altrui prima della consegna.

Dopo la consegna sicura e documentata, registra lo stato `complete` con la data di consegna. Lo stesso comando permette di confermare la consegna di una vecchia richiesta che risultava `complete` solo perché era stato generato un file.

```sh
npm --prefix admin-tools run privacy:export -- --project ID_PROGETTO_BETA --uid UID --delivered --apply
```

Per una richiesta esterna, verifica l’identità tramite il canale privacy approvato e registra la richiesta con `--register --apply`. Puoi farlo anche mentre il job di cancellazione è `queued`. Se la registrazione riesce, il job attende la consegna o la chiusura dell’esportazione. Se il job ha già iniziato l’elaborazione, la CLI rifiuta la registrazione. Gestisci quel caso tramite il canale privacy e verifica quali dati sono ancora disponibili. Registra `closed` solo se il richiedente ha ritirato la richiesta o se è stata evasa separatamente e hai documentato l’esito. Usa rispettivamente `--close --resolution withdrawn --apply` o `--close --resolution fulfilled-outside --apply`.

Se la preparazione si interrompe, controlla prima che il processo sia terminato. Per confermare un file già scritto usa `--confirm-generated --output /percorso/privato/esportazione.json --apply`. Il file deve corrispondere alla prenotazione corrente e all’UID. Se il file valido manca, rimuovi con la procedura locale eventuali file `.partial` e usa `--reset-processing --apply` per riaprire la richiesta. Tutte le azioni offrono un’anteprima omettendo `--apply`.

## Conservazione circoscritta

Usa `case:hold` solo dopo la decisione del referente autorizzato. Parti dall’ID della segnalazione e prepara fuori dal checkout una nota testuale minima già verificata. Indica una data futura di riesame. Ometti dati personali, pareri non necessari e estratti di chat.

```sh
npm --prefix admin-tools run case:hold -- --project ID_PROGETTO_BETA --report-id ID_SEGNALAZIONE --review AAAA-MM-GG --note-file /percorso/privato/nota.txt
npm --prefix admin-tools run case:hold -- --project ID_PROGETTO_BETA --report-id ID_SEGNALAZIONE --review AAAA-MM-GG --note-file /percorso/privato/nota.txt --apply
```

Lo strumento archivia in `caseHolds` una nota e i riferimenti tecnici minimi, con chiave derivata dall’ID della segnalazione. Valuta prima di `cleanup` gli eventuali vincoli che richiedono un’azione ulteriore del gestore. Riesamina alla data registrata e chiudi quando cessa la necessità. Puoi usare `--report-id` o `--hold-id` con l’hash restituito dalla CLI.

```sh
npm --prefix admin-tools run case:hold -- --project ID_PROGETTO_BETA --hold-id HASH_RESTITUITO --release
npm --prefix admin-tools run case:hold -- --project ID_PROGETTO_BETA --hold-id HASH_RESTITUITO --release --apply
```

## Blocco

Il blocco imposta account e profilo su blocked e nasconde il profilo in un'unica transazione. Le regole negano letture della community, scritture e messaggi anche con sessioni già aperte. I dati già letti non possono essere cancellati da un dispositivo remoto.

L'utente può ancora fare login Firebase e leggere il proprio stato per visualizzare il messaggio di blocco. Per **disabilitare anche Authentication** usa Firebase Console → Authentication → Users → utente → disabilita. In quel caso, prima di sbloccarlo definitivamente, devi riabilitarlo anche nella console.

## Eliminazione completa

Il pannello blocca e nasconde subito il profilo e crea deletionJobs/UID con stato queued. Non esiste un worker cloud: la rimozione definitiva rimane in attesa del tuo comando locale.

Anteprima di una richiesta:

```sh
npm --prefix admin-tools run cleanup -- --project ID_PROGETTO_BETA --target UID
```

Esecuzione della richiesta già confermata nel pannello:

```sh
npm --prefix admin-tools run cleanup -- --project ID_PROGETTO_BETA --target UID --apply
```

Per tutte le richieste in attesa (al massimo 100 per esecuzione, poi ripeti):

```sh
npm --prefix admin-tools run cleanup -- --project ID_PROGETTO_BETA --all
npm --prefix admin-tools run cleanup -- --project ID_PROGETTO_BETA --all --apply
```

Usa un solo selettore per esecuzione. Con `--all --apply` la CLI esamina ciascun job del lotto e riepiloga quelli completati, rinviati e da verificare. Un job incoerente viene segnalato e gli altri job restano elaborabili. Il comando esce con codice diverso da zero se almeno un job è in attesa di esportazione o richiede un intervento.

Lo strumento disabilita e revoca l’accesso Auth, elimina account, profilo, preferenze, salvataggi, profili passati, interessi, match, messaggi, blocchi e segnalazioni collegati, rimuove i riferimenti nei salvataggi e passaggi altrui e infine cancella l’identità Auth. Riesamina per conto proprio eventuali copie di recupero esterne e la conservazione eccezionale.

Il worker attende la consegna o la chiusura documentata di un’esportazione già richiesta. Se una vecchia esportazione risulta completata senza data di consegna, verifica l’esito e registralo prima di rilanciare il job. Pianifica con il richiedente una conferma attraverso il contatto privacy verificato. L’account perde l’accesso all’app durante la cancellazione e il gestore può verificare lo stato dal terminale fidato.

Il job completato conserva per la finestra approvata lo stato, le date operative e l’UID come chiave tecnica. Le nuove voci del registro amministrativo conservano azione, operatore, destinatario e data. Formula la motivazione mostrata all’account in modo essenziale e tutela l’identità di chi segnala.

I job sono idempotenti e hanno un lease di circa due minuti. Se il PC o il comando si interrompe, attendi la scadenza e ripeti. I job in errore vengono ripresi quando esegui nuovamente cleanup; non c'è un retry automatico mentre il PC è spento. Se esegui due istanze, il lease evita la normale elaborazione contemporanea dello stesso job.

Cancellare solo l'utente dalla console Auth **non elimina i dati Firestore**. Se devi intervenire manualmente segui tutta la relazione dei dati oppure usa lo strumento fornito.

## Manutenzione della conservazione

Fai approvare dal gestore i termini e assegna un responsabile per eseguire periodicamente l’anteprima e l’applicazione. Le opzioni riportano le finestre proposte per la beta, 30 giorni per job e richieste privacy conclusi e 90 giorni per segnalazioni chiuse e audit. Sostituiscile con i termini approvati. Conserva la prova dell’esecuzione nel registro operativo ristretto.

```sh
npm --prefix admin-tools run retention:privacy -- --project ID_PROGETTO_BETA --privacy-days 30 --report-days 90 --audit-days 90
npm --prefix admin-tools run retention:privacy -- --project ID_PROGETTO_BETA --privacy-days 30 --report-days 90 --audit-days 90 --apply
```

La manutenzione rimuove i riferimenti tecnici insieme alle segnalazioni scadute e riduce i vecchi job conclusi e le vecchie voci audit rimuovendo i campi superflui. Lascia in coda i casi aperti. Le registrazioni `caseHolds` richiedono un riesame separato. Completa eventuali conservazioni autorizzate prima di applicare le rimozioni. Verifica separatamente copie di recupero, file locali e registri esterni. La pianificazione è operativa e richiede un’esecuzione autorizzata.

## Prova senza credenziali reali

Con emulatori Auth/Firestore in esecuzione sul progetto demo-easy-d8:

```sh
npm --prefix admin-tools run seed:emulator
npm run dev:emulator
```

Accedi con admin@example.test, alice@example.test o bob@example.test. Password locale: EasyD8-Local-Test-2026!

Per completare le eliminazioni locali:

```sh
npm --prefix admin-tools run cleanup -- --project demo-easy-d8 --emulator --all --apply
```

Gli script rifiutano il flag emulator con altri progetti. Non riusare in produzione queste credenziali fittizie. La chiave privata non serve per gli emulatori.
