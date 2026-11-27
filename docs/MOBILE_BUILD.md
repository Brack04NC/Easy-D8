# Android e iOS

Questa guida descrive i progetti Capacitor della versione 0.5. La beta corrente è Web e usa l’accesso Email/Password. Per la pubblicazione della beta usa [Cloudflare Pages](BETA_CLOUDFLARE.md).

La 0.5 conserva i progetti Capacitor 8 e la stessa UI React. Account e Firestore usano il Firebase JS SDK: non serve configurare un URL API Node. Non sono inclusi APK/IPA firmati e non è stato effettuato un test su dispositivo.

Completa prima provider, regole, indici e prova Web seguendo FIREBASE_SETUP.md. Mantieni VITE_APP_MODE=connected, VITE_BASE_PATH=/ e VITE_FIREBASE_USE_EMULATORS=false. Per le build native non usare i preset /Easy-D8/ di Pages.

## Android

Installa Android Studio, SDK richiesto dal progetto, Java 21 e gli strumenti Gradle. In Firebase Console registra un'app Android con package **it.braco.easyd8**, coerente con capacitor.config.ts e android/app/build.gradle.

Scarica google-services.json e posizionalo in android/app/google-services.json. Aggiungi nella console le impronte SHA-1 e SHA-256 del certificato debug e, quando pubblicherai, del certificato di firma reale/Play App Signing. Il login Google nativo dipende dalla configurazione del client Android e del client Web OAuth corretti.

```sh
npm ci
npm run android:sync
npm run android:open
```

Apri il progetto in Android Studio, attendi la sincronizzazione e prova su emulatore/dispositivo. Per un APK dimostrativo usa la funzione Build APKs di Android Studio; per la distribuzione prepara una chiave di firma e conserva il keystore privatamente. Non aggiungere nuovamente la piattaforma con cap add: è già inclusa.

## iOS

Serve macOS con Xcode compatibile con Capacitor 8 e Swift Package Manager. In Firebase registra l'app iOS con bundle ID **it.braco.easyd8** e inserisci GoogleService-Info.plist in ios/App/App/GoogleService-Info.plist.

```sh
npm ci
npm run ios:sync
npm run ios:open
```

Lo script configure-ios-google.mjs aggiorna client/URL scheme dal plist prima del sync. In Xcode seleziona il team di firma, verifica che il plist appartenga al target e prova il ritorno da Google. Il sync rigenera anche i riferimenti SPM locali al plugin: non copiare symlink assoluti da altri PC.

## Provider, sessione e App Check

Il login nativo usa il plugin Firebase Authentication per ottenere la credenziale Google, poi la trasferisce al JS SDK che effettua le letture/scritture protette. I file di configurazione nativi non sono inclusi perché non sono stati forniti.

La build nativa include gli asset Web e richiede Internet per i dati. Il service worker è disattivato sulle piattaforme native; non serve un PC server acceso.

App Check nativo non è ancora integrato con il JS SDK. Prima di attivare enforcement Firestore per client Android/iOS integra i provider appropriati e il trasferimento dei token; la sola chiave Web reCAPTCHA non protegge il percorso nativo.

Le app degli store richiedono inoltre configurazione di firma, metadati e verifica delle policy applicabili; questa consegna fornisce i sorgenti e non rappresenta una pubblicazione sugli store.
