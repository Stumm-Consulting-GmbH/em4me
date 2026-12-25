# Costrutti in linea

Marcature all'interno di una riga, oltre grassetto/corsivo. Sintassi come blocco di codice, risultato sotto.

## Evidenziazione

```markdown
Evidenziare ==l'essenziale==; \== resta testo semplice.
```

Evidenziare ==l'essenziale==; \== resta testo semplice.

## Pedice e apice

Pedice con `~…~`, apice con `^^…^^` (doppio caret, perché il `^` singolo è occupato da note a piè di pagina e ancore di blocco).

```markdown
H~2~O e x^^2^^
```

H~2~O e x^^2^^

## Sottolineatura

```markdown
++testo sottolineato++
```

++testo sottolineato++

## Spoiler

Testo nascosto, rivelato al passaggio del mouse o con il focus da tastiera. Nelle celle delle tabelle pipe, escapare le barre come `\|`, altrimenti la separazione delle celle taglia lo spoiler.

```markdown
La risposta: ||42||
```

La risposta: ||42||

## Critic Markup

Tracciamento delle modifiche con cinque forme: inserimento, cancellazione, sostituzione, evidenziazione, commento. Nell'editor, il comando «Annotazione (Critic Markup)» del menu contestuale, sotto «Formato», racchiude la selezione nella forma di commento `{>>…<<}`; è disponibile solo con l'estensione «Critic Markup» attivata.

```markdown
{++inserito++} {--cancellato--} {~~vecchio~>nuovo~~} {==evidenziato==} {>>commento<<}
```

{++inserito++} {--cancellato--} {~~vecchio~>nuovo~~} {==evidenziato==} {>>commento<<}

## Commenti

Il testo tra i marcatori `%%` è un commento privato: resta nel sorgente, ma non appare in nessuna vista renderizzata né in alcuna esportazione. I commenti funzionano all'interno di una riga e su più righe; un `%%` di apertura senza chiusura agisce fino alla fine del documento. Nei blocchi di codice, delimitati o rientrati, e nel codice in linea, `%%` resta testo ordinario; `\%%` produce un `%%` letterale nel testo corrente (ogni marcatore si escapa singolarmente). In una Perspective Datatable un commento agisce all'interno di una cella e termina al più tardi al suo confine; un numero con un commento resta un numero, e filtro e ordinamento lavorano sul testo visibile. Se lì un commento si trova fuori da una cella, ad esempio in una riga a sé nel blocco o alla fine della riga `columns:`, la tabella viene visualizzata normalmente, ma si può modificare solo nel sorgente; un clic in una cella ne indica il motivo nella barra di stato ([Perspective Datatable](datatable.md), sezione «Modificare nella griglia»). Anche sulle schede della vista tela un commento resta nascosto. Non lo mostrano neppure le viste accanto al documento: il sommario con i suoi numeri di struttura, i collegamenti in uscita, la vista mappa mentale, i titoli di colonna di una bacheca Kanban e l’indicazione della nota a piè di pagina nella modalità Live. Un titolo all’interno di un commento non compare nel sommario e non conta nella numerazione. Un `%%` senza chiusura nel titolo di una colonna Kanban nasconde solo il resto di quella riga di titolo; le colonne e le schede successive restano visibili. I commenti restano privati anche nei blocchi con una sintassi propria, come una Perspective Table, un blocco di query, un blocco grafico, un blocco dashboard o un diagramma Mermaid; lì un commento termina al più tardi alla fine del blocco, e in una cella di tabella alla fine della cella. In un diagramma Mermaid, la direttiva `%%{…}%%` e le righe che iniziano con `%%` senza un altro `%%` restano commenti propri di Mermaid; perciò lì non iniziare un commento privato all'inizio di una riga. Fa eccezione il blocco `workflow`: lì un commento `%%` resta visibile nella vista e nell'esportazione, perché Avvia esegue il blocco così come sta nel file, e la vista deve mostrare esattamente questo. Fa eccezione anche il frontmatter all'inizio del file: lì `%%` non è un marcatore, ma testo ordinario di un valore; resta visibile nella riga del frontmatter e nella barra Proprietà, e la «Ricerca nell'area» lo trova. Lo stesso vale per i campi di una scheda della [banca dati](database.md), perché stanno nel frontmatter. Le note private vanno quindi nel testo sotto il frontmatter. Anche la ricerca e le valutazioni ignorano un commento, compresa la «Ricerca nell'area»; «Sostituisci nell'area» modifica solo il testo che la ricerca ha mostrato, e un commento all'interno di una corrispondenza resta al suo posto: tag, link, titoli e attività al suo interno non contano, un promemoria al suo interno non scatta, e le query di attività, i backlink e le notifiche non ne mostrano il testo. Tutto ciò che descrive questa sezione vale in ogni modalità di lavoro, anche con l'estensione «Commenti» disattivata: il commento resta nascosto anche allora e non conta. L'estensione comanda solo gli aiuti nell'editor, cioè la colorazione discreta delle zone di commento (viste sorgente e live) e l'avviso del linter su un marcatore spaiato. Il commento Critic Markup visibile `{>>…<<}` della sezione precedente è indipendente da questo: serve alla concertazione e viene renderizzato, mentre il commento `%%` resta privato.

Nell'editor, il comando «Commento» del menu contestuale, sotto «Formato», racchiude la selezione in una coppia di marcatori, in ogni modalità di lavoro; richiamandolo di nuovo il commento viene sciolto, e così anche con «Rimuovi formattazione», se è selezionato esattamente quel commento o tutto il suo contenuto. Nel codice, nel frontmatter e in un punto che si trova già in un commento, il comando non inserisce nulla.

```markdown
Testo visibile %%commento privato%% e la frase continua.

%%
Commento su più righe: tutto fino al
marcatore di chiusura resta privato.
%%
```

Questa riga dimostra il comportamento dal vivo; tra «qui» e «là» c'è un commento: qui %%invisibile ai lettori%% là.

## Span e attributi di intestazione

Span in linea con attributi: `[testo]{.classe #id}`; sono ammessi solo `id` e `class`. Le intestazioni ricevono un'ancora propria con `{#mio-id}`, che prevale sull'ancora automatica (utile per collegamenti stabili quando i titoli cambiano, vedi [Collegamenti](linking.md)).

```markdown
Una [sezione marcata]{#span-demo} nel testo corrente.

### Titolo con ID fisso {#id-fisso}
```

Una [sezione marcata]{#span-demo} nel testo corrente.

### Titolo con ID fisso {#id-fisso}

## Abbreviazioni

Riga di definizione `*[sigla]: testo esteso`; ogni occorrenza della sigla riceve una sottolineatura punteggiata con il testo esteso come tooltip (passare il mouse sulla sigla).

```markdown
*[HTML]: Hyper Text Markup Language

L'app genera HTML durante il rendering.
```

*[HTML]: Hyper Text Markup Language

L'app genera HTML durante il rendering.

## Calcoli in linea

Espressioni di calcolo tra `{=` e `=}` in qualsiasi punto del testo corrente: la vista renderizzata, la modalità live e le esportazioni mostrano il **risultato**, il sorgente conserva l'espressione; l'espressione grezza appare come tooltip (passare il mouse sul risultato). In modalità live, la riga del cursore mostra l'espressione grezza per la modifica; un clic sul risultato vi colloca il cursore. Il calcolo usa il linguaggio di espressioni della [Query Perspective](frontmatter-query.md): numeri, parentesi, stringhe, valori di data e durata nonché il catalogo di funzioni. Gli accessi ai campi (ad es. `file.name`) non sono disponibili nei calcoli in linea.

```markdown
Somma {= 2+3*4 =}, Data {= date(2026-01-01) + dur(30d) =}, Testo {= upper('abc') =}
```

Somma {= 2+3*4 =}, Data {= date(2026-01-01) + dur(30d) =}, Testo {= upper('abc') =}

Regole e particolarità:

- **Operatori**: `+`, `-`, `*`, `/` con la precedenza consueta e parentesi; i confronti `=`, `!=`, `<`, `<=`, `>`, `>=` nonché `AND`, `OR`, `NOT` danno `true`/`false`. Tra numeri, il meno richiede uno spazio (`4 - 1`, non `4-1` — quest'ultimo viene letto dal linguaggio di espressioni come un nome di campo).
- **Data e durata**: `date(...)` e `dur(...)` come nel linguaggio della query; data ± durata dà una data, data − data una durata.
- **Funzioni**: il catalogo di funzioni del linguaggio della query (`number`, `string`, `lower`, `upper`, `length`, `startswith`, `endswith`, `contains`, `icontains`, `default`, `choice`, `dateformat`, `days`, `numberformat`, `currencyformat`, `sum`, `min`, `max`, `average`, `count`, `bold`) insieme alle funzioni matematiche di base `exp`, `ln`, `log10`, `pow`, `sqrt`, `round`, `abs`, `floor`, `ceil` e `mod` e alle costanti `pi()`, `e()`, `phi()` e `sqrt2()`, che calcolano in ogni modalità di lavoro, per esempio {= round(pi() * 2, 2) =}. `bold` mostra qui il valore senza evidenziazione. Le funzioni che richiedono un riferimento a un file, come `infolder`, qui non hanno effetto: non c'è alcun documento a cui riferirsi. Le formule della [libreria di formule](formula-library.md), per esempio `humidity.dewpoint(20, 50)`, calcolano anche qui, finché l'estensione «Libreria di formule» è attiva.
- **Errore**: un'espressione non valutabile mostra un discreto ⚠︎ con l'avviso di errore nel tooltip; il sorgente resta invariato. Per una formula della libreria di formule il tooltip indica il messaggio della formula, per esempio l'intervallo di validità di un dato, e «Libreria di formule disattivata» quando l'estensione è disattivata.
- **Escape**: `\{=` produce un `{=` letterale nel testo corrente.

```markdown
Confronto {= 10/4 >= 2 =}, Condizione {= choice(1 = 2, 'sì', 'no') =}, Errore {= 2+ =}
```

Confronto {= 10/4 >= 2 =}, Condizione {= choice(1 = 2, 'sì', 'no') =}, Errore {= 2+ =}
