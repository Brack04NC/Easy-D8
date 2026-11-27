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

Lo script richiede un utente già esistente, attivo in Authentication e con email verificata. Assegna claim admin=true e ruolo Firestore. Esci e rientra nell'app. Per revocare:

```sh
npm --prefix admin-tools run admin -- --project ID_PROGETTO_BETA --email LA_TUA_EMAIL --revoke
```

La revoca del ruolo nel database blocca l'accesso admin anche se un token precedente contiene ancora il claim. Non esiste una password admin predefinita in produzione. Non caricare .env.admin o la chiave nel sito, nello ZIP da condividere o in Git e non inviarli in chat.

## Funzioni del pannello

- Elenco di tutti gli account **dell'app**, inclusi quelli con profilo ancora da completare, a pagine di 25.
- Ricerca per email esatta e filtro locale sui risultati caricati.
- Esame di profilo, email, data di nascita privata, stato e ultime 50 segnalazioni ricevute.
- Blocco/sblocco con motivo; registro delle azioni immutabile dai client.
- Richiesta di eliminazione con conferma dell'UID e stato del job.

Il pannello non espone password/hash, non legge chat di cui l'admin non è partecipante e non permette di bloccare o eliminare se stesso o altri amministratori. I ruoli si gestiscono dallo strumento fidato.

L'elenco riguarda i documenti accounts inizializzati dall'app. Un'identità presente soltanto nella console Auth, che non ha mai completato l'inizializzazione dell'app, si gestisce dalla console Firebase. Il dato emailVerified nel dettaglio è quello sincronizzato dall'ultimo token verificato nelle regole; non è una lettura in tempo reale dell'Admin SDK.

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

Lo strumento disabilita/revoca l'accesso Auth, elimina account, profilo, preferenze, salvataggi, profili passati, interessi, match, messaggi, blocchi e segnalazioni collegati, rimuove i riferimenti nei salvataggi/passaggi altrui e infine cancella l'identità Auth. Le foto ospitate da terzi e gli eventuali backup esterni non vengono cancellati.

Rimangono il registro minimo admin e il job tecnico completo. Il job impedisce di ricreare un account con lo stesso UID durante la procedura. Non vieta una nuova registrazione con un UID diverso.

I job sono idempotenti e hanno un lease di circa due minuti. Se il PC o il comando si interrompe, attendi la scadenza e ripeti. I job in errore vengono ripresi quando esegui nuovamente cleanup; non c'è un retry automatico mentre il PC è spento. Se esegui due istanze, il lease evita la normale elaborazione contemporanea dello stesso job.

Cancellare solo l'utente dalla console Auth **non elimina i dati Firestore**. Se devi intervenire manualmente segui tutta la relazione dei dati oppure usa lo strumento fornito.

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
