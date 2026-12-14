// Al posto di Firebase, per la pagina di gioco dello stand dell'agente IA (stand-gioco.html):
// i giochi riservati non sono su Firestore, li dà la funzione dello stand (/stand/api/), solo al
// browser che ha fatto l'accesso con l'account "stand" (cookie). Niente lobby, niente statistiche
// su Firestore: le mosse vanno alla funzione tramite traccia.js.
// Stessi nomi delle funzioni di Firestore usate da game.html. Codice semplice: deve girare anche
// sugli schermi Samsung (Chromium 85).
export const db = {};
export function doc(_db, coll, id) { return { coll: coll, id: id }; }
export function collection(_db, coll) { return { coll: coll }; }
function snap(id, data) {
    return { id: id, exists: function () { return data != null; }, data: function () { return data == null ? undefined : data; } };
}
function leggi(url) {
    return fetch(url, { cache: 'no-store', credentials: 'same-origin' }).then(function (r) {
        if (r.status === 404) return null;
        if (r.status === 403) throw new Error('Accesso dello stand scaduto: rientrare con l\'account stand.');
        if (!r.ok) throw new Error('Errore ' + r.status + ' su ' + url);
        return r.json();
    });
}
export function getDoc(ref) {
    if (ref.coll !== 'activities') return Promise.resolve(snap(ref.id, null));
    return leggi('/stand/api/activities/' + encodeURIComponent(ref.id) + '.json')
        .then(function (d) { return snap(ref.id, d); });
}
export function getDocs() {
    return Promise.resolve({ docs: [], empty: true, size: 0, forEach: function () {} });
}
export function addDoc() { return Promise.resolve({ id: 'stand' }); }
export function setDoc() { return Promise.resolve(); }
export function onSnapshot() { return function () {}; }
