# Perspective Datatable

La Perspective Datatable è una **tabella dati tipizzata con funzioni di calcolo**: le colonne hanno tipi di valore fissi, le celle accettano solo valori conformi al tipo, le righe di aggregati calcolano in tempo reale e le colonne calcolate valutano espressioni per riga. La modifica avviene direttamente nella griglia renderizzata; tutti i dati restano come testo semplice nel documento.

Delimitazione: la [Perspective Table](perspective-table.md) punta a contenuti testuali ricchi (celle di blocco multiriga, span, evidenziazione di stato). La Datatable punta a **dati strutturati e calcolabili**: piccoli insiemi come spese, registrazione dei tempi o inventari. La tabella dati fa parte delle [estensioni interne](extensions.md) e può essere disattivata lì; disattivato, il blocco resta un normale blocco di codice.

I valori di una tabella dati si possono mostrare come grafico a linee, a barre, a torta o ad anello; la pagina [Grafici di tabelle](charts.md) descrive come.

## Struttura del blocco

Un blocco di codice con il tag di lingua `perspective-datatable` contiene direttive di intestazione e righe di dati:

````markdown
```perspective-datatable
columns: Nome:text, Data:date, Importo:number(2), Fatto:boolean
aggregate: Importo:sum+avg, Fatto:count
| Anna | 2026-07-08 | 12.50 | x |
| Bert | 2026-06-30 | -3 |  |
```
````

Renderizzata, la griglia appare con riga di intestazione, simboli di tipo e riga di aggregati:

```perspective-datatable
columns: Nome:text, Data:date, Importo:number(2), Fatto:boolean
aggregate: Importo:sum+avg, Fatto:count
| Anna | 2026-07-08 | 12.50 | x |
| Bert | 2026-06-30 | -3 |  |
```

- **`table:`** (facoltativa) dà un nome alla tabella, per esempio `table: Vendite`; con esso un [grafico](charts.md) indica la tabella, e collegamenti, incorporamenti e [proprietà del blocco](block-properties.md) la raggiungono.
- **`columns:`** (obbligatoria) dichiara le colonne come `Nome:tipo`, separate da virgole. I nomi di colonna possono contenere spazi.
- **`aggregate:`** (facoltativa) assegna funzioni di aggregato alle colonne; più funzioni per colonna si combinano con `+`.
- **`types:`** (facoltativo) commuta l'indicazione di tipo sotto le intestazioni: `shown` o `hidden`. Senza questa riga compare.
- **Le righe di dati** usano la notazione a barre (`| … | … |`), una riga per record. Un `|` nel testo si scrive `\|`.


### Un'intestazione propria per colonna

L'identificatore della colonna funge anche da intestazione. Deve restare breve e senza separatori, perché aggregati e colonne calcolate lo usano come nome. Per un'intestazione leggibile, va scritta tra virgolette doppie dopo l'identificatore:

```
columns: Importo:number(2), Totale "Totale (lordo, in €)":number(2) = Importo * 2
```

Il testo di visualizzazione può portare qualsiasi carattere, compresi spazi, virgole, due punti e segni di uguale; una virgoletta al suo interno si scrive due volte. La colonna resta indirizzata solo tramite il suo identificatore, che rimane accessibile come suggerimento sull'intestazione.

### Il nome della tabella

La riga `table:` sta tra le direttive di intestazione prima delle righe di dati e al massimo una volta nel blocco; modificando nella griglia resta la prima riga. Per il nome valgono le regole delle [ancore di blocco](linking.md): lettere (anche accentate e ß), cifre, trattino e trattino basso, niente spazi, niente punti; maiuscole e minuscole contano. `[[Documento#^Vendite]]` salta alla tabella, `![[Documento#^Vendite]]` la incorpora. Se due blocchi del documento portano lo stesso nome, conta la prima occorrenza; la tabella non lo segnala come errore, e il pannello [Proprietà del blocco](block-properties.md) indica il nome assegnato più volte. Se la tabella dati è disattivata, la riga resta come testo nel blocco di codice, e il nome rimane una destinazione di salto.

## Tipi di colonna e formati

| Tipo | Forma di memorizzazione | Esempio |
|---|---|---|
| `text` | testo libero | `Anna` |
| `number` | decimale con punto | `12.5`, `-3` |
| `date` | `AAAA-MM-GG` | `2026-07-08` |
| `time` | `HH:MM` | `09:30` |
| `boolean` | `x` (vero) o vuoto (falso) | `x` |

`number` conosce un formato di visualizzazione facoltativo: `Importo:number(2)` mostra due decimali. Visualizzazione e forma di memorizzazione restano volutamente leggibili allo stesso modo (nessuna riformattazione regionale); le celle vuote sono valide per tutti i tipi. Un valore non conforme al tipo di colonna viene contrassegnato come **cella di errore**: il testo viene conservato, un suggerimento spiega il formato atteso e il valore non entra negli aggregati.

## Collegamenti e tag nelle celle di testo

In una colonna di tipo `text`, collegamenti e tag funzionano come nel resto del documento:

````markdown
```perspective-datatable
columns: Voce:text, Importo:number(2)
| Affitto per [[Appartamento]] #fisso | 850 |
| Biglietto del treno, vedi [[Viaggio 2026\|Piano di viaggio]] | 120 |
| Quota del corso, [Iscrizione](https://example.org) | 60 |
```
````

- **Cosa funziona**: `[[Destinazione]]`, `[[Destinazione#Ancora]]` e il collegamento con alias, che nella cella si scrive `[[Destinazione\|Alias]]`, perché ogni `|` in una cella si scrive `\|`; inoltre il collegamento Markdown `[Testo](Destinazione)`, anche con un indirizzo web, e `#tag`. Un incorporamento `![[Destinazione]]` compare come collegamento, non come contenuto incorporato.
- **Visualizzazione e clic**: nella vista di lettura, nella vista divisa e in modalità live compaiono come collegamento o come tag. Un clic su un collegamento apre la sua destinazione, un clic su un tag filtra la barra laterale dei tag come nel testo.
- **Rete dei collegamenti**: la destinazione elenca il documento tra i suoi **Backlink**, e i **Collegamenti in uscita** e la [Vista grafo](graph.md) mostrano il legame. Se la destinazione viene rinominata o spostata, il collegamento nella cella la segue; alias e tabella restano intatti.
- **I tag contano**: un tag di una cella conta nella barra laterale dei tag, nell'ordine dei suggerimenti e nelle query, e la [rinomina di un tag](linking.md) comprende anche le celle.
- **Cosa resta testo**: grassetto, corsivo, formule e altra marcatura compaiono così come sono scritti, perché una cella di testo porta valori e non prosa. Tra apici inversi anche `[[…]]` resta letterale e non è un collegamento. Le colonne numero, data, ora e booleano, le colonne calcolate e le righe di intestazione del blocco non formano collegamenti; ordinamento, filtro e aggregati lavorano sul testo scritto.
- **Disattivata**: se la tabella dati è disattivata, il blocco compare come blocco di codice senza collegamenti cliccabili; i backlink e l'aggiornamento alla rinomina restano comunque. Se i wiki link o i tag sono disattivati, il testo della cella resta testo semplice.

## Aggregati

Funzioni disponibili per tipo di colonna:

| Funzione | Significato | Consentita su |
|---|---|---|
| `sum` | somma | `number` |
| `avg` | media (arrotondata al formato della colonna) | `number` |
| `min` / `max` | valore minimo/massimo | `number`, `date`, `time` |
| `count` | numero di celle non vuote (una cella di testo vuota non conta; per `boolean`: numero di quelle vere) | tutti i tipi |

Le celle vuote o in errore sono escluse. La riga di aggregati appare sotto i dati e ricalcola a ogni modifica; con vista filtrata calcola sulle righe visibili.

## Colonne calcolate

Una colonna con `= espressione` dopo il tipo calcola il proprio valore per riga a partire da altre colonne:

```perspective-datatable
columns: Articolo:text, Prezzo:number(2), Qta:number, Totale:number(2) = Prezzo * Qta
aggregate: Totale:sum
| Penna | 1.20 | 10 |
| Blocco | 3.50 | 4 |
```

- Il linguaggio delle espressioni è lo stesso della [Query Perspective](frontmatter-query.md): aritmetica, confronti, `choice(…)`, `default(…)`, funzioni di testo e altro. Ne fa parte `count(x)`; in una formula conta i valori del campo indicato nella sola riga in questione e non è la funzione di aggregazione `count` della riga degli aggregati, che conta su tutte le righe; una cella di testo vuota non conta in nessuna delle due.
- Le funzioni disponibili comprendono anche le funzioni matematiche di base come `round`, `pow` e `sqrt`, le costanti come `pi()` e le formule della [libreria di formule](formula-library.md), per esempio `IMC:number(1) = health.bmi(Massa, Statura)`. Con l'estensione «Libreria di formule» disattivata, ogni cella di una colonna con una tale formula mostra un trattino «—» con l'avviso «Libreria di formule disattivata» al passaggio del mouse; un dato fuori dall'intervallo di validità di una formula mostra il trattino con il messaggio della formula nella sua cella. Nessuno dei due è un errore di struttura: le altre colonne continuano a calcolare e la tabella resta modificabile.
- I nomi di colonna nell'espressione si riferiscono ai valori della riga corrispondente; anche altre colonne calcolate sono utilizzabili in qualsiasi ordine di dichiarazione (la valutazione risolve le dipendenze). I riferimenti circolari vengono segnalati come errori di struttura.
- Il risultato deve corrispondere al tipo di colonna dichiarato, altrimenti la cella mostra un errore.
- I valori calcolati **non vengono mai salvati nel sorgente**: sono sempre ricalcolati e quindi non hanno una cella di dati nelle righe a barre. Gli aggregati sulle colonne calcolate calcolano sui valori calcolati.

## Modificare nella griglia

Nella **vista divisa** e in **modalità live** la griglia è modificabile direttamente finché **Visualizza › Modifica** è attivo; quando è disattivato, lì la griglia si può solo consultare, ordinare e filtrare, come nella vista di lettura. La vista di lettura e le pagine del manuale la mostrano in sola lettura. Ogni conferma riscrive il blocco di codice nel sorgente: il documento risulta non salvato come di consueto e annulla/ripristina funzionano normalmente.

- **Modificare una cella**: un clic sulla cella (o `Invio`/`F2` con la cella a fuoco) apre un campo di immissione adeguato al tipo. `Invio` o la perdita del fuoco conferma, `Esc` annulla, `Tab`/`Maiusc+Tab` conferma e passa alla cella successiva o precedente.
- **Collegamenti nella cella**: un clic su un collegamento o un tag in una cella di testo lo segue e non apre la cella. Un clic nella parte libera della cella, `Invio` o `F2` la aprono con il testo scritto. Se il collegamento stesso ha il fuoco della tastiera, `Invio` lo segue e `F2` apre la cella.
- **Suggerimenti**: in una cella di testo compare dopo `[[` e `#` lo stesso [elenco dei suggerimenti](linking.md) del testo corrente, anche in una cella vuota; `Ctrl+Spazio` lo apre in modo esplicito. Finché è aperto, le frecce scelgono, `Invio` accetta il suggerimento nel campo ed `Esc` chiude solo l'elenco; un secondo `Invio` conferma la cella. `Tab` non accetta alcun suggerimento: chiude l'elenco, conferma la cella e passa alla successiva. Nelle celle numero, data e ora non compare alcun elenco, e nella cella non propone marcatori di attività.
- **Vincolo di tipo**: un valore non conforme al tipo di colonna viene rifiutato (avviso nella barra di stato); la cella resta aperta per la correzione.
- **Boolean**: un clic sulla cella (o la barra spaziatrice) commuta direttamente il valore.
- **Righe**: il pulsante sotto la tabella aggiunge una riga alla fine dei dati; il simbolo × a inizio riga la elimina.
- Le celle delle colonne calcolate non sono modificabili; le immissioni nelle loro colonne di origine le aggiornano immediatamente.
- Una tabella con errori di struttura (vedi sotto) non è modificabile nella griglia finché l'errore non viene corretto nel sorgente. Lo stesso vale per una tabella con un commento privato fuori da una cella, ad esempio in una riga a sé nel blocco o alla fine della riga `columns:` ([Costrutti in linea](inline.md), sezione «Commenti»); viene visualizzata normalmente, ma è modificabile solo nel sorgente. La barra di stato indica il motivo: con un errore di struttura dopo un clic in una cella, con un commento privato dopo un clic in una cella, `Invio` o `F2` su una cella, oppure un clic sui pulsanti delle righe.
- Una tabella in una citazione, in un callout (`> [!note]`), in un elemento dell'elenco o in una lista di definizioni non è modificabile nella griglia: una modifica viene rifiutata con il messaggio «Tabella dati non trovata in modo univoco nel sorgente, modifica annullata». Una tabella simile si modifica nel sorgente. In un blocco contenitore (`::: note`, anche come riquadro neutro) e in un blocco multicolonna resta modificabile.

## Ordinare e filtrare (vista)

Ordinamento e filtro agiscono **solo sulla vista**: il sorgente resta invariato, nulla viene salvato né esportato; alla riapertura del file la vista è neutra.

- **Ordinare**: un clic sull'intestazione di colonna ordina in modo conforme al tipo in ordine crescente, un secondo clic decrescente, un terzo rimuove l'ordinamento. I valori mancanti finiscono in fondo.
- **Filtrare**: il commutatore sul bordo destro della tabella mostra la riga dei filtri: le colonne di testo filtrano per ricerca di contenuto, le colonne booleane con un commutatore a tre stati (tutti/sì/no). Una nota mostra «n di m righe»; la riga di aggregati calcola sulle righe visibili.
- La modifica resta possibile in vista ordinata o filtrata e raggiunge sempre la riga corretta del sorgente.

## Errori

- **Gli errori di struttura** (tipo sconosciuto, nomi di colonna duplicati, numero di celle divergente, espressioni non valide, un nome vuoto o non valido nella riga `table:`, una seconda riga `table:` nel blocco) appaiono come elenco sopra la griglia con il numero di riga nel blocco.
- **Gli errori di cella** (valore non conforme al tipo) contrassegnano solo la cella interessata; il testo viene conservato.

## Esportazione

L'esportazione portable e l'esportazione PDF producono la tabella come tabella statica nell'ordine del documento: con tutte le righe, i valori calcolati delle colonne calcolate e la riga di aggregati, senza interattività. I collegamenti e i tag delle celle di testo vi compaiono come i collegamenti e i tag del resto del documento. Se la tabella porta un nome, nell'esportazione portable la segue una riga `^Nome`, affinché i collegamenti nel documento esportato mantengano la loro destinazione.

Il comando **«Esporta tabella dati come CSV…»** nella palette dei comandi esporta la tabella dati in cui si trova il cursore come file CSV: una riga d'intestazione con gli identificatori di colonna, poi una riga per ogni riga della tabella con i valori così come stanno nel blocco. Mancano le colonne calcolate e la riga di aggregati; la conferma nella barra di stato nomina le colonne calcolate tralasciate. Una finestra di dialogo chiede il separatore e la casella «Protezione dalle formule», che antepone un apostrofo a ogni nome di colonna della riga d'intestazione, a ogni cella di una colonna di testo e a ogni valore non valido di un'altra colonna, se inizia con `=`, `+`, `-` o `@`, una tabulazione o un ritorno carrello; i numeri validi come `-5`, le date, gli orari e i valori logici restano invariati; come nome file la finestra di salvataggio propone il nome della tabella dalla riga `table:`, altrimenti il nome del documento. Viene esportato lo stato nell'editor, anche non salvato. Se il file CSV superasse i 5 MB, il comando segnala che la tabella dati è troppo grande per un file CSV e non scrive nulla. Se il cursore non si trova in una tabella dati, il comando lo segnala e non scrive nulla. Il comando appartiene alla tabella dati e funziona anche con la [banca dati](database.md) disattivata. Come il file arrivi in una tabella di banca dati lo descrive lì la sezione «Dalla tabella dati alla tabella di banca dati».

## Limiti

Con più di 1000 righe di dati la griglia mostra solo l'area di intestazione e gli aggregati con una nota; gli aggregati continuano a calcolare su tutte le righe. Gli insiemi di dati molto grandi appartengono a uno strumento dati dedicato.
