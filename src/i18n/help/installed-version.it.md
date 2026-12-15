# Versione installata

EM4me esiste come versione installata e come versione portatile. La versione installata viene configurata sotto Windows dalla procedura guidata di installazione `EM4me-<Version>-Setup.exe`. In seguito compare nell'elenco dei programmi di Windows, nel menu Start e con un collegamento sul desktop. Che cosa fa diversamente la versione senza installazione è descritto nella pagina [Versione portatile](portable-version.md).

## Installare

La procedura guidata di installazione conduce attraverso le sue pagine in questo ordine:

1. **Per chi si installa:** solo per l'utente attuale o per tutti gli utenti del computer.
2. **Cartella di destinazione:** la procedura propone una cartella; se ne può scegliere un'altra.
3. **Associazione dei file:** la scelta se i file Markdown vengono aperti con EM4me (sezione «Associazione dei file»).
4. **Installazione:** solo ora la procedura copia il programma e imposta l'associazione, se è stata scelta.
5. **Conclusione:** nell'ultima pagina si può avviare subito EM4me.

## Associazione dei file

La pagina **«Associazione dei file»** compare dopo la scelta della cartella di destinazione e prima della fase di installazione. Indica le estensioni di file `.md`, `.markdown`, `.mdown` e `.mkd` e porta l'interruttore **«Registrare EM4me per i file Markdown»**, che è preselezionato. La pagina compare nella lingua della procedura guidata di installazione se questa è tedesco, inglese, spagnolo, francese o italiano, e in inglese in qualsiasi altra lingua.

- **Interruttore attivato:** EM4me viene registrato come programma per aprire queste quattro estensioni e compare inoltre nel loro elenco «Apri con». Un doppio clic su un file Markdown nel gestore file lo apre quindi in EM4me. L'associazione ha effetto subito, senza un nuovo accesso.
- **Interruttore disattivato:** la procedura non imposta alcuna associazione. I file Markdown continuano ad aprirsi con il programma che se ne occupava finora; in EM4me li si apre tramite «File → Apri file…».

L'associazione vale solo per l'account Windows con cui viene eseguita la procedura guidata di installazione, anche se EM4me viene installato per tutti gli utenti; di solito è l'utente connesso.

## Installazione su una versione precedente

Se si installa una nuova versione su una già installata, la procedura mostra la scelta della cartella di destinazione, come in una prima installazione. La pagina «Associazione dei file» compare anch'essa di nuovo, con l'interruttore preselezionato, e la sua scelta vale per la nuova versione:

- Se l'interruttore resta attivato, l'associazione esiste in seguito come prima.
- Se lo si disattiva, in seguito non esiste più alcuna associazione di EM4me. La procedura annulla solo ciò che EM4me stesso ha registrato, secondo le stesse regole della rimozione (sezione «Rimuovere EM4me»).

Le impostazioni restano conservate in un'installazione su una versione precedente.

## Cambiare l'associazione in seguito

La scelta fatta durante l'installazione si può cambiare in qualsiasi momento in Windows, senza reinstallare EM4me:

- **Per tutti i file di un'estensione:** nelle impostazioni di Windows, in **«App → App predefinite»**. Lì si sceglie, per un'estensione come `.md`, il programma che deve aprirla, ad esempio EM4me o un altro.
- **Per un singolo file:** nel gestore file, tramite il menu contestuale del file, **«Apri con»**. Se l'installazione ha registrato EM4me, compare lì nell'elenco.

## Rimuovere EM4me

EM4me si rimuove tramite l'elenco dei programmi di Windows. La disinstallazione annulla solo le proprie voci dell'associazione dei file:

- L'impostazione predefinita di un'estensione viene svuotata solo se punta ancora a EM4me. Se nel frattempo si è scelto un altro programma come predefinito, questa scelta resta.
- Le voci di altri programmi nell'elenco «Apri con» restano conservate.

Le impostazioni e i propri documenti restano conservati alla rimozione di EM4me. Le impostazioni si trovano nel profilo utente; un'installazione successiva continua a usarle.

## La versione portatile

La versione portatile non imposta alcuna associazione dei file e non compare nell'elenco dei programmi di Windows. Dettagli nella pagina [Versione portatile](portable-version.md).
