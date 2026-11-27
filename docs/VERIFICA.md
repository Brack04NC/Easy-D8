# Verifica Easy-D8 0.5.0

Questo documento conserva gli esiti del pacchetto 0.5.0. Per la beta Cloudflare usa [la guida di collaudo](BETA_CLOUDFLARE.md) e riesegui le verifiche con la CI corrente.

## Esiti

| Controllo | Esito |
| --- | --- |
| TypeScript Web | Superato |
| Compilazione strumenti Admin | Superata |
| Test unitari | 9/9 superati: validatori, profili demo e isolamento della cache PWA |
| Integrazione Auth/Firestore | 25 risultati superati, incluso un contenitore con 24 prove; nessun fallimento o test saltato |
| Registrazione | SDK reale con account email, verifica tramite codice dell'emulatore e recupero password |
| Persistenza | Profilo, preferenze e salvataggi conservati dopo logout/login |
| Regole di accesso | Browser senza login/anonimo/non verificato respinti; date minorenni e ruoli/età/badge falsi negati |
| Match | Interesse unilaterale insufficiente, reciprocità e invii concorrenti verificati |
| Chat | Invio riservato, deduplicazione, immutabilità, metadati dell'ultimo messaggio e blocco in entrambe le direzioni |
| Frequenza | Limite delle segnalazioni, reset dopo la scadenza e tentativo di usare un solo contatore per più documenti verificati |
| Admin | Doppio controllo ruolo/claim, dettaglio, ricerca, paginazione, blocco/sblocco con sessione esistente e revoca ruolo |
| Eliminazione | Coda, blocco immediato, anteprima locale senza modifiche, pulizia Auth/Firestore e ripresa di errori/lease scaduti |
| Migrazione | Anteprima senza modifiche, conversione data privata, conservazione dati e chat ripresa dopo un vecchio blocco |
| Google emulato | Credenziale fittizia scambiata attraverso l'SDK, account ordinario verificato |
| Build reale | Build statica alla radice, configurazione pubblica easyd8-dfffc, nessun backend HTTP |
| Build Pages demo | Percorso /Easy-D8/, immagini/manifest/asset risolti, nessun endpoint SDK/configurazione Firebase nel JavaScript compilato |
| Dipendenze di produzione | npm audit --omit=dev: nessuna vulnerabilità segnalata nel frontend e negli strumenti locali al momento della verifica |

## Ambiente e portata

Node 24.19, TypeScript 5.9.3, React 19.2.6, Vite 8.0.13, Firebase Web 12.16, Admin SDK 14.5. Le dipendenze sono bloccate nei rispettivi package-lock.json.

Per gli emulatori è stata usata una CLI Firebase 14.22 isolata, compatibile con Java 17 presente nell'ambiente. La CLI 15.33 del progetto richiede Java 21 per gli emulatori attuali. Java non serve per la build Web o per i comandi Admin.

Le prove di integrazione eseguono le operazioni dell'app con Firebase JS SDK e token dell'Auth Emulator; le scritture attraversano realmente le Security Rules. Per preparare le fixture e verificare le operazioni privilegiate viene usato Admin SDK sul solo progetto demo-easy-d8. Non vengono usate credenziali, utenti o dati di produzione.

Le prime esecuzioni hanno corretto una stringa Unicode nelle regole e un percorso di importazione del test. Dopo le correzioni e l'aggiunta dei casi limite l'intera integrazione è stata rieseguita con 25 risultati superati. I PERMISSION_DENIED nei casi negativi sono esiti attesi, non errori della consegna.

L'emulatore permette credenziali Google fittizie: questa prova non certifica l'OAuth sul dominio del proprietario. Gli indici della produzione devono essere distribuiti e attesi separatamente. I due audit descrivono gli avvisi conosciuti dal registro al momento del controllo, non una garanzia generale di assenza di vulnerabilità.

## Verifiche ancora necessarie

Non sono stati pubblicati Hosting, regole o indici su easyd8-dfffc. Non sono stati provati il dominio reale, l'email reale, Google OAuth reale, il tuo service account o App Check con enforcement.

La verifica interattiva nel browser non è disponibile in questo ambiente. Sono stati mantenuti UI e asset già approvati; compilazione e prove SDK non sostituiscono un controllo visivo su smartphone. Android/iOS sono sorgenti, non APK/IPA compilati o testati su dispositivi.

Il workflow GitHub Actions è incluso ma non è stato eseguito nel tuo account. La cartella demo-pages è stata compilata e controllata localmente. La versione reale va configurata e provata dal proprietario seguendo FIREBASE_SETUP.md.

## Cache e pacchetto

La PWA registra una cache distinta per scope e revisione. Conserva solo asset pubblici presenti nella build; non intercetta Auth, Firestore, chat, API arbitrarie o foto esterne. La cache Firestore è in memoria. La build demo esclude Firebase e non è un database multiutente.

Il pacchetto contiene sorgenti, configurazione Web pubblica, build dist connessa e demo-pages, regole/indici, strumenti locali, progetti nativi e guide. Non contiene node_modules, service account, file .env.admin, chiavi di firma, log, dati emulatori, file Firebase nativi o symlink assoluti. SHA256SUMS registra gli hash dei file distribuiti.
