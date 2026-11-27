# Ricostruzione Easy-D8 0.5.0

La base analizzata è la release 0.4.0 recuperata dal sorgente consegnato, non il solo mockup. Sono stati esaminati frontend, sessione, flussi account, letture realtime, operazioni backend, validatori, regole, indici, PWA, test e configurazioni native.

| Area precedente | Ricostruzione |
| --- | --- |
| API HTTP con PC sempre acceso | Operazioni Firebase JS SDK e transazioni direttamente dal browser |
| Admin SDK come unico confine delle scritture | Security Rules indipendenti con validazione di campi e permessi |
| Tutte le scritture client negate | Operazioni client limitate per proprietario, ruolo e stato |
| Match creati dal server | Creazione atomica ammessa solo con entrambi gli interessi validi |
| Invio messaggi tramite API | Messaggi immutabili, ID idempotenti, autorizzazione dei partecipanti e riferimento all'ultimo messaggio |
| Contatori API | Contatori validati nelle regole e collegati alla singola operazione |
| Account admin con Admin SDK remoto | Claim e ruolo protetti, script locale fidato per l'assegnazione |
| Blocco Auth dal pannello | Blocco immediato dei dati della community; Auth disabilitabile dalla console |
| Worker Node continuo | Coda persistente, completamento locale esplicito, lease e ripresa dopo interruzione |
| Modalità demo implicita | Build demo esplicita separata, senza configurazione/SDK Firebase nel pacchetto compilato |
| Pubblicazione solo dal server | Firebase Hosting per la versione reale; demo pronta per il percorso Pages |

Sono stati rimossi server HTTP, callable Cloud Functions e relative variabili/istruzioni. admin-tools contiene solo le operazioni che richiedono credenziali fidate. La chiave amministrativa non è presente e non viene richiesta per l'uso ordinario della web app.

L'email e la data di nascita rimangono nel documento privato dell'account. La nascita è un Timestamp UTC; l'età pubblica viene verificata dalle regole rispetto a quel valore e aggiornata al login/salvataggio. Questo verifica la coerenza della dichiarazione, non l'identità o l'età documentale.

Le modifiche al profilo sono atomiche con i metadati dell'account. Il consenso alle regole della community viene registrato privatamente. Non equivale al consenso a un incontro o a un atto specifico.

La moderazione non concede all'admin l'accesso alle chat private di altri partecipanti. Il dettaglio non contiene password, hash o metadati Auth privilegiati. L'elenco riguarda gli account inizializzati dall'app, non ogni identità orfana eventualmente presente nella console Firebase.

La migrazione aggiorna lo schema degli account, le date, gli stati di visibilità e il formato dei match mantenendo contenuti e relazioni. Si esegue prima in anteprima e richiede una copia dei dati a cura del proprietario. Non viene applicata automaticamente nel tuo progetto reale.

Le versioni Android/iOS conservano Capacitor; non richiedono un backend Node ma richiedono ancora configurazioni Firebase native, SDK di compilazione e firma. Nessuna promessa di pubblicazione o approvazione sugli store è inclusa.

Limiti, prove eseguite e verifiche ancora necessarie sono in VERIFICA.md. La guida Firebase descrive tutti i passaggi del proprietario e distingue Hosting statico, Firestore e Authentication.
