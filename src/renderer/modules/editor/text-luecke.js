// 4T-003450 (Epic 3E-000492): Der Editor eines Reiters, dessen geteiltes
// Dokument schon beim Laden unvollständig war (`textUnvollstaendig`,
// app/teil-zustand.js), nimmt keine Text-Änderung an.
//
// `EditorState.readOnly` hält nur die Eingabe auf. Eine Änderung aus dem
// Programm, etwa das Abhaken in der Lese-Ansicht oder in einer Abfrage, geht
// daran vorbei. Der Text eines solchen Reiters lässt sich aber weder speichern
// noch unter anderem Namen ablegen; jede Änderung wäre beim Schließen verloren.
// Der Filter sitzt deshalb an der einen Stelle, durch die alle Änderungen des
// Editors laufen. Die Stellen, an denen ein Anwender klickt, zeigen zusätzlich
// den Hinweis (`weiseTextLueckeAb` in tabs/tabs.js).
import { Annotation, EditorState } from '@codemirror/state';

/** Kennzeichnet den Abgleich des Editors mit dem Reiter; er muss durchgehen. */
export const reiterAbgleich = Annotation.define();

const nurAbgleich = EditorState.changeFilter.of((tr) => tr.annotation(reiterAbgleich) === true);

/**
 * Der Schreibschutz des Editors für einen Reiter; ohne Reiter gesperrt.
 *
 * @param {object|null} tab Reiter oder null.
 * @returns {import('@codemirror/state').Extension}
 */
export function schreibschutzFuer(tab) {
  if (tab && tab.textUnvollstaendig) return [EditorState.readOnly.of(true), nurAbgleich];
  return EditorState.readOnly.of(!tab || !tab.editMode);
}
