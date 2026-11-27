# Configurazione Firebase per la beta

Segui la guida [Pubblicare la beta privata su Cloudflare Pages](BETA_CLOUDFLARE.md) per preparare il progetto dedicato, ottenere la configurazione Web, attivare i provider, autorizzare il dominio e distribuire le regole e gli indici. Usa la modalità demo o il [flusso con gli emulatori](../README.md) per le prove senza dati reali.

Firebase Authentication e Firestore si usano direttamente tramite SDK. La PWA è distribuita su Cloudflare Pages. La configurazione Web inserita in `.env.local` o nelle variabili di build contiene gli identificativi pubblici del progetto e viene incorporata nel JavaScript. Le credenziali Admin SDK sono separate e restano sul terminale fidato del gestore.

Per un database preesistente conta prima i documenti e verifica schema e autorizzazione a conservarli. [Migrazione](MIGRAZIONE.md) descrive la trasformazione supportata per le versioni 0.3 e 0.4. Gli account migrati richiedono comunque [un invito](BETA_OPERAZIONI.md) per accedere alla beta.

## App Check

Se decidi di attivarlo, configura reCAPTCHA Enterprise per l’app Web e imposta `VITE_FIREBASE_APP_CHECK_SITE_KEY` per la build della beta. Prima di attivare l’enforcement controlla i segnali in Firebase e prova il login e le normali operazioni dalla distribuzione reale. I wrapper nativi hanno prerequisiti diversi descritti nella [guida mobile](MOBILE_BUILD.md). [Configurazione App Check Web](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider)
