// 4T-001758 (Epic 3E-000253): Der Datenbank-Anteil der Preload-Bruecke.
//
// **Warum ein eigenes Modul und nicht vier weitere Zeilen in `preload.js`.**
// Die Bruecke ist eine genuin tabellarische Einheit, und sie steht mit 500
// Code-Zeilen exakt auf ihrem Datei-Budget; jede weitere Zeile dort waere ein
// Befund des Groessen-Waechters gewesen. Statt den Waechter ueber einen Eintrag
// in seiner Ausnahmeliste zu lockern, bekommt der Datenbank-Anteil eine eigene
// Naht: Er waechst mit jeder Stufe der Datenbank weiter, und die
// Kanal-Gruppen des Haupt-Prozesses sind aus demselben Grund laengst in eigene
// Module unter `ipc/` geschnitten.
//
// Reine Kanal-Bindungen ohne eigenen Zustand. `ipcRenderer` kommt als Parameter
// und nicht per Require, damit das Modul ohne Electron pruefbar bleibt.
'use strict';

/**
 * Die Kanal-Bindungen rund um die Datenbank.
 *
 * @param {object} ipcRenderer Electron-IPC des Anzeige-Prozesses.
 * @returns {object} Eintraege fuer das Bruecken-Objekt.
 */
function datenbankBruecke(ipcRenderer) {
  return {
    // 4T-001510 (Epic 3E-000250, E4): Der Katalog der Datenbank in zwei
    // Auskuenften. Seit 4T-001758 traegt der Ueberblick zusaetzlich die
    // Bereichs-Art und ist auch ohne offene Datei aufrufbar.
    databaseOverview: (params) => ipcRenderer.invoke('database:overview', params),
    databaseTable: (params) => ipcRenderer.invoke('database:table', params),
    // 4T-001792 (Epic 3E-000255, E10.14): Die Änderungsbelege EINES
    // Datensatzes für die lesende Beleg-Ansicht. Parameter sind der Pfad der
    // Tabellen-Datei und die interne Kennung des Datensatzes; der Kanal prüft
    // beide selbst und fail-closed.
    databaseChangeLog: (params) => ipcRenderer.invoke('database:changeLog', params),
    // 4T-001825 (Epic 3E-000254, Bauplan B1): Die beiden Einstiege der
    // Schreib-Schnittstelle. `databaseAuftrag` nimmt `{ auftrag }` mit der Liste
    // `anweisungen`, `databaseNeuanlage` nimmt `{ tabelle }`; beide Kanäle
    // prüfen selbst und fail-closed und liefern das sprachneutrale Ergebnis der
    // Schnittstelle unverändert zurück. Ein Aufrufer in der Oberfläche entsteht
    // erst mit der erzeugten Maske.
    databaseAuftrag: (params) => ipcRenderer.invoke('database:auftrag', params),
    databaseNeuanlage: (params) => ipcRenderer.invoke('database:neuanlage', params),
    // 4T-001938 (Epic 3E-000257, B4): EIN Datensatz für die Einzel-Maske, frisch
    // gelesen, mit Zellen, Erwartung, Bearbeitbarkeit und erzeugtem Körper.
    // Parameter `{ tabelle, kennung, sprache }`, `kennung: null` für die
    // Neuanlage; der Kanal prüft selbst und fail-closed. Seit 4T-002184
    // optional `maske`, der Name einer bestimmten Masken-Datei der Tabelle.
    databaseDatensatz: (params) => ipcRenderer.invoke('database:datensatz', params),
    // 4T-002252 (Epic 3E-000262, S1): Die Ausdrücke einer Einzel-Maske mit einem
    // Pfad über ein Verweis-Feld, ausgewertet gegen den Entwurf. Parameter
    // `{ tabelle, kennung, entwurf, ausdruecke }`; der Kanal prüft selbst und
    // fail-closed.
    databaseAusdruecke: (params) => ipcRenderer.invoke('database:ausdruecke', params),
    // 4T-001941 (Epic 3E-000257, B1): Die Sperre EINES Datensatzes für die
    // Einzel-Maske. Parameter `{ aktion, tabelle, kennung, stand }` mit den
    // Aktionen nehmen, freigeben, brechen und auskunft; der Kanal prüft selbst
    // und fail-closed und liefert ein sprachneutrales Ergebnis.
    databaseSperre: (params) => ipcRenderer.invoke('database:sperre', params),
    // 4T-001942 (Epic 3E-000257, B1): Die Datensätze EINER Tabelle für die
    // Wertehilfe der Verweis-Felder. Parameter `{ tabelle }` als Name oder Pfad;
    // der Kanal prüft selbst und fail-closed.
    databaseDatensaetze: (params) => ipcRenderer.invoke('database:datensaetze', params),
    // 4T-002333 (Epic 3E-000264, T3): Führt ein Verweis `[[Tabelle#^…]]` auf
    // einen Datensatz? Parameter `{ zielPfad, anker }` mit dem aufgelösten
    // absoluten Pfad und dem Anker ohne `^`; Antwort `{ tabelle, kennung }` oder
    // `null` für den bisherigen Weg. Der Kanal prüft selbst und fail-closed.
    databaseVerweisZiel: (params) => ipcRenderer.invoke('database:verweisZiel', params),
    // 4T-002406 (Epic 3E-000266, F7 A): Die Karteikarte eines Datensatzes.
    // Parameter `{ tabelle, kennung }`; Antwort `{ datei }` bei einer Karteikarte,
    // sonst `null`. Der Kanal prüft selbst und fail-closed.
    databaseKarteikarte: (params) => ipcRenderer.invoke('database:karteikarte', params),
    // 4T-001943 (Epic 3E-000257, B1): Die erzeugte Maske EINER Tabelle als
    // Datei neben die Tabelle schreiben. Parameter `{ tabelle, sprache }`; der
    // Kanal prüft selbst und fail-closed und überschreibt nie eine vorhandene
    // Datei.
    databaseMaskeSchreiben: (params) => ipcRenderer.invoke('database:maskeSchreiben', params),
    // 4T-001944 (Epic 3E-000257, B3): Die Konsistenz-Prüfung über den Bestand.
    // Parameter `{ tabelle }` als Name oder Pfad EINER Tabelle oder `null` für
    // alle; der Kanal prüft selbst und fail-closed und schreibt nichts.
    databaseKonsistenz: (params) => ipcRenderer.invoke('database:konsistenz', params),
    // 4T-001945 (Epic 3E-000257, B2): Der Verwendungsnachweis. Parameter
    // `{ tabelle, kennung }` mit `tabelle` als Name oder Pfad und `kennung` als
    // interne Kennung oder `null` für die Tabellen-Ebene; der Kanal prüft selbst
    // und fail-closed und schreibt nichts.
    databaseVerwendung: (params) => ipcRenderer.invoke('database:verwendung', params),
    // 4T-002400 (Epic 3E-000267, F12 A): Die Definitions-Belege EINER Tabelle
    // für die Liste «Änderungen der Definition» der Übersicht. Parameter
    // `{ tabelle }` als Name oder Pfad; der Kanal prüft selbst und fail-closed,
    // liest nur und liefert den jüngsten Beleg zuerst.
    databaseDefinitionsBelege: (params) => ipcRenderer.invoke('database:definitionsBelege', params),
    // 4T-002533 (Epic 3E-000267, F5 A): Der Kanal `database:verwendungFeld`
    // bekommt hier erst mit seinem ersten Verbraucher in der Oberfläche einen
    // Eintrag (Sicherheits-Review Runde 1): Er liefert absolute Pfade, und was
    // die Oberfläche nicht braucht, ist im Anzeige-Fenster nicht erreichbar.
    // 4T-002534 bis 4T-002538 (Epic 3E-000267): Vorschau und Ausführung eines
    // Schema-Auftrags der sechs Arten (Feld hinzufügen, verschieben, umbenennen,
    // Typ ändern, löschen, Pflicht-Angabe setzen). Parameter
    // `{ tabelle, schritt, vorgabeUebernehmen }`; die Kanäle prüfen selbst und
    // fail-closed, die Vorschau schreibt nichts.
    databaseSchemaVorschau: (params) => ipcRenderer.invoke('database:schemaVorschau', params),
    databaseSchemaAusfuehren: (params) => ipcRenderer.invoke('database:schemaAusfuehren', params),
    // 4T-002638 (Epic 3E-000268, F9 A): Vorschau und Ausführung des Wechsels der
    // Ablage-Form. Parameter `{ tabelle }`, zur Ausführung dazu `signatur`.
    databaseAblageFormVorschau: (params) =>
      ipcRenderer.invoke('database:ablageFormVorschau', params),
    databaseAblageFormWechseln: (params) =>
      ipcRenderer.invoke('database:ablageFormWechseln', params),
    // 4T-002249 (Epic 3E-000262, S1): Die Auskunft über eine Listen-Maske.
    // Parameter `{ pfad, query, spalten, tabelle }`; der Kanal prüft selbst und
    // fail-closed und liefert `{ istListe: false }` oder Angaben, Quell-Tabelle,
    // Feld je Spalte und Maske.
    databaseListe: (params) => ipcRenderer.invoke('database:liste', params),
    // 4T-002253 (Epic 3E-000262, S6): Der Positions-Bereich einer Einzel-Maske.
    // Parameter `{ datei, by, kopf: { tabelle, kennung } }`; der Kanal prüft
    // selbst und fail-closed und liefert `{ istListe: false, hinweis }` oder
    // Abfrage-Datei, ergänzte Abfrage, Verweis-Feld und Positions-Tabelle.
    databasePositionsliste: (params) => ipcRenderer.invoke('database:positionsliste', params),
    // 4T-001758 (Epic 3E-000253): Anzeige-Einstellung der Datenbank im Bereich
    // (Muster der Start-Seite: ein Lese- und ein Schreib-Kanal).
    getAreaDatabaseConfig: () => ipcRenderer.invoke('area:getDatabaseConfig'),
    setAreaDatabaseConfig: (config) => ipcRenderer.invoke('area:setDatabaseConfig', config),
    // 4T-002405 (Epic 3E-000266): Ist eine Datei des Bereichs eine Karteikarte?
    // Der Lösch-Weg des Bereichs-Panels schließt ihre Reiter erst nach dem
    // angenommenen Lösch-Auftrag. Hier und nicht in preload.js, weil jene
    // Datei auf ihrem eingefrorenen Größen-Wert steht.
    areaIstKarteikarte: (filePath) => ipcRenderer.invoke('area:istKarteikarte', filePath),
    // 4T-002889 (Story 4S-001263): Darf die Datei entfernt werden? Der Lösch-Weg
    // fragt vor dem Sichern oder Schließen der Reiter (Schutz der Definition).
    areaEingriffPruefen: (filePath) => ipcRenderer.invoke('area:eingriffPruefen', filePath),
    // 4T-001759 (Epic 3E-000253): Der Menue-Weg zur Uebersichts-Seite. Er steht
    // hier und nicht bei den uebrigen Menue-Kanaelen in preload.js, weil jene
    // Datei exakt auf ihrem Groessen-Budget steht; die Datenbank-Naht ist
    // genau fuer diesen Fall gezogen worden.
    onMenuOpenDatabaseOverview: (cb) => ipcRenderer.on('menu:openDatabaseOverview', () => cb()),
    // 4T-002634 (Epic 3E-000268, S3): Ausgeben einer Tabelle als CSV-Datei.
    // `databaseExportCsv` nimmt `{ tabelle, trennzeichen, schutz }`, nie einen
    // Pfad; den Speichern-Dialog zeigt der Haupt-Prozess. `databaseCsvVorgabe`
    // nennt das Trennzeichen nach der Region. Dazu der Weg aus dem Datei-Menü.
    databaseExportCsv: (params) => ipcRenderer.invoke('database:exportCsv', params),
    databaseCsvVorgabe: () => ipcRenderer.invoke('database:csvVorgabe'),
    onMenuDatabaseExportCsv: (cb) => ipcRenderer.on('menu:databaseExportCsv', () => cb()),
    // 4T-002635 (Epic 3E-000268, S3): Einlesen einer CSV-Datei. Den Öffnen- und
    // den Speichern-Dialog zeigt der Haupt-Prozess; hierher kommen nur die
    // Vorgangs-Kennung und der Dateiname, nie ein Pfad.
    databaseCsvImportOpen: (params) => ipcRenderer.invoke('database:csvImportOpen', params),
    databaseCsvImportPlan: (params) => ipcRenderer.invoke('database:csvImportPlan', params),
    databaseCsvImportApply: (params) => ipcRenderer.invoke('database:csvImportApply', params),
    databaseCsvImportSaveRejected: (params) =>
      ipcRenderer.invoke('database:csvImportSaveRejected', params),
    databaseCsvImportClose: (params) => ipcRenderer.invoke('database:csvImportClose', params),
    onMenuDatabaseImportCsv: (cb) => ipcRenderer.on('menu:databaseImportCsv', () => cb()),
    // 4T-002769 (Epic 3E-000269, A8): Ausgeben der Datenbank als Paket.
    // `databasePaketWahl` liefert, was zur Wahl steht, samt Signatur;
    // `databaseExportPaket` nimmt die Wahl mit relativen Pfaden und der Signatur,
    // nie einen Ziel-Pfad; den Speichern-Dialog zeigt der Haupt-Prozess.
    databasePaketWahl: () => ipcRenderer.invoke('database:paketWahl'),
    databaseExportPaket: (params) => ipcRenderer.invoke('database:exportPaket', params),
    // Dazu der Weg aus dem Datei-Menü (Etappe 4, A10).
    onMenuDatabaseExportPaket: (cb) => ipcRenderer.on('menu:databaseExportPaket', () => cb()),
    // 4T-002771 (Epic 3E-000269, E7): Einlesen eines Pakets. Den Öffnen-Dialog
    // zeigt der Haupt-Prozess; hierher kommen nur Vorgang, Dateiname und
    // Vorschau, nie ein Pfad. Die drei Handgriffe nehmen die Marke der Übersicht.
    databasePaketImportOpen: (params) => ipcRenderer.invoke('database:paketImportOpen', params),
    databasePaketImportApply: (params) => ipcRenderer.invoke('database:paketImportApply', params),
    databasePaketImportClose: (params) => ipcRenderer.invoke('database:paketImportClose', params),
    databasePaketImportRueckweg: (params) =>
      ipcRenderer.invoke('database:paketImportRueckweg', params),
    databasePaketImportFortsetzen: (params) =>
      ipcRenderer.invoke('database:paketImportFortsetzen', params),
    databasePaketImportVerwerfen: (params) =>
      ipcRenderer.invoke('database:paketImportVerwerfen', params),
    onMenuDatabaseImportPaket: (cb) => ipcRenderer.on('menu:databaseImportPaket', () => cb()),
  };
}

module.exports = { datenbankBruecke };
