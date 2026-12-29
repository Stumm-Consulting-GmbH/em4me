# Applicazioni, finestre e aree

L'app organizza il lavoro su tre livelli: **applicazioni** (contesti di lavoro indipendenti), **finestre** (quante se ne vogliono per applicazione) e **schede**. Questa pagina descrive l'avvio multiplo, la gestione delle finestre, la sistematica dei titoli, le **aree** (una cartella come spazio di lavoro esclusivo di un'applicazione) e gli **spazi di lavoro** (applicazioni con nome, salvate stabilmente con tutte le loro finestre).

## Applicazioni

Il programma può essere avviato più volte: ogni avvio aggiuntivo del file di programma crea una nuova applicazione, un contesto di lavoro indipendente con finestre e numerazione proprie. «File → Nuova applicazione» fa lo stesso. Un'ulteriore **finestra** della stessa applicazione nasce invece da «File → Nuova finestra»; la sezione «Finestre» distingue le due cose.

Tutte le applicazioni girano in un unico processo e condividono le impostazioni. Il ripristino della sessione (Aiuto → Ripristina sessione) riapre al prossimo avvio tutte le applicazioni con le loro finestre e schede.

## Bozze non salvate

I nuovi documenti mai salvati (schede senza titolo con contenuto) sopravvivono alla chiusura dell'app: il loro contenuto viene conservato alla chiusura e riaperto come schede senza titolo al successivo avvio. Ciò avviene indipendentemente dal ripristino della sessione, quindi anche quando questo è disattivato.

La memoria temporanea agisce solo alla chiusura dell'app o di una finestra, non alla chiusura di una singola scheda (Ctrl+W); una singola bozza viene deliberatamente scartata tramite la finestra di dialogo di salvataggio. I file già salvati non sono interessati e mantengono la loro finestra di dialogo di salvataggio alla chiusura.

Disattivazione in «Impostazioni → Comportamento» con «Conserva i nuovi documenti non salvati alla chiusura» (predefinito: attivo).

## File che non sono in UTF-8

L'app modifica i file di testo nella codifica **UTF-8**, lo standard attuale. Un file in un'altra codifica, ad esempio Windows-1252 di un programma più vecchio, si apre in **sola lettura**: le lettere accentate e altri caratteri speciali vi appaiono come caratteri sostitutivi (�) e scrivendo andrebbero persi. La barra di stato ne indica il motivo all'apertura.

Un file di questo tipo rimane sempre invariato, anche se non è aperto. Questo vale per il salvataggio e il salvataggio automatico, per l'aggiornamento dei collegamenti quando si rinomina un file, per la sostituzione nell'area e per i workflow, le attività, gli eventi, i diari e il database. Se un'operazione modifica più file, salta questo file e lo nomina nel suo messaggio. Tuttavia, in un file di questo tipo l'app non riconosce un collegamento la cui destinazione ha una lettera accentata nel nome, e in quel caso non nomina nemmeno il file. Un documento diviso con un file di parte di questo tipo non si può rinominare. Un workflow e una modifica del database si fermano. «Salva con nome…» non sostituisce un file di questo tipo e non ne scrive nemmeno una copia, perché la copia conterrebbe i caratteri sostitutivi. Copiare nel pannello dell'area e salvare il file come allegato restano possibili, perché il file viene ripreso byte per byte; fanno eccezione le schede di un database e i documenti divisi.

**Come rendere modificabile il file:** lo apra in un programma che ne conosce la codifica, ad esempio il Blocco note di Windows, e lo salvi lì con la codifica UTF-8. Dopo, l'app lo apre come qualsiasi altro file. In un documento diviso basta un solo file di parte in un'altra codifica perché l'intero documento si apra in sola lettura.

## Finestre

All'interno di un'applicazione si possono aprire quante finestre si vuole: tramite il menu contestuale della scheda («Sposta in» / «Copia in» → «Nuova finestra») una scheda passa in una nuova finestra della stessa applicazione. Con più finestre aperte, il sottomenu elenca tutte le altre finestre come destinazione; non appena sono in esecuzione più applicazioni, le voci di destinazione riportano il contesto dell'applicazione.

**«File → Nuova finestra» apre una seconda finestra vuota** della stessa applicazione, senza che debba prima essere aperto un documento. Eredita tutto ciò che appartiene all'applicazione: il collegamento a una cartella, lo spazio di lavoro e la sessione. Il suo titolo riporta il suffisso di finestra secondo la sistematica più sotto, le schede si spostano tra essa e le altre finestre dell'applicazione, e torna con il ripristino della sessione come ogni altra finestra.

**La differenza rispetto a «Nuova applicazione» è il contesto.** Una nuova finestra resta nel contesto in corso e ne condivide collegamento, spazio di lavoro e sessione; una nuova applicazione ne inizia uno proprio, con collegamento, numerazione delle finestre e titolo propri. Chi cerca soltanto una seconda superficie per lo stesso lavoro prende «Nuova finestra»; per questo la voce sta **prima** di «Nuova applicazione» nel menu File.

La stessa funzione è disponibile come comando nella palette dei comandi e può ricevere una scorciatoia in Impostazioni → Scorciatoie da tastiera; non esiste alcuna assegnazione predefinita.

## Posizione delle nuove schede

Una scheda creata **a partire da un'altra** si apre immediatamente alla sua destra. Vale per ogni clic nel contenuto di un documento — link wiki, risultato di una interrogazione, origine di un evento, navigazione dei diari, collegamento di diagramma — e allo stesso modo per la cronologia del documento, che compare accanto alla scheda del proprio documento. Il legame fra origine e destinazione resta visibile e il ritorno è breve.

Se un'azione apre più file in una volta, essi si dispongono dietro l'origine nel loro ordine. Se il file di destinazione è già aperto, viene attivata solo la sua scheda; l'ordine della barra non cambia mai per questo.

Tutte le aperture **senza** origine si collocano come sempre alla fine della barra: finestra di dialogo dei file, palette dei comandi, segnalibri, pannelli, elenco dei file dell'area, oltre al manuale e alle impostazioni.

Quando si chiude il documento attivo, torna attivo il documento della stessa colonna che era attivo prima di esso; se nel frattempo è stato chiuso anche quello, quello attivo ancora prima, e solo quando nessuno di essi è più aperto, quello adiacente nella barra. Lo stesso vale per il manuale e le impostazioni: dopo «OK» o «Annulla» torna attivo il documento che era attivo prima di loro.

## Gruppi di schede

Le schede possono essere riunite in gruppi denominati e colorati: i membri stanno insieme dietro un'**intestazione di gruppo** colorata nella barra delle schede, e le loro schede portano una sottolineatura nel colore del gruppo.

- **Creare:** menu contestuale di una scheda → «Nuovo gruppo con questa scheda». Il gruppo riceve un nome predefinito e il successivo colore libero; la finestra di rinomina con scelta del colore (tavolozza fissa di otto colori, adattata ai temi chiaro e scuro) si apre subito.
- **Riempire:** «Aggiungi al gruppo» nel menu contestuale della scheda, oppure trascinare una scheda sull'intestazione del gruppo o tra due membri. «Rimuovi dal gruppo» o trascinare una scheda fuori dal blocco termina l'appartenenza; i gruppi restano sempre contigui.
- **Spostare in blocco:** se sono selezionate più schede (vedi «Selezione multipla di schede»), le tre voci di gruppo del menu contestuale agiscono sull'intera selezione, e trascinare una scheda selezionata sull'intestazione fa entrare tutto il blocco. Esso si aggiunge alla fine del blocco del gruppo nel suo ordine nella barra; all'uscita si colloca subito dietro di esso.
- **File derivati:** quando un clic nel contenuto di un documento raggruppato apre un altro file (link wiki, risultato di query, riga di evento, navigazione del giornale), la nuova scheda si aggiunge allo stesso gruppo, nella sua posizione accanto all'origine (vedi «Posizione delle nuove schede»). Il blocco resta compatto. Le aperture al di fuori del contenuto del documento — elenco dei file, pannelli, segnalibri, palette dei comandi, finestre di dialogo — restano non raggruppate; i file di destinazione già aperti vengono solo attivati.
- **Comprimere:** un clic sull'intestazione comprime il gruppo — resta visibile solo l'intestazione con il numero dei membri. Vale anche quando la scheda attiva si trova nel gruppo: resta attiva, il suo contenuto resta nella finestra e l'intestazione porta lo stesso contrassegno di una scheda attiva. Il gruppo si espande solo con un clic; un'attivazione dall'esterno (link wiki, palette dei comandi, cambio scheda da tastiera) lo lascia compresso.
- **Passare il mouse invece di espandere:** passando il mouse sull'intestazione di un gruppo compresso compare, dopo una breve pausa, l'elenco delle sue schede; un clic al suo interno passa a quel file senza espandere il gruppo. La scheda attiva è contrassegnata nell'elenco e i file non salvati portano il loro punto di modifica. Sul bordo destro di ogni voce c'è una croce che chiude il file; con modifiche non salvate compare la stessa domanda della chiusura nella barra delle schede. L'elenco resta poi aperto e mostra i file rimanenti, così se ne possono chiudere piu di seguito; con l'ultimo il gruppo scompare.
- **Gestire:** menu contestuale dell'intestazione — «Rinomina e colore…», «Separa il gruppo» (le schede restano aperte) e «Chiudi il gruppo» (tutti i membri con le consuete richieste di salvataggio). Trascinare l'intestazione sposta l'intero gruppo lungo la barra.

I gruppi appartengono alla loro barra delle schede (una per lato nella vista divisa); una scheda che cambia barra lascia il suo gruppo. Nome, colore, membri e stato compresso sopravvivono al ripristino della sessione. La funzione può essere disattivata come estensione «Gruppi di schede»; i gruppi vengono conservati e ricompaiono invariati alla riattivazione.

## Selezione multipla di schede

È possibile selezionare più schede contemporaneamente e spostarle poi in un solo passaggio.

- **Selezionare:** **Ctrl** e clic aggiunge una scheda alla selezione e la rimuove di nuovo, **Maiusc** e clic seleziona l'intervallo dalla scheda attiva a quella su cui si è fatto clic. Le schede selezionate sono evidenziate; la selezione diventa visibile a partire da due membri.
- **Spostare:** trascinare una scheda selezionata sposta l'intero blocco, sia nella barra sia su un'intestazione di gruppo. Oltre il confine della colonna, invece, viaggia solo la scheda trascinata.
- **Menu contestuale:** le voci di gruppo agiscono sulla selezione non appena la scheda su cui si è fatto clic ne fa parte. Le voci che indicano esattamente un file — rinomina, segnalibro, sposta o copia in una finestra — restano legate alla scheda su cui si è fatto clic, così come il clic centrale per chiudere.
- **Fine della selezione:** un clic senza tasto modificatore, il cambio di colonna o la chiusura della sessione. La selezione appartiene a una singola barra delle schede e non viene salvata.

## Etichetta delle schede

Una scheda porta il nome del file **senza estensione Markdown**: da `Concetto.md` nasce l’etichetta `Concetto`. Markdown è il formato standard dell’applicazione, e ripeterne l’estensione su ogni scheda costa spazio proprio dove è scarso: con molti documenti aperti la barra delle schede accorcia per prime le etichette. Vengono rimosse tutte le estensioni trattate come Markdown, non solo `.md`.

- **Gli altri tipi di file mantengono la propria estensione.** Chi ha aperto un file di altro tipo lo vede sulla scheda.
- **Si accorcia solo la visualizzazione.** File, percorso, salvataggio e ridenominazione continuano a lavorare con il nome completo, e il suggerimento sulla scheda mostra ancora il percorso intero: con due file dello stesso nome in cartelle diverse è ciò che li distingue.
- **La stessa etichetta in tre punti.** Scheda, elenco dei membri di un gruppo chiuso e titolo della finestra attingono alla stessa fonte e quindi coincidono sempre; la riga del titolo sopra il documento usa la medesima forma.
- **I pannelli della barra laterale seguono la stessa forma.** Nell’elenco dei file dell’area, nei backlink, nei segnalibri, nei promemoria e nell’elenco dei file di un tag un file Markdown compare senza la sua estensione, e in ogni caso il suggerimento indica il percorso completo.

## Forma delle schede

Le schede e le intestazioni dei gruppi hanno angoli superiori squadrati oppure arrotondati, a scelta (File → Impostazioni… → Aspetto). Con gli angoli arrotondati uno stretto spazio sostituisce la linea di separazione verticale tra le schede; il contrassegno della scheda attiva, le fasce colorate dei gruppi e la marcatura della colonna attiva restano invariati. L'impostazione vale per l'intera applicazione e ha effetto immediato in tutte le finestre aperte.

## Sistematica dei titoli

Davanti alla parentesi sta il nome del documento attivo, senza estensione Markdown come sulla scheda. Il titolo della finestra mostra tra parentesi a quale contesto appartiene una finestra, solo quanto necessario:

| Situazione | Suffisso del titolo |
|---|---|
| Un'applicazione, una finestra | *(nessun suffisso)* |
| Un'applicazione, più finestre | `(Finestra 2)` |
| Più applicazioni, una finestra ciascuna | `(App 2)` |
| Più applicazioni e finestre | `(App 2, Finestra 3)` |
| Applicazione di area | `(Area Note)` oppure `(Area Note, Finestra 2)` |
| Spazio di lavoro | `(Spazio di lavoro Alpha)` oppure combinato `(Spazio di lavoro Alpha, Area Note, Finestra 2)` |

I numeri scalano alla chiusura: se si chiude l'applicazione 1, l'applicazione 2 diventa il nuovo numero 1; lo stesso vale per i numeri di finestra all'interno di un'applicazione. Le applicazioni di area non portano un numero; mostrano sempre il nome della loro cartella di area. Gli spazi di lavoro mostrano il proprio nome, combinato con il nome dell'area quando un'area è collegata.

## Aree

Un'**area** vincola un'applicazione a una cartella: tutto ciò che si trova in questa cartella, sottocartelle comprese, è lo spazio di lavoro, nient'altro. «File → Area → Apri area…» sceglie la cartella; «File → Area → Chiudi area» termina il lavoro nell'area e chiude tutte le finestre di **questa** applicazione dell'area (con le consuete richieste di salvataggio); se la stessa cartella è aperta in aggiunta in una seconda applicazione, questa resta aperta con i suoi documenti. Il vincolo è fisso: un'area non può essere cambiata, solo chiusa.

All'apertura di un'area non ancora aperta valgono due regole:

- Se l'applicazione è vuota (nessun file aperto), adotta l'area.
- Se l'applicazione ha già un file aperto, viene creata una nuova applicazione per l'area.

**Se l'area è già aperta**, dipende dal fatto che all'applicazione in esecuzione sia legato uno spazio di lavoro (vedi sotto):

- **Senza spazio di lavoro**, il focus passa senza domande a una finestra dell'applicazione dell'area. Questo vale anche quando la stessa cartella è aperta contemporaneamente in uno spazio di lavoro: il focus va allora all'applicazione senza spazio di lavoro.
- **Con uno spazio di lavoro**, l'applicazione chiede che cosa fare, purché la funzione «Spazi di lavoro» sia attiva; se è disattivata, il focus passa come senza spazio di lavoro. «Passa alla finestra aperta» porta in primo piano l'ultima finestra attiva dello spazio di lavoro. «Apri in aggiunta» apre l'area una seconda volta, in una nuova applicazione con finestra e schede proprie; non appartiene allo spazio di lavoro. «Annulla» lascia tutto com'era.

La domanda compare su ogni percorso che apre un'area, per esempio da «Apri area…» o «Aree recenti». Due applicazioni sulla stessa cartella lavorano in modo indipendente l'una dall'altra, e i limiti rigidi dell'area valgono in entrambe. Si distinguono dal titolo della finestra: una nomina lo spazio di lavoro, l'altra no. Con il ripristino della sessione attivo, entrambe tornano all'avvio successivo come due applicazioni, e ciascuna ritrova le proprie bozze non salvate.

**Demo-Area:** «File → Area → Crea la Demo-Area…» copia una raccolta di esempi fornita in inglese — pagine Markdown insieme ad allegati immagine e PDF che mostrano le funzioni più importanti — in una cartella vuota e la apre direttamente come area: un ambiente di prova per sperimentare senza rischi. Le cartelle di destinazione non vuote vengono rifiutate, e i file esistenti non vengono mai sovrascritti. La funzione può essere disattivata come estensione «Demo-Area»; le cartelle demo già create sono aree ordinarie e restano intatte.

**Che cosa porta con sé la raccolta:** Due spazi di lavoro denominati vengono creati come voci in «File → Spazi di lavoro», senza aprirsi da soli. «Astronomy» comprende due finestre con i gruppi di schede colorati «Hierarchy» e «Scales», «Getting Started» una finestra per iniziare. L'area tematica dedicata all'astronomia illustra allo stesso tempo una gerarchia di sottopagine a quattro livelli, dalla galassia alla luna passando per la stella e il pianeta, oltre a pagine su velocità della luce, distanze ed età.

### Limiti rigidi

All'interno di un'applicazione di area, l'area è il confine: la finestra di apertura parte nell'area e respinge una selezione esterna, «Recenti» mostra solo file dell'area, «Salva con nome» accetta solo destinazioni nell'area, e nemmeno tramite trascinamento entra un file estraneo. L'unica eccezione: se la cartella dell'area manca o non è raggiungibile, «Salva con nome» accetta anche una destinazione fuori dall'area, perché nessun testo vada perso. Il nuovo file si apre in un'applicazione senza area; appena la cartella torna, il confine vale di nuovo. I file aperti dal gestore file si aprono sempre in un'applicazione senza area.

I collegamenti la cui destinazione si trova fuori dall'area sono contrassegnati con una sottolineatura di avviso; il suggerimento mostra il percorso completo della destinazione. Un clic non apre la destinazione ma segnala il motivo nella barra di stato. Anche le immagini incorporate compaiono solo se il loro file si trova nell'area; dettagli nella pagina [Immagini](images.md).

### Spazio di ricerca e indice

In un'applicazione di area, lo spazio di ricerca per backlink, tag, completamento automatico e linter copre l'**intera** area invece della sola cartella del file attivo. Affinché l'area sia pronta rapidamente all'apertura, l'applicazione crea il file **`Area_Cache.mdda`** nella cartella radice dell'area. È una semplice cache dell'indice e può essere eliminato senza rischi; viene ricostruito alla successiva apertura dell'area.

### Pannello dell'area

Il pannello «Area» mostra l'area come struttura di cartelle nella barra laterale (agganciabile a sinistra o a destra come ogni pannello; l'interruttore è l'icona della cartella nella barra di stato o Visualizza → Barra laterale → Pannelli → Area): l'albero delle cartelle in alto e sotto i file Markdown della cartella selezionata; gli altri tipi di file non compaiono. Una riga di file porta il suo nome senza l'estensione Markdown, la stessa forma della scheda: `Concetto.md` diventa `Concetto`; due file i cui nomi differiscono solo per l'estensione Markdown si distinguono dal suggerimento. Un clic su un file lo apre come scheda, tutte le voci mostrano il percorso completo come suggerimento e le modifiche esterne (file creato, eliminato, rinominato) compaiono automaticamente; su un'unità di rete al più tardi con il confronto periodico successivo, dopo 30 secondi per le aree piccole e più tardi per quelle molto grandi. Il pulsante «+» in testa all'elenco crea un nuovo file Markdown nella cartella selezionata e lo apre. In un'applicazione di area appena aperta e ancora vuota il pannello è visibile automaticamente.

### Gestione dei file nel pannello dell'area

Il clic destro gestisce l'insieme dei file senza uscire dall'applicazione. Una **riga di cartella** offre due voci: **Nuova sottocartella…** e **Nuovo file Markdown…**. Entrambe chiedono il nome sul posto — il nome della cartella in una riga sotto la cartella su cui si è fatto clic, quello del file in cima all'elenco dei file — e creano l'elemento nella cartella **su cui si è fatto clic**, anche se al momento ne è selezionata un'altra. A un nome di file senza estensione viene aggiunta l'estensione Markdown; il nuovo file viene aperto e passa attraverso la regola di cartella dei modelli come ogni altra creazione. Un nome già assegnato, un nome non consentito dal file system e un nome vuoto vengono segnalati prima che venga creato qualcosa; Esc annulla e non lascia nulla. Se l'insieme dei file cambia mentre l'inserimento è aperto, questo resta al suo posto con il nome digitato e potete continuare a scrivere nello stesso punto; se la sua cartella di destinazione non è più visualizzata, ad esempio perché nel frattempo è stata eliminata, l'inserimento viene annullato con un avviso.

Una **riga di file** offre **Copia**, **Rinomina…** ed **Elimina…** in fondo al menu, separate dalle voci soprastanti. Sono ordinate per intervento crescente: copiare lascia intatto il modello, rinominare ne cambia il nome, eliminare lo porta via.

**Copia** crea subito una copia nella stessa cartella, senza richiesta di conferma e senza finestra per il nome; per questo la voce non porta i puntini di sospensione. Il nome è quello del modello, integrato da un trattino e da un numero progressivo **prima** dell'estensione: `Konzept.md` diventa `Konzept-1.md`, la volta successiva `Konzept-2.md`. Viene preso ogni volta il primo numero **libero**, così che nessun file esistente venga sovrascritto; se il modello porta già un numero, il nuovo viene aggiunto invece di essere incrementato: `Konzept-1.md` diventa `Konzept-1-1.md` e non `Konzept-2.md`. Per dare alla copia un altro nome, rinominatela con la voce sottostante.

**Le proprietà di blocco del modello e la sua nota di documento viaggiano con esso, la sua cronologia delle modifiche no.** La copia è così completa nel contenuto e inizia nuova nella storia: non racconta un percorso che non è il suo. Compare subito nell'elenco dei file nella sua posizione di ordinamento e **non** viene aperta: la aprite quando vi serve. La copia finisce sempre nella cartella del modello e resta quindi all'interno dell'area. Un **documento suddiviso** non viene copiato; un messaggio lo segnala, perché una copia del suo file di testa rivendicherebbe le stesse parti successive dell'originale. Se la copia fallisce compare un messaggio e non resta alcuna copia a metà.

**Rinomina** segue lo stesso percorso del menu, con lo stesso adeguamento dei collegamenti interni e la stessa anteprima dei punti interessati. L'unica differenza sta in ciò su cui agisce: qui qualsiasi file dell'area, anche uno non aperto, e non soltanto quello aperto. Se il file è aperto e modificato, viene prima salvato; la sua scheda mostra poi il nuovo nome. Se il file porta giustificativi di modifica, come avviene per una tabella di banca dati, queste lo seguono. Se ciò non riesce, oppure se sotto il nuovo nome esistono già giustificativi di modifica, il file non viene rinominato; mantiene il nome precedente e non è accaduto nulla.

**Elimina sposta il file nel cestino del sistema operativo** invece di cancellarlo definitivamente. Prima compare una richiesta di conferma che indica il nome del file. **Il ripristino avviene nel cestino del sistema operativo, non nell'applicazione**: l'applicazione non tiene un cestino proprio. Se non è disponibile alcun cestino o lo spostamento fallisce per un altro motivo, ciò viene segnalato e il file resta intatto; non viene mai cancellato definitivamente in sostituzione.

**Anche i giustificativi di modifica di una tabella di banca dati finiscono nel cestino**, e la richiesta di conferma lo dice espressamente. Dal cestino si recuperano entrambi insieme. Se in via eccezionale i giustificativi non possono seguire, il file di tabella si trova nel cestino mentre il file dei giustificativi resta nella cartella; l'applicazione ne indica allora il nome.

Se il file è aperto, la sua scheda viene chiusa; le modifiche non salvate passano prima dalla consueta richiesta di salvataggio. **Annullare tale richiesta annulla anche l'eliminazione**: allora non è accaduto nulla.

**I collegamenti a un file eliminato non vengono adeguati.** A differenza della rinomina non esiste una destinazione sostitutiva; i collegamenti restano e diventano collegamenti interrotti. È voluto e non un malfunzionamento: un collegamento interrotto mostra che lì c'era qualcosa e può essere risolto consapevolmente.

Rinominare, eliminare e copiare **cartelle** e spostare file non rientrano ancora nell'ambito; per questo resta il gestore file del sistema operativo.

### Statistiche dell'area

«Visualizza → Statistiche dell'area» apre una pagina di indicatori dell'area aperta come scheda dedicata; lo stesso punto di accesso si trova nel menu contestuale del pannello dell'area. La pagina è di sola lettura e mostra sei sezioni: **File e spazio occupato** (file Markdown e non Markdown suddivisi in immagini, PDF e altri, numero di cartelle, spazio occupato con le sue quote), **Proprietà** e **Tag** (il numero di file per voce, ordinabile per nome o per numero), **File di accompagnamento** (il `.mdd` di ogni documento, i file dell'area `.mdda` e i giustificativi di modifica `.mddl` delle tabelle di banca dati), **Contenuto** (attività per stato, collegamenti wiki e Markdown, alias, file senza collegamenti in entrata, collegamenti senza destinazione) e **File notevoli** (i più grandi, i modificati più di recente, i più collegati e i file senza collegamenti in entrata, oltre ai collegamenti senza destinazione). Un clic su un nome di file in queste cinque liste apre il file; nella lista dei collegamenti senza destinazione lo apre alla riga del collegamento.

Si contano **file, non occorrenze**: se il tag `#progetto` mostra 180, allora 180 file portano quel tag; quante volte compaia nel loro testo non viene indicato. Gli elenchi lunghi iniziano con 25 righe e si possono espandere per intero.

La lista «Senza collegamenti in entrata» è la controprova dell’indicatore omonimo nella sezione «Contenuto»: elenca ogni file verso cui nell’area nessuno rimanda. A differenza delle tre liste che la precedono, è **completa** invece che limitata a dieci voci — alla domanda su che cosa resti isolato, una risposta troncata non sarebbe una risposta. Il valore dell’indicatore è cliccabile e porta alla lista; da tastiera il tabulatore lo raggiunge e Invio attiva il salto. Se l’area non ha file di questo tipo, la lista resta vuota e il valore senza effetto.

**La pagina iniziale dell’area non viene conteggiata qui.** Se è impostata una pagina iniziale (vedi la sezione seguente), non compare né nella lista né nell’indicatore: è il punto di ingresso dell’area e non ha bisogno di un collegamento che punti a essa. **L’indicatore risulta quindi inferiore di uno rispetto alle versioni precedenti**: è la correzione di un conteggio, non un file perduto. In tutte le altre cifre la pagina iniziale resta un file come gli altri. Un collegamento da un’area collegata continua a non contare; il conteggio si ferma al confine dell’area.

La lista **«Collegamenti senza destinazione»** elenca ogni collegamento la cui destinazione non esiste, con documento, riga, collegamento e motivo, ordinata per documento e riga. Controlla i link wiki e gli incorporamenti wiki, anche nel frontmatter, i collegamenti Markdown a documenti Markdown, i collegamenti a un titolo o a un’ancora di blocco, anche all’interno dello stesso documento, e i collegamenti delle schede di una tela, dei grafici di tabelle e dei riquadri di una dashboard. Per i documenti, la lista giudica come la marcatura dei collegamenti non validi nell’editor; un’immagine o un allegato mancante viene marcato solo nell’editor. La lista indica il motivo: «Documento mancante» se la destinazione non esiste nell’area; «Titolo mancante» o «Ancora di blocco mancante» se il documento esiste ma il punto indicato no; «Fuori dall’area» se il percorso di un collegamento esce dall’area e l’applicazione quindi non lo apre.

Un collegamento verso un’[area collegata](linking.md) viene giudicato in base al contenuto di quell’area: se lì il documento manca, il motivo è «Non trovato nell’area collegata»; se il prefisso è sconosciuto o l’area è stata spostata, il motivo è «Prefisso di area non utilizzabile». Se un’area collegata non è raggiungibile in quel momento, i suoi collegamenti non vengono giudicati, e una riga sotto la lista ne indica il numero.

I collegamenti a una destinazione esistente non compaiono nella lista, sia che la raggiungano per nome, tramite un alias, tramite un percorso o come sottopagina; anche un nome presente due volte nell’area ha una destinazione. Un collegamento a un record di una tabella di banca dati vale come esistente secondo le stesse regole dell’editor. Non compaiono nemmeno gli indirizzi web, i collegamenti nei blocchi di codice e nel codice inline, né i collegamenti la cui destinazione contiene un segnaposto di modello tra doppie parentesi graffe: la loro destinazione nasce solo quando il modello viene applicato.

A differenza del resto di questa pagina, qui si conta **per collegamento**, non per file: lo stesso collegamento interrotto in tre punti dà tre righe. Anche questa lista è **completa** e non troncata. L’indicatore «Collegamenti senza destinazione» nella sezione «Contenuto» ne riporta il numero; il suo valore porta alla lista, da tastiera come l’indicatore dei file senza collegamenti in entrata. Un clic su una riga apre il documento alla riga del collegamento; da tastiera il tabulatore raggiunge il nome del documento e Invio lo apre. Se non esiste alcun collegamento di questo tipo, la lista mostra «Nessuno» e il valore dell’indicatore resta senza effetto. La lista si limita ad aprire: non crea alcun documento mancante e non modifica alcun collegamento.

**Non rientrano nella lista** i collegamenti a immagini e altri allegati, i titoli e le ancore di blocco in un’area collegata e i collegamenti che nascono solo durante l’esecuzione, ad esempio da query. Un’[estensione](extensions.md) disattivata toglie i propri collegamenti dal controllo: se «Link wiki» è disattivata, i collegamenti tra doppie parentesi quadre sono testo normale e non compaiono, mentre i collegamenti Markdown restano controllati. Senza «Vista tela», «Dashboard» o «Grafico di una tabella dati», le relative schede, riquadri e indicazioni di grafico restano non giudicati; senza «Perspective Datatable», tutti i collegamenti nelle celle di una tabella dati. Se «Banca dati» è disattivata, un collegamento a un record non viene segnalato; se «Collegamenti tra aree» è disattivata, nessun collegamento verso un’area collegata viene giudicato.

I numeri portano in alto un riferimento temporale e vengono calcolati **su richiesta**, non di continuo: il pulsante «Aggiorna» li ricalcola, così come una nuova chiamata della voce di menu. Se l'area è ancora in fase di lettura quando si apre la pagina, questa ricava i numeri una volta da sola non appena la lettura è terminata. Mostrano lo stato **salvato**: ciò che è stato scritto in un documento aperto ma non ancora salvato non rientra nei numeri. La pagina lo dichiara sopra di essi e indica quanti documenti aperti hanno in quel momento modifiche non salvate. Senza un'area aperta non esiste un insieme di file delimitato; la voce è allora disattivata. La funzione si può disattivare come estensione «Statistiche dell'area».

Questa pagina riguarda sempre **un'**area, quella aperta. Una vista sintetica dei dati chiave su **più** contenitori affiancati — anche su aree, libri e librerie che al momento non sono aperti — sta nella pagina [My Extended Memory](my-extended-memory.md); da lì una via riporta a queste statistiche complete.

### Aree recenti

«File → Area → Aree recenti» elenca le aree aperte di recente con il nome della cartella. Un clic apre l'area con le consuete regole. Le aree vengono ripristinate con la sessione; se all'avvio manca una cartella di area, l'applicazione corrispondente non viene ripristinata e viene mostrato un avviso. Una finestra senza area che ne prende il posto si apre con la posizione, la dimensione e lo stato massimizzato della prima finestra di quell'applicazione; schede e area non la seguono.

### Pagina iniziale di un'area

Un'area può designare uno dei suoi file come **pagina iniziale**: si apre da sola all'apertura dell'area, come un libro si apre alla sua prima pagina. La si imposta e la si rimuove dal menu contestuale di un file nel pannello dell'area; lì il file designato si riconosce da un simbolo iniziale e dal carattere semigrassetto.

**Il ripristino della sessione ha la precedenza**: se all'avvio del programma un'applicazione dell'area torna con i documenti che erano aperti, la pagina iniziale resta chiusa: si riprende da dove si era interrotto. Si apre quando non c'è nulla da ripristinare: all'apertura di un'area a programma avviato e all'avvio di un'applicazione dell'area senza documenti salvati. Il passaggio a un'area già in esecuzione, anche tramite la domanda, non la riapre e lascia intatta la pagina iniziale; «Apri in aggiunta», invece, la apre come alla prima apertura, pagina iniziale compresa.

La designazione appartiene all'area e viaggia con la sua cartella. Se il file viene rinominato o spostato all'interno dell'applicazione, la designazione lo segue; se il file esce dall'area, viene abbandonata. Se non punta a nulla, l'area si apre invariata e l'applicazione lo segnala: un'area senza pagina iniziale si comporta come prima.

## Spazi di lavoro

Uno **spazio di lavoro** è un'applicazione con nome, salvata stabilmente: comprende tutte le sue finestre con i riquadri, le schede con le relative impostazioni di visualizzazione, i gruppi di schede, un eventuale collegamento a un'area e le bozze non salvate. Uno spazio di lavoro aperto mantiene il proprio stato aggiornato **automaticamente**, senza alcun passaggio manuale di salvataggio; alla riapertura il lavoro riprende esattamente dall'ultimo stato. Accesso: il sottomenu «File → Spazi di lavoro» con l'elenco di tutti gli spazi di lavoro (il punto colorato indica anche lo stato: pieno = aperto, anello = chiuso) e le quattro azioni sottostanti; le stesse azioni sono disponibili come comandi nella palette dei comandi.

**L'elenco nomina la cartella collegata.** Se uno spazio di lavoro è collegato a una cartella, la sua voce si legge su una sola riga: «Nome — nome della cartella». Viene indicato solo il nome della cartella, non l'intero percorso: un'etichetta di menu sta su una riga e un percorso completo farebbe saltare qualsiasi larghezza di menu utilizzabile — lo mostra la gestione. Uno spazio di lavoro **senza** collegamento porta solo il suo nome, senza separatore e senza segnaposto. Le parti molto lunghe vengono accorciate parte per parte, così che un nome lungo non tolga spazio al nome della cartella. Il collegamento viene soltanto mostrato; non si può né stabilire né sciogliere, né qui né nella gestione.

**Area e spazio di lavoro sono due cose diverse:** un'*area* collega un'applicazione a una **cartella** e ne delimita lo spazio di lavoro (vedi sopra). Uno *spazio di lavoro* è una **raccolta di finestre** con nome e riapribile, cioè uno stato di lavoro salvato. Le due cose si combinano: uno spazio di lavoro la cui applicazione ha collegato un'area porta quel collegamento con sé nella registrazione.

**Colore della barra del titolo:** le finestre di uno spazio di lavoro aperto portano il suo colore nella barra del titolo — una variante intensa nel tema chiaro, una variante pastello della palette nel tema scuro, ciascuna con un colore del testo del titolo adeguato. La colorazione segue il ciclo di vita: compare all'apertura, cambia subito con il colore nella gestione, scompare alla chiusura o all'eliminazione e viene meno alla disattivazione dell'estensione «Spazi di lavoro». Richiede Windows 11 e quindi non si applica su Linux; senza questo supporto resta la barra del titolo standard e l'app non ne è compromessa. Lo spazio di lavoro stesso, il suo punto colorato nel menu e nella gestione e il titolo della finestra restano invariati su ogni piattaforma.

### Ciclo di vita

- **Creare:** «Salva come spazio di lavoro…» dà un nome all'applicazione in corso con tutte le sue finestre (la finestra di dialogo chiede nome e colore; i colori provengono dalla palette a otto colori dei gruppi di schede). «Nuovo spazio di lavoro…» crea uno spazio di lavoro vuoto e apre subito la sua prima finestra.
- **Aprire:** un clic su una voce dell'elenco ripristina tutte le finestre all'ultimo stato. Lo stesso spazio di lavoro non è mai aperto due volte; se è già aperto, il focus passa alla sua finestra attiva più recente.
- **Chiudere:** «Chiudi lo spazio di lavoro» (o la chiusura dell'ultima finestra) congela lo stato e chiude tutte le finestre dello spazio di lavoro. Le modifiche non salvate di file con nome passano per le consuete richieste di salvataggio; un annullamento interrompe la chiusura. Le schede senza titolo con contenuto passano nella registrazione senza richieste e tornano alla successiva apertura dello spazio di lavoro.
- **Rinominare e colore:** in qualsiasi momento tramite «Gestisci gli spazi di lavoro…»; il titolo della finestra si aggiorna subito.
- **Eliminare:** dopo una conferma rimuove solo la registrazione, mai i file Markdown. Uno spazio di lavoro attualmente aperto non viene chiuso; continua come normale applicazione senza nome, e le sue bozze ancora salvate passano nel deposito generale delle bozze.

### Gestione

«Gestisci gli spazi di lavoro…» apre la pagina **«Spazi di lavoro»** in una scheda propria. Mostra una riga per ogni spazio di lavoro: a sinistra il punto colorato, che indica anche lo stato, accanto il nome in grassetto, per uno spazio di lavoro collegato a una cartella il **percorso completo** di questa sotto di esso, e in fondo lo stato (aperto o chiuso) e il momento dell'ultima apertura. Nome e percorso compaiono sempre per intero; ciò che non sta su una riga va a capo. A destra si trovano le azioni **Apri**, **Rinomina e colore…** ed **Elimina**; se la pagina è stretta, per esempio in una finestra stretta o accanto a una barra laterale aperta, passano sotto le indicazioni. Con molti spazi di lavoro la pagina scorre in verticale; senza alcuno spazio di lavoro mostra, al posto dell'elenco, un avviso che non ne è stato ancora creato nessuno. La pagina non nomina il libro né la libreria di uno spazio di lavoro; stanno, con tutte le altre indicazioni, nella pagina [My Extended Memory](my-extended-memory.md).

**Ogni azione ha effetto immediato.** La pagina non prevede alcun passaggio per applicare o annullare né pulsanti a tale scopo; si chiude tramite la sua scheda. «Rinomina e colore…» apre la piccola finestra per nome e colore sopra la pagina, «Elimina» chiede prima conferma. Se uno spazio di lavoro cambia mentre la pagina è aperta, anche da un'altra finestra, la pagina mostra il nuovo stato senza che dobbiate riaprirla.

**Qui si stabilisce anche l'ordine.** Ogni riga porta due pulsanti a freccia, «Sposta in alto» e «Sposta in basso»; ogni clic muove la voce di una posizione. Il nuovo ordine vale **subito** e altrettanto nel sottomenu «File → Spazi di lavoro», viene salvato immediatamente e sopravvive alla chiusura della pagina come al riavvio dell'applicazione: non esiste un passaggio di conferma. Alla prima voce «in alto» è attenuato, all'ultima «in basso»; i pulsanti restano al loro posto, così che un secondo clic nello stesso punto dello schermo significhi ancora la stessa cosa. Entrambe le vie si raggiungono con la tastiera e, dopo lo spostamento, il focus resta sulla voce spostata — così uno spazio di lavoro percorre l'elenco in più battute. Il trascinamento con il mouse non è previsto.

Uno spazio di lavoro appena creato si aggiunge alla **fine**. Non esiste un ordinamento per nome, stato o ultima apertura: esiste esattamente un ordine, ed è quello che avete stabilito.

**La pagina compare al massimo una volta per finestra.** Scegliere di nuovo «Gestisci gli spazi di lavoro…» porta in primo piano la pagina già aperta invece di aprirne una seconda. Come le impostazioni e My Extended Memory, **non** torna con la sessione: dopo un riavvio, riapritela all'occorrenza dalla voce di menu o dalla palette dei comandi.

**Se l'estensione «Spazi di lavoro» viene disattivata mentre la pagina è aperta,** la pagina resta aperta e mostra un avviso al posto dell'elenco; nessuna azione è allora utilizzabile. Gli spazi di lavoro restano salvati e, dopo la riattivazione, l'elenco torna senza che dobbiate riaprire la pagina.

### Ripristino della sessione e casi limite

Con il ripristino della sessione attivo, al prossimo avvio tornano le applicazioni senza nome **e** tutti gli spazi di lavoro aperti al momento della chiusura. Se il ripristino è disattivato, si apre come al solito una finestra vuota; le registrazioni restano integre e possono essere aperte in qualsiasi momento dal sottomenu. Se all'apertura manca la cartella di area collegata di uno spazio di lavoro, compare un avviso e l'apertura non avviene; la registrazione resta invariata.

La funzione può essere disattivata come estensione «Spazi di lavoro»: sottomenu e comandi scompaiono, la pagina «Spazi di lavoro» non si può più aprire e una pagina già aperta mostra un avviso al posto dell'elenco (vedi «Gestione»), mentre le registrazioni e gli spazi di lavoro aperti restano intatti; alla riattivazione tutto torna invariato.

## Posizione di lettura

Ogni documento si apre nel punto in cui lo avete lasciato l'ultima volta. Vengono memorizzati la prima riga visibile e il cursore. È lo stesso punto in ogni vista: se passate dalla vista renderizzata alla vista sorgente o alla modalità live, in alto c'è la stessa riga, e lo stesso vale al ritorno. Se passate da un documento aperto a un altro, anche il cursore torna al suo posto. Non c'è nulla da impostare.

Il punto viene memorizzato non appena fate una breve pausa e al più tardi alla chiusura della scheda, della finestra o dell'applicazione. Sopravvive a un riavvio: anche le schede ripristinate all'avvio si aprono nel loro punto, e se il ripristino della sessione è disattivato, un documento si apre nel suo punto la volta successiva che lo aprite. Un segnalibro apre un documento chiuso nel suo punto; se il documento è già aperto, passa in primo piano e resta dove si trova.

**Una destinazione mirata ha la precedenza.** Se aprite un documento con una destinazione precisa, si apre sulla destinazione e non nel punto memorizzato: tramite un collegamento a un titolo o a un blocco, un risultato di ricerca, una voce del pannello «Backlink», un promemoria o un risultato di attività con riga.

**Limiti:**

- Se nel frattempo un documento è diventato più corto, si apre alla fine.
- Vengono memorizzati gli ultimi 500 documenti letti; un documento non letto da più tempo ricomincia dall'alto.
- Se rinominate un documento nell'applicazione, anche insieme alle sue sottopagine, conserva il suo punto; lo stesso vale quando è l'applicazione stessa a spostare un file. Se viene rinominato o spostato al di fuori dell'applicazione, ricomincia dall'alto.
- I documenti senza nome, le pagine del manuale e le pagine di sistema come le impostazioni non hanno una posizione di lettura.
- L'applicazione conserva i punti nei propri dati, non nel documento; i documenti stessi restano invariati.

Come tornare al punto precedente dopo un salto è descritto nella sezione «Indietro e avanti» della pagina [Collegamenti](linking.md).
