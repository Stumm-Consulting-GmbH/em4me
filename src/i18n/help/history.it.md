# Cronologia del documento

La cronologia del documento registra le modifiche di un documento Markdown come **cronologia delle revisioni**: chi cura un documento nel tempo vede quali modifiche sono state fatte e quando, può confrontare due stati riga per riga e recuperare uno stato precedente. La cronologia vive in un **file di accompagnamento** accanto al documento e viaggia con esso quando i due file vengono copiati o spostati insieme.

## File Markdown-Data (.mdd)

Al documento `Note.md` corrisponde il file di accompagnamento `Note.mdd` («Markdown-Data») nella stessa cartella. Nasce al primo salvataggio con la cronologia attiva e contiene la cronologia completa: lo stato iniziale, tutti i pacchetti di modifiche e, a intervalli, stati intermedi completi come punti di ancoraggio. Il formato è testo leggibile (JSON), volutamente trasparente; un `.mdd` non può essere aperto come documento.

Lo stesso file di accompagnamento contiene anche, accanto alla cronologia, la [nota del documento](notes.md), in una sezione propria. A differenza della cronologia, la nota non ha però né revisioni né ripristino.

Due cose da sapere:

- Se il documento viene **rinominato o spostato** fuori dall'app, il file di accompagnamento va portato con sé a mano, altrimenti la cronologia perde il collegamento e ricomincia da capo.
- Nelle cartelle **sincronizzate, salvate o versionate** da altri programmi, anche i file `.mdd` viaggiano. È voluto (la cronologia appartiene al documento), ma va saputo: l'intera cronologia delle modifiche di un documento viaggia con il file di accompagnamento.

## Attivare: tre livelli

Di fabbrica la cronologia è **disattivata**. Si attiva su tre livelli; vince il livello più specifico, i livelli non impostati ereditano dal successivo più generale:

| Livello | Posizione | Effetto |
|---|---|---|
| Documento | proprietà YAML `history` nel frontmatter | prevale su area e app |
| Area | file di area `Area_Settings.mdda` nella cartella radice dell'area | prevale sull'impostazione dell'app, vale per tutti i documenti dell'area |
| App | Impostazioni → Comportamento → Cronologia del documento | impostazione di base per tutto il resto |

Il livello documento sta nel frontmatter:

```yaml
---
history: true
---
```

`history: false` disattiva; una proprietà assente eredita. Il modo più semplice è il menu del clic sull'icona nella barra di stato (attivare, disattivare, usare il valore ereditato). Il valore predefinito dell'area si imposta nella voce di impostazioni «Cronologia del documento» del gruppo di navigazione «Area corrente» (visibile solo quando un'area è aperta; con un libro aperto il gruppo si chiama **Libro corrente**, con una libreria aperta **Libreria corrente**); il file di area nasce solo alla prima impostazione.

**Disattivare non cancella nulla.** La registrazione va solo in pausa; il file di accompagnamento resta. Alla riattivazione la lacuna viene annotata come un pacchetto raggruppato e la cronologia resta tracciabile senza interruzioni.

## Pacchetti di modifiche

Perché salvataggi frequenti (per esempio con il salvataggio automatico) non inondino la cronologia di micro-passi, l'app raggruppa i salvataggi consecutivi in un **pacchetto di modifiche**. Lo controllano due finestre temporali (Impostazioni → Comportamento):

- **Durata massima del pacchetto** (predefinito 5 minuti): dopo, inizia un nuovo pacchetto anche lavorando senza pause.
- **Chiusura per inattività** (predefinito 2 minuti): dopo una pausa senza modifiche, il salvataggio successivo apre un nuovo pacchetto.

Ogni pacchetto porta marche temporali e l'origine rilevata: **Modifica** (salvato nell'app) oppure **Esterno** (il file è stato cambiato da un altro programma; l'app lo rileva all'apertura e prima di ogni salvataggio e annota la differenza invece di lasciare che la cronologia si spezzi).

**Prima di ogni salvataggio l'app controlla inoltre se il file è ancora come l'ha letto l'ultima volta**, che la cronologia sia attiva o no. Se nel frattempo il file è stato modificato per un'altra via, per esempio da un altro programma o su un altro computer, il salvataggio non scrive nulla e mostra la finestra «File modificato nel frattempo» con «Ricarica dal disco» e «Mantieni la mia versione». «Mantieni la mia versione» sovrascrive solo lo stato che la finestra ha trovato. Se il file è stato modificato mentre la finestra era aperta e poi si sceglie «Mantieni la mia versione», l'app non scrive, ma mostra la finestra ancora una volta con l'avviso che nel frattempo il file è stato modificato di nuovo; non viene scritto nulla prima della nuova risposta. In tutti gli altri casi la finestra indica il motivo generale. Prima di sovrascrivere una versione modificata nel frattempo o di scrivere più file di un [documento diviso](document-parts.md), l'app salva la versione precedente nella cronologia, che la cronologia sia attiva o no. Se la versione precedente non può essere salvata, l'app non scrive e mostra la finestra «Backup non possibile» con il motivo e tre possibilità: «Salva con nome…», «Salva senza backup» e «Annulla». Anche il salvataggio automatico in questo caso non scrive e lo segnala nella barra di stato.

**L'app chiede solo quando il file porta davvero uno stato estraneo.** Se l'app si accorge che è cambiato un file la cui scheda contiene modifiche non salvate, legge prima il file. Se il file porta lo stato che l'app ha caricato per ultimo, o esattamente il testo della scheda, la finestra non compare e le modifiche restano. Chi ha scelto «Mantieni la mia versione» non viene interpellato una seconda volta sullo stesso stato estraneo; se più tardi il file porta di nuovo l'ultimo stato caricato, il salvataggio successivo scrive senza chiedere. Conta come estraneo anche ciò che un [workflow](workflows.md) dell'app o l'aggiunta delle [proprietà del diario](journals.md) ha scritto nel file mentre nella scheda iniziava una digitazione; anche in quel caso la finestra può comparire. Se in quel momento il file non si può leggere, la scheda mostra il suo nome barrato come mancante, senza chiedere; le modifiche restano nella scheda.

Con «Salva con nome» questa finestra non c'è, perché la sostituzione del file di destinazione è già confermata nella finestra di salvataggio. Se il file di destinazione cambia proprio in quel momento, l'app riprova senza avvisare, al massimo tre volte, e solo dopo segnala nella finestra di errore che non è stato scritto nulla.

**Su Windows** il salvataggio può anche segnalare: «Il documento è in fase di salvataggio da parte di un altro computer o di un secondo EM4me in esecuzione.» Si intende un altro computer sulla stessa condivisione di rete oppure una seconda istanza dell'app in esecuzione, per esempio la versione portabile accanto a quella installata; questo blocco non trattiene altri programmi. Il messaggio compare solo dopo che l'app ha atteso invano otto secondi, e a quel punto non è stato scritto nulla. Il documento resta contrassegnato come modificato, basta salvare di nuovo, e alla chiusura come all'uscita l'app chiede come sempre delle modifiche non salvate. Il salvataggio automatico in questo caso salta il documento senza avvisare e riprova la volta successiva.

Su Linux protegge un documento al salvataggio soltanto il controllo prima della scrittura. Se due EM4me in esecuzione salvano quasi contemporaneamente lo stesso documento, per esempio su due computer Linux con una condivisione di rete comune, resta una breve finestra di tempo, di solito una frazione di secondo, con file grandi o condivisioni di rete lente anche alcuni secondi, in cui una delle due modifiche può andare persa. Lo stesso è da presumere tra un computer Windows e uno Linux sulla stessa condivisione.

**Se un file non può essere scritto**, che sia al salvataggio, con «Salva con nome», all'esportazione come Markdown portabile o all'esportazione di una superficie Canvas in un formato di scambio, la finestra «Errore di scrittura» mostra il percorso e una frase nella lingua dell'app sul motivo, per esempio un permesso di scrittura mancante o un disco pieno.

**Se la cartella dell'area manca** o non è raggiungibile, per esempio dopo averla eliminata nel gestore file, con il comando di workflow `delete` con `allow-root` o con un'unità di rete scollegata, il salvataggio non scrive nulla. Una finestra di dialogo indica che la cartella manca o non è raggiungibile e che il documento non è stato salvato, e offre tre vie: «Riprova» salva nel luogo precedente appena la cartella torna. «Salva con nome…» accetta un luogo fuori dall'area; il nuovo file si apre in un'applicazione senza area, e il documento qui conta come salvato. «Annulla» lascia il testo nell'editor e il documento segnato come modificato. Il salvataggio automatico in questo caso mostra solo un avviso nella barra di stato.

**Le vie che scrivono in un file senza chiedere**, come spuntare un'attività in una query delle attività, la gestione degli eventi, la sostituzione nell'area, l'aggiornamento dei collegamenti alla rinomina o la riunione delle parti di un documento diviso, non mostrano alcuna finestra in una tale collisione. Rileggono il file, applicano la loro modifica al nuovo stato e riprovano senza avvisare, al massimo tre volte. Solo dopo segnalano che non è stato scritto nulla, per esempio con «Non scritto: il file è stato modificato altrove più volte di seguito. Non è stato sovrascritto nulla, riprova.» Se la loro modifica non si adatta più al nuovo stato, lo segnalano subito. Un passo di workflow invece non riprova: non scrive nulla, e l'esecuzione si interrompe con il motivo (pagina [Workflow](workflows.md)).

## Origine di una modifica

Ogni pacchetto di modifiche registra inoltre **con quale nome di accesso** e **su quale computer** è nato. La vista della cronologia mostra entrambi in due colonne proprie, così che la distinzione tra persona e dispositivo resti visibile. Chi lavora su più computer vede così dove è nata una modifica; non appena un insieme viene condiviso, anche da chi.

L'indicazione è una **constatazione al momento della modifica**, non un account utente gestito. Viene rilevata, non assegnata, e non viene mai riscritta in seguito: se un nome di accesso viene rinominato più tardi, le voci esistenti restano invariate. Se uno dei due valori non è determinabile, la colonna resta vuota invece di inventare un valore sostitutivo.

Le voci precedenti a questa funzione non portano origine, e non è possibile aggiungerla in seguito perché non è ricostruibile. Anche una modifica eseguita **all'esterno** dell'applicazione non la porta: l'applicazione si limita a rilevarla e non sa chi l'ha fatta.

**Trasmettendo un documento, l'indicazione viaggia con esso.** Chi condivide il file di accompagnamento insieme al documento condivide anche i nomi di accesso in esso contenuti. Non esiste una via propria per rimuoverli prima; chi non lo desidera disattiva la cronologia (vedi i tre livelli sopra). Senza cronologia non c'è nemmeno origine.

## Barra di stato

L'icona a orologio nella barra di stato mostra lo stato del documento attivo:

- **Attiva** (piena): le modifiche vengono registrate.
- **In pausa** (contorno): la cronologia è effettivamente disattivata, esiste un file di accompagnamento.
- **Inattiva**: la cronologia è disattivata, nessun file di accompagnamento.

Il tooltip indica inoltre quale livello determina l'impostazione (file, area o app). Un clic apre il menu con la vista della cronologia e gli interruttori del livello documento.

## Vista della cronologia

«Visualizza → Cronologia del documento» (o il menu della barra di stato) apre l'elenco delle revisioni del documento attivo come scheda in sola lettura: la revisione più recente in alto, sotto tutti i pacchetti con data, origine ed entità (+righe inserite/−rimosse), in fondo lo stato iniziale. La scheda si trova immediatamente a destra della scheda del documento. Per finestra esiste esattamente una vista della cronologia; aprirla per un altro documento sposta la stessa scheda accanto alla scheda di quest'ultimo.

- **Visualizza** mostra lo stato completo di una revisione sotto l'elenco.
- **Confronta** mette a confronto riga per riga due stati selezionati (colonne «Da» e «A», a scelta anche contro lo stato attuale): righe rimosse in rosso, inserite in verde, con segni di omissione per i passaggi invariati.
- **Ripristina** carica lo stato scelto nella scheda di modifica del documento. Il documento risulta quindi modificato; solo il salvataggio rende effettivo il ripristino e crea così una revisione **nuova**. Le revisioni precedenti non vengono mai cancellate né sovrascritte.
