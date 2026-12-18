# Manuale

![EM4me](../assets/em4me-logo.svg)

_extended memory for me_

Benvenuto nel manuale di EM4me. Questa pagina di panoramica è il punto di ingresso; ogni sezione si apre in una scheda propria e si comporta come qualsiasi altra scheda: spostala, mettila nella seconda colonna o tienila aperta accanto al tuo lavoro.

**È la prima volta qui?** La visita guidata percorre undici tappe nel programma in esecuzione: mostra che cosa distingue questa applicazione e indica ogni volta l'elemento dell'interfaccia in questione. Si avvia da sola al primo avvio; in seguito «Aiuto → Visita guidata» la riavvia e può essere interrotta in qualsiasi momento. Il manuale risponde alle domande precise che vengono dopo.

## Riferimento

- [Utilità e modi di lavorare](benefits.md) — a che cosa serve l'applicazione: i modi di lavorare, dalla scheda allo scaffale, e l'ampiezza del linguaggio Markdown.
- [Funzionalità](functions.md) — tutte le funzionalità dell'app in una tabella: cosa fanno e come raggiungerle.
- [Scorciatoie da tastiera](shortcuts.md) — le scorciatoie attualmente attive, incluse le tue riassegnazioni.

## Scrivere in Markdown

- [Basi di Markdown](markdown-basics.md) — il nucleo Markdown: titoli, enfasi, elenchi, tabelle, collegamenti, più le particolarità CommonMark.
- [Menu contestuale dell'editor](context-menu.md) — formattare con clic destro: struttura del menu, semantica di selezione, interruttori con segni di spunta, sola lettura e modalità live.
- [Barra di formattazione](toolbar.md) — formattare con pulsante: visibilità in modalità modifica, indicazione dello stato, menu Titolo, griglia della tabella, assegnazione personalizzata.
- [Costrutti di blocco](blocks.md) — callout, contenitori personalizzati, liste di definizioni, line block, note a piè di pagina, blocco sommario.
- [Costrutti in linea](inline.md) — evidenziazione, pedice/apice, sottolineatura, spoiler, Critic Markup, span e abbreviazioni.
- [Immagini](images.md) — sintassi delle immagini, dimensioni, figure implicite, ingrandire un'immagine.
- [Allegati](attachments.md) — incollare e trascinare file: posizione e impostazione, nomi, apertura nel programma predefinito.
- [Matematica e diagrammi](math-diagrams.md) — formule KaTeX, diagrammi Mermaid, blocchi di codice con evidenziazione della sintassi.
- [Emoji](emoji.md) — funzionamento degli shortcode e selezione curata.
- [Perspective Table](perspective-table.md) — tabelle con celle-blocco multilinea: sintassi, esempi, ordinamento, esportazione.

## Attività, appuntamenti e tempo

- [Liste di attività](tasks.md) — liste di attività con stati standard ed estesi.
- [Promemoria](reminders.md) — momenti di avviso sulle attività con ⏰: dialogo di notifica e di recupero in tutte le finestre con la provenienza, elenco promemoria; l'avviso funziona solo con l'applicazione in esecuzione.
- [Eventi](events.md) — appuntamenti, compleanni e anniversari nel documento: blocco eventi con differenze di tempo scaglionate, traguardi, filtri e quattro viste, aggregazione tramite frontmatter, collegamenti.
- [Sistemi di calendario](custom-calendars.md) — cronologie liberamente definibili per area: blocchi con calendari paralleli, livelli con cinque tipi di relazione, epoche, conversione, modelli forniti, sintassi dei valori nel documento e selettore.

## Metadati, dati e query

- [Frontmatter e proprietà](frontmatter.md) — metadati YAML e barra Proprietà.
- [Profili di proprietà](property-profiles.md) — definizioni di campi centralizzate con tipo, insieme di valori e valore predefinito: file di profilo, assegnazione per campo, etichetta e cartella, profilo standard, ereditarietà tra profili, repertori di valori da nota e query, simbolo del profilo sul documento, effetto in entrambi gli editor delle proprietà.
- [Proprietà del blocco](block-properties.md) — proprietà tipizzate per ancora di blocco: pannello che segue il cursore, dati orfani, ridenominazione delle ancore, indicatore sul blocco.
- [Query Perspective](frontmatter-query.md) — elenchi e tabelle dinamici di file, blocchi, attività e record: linguaggio a clausole, fonti con l'esclusione dei modelli, campi del file, il livello di record con il collegamento tramite campi di riferimento e le gerarchie, funzioni, ordinamento, raggruppamento e aggregazione con `GROUP BY` e `HAVING`, multicolonna, forma di presentazione con l'albero e i grafici, esportazione.
- [Dashboard](dashboards.md) — riquadri con risultati di query in righe: filtri in testa con segnaposto nelle query, indicatore, elenco, tabella, barre, torta e testo, larghezze in dodicesimi, riquadro con file di query, righe di commento, note e riquadri di errore, viste, stampa ed esportazione, distinzione dalla vista «Dashboard» degli eventi.
- [Perspective Datatable](datatable.md) — tabella dati tipizzata con funzioni di calcolo: tipi di colonna, aggregati, colonne calcolate, modifica in griglia, ordinamento e filtro.
- [Libreria di formule](formula-library.md) — formule pronte per ogni luogo che calcola: umidità e punto di rugiada, matematica finanziaria, percentuali, conversione di unità, indice di massa corporea e costanti fisiche, ciascuna con dati, unità, esempio, fonte e intervallo di validità, insieme alle funzioni di base e alle costanti del nucleo e all'interruttore dell'estensione.
- [Grafici di tabelle](charts.md) — i valori di una tabella dati come grafico a linee, a barre, a torta o ad anello: nome della tabella, indicazioni del blocco, serie di dati da colonne o righe, tabella in un altro documento, avvisi, colori, stampa ed esportazione.
- [Banca dati](database.md) — tabelle con file proprio: definizione nel frontmatter, otto tipi di colonna con indicazioni proprie del tipo, etichette in più lingue, identificatore di record con chiave funzionale, le relazioni tra tabelle con protezione dall'eliminazione, le regole di verifica e la modificabilità condizionata, la scheda della banca dati, i record nel blocco dati insieme alla loro visualizzazione, la loro reperibilità tramite ricerca, collegamenti e query, il file di query come query con nome, la maschera per creare, modificare ed eliminare singoli record insieme alla maschera come file, la maschera elenco per la gestione di molti record in una griglia e i permessi tramite ruoli nella scheda, il salvataggio da parte dell'applicazione, i giustificativi di modifica e i blocchi, la verifica di coerenza sull'intero insieme dei dati e l'utilizzo di tabelle e record, la suddivisione di grandi insiemi su più file, la forma a schedario con un documento proprio per record, l'area come banca dati con la sua panoramica e la sua sezione delle query, la disattivazione della banca dati, la modifica dei campi in seguito insieme al livello dello schema, l'esportazione e l'importazione come file CSV, la strada dalla tabella dati alla tabella di banca dati, il cambio della forma di archiviazione e la cessione come pacchetto con l'importazione e l'aggiornamento.
- [Blocchi di script](scripts.md) — JavaScript nel documento: sandbox isolata, modello di fiducia disattivato per impostazione predefinita, API pq in sola lettura con funzioni di dati, output e supporto, esempi.

## Collegare e organizzare

- [Collegamenti](linking.md) — wiki link, ancore, incorporamenti, tag e completamento automatico.
- [Sottopagine](subpages.md) — gerarchia di pagine tramite i nomi dei file: separatore ∕ (U+2215), link relativi, breadcrumb e rinomina in cascata.
- [Divisione di documenti grandi](document-parts.md) — i documenti molto grandi risiedono in più file e vengono trattati come uno solo: soglia, taglio ai titoli, denominazione con • (U+2022), parti mancanti e riunione.
- [Vista grafo](graph.md) — relazioni di collegamento come grafo interattivo: grafo dell'area come scheda, grafo del file come pannello con profondità e direzione.
- [Segnalibri](bookmarks.md) — memorizzare file in due sezioni: segnalibri generali e dell'area con percorsi relativi, creazione, conversione, ordine.
- [Modelli](templates.md) — applicare modelli Markdown: cartella dei modelli con priorità dell'area, esclusione dei modelli dalle query, segnaposto con dialoghi, destinazione del cursore, regole di cartella.
- [Diari](journals.md) — documenti periodici per area: scaffali e granularità, schemi di cartella e nome, pannello calendario, blocco di navigazione, proprietà di data automatiche.
- [Libri](books.md) — più file come libro con ordine di lettura dichiarato: cartella del libro con file di accompagnamento, indice con cura della struttura, lettura oltre i confini dei capitoli, spostamento con aggiornamento, riparazione dei capitoli mancanti, impostazioni del libro e della libreria con i loro dati propri.
- [Applicazioni, finestre e aree](apps-windows.md) — avvio multiplo, gestione delle finestre e sistematica dei titoli.
- [My Extended Memory](my-extended-memory.md) — una vista comune sugli spazi di lavoro, le aree, i libri e le librerie aggiunti da voi: aggiunta da una proposta o da una finestra di scelta della cartella, dati chiave con il loro stato, vista di dettaglio per tipo di contenitore, accesso all'esportazione e all'importazione della propria configurazione.
- [Cronologia del documento](history.md) — registrare le modifiche: file di accompagnamento Markdown-Data, interruttori su tre livelli, confrontare e ripristinare revisioni.
- [Note del documento](notes.md) — una nota per documento: pannello della barra laterale con anteprima commutabile, salvataggio automatico nel file di accompagnamento, distinzione dalla cronologia.

## Interfaccia, strumenti ed estensioni

- [Viste e visualizzazione](views-display.md) — viste per scheda e aspetto dell'app: le otto viste inclusa quella live, visualizzazione editor, tema e modalità focus, zoom, larghezza del contenuto e caratteri, barra di stato, impostazioni, lingua e barra dei menu.
- [Vista mappa mentale](mindmap.md) — i titoli e gli elenchi di un documento come mappa: posizione della radice in cinque direzioni, compressione, zoom, note sul nodo, salto alla sorgente, ricerca nella mappa, valore per documento.
- [Superficie Canvas](canvas.md) — schede e collegamenti disposti liberamente su una superficie nel documento: creare una superficie, la vista tela, le schede di più superfici, usare schede e collegamenti, il blocco fuori dalla vista, il formato di memorizzazione.
- [Bacheca Kanban](kanban.md) — le attività di un documento come bacheca: creare e convertire una bacheca, usare colonne e schede, spostare con il mouse, la colonna che segna come completato, scadenze e tag sulla scheda, il limite per colonna, l'archivio, il filtro delle schede, le impostazioni della bacheca, la nota da una scheda, i dati della nota collegata, i collegamenti e la data sulla scheda, il formato di memorizzazione, la distinzione dalla query di attività.
- [Presentazione](presentation.md) — un documento come serie di diapositive: indicatore e regola di separazione, chiavi di controllo nell'intestazione, tre temi e valori propri, immagine di sfondo e divisione in due, numero di pagina, intestazione e piè di pagina, indicazioni per singola diapositiva e separazione ai titoli, temi propri e la finestra di dialogo per l'aspetto, note del relatore, la vista Diapositive, panoramica delle diapositive, proiezione a schermo intero, elenchi da scoprire voce per voce, proiezione in una finestra separata e visualizzazione relatore, esportazione come PDF e come pagine HTML con note facoltative, come file PowerPoint sempre con le note e come immagini, compatibilità con altri strumenti.
- [Barra laterale](sidebar.md) — organizzare i pannelli: lato, ordine, gruppi di schede, larghezze.
- [Combinazioni di colori](color-schemes.md) — colori tramite slot denominati: assegnazione per modalità, combinazioni proprie come copia, anteprima dal vivo, limiti.
- [Strumenti](tools.md) — linter Markdown, ricerca con regex, trova e sostituisci, editor di tabelle.
- [Posizionamento dei comandi](command-placement.md) — comandi come accessi propri permanenti: pulsanti della barra di stato, elenco di occultamento, voci del menu contestuale, macro.
- [Workflow](workflows.md) — operazioni ricorrenti come file Markdown con comandi fissi: struttura e righe di comando, controllo prima dell'esecuzione, i comandi per file, contenuti e applicazione, comandi di manutenzione, fonti e segnaposto, vie di avvio, condizioni e ripetizioni, passo di script, comandi della banca dati, comandi di testo e file della banca dati, pianificazione e attivazione, eventi, cartella dei workflow e menu, workflow delle aree collegate, stato di esecuzione con registro e la pagina Esecuzioni dei workflow, limiti.
- [Estensioni](extensions.md) — attivare o disattivare le funzioni singolarmente: categorie, modalità di lavoro comprese quelle personalizzate, dipendenze, effetto dello stato disattivato.
- [Esportare e importare le impostazioni](setup-exchange.md) — portare con sé la propria configurazione: scelta dei tipi di dati fino ai singoli blocchi di calendario, struttura del file di scambio, anteprima prima dell'applicazione, fusione con i valori esistenti, compatibilità delle versioni.
- [Lingua dell'interfaccia propria](custom-locale.md) — tradurre da sé l'interfaccia: scaricare il modello, tradurlo nel proprio editor, caricarlo e verificarlo, sceglierlo, ripiego sull'inglese, aggiornamento e rimozione, deposito del file della lingua.
- [Versione installata](installed-version.md) — EM4me con la procedura guidata di installazione: le pagine della procedura, l'associazione dei file come scelta prima dell'installazione, installazione su una versione precedente, cambiare l'associazione in seguito in Windows, rimozione.
- [Versione portatile](portable-version.md) — EM4me senza installazione: avviare il file del programma, la cartella dei dati accanto e come portarla con sé, posizione dei dati in «Aiuto → Informazioni…», primo avvio e come portare con sé la propria configurazione, comportamento in una posizione senza permessi di scrittura, che cosa resta sul computer, differenze rispetto alla versione installata.
- [Creare estensioni](extensions-dev.md) — sviluppare estensioni esterne proprie: manifest, API delle estensioni, esempio di riferimento, avvisi di sicurezza.

## Consigli d'uso

- Tutte le pagine del manuale sono di sola lettura; le viste (Renderizzato, Diviso, Sorgente, Live e Mappa mentale) restano liberamente selezionabili.
- La **vista divisa** mostra la sorgente Markdown e il risultato renderizzato fianco a fianco — ideale per confrontare gli esempi di sintassi delle pagine tematiche con il loro risultato.
- Il **sommario** nella barra laterale naviga all'interno di una pagina; la **ricerca testuale** (predefinito `Ctrl+F`) la attraversa.
- Cambiando lingua nella barra di stato, le pagine del manuale aperte cambiano immediatamente.
- Novità, roadmap e versione attuale si trovano sul sito web del prodotto [em4me.ch](https://em4me.ch/it/). Il collegamento si apre nel browser predefinito.
