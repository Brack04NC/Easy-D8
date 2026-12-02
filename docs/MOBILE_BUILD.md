# Android e iOS

Questa guida descrive i progetti Capacitor della versione 0.5. La beta corrente è Web e usa l’accesso Email/Password. Per la pubblicazione della beta usa [Cloudflare Pages](BETA_CLOUDFLARE.md).

I progetti Capacitor 8 includono la stessa UI React. L’accesso Email/Password e i dati Firestore usano il Firebase Web SDK e la configurazione Web del progetto. La sincronizzazione prepara gli asset e il wrapper. APK, IPA, firma e collaudo su dispositivo restano passaggi separati.

Completa prima provider, regole, indici e prova Web seguendo FIREBASE_SETUP.md. Mantieni VITE_APP_MODE=connected, VITE_BASE_PATH=/ e VITE_FIREBASE_USE_EMULATORS=false. Per le build native non usare i preset /Easy-D8/ di Pages.

## Android

Installa Android Studio, Android SDK 36 e Java 21. Il progetto usa il package **it.braco.easyd8** e il Gradle Wrapper incluso.

```sh
npm ci
npm run android:sync
npm run android:open
```

Apri il progetto in Android Studio, attendi la sincronizzazione e prova su emulatore o dispositivo. Per un APK di test usa la funzione Build APKs. Per la distribuzione prepara la firma e conserva il keystore privatamente. La piattaforma è già inclusa.

## iOS

Serve macOS con Xcode compatibile con Capacitor 8 e Swift Package Manager. Il progetto mantiene il bundle ID **it.braco.easyd8** e il pin Swift Tools 6.1.

```sh
npm ci
npm run ios:sync
npm run ios:open
```

In Xcode seleziona il team di firma e prova l’app su simulatore e su dispositivo. La sincronizzazione rigenera i riferimenti locali Swift Package Manager.

## Provider, sessione e App Check

Il wrapper accede con email e password, come sul Web. Le azioni di verifica email e recupero password passano dal gestore Web previsto da Firebase. Prima di distribuire prova su entrambi i sistemi il completamento nel browser, il rientro nell’app, l’aggiornamento della sessione e l’uscita.

Il wrapper carica gli asset inclusi, con service worker disattivato. Per accedere all’account e ai dati serve una connessione.

App Check è disponibile sul Web. Prima di distribuire il wrapper con enforcement Firestore serve verificare un percorso App Check compatibile con i client nativi.

La distribuzione sugli store richiede anche firma, metadati e verifica delle policy applicabili.
