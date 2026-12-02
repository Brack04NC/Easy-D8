# Passaggio da 0.3/0.4 a 0.5

La versione precedente scriveva tramite un backend. La 0.5 usa SDK Web e nuove regole. Mantiene le raccolte principali, ma introduce schemaVersion=2, emailLower/emailVerified negli account e data di nascita privata come Timestamp UTC. Le preferenze e i dati pubblici restano separati.

Se non esistono account reali non devi eseguire una migrazione. Profili demo inseriti a mano non diventano automaticamente utenti: un profilo reale deve corrispondere a un'identità Authentication e a un documento accounts con lo stesso UID.

Per riusare i dati in una beta già avviata, verifica durante l’anteprima il limite di 20 inviti attivi, inclusi quelli amministrativi. Revoca individualmente gli eventuali inviti eccedenti prima di migrare. Esegui lo script anche se gli account sono già in schema 2. La migrazione riconcilia la directory riservata, popola gli slot di scoperta e allinea la visibilità dei profili. L’accettazione delle regole correnti e il consenso al matching restano azioni personali, da completare nella versione corrente dell’app.

Se esistono utenti reali:

1. Conserva una copia della vecchia release e un backup dei dati e delle configurazioni, con gli strumenti di backup già a tua disposizione. Lo script non crea un backup; l'export gestito Firestore può richiedere fatturazione.
2. Pianifica una breve manutenzione. Ferma i vecchi server/worker e impedisci l'accesso al vecchio frontend durante il passaggio. Non mantenere in scrittura versioni diverse.
3. Configura gli strumenti locali come descritto in ADMIN.md.
4. Esegui l'anteprima:

```sh
npm --prefix admin-tools run migrate -- --project ID_PROGETTO_BETA
```

5. Seleziona il progetto corretto, esamina eventuali errori e applica:

```sh
npm --prefix admin-tools run migrate -- --project ID_PROGETTO_BETA --apply
```

6. Distribuisci le nuove regole e gli indici.

```sh
npx firebase deploy --only firestore:rules,firestore:indexes --project ID_PROGETTO_BETA
```

7. Attendi gli indici, pubblica su [Cloudflare Pages](BETA_CLOUDFLARE.md) e prova con un account ordinario invitato e un admin prima di riaprire. I documenti migrati richiedono comunque un invito per accedere.

La migrazione verifica che esista l'identità Auth, converte la data, sincronizza email/stato e conserva profili, match e messaggi. Gli account già schemaVersion 2 vengono saltati. Prima di iniziare le scritture viene costruito e validato il piano dei record vecchi; errori di date o identità mancanti interrompono la preparazione. Le scritture sono atomiche per singolo account/profilo, non per tutto il database. Se il processo si interrompe, puoi rieseguirlo: salta gli account già convertiti.

Solo i contatori della vecchia frequenza vengono rimossi, perché cambia il loro formato. Il comando non elimina dati della community. Le vecchie regole deny-all-client-writes non sono compatibili con l'app diretta.

Gli account Auth disabilitati dalla vecchia versione rimangono disabilitati: la migrazione non li riabilita. Per sbloccarli serve la console Firebase oltre allo sblocco nell'app. I vecchi job di eliminazione rimangono gestibili da cleanup; non lasciare il vecchio worker attivo contemporaneamente alla manutenzione.

La migrazione aggiunge lastMessageId ai match precedenti e normalizza i vecchi stati blocked: nella 0.5 i blocchi sono verificati dai documenti blocks e dallo stato degli account. Le conversazioni restano quindi inaccessibili finché un blocco effettivo esiste. Il primo messaggio inviato dopo la migrazione aggiorna il riferimento all’ultimo messaggio. Le date e i contenuti dei messaggi esistenti non vengono riscritti.

Per tornare alla 0.4 serve anche ripristinare dati/formato e regole compatibili dal backup, non soltanto caricare il vecchio frontend: i formati delle date sono diversi.
