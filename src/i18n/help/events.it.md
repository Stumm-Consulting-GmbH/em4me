# Eventi

La gestione degli eventi tiene **appuntamenti, compleanni, anniversari e date di progetto** direttamente nel documento: come blocco eventi incorporato con proprie righe di dati o come aggregazione tramite le proprietà del frontmatter dai file dell'area. Ogni voce mostra la **differenza di tempo rispetto a oggi o, se è impostata una fine, l'intervallo fino alla fine** in quattro scaglioni, oltre a traguardi, ricorrenza annuale, filtri, cinque viste aggiuntive e collegamenti tra eventi.

La funzione fa parte delle [estensioni interne](extensions.md) («Eventi») e richiede i [Profili di proprietà](property-profiles.md): finché la gestione degli eventi è attiva, tale estensione non può essere disattivata. Disattivato, il blocco resta un normale blocco di codice.

## Struttura del blocco

Un blocco di codice con il tag di lingua `perspective-events` contiene direttive di intestazione facoltative e righe di dati; il comando «Inserisci blocco eventi» (tramite la palette dei comandi, è possibile assegnare una scorciatoia nelle impostazioni) inserisce un blocco vuoto nella posizione del cursore:

````markdown
```perspective-events
| 2020-01-01 | | Avvio del progetto Alpha | projekt | Nota di avvio | | | | |
| 1990-03-10 | | Compleanno di Anna | geburtstag | | x | | | |
| 2024-11-11 | 2025-02-11 | Fase del progetto | projekt | | | | | |
```
````

Renderizzata, la tabella eventi appare con distintivi di categoria e la colonna «Differenza da oggi o dalla fine»:

```perspective-events
| 2020-01-01 | | Avvio del progetto Alpha | projekt | Nota di avvio | | | | |
| 1990-03-10 | | Compleanno di Anna | geburtstag | | x | | | |
| 2024-11-11 | 2025-02-11 | Fase del progetto | projekt | | | | | |
```

Ogni riga di dati porta nove celle in un ordine fisso:

| Cella | Campo | Contenuto |
|---|---|---|
| 1 | Data | data `AAAA-MM-GG` |
| 2 | Fine | data facoltativa per gli intervalli |
| 3 | Evento | il testo dell'evento (obbligatorio) |
| 4 | Categoria | uno degli otto valori di categoria |
| 5 | Note | multiriga, interruzione di riga come `\n` |
| 6 | annuale | `x` = ricorrenza annuale |
| 7 | Identificatore | assegnato automaticamente non appena la voce viene collegata |
| 8 | Predecessore | elenco di identificatori, separati da virgole |
| 9 | Successore | elenco di identificatori, separati da virgole |

Un `|` nel testo si scrive `\|`, una barra rovesciata `\\`. I problemi di valore delle singole voci (data mancante o non valida, fine prima dell'inizio, categoria sconosciuta) sono **avvisi lievi**: la voce resta visibile. Gli errori di struttura del blocco (direttiva sconosciuta, troppe celle) bloccano la modifica finché il sorgente non viene corretto.

## Modello dei campi: il profilo interno

I campi evento sono definiti come un **profilo di proprietà interno** fisso denominato `Ereignis`. Compare automaticamente nella risoluzione dei profili e nell'elenco dei profili delle impostazioni (contrassegnato, non modificabile) e agisce anche senza una cartella di profili configurata. Dettagli sul meccanismo dei profili nella pagina [Profili di proprietà](property-profiles.md).

| Campo | Tipo |
|---|---|
| `event-date` | Data |
| `event-end` | Data |
| `event-text` | Testo |
| `event-category` | scelta tra gli otto valori di categoria |
| `event-notes` | testo multiriga |
| `event-recurring` | Booleano |
| `event-predecessors` | Elenco |
| `event-successors` | Elenco |

Gli otto valori di categoria sono `geburtstag`, `todestag`, `jahrestag`, `jubilaeum`, `projekt`, `termin`, `erinnerung` e `sonstiges`: valori tecnici nel sorgente, visualizzati come nomi localizzati in distintivi colorati. Ogni categoria ha un proprio colore, usato anche dalle viste aggiuntive; una voce senza categoria porta il distintivo «Nessuna».

## Modificare nella tabella

La tabella è direttamente modificabile nella vista divisa, in modalità live **e nella vista di lettura** (le pagine del manuale e gli incorporamenti restano in sola lettura). Ogni conferma riscrive nel blocco di codice, come un unico passo di annullamento.

- **Aggiungere**: riga di modulo sotto la tabella; il testo dell'evento è il campo obbligatorio, il simbolo 📅 apre un selettore di calendario per i campi data. `Ctrl+Invio` aggiunge la voce, «Reimposta» svuota il modulo; solo la casella «annuale» mantiene il suo stato.
- **Modificare**: un doppio clic sulla riga o la sua azione matita apre i campi di immissione; `Invio` conferma, `Esc` annulla.
- **Duplicare**: crea alla fine del blocco una copia della voce, volutamente senza collegamenti.
- **Eliminare**: dopo conferma; i collegamenti di altre voci verso quella eliminata vengono ripuliti anch'essi.

Il campo delle note accetta più righe, `Invio` vi inizia una nuova riga. Una fine precedente alla data viene rifiutata all'aggiunta e alla modifica («La fine deve essere successiva alla data.»); lo stesso giorno è ammesso. Se una fine simile si trova già nel sorgente, resta un avviso lieve.

Se un blocco eventi si trova in una citazione, in un callout (`> [!note]`), in un elemento dell'elenco o in una lista di definizioni, una modifica nella visualizzazione viene rifiutata con il messaggio «Blocco eventi non trovato in modo univoco nel sorgente, modifica annullata». Un blocco simile si modifica nel sorgente. In un blocco contenitore (`::: note`, anche come riquadro neutro) e in un blocco multicolonna resta utilizzabile.

### Differenza di tempo e ricorrenza annuale

La colonna «Differenza da oggi o dalla fine» dipende dalla presenza di una fine:

- **Con una fine** mostra l'intervallo dalla data alla fine, senza indicare una direzione.
- **Senza una fine** mostra la distanza da oggi con la direzione «passato», «futuro» o «oggi». Lo stesso vale se la fine precede la data.

Entrambi appaiono in quattro scaglioni, per anni, mesi, settimane e giorni, calcolati con precisione di calendario. Le parti con valore zero vengono omesse, le righe identiche compaiono una sola volta.

In caso di ricorrenza annuale, la colonna «Fine» indica la prossima ricorrenza con l'età raggiunta in quel momento, ad esempio «2027-03-10 (37)», e sotto il conto alla rovescia in giorni, il giorno stesso «oggi!». Se un anno di giubileo cade al massimo cinque anni dopo questa ricorrenza, si aggiunge un'indicazione come «40º tra 3 anni». Il 29 febbraio cade il 1° marzo negli anni non bisestili.

### Traguardi

Gli eventi segnalano distanze tonde come traguardi: multipli di mille in giorni, multipli di cento in settimane, multipli di cento in mesi, anni interi nonché gli anni di giubileo 10, 18, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90 e 100. Se è impostata una fine, conta l'intervallo fino alla fine, altrimenti la distanza da oggi.

## Ordinare e filtrare

Un clic sull'intestazione di colonna ordina per data, fine, evento o categoria (un nuovo clic inverte la direzione; per impostazione predefinita, data decrescente, i valori vuoti si collocano in fondo).

Sopra la visualizzazione c'è sempre una riga con due comandi:

- **Ricerca** («Cerca…»): cerca nel testo, nelle note, nella data, nella fine nonché nel nome e nell'identificatore della categoria; le corrispondenze nel testo e nelle note sono evidenziate.
- «Ordina per»: la scelta «Data», «Data di fine», «Evento» o «Categoria» e un pulsante per la direzione. Entrambi corrispondono allo stesso ordinamento dell'intestazione di colonna e sono utilizzabili solo nella tabella.

Il pulsante del filtro alla fine della barra delle viste apre il pannello «Filtri avanzati». Combina la selezione di categoria, compresa «Nessuna», il periodo con preimpostazioni come «Oggi», «Questa settimana» o «Prossimi 30 giorni», i filtri aggiuntivi «solo con note», «solo ricorrenti» e «solo con durata» e i filtri salvati; «Reimposta tutto» svuota tutto, compresa la ricerca.

- Il **periodo** comprende ogni voce il cui intervallo lo tocca, entrambi i limiti inclusi. Senza una fine conta la data, nella ricorrenza annuale la data di origine.
- Sotto la riga di ricerca, dopo «Filtri:», c'è **un contrassegno per filtro**, la cui croce lo rimuove singolarmente: uno per categoria, uno per il periodo e uno per ogni filtro aggiuntivo. La ricerca non riceve alcun contrassegno.
- Chiudere il pannello nasconde solo i comandi, i filtri continuano ad agire. Il pulsante del filtro resta allora evidenziato e mostra il numero dei filtri, senza contare la ricerca.
- **Sotto la visualizzazione** ogni vista mostra il numero delle voci, con un filtro o una ricerca nella forma «3 di 12 voci»; la dashboard indica sempre il totale.

I filtri con nome possono essere salvati, insieme al testo di ricerca, come direttiva `filter:` nel blocco e applicati di nuovo dal pannello:

````markdown
```perspective-events
filter: Ricorrenti := recurring=x
filter: Compleanni := categories=geburtstag; from=2026-01-01
| 1990-03-10 | | Compleanno di Anna | geburtstag | | x | | | |
```
````

La direttiva porta coppie `Nome := Chiave=Valore`, separate da `;`: `text`, `categories` (separate da virgole, `none` = senza categoria), `from`, `to` nonché le opzioni `notes`, `recurring` e `timespan` (`x` = attivo). Un `;` nel valore si scrive `\;`.

### Scorciatoie nel blocco

Tre scorciatoie valgono finché il focus si trova nel blocco eventi, ad esempio dopo un clic nel blocco:

| Tasti | Effetto |
|---|---|
| `Ctrl+F` | porta il focus nella ricerca del blocco |
| `Ctrl+Maiusc+F` | apre il pannello «Filtri avanzati» con il focus sull'inizio del periodo |
| `Esc` | nel campo di ricerca o con il pannello aperto, reimposta tutti i filtri insieme alla ricerca e chiude il pannello |

Durante la modifica di una riga e nelle finestre di dialogo, `Esc` vale solo lì. Fuori dal blocco, `Ctrl+F` apre la ricerca dell'applicazione e `Ctrl+Maiusc+F` attiva o disattiva la modalità focus. Le tre scorciatoie del blocco sono fisse e non seguono una riassegnazione nelle impostazioni. Nelle pagine del manuale si può filtrare e cercare; i filtri con nome non vi si possono né salvare né eliminare.

## Viste

Il commutatore sopra il blocco alterna tra **Tabella, Dashboard, calendario mensile, calendario settimanale, Cronologia e Gantt**; la scelta viene scritta nel blocco come direttiva `view:` (`table`, `dashboard`, `month`, `week`, `timeline`, `gantt`). Le impostazioni di ricerca e filtro agiscono in tutte le viste tranne la dashboard.

Le voci a ricorrenza annuale senza fine appaiono nei due calendari e nella cronologia a ogni ricorrenza del periodo mostrato, mai prima del loro anno di origine. Al cambio di vista, queste tre viste mantengono la loro posizione.

### Dashboard

```perspective-events
view: dashboard
| 1990-03-10 | | Compleanno di Anna | geburtstag | | x | | | |
| 2026-07-20 | | Workshop | termin | | | | | |
| 2026-08-30 | | Festa d'estate | jahrestag | | x | | | |
```

La dashboard riassume tutte le voci del blocco in quattro riquadri; ricerca e filtri qui non agiscono:

- «In arrivo»: gli eventi da oggi fino a 30 giorni, raggruppati in «Oggi», «Questa settimana», «Questo mese» e «Più avanti».
- «Passati di recente»: gli eventi degli ultimi sette giorni, il più recente per primo.
- «Traguardi»: al massimo dieci valori tondi dei prossimi dieci anni, ossia anniversari tondi nella ricorrenza annuale e numeri tondi di giorni per tutte le voci.
- «Statistiche»: totale, numero per categoria nonché l'evento più vecchio e il prossimo.

Un clic su una riga passa alla tabella e vi apre la modifica della voce. Se il blocco è in sola lettura o si sta modificando un'altra riga, il clic salta solo alla riga della tabella.

### Calendario mensile e settimanale

Nel **mese** ogni voce è un punto del colore della sua categoria, il testo appare come suggerimento sul punto. Ci sono al massimo tre punti per giorno, «+n» conta gli altri. Un intervallo porta un punto in ciascuno dei suoi giorni. Nei giorni del mese visualizzato sono evidenziati il fine settimana e il giorno di oggi.

Un clic su un giorno apre la **finestra del giorno** con tutte le voci di quel giorno: categoria, testo, note, intervallo e, nella ricorrenza annuale, la data di origine. «Modifica» salta alla riga della tabella. La finestra si chiude con la croce, il pulsante, un clic accanto o `Esc`. Mostra solo le voci che corrispondono ai filtri impostati.

La **settimana** indica nel titolo la settimana dell'anno con il suo periodo e mostra tutte le voci di ogni giorno con il testo; quelle a ricorrenza annuale portano l'età, ad esempio «(37)». Un clic su una voce salta alla riga della tabella, un clic sull'etichetta del giorno apre la finestra del giorno.

### Cronologia

La cronologia colloca le voci su un asse temporale con colonne dei mesi, il mese in corso è evidenziato. Le date singole e le ricorrenze annuali appaiono come **punti**, gli intervalli come **barre**, una linea segna il giorno di oggi. Il periodo mostrato comprende 3, 6 o 12 mesi; le frecce «Prima» e «Dopo» spostano di questa durata, «Oggi» riporta al giorno corrente. Un clic su un punto apre la finestra del giorno, un clic su una barra salta alla riga della tabella.

### Gantt

La vista Gantt dispone gli eventi come barre su un asse temporale comune, una riga per voce, ordinate per data; il colore proviene dalla categoria. Una voce con fine diventa una barra estesa sulla sua durata. Una voce passata senza fine è una **barra aperta** fino alla linea di oggi: lì sfuma senza arrotondamento e nel suggerimento indica «dal AAAA-MM-GG». Una voce senza fine a partire da oggi è un rombo alla sua data. Linee tratteggiate collegano predecessori e successori, una linea verticale segna il giorno corrente.

```perspective-events
view: gantt
| 2026-07-06 | 2026-07-31 | Fase di concetto | projekt | | | e1 | | e2 |
| 2026-08-03 | 2026-09-11 | Realizzazione | projekt | | | e2 | e1 | |
| 2026-08-01 | | Approvazione | termin | | | | | |
```

La suddivisione dell'asse deriva dall'estensione: le estensioni brevi mostrano giorni, quelle medie settimane, quelle lunghe mesi. L'asse arriva almeno fino a oggi. Per una risoluzione più fine, si restringe il periodo con il filtro. Gli eventi a ricorrenza annuale stanno alla loro **data di origine** e portano il segno ↻. Accanto al nome, ★ indica un traguardo raggiunto; una freccia a sinistra indica il numero di predecessori, una freccia a destra quello dei successori. Un clic su una barra o un rombo salta alla riga della tabella. Le voci senza data valida compaiono solo nella tabella. Le barre non si trascinano; le date si modificano nella vista tabella.

## Aggregazione tramite frontmatter

Invece delle proprie righe di dati, il blocco può raccogliere gli eventi **dai file dell'area**: una direttiva `query:` contrassegna l'aggregazione, le righe di dati non sono allora consentite. L'insieme di base è costituito da tutti i file dell'area il cui campo di assegnazione nomina il profilo `Ereignis`; i dati degli eventi provengono dai loro campi del frontmatter (`event-date`, `event-text`, …).

````markdown
```perspective-events
query: WHERE event-category = 'geburtstag'
```
````

Il testo della query usa il linguaggio a clausole della [Query Perspective](frontmatter-query.md) (`FROM`, `WHERE`, confronti, funzioni); una query vuota raccoglie tutti i file con il profilo `Ereignis`. Ne sono esclusi i file della [cartella dei modelli](templates.md); l'aggregazione li raccoglie solo se `FROM` indica espressamente la cartella, ad esempio `FROM "Modelli"`. I valori di testo vanno tra virgolette (`'geburtstag'`): una parola nuda sarebbe un riferimento a un campo.

- **Clic sulla riga** apre il file di origine; la provenienza di ogni voce resta visibile.
- **La modifica riscrive**: le modifiche nella tabella aggregata finiscono nel frontmatter del file di origine, anche se non è aperto. Se il file di origine è aperto con modifiche non salvate, un avviso vi rimanda; se è stato modificato nel frattempo sul disco, non viene scritto nulla (avviso di conflitto). Se un'altra via modifica il file proprio durante la scrittura, l'applicazione lo rilegge e riprova senza avvisare, al massimo tre volte, prima che compaia lo stesso avviso.
- **Limiti**: nell'aggregazione non esistono aggiunta ed eliminazione: i nuovi file di evento nascono come documenti normali con il profilo `Ereignis`. L'aggregazione richiede un'area aperta con indice.

## Collegamenti

Gli eventi possono essere concatenati come **predecessori e successori**: nel blocco tramite identificatori assegnati automaticamente (celle da 7 a 9), nell'aggregazione tramite i campi elenco `event-predecessors`/`event-successors` con riferimenti a file. Entrambi i lati vengono sempre mantenuti insieme.

- **Visualizzazione**: sotto la data ci sono una freccia verso sinistra con il numero dei predecessori e una freccia verso destra con il numero dei successori, ciascuna solo se ve ne sono. Il suggerimento elenca le voci collegate con data e testo.
- **Salto**: un clic su un numero apre un piccolo elenco delle voci collegate, un clic al suo interno salta alla voce.
- **Gestione**: durante la modifica di una riga, sotto la data si trovano quattro pulsanti: «← +» per «Imposta predecessore», «← n» per «Gestisci predecessori (n)», «→ +» per «Imposta successore» e «→ n» per «Gestisci successori (n)»; n è il numero attuale, il suggerimento indica la funzione. Per impostare, una finestra di dialogo con campo filtro seleziona esattamente una voce, «Aggiungi» la applica. Nella gestione, «Rimuovi» elimina un collegamento senza chiedere conferma. `Esc`, la croce e «Annulla» o «Chiudi» chiudono la finestra di dialogo; un clic fuori dalla finestra non la chiude.
- Una voce non può essere collegata a sé stessa né due volte nella stessa direzione. Le modifiche non salvate della riga in corso si conservano durante il collegamento. Nell'aggregazione valgono la stessa visualizzazione e le stesse finestre di dialogo.
- Gli identificatori nascono solo con il primo collegamento; la duplicazione non riporta alcun collegamento, l'eliminazione ripulisce entrambi i lati.
- I collegamenti connettono solo voci dello stesso mondo: voci di blocco tra loro o file tra loro, non oltre il confine.
- I riferimenti orfani (destinazione eliminata o rinominata) appaiono nell'elenco delle voci collegate con un avviso lieve.

## Comportamento precedente

La pagina delle impostazioni «Eventi» (File → Impostazioni… → Eventi, nel gruppo «Estensioni (interne)») contiene la sezione «Comportamento precedente» con dieci interruttori. Per impostazione predefinita sono tutti disattivati e vale la descrizione di questa pagina. Un interruttore attivato cambia esattamente un punto, subito e in tutte le finestre e i documenti; i documenti stessi restano invariati. La pagina delle impostazioni appare solo finché l'estensione «Eventi» è attiva.

| N. | Interruttore | Effetto quando è attivo |
|---|---|---|
| 1 | Differenza di tempo precedente: calcolare fino a oggi anche se è impostata una fine | La colonna si chiama «Differenza di tempo» e calcola fino a oggi anche se è impostata una fine, così come i traguardi; la durata compare inoltre nella colonna «Fine». |
| 2 | Formato precedente della differenza di tempo: mostrare anche le parti con valore zero | Gli scaglioni indicano anche le parti con valore zero. |
| 3 | Anniversario precedente di un 29 febbraio: il 28 febbraio negli anni non bisestili | La ricorrenza di un 29 febbraio cade il 28 febbraio negli anni non bisestili. |
| 4 | Cronologia precedente: mostrare gli eventi come elenco per anno e mese | Al posto dell'asse temporale, la cronologia mostra un elenco raggruppato per anno e mese; una voce a ricorrenza annuale vi compare una sola volta, alla prossima ricorrenza. |
| 5 | Dashboard precedente: mostrare i prossimi dieci eventi, applicare i filtri e passare alla riga con un clic | La dashboard mostra i prossimi dieci eventi, i traguardi e la distribuzione per categoria; ricerca e filtri agiscono, un clic salta alla riga della tabella. |
| 6 | Calendario precedente: mostrare le voci con testo nel mese e limitare il numero di voci nella settimana | Il mese mostra fino a tre voci con testo per giorno, la settimana fino a otto; un clic su una voce salta alla riga della tabella, nei calendari non c'è la finestra del giorno. |
| 7 | Controllo precedente di una fine anteriore all’inizio: solo un avviso, il salvataggio resta possibile | Una fine precedente alla data si può salvare e porta un avviso lieve. |
| 8 | Colori delle categorie precedenti: usare i colori di EM4me | Distintivi e viste usano i colori di EM4me; il distintivo «Nessuna» viene omesso. |
| 9 | Collegamenti precedenti: mostrare un numero totale con finestra di selezione | Al posto dei numeri separati c'è un segno di catena con il totale; un clic su di esso apre una finestra di selezione con ricerca e commutatori per predecessore e successore. |
| 10 | Vista Gantt precedente: mostrare gli eventi senza fine come rombo e quelli ricorrenti alla prossima ricorrenza | Ogni voce senza fine è un rombo, quelle a ricorrenza annuale stanno alla prossima ricorrenza e l'asse termina con l'ultima voce. |

## Esportazione

L'esportazione portable converte i blocchi eventi incorporati in tabelle statiche con testi già pronti nella lingua di esportazione (senza una fine, la colonna «Differenza da oggi o dalla fine» calcola al momento dell'esportazione); i blocchi di aggregazione restano come blocco di codice, perché il loro contenuto dipende dall'area.
