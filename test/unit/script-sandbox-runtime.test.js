// 4T-000412 (Epic 3E-000078): Laufzeit der Skript-Sandbox (Inline-Skript in
// src/renderer/script-sandbox.html). Der Test extrahiert das Skript aus dem
// Trägerdokument und führt es gegen Stubs aus (window plus Worker/Blob/URL —
// die Ausführung lebt seit dem 4T-000416-Befund in einem Blob-Worker, der
// Fake-Worker evaluiert dessen Quelltext im Test-Prozess) — geprüft werden
// Protokoll-Validierung (Schema, Port-Pflicht, Einmaligkeit), Ausführung,
// pq-Ausgabe-Normalisierung und der Fehler-Pfad mit Zeilennummer. Die echte
// Isolation (CSP, opake Origin, Worker-Thread) weist die E2E-Suite nach
// (test/e2e/funktionen/skript-bloecke.spec.js).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.join(dir, '../../src/renderer/script-sandbox.html'), 'utf8');

function extractRuntimeSource() {
  const m = /<script>([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error('Inline-Skript in script-sandbox.html nicht gefunden');
  return m[1];
}

// Worker-Stub: URL.createObjectURL reicht den Blob-Quelltext durch; der
// Fake-Worker evaluiert ihn mit einem self-Stub und stellt postMessage in
// beide Richtungen asynchron zu (queueMicrotask, wie echte Worker-Kanäle).
class FakeBlob {
  constructor(parts) {
    this.source = (parts || []).join('');
  }
}

const fakeURL = { createObjectURL: (blob) => blob.source };

class FakeWorker {
  constructor(source) {
    this.onmessage = null;
    this.onerror = null;
    this._self = {
      onmessage: null,
      postMessage: (msg) => {
        queueMicrotask(() => {
          if (typeof this.onmessage === 'function') this.onmessage({ data: msg });
        });
      },
    };
    // Quelltext ist '(function workerMain(){…})();' — mit self-Stub ausführen.
    new Function('self', source)(this._self);
  }
  postMessage(msg) {
    queueMicrotask(() => {
      if (typeof this._self.onmessage === 'function') this._self.onmessage({ data: msg });
    });
  }
  terminate() {}
}

// Baut eine frische Laufzeit-Instanz: window-Stub fängt den message-Listener,
// der Port-Stub sammelt die Antworten.
function createRuntime() {
  const listeners = [];
  const fakeWindow = {
    addEventListener: (type, fn) => listeners.push({ type, fn }),
  };
  new Function('window', 'Worker', 'Blob', 'URL', extractRuntimeSource())(
    fakeWindow,
    FakeWorker,
    FakeBlob,
    fakeURL,
  );
  const messageListeners = listeners.filter((l) => l.type === 'message');
  expect(messageListeners.length).toBe(1);
  const received = [];
  const port = { postMessage: (msg) => received.push(msg) };
  const deliver = (data, ports) => messageListeners[0].fn({ data, ports });
  return { deliver, port, received };
}

// Ausführung ist Promise-basiert; kurz auf die Microtask-Queue warten.
async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('script-sandbox Laufzeit — Protokoll-Validierung (4T-000412)', () => {
  it('führt einen gültigen Run-Auftrag aus und liefert die Ausgabe über den Port', async () => {
    const { deliver, port, received } = createRuntime();
    deliver({ type: 'pm-script-run', script: 'pq.out("Hallo " + (1 + 2));', data: null }, [port]);
    await settle();
    expect(received).toEqual([
      { type: 'result', output: [{ kind: 'text', text: 'Hallo 3' }], value: null },
    ]);
  });

  it('ignoriert Nachrichten ohne erwartetes Schema (Typ, Skript-String, Port)', async () => {
    const { deliver, port, received } = createRuntime();
    deliver(null, [port]);
    deliver({ type: 'anderer-typ', script: 'pq.out(1);' }, [port]);
    deliver({ type: 'pm-script-run', script: 42 }, [port]);
    deliver({ type: 'pm-script-run', script: 'pq.out(1);' }, []); // kein Port
    deliver({ type: 'pm-script-run', script: 'pq.out(1);' }, undefined);
    await settle();
    expect(received).toEqual([]);
    // Nach den ungültigen Nachrichten akzeptiert die Laufzeit weiterhin den
    // ersten gültigen Auftrag (started wurde nie gesetzt).
    deliver({ type: 'pm-script-run', script: 'pq.out("ok");', data: null }, [port]);
    await settle();
    expect(received.length).toBe(1);
    expect(received[0].type).toBe('result');
  });

  it('verarbeitet nur den ersten gültigen Auftrag (eine Instanz = ein Lauf)', async () => {
    const { deliver, port, received } = createRuntime();
    deliver({ type: 'pm-script-run', script: 'pq.out("eins");', data: null }, [port]);
    deliver({ type: 'pm-script-run', script: 'pq.out("zwei");', data: null }, [port]);
    await settle();
    expect(received.length).toBe(1);
    expect(received[0].output).toEqual([{ kind: 'text', text: 'eins' }]);
  });

  it('meldet Syntax-Fehler des Skripts als error-Nachricht', async () => {
    const { deliver, port, received } = createRuntime();
    deliver({ type: 'pm-script-run', script: 'das ist kein JavaScript(', data: null }, [port]);
    await settle();
    expect(received.length).toBe(1);
    expect(received[0].type).toBe('error');
    expect(typeof received[0].message).toBe('string');
    expect(received[0].message.length).toBeGreaterThan(0);
  });

  it('meldet Laufzeit-Fehler mit Meldung und Skript-Zeile', async () => {
    const { deliver, port, received } = createRuntime();
    const script = 'const a = 1;\nthrow new Error("kaputt");';
    deliver({ type: 'pm-script-run', script, data: null }, [port]);
    await settle();
    expect(received.length).toBe(1);
    expect(received[0].type).toBe('error');
    expect(received[0].message).toBe('kaputt');
    expect(received[0].line).toBe(2);
  });

  it('Nutzer-Skripte laufen strikt (implizite Globals werfen)', async () => {
    const { deliver, port, received } = createRuntime();
    deliver({ type: 'pm-script-run', script: 'undeklariert = 1;', data: null }, [port]);
    await settle();
    expect(received.length).toBe(1);
    expect(received[0].type).toBe('error');
  });

  it('wartet auf ein zurückgegebenes Promise, bevor das Ergebnis gemeldet wird', async () => {
    const { deliver, port, received } = createRuntime();
    const script = 'return Promise.resolve().then(function () { pq.out("später"); });';
    deliver({ type: 'pm-script-run', script, data: null }, [port]);
    await settle();
    expect(received).toEqual([
      { type: 'result', output: [{ kind: 'text', text: 'später' }], value: null },
    ]);
  });
});

// 4T-002465 (Epic 3E-000367, Story 4S-001149): Der Skript-Schritt eines
// Workflows liest den Rückgabe-Wert; die Lese-Schnittstelle hat keinen
// Schreibweg (Sicherheits-Zusicherung des Tasks, AK3).
describe('script-sandbox Laufzeit — Rückgabe-Wert und kein Schreibweg (4T-002465)', () => {
  async function run(script, data = null) {
    const { deliver, port, received } = createRuntime();
    deliver({ type: 'pm-script-run', script, data }, [port]);
    await settle();
    expect(received.length).toBe(1);
    return received[0];
  }

  it('liefert Text, Zahl und Wahrheitswert als value, auch aus einem Promise', async () => {
    expect((await run('return "drei";')).value).toBe('drei');
    expect((await run('return 1 + 2;')).value).toBe(3);
    expect((await run('return false;')).value).toBe(false);
    expect((await run('return Promise.resolve(true);')).value).toBe(true);
  });

  it('macht undefined, Objekte, Funktionen und NaN zu null', async () => {
    for (const script of [
      'pq.out(1);',
      'return {a: 1};',
      'return function () {};',
      'return 0/0;',
    ]) {
      const antwort = await run(script);
      expect(antwort.type).toBe('result');
      expect(antwort.value).toBeNull();
    }
  });

  it('die Lese-Schnittstelle besteht aus genau den lesenden und ausgebenden Bausteinen', async () => {
    const antwort = await run('return Object.keys(pq).sort().join(",");');
    expect(antwort.value).toBe(
      [
        'blocks',
        'current',
        'date',
        'dur',
        'el',
        'file',
        'indexStatus',
        'link',
        'list',
        'md',
        'out',
        'pages',
        'sort',
        'table',
        'version',
      ].join(','),
    );
  });

  it('jeder Schreibversuch scheitert als Fehler des Skripts', async () => {
    const versuche = [
      'pq.write("Liste.md", "x");',
      'pq.setProperty("Liste.md", "status", "x");',
      'window.api.writeFile("Liste.md", "x");',
      'api.writeFile("Liste.md", "x");',
      'document.body.textContent = "x";',
    ];
    for (const script of versuche) {
      const antwort = await run(script);
      expect(antwort.type).toBe('error');
      expect(antwort.message.length).toBeGreaterThan(0);
    }
  });

  it('Änderungen an den gelesenen Seiten bleiben in der Sandbox (Kopie)', async () => {
    const data = {
      status: 'ready',
      pages: [{ props: { status: 'offen' }, file: { name: 'Liste', path: 'Liste.md' } }],
      blocks: [],
    };
    const antwort = await run('pq.pages()[0].status = "erledigt"; return "ok";', data);
    expect(antwort.value).toBe('ok');
    expect(data.pages[0].props.status).toBe('offen');
  });
});

describe('script-sandbox Laufzeit — pq-Ausgabe-Normalisierung (4T-000412)', () => {
  async function runScript(script) {
    const { deliver, port, received } = createRuntime();
    deliver({ type: 'pm-script-run', script, data: null }, [port]);
    await settle();
    expect(received.length).toBe(1);
    expect(received[0].type).toBe('result');
    return received[0].output;
  }

  it('pq.out normalisiert Strings, Zahlen und Arrays zu Text-Knoten', async () => {
    const output = await runScript('pq.out("a", 1, [true, "b"]);');
    expect(output).toEqual([
      { kind: 'text', text: 'a' },
      { kind: 'text', text: '1' },
      { kind: 'text', text: 'true' },
      { kind: 'text', text: 'b' },
    ]);
  });

  it('pq.el baut ohne Emit; Attribute werden zu Strings', async () => {
    const output = await runScript(
      'pq.out(pq.el("p", ["Hallo ", pq.el("strong", "Welt")], { class: "k", num: 5 }));',
    );
    expect(output).toEqual([
      {
        kind: 'el',
        tag: 'p',
        attrs: { class: 'k', num: '5' },
        children: [
          { kind: 'text', text: 'Hallo ' },
          { kind: 'el', tag: 'strong', attrs: {}, children: [{ kind: 'text', text: 'Welt' }] },
        ],
      },
    ]);
  });

  it('pq.list emittiert und normalisiert verschachtelte Einträge', async () => {
    const output = await runScript(
      'pq.list(["flach", { content: "Wurzel", children: ["Kind"] }]);',
    );
    expect(output).toEqual([
      {
        kind: 'list',
        items: [
          { content: [{ kind: 'text', text: 'flach' }], children: [] },
          {
            content: [{ kind: 'text', text: 'Wurzel' }],
            children: [{ content: [{ kind: 'text', text: 'Kind' }], children: [] }],
          },
        ],
      },
    ]);
  });

  it('pq.table emittiert Kopf und Zeilen als Segment-Zellen', async () => {
    const output = await runScript('pq.table(["A"], [["1"], ["2"]]);');
    expect(output).toEqual([
      {
        kind: 'table',
        headers: [[{ kind: 'text', text: 'A' }]],
        rows: [[[{ kind: 'text', text: '1' }]], [[{ kind: 'text', text: '2' }]]],
      },
    ]);
  });

  it('pq.link und pq.md bauen serialisierbare Knoten', async () => {
    const output = await runScript('pq.out(pq.link("/p/A.md", "A"), pq.md("**fett**"));');
    expect(output).toEqual([
      { kind: 'link', path: '/p/A.md', label: 'A' },
      { kind: 'md', text: '**fett**' },
    ]);
  });
});

// 4T-000413 (Epic 3E-000078): Daten-Seite der pq-API gegen einen fixen Snapshot
// (Form wie backlinks.scriptDataFor: pages mit props/file, blocks, current).
describe('script-sandbox Laufzeit — pq-Daten-API (4T-000413)', () => {
  const SNAPSHOT = {
    status: 'ready',
    current: 'C:/raum/Start.md',
    pages: [
      {
        props: { bereich: 'Privat', prio: '2' },
        file: {
          name: 'Start',
          folder: '',
          path: 'Start.md',
          absPath: 'C:/raum/Start.md',
          tags: ['projekt/alpha'],
          aliases: [],
          inlinks: [],
          outlinks: [{ path: 'C:/raum/Ordner/Alpha.md', name: 'Alpha' }],
        },
      },
      {
        props: { bereich: 'Privat', prio: '1' },
        file: {
          name: 'Alpha',
          folder: 'Ordner',
          path: 'Ordner/Alpha.md',
          absPath: 'C:/raum/Ordner/Alpha.md',
          tags: [],
          aliases: [],
          inlinks: [{ path: 'C:/raum/Start.md', name: 'Start' }],
          outlinks: [],
        },
      },
    ],
    blocks: [
      {
        file: { path: 'Ordner/Alpha.md', absPath: 'C:/raum/Ordner/Alpha.md', name: 'Alpha' },
        anchor: 'abc',
        values: { status: 'offen' },
        updatedMs: 1000,
      },
    ],
  };

  async function runScript(script, data) {
    const { deliver, port, received } = createRuntime();
    deliver({ type: 'pm-script-run', script, data: data === undefined ? SNAPSHOT : data }, [port]);
    await settle();
    expect(received.length).toBe(1);
    expect(received[0].type).toBe('result');
    return received[0].output;
  }

  function texts(output) {
    return output.map((n) => n.text);
  }

  it('pq.pages(): alle Seiten; Frontmatter-Felder flach, file.* implizit', async () => {
    const output = await runScript(
      'var p = pq.pages(); pq.out(p.length, p[0].bereich, p[0].file.name);',
    );
    expect(texts(output)).toEqual(['2', 'Privat', 'Start']);
  });

  it('pq.pages("#tag"): Tag-Quelle inklusive Hierarchie-Präfix', async () => {
    const output = await runScript(
      'pq.out(pq.pages("#projekt").length, pq.pages("#projekt/alpha").length, pq.pages("#anderes").length);',
    );
    expect(texts(output)).toEqual(['1', '1', '0']);
  });

  it('pq.pages("Ordner"): Ordner-Quelle relativ zur Wurzel', async () => {
    const output = await runScript(
      'pq.out(pq.pages("Ordner").map(function (p) { return p.file.name; }).join(","));',
    );
    expect(texts(output)).toEqual(['Alpha']);
  });

  it('pq.pages("[[Alpha]]"): Seiten mit ausgehendem Link auf das Ziel', async () => {
    const output = await runScript(
      'pq.out(pq.pages("[[Alpha]]").map(function (p) { return p.file.name; }).join(","), pq.pages("[[Start]]").length);',
    );
    expect(texts(output)).toEqual(['Start', '0']);
  });

  it('pq.current() und pq.file() lösen über Pfad und Namen auf', async () => {
    const output = await runScript(
      'pq.out(pq.current().file.name, pq.file("Ordner/Alpha.md").file.name, pq.file("alpha").file.name, pq.file("Fehlt") === null);',
    );
    expect(texts(output)).toEqual(['Start', 'Alpha', 'Alpha', 'true']);
  });

  it('pq.blocks(): aktive Block-Metadaten, Quelle filtert über die Seite', async () => {
    const output = await runScript(
      'var b = pq.blocks(); pq.out(b.length, b[0].anchor, b[0].values.status, pq.blocks("Ordner").length, pq.blocks("#projekt").length);',
    );
    expect(texts(output)).toEqual(['1', 'abc', 'offen', '1', '0']);
  });

  // 4T-003182: Ein Block im Teil eines geteilten Dokuments trägt den Pfad
  // seines Teils und in file.dokument die Kopf-Datei; der Abzug führt für den
  // Teil keine eigene Seite, die Quelle filtert über die Seite der Kopf-Datei.
  it('pq.blocks(): ein Block im Teil gehört zur Seite seiner Kopf-Datei (4T-003182)', async () => {
    const teilBlock = (dokument) => ({
      file: {
        path: 'Ordner/Alpha•part-00002.md',
        absPath: 'C:/raum/Ordner/Alpha•part-00002.md',
        name: 'Alpha•part-00002',
        ...(dokument ? { dokument } : {}),
      },
      anchor: 'teil',
      values: { status: 'hinten' },
      updatedMs: 2000,
    });
    const skript =
      'pq.out(pq.blocks().length, pq.blocks("Ordner").length, pq.blocks("#projekt").length, pq.link(pq.blocks()[0]));';
    const mit = await runScript(skript, {
      ...SNAPSHOT,
      blocks: [teilBlock('C:/raum/Ordner/Alpha.md')],
    });
    expect(texts(mit).slice(0, 3)).toEqual(['1', '1', '0']);
    // Das Sprungziel bleibt der Teil mit dem Anker, nicht die Kopf-Datei.
    expect(mit[3]).toMatchObject({
      kind: 'link',
      path: 'C:/raum/Ordner/Alpha•part-00002.md',
      anchor: 'teil',
    });
    const ohne = await runScript(skript.replace(', pq.link(pq.blocks()[0])', ''), {
      ...SNAPSHOT,
      blocks: [teilBlock(null)],
    });
    expect(texts(ohne)).toEqual(['0', '0', '0']);
  });

  it('pq.link() löst Seiten-Objekte, Namen und Block-Ziele auf', async () => {
    const output = await runScript(
      'pq.out(pq.link(pq.file("Alpha")), pq.link("alpha", "Anzeige"), pq.link(pq.blocks()[0]));',
    );
    expect(output).toEqual([
      { kind: 'link', path: 'C:/raum/Ordner/Alpha.md', label: 'Alpha' },
      { kind: 'link', path: 'C:/raum/Ordner/Alpha.md', label: 'Anzeige' },
      { kind: 'link', path: 'C:/raum/Ordner/Alpha.md', label: 'Alpha#^abc', anchor: 'abc' },
    ]);
  });

  it('ohne Snapshot (data null): Datenfunktionen liefern leer, indexStatus none', async () => {
    const output = await runScript(
      'pq.out(pq.pages().length, pq.blocks().length, pq.current() === null, pq.indexStatus);',
      null,
    );
    expect(texts(output)).toEqual(['0', '0', 'true', 'none']);
  });

  it('pq.date: ISO-Formen lokal, ungültige Werte null', async () => {
    const output = await runScript(
      'pq.out(pq.date("2026-07-09").getFullYear(), pq.date("2026-07-09 14:30").getHours(), pq.date("kein datum") === null);',
    );
    expect(texts(output)).toEqual(['2026', '14', 'true']);
  });

  it('pq.dur: Einheiten der Abfrage-Sprache, ungültige Werte null', async () => {
    const output = await runScript(
      'pq.out(pq.dur("7 days"), pq.dur("1h 30min"), pq.dur("3 blubb") === null);',
    );
    expect(texts(output)).toEqual([String(7 * 86400000), String(5400000), 'true']);
  });

  it('pq.sort: Selektor-String mit Pfad, typ-gerecht, desc-Schalter', async () => {
    const output = await runScript(
      'var byPrio = pq.sort(pq.pages(), "prio");' +
        'var byNameDesc = pq.sort(pq.pages(), function (p) { return p.file.name; }, true);' +
        'pq.out(byPrio.map(function (p) { return p.file.name; }).join(","), byNameDesc.map(function (p) { return p.file.name; }).join(","));',
    );
    expect(texts(output)).toEqual(['Alpha,Start', 'Start,Alpha']);
  });

  it('Referenz-Fall des PO: rekursiver Link-Baum über outlinks als verschachtelte Liste', async () => {
    const script = [
      'function baum(page, gesehen) {',
      '  return {',
      '    content: pq.link(page),',
      '    children: page.file.outlinks',
      '      .map(function (l) { return pq.file(l.path); })',
      '      .filter(function (p) { return p && gesehen.indexOf(p.file.absPath) < 0; })',
      '      .map(function (p) { return baum(p, gesehen.concat([p.file.absPath])); }),',
      '  };',
      '}',
      'var start = pq.current();',
      'pq.list([baum(start, [start.file.absPath])]);',
    ].join('\n');
    const output = await runScript(script);
    expect(output.length).toBe(1);
    const root = output[0];
    expect(root.kind).toBe('list');
    expect(root.items[0].content[0]).toEqual({
      kind: 'link',
      path: 'C:/raum/Start.md',
      label: 'Start',
    });
    expect(root.items[0].children[0].content[0]).toEqual({
      kind: 'link',
      path: 'C:/raum/Ordner/Alpha.md',
      label: 'Alpha',
    });
  });
});

describe('script-sandbox Laufzeit — pq-Knoten-Details', () => {
  async function runScript(script) {
    const { deliver, port, received } = createRuntime();
    deliver({ type: 'pm-script-run', script, data: null }, [port]);
    await settle();
    expect(received.length).toBe(1);
    expect(received[0].type).toBe('result');
    return received[0].output;
  }

  it('pq.link ohne Snapshot lässt Pfade unverändert', async () => {
    const output = await runScript('pq.out(pq.link("/p/A.md", "A"), pq.md("**fett**"));');
    expect(output).toEqual([
      { kind: 'link', path: '/p/A.md', label: 'A' },
      { kind: 'md', text: '**fett**' },
    ]);
  });
});

// 4T-002126 (Epic 3E-000345): Vorlagen-Ausschluss in pq.pages und pq.blocks mit
// derselben Regel wie die Abfrage (Story 4S-000327). Der Abzug trägt den
// Vorlagen-Ordner wurzel-relativ (templatesFolder, Form wie scriptDataFor); er
// liegt eine Ebene tief, damit «übergeordneter Ordner» ein eigener Fall ist.
describe('script-sandbox Laufzeit — Vorlagen-Ausschluss (4T-002126)', () => {
  function page(name, folder, tags, outlinks) {
    const rel = folder ? `${folder}/${name}.md` : `${name}.md`;
    return {
      props: {},
      file: {
        name,
        folder,
        path: rel,
        absPath: `C:/raum/${rel}`,
        tags,
        aliases: [],
        inlinks: [],
        outlinks,
      },
    };
  }
  function block(name, folder, anchor) {
    const rel = folder ? `${folder}/${name}.md` : `${name}.md`;
    return {
      file: { path: rel, absPath: `C:/raum/${rel}`, name },
      anchor,
      values: {},
      updatedMs: 1,
    };
  }
  const zuAlpha = [{ path: 'C:/raum/Alpha.md', name: 'Alpha' }];
  const snapshotMit = (templatesFolder, current) => ({
    status: 'ready',
    current: current || 'C:/raum/Start.md',
    templatesFolder,
    pages: [
      page('Start', '', ['projekt'], zuAlpha),
      page('Alpha', '', [], []),
      page('Vorlage', 'Meta/Vorlagen', ['projekt'], zuAlpha),
      page('Tief', 'Meta/Vorlagen/Unter', [], []),
      page('Nachbar', 'Meta/Vorlagen2', [], []),
    ],
    blocks: [
      block('Vorlage', 'Meta/Vorlagen', 'v1'),
      block('Tief', 'Meta/Vorlagen/Unter', 't1'),
      block('Nachbar', 'Meta/Vorlagen2', 'n1'),
    ],
  });

  async function run(script, data) {
    const { deliver, port, received } = createRuntime();
    deliver({ type: 'pm-script-run', script, data }, [port]);
    await settle();
    expect(received.length).toBe(1);
    expect(received[0].type).toBe('result');
    return received[0].output.map((n) => n.text);
  }
  // Namen der Seiten (bzw. Anker der Blöcke) je Aufruf, als ein Text-Knoten.
  const seiten = (arg) =>
    `pq.out(pq.pages(${arg}).map(function (p) { return p.file.name; }).join(","));`;
  const anker = (arg) =>
    `pq.out(pq.blocks(${arg}).map(function (b) { return b.anchor; }).join(","));`;
  const MIT = snapshotMit('Meta/Vorlagen');

  it('pq.pages und pq.blocks ohne Quelle liefern keine Vorlagen, samt Unterordner (AK3)', async () => {
    expect(await run(seiten('') + anker(''), MIT)).toEqual(['Start,Alpha,Nachbar', 'n1']);
  });

  it('Schlagwort-, Verweis- und übergeordnete Ordner-Quelle geben nichts frei (AK3)', async () => {
    expect(
      await run(
        seiten('"#projekt"') + seiten('"[[Alpha]]"') + seiten('"Meta"') + anker('"Meta"'),
        MIT,
      ),
    ).toEqual(['Start', 'Start', 'Nachbar', 'n1']);
    // Gegenprobe ohne Ordner: dieselben Quellen träfen die Vorlage.
    expect(await run(seiten('"#projekt"') + seiten('"Meta"'), snapshotMit(null))).toEqual([
      'Start,Vorlage',
      'Vorlage,Tief,Nachbar',
    ]);
  });

  it('Präfix-Nachbar ist keine Vorlage und nennt den Vorlagen-Ordner nicht (AK3)', async () => {
    expect(await run(seiten('"Meta/Vorlagen2"'), MIT)).toEqual(['Nachbar']);
  });

  it('Ordner-Quelle auf den Vorlagen-Ordner oder einen Unterordner liefert genau deren Inhalt (AK3)', async () => {
    const script =
      seiten('"Meta/Vorlagen"') +
      seiten('"Meta/Vorlagen/Unter"') +
      seiten('"/meta/vorlagen/"') +
      anker('"Meta/Vorlagen"') +
      anker('"Meta/Vorlagen/Unter"');
    expect(await run(script, MIT)).toEqual(['Vorlage,Tief', 'Tief', 'Vorlage,Tief', 'v1,t1', 't1']);
  });

  it('pq.file, pq.current und pq.link finden eine Vorlage beim Namen (AK3)', async () => {
    const data = snapshotMit('Meta/Vorlagen', 'C:/raum/Meta/Vorlagen/Vorlage.md');
    const output = await run(
      'pq.out(pq.file("Vorlage").file.name, pq.current().file.name, pq.link("Tief").path);',
      data,
    );
    expect(output).toEqual(['Vorlage', 'Vorlage', 'C:/raum/Meta/Vorlagen/Unter/Tief.md']);
  });

  it('ohne Vorlagen-Ordner (Erweiterung aus, keiner gewählt) wird nichts ausgeschlossen (AK4)', async () => {
    const alle = ['Start,Alpha,Vorlage,Tief,Nachbar', 'v1,t1,n1'];
    expect(await run(seiten('') + anker(''), snapshotMit(null))).toEqual(alle);
    const ohneFeld = snapshotMit(null);
    delete ohneFeld.templatesFolder;
    expect(await run(seiten('') + anker(''), ohneFeld)).toEqual(alle);
  });

  it('Vorlagen-Ordner gleich der Wurzel: ohne Quelle nichts, eine Ordner-Quelle gibt frei', async () => {
    expect(await run(seiten('') + seiten('"Meta/Vorlagen"'), snapshotMit(''))).toEqual([
      '',
      'Vorlage,Tief',
    ]);
  });
});
