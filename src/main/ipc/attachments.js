// IPC-Kanal-Gruppe Anlagen: Ablage einer Anlage samt Verweis-Pfad, Oeffnen
// einer Anlage in der Standardanwendung und die Anlagen-Konfiguration
// (globaler Wert im Speicher, Bereichs-Sektion in der Bereichsdatei).
//
// Auszug aus main.js, 4T-001000 (Epic 3E-000196). Kanal-Gruppe: attachment:*,
// attachments:*.
//
// Eigener Zustand: keiner; die Pfad-Rechnung liegt im reinen Modul
// attachment-path, die Bereichs-Leser kommen als Deps.
'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const attachmentPath = require('../documents/attachment-path');
const { abschnittSetzen } = require('../../shared/unbekannte-durchreichen');
const { isInsideArea, innersteBereichsWurzel } = require('../area/area-path');
// 4T-003181: ein geteiltes Dokument als Anlage ganz und eigenständig ablegen.
const { leseEigenstaendig } = require('../documents/eigenstaendiger-text');
const { KEIN_UTF8 } = require('../documents/text-bytes');
// 4T-002949 (Story 4S-001088): Eine abgelegte Tabellen-Datei oder ein
// abgelegter Steckbrief ist eine neue Definition.
const { pruefeNeueDefinition, pruefeKarteiAblage } = require('../database/neue-definition');

// 4T-002949: Der Text einer abzulegenden Markdown-Datei für die Prüfung der
// Definition; bei jeder anderen Endung null, ohne die Quelle zu lesen.
async function abgelegterText(ziel, ganz, quellPfad, daten) {
  if (!/\.(md|markdown|mdown|mkd)$/i.test(ziel)) return null;
  if (ganz && ganz.ok && typeof ganz.text === 'string') return ganz.text;
  if (quellPfad) return fs.readFile(quellPfad, 'utf8');
  return Buffer.from(daten).toString('utf8');
}

/**
 * Registriert die Anlagen-Kanaele.
 *
 * @param {(channel: string, listener: Function) => void} handle Registrier-Funktion aus main.js.
 * @param {object} deps Abhaengigkeiten aus main.js.
 * @param {object} deps.dialog Electron-Dialog-Modul.
 * @param {object} deps.shell Electron-Shell-Modul (Oeffnen in der Standardanwendung).
 * @param {(event: object) => object|null} deps.senderWindow Fenster des Absenders.
 * @param {(win: object) => object|null} deps.areaOfWindow Bereichs-Bindung eines Fensters.
 * @param {(win: object, key: string) => string} deps.tForWindow Uebersetzung im Fenster-Kontext.
 * @param {() => object|null} deps.getStore Einstellungs-Speicher (steht bei der Registrierung fest).
 * @param {Function} deps.aendereBereichsEinstellungen Der eine Schreiber der Bereichsdatei
 *   (4T-002946, Weg W17; area/area-config.js).
 * @param {Function} deps.readAreaAttachmentsConfig Anlagen-Sektion der Bereichsdatei lesen.
 * @param {Function} deps.resolveAttachmentsConfig Wirksame Anlagen-Konfiguration aufloesen.
 * @param {Function} deps.bereinigterQuellName Dateiname aus der mitgebrachten Quelle.
 * @param {Function} deps.checkTarget Pruefung eines errechneten Ziels gegen die
 *   geschuetzten Ordner (`channel-guard.js`); `null` oder die Abweisung.
 * @param {Function} [deps.definitionsSchutz] Schutz der Definition (4T-002949);
 *   fehlt er, wird eine neue Definition nicht geprüft.
 * @param {{karteiTabelleIn: Function}} [deps.karteiWeichen] Weiche des
 *   Bereichs-Panels; fehlt sie, wird ein Datensatz in einer Kartei-Tabelle
 *   nicht erkannt.
 * @param {{ensureIndexForDemand: Function}} [deps.backlinks] Index-Modul; stößt
 *   das Einlesen für die Prüfung einer neuen Definition an (4T-003401).
 */
function registerAttachmentsIpc(handle, deps) {
  const {
    dialog,
    shell,
    senderWindow,
    areaOfWindow,
    tForWindow,
    getStore,
    // 4T-002946 (Weg W17): der eine Schreiber der Bereichsdatei.
    aendereBereichsEinstellungen,
    readAreaAttachmentsConfig,
    resolveAttachmentsConfig,
    bereinigterQuellName,
    checkTarget,
    definitionsSchutz,
    karteiWeichen,
    backlinks,
    appRegistry,
  } = deps;
  // 4T-000999: registerIpc laeuft nach loadStore, der Speicher steht also fest.
  // Der Bezeichner bleibt `store`, damit die Handler-Rumpfe unveraendert sind.
  const store = getStore();
  // 4T-003401 (Nachtrag Fehler-Release 2): Der Anstoß des Einlesens für die
  // Prüfung einer neuen Definition, im Namen des Fensters wie die übrigen
  // Bedarfs-Wege (Halter `<Fenster>:demand`, beim Schließen des Fensters
  // freigegeben). Angestoßen wird an der Wurzel, an der der Schutz fragt: im
  // Bereich dessen Index, sonst der Index des Ordners, in dem das Dokument
  // liegt. Das ist die Wurzel des Ablage-Orts und derselbe Index, den ein
  // offener Reiter des Dokuments anfordert; ein Anstoß mit der Wurzel des
  // Ablage-Orts als Bereich baute ihn dagegen als vollen Baum ohne
  // Tiefen-Grenze neu auf. Ohne Index-Modul oder ohne Absender wird nicht
  // angestoßen.
  const indexAnstoss = (event, bereichsWurzel, dokumentPfad, ziel) => {
    if (!backlinks || typeof backlinks.ensureIndexForDemand !== 'function') return undefined;
    if (!event || !event.sender) return undefined;
    const halter = `${event.sender.id}:demand`;
    return bereichsWurzel
      ? () => backlinks.ensureIndexForDemand(ziel, halter, bereichsWurzel)
      : () => backlinks.ensureIndexForDemand(dokumentPfad, halter, null);
  };

  // 4T-003401 (Antwort 199 der Steuerung vom 2026-12-23): der innerste offene
  // Bereich, der das Ziel enthält, aus den offenen Bereichen der Anwendung und
  // dem des Fensters; null, wenn keiner es enthält.
  const offenerBereichDesZiels = (area, ziel) => {
    const offene =
      appRegistry && typeof appRegistry.areaRoots === 'function'
        ? [...appRegistry.areaRoots()]
        : [];
    if (area && area.rootPath) offene.push(area.rootPath);
    return innersteBereichsWurzel(offene, ziel);
  };

  // 4T-000787 (Epic 3E-000125): Anlage ablegen und den Verweis-Pfad liefern. Der
  // eine Kanal beider Eingabewege (Einfuegen, Ziehen). Die Pfad-Rechnung liegt
  // vollstaendig im reinen Modul attachment-path; hier bleiben nur die
  // Datei-Operationen und die Parameter-Pruefung.
  //
  // Quelle ist ENTWEDER `daten` (Bytes einer Anlage ohne Datei-Herkunft, etwa
  // ein Bildschirmfoto) ODER `quellPfad` (bestehende Datei). Eine bestehende
  // Datei wird KOPIERT, nie verschoben: Der Anwender hat sie zum Einfuegen
  // gewaehlt, nicht zur Uebergabe, und sein Quell-Ordner bleibt unangetastet.
  //
  // 4T-002949 (Story 4S-001088): Eine abgelegte Markdown-Datei mit
  // Tabellen-Definition oder ein abgelegter Steckbrief ist eine neue
  // Definition und verlangt «Definition ändern» wie ihr erstes Speichern. Die
  // Wurzel ist die des Bereichs, in dem der Index liegt; die dokumentnahen
  // Ablage-Formen setzen `ort.wurzel` auf den Ordner des Dokuments, und dort
  // fände die Sicht keinen Index (Befund des Zweitblicks vom 2026-12-22). Ein
  // Fenster ohne Bereich und ein Ziel außerhalb des Fenster-Bereichs prüfen an
  // der Wurzel des Ablage-Orts und scheitern so nicht an einem fehlenden Index
  // des Bereichs (Zweitblick Runde 2). Bei einer Abweisung entsteht weder
  // Datei noch Verweis.
  handle('attachment:store', async (event, params) => {
    if (!params || typeof params !== 'object') return { ok: false, error: 'invalid-params' };
    const dokumentPfad = typeof params.dokumentPfad === 'string' ? params.dokumentPfad : '';
    const quellPfad = typeof params.quellPfad === 'string' ? params.quellPfad : '';
    const daten = params.daten;
    const vorschlagsName = typeof params.name === 'string' ? params.name : '';
    if (!quellPfad && !(daten instanceof Uint8Array) && !Buffer.isBuffer(daten)) {
      return { ok: false, error: 'invalid-source' };
    }

    const fenster = senderWindow(event);
    const area = areaOfWindow(fenster);
    const konfig = await resolveAttachmentsConfig(area);
    const ort = attachmentPath.loeseAblageOrt({
      dokumentPfad,
      bereichsWurzel: area ? area.rootPath : null,
      konfig,
    });
    if (!ort.ok) return { ok: false, error: ort.grund };
    // Review-Befund S1 vom 2026-11-22: Die Anmelde-Stelle prueft den Ordner des
    // Dokuments und einen mitgegebenen Namen; den Ablage-Ordner errechnet erst
    // dieser Handler aus der Anlagen-Einstellung, und er kann neben dem Ordner
    // des Dokuments oder in der Bereichs-Wurzel liegen. Er wird deshalb hier
    // gegen die geschuetzten Ordner geprueft, bevor etwas angelegt wird.
    const ordnerAbweisung = await checkTarget('attachment:store', ort.verzeichnis, 'create');
    if (ordnerAbweisung) return ordnerAbweisung;

    // Der Dateiname stammt entweder aus der mitgebrachten Datei oder wird aus
    // Dokumentname und Zeitstempel erzeugt.
    const ausQuelle = bereinigterQuellName(vorschlagsName, quellPfad);
    const basisName =
      ausQuelle ||
      attachmentPath.erzeugeAnlagenNamen({
        dokumentPfad,
        endung: typeof params.endung === 'string' ? params.endung : 'png',
      });

    try {
      await fs.mkdir(ort.verzeichnis, { recursive: true });
      // Belegte Namen EINMAL lesen statt je Kandidat zu statten; der Vergleich
      // laeuft case-insensitiv, weil das Windows-Dateisystem das auch tut und
      // ein nur in der Schreibweise abweichender Name sonst ueberschriebe.
      const vorhanden = new Set();
      try {
        for (const eintrag of await fs.readdir(ort.verzeichnis)) {
          vorhanden.add(eintrag.toLowerCase());
        }
      } catch {
        /* frisch angelegtes oder unlesbares Verzeichnis: nichts ist belegt */
      }
      const name = attachmentPath.freierDateiname({
        verzeichnis: ort.verzeichnis,
        name: basisName,
        existiert: (p) => vorhanden.has(path.basename(p).toLowerCase()),
      });
      if (!name) return { ok: false, error: 'kein-freier-name' };
      const ziel = path.join(ort.verzeichnis, name);
      // Doppelte Absicherung der Grenze: die Pfad-Rechnung hat sie bereits
      // geprueft, der Schreibvorgang prueft das Ergebnis erneut.
      if (!isInsideArea(ort.wurzel, ziel)) return { ok: false, error: 'ausserhalb-der-wurzel' };
      const zielAbweisung = await checkTarget('attachment:store', ziel, 'create');
      if (zielAbweisung) return zielAbweisung;
      // 4T-003181 (Epic 3E-000492): Die Kopf-Datei eines geteilten Dokuments
      // allein wäre keine Anlage, sondern ein Zeiger auf das Original ohne
      // dessen Folgeteile. Abgelegt wird deshalb der ganze Text ohne
      // Zuordnungs-Zeile; fehlt ein Teil, entsteht keine Anlage. Jede andere
      // Datei wird unverändert kopiert.
      const ganz = quellPfad ? await leseEigenstaendig(quellPfad) : null;
      if (ganz && !ganz.ok && ganz.code === 'parts-missing') {
        return { ok: false, error: 'parts-missing', fehlend: ganz.fehlend };
      }
      // 4T-003456: Ein Teil liegt nicht in UTF-8 vor; die Kopf-Datei allein wäre
      // keine Anlage. Eine ungeteilte Datei wird weiter Byte für Byte kopiert.
      if (ganz && ganz.code === KEIN_UTF8) return { ok: false, error: KEIN_UTF8 };
      // Jeder andere Lesefehler hält ebenso an: Ob die Datei zu einem geteilten
      // Dokument gehört, ist dann offen, und die Kopf-Datei allein darf nie
      // als Anlage liegen.
      if (ganz && !ganz.ok) return { ok: false, error: ganz.error || ganz.code };
      const text = await abgelegterText(ziel, ganz, quellPfad, daten);
      // Zweitblick Runde 2: Die Bereichs-Wurzel gilt nur für ein Ziel im
      // Bereich; sonst ist es die Wurzel des Ablage-Orts, wie ohne Bereich.
      // 4T-003401 (Antwort 199 der Steuerung vom 2026-12-23): Bereich ist der
      // innerste offene Bereich, der das Ziel enthält, nicht nur der des
      // Fensters. Liegt das Dokument in einem Unterordner eines anderen
      // offenen Bereichs, kennte die Sicht am Ordner des Dokuments dessen
      // Steckbrief nicht, und die Datei entstünde ohne «Definition ändern».
      const bereichDesZiels = offenerBereichDesZiels(area, ziel);
      const recht = await pruefeNeueDefinition({
        schutz: definitionsSchutz,
        pfad: ziel,
        text,
        bereichsWurzel: bereichDesZiels || ort.wurzel,
        t: (k) => tForWindow(fenster, k),
        indexAnstossen: indexAnstoss(event, bereichDesZiels, dokumentPfad, ziel),
      });
      if (recht) return recht;
      // Befund des Zweitblicks vom 2026-12-22: Ein Datensatz im Ordner einer
      // Kartei-Tabelle entsteht nicht ungeprüft (Regel der Workflow-Schritte).
      const kartei = await pruefeKarteiAblage({
        karteiWeichen,
        pfad: ziel,
        text,
        t: (k) => tForWindow(fenster, k),
      });
      if (kartei) return kartei;
      if (ganz && ganz.ok && ganz.geteilt) {
        await fs.writeFile(ziel, ganz.text, { encoding: 'utf8', flag: 'wx' });
      } else if (quellPfad) {
        // COPYFILE_EXCL: eine bestehende Datei bleibt unangetastet, falls
        // zwischen Namenssuche und Kopie jemand anders geschrieben hat.
        await fs.copyFile(quellPfad, ziel, fs.constants.COPYFILE_EXCL);
      } else {
        await fs.writeFile(ziel, Buffer.from(daten), { flag: 'wx' });
      }
      return {
        ok: true,
        pfad: ziel,
        name,
        verweis: attachmentPath.verweisPfad({ dokumentPfad, zielPfad: ziel }),
      };
    } catch (err) {
      if (err && err.code === 'EEXIST') return { ok: false, error: 'exists' };
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  // 4T-000791 (Epic 3E-000125): Konfigurations-Stand fuer den Einstellungs-Bereich
  // „Anlagen": globale Werte (Store) und Bereichs-Sektion (Bereichsdatei).
  // hasArea/areaName steuern die Bereichs-Gruppe der UI (Muster
  // templates:getConfig).
  handle('attachments:getConfig', async (event) => {
    const area = areaOfWindow(senderWindow(event));
    const areaConfig = area ? await readAreaAttachmentsConfig(area.rootPath) : undefined;
    return {
      ok: true,
      hasArea: !!area,
      areaName: area ? area.name : null,
      global: attachmentPath.normalisiereAnlagenKonfig({
        form: store ? store.get('attachments.form') : null,
        ordnername: store ? store.get('attachments.folder') : null,
      }),
      // Die Bereichs-Sektion bleibt ABSICHTLICH un-normalisiert: Ihr Fehlen ist
      // der Wert „Wie allgemein" und darf nicht zur Voreinstellung normalisiert
      // werden, sonst waere die Uebersteuerung nicht mehr abwaehlbar.
      area: areaConfig || null,
    };
  });

  // 4T-000791: globale Anlagen-Einstellung schreiben.
  handle('attachments:setGlobalConfig', async (_event, config) => {
    if (!store) return { ok: false, error: 'no store' };
    const normalisiert = attachmentPath.normalisiereAnlagenKonfig(config);
    store.set('attachments.form', normalisiert.form);
    store.set('attachments.folder', normalisiert.ordnername);
    return { ok: true };
  });

  // 4T-000791: attachments-Sektion der Bereichsdatei schreiben (config = Objekt)
  // bzw. entfernen (config = null, also „Wie allgemein"). Muster
  // templates:setAreaConfig: die Bereichsdatei entsteht erst beim ersten
  // tatsaechlichen Setzen, eine defekte Bereichsdatei wird nie ueberschrieben.
  handle('attachments:setAreaConfig', async (event, config) => {
    const area = areaOfWindow(senderWindow(event));
    if (!area) return { ok: false, error: 'no area' };
    try {
      // 4T-002946 (Weg W17): Lesen, Vergleichen und Schreiben über den einen
      // Schreiber; hier steht nur die Änderung am übergebenen Behälter, ohne
      // Wirkung nach außen.
      const normalisiert = config ? attachmentPath.normalisiereAnlagenKonfig(config) : null;
      const ergebnis = await aendereBereichsEinstellungen(area.rootPath, (container, { neu }) => {
        // 4T-002528: Was diese Fassung im Abschnitt nicht kennt, bleibt stehen.
        abschnittSetzen(
          container.settings,
          'attachments',
          normalisiert,
          attachmentPath.normalisiereAnlagenKonfig,
        );
        if (neu && !normalisiert) return null; // nichts gesetzt und keine Datei: nichts anzulegen
        return container;
      });
      if (!ergebnis.ok) return ergebnis;
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  // 4T-000790 (Epic 3E-000125): Eine Anlage in der Standardanwendung oeffnen.
  //
  // Bewusst ein EIGENER Kanal mit shell.openPath statt einer Lockerung von
  // 'shell:openExternal'. Dessen Beschraenkung auf http/https schuetzt einen
  // anderen Weg (Links aus Dokument-Inhalt ins Netz), und dort bleibt eine
  // file://-URL unerwuenscht. Zwei Grenzen (PO-Festlegung 2026-07-29):
  //
  //   1. Nur innerhalb der geltenden Wurzel — Bereich, sonst Ordner des
  //      Dokuments. Fremder Markdown-Inhalt gilt als nicht vertrauenswuerdig
  //      (Entwicklungsrichtlinien); ohne diese Grenze koennte ein zugespieltes
  //      Dokument auf jede lesbare Datei des Rechners zeigen.
  //   2. Ausfuehrbare Endungen erst nach Rueckfrage mit Name und vollem Pfad,
  //      weil sichtbarer Linktext und tatsaechliches Ziel auseinanderfallen
  //      koennen.
  handle('attachment:open', async (event, params) => {
    if (!params || typeof params !== 'object') return { ok: false, error: 'invalid-params' };
    const zielPfad = typeof params.pfad === 'string' ? params.pfad : '';
    const dokumentPfad = typeof params.dokumentPfad === 'string' ? params.dokumentPfad : '';
    if (!zielPfad) return { ok: false, error: 'invalid-params' };

    const owner = senderWindow(event);
    const area = areaOfWindow(owner);
    const wurzel = area ? area.rootPath : dokumentPfad ? path.dirname(dokumentPfad) : '';
    if (!wurzel || !isInsideArea(wurzel, zielPfad)) {
      return { ok: false, error: 'ausserhalb-der-wurzel' };
    }

    try {
      const stat = await fs.stat(zielPfad);
      if (!stat.isFile()) return { ok: false, error: 'kein-file' };
    } catch {
      return { ok: false, error: 'nicht-gefunden' };
    }

    if (attachmentPath.istAusfuehrbareEndung(zielPfad)) {
      const t = (k) => tForWindow(owner, k);
      const antwort = await dialog.showMessageBox(owner || undefined, {
        type: 'warning',
        title: t('attachments.confirmExecutable.title'),
        message: t('attachments.confirmExecutable.message').replace(
          '{name}',
          path.basename(zielPfad),
        ),
        detail: zielPfad,
        buttons: [
          t('attachments.confirmExecutable.confirm'),
          t('attachments.confirmExecutable.cancel'),
        ],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
      });
      if (antwort.response !== 0) return { ok: false, error: 'abgebrochen' };
    }

    // shell.openPath liefert bei Misserfolg eine nicht-leere Fehlermeldung.
    const fehler = await shell.openPath(zielPfad);
    if (fehler) return { ok: false, error: fehler };
    return { ok: true };
  });
}

module.exports = { registerAttachmentsIpc };
