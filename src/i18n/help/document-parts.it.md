# Divisione di documenti grandi

I documenti molto grandi vengono divisi in più file al salvataggio e riuniti in un unico documento all'apertura. Nella scheda lavori come sempre: vedi un testo continuo, l'annullamento attraversa i confini e la ricerca trova il documento nel suo insieme.

Il motivo è la maneggevolezza. Un documento che supera una certa dimensione rende lento il passaggio alla modalità di modifica. La divisione mantiene maneggevole il singolo file senza importi un limite di dimensione.

## Quando avviene la divisione

La divisione avviene al **salvataggio**, non appena il documento supera circa un megabyte. La visualizzazione e la lettura non sono mai interessate.

La prima divisione di un documento viene annunciata. Puoi rifiutarla: il file resta allora indiviso e la scheda passa in sola lettura fino alla successiva apertura. Una volta create le parti, le successive si aggiungono senza chiedere.

Se il salvataggio automatico è attivo in secondo piano, non viene diviso nulla senza richiesta. La scheda resta semplicemente modificata finché non salvi una volta manualmente e rispondi alla domanda.

Un **workflow** continua a scrivere indiviso un documento comune che raggiunge per la prima volta la dimensione di divisione, senza chiedere; viene diviso al successivo salvataggio manuale con l'annuncio consueto (pagina [Workflow](workflows.md), sezione «Comandi di testo e file della banca dati»).

**Per le tabelle di banca dati tutto questo funziona in modo un po' diverso.** Un file di tabella della [banca dati](database.md) è un archivio tecnico e non il tuo testo: viene diviso già a partire da circa 0,7 MB, il taglio si colloca tra due record anziché prima di un titolo, e non viene annunciato nulla — quel file non è mai stato un luogo in cui lavorare a mano. Tutto il resto di questa pagina vale per esso invariato, con un'eccezione: la ricerca sull'area accoglie un file di tabella senza i suoi record, in qualunque parte si trovino. A ciò si aggiunge che un file che ha soltanto il nome di una parte blocca le modifiche a una tabella suddivisa finché la situazione non è risolta (pagina [Banca dati](database.md), sezione «Suddivisione di grandi insiemi di dati»).

## Dove avviene il taglio

Il taglio avviene esclusivamente prima di un **titolo dei primi due livelli**, cioè prima di una riga che inizia con uno o due cancelletti:

```markdown
# Primo capitolo

Testo …

## Una sezione
```

Così nessun costrutto attraversa mai un confine: nessun blocco di codice, tabella, elenco o riquadro viene spezzato. I titoli all'interno di un blocco di codice o di una citazione non contano come punto di taglio.

**Se non esiste alcun titolo di questo tipo, non viene diviso nulla.** Un documento molto grande senza titoli resta un unico file; la barra di stato ti dice una volta perché. Il prezzo è scelto consapevolmente: un taglio in un punto qualsiasi cadrebbe in mezzo a un testo che forma un tutt'uno.

## Come si chiamano le parti

Il primo file conserva invariato il nome del documento. Le parti successive portano lo stesso nome con un'aggiunta:

```text
Diario di viaggio.md
Diario di viaggio•part-00002.md
Diario di viaggio•part-00003.md
```

Il separatore è il **punto elenco** `•`. È volutamente diverso da quello delle [sottopagine](subpages.md), che usano la barra di divisione `∕`: una parte non è una sottopagina, e le due devono distinguersi a colpo d'occhio.

Se nella cartella c'è già un file il cui nome corrisponde a una parte ma che non appartiene a questo documento, la **prima divisione** non lo sostituisce mai. Il documento resta allora indiviso nel suo file, e la barra di stato ne indica una volta il motivo. Anche un workflow in questo caso scrive il documento indiviso, senza avviso. Una volta rinominato o spostato l'altro file, il salvataggio successivo divide come di consueto. Se il documento è già diviso e un file del genere occupa il nome della sua parte successiva, il salvataggio viene rifiutato. Il messaggio nomina il file, non viene scritto nulla e il testo resta nella scheda.

Ogni file di parte è un normale file Markdown, leggibile per sé. Nella sua intestazione si trova una riga tecnica che annota la sua appartenenza e la sua posizione:

```yaml
doc-part: v1|2|Diario di viaggio
```

Questa riga è l'informazione vincolante su ciò che sta insieme, non il nome del file. Se sposti un file di parte in un'altra cartella, il documento non lo troverà più.

## Cosa ne vedi nel programma

Poco, ed è voluto:

- **Scheda ed editor** mostrano un documento continuo.
- **L'elenco file dell'area** mostra solo il documento, non le sue parti.
- **La ricerca** segnala un risultato di una parte successiva come risultato del documento; il salto lo apre nel punto trovato.
- **Rinomina, spostamento ed eliminazione** portano con sé tutte le parti, anche quando si sposta un file di capitolo in un libro e in un workflow. Se nella destinazione esiste già un file con il nome del documento o di una delle sue parti, l'operazione viene rifiutata e nessun file si sposta. Il messaggio nomina il file che occupa il nome. Può essere una parte rimasta di un documento diviso eliminato in precedenza; rinominare o spostare questo file, oppure eliminarlo se non serve più, risolve il problema. Anche un file accanto al documento che ha soltanto il nome di una delle sue parti ferma la rinomina e lo spostamento, anche se il documento non è diviso: il messaggio lo nomina, e nessun file si sposta. Se all'eliminazione resta indietro una parte, il messaggio la nomina.
- **Le query** con `LIST` o `TABLE` e l'estrazione dei dati dei blocchi di script riportano il documento in una sola riga, con le etichette e i collegamenti di tutte le parti; dimensione e data di modifica valgono per l'intero documento.
- **I backlink** riportano un collegamento da una parte successiva sotto il nome del documento. Un clic su di esso o sul testo di un'attività in una query apre il documento nel punto trovato, senza una seconda scheda.
- **L'intestazione del primo file** porta la riga di appartenenza. È la traccia visibile della divisione e compare anche nelle proprietà.

Nel gestore file del tuo sistema continui a vedere le parti: sono file reali nella tua cartella.

## Quando manca una parte

Se all'apertura manca una parte, perché è stata eliminata, spostata o non ancora sincronizzata, il documento si apre **in sola lettura** e indica la posizione mancante. Il salvataggio resta bloccato finché la lacuna esiste: scrivere dal testo incompleto perderebbe definitivamente la parte assente.

Recupera prima il file mancante, dal cestino o da una copia di sicurezza, e rimettilo nella cartella del documento. Alla prossima apertura il documento sarà completo e modificabile, senza che tu debba ripristinare nulla.

Solo se il file è definitivamente perduto serve un file sostitutivo vuoto. Prima copia tutti i file del documento come copia di sicurezza, anche il file di accompagnamento `.mdd`. Crea poi un file di testo con il nome della parte mancante che contenga solo il frontmatter con la riga di appartenenza. Per la seconda parte di `Diario di viaggio.md` si chiama `Diario di viaggio•part-00002.md` e ha questo contenuto:

```yaml
---
doc-part: v1|2|Diario di viaggio
---
```

Per un'altra parte, il suo numero prende il posto del `2`: nel nome del file sempre con cinque cifre, quindi `part-00012` per la dodicesima parte, e nella riga come numero semplice, quindi `12`. Alla prossima apertura il documento sarà di nuovo modificabile; vi mancherà solo il testo della parte perduta. Lascia il file di accompagnamento al suo posto: contiene anche la cronologia, la nota e le proprietà di blocco del documento.

Se nella cartella c'è un file che ha il nome di una parte ma non porta una riga di appartenenza corrispondente, l'applicazione lo tralascia e lo nomina all'apertura. Se è l'ultimo file, il documento resta modificabile; se così manca una parte nel mezzo, si apre in sola lettura. Se il file non appartiene al documento, basta rinominarlo o spostarlo; se vi appartiene, occorre ripristinare nella sua intestazione la riga di appartenenza, che il messaggio riporta alla lettera.

Se una parte è stata **modificata** al di fuori dell'applicazione, il salvataggio segnala un conflitto e non sovrascrive nulla.

## Salva con nome e copie autonome

**«Salva con nome…»** trasforma un documento diviso in un file autonomo: porta l'intero testo, ma nessuna riga di appartenenza, e quindi non appartiene più all'originale. Ciò che vi modifichi e salvi in seguito lascia invariati tutti i file dell'originale. Se scegli come destinazione il file del documento stesso, il comando agisce come «Salva». Se la destinazione appartiene a un altro documento diviso, l'applicazione non lo sostituisce; un messaggio lo dice, e la finestra di salvataggio compare di nuovo.

Se mancava una parte già all'apertura, «Salva con nome…» non scrive nulla e nomina la parte mancante. Se una parte scompare solo dopo che il documento era stato aperto per intero, il testo nella scheda è ancora completo: «Salva con nome…» in un altro luogo lo mette allora al sicuro come documento autonomo, anche se il salvataggio era stato respinto in precedenza.

Allo stesso modo nascono autonomi e con l'intero testo l'esportazione come Markdown portabile, un nuovo file da un modello che è esso stesso diviso e un documento diviso riposto come allegato. Se manca una parte, non nasce alcun file.

## Riunire le parti

La voce di menu **File → Altre funzioni file → Riunisci le parti…** riporta le parti a un unico file ed elimina i file di parte. Ciò avviene solo su questa richiesta, mai da sé.

Se il documento riunito supera la soglia, il comando avvisa in anticipo: il salvataggio successivo lo dividerebbe subito di nuovo. Nessun contenuto va perso, ma il comando resterebbe senza effetto duraturo.

Se manca una parte, il comando si rifiuta di procedere: eliminerebbe le parti restanti e renderebbe definitiva la perdita.
