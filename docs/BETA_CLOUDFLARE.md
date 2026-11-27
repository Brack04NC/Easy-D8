# Pubblicare la beta privata su Cloudflare Pages

La beta usa Cloudflare Pages per la PWA statica e Firebase Authentication e Firestore per le operazioni dell’app. Il target iniziale è un gruppo di massimo 20 invitati. Firebase Hosting, Cloud Functions, analytics e SDK di advertising sono fuori da questo flusso.

## 1. Preparare il progetto Firebase

1. Crea un progetto Firebase dedicato, con piano Spark e senza Google Analytics. Crea Cloud Firestore in modalità produzione scegliendo una località europea adatta prima di confermare. Se riusi un progetto, verifica l’autorizzazione, la posizione di Firestore e la presenza di dati o regole precedenti. La località Firestore non stabilisce da sola dove siano trattati tutti i dati dai fornitori.
2. Registra un’app Web e conserva i valori della configurazione Web. In Authentication abilita il provider Email/Password e prepara i template di verifica e recupero. I valori Web saranno incorporati nella build. Le credenziali amministrative e i collegamenti individuali di invito devono restare fuori da Git, Pages e dalla CI.
3. Aggiungi il dominio HTTPS effettivo della beta a **Authentication → Settings → Authorized domains**. Usa il nome host senza schema o percorso. Le anteprime demo non richiedono domini autenticati. Usa l’`authDomain` indicato dalla configurazione dell’app Firebase.
4. Autenticati da un terminale fidato, verifica il progetto selezionato e distribuisci soltanto regole e indici. Se riusi un database esistente, stabilisci prima la compatibilità dei dati e conserva una copia delle regole correnti per poter tornare indietro.

```sh
npm ci
npx firebase login
npx firebase projects:list
npx firebase deploy --only firestore:rules,firestore:indexes --project ID_PROGETTO_BETA
```

Attendi che gli indici risultino pronti. Vedi i riferimenti per [località Firestore](https://firebase.google.com/docs/firestore/locations), [Email/Password](https://firebase.google.com/docs/auth/web/password-auth) e [Firebase CLI](https://firebase.google.com/docs/cli).

## 2. Compilare e pubblicare

Prima della pubblicazione completa le tre pagine in `public/privacy/`, `public/terms/` e `public/support/` con i dati del gestore e quanto concordato per la beta. Rimuovi il paragrafo `class="draft"` da ciascuna pagina quando è pronta. `npm run build:beta` controlla modalità connessa, percorso radice, configurazione senza emulatori e presenza dei marcatori di bozza. Rendi disponibile agli invitati la distribuzione che hai collaudato.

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

In **Cloudflare → Workers & Pages → Pages** usa Direct Upload con il contenuto di `dist/`. La cartella di output deve contenere `index.html`, `_headers`, `robots.txt` e le tre pagine informative. Un upload manuale usa file già compilati, quindi le variabili del sito vanno configurate prima della build. Associa il dominio nel progetto Pages e attendi che DNS e HTTPS siano attivi. Se prevedi di usare l’integrazione Git, scegli il tipo di progetto Pages prima di crearlo perché Direct Upload e Git integration hanno modalità di pubblicazione diverse. [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) · [Domini personalizzati](https://developers.cloudflare.com/pages/configuration/custom-domains/)

### Impostazioni per un progetto già integrato con Git

| Impostazione | Produzione | Preview |
| --- | --- | --- |
| Directory sorgente | Radice del repository | Radice del repository |
| Output directory | `dist` | `dist` |
| `NODE_VERSION` | `24` | `24` |
| `VITE_APP_MODE` | `connected` | `demo` |
| `VITE_BASE_PATH` | `/` | `/` |
| Configurazione Firebase Web | Solo il progetto beta, come nella tabella sopra | Lascia i campi Firebase vuoti |

Imposta il **Build command** in Pages con la selezione esplicita per ambiente.

```sh
case "$VITE_APP_MODE" in
  connected) npm run build:beta ;;
  demo) npm run build:demo ;;
  *) exit 1 ;;
esac
```

Configura i controlli dei branch e la pubblicazione da produzione secondo il tuo flusso di approvazione prima di collegare `main`. Per un’anteprima manuale separata usa `npm run build:demo` e carica il suo `dist/` su un ambiente demo. Ogni build riscrive `dist/`. La CI di questo repository verifica il codice senza creare distribuzioni. [Configurazione build](https://developers.cloudflare.com/pages/configuration/build-configuration/) · [Controlli dei branch](https://developers.cloudflare.com/pages/configuration/branch-build-controls/)

## 3. Collaudare prima di invitare il gruppo

- Controlla HTTPS, `X-Robots-Tag` e i collegamenti a `/privacy/`, `/terms/`, `/support/` dal dominio reale, anche da una finestra anonima. `public/_headers` applica `noindex` alla distribuzione Cloudflare. I crawler devono poter ricevere l’header per leggerlo. L’accesso ai dati è governato dall’invito e dalle regole Firestore, mentre le pagine informative sono accessibili senza login. [Header Pages](https://developers.cloudflare.com/pages/configuration/headers/)
- Con due account di prova invitati e un account di controllo verifica invito, impostazione password, verifica email, accesso, annullamento dell’invito, profilo, interesse reciproco, messaggi e blocco. Prova il recupero password sul dominio reale. Verifica una sessione già aperta durante la revoca.
- Controlla il comportamento su telefono, la disponibilità dei contatti di assistenza, privacy e condizioni, e la procedura di eliminazione. Mantieni almeno un amministratore disponibile per il periodo della beta.
- Segui [le operazioni della beta](BETA_OPERAZIONI.md) per inviti, moderazione, richieste e sospensione. In caso di rollback del frontend, mantieni in uso soltanto una versione delle regole che protegge i dati della beta. Non ripristinare automaticamente regole precedenti all’invito.
