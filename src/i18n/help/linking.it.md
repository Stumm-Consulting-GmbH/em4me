# Collegamenti

Wiki link, ancore, incorporamenti e tag collegano i file Markdown in una rete. Gli esempi di questa pagina mostrano la sintassi; le loro destinazioni non esistono nel manuale, nei tuoi file i collegamenti aprono il file di destinazione come scheda.

**L'aspetto di un collegamento dipende dalla vista.** Nella modalità live è sottolineato in modo permanente, così che durante la scrittura si veda senza passare il mouse che dietro un testo c'è un collegamento; la vista renderizzata lo sottolinea solo al passaggio del mouse. I dettagli sono nella pagina [Viste e visualizzazione](views-display.md).

## Wiki link

`[[Destinazione]]` collega un file tramite il nome, senza percorso e senza estensione; in un'area aperta la ricerca copre l'intera area, senza area la cartella del file e fino a due livelli di sottocartelle. L'estensione `.md` può essere omessa o scritta.

```markdown
[[Piano di progetto]] apre piano di progetto.md dall'ambito di ricerca.
[[Piano di progetto|il piano]] mostra un testo personalizzato.
```

Se il nome non trova direttamente un file, si applicano due ripieghi: il riscontro dell'indice sull'ambito di ricerca e la [risoluzione degli alias](frontmatter.md) tramite il campo frontmatter `aliases:`; con più candidati chiede una finestra di selezione. Un collegamento a un'immagine, a un PDF o a un altro allegato lo apre come allegato, anche scritto senza estensione come `[[immagine]]`; se la destinazione non esiste, lo dice la barra di stato. Il clic nella vista di lettura e nella vista live e il pannello dei collegamenti in uscita giudicano allo stesso modo. Nelle celle delle tabelle pipe, escapare la barra del testo visualizzato come `\|`.

**Anche i collegamenti nel frontmatter contano.** Un wiki link inserito come valore di una proprietà nel [frontmatter](frontmatter.md), da solo o come elemento di una lista, vale come un collegamento nel testo: compare nei backlink della destinazione, nella [vista a grafo](graph.md) e nei campi di collegamento `file.inlinks` e `file.outlinks` della [query Perspective](frontmatter-query.md), e quando il file di destinazione viene rinominato, l'aggiornamento dei collegamenti lo adegua. Il valore va tra virgolette perché senza di esse le doppie parentesi quadre verrebbero lette come una lista annidata:

```markdown
---
progetto: "[[Progetto A]]"
partecipanti:
  - "[[Anna]]"
  - "[[Ben Krause|Ben]]"
---
```

Vengono valutate solo le proprietà di primo livello e le liste direttamente sottostanti; i wiki link all'interno di proprietà annidate non vengono considerati.

## Ancore di intestazione e di blocco

I collegamenti possono puntare a un'intestazione o a un blocco nel file di destinazione:

```markdown
[[Piano di progetto#Milestone]]      salta all'intestazione
[[Piano di progetto#^decisione-1]]   salta all'ancora di blocco
[[#Wiki link]]                       ancora nello stesso documento
```

Le ancore di blocco si impostano con `^id` a fine riga e ancorano il blocco circostante (paragrafo, voce di elenco, riga di tabella, blocco di codice):

```markdown
Questa decisione è vincolante. ^decisione-1
```

Sotto un blocco di codice o un grafico l’identificatore sta su una riga a sé, subito sotto il blocco. Anche lì non è visibile nella vista renderizzata, e un collegamento come `[[Piano di progetto#^tasso]]` salta al blocco:

````markdown
```js
const tasso = 0.04;
```
^tasso
````

Una [tabella dati](datatable.md) porta il suo identificatore nel proprio blocco, come riga `table: Vendite` prima delle righe di dati; `[[Rapporto#^Vendite]]` salta a essa.

Anche sotto una tabella l’identificatore sta su una riga a sé, con una riga vuota prima e dopo; indica allora l’intera tabella. Alla fine di una riga di tabella indica solo quella riga.

L'ancora si presenta in modo diverso a seconda della vista. La vista renderizzata non la mostra affatto: lì il blocco è soltanto una destinazione di salto. La **modalità live** la sostituisce con un segno discreto a fine riga: passando il puntatore viene indicato l'identificativo e, con un clic, il cursore si porta a fine riga e il testo originale si apre per la modifica. Se il cursore si trova già in quella riga, l'ancora resta visibile come di consueto. Che la modalità live mostri più della vista renderizzata è voluto: un'ancora è un indirizzo verso cui puntano altri documenti e, riorganizzando un documento, deve restare visibile che esiste. Se lo stesso blocco porta [proprietà](block-properties.md), il loro segno compare accanto.

Le destinazioni di ancora rotte vengono segnalate dal [linter Markdown](tools.md) nell'editor.

In un file di tabella della [banca dati](database.md), `#^` indica inoltre l'identificatore di un singolo record: `[[Personen#^r-00042]]`. Un collegamento del genere vale se la tabella porta quel record; un'ancora di blocco con lo stesso nome mantiene la precedenza.

## Indietro e avanti

Come in un browser, «Indietro» porta al punto in cui eravate prima e «Avanti» torna avanti. Così ritornate al punto di partenza dopo aver seguito un collegamento, senza doverlo cercare.

**Uso:**

- `Alt+←` e `Alt+→`; le scorciatoie si modificano in File → Impostazioni… → Scorciatoie da tastiera.
- I pulsanti laterali del mouse.
- Visualizza → Indietro e Visualizza → Avanti.
- I comandi «Indietro» e «Avanti» della palette dei comandi.
- I due pulsanti freccia nella barra di stato. Sono disattivati finché nella loro direzione non è possibile alcun passo e si possono nascondere come ogni pulsante predefinito, vedere [Posizionamento dei comandi](command-placement.md).

Nella vista sorgente e nella modalità live, `Alt+←` e `Alt+→` non spostano il cursore, ma tornano indietro e vanno avanti anch'essi. Solo nel sommario di un libro, con una riga di capitolo a fuoco, tolgono e applicano l'annidamento del capitolo, `Alt+←` toglie l'annidamento e `Alt+→` annida; `Alt+↑` e `Alt+↓` lo spostano all'interno del suo livello, vedere [Libri](books.md).

**Che cosa conta come visita.** Ogni cambio del documento mostrato, tramite una scheda, `Ctrl+Tab`, un collegamento o l'apertura di un documento. In più i salti all'interno di un documento: un collegamento a un titolo o a un blocco, un clic nel pannello «Sommario» o in un blocco sommario, una voce del pannello «Backlink» e un salto dall'elenco dei risultati della ricerca. La ricerca del risultato successivo nella barra di ricerca e lo scorrimento non contano. Se due punti dello stesso documento distano meno di dieci righe, contano come uno solo.

**Cronologia.** Se tornate indietro e da lì saltate a un punto nuovo, la parte a cui avrebbe portato «Avanti» viene eliminata. Ogni finestra ha la propria cronologia con al massimo 100 voci; inizia vuota con la finestra e termina con essa. Se sono aperte due colonne, il passo riporta anche nella colonna in cui eravate.

**Documenti chiusi ed eliminati.** «Indietro» riapre un documento chiuso nel frattempo, nel punto in cui lo avete lasciato. Un documento che non esiste più viene saltato, a meno che non sia ancora aperto in una scheda, e la barra di stato indica quanti luoghi sono stati saltati. Se non è più possibile alcun passo, mostra «Nessun luogo precedente» o «Nessun luogo successivo».

Dove si trova un documento aperto senza una destinazione precisa è descritto nella sezione «Posizione di lettura» della pagina [Applicazioni, finestre e aree](apps-windows.md).

## Collegamenti Markdown a file

Anche i collegamenti Markdown classici aprono destinazioni `.md` come scheda; le ancore funzionano allo stesso modo. I collegamenti di àncora interni saltano dentro la pagina — dal vivo qui: [al capitolo Tag](#tag).

```markdown
[Piano](sottocartella/piano-di-progetto.md#milestone)
```

## Nomi di file con spazi

Se un nome di file contiene spazi, la notazione dipende dal tipo di collegamento. I wiki link portano lo spazio direttamente:

```markdown
[[La mia nota]]
```

I collegamenti Markdown e immagine mettono la destinazione tra parentesi angolari oppure codificano lo spazio come `%20`:

```markdown
[Testo](<La mia nota.md>)
![Alt](<Immagine 01.png>)
[Testo](La%20mia%20nota.md)
```

Uno spazio grezzo senza parentesi angolari termina la destinazione, per cui il collegamento non viene riconosciuto (CommonMark). Quando rinomini un file, l'aggiornamento dei collegamenti scrive le destinazioni con spazi nella forma `<…>`; le destinazioni già codificate con `%` mantengono la loro forma.

## Incorporamenti wiki

`![[Destinazione]]` incorpora contenuti invece di collegare:

```markdown
![[immagine.png]]          immagine, con larghezza opzionale: ![[immagine.png|300]]
![[note.md]]               file Markdown come blocco renderizzato
![[manuale.pdf]]           PDF nel visualizzatore interattivo
![[note.md#Capitolo]]      solo la sezione sotto l'intestazione
![[note.md#^blocco]]       solo il blocco ancorato
```

Con le ancore di blocco viene incorporato l'intero blocco circostante (voce di elenco con sotto-elenchi, blocco di codice, riga di tabella, citazione), con un identificatore su una riga a sé sotto una tabella e per il nome di una tabella dati l'intera tabella. Un'ancora in un esempio di codice non conta. Il Markdown incorporato si renderizza con la propria sorgente come base; i collegamenti al suo interno si risolvono rispetto al file incorporato.

**Dove viene cercata la destinazione.** L'applicazione cerca in tre passaggi, allo stesso modo per ogni tipo di file: prima il percorso relativo al proprio file, poi la scrittura delle sottopagine, infine il semplice **nome** nell'intera area. Così `![[immagine.png]]` trova il file anche se si trova in un'altra cartella: non occorre indovinare il percorso. La ricerca termina alla radice dell'area: ciò che sta fuori non viene incorporato. Senza un'area collegata il limite resta la cartella del proprio file. Lo stesso limite vale per il clic su un collegamento: senza un'area aperta apre solo ciò che si trova nella cartella del proprio file o al di sotto. Una destinazione in una cartella superiore, su un'altra unità o su un altro computer della rete non si apre; la barra di stato indica il motivo e la via d'uscita, aprire come area una cartella che contenga entrambi con «Apri area…». Se nel terzo passaggio nessun nome di file corrisponde, l'applicazione trova il file anche tramite il suo alias dal campo frontmatter `aliases:`.

**Quando la destinazione non compare.** Se l’applicazione non trova la destinazione, al posto dell’incorporamento compare un avviso con il nome della destinazione — allo stesso modo nella vista di lettura, nella modalità live e nella vista divisa. Se il nome corrisponde a più file, al posto di uno qualsiasi di essi compare l'avviso «Impossibile incorporare» con i candidati; un percorso nel collegamento rende univoca la destinazione.

Se un file Markdown porta lo stesso nome di un allegato, vince il file Markdown; scritto con la sua estensione (`![[immagine.png]]`) il caso è inequivocabile. Le immagini Markdown ordinarie `![](percorso.png)` non sono interessate: la loro scrittura indica un percorso e non un nome.

L'incorporamento fa parte dell'[estensione interna](extensions.md) «Incorporamenti wiki», attiva a partire dalla modalità di lavoro **Avanzata**. Se è disattivata, al suo posto compare un collegamento al file; le immagini scritte come `![Testo](immagine.png)` compaiono in ogni modalità.

## Collegamenti tra aree

Due aree possono essere collegate affinché un riferimento superi il confine dell’area. Si imposta in **Impostazioni → Area corrente → Collegamenti tra aree** (con un libro aperto il blocco si chiama **Libro corrente**, con una libreria aperta **Libreria corrente**): vi si indicano la cartella dell’altra area e un **prefisso** con cui quell’area verrà richiamata.

Il prefisso vale **solo in quest’area e solo in questa direzione**. Il modo in cui l’altra area richiama questa si imposta lì e può essere diverso. Sono ammessi lettere, cifre, trattino e trattino basso; maiuscole e minuscole non contano.

Nel testo il prefisso precede la destinazione:

```markdown
[[@zt:Nota]]             file «Nota» nell’area collegata «zt»
[[@zt:Cartella/Nota]]    destinazione tramite il suo percorso
[[@zt:Nota#Capitolo]]    con ancora, come in ogni collegamento wiki
[[@zt:Nota|Etichetta]]   con un testo visualizzato diverso
```

La destinazione viene cercata prima al percorso indicato e, se lì non c’è nulla, per nome in tutta l’area collegata — come un normale collegamento wiki nella propria area. Il clic apre la destinazione nella stessa finestra.

**Incorporare** da un’area collegata non è possibile: `![[@zt:Nota]]` mostra al suo posto un avviso che lo dice esattamente, che i collegamenti tra aree siano attivi o no. Il collegamento `[[@zt:Nota]]` alla stessa destinazione la apre come descritto.

**I modelli dell’area collegata** possono essere proposti accanto ai propri; esiste un interruttore per ciascun collegamento. La scelta dei modelli mostra allora entrambi gli insiemi, e ogni voce esterna indica la sua provenienza. Senza l’interruttore un collegamento non modifica l’insieme dei modelli. Se l’estensione «Modelli» è disattivata, l’interruttore è nascosto; la scelta salvata resta e torna a valere non appena l’estensione viene riattivata.

**I workflow dell’area collegata** si possono proporre allo stesso modo, con un interruttore «Workflow» proprio per ciascun collegamento. Compaiono nel menu, nella palette dei comandi e nella pagina delle esecuzioni dei workflow con il prefisso del collegamento, si avviano solo a mano e agiscono nell’area propria; nell’area collegata non viene scritto nulla. Se l’estensione «Workflow» è disattivata, anche questo interruttore è nascosto, e la sua scelta salvata resta. Dettagli nella pagina [Workflow](workflows.md).

### Quando un’area collegata non si trova

All’apertura un’area verifica i suoi collegamenti, e un esito non impedisce mai l’apertura:

- **La cartella è stata spostata**: la posizione superiore è raggiungibile, la cartella no. Un avviso chiede il nuovo percorso. Finché manca, i riferimenti con quel prefisso valgono come non validi e vengono segnalati nell’editor.
- **La posizione di archiviazione non è raggiungibile**, ad esempio perché un’unità è scollegata. Allora compare solo un avviso: il collegamento resta e **nulla** viene segnalato come non valido. Un’unità scollegata non distrugge mai un collegamento.

Il nuovo percorso si inserisce nello stesso punto in cui è definito il collegamento.

### Che cosa non supera il confine

Un collegamento tra aree porta **là**, non indietro. Non superano deliberatamente il confine:

- i **backlink**: mostrano solo riferimenti interni alla propria area,
- l’indicatore **«file senza riferimenti in entrata»** delle statistiche dell’area,
- la **vista a grafo**,
- la **ricerca sull’intera area**,
- e l’**aggiornamento dei collegamenti alla rinomina**: rinominando un file, i riferimenti provenienti da un’area collegata restano invariati. L’editor li segnala poi come non validi — è la rete che li rende visibili.

I collegamenti tra aree sono un’[estensione](extensions.md) e possono essere disattivati. Un riferimento con prefisso resta allora non risolto, la verifica all’apertura non avviene e da un’area collegata non viene più letto nulla, nemmeno dopo un riavvio. I documenti di un’area collegata aperti al momento della disattivazione vengono chiusi; se uno ha modifiche non salvate, prima compare la consueta richiesta. I collegamenti inseriti rimangono: ciò che si disattiva è l’effetto, non l’indicazione.

## Tag

`#tag` nel testo e il campo `tags:` del [frontmatter](frontmatter.md) vengono riconosciuti come tag; le barre creano gerarchie come `#progetto/markdown`. I tag sono cliccabili nella vista Lettura e nella modalità Live e filtrano la barra laterale dei tag. I codici colore esadecimali, i numeri puri, i collegamenti di àncora e i cancelletti all’interno di un indirizzo web sono esclusi dal riconoscimento: in `https://example.org/#capitolo`, `#capitolo` fa parte dell’indirizzo e non è un tag.

```markdown
Stato: #progetto/markdown #review
```

### Rinominare un tag

Un clic destro su una voce della barra laterale dei tag rinomina il tag in tutte le sue occorrenze dell’area: sia nel testo sia nel campo `tags:`, in tutti i file, compresi quelli non aperti.

**I sottotag seguono.** Se `#progetto` diventa `#lavoro`, allora `#progetto/markdown` diventa `#lavoro/markdown`. È voluto e non un effetto collaterale: le interrogazioni trattano un tag come prefisso dei suoi figli, e una rinomina senza di essi spezzerebbe proprio quelle interrogazioni. Un tag che comincia soltanto con la stessa parola resta intatto: `#progettile` non è figlio di `#progetto`, manca la barra.

**L’anteprima precede ogni scrittura.** Elenca ogni occorrenza con la sua riga, segnala i sottotag che seguono e consente di deselezionarne alcune. Solo la conferma nella barra sopra l’elenco scrive qualcosa; annullare lascia tutto com’era.

La scrittura resta entro il confine dell’area e lo stato precedente di ogni file modificato finisce nella [cronologia delle versioni](history.md), che la cronologia sia attiva o meno. Un file con modifiche non salvate riceve la rinomina nella sua scheda anziché su disco; un resoconto finale nomina ogni file e, dove qualcosa non è riuscito, il motivo.

## Completamento automatico

Durante la digitazione in modalità modifica si apre un menu di suggerimenti:

- `[[` propone nomi di file e alias,
- `[[File#` ancore di intestazione, `[[File#^` ID di blocco,
- `#` nel testo tag conosciuti.

Le frecce navigano, Invio seleziona, Esc chiude.

Finché dopo `[[` non si digita nulla, i file dell'area modificati più di recente stanno in cima, il più recente per primo. Non appena si filtra, torna a guidare la qualità della corrispondenza; la data di modifica decide allora solo fra suggerimenti di pari rango.

Dopo `#`, i tag assegnati più spesso nell’area stanno in cima, il più frequente per primo; anche qui comanda la qualità della corrispondenza non appena si digita qualcosa, e la frequenza decide allora fra pari. Il numero dietro ogni suggerimento la indica.

Accettando un suggerimento di file o di secondo nome vengono scritte anche le parentesi di chiusura e il cursore resta dietro. Se ci sono già, non compare una seconda coppia.

In una cella di tabella della modalità live compare lo stesso elenco accanto alla cella, con le stesse voci e gli stessi comandi; dettagli in [Viste e visualizzazione](views-display.md). Allo stesso modo compare in una cella di testo della [Perspective Datatable](datatable.md), lì in modalità live e nella vista divisa. Lì non propone marcatori di attività, perché una riga di tabella non è una riga di attività; lo stesso vale nella vista sorgente.

## Barre laterali della rete

Tre sezioni della barra laterale mostrano la rete del file attivo: **Backlink** (collegamenti in entrata, incluso «via alias»), **Collegamenti in uscita** (tutti i riferimenti in uscita nell'ordine del documento) e **Tag** (tutti i tag dell'ambito di ricerca con la frequenza). Gli accessi sono elencati nella [tabella delle funzionalità](functions.md). I backlink e i tag nominano i loro file senza l'estensione Markdown e riportano il percorso completo nel suggerimento; i collegamenti in uscita mostrano il riferimento così come è scritto nel documento.

## Inserire un indirizzo in una selezione

Quando è selezionato del testo e gli appunti contengono un singolo indirizzo, incollando si crea un link da entrambi invece di sostituire la selezione. La selezione `Pagina del progetto` insieme all’indirizzo `https://example.org` diventa:

```markdown
[Pagina del progetto](https://example.org)
```

Se l’indirizzo contiene spazi o parentesi, la destinazione viene scritta tra parentesi angolari; un indirizzo `www.` riceve il prefisso `https://`:

```markdown
[Voce](<https://example.org/Titolo_(Extra)>)
```

Senza selezione, con un contenuto degli appunti non riconoscibile come singolo indirizzo e all’interno delle aree di codice sorgente si applica l’incollaggio normale. Un singolo passo di annullamento ripristina completamente lo stato precedente. L’accesso e l’interruttore sono riportati nella [tabella delle funzionalità](functions.md).
