# Strumenti

Dodici aiutanti per il lavoro quotidiano sul testo: linter, correzione ortografica, ricerca, trova e sostituisci, editor di tabelle, stampa, esportazione PDF, esportazione HTML, palette dei comandi, inserimento di data e ora, orologio con sveglie, timer, cronometro e calendario mensile, riga del titolo. Gli accessi e le scorciatoie predefinite figurano nella [tabella delle funzionalità](functions.md).

## Linter Markdown

Il linter segnala con discrezione dieci difetti tipici nell'editor (viste Sorgente, Divisa e Live); passare il mouse su una segnalazione mostra la spiegazione. Gli esempi stanno in blocchi di codice perché questa pagina resti essa stessa senza segnalazioni.

| Regola | Violazione | Correzione |
|---|---|---|
| URL nudo | `Vedi https://example.org al riguardo.` | `Vedi [l'esempio](https://example.org) al riguardo.` |
| Testo del collegamento vuoto | `[](https://example.org)` | `[Esempio](https://example.org)` |
| Testo alternativo mancante | `![](immagine.png)` | `![Schizzo dell'architettura](immagine.png)` |
| Collegamento o incorporamento senza destinazione | `[[Nome-errato]]`, `![[manca.png]]`, `[Testo](manca.md)` | `[[Piano di progetto]]` (file esistente) |
| Ancora rotta | `[[Piano di progetto#Manca]]`, `[Testo](<Piano di progetto.md#manca>)` | `[[Piano di progetto#Milestone]]` (ancora esistente) |
| Il nome corrisponde a più file | `[[Verbale]]` (`Progetto-A/Verbale.md` e `Progetto-B/Verbale.md` nell'area) | `[[Progetto-A/Verbale]]` (percorso nel collegamento) |
| Nome di record ambiguo | `[[Personen#^Anna Muster]]` (due record con questa forma di visualizzazione) | `[[Personen#^r-00042]]` (identificatore del record inteso) |
| Un'ancora di blocco nasconde un record | `[[Personen#^Bert]]` (ancora di blocco `^Bert` nel file di tabella) | `[[Personen#^r-00002]]` (identificatore del record) |
| Tipo di callout sconosciuto | `> [!importante] Titolo` | `> [!warning] Titolo` (tipo dalla lista bianca) |
| Marcatore di commento spaiato | `Testo %% senza chiusura` | `Testo %%privato%% continua` oppure `\%%` per un `%%` letterale |

## Correzione ortografica

La correzione ortografica segnala le parole errate nell'editor (vista sorgente e vista live). È disattivata di fabbrica e si attiva in Impostazioni → Correzione ortografica.

Il controllo usa il correttore del sistema operativo. L'applicazione non porta con sé alcun dizionario proprio e non ne scarica nessuno; senza connessione di rete il controllo funziona allo stesso modo.

### Quale lingua viene controllata

Vale la lingua del sistema operativo, indipendentemente dalla lingua dell'interfaccia. Impostare l'interfaccia in italiano mentre il sistema operativo è in portoghese dà un controllo portoghese. Per questo un testo in una lingua diversa da quella del sistema operativo viene segnalato per intero; non è un difetto, ma la conseguenza di questa scelta. La lingua di controllo si cambia nelle impostazioni di lingua del sistema operativo.

Volutamente non esiste alcuna selezione della lingua all'interno dell'applicazione. Comporterebbe lo scaricamento di dizionari dalla rete, ed è proprio ciò che si vuole evitare.

### Correggere

Un clic destro su una parola segnalata apre il menu contestuale dell'editor con fino a cinque suggerimenti in cima. Un clic su un suggerimento sostituisce la parola. Sotto si trova «Aggiungi al dizionario»: la parola vale da quel momento come corretta in modo permanente, anche dopo un riavvio. Se sotto il puntatore non c'è alcuna parola segnalata, questa parte del menu non compare.

Le parole aggiunte in questo modo figurano in Impostazioni → Correzione ortografica e possono essere rimosse lì una per una.

Nella [versione portatile](portable-version.md) l'aggiunta e la rimozione non vengono offerte, perché entrambe scriverebbero nel dizionario del sistema operativo e quindi fuori dalla sua cartella dei dati; i suggerimenti e la sostituzione restano.

### Limite

La sintassi Markdown, i percorsi e il codice vengono controllati anch'essi, perché il correttore vede il testo parola per parola e non conosce la marcatura. È la ragione per cui il controllo è disattivato di fabbrica.

### Estensione

La correzione ortografica è un'estensione commutabile (Impostazioni → Estensioni). Nello stato disattivato spariscono le segnalazioni, i suggerimenti e l'area delle impostazioni; lo stato dell'interruttore resta conservato.

## Ricerca testuale

La ricerca (predefinito `Ctrl+F`) trova in tempo reale durante la digitazione; l'ambito di ricerca segue la vista (testo sorgente o anteprima). Due interruttori la estendono: `.*` per le espressioni regolari, `Aa` per maiuscole/minuscole. `F3` e `Maiusc+F3` saltano tra i risultati, nella barra di ricerca anche `Invio` / `Maiusc+Invio`. Il risultato raggiunto si trova poi all'incirca al centro dell'area visibile, nella misura in cui il contenuto può scorrere fin lì; questo vale in ogni vista e anche quando occorre prima aprire un file, una pagina del manuale o una sezione delle impostazioni. Se il risultato si trova in un callout compresso, nella vista «Renderizzato» o in una pagina del manuale, il callout si riapre quando lo si raggiunge e resta aperto.

Il punto interrogativo nella barra apre un riferimento rapido regex; i pattern più importanti:

| Pattern | Significato |
|---|---|
| `.` | qualsiasi carattere |
| `*` / `+` / `?` | 0+, 1+ oppure 0–1 ripetizioni |
| `^` / `$` | inizio / fine riga |
| `\d` / `\w` / `\s` | cifra / carattere di parola / spazio |
| `[abc]` / `[^abc]` | uno / nessuno dei caratteri |
| `a\|b` | a oppure b |

## Trova e sostituisci

In modalità modifica (predefinito `Ctrl+H`) si aggiunge una riga di sostituzione. Con l'interruttore regex attivo funzionano i riferimenti a posteriori nel testo di sostituzione: `$1`, `$2` per i gruppi catturati. «Sostituisci tutto» è una singola transazione, un solo `Ctrl+Z` annulla tutto insieme. In un'area aperta la stessa riga agisce su tutta l'area e non solo sul file aperto; vedi «In un'area».

```text
Trova:       (\d{2})\.(\d{2})\.(\d{4})
Sostituisci: $3-$2-$1
Effetto:     12.06.2026 → 2026-06-12
```

## Dove cerca la ricerca

L'ambito segue la scheda in cui la ricerca viene aperta; gli ambiti si escludono a vicenda. Se non è aperta alcuna scheda, decide l'area collegata:

| Scheda attiva | La ricerca copre |
|---|---|
| Singolo file | quel file, nel sorgente o nell'anteprima |
| File di un'area aperta | **tutti** i file Markdown dell'area |
| Pagina del manuale | **tutte** le pagine del manuale, anche quelle non aperte |
| Impostazioni | **tutte** le sezioni delle impostazioni, anche quelle mai visitate |
| Nessuna scheda aperta, area collegata | in **tutti** i file Markdown dell'area |

L'ambito in vigore è mostrato a sinistra nella barra di ricerca. Nella vista mappa mentale la ricerca percorre la mappa stessa, anche in un'area aperta; vedi [Vista mappa mentale](mindmap.md).

Oltre il singolo file, le corrispondenze compaiono nel pannello **Risultati della ricerca**, raggruppate per file, pagina o sezione e con un conteggio per gruppo. Un clic apre la destinazione ed evidenzia il punto, che si trova poi all'incirca al centro, come con un salto; `F3` supera il confine del gruppo. Se nella vista **Renderizzato** il punto non fa parte del testo visibile, ad esempio nella destinazione di un collegamento o nel frontmatter compresso, il clic mostra il punto più vicino e non evidenzia nulla. Nell'elenco i tasti freccia spostano la selezione e `Invio` salta alla corrispondenza selezionata. La selezione resta quando l'elenco si ricostruisce con la ricerca invariata; solo una nuova ricerca riparte dalla prima corrispondenza.

### In un'area

Il **file aperto viene per primo**, e con il suo stato non salvato: ciò che si trova nell'editor viene trovato, anche prima del salvataggio. Le sue corrispondenze restano evidenziate nel testo come sempre, l'elenco si aggiunge. Per gli altri file vale lo stato salvato su disco.

La ricerca copre i file Markdown dell'area. Gli altri file e i file di accompagnamento dell'applicazione restano fuori. Un **file di tabella della [banca dati](database.md)** entra nel testo completo senza il contenuto del suo blocco di record; il suo testo esplicativo resta consultabile. I suoi record compaiono invece come risultati propri: dopo i gruppi dei documenti, un gruppo per tabella con l'aggiunta «Record», ogni riga con la forma di visualizzazione del record, il campo e il suo valore con la corrispondenza evidenziata, per una tabella aperta anche dal suo stato non salvato. Un clic apre il record nella sua maschera. Con la riga di sostituzione aperta questi gruppi vengono omessi, perché la sostituzione non scrive nei record. I dettagli si trovano nella pagina «Banca dati», sezione «Reperibilità: ricerca e collegamenti»; chi apre il file di tabella e vi cerca dentro ne ritrova i record immutati. La ricerca nell'area non trova il testo dei **commenti privati** tra due marcatori `%%`, in qualsiasi modalità di lavoro, e la riga accanto a un risultato non lo mostra. Solo l'evidenziazione nel sorgente del file aperto lo segnala ancora, come la ricerca in un singolo file. Lo stesso vale per i valori di campo dei record di un file di tabella: un termine che si trova solo in un commento privato di un valore di campo non dà alcun risultato di record, e la riga del risultato non mostra testo del commento. Nel frontmatter di una scheda, invece, `%%` non è un commento privato ma testo del valore, e viene trovato.

Se **non è aperta alcuna scheda**, l'area vale comunque: cercare e sostituire raggiungono i suoi file senza che occorra prima aprire un documento. Due cose vengono meno, perché senza file aperto non esistono: l'elenco è ordinato in modo puramente alfabetico invece di anteporre un file, e nel testo non è evidenziato nulla.

**Qui la sostituzione agisce su tutta l'area.** Aprendo la riga di sostituzione (`Ctrl+H`), l'elenco dei risultati riceve una casella davanti a ogni corrispondenza e a ogni file; all'inizio è tutto selezionato. L'elenco è quindi anche l'anteprima: ciò che resta spuntato viene sostituito. «Sostituisci tutto» esegue il passaggio sulle posizioni selezionate, anche in file che non sono affatto aperti. Un rapporto indica poi i file modificati, quelli tralasciati con il loro motivo e quelli che sono cambiati dopo la ricerca. Ciò che la ricerca non trova, il passaggio non lo sostituisce nemmeno: il testo dei commenti privati resta invariato. Chi rinomina un termine in tutta l'area conserva quello vecchio nelle proprie note private.

**Ogni file modificato deposita il proprio stato precedente nella cronologia del documento, anche quando la cronologia è disattivata.** Non è un'opzione accanto al passaggio, ma parte della scrittura: se lo stato precedente non può essere messo al sicuro, il file non viene scritto. Il ritorno passa dalla vista della cronologia del file interessato; lì si trova la versione precedente al passaggio.

In modalità regex i riferimenti `$1`, `$2` agiscono come in un singolo file. Si scrive esclusivamente all'interno dell'area. Un file aperto in una scheda con modifiche non salvate viene sostituito in quella scheda e resta non salvato: un `Ctrl+Z` vi annulla l'intero passaggio. I documenti suddivisi restano fuori e compaiono nel rapporto.

In un'area molto grande la riga di stato del pannello segnala che ogni ricerca rilegge i file; la ricerca risponde allora più lentamente. Se la ricerca deve prima leggere l'area, per esempio alla prima ricerca, con molti file o su un'unità di rete può volerci un po'. Finché non è arrivato alcun risultato, la barra di ricerca e la riga di stato del pannello segnalano la lettura invece di «Nessun risultato»; i risultati compaiono poi da soli, senza digitare di nuovo.

### Nel manuale e nelle impostazioni

Cambiare sezione nelle impostazioni non salva nulla, una bozza iniziata si conserva. La sostituzione è disattivata qui perché entrambi sono in sola lettura. Con il sorgente Markdown di una pagina del manuale davanti, cioè la vista sorgente, la ricerca torna a quella singola pagina.

**Differenza con la palette dei comandi:** la palette trova **comandi** per nome e li esegue. Questa ricerca trova **testo**. Chi sa cosa vuole fare usa la palette; chi vuole sapere dove si trova qualcosa o come si chiama usa la ricerca.

**Differenza con la query Perspective:** filtra i file in base alle loro proprietà e li elenca nel documento. La ricerca trova testo corrente, indipendentemente da qualsiasi proprietà.
## Editor di tabelle

Nelle tabelle pipe, `Tab` salta alla cella successiva e `Maiusc+Tab` alla precedente. Alla fine dell'ultima riga, `Tab` o `Invio` creano una nuova riga di tabella con lo stesso numero di colonne; due `Invio` su una riga vuota escono dalla tabella. Vengono riconosciute anche le tabelle senza bordi (senza pipe esterni). Le operazioni di struttura (spostare, inserire ed eliminare righe e colonne, allineamento, trasposizione) sono offerte dal sottomenu **Tabella** nel [Menu contestuale dell'editor](context-menu.md).

## Tabelle da un foglio di calcolo

Un intervallo di celle copiato in un foglio di calcolo diventa una tabella pipe con `Ctrl+V`, e così anche con **Incolla** nel [menu contestuale dell'editor](context-menu.md). La prima riga dell'intervallo diventa la riga di intestazione, e la barra di stato segnala la conversione.

La conversione avviene quando gli appunti contengono la forma di tabella di un foglio di calcolo e l'intervallo ha almeno due righe e due colonne con lo stesso numero di celle in ogni riga. Un a capo all'interno di una cella diventa uno spazio, una barra verticale viene protetta come `\|` perché non divida la cella, e una cella vuota resta vuota. Se il cursore si trova a metà di una riga, la tabella va su righe proprie, con una riga vuota rispetto al testo prima e dopo; in una citazione o in un riquadro ogni riga della tabella riceve il prefisso della riga in cui si incolla. Nelle aree di codice sorgente, nel frontmatter, in una tabella esistente e con più cursori si incolla il testo semplice; un'immagine delle celle fornita dal foglio di calcolo non viene salvata come [allegato](attachments.md).

### Annullamento in due passi

Il primo `Ctrl+Z` dopo la conversione ripristina il testo semplice incollato, con tabulazioni tra le celle; il secondo rimuove anche questo.

### Incolla come testo semplice

`Ctrl+Maiusc+V` e il comando **Incolla come testo semplice** del menu contestuale dell'editor e della palette dei comandi inseriscono sempre gli appunti senza modifiche, senza tabella, link o allegato.

### Incolla come tabella

Il comando **Incolla come tabella** del menu contestuale dell'editor e della palette dei comandi converte anche un testo che non proviene da un foglio di calcolo: celle separate da tabulazioni o punti e virgola, un record per riga. Come separatore vale il più frequente dei due. Anche qui servono almeno due righe e due colonne con lo stesso numero di celle; inoltre nessuna riga può iniziare con il separatore, perché il codice sorgente rientrato resti testo. Se gli appunti non soddisfano queste condizioni, la barra di stato lo segnala e non viene incollato nulla. L'annullamento funziona in due passi, come sopra.

```text
Articolo;Quantità;Prezzo
Caffè;2;8,00
Tè;1;3,50
```

### Estensione

La conversione appartiene all'estensione commutabile «Strumenti tabella» (Impostazioni → Estensioni). Una volta disattivata, `Ctrl+V` incolla un intervallo di celle copiato come testo semplice, e **Incolla come tabella** manca nel menu contestuale e nella palette dei comandi; **Incolla come testo semplice** resta disponibile.

## Stampa

«File → Altre funzioni file → Stampa…» (predefinito `Ctrl+P`) stampa il contenuto della scheda attiva direttamente su una stampante, senza il giro attraverso un file PDF da aprire poi in un secondo programma. Si apre la finestra di stampa del sistema operativo: stampante, intervallo di pagine, numero di copie, fronte-retro e tutto il resto si scelgono lì, nell’interfaccia che conoscete da ogni altro programma. Formato pagina, orientamento e margini sono precompilati dalla sezione «Esportazione» delle impostazioni.

La stampa segue la vista attiva, esattamente come l’esportazione PDF qui sotto: la vista codice sorgente stampa il Markdown grezzo con evidenziazione della sintassi; Renderizzata, Divisa e Live stampano il documento formattato. La stampa è sempre chiara, anche se l’applicazione gira con il tema scuro; per questo i diagrammi Mermaid e i [grafici di tabelle](charts.md) vengono ridisegnati in chiaro. La scheda delle impostazioni non si stampa, quelle del manuale sì. Se annullate la finestra di sistema, non accade nulla.

## Esportazione PDF

«File → Altre funzioni file → Esporta → Esporta come PDF…» (predefinito `Ctrl+Maiusc+P`) stampa il contenuto della scheda attiva in un file PDF. L'esportazione segue la vista attiva: la vista codice sorgente stampa il Markdown grezzo con evidenziazione della sintassi, inclusi i numeri di riga se attivi nella scheda; le modalità renderizzata, divisa e live stampano il documento formattato (divisa e live passano internamente alla vista renderizzata per la stampa e poi ripristinano la vista). Il PDF è sempre chiaro, anche se l'applicazione usa il tema scuro; i diagrammi Mermaid vengono ridisegnati con colori chiari e restano grafica vettoriale, e anche i grafici di tabelle vengono disegnati in chiaro. Formule, evidenziazione del codice, callout e tabelle perspective appaiono come nell'anteprima. I commenti privati non compaiono nel PDF, nemmeno esportando dalla vista codice sorgente: il loro testo viene omesso ma le righe restano al loro posto, così nessun numero di riga si sposta; la stampa si comporta allo stesso modo. Questo vale anche con l'estensione «Commenti» disattivata.

Formato pagina, orientamento e margini si impostano nella sezione «Esportazione» delle impostazioni (File → Impostazioni…); il valore predefinito è A4 verticale con margini normali. Quando il contenuto scorre su più pagine, blocchi di codice, tabelle, diagrammi, formule e callout restano insieme per quanto possibile; i titoli non rimangono soli a fine pagina.

Le diapositive di una presentazione si esportano con un comando proprio, una diapositiva per pagina; altri due comandi propri le esportano come file PowerPoint e come immagini; vedi [Presentazione](presentation.md).

## Esportazione HTML

«File → Altre funzioni file → Esporta → Esporta come HTML…» salva il contenuto della scheda attiva in un unico file HTML che qualsiasi browser apre — senza l'applicazione, senza altri file accanto e senza connessione di rete. Non è assegnata alcuna scorciatoia predefinita; potete assegnarne una nelle impostazioni, e anche la palette dei comandi trova il comando. Per un documento salvato, la finestra di salvataggio propone il suo nome con l'estensione `.html` nella stessa cartella. Se annullate la finestra, non viene creato alcun file. La scheda delle impostazioni non si esporta, quelle del manuale sì.

L'esportazione segue la vista attiva, come l'esportazione PDF: la vista codice sorgente dà il Markdown grezzo con evidenziazione della sintassi; le modalità renderizzata, divisa e live danno il documento formattato. Il file è sempre chiaro, anche se l'applicazione usa il tema scuro. Immagini, diagrammi Mermaid, [grafici di tabelle](charts.md) e formule sono incorporati nel file; formule, evidenziazione del codice, callout e tabelle perspective appaiono come nell'anteprima.

Il file mostra lo stato visualizzato al momento dell'esportazione e non contiene codice di programma. Gli elementi di comando come i pulsanti di copia, le maniglie di ordinamento, le barre dei filtri e le righe di inserimento vengono omessi; le caselle delle attività restano visibili con il loro segno di spunta, ma non si possono attivare o disattivare. I punti di salto all'interno del documento, i link web e gli indirizzi e-mail restano cliccabili. Un collegamento a un altro documento, a un allegato o a un tag non ha destinazione nel singolo file: resta come testo sottolineato a puntini che, al passaggio del mouse, indica la sua destinazione originale. Un'immagine che non si può incorporare — ad esempio perché il suo file si trova fuori dall'area — compare nel file come il suo testo alternativo in una cornice tratteggiata.

Dopo l'esportazione, la barra di stato indica «Esportato come HTML». Se qualcosa è stato omesso, il messaggio indica il numero di collegamenti senza destinazione, di immagini non incorporate e di diagrammi non disegnati.

Le diapositive di una presentazione si esportano con un comando proprio, come cartella con una pagina per diapositiva; vedi [Presentazione](presentation.md).

## Palette dei comandi

«Visualizza → Palette dei comandi» (predefinito `Ctrl+K`) apre una finestra a comparsa filtrabile con tutti i comandi dell'applicazione. Digitando si filtra l'elenco per sottostringa sui nomi dei comandi; i tasti freccia spostano la selezione, `Invio` o un clic esegue il comando e chiude la finestra, `Esc` annulla. A destra di ogni comando figura la scorciatoia da tastiera attualmente attiva, comprese le proprie riassegnazioni dalla sezione delle impostazioni «Scorciatoie da tastiera». I comandi non disponibili nel contesto attuale (per esempio i comandi d'area senza un'area aperta) appaiono attenuati e non possono essere eseguiti.

La palette è l'accesso fugace da tastiera al registro dei comandi; per accessi propri permanenti — pulsanti della barra di stato, voci del menu contestuale e macro — vedere la pagina [Posizionamento dei comandi](command-placement.md).

## Apri file per nome

«File → Apri file per nome…» (predefinito `Ctrl+T`) apre la stessa finestra della palette dei comandi, ma con i file al posto dei comandi. Digitando si filtra l'elenco per sottostringa sui nomi; i tasti freccia spostano la selezione, `Invio` o un clic apre il file nel riquadro attivo e chiude la finestra, `Esc` annulla. A destra di ogni nome compare la sua provenienza: per un file la sua cartella, per un nome secondario il file a cui rimanda.

La ricerca considera i nomi dei file **e** i nomi secondari del frontmatter, mai il contenuto: a questo serve la ricerca a testo pieno. Senza digitazione compare in cima il file modificato più di recente; appena si digita qualcosa, precedono i nomi che iniziano con essa e la data di modifica ordina i restanti. Lo spazio di ricerca è lo stesso del completamento dei collegamenti interni: l'area aperta e, in sua assenza, le vicinanze del file attivo. Se due cartelle contengono un file con lo stesso nome, una scelta chiede quale si intende.

## Inserimento di data e ora

Una finestra a comparsa di calendario inserisce una data e un'ora alla posizione del cursore, anche nel campo nota. Tre comandi la aprono: predefinito `Ctrl+Alt+T` per data e ora, predefinito `Ctrl+Alt+D` per la sola data, predefinito `Ctrl+Alt+U` per la sola ora. I formati inseriti sono `2026-07-10`, `14:30` oppure combinato `2026-07-10 14:30`.

### Usare la finestra

A sinistra c'è un calendario mensile con una colonna delle settimane e il lunedì come inizio settimana; le frecce sfogliano i mesi, `Oggi` salta al giorno corrente. A destra, l'ora si presenta come quattro cifre regolabili singolarmente (decine e unità delle ore, decine e unità dei minuti) con i due punti in mezzo; `Adesso` imposta l'ora attuale. Data e ora si attivano singolarmente, con almeno una parte che resta attiva.

La tastiera guida il calendario: le frecce spostano di un giorno (sinistra, destra) o di una settimana (su, giù), `Pag su` e `Pag giù` di un mese, `Invio` conferma, `Esc` annulla. Anche un clic fuori dalla finestra annulla.

Nell'ora, un clic seleziona una delle quattro cifre: i pulsanti freccia ▲/▼ e i tasti freccia su/giù regolano la cifra attiva con ciclo continuo, sinistra/destra cambiano cifra, e i tasti numerici la impostano direttamente e passano alla successiva. Le ore non valide non si possono così proprio inserire.

### Trigger di scrittura

Due punti e virgola `;;` nell'editor aprono il selettore combinato in quel punto. La conferma sostituisce i due caratteri con il valore scelto, `Esc` li lascia al loro posto. In codice, formule e frontmatter la sequenza non attiva nulla; nelle celle di una tabella Perspective invece funziona, perché lì la sequenza è contenuto e non codice.

### Valori cliccabili nell'editor

Nell'editor, in modalità sorgente come in modalità live, l'applicazione riconosce i valori nei tre formati e li sottolinea con un discreto punteggiato. Un clic apre il selettore precompilato con il valore, gli interruttori secondo la sua forma; la conferma lo sostituisce sul posto. Non sono cliccabili i valori

- in codice, formule e frontmatter,
- nelle destinazioni di wiki link,
- dietro i marcatori di data delle [liste di attività](tasks.md), che vi compaiono come badge.

Sulla riga in cui si trova il cursore vale una particolarità: lì il clic semplice continua a posizionare il cursore — anche in mezzo al valore — e il selettore si apre con **Ctrl-clic**. Finché il tasto non è premuto, il valore resta senza sottolineatura; tenendo premuto Ctrl questa compare e segnala che il clic aprirà ora il selettore. Nelle viste in sola lettura non ci sono valori cliccabili.

Il riconoscimento cattura di proposito anche i valori digitati a mano: ogni data e ogni ora in questi formati diventa così modificabile.

### Estensione

Questa funzionalità appartiene all'estensione commutabile «Inserimento di data e ora» (Impostazioni → Estensioni). Una volta disattivata, i comandi, il trigger di scrittura e la decorazione al clic scompaiono; i valori restano testo normale. I formati corrispondono ai marcatori di data delle liste di attività, cosicché entrambe le funzionalità condividono la stessa notazione.

## Orologio, sveglie, timer, cronometro e calendario

Un pannello laterale mostra l'ora come orologio analogico, come indicazione digitale e con una riga di data; dimensione, tipo di quadrante, lancetta dei secondi, formato orario e di data nonché la settimana di calendario si scelgono nelle impostazioni. Una barra in alto nel pannello passa tra cinque viste: orologio, sveglia, timer, cronometro e calendario. La scelta vale per colonna della barra laterale e sopravvive a un riavvio.

### Dimensione

Tre livelli dimensionano quadrante e testo insieme, così che il pannello risulti un'unica immagine. L'impostazione si trova nel blocco «Visualizzazione» delle impostazioni e vale anche quando il quadrante è disattivato e funziona solo l'indicazione digitale. Ora, riga di data e settimana di calendario crescono insieme e mantengono le proporzioni.

Il livello piccolo è pensato per colonne strette, quello grande per una colonna allargata. Se una riga non entra nella colonna non viene spezzata su due righe ma tagliata a sinistra e a destra; il centro resta leggibile. Per vederla per intero, allargare la colonna o scegliere un livello più piccolo.

### Sveglie

La modalità sveglia accoglie un numero qualsiasi di sveglie. Alla creazione si scelgono l'ora, un nome e lo schema di ripetizione: una volta, ogni giorno o in giorni scelti della settimana. L'ora passa da un controllo a cifre, quindi un inserimento non valido è impossibile. Ogni sveglia si attiva singolarmente senza eliminarla; una sveglia singola si disattiva dopo aver suonato.

Una sveglia scaduta mostra un avviso che si può confermare o posticipare di una durata configurabile (Impostazioni → Orologio). Se nessuna finestra dell'applicazione è in primo piano si aggiunge una notifica di sistema; un clic porta l'applicazione in primo piano.

### Timer e cronometro

La modalità timer elenca i timer con tempo restante e barra di avanzamento. Tre pulsanti avviano subito durate consuete, le durate proprie passano da un controllo per ore, minuti e secondi. Avvio, pausa e azzeramento agiscono per timer. Il tempo restante si calcola da marche temporali anziché con un conto alla rovescia: un timer prosegue quindi correttamente anche se la finestra era in secondo piano o l'applicazione è stata chiusa nel frattempo. Un timer scaduto mostra un avviso e si può confermare o riavviare.

Il cronometro conta in avanti, con centesimi. Oltre ad avvio, pausa e azzeramento registra i tempi sul giro; il giro più recente è in alto.

### Avvisi in tutte le finestre

Una sveglia scaduta e un timer scaduto mostrano il loro avviso in ogni finestra aperta dell'applicazione, anche nelle finestre di un'altra area, nelle finestre senza area e nelle finestre di libro e di libreria. Entrambi appartengono all'intera applicazione e a nessuna area, quindi i loro avvisi non indicano una provenienza. L'avviso si gestisce in una finestra qualsiasi, e la gestione ha effetto una sola volta: l'avviso scompare poi da tutte le finestre, e una seconda azione quasi contemporanea in un'altra finestra resta senza effetto. Se scadono insieme più sveglie o timer, ogni finestra li raccoglie in un unico dialogo. Una finestra aperta più tardi mostra anch'essa un avviso non ancora gestito.

La notifica di sistema compare solo quando nessuna finestra dell'applicazione è in primo piano, e una sola volta per avviso, anche con più finestre aperte. A mostrarla è il sistema operativo; senza il suo servizio di notifiche resta solo l'avviso dentro l'applicazione.

### Calendario mensile

La modalità calendario mostra un mese come griglia: i giorni della settimana nell'intestazione, lunedì per primo, il giorno corrente evidenziato e i giorni dei mesi vicini attenuati. La colonna delle settimane a sinistra si disattiva e si riattiva nelle impostazioni, alla voce «Calendario».

La navigazione si trova sopra la tabella. Le frecce singole sfogliano un mese, quelle doppie un anno; «Oggi» riporta al mese corrente. Un clic sulla denominazione del mese apre l'immissione dell'anno: quattro posizioni di cifre che si regolano con i tasti freccia, si cambiano con sinistra e destra e si impostano direttamente digitando una cifra. Un anno non valido non è immettibile, e il tasto Invio o il segno di spunta lo applica.

I giorni sono di sola visualizzazione. Il calendario serve per la consultazione, per esempio per sapere in che giorno della settimana cade una data lontana; non porta ai diari né agli appuntamenti. Per questo c'è il pannello Calendario dei diari.

### Limite

Sveglie e timer suonano solo con l'applicazione in funzione. Ad applicazione chiusa non c'è avviso e un orario di sveglia trascorso nel frattempo non viene recuperato all'avvio successivo. Un timer in corso invece prosegue correttamente e suona non appena il tempo restante è esaurito.

### Estensione

L'orologio appartiene all'estensione attivabile «Orologio» (Impostazioni → Estensioni). Se disattivata, spariscono pannello, pulsante della barra di stato, voce di menu e area delle impostazioni; non vengono sorvegliati nemmeno sveglie e timer.

## Riga del titolo

Sopra il documento il nome del file senza estensione compare come una riga del titolo compatta, con l'aspetto di un'intestazione — senza numero di riga, fissa allo scorrimento e in tutte e quattro le viste (nella vista divisa una sola volta, sopra la colonna del testo sorgente). Le sottopagine mostrano il loro nome logico completo in notazione con barre, con la parte superiore attenuata; i documenti senza nome mostrano il segnaposto «Senza titolo». Le pagine del manuale e di sistema non hanno riga del titolo.

### Rinominare direttamente

Un clic sul titolo (oppure `Invio` o `F2` sulla riga con il focus) lo rende modificabile; `Invio` o un clic all'esterno conferma, `Esc` annulla, un testo invariato termina in silenzio. La conferma rinomina il file tramite il normale meccanismo di rinomina: i link al file vengono aggiornati secondo l'impostazione «Aggiorna i link negli altri file», il file associato si sposta insieme, una pagina con sottopagine porta con sé l'intero albero delle sottopagine. Le modifiche non salvate vengono salvate prima. In una **sottopagina** è modificabile solo il proprio segmento di nome; la parte superiore lo precede senza poter essere modificata, e lì una barra viene rifiutata. In una pagina senza pagina superiore, invece, una barra la trasforma in sottopagina. La finestra di rinomina (File → Altre funzioni file → Rinomina…) resta come via con anteprima e resoconto del risultato ed è anche il punto in cui si può cambiare il nome completo di una sottopagina.

I nomi non validi (vuoti, caratteri non ammessi) e le collisioni di nomi vengono segnalati da un avviso direttamente sotto il titolo; il file resta allora invariato. Per i documenti senza nome, confermare un nome avvia «Salva con nome» con quel nome precompilato.

### Estensione

La riga del titolo appartiene all'estensione commutabile «Riga del titolo» (Impostazioni → Estensioni). Una volta disattivata, la riga scompare completamente; il nome del file resta visibile tramite il titolo della scheda e il titolo della finestra, e la rinomina resta raggiungibile tramite la finestra di dialogo.
