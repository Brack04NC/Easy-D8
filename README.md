# Easy-D8

Web app e PWA per una beta privata gratuita di incontri tra adulti in Italia, basata su React, TypeScript e Vite. Usa Cloudflare Pages Free per i file statici e Firebase Authentication e Firestore su Spark per gli account e i dati. L’accesso richiede un invito attivo, un’email verificata e l’accettazione delle condizioni. Il matching richiede un consenso esplicito separato. La beta prevede avatar locali e chat testuale senza link. La demo usa dati fittizi.

## Avvio in locale

Usa Node.js 24 come in `.nvmrc`. I comandi partono dalla radice del repository.

```sh
npm ci
npm run dev -- --mode demo
```

Per il collaudo privato a due, usa Java 21 e gli emulatori di Authentication e Firestore. In un terminale avvia gli emulatori.

```sh
npm --prefix admin-tools ci
npm --prefix admin-tools run build
npm run emulators
```

In un altro terminale carica i dati fittizi e avvia Vite.

```sh
npm run seed:emulator
npm run dev:emulator
```

Gli account locali sono `admin@example.test`, `alice@example.test` e `bob@example.test`. La password, valida solo per i dati fittizi di questo emulatore, è `EasyD8-Local-Test-2026!`. Gli emulatori usano il progetto `demo-easy-d8`, con Auth sulla porta 9099 e Firestore sulla porta 8180.

Apri l’indirizzo indicato da Vite in due profili browser e accedi come Alice e Bob. Prova a esprimere interesse in entrambe le sessioni, scambia un messaggio fittizio e verificalo dalla terza sessione dopo averlo segnalato. Usa i recapiti sintetici di collaudo e tieni gli emulatori sulla macchina locale.

Alice e Bob hanno già un profilo completo e il consenso registrato. Per provare l’accesso dall’invito usa un nuovo indirizzo `example.test` con la [procedura di invito in emulazione](docs/BETA_OPERAZIONI.md#aprire-e-revocare-un-invito).

## Verifiche e build

```sh
npm run typecheck
npm test
npm run test:integration
npm run build:demo
```

`test:integration` compila gli strumenti Admin e avvia un’istanza separata degli emulatori. Chiudi quelli aperti dai tuoi terminali prima di eseguirlo per liberare le porte. La demo e la build connessa di prova scrivono in `dist/`. Per la distribuzione con dati reali, `npm run build:beta` produce `dist-beta/` dopo i controlli sulla configurazione e sui documenti.

Per ripetere il percorso browser di Alice, Bob e del moderatore, installa Chromium con `npx playwright install chromium`, poi esegui `npm run test:browser` con le porte degli emulatori libere.

## Beta e amministrazione

| Attività | Guida |
| --- | --- |
| Preparare Firebase e Cloudflare, fare lo screening e aprire la beta per fasi | [Deploy Cloudflare Pages](docs/BETA_CLOUDFLARE.md) |
| Gestire inviti, moderazione, riesame, richieste privacy e casi urgenti | [Operazioni della beta](docs/BETA_OPERAZIONI.md) |
| Preparare l’Admin SDK e completare le cancellazioni | [Amministrazione](docs/ADMIN.md) |
| Pubblicare manualmente una demo separata | [Demo GitHub Pages](docs/GITHUB_PAGES.md) |
| Consultare i progetti Capacitor esistenti | [Android e iOS](docs/MOBILE_BUILD.md) |

Le pagine privacy, condizioni e assistenza contengono bozze. Completa i dati del gestore, i contatti e le decisioni operative prima di aprire la beta. Il lancio richiede anche la verifica del dominio effettivo e del progetto Firebase.
