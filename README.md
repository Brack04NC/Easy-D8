# Easy-D8

Web app e PWA per una beta privata di incontri tra adulti, basata su React, TypeScript e Vite. La beta usa Cloudflare Pages per i file statici e Firebase Authentication e Firestore per gli account e i dati. L’accesso alla community richiede un invito e un’email verificata. La demo usa esclusivamente dati fittizi.

## Avvio in locale

Usa Node.js 24 come in `.nvmrc`. I comandi partono dalla radice del repository.

```sh
npm ci
npm run dev -- --mode demo
```

Per provare gli inviti, le operazioni Firestore e l’amministrazione senza un progetto remoto, usa Java 21 e gli emulatori di Authentication e Firestore. In un terminale avvia gli emulatori.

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

## Verifiche e build

```sh
npm run typecheck
npm test
npm run test:integration
npm run build:demo
```

`test:integration` compila gli strumenti Admin e avvia un’istanza separata degli emulatori. Chiudi quelli aperti dai tuoi terminali prima di eseguirlo per liberare le porte. I comandi di build riscrivono `dist/`. La CI esegue i test e le build con configurazione sintetica e senza credenziali reali. Per generare la distribuzione destinata ai tester usa `npm run build:beta` con la configurazione Web del progetto autorizzato.

## Beta e amministrazione

| Attività | Guida |
| --- | --- |
| Preparare Firebase, Cloudflare Pages e il dominio della beta | [Deploy Cloudflare Pages](docs/BETA_CLOUDFLARE.md) |
| Aprire e revocare inviti, gestire moderazione e richieste privacy | [Operazioni della beta](docs/BETA_OPERAZIONI.md) |
| Preparare l’Admin SDK e completare le cancellazioni | [Amministrazione](docs/ADMIN.md) |
| Pubblicare manualmente una demo separata | [Demo GitHub Pages](docs/GITHUB_PAGES.md) |
| Consultare i progetti Capacitor esistenti | [Android e iOS](docs/MOBILE_BUILD.md) |

Le pagine privacy, condizioni e assistenza contengono bozze. Completa i dati del gestore, i contatti e le decisioni operative prima di aprire la beta. Il lancio richiede anche la verifica del dominio effettivo e del progetto Firebase.
