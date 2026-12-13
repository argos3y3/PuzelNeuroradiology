// Registro delle mosse di gioco, per le statistiche dei tavoli (challenge e stand dell'agente IA).
//
// Si accende solo se la pagina dice dove mandare le mosse:
//     <meta name="anatomiadi-traccia" content="/registra/eventi">
// Lo aggiungono le copie di game.html servite dal mini PC: sul sito pubblico non parte niente.
//
// Le domande ("voci") hanno gli stessi identificativi degli item dell'API dell'agente:
// "1".."N" e, a seconda del gioco, "hidden", "intruder", "final". Nel Filippino il numero è la
// posizione della riga nel gioco salvato, non quella mostrata (le righe vengono mescolate).
//
// Eventi: inizio, voci (le domande del gioco), voce (domanda scelta), tentativo (risposta che il
// gioco controlla: giusta = verde), lettera/risolta/persa (Il tempo è tiranno), soluzione,
// fine (vinta, persa, tempo_scaduto), uscita (pagina lasciata prima della fine).
// Ogni evento ha n (progressivo) e t (millisecondi dall'inizio della partita).
// Le mosse restano sul mini PC: a schermo non si vede niente.
//
// Codice ES2019 senza moduli: gira anche sugli schermi Samsung (Chromium 85).
(function () {
    'use strict';
    var meta = document.querySelector('meta[name="anatomiadi-traccia"]');
    var dest = meta ? meta.getAttribute('content') : '';
    var LOTTO = 50;          // eventi per invio
    var MAX_CODA = 3000;     // se il mini PC non risponde a lungo, oltre questi si perdono i più vecchi
    var partita = null, t0 = 0, seq = 0;
    var coda = [], inVolo = false, timer = null;
    var corrente = null, finita = false, chiusa = false;

    function ora() { return Math.round(performance.now() - t0); }

    function nuovoId() {
        var a = new Uint8Array(8);
        window.crypto.getRandomValues(a);
        var s = 'p_';
        for (var i = 0; i < a.length; i++) s += (a[i] < 16 ? '0' : '') + a[i].toString(16);
        return s;
    }

    function evento(tipo, dati) {
        if (!dest || !partita || chiusa) return;
        var ev = { n: ++seq, t: ora(), tipo: tipo };
        if (dati) for (var k in dati) if (!(k in ev) && dati[k] !== undefined && dati[k] !== null) ev[k] = dati[k];
        coda.push(ev);
        if (coda.length > MAX_CODA) coda.splice(0, coda.length - MAX_CODA);
        if (!timer && !inVolo) timer = setTimeout(invia, 1500);
    }

    // true se il lotto è arrivato o è stato rifiutato (4xx: non si riprova), false se va rimandato
    function spedisci(lotto) {
        var corpo = JSON.stringify({ partita: partita, adesso: ora(), eventi: lotto });
        try {
            return fetch(dest, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corpo,
                                 credentials: 'same-origin', keepalive: true })
                .then(function (r) { return r.status < 500; }, function () { return false; });
        } catch (e) {
            return Promise.resolve(false);
        }
    }

    function invia() {
        clearTimeout(timer); timer = null;
        if (inVolo || !coda.length) return;
        inVolo = true;
        var lotto = coda.splice(0, LOTTO);
        spedisci(lotto).then(function (ok) {
            inVolo = false;
            if (!ok) { coda = lotto.concat(coda); timer = setTimeout(invia, 5000); }
            else if (coda.length) invia();
        });
    }

    // La pagina se ne va (gioco successivo, Interrompi, schermo spento): parte subito tutto
    function svuota() {
        clearTimeout(timer); timer = null;
        while (coda.length) spedisci(coda.splice(0, LOTTO));
    }
    window.addEventListener('pagehide', function () {
        if (!partita || chiusa) return;
        if (!finita) evento('uscita');
        chiusa = true;
        svuota();
    });
    window.addEventListener('pageshow', function (e) { if (e.persisted) chiusa = false; });
    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') svuota();
    });

    window.Traccia = {
        attiva: !!dest,
        inizio: function (info) {
            if (partita) return;
            partita = nuovoId();
            t0 = performance.now();
            var d = {};
            for (var k in info) d[k] = info[k];
            d.ora_schermo = new Date().toISOString();
            evento('inizio', d);
        },
        voci: function (ids) { evento('voci', { voci: ids.map(String) }); },
        voce: function (id) {
            id = String(id);
            if (finita || id === corrente) return;
            corrente = id;
            evento('voce', { voce: id });
        },
        tentativo: function (id, giusto, valore) {
            if (finita) return;
            evento('tentativo', { voce: String(id), giusto: !!giusto,
                                  valore: valore == null ? undefined : String(valore).slice(0, 80) });
        },
        lettera: function (id, giusta, lettera) {
            if (!finita) evento('lettera', { voce: String(id), giusta: !!giusta, valore: String(lettera) });
        },
        risolta: function (id) { if (!finita) evento('risolta', { voce: String(id) }); },
        persa: function (id) { if (!finita) evento('persa', { voce: String(id) }); },
        soluzione: function () { evento('soluzione'); invia(); },
        fine: function (esito, messaggio) {
            if (finita) return;
            evento('fine', { esito: esito, messaggio: messaggio ? String(messaggio).slice(0, 200) : undefined });
            finita = true;
            invia();
        }
    };
})();
