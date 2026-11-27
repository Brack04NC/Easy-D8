# Demo GitHub Pages e app reale

Il progetto mantiene React/TypeScript: Vite genera HTML, CSS e JavaScript statici. Il backend non viene eseguito da GitHub Pages. La build connessa comunica direttamente con Firebase, mentre la demo non inizializza Firebase.

Per la beta con autenticazione segui [la guida Cloudflare Pages](BETA_CLOUDFLARE.md). GitHub sconsiglia l’uso di GitHub Pages per transazioni sensibili come l’invio di password. [Limiti di GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

## Pubblicare la demo

1. Verifica che `package.json` e `.github/` siano nella radice del repository.
2. Mantieni fuori da Git node_modules, chiavi private e file .env.admin. La demo non richiede configurazione Firebase.
3. Nelle impostazioni della repository apri Pages → Source → GitHub Actions.
4. Il workflow .github/workflows/pages.yml installa le dipendenze, esegue i test unitari e compila npm run build:demo:pages. Usa automaticamente il nome della repository come percorso base.
5. Esegui manualmente il workflow dalla scheda Actions.
6. Apri l'URL restituito dal deployment. Per la repository Easy-D8 l'indirizzo previsto è https://brack04nc.github.io/Easy-D8/; non è una conferma che sia già pubblicato.

La demo include ingresso 18+, onboarding, scoperta, filtri, passaggio, salvataggio, match e chat simulati, profilo e sicurezza. Non include un admin con privilegi reali e non raccoglie account. Solo i flag di ingresso/onboarding persistono nel browser; il resto della simulazione riparte al caricamento.

Per pubblicare la demo, ricompila il codice corrente con il percorso di pubblicazione desiderato.

## Build manuali

```sh
npm ci
npm run build:demo:pages
```

Pubblica **il contenuto di dist**, non i file TSX grezzi e non l'intero progetto. Se pubblichi da un branch senza Actions, aggiungi un file vuoto .nojekyll nella directory pubblicata e seleziona il branch/cartella corrispondenti. Con il workflow fornito non è necessario.

.env.demo-pages imposta /Easy-D8/. Se cambi il nome della repository modifica VITE_BASE_PATH; per un dominio proprio alla radice usa /. Il workflow applica già il nome corretto del repository tramite la variabile di build.

Il flusso GitHub Pages è riservato alla demo. Usa `npm run build:beta` per la beta connessa prevista per Cloudflare Pages.

Manifest, icone e service worker usano percorsi compatibili con la sottocartella. La navigazione interna attuale non richiede route server. Dopo una modifica al codice devi ricompilare e ripubblicare; caricare soltanto src non aggiorna un sito già compilato.

La documentazione ufficiale Vite descrive base e workflow: https://vite.dev/guide/static-deploy.
