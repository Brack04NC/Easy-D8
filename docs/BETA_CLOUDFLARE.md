# Pubblicare la beta privata su Cloudflare Pages

## Collaudo a due

Per il collaudo tra i due coideatori usa gli emulatori Firebase e i profili fittizi `alice@example.test` e `bob@example.test`. L’account fittizio `admin@example.test` serve per le prove di moderazione. Puoi cominciare subito con Node 24 e Java 21, seguendo [Avvio in locale](../README.md#avvio-in-locale). Per provare match, chat e blocco, apri due profili browser collegati alla stessa istanza degli emulatori. Ogni avvio separato degli emulatori ha i propri dati.

## Eventuale uso online con dati reali

I passaggi seguenti riguardano un’eventuale pubblicazione su Cloudflare Pages Free per l’hosting HTTPS, Firebase Spark per Auth e Firestore e GitHub Actions per CI. Il controllo `build:beta` e i documenti approvati riguardano questo percorso. Il progetto include un limite tecnico di 20 inviti attivi, compresi quelli amministrativi. Il collaudo previsto resta a due e usa dati fittizi.

Per un uso con dati reali, identifica chi determina finalità e mezzi del trattamento. Il titolare può essere una persona fisica anche senza società. Valuta l’eventuale carattere esclusivamente personale o domestico in base al modo d’uso effettivo, alle persone che possono accedere e alla circolazione dei dati. [GDPR, artt. 2 e 4](https://eur-lex.europa.eu/eli/reg/2016/679/oj)

## Scelta dei servizi e quote

Firebase Spark consente di riusare l’implementazione con Auth, regole Firestore, indici, test con emulatori e CLI amministrativa. Il passaggio a Supabase Free richiederebbe mappare i dati su Postgres, riscrivere autorizzazioni e operazioni atomiche e rieseguire i collaudi. Rivaluta la scelta solo dopo aver misurato i consumi effettivi della beta, la latenza, le esigenze di cancellazione e il costo operativo dei due piani. Il tier gratuito di Firestore offre, per un solo database idoneo per progetto, 50.000 letture, 20.000 scritture e 20.000 eliminazioni al giorno. Misura anche l’uso di Authentication e il numero di build Pages. [Quote Firestore](https://firebase.google.com/docs/firestore/quotas) · [Limiti Authentication](https://firebase.google.com/docs/auth/limits) · [Limiti Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/) · [Piani Supabase](https://supabase.com/pricing)

## 1. Preparare il progetto Firebase

1. Crea un progetto Firebase dedicato, con piano Spark e senza Google Analytics. Crea Cloud Firestore in modalità produzione scegliendo una località europea adatta prima di confermare. Se riusi un progetto, verifica l’autorizzazione, la posizione di Firestore e la presenza di dati o regole precedenti. La località Firestore non stabilisce da sola dove siano trattati tutti i dati dai fornitori.
2. Registra un’app Web e conserva i valori della configurazione Web. In Authentication abilita il provider Email/Password e prepara i template di verifica e recupero. I valori Web saranno incorporati nella build. Le credenziali amministrative e i collegamenti individuali di invito devono restare fuori da Git, Pages e dalla CI.
3. Aggiungi il dominio HTTPS effettivo della beta a **Authentication → Settings → Authorized domains**. Usa il nome host senza schema o percorso. Le anteprime demo non richiedono domini autenticati. Usa l’`authDomain` indicato dalla configurazione dell’app Firebase.
4. Autenticati da un terminale fidato e verifica il progetto selezionato. Se riusi un database esistente, sospendi l’accesso prima della migrazione, prova l’anteprima e verifica la versione 3 di profili e match. Distribuisci regole e indici. Riapri gli inviti dopo aver collaudato il nuovo frontend con le nuove regole. [Migrazione](MIGRAZIONE.md)

```sh
npm ci
npx firebase login
npx firebase projects:list
npx firebase deploy --only firestore:rules,firestore:indexes --project ID_PROGETTO_BETA
```

Attendi che gli indici risultino pronti. Vedi i riferimenti per [località Firestore](https://firebase.google.com/docs/firestore/locations), [Email/Password](https://firebase.google.com/docs/auth/web/password-auth) e [Firebase CLI](https://firebase.google.com/docs/cli).

## 2. Compilare e pubblicare

Prima della pubblicazione completa le tre pagine in `public/privacy/`, `public/terms/` e `public/support/` dopo lo [screening prima del rilascio](#screening-prima-del-rilascio). Usa identità, recapiti, condizioni del servizio e policy effettivi approvati dal gestore. Rimuovi i segnaposto tra parentesi quadre e il paragrafo `class="draft"` da ciascuna pagina solo a revisione conclusa.

Da [BETA_APPROVAZIONE.example.json](BETA_APPROVAZIONE.example.json) prepara il record al termine della revisione. Salvalo in `.beta-release-approval.json` nella radice del checkout per una build locale, oppure come JSON nella variabile di build `EASY_D8_BETA_RELEASE_APPROVAL` in Cloudflare Pages. Il record non è incorporato nell’app. Conserva nel registro privato il provvedimento o ticket corrispondente e le prove della revisione. Nel record usa solo il suo riferimento, senza nominativi, chiavi o recapiti privati.

| Campo | Valore approvato |
| --- | --- |
| `reference` | Riferimento del record di approvazione, in 3–80 caratteri tra lettere e cifre, con `.`, `_`, `/` o `-` ammessi dopo il primo carattere |
| `approvedAt` | Data e ora effettive dell’approvazione in UTC, formato `AAAA-MM-GGThh:mm:ssZ` |
| `firebaseProjectId` | ID effettivo del progetto beta, uguale a `VITE_FIREBASE_PROJECT_ID` |
| `siteOrigin` | Origine HTTPS approvata, con host e senza percorso né barra finale |
| `communityVersion` e `matchingConsentVersion` | Le versioni del testo effettivo approvato, coerenti con `src/lib/domain.ts` e le regole Firestore |
| `documents.privacy`, `documents.terms`, `documents.support` | SHA-256 esadecimali minuscoli dei tre file HTML approvati |

```sh
sha256sum public/privacy/index.html public/terms/index.html public/support/index.html
```

Una modifica a una pagina richiede di confrontare testo e hash e di aggiornare l’approvazione. Quando cambiano gli impegni o le finalità cui si riferisce il consenso, aggiorna anche le versioni e collauda la nuova acquisizione con utenti sintetici. Il controllo della build verifica coerenza di configurazione, versione e impronte. La build beta avvia l’app connessa e registra il service worker sull’origine HTTPS approvata. Su un alias diverso mostra l’indicazione di aprire l’URL dell’invito. Proteggi anche gli URL alternativi nella configurazione di Cloudflare e ripeti il controllo da una sessione anonima. [Accesso alle anteprime](https://developers.cloudflare.com/pages/configuration/preview-deployments/)

### Direct Upload manuale

Nel checkout approvato copia `.env.example` in `.env.local` e inserisci la configurazione Web del progetto beta. Mantieni `.env.local` fuori da Git.

| Variabili | Valore per la beta |
| --- | --- |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` | Valori Web forniti da Firebase Console |
| `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID` | Valori Web, se presenti |
| `VITE_FIREBASE_USE_EMULATORS` | `false` |
| `VITE_APP_MODE` | `connected` |
| `VITE_BASE_PATH` | `/` |
| `VITE_FIREBASE_APP_CHECK_SITE_KEY` | Lascia vuoto finché App Check Web non è configurato e collaudato |

```sh
npm ci
npm run build:beta
```

In **Cloudflare → Workers & Pages → Pages** usa Direct Upload con il contenuto di `dist-beta/` generato dal comando appena concluso con successo. La build rimuove il precedente output beta prima dei controlli, assembla i file in una directory temporanea e espone `dist-beta/` dopo compilazione e generazione della PWA. Controlla che l’output contenga `index.html`, `sw.js`, `_headers`, `robots.txt` e le tre pagine informative. `dist/` è l’output di sviluppo, CI e demo. Configura la build prima dell’upload, associa il dominio approvato nel progetto Pages e attendi che DNS e HTTPS siano attivi. Se prevedi di usare l’integrazione Git, scegli il tipo di progetto Pages prima di crearlo. [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) · [Domini personalizzati](https://developers.cloudflare.com/pages/configuration/custom-domains/)

Lo staging temporaneo è `.dist-beta-staging/`. Se rimane dopo l’interruzione del processo, verifica che la build sia terminata, rimuovi lo staging e riesegui il comando prima di consegnare l’artefatto.

### Git integration con progetti distinti

| Impostazione | Progetto beta | Progetto demo separato |
| --- | --- | --- |
| Directory sorgente | Radice del repository | Radice del repository |
| Build command | `npm run build:beta` | `npm run build:demo` |
| Output directory | `dist-beta` | `dist` |
| `NODE_VERSION` | `24` | `24` |
| `VITE_APP_MODE` | `connected` | `demo` |
| `VITE_BASE_PATH` | `/` | `/` |
| Configurazione Firebase Web | Solo il progetto beta, come nella tabella sopra | Lascia i campi Firebase vuoti |
| `EASY_D8_BETA_RELEASE_APPROVAL` | Record JSON approvato | Assente |

Configura un branch di produzione approvato e disattiva le distribuzioni preview nel progetto beta. Per le anteprime usa il progetto demo o un upload manuale del `dist/` generato dalla demo. Mantieni i controlli GitHub richiesti prima della pubblicazione. La CI verifica la build connessa con configurazione sintetica e la demo. La build `build:beta` con l’approvazione effettiva si esegue sulla destinazione autorizzata. [Configurazione build](https://developers.cloudflare.com/pages/configuration/build-configuration/) · [Controlli dei branch](https://developers.cloudflare.com/pages/configuration/branch-build-controls/)

## 3. Collaudare prima di invitare il gruppo

- Controlla HTTPS, `X-Robots-Tag` e i collegamenti a `/privacy/`, `/terms/`, `/support/` dal dominio reale, anche da una finestra anonima. `public/_headers` applica `noindex` alla distribuzione Cloudflare. I crawler devono poter ricevere l’header per leggerlo. L’accesso ai dati è governato dall’invito e dalle regole Firestore, mentre le pagine informative sono accessibili senza login. [Header Pages](https://developers.cloudflare.com/pages/configuration/headers/)
- Con due account sintetici invitati e un account di controllo verifica invito, impostazione password, verifica email, accesso, impostazione avatar, conferma 18+ e accettazione delle versioni correnti. Senza consenso al matching la scoperta deve rimanere chiusa. Prova il recupero password sul dominio reale e verifica una sessione attiva durante le prove di revoca del consenso o dell’invito.
- Con i due partecipanti sintetici prova scoperta, reciprocità, invio di testo, segnalazione di profilo e messaggio, oscuramento circoscritto, blocco e percorso tramite Assistenza dopo il blocco. Verifica che un URL neutro resti testo semplice, senza anteprima o caricamento remoto. Controlla che l’amministratore possa leggere il solo messaggio collegato al caso aperto.
- Controlla su telefono i contatti reali di assistenza, privacy e condizioni. Verifica una segnalazione dopo il blocco, la ricezione del riferimento, la motivazione e il riesame senza esporre dati altrui. Prova export e cancellazione anche quando le richieste sono concorrenti. Esegui una simulazione di urgenza con soli metadati neutri.
- Dal dominio effettivo registra gli strumenti di storage e le richieste di rete in una sessione pulita, prima dell’accesso, dopo l’accesso e dopo l’uscita. Confronta i risultati con l’informativa, verifica nel pannello Cloudflare l’assenza di analytics e inserzioni per la beta e controlla i servizi Firebase abilitati. Se attivi App Check, verifica anche le richieste e lo storage di reCAPTCHA.
- Segui [le operazioni della beta](BETA_OPERAZIONI.md) per inviti, moderazione, richieste e sospensione. In caso di rollback del frontend, mantieni in uso soltanto una versione delle regole che protegge i dati della beta. Non ripristinare automaticamente regole precedenti all’invito.

## 4. Registrare il collaudo

Per il collaudo a due usa due identità fittizie invitate, un account fittizio amministrativo e, se serve come controllo, un’identità fittizia senza invito. Annota gli esiti di invito, blocco e revoca, accesso ai dati, segnalazioni, esportazione e cancellazione. Le prove possono svolgersi interamente negli emulatori.

Per un eventuale uso online con dati reali, registra conteggi aggregati e anomalie operative. Segui inviti, consumo Firestore, code e tempi di presa in carico. Come soglie proposte, indaga oltre il 50% delle quote giornaliere e sospendi nuove attivazioni al 70% finché conosci la causa. [Operazioni della beta](BETA_OPERAZIONI.md)

## Screening prima del rilascio

| Area | Decisione e prova del gestore |
| --- | --- |
| Informative e condizioni | Inserire titolare, gestore, indirizzi, contatti privacy, supporto, segnalazioni e riesame, versione, decorrenza, durata e chiusura. Approvare effettivamente i contenuti e collaudare i canali. |
| GDPR e categorie particolari | Mappare finalità, dati, basi dell’art. 6 e, dove necessario, condizione dell’art. 9. Verificare che il consenso esplicito al matching sia separato, informato, documentabile e revocabile, e che il suo ritiro renda effettivamente indisponibile il matching. Valutare separatamente dati privati, contenuto libero, moderazione e conservazione eccezionale. |
| Fornitori e conservazione | Registrare entità, ruoli, contratti, località, destinatari e trasferimenti, provare risposta ai diritti e consegna sicura delle esportazioni. Approvare tempi effettivi e trattamento di copie, log e casi aperti. |
| Web storage e telemetria | Inventariare storage, finalità, durata, ruoli e configurazioni lato provider sul dominio effettivo. Deliberare la classificazione dei soli strumenti necessari e gli adempimenti per eventuali strumenti ulteriori. [Garante, cookie e altri strumenti di tracciamento](https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/9677876) |
| DPIA | Effettuare e documentare lo screening dell’art. 35 prima di trattare dati reali, tenendo conto del contesto, della profilazione, dei dati che possono rivelare orientamento o vita sessuale, dei rischi per gli utenti e dell’eventuale coinvolgimento di minori. Condurre la valutazione quando richiesta e risolvere i rischi residui prima di lanciare. |
| DSA e 18+ | Valutare il ruolo del servizio rispetto agli artt. 2–3 del DSA, la diffusione dei profili a una platea limitata e le eventuali esenzioni concretamente applicabili. Mappare le procedure per notifiche, motivazioni, pericoli gravi, ricorsi e protezione dei minori rispetto agli artt. 16–20 e 28 ove pertinenti. L’invito e la data autodichiarata sostengono il requisito 18+. Verificare se occorrono ulteriori misure proporzionate all’uso effettivo. |

Fonti primarie per la valutazione del gestore. [GDPR, artt. 5–9, 12–22, 28, 32–35 e 44–49](https://eur-lex.europa.eu/eli/reg/2016/679/oj) · [Digital Services Act](https://eur-lex.europa.eu/eli/reg/2022/2065/oj) · [Garante, elenco dei trattamenti da sottoporre a DPIA](https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/9058979) · [Garante, revenge porn](https://www.garanteprivacy.it/temi/revengeporn)

## Consegna al gestore

Per il rilascio registrare il commit approvato e la CI completata, gli identificativi non segreti del progetto Firebase e Pages, il dominio beta, la revisione delle regole e indici, la versione delle informative, i responsabili, l’esito dello smoke test e la data del primo riesame. La pubblicazione, l’apertura degli inviti reali e le verifiche di produzione vanno eseguite dal gestore autorizzato. I risultati della demo, degli emulatori o della CI restano prove del relativo ambiente.
