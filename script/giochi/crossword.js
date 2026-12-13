class Crossword {
    constructor(container, words, callbacks = {}) {
        this.container    = container;
        this.words        = words;
        this.onWin              = callbacks.onWin              || (() => {});
        this.onLose             = callbacks.onLose             || (() => {});
        this.onStartTimer       = callbacks.onStartTimer       || (() => {});
        this.onRegisterSolution = callbacks.onRegisterSolution || null;
        this.init();
    }

    shuffle(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }

    init() {
        // ── Placement algorithm (unchanged) ───────────────────────────────
        let wordsList = this.shuffle(this.words.map((item, index) => ({
            originalIndex: index + 1,
            text:  item.word.replace(/\s/g, '').toUpperCase(),
            image: item.image
        }))).sort((a, b) => b.text.length - a.text.length);

        let gridInfo = new Map(), wordPlacements = [];

        const canPlace = (wordStr, startX, startY, dirX, dirY) => {
            for (let i = 0; i < wordStr.length; i++) {
                const x = startX + i * dirX, y = startY + i * dirY, key = `${x},${y}`;
                if (gridInfo.has(key)) {
                    if (gridInfo.get(key) !== wordStr[i]) return false;
                } else {
                    const pX = dirY, pY = dirX;
                    if (gridInfo.has(`${x+pX},${y+pY}`) || gridInfo.has(`${x-pX},${y-pY}`)) return false;
                }
            }
            if (gridInfo.has(`${startX - dirX},${startY - dirY}`)) return false;
            if (gridInfo.has(`${startX + wordStr.length * dirX},${startY + wordStr.length * dirY}`)) return false;
            return true;
        };

        for (let w of wordsList) {
            const wordStr = w.text;
            if (gridInfo.size === 0) {
                const dirX = Math.random() < 0.5 ? 1 : 0, dirY = dirX === 1 ? 0 : 1;
                for (let i = 0; i < wordStr.length; i++) gridInfo.set(`${i*dirX},${i*dirY}`, wordStr[i]);
                wordPlacements.push({ ...w, x: 0, y: 0, dirX, dirY });
                continue;
            }
            const valid = [];
            for (let p of wordPlacements) {
                for (let i = 0; i < wordStr.length; i++) {
                    for (let j = 0; j < p.text.length; j++) {
                        if (p.text[j] === wordStr[i]) {
                            const ix = p.x + j * p.dirX, iy = p.y + j * p.dirY;
                            const dirX = p.dirY === 0 ? 0 : 1, dirY = p.dirX === 0 ? 0 : 1;
                            const sx = ix - i * dirX, sy = iy - i * dirY;
                            if (canPlace(wordStr, sx, sy, dirX, dirY)) valid.push({ sx, sy, dirX, dirY });
                        }
                    }
                }
            }
            if (valid.length > 0) {
                const { sx, sy, dirX, dirY } = valid[Math.floor(Math.random() * valid.length)];
                for (let k = 0; k < wordStr.length; k++) gridInfo.set(`${sx + k*dirX},${sy + k*dirY}`, wordStr[k]);
                wordPlacements.push({ ...w, x: sx, y: sy, dirX, dirY });
            } else {
                let maxY = -100;
                for (const key of gridInfo.keys()) { const y = parseInt(key.split(',')[1]); if (y > maxY) maxY = y; }
                const sy = maxY + 2;
                for (let k = 0; k < wordStr.length; k++) gridInfo.set(`${k},${sy}`, wordStr[k]);
                wordPlacements.push({ ...w, x: 0, y: sy, dirX: 1, dirY: 0 });
            }
        }

        let minX = 0, maxX = 0, minY = 0, maxY = 0;
        gridInfo.forEach((_, key) => {
            const [x, y] = key.split(',').map(Number);
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
        });
        const cols = maxX - minX + 1, rows = maxY - minY + 1;
        // statistics: word n is item "n" (its number in the grid), as in the agent's API
        window.Traccia?.voci(this.words.map((_, i) => i + 1));

        // ── DOM ───────────────────────────────────────────────────────────
        // The grid takes the whole width; the word's picture is a floating window.
        this.container.innerHTML = `
            <div class="crossword-layout">
                <div class="cw-grid-wrapper" id="cwGridWrapper">
                    <div class="crossword-grid" id="cwGrid"></div>
                </div>
                <div class="cw-zoom-tools" id="cwZoomTools">
                    <button type="button" data-gzoom="out" title="Riduci il cruciverba">−</button>
                    <span id="cwZoomLevel">100%</span>
                    <button type="button" data-gzoom="in" title="Ingrandisci il cruciverba">+</button>
                    <button type="button" data-gzoom="fit" title="Mostra tutto il cruciverba">⤢</button>
                </div>
                <div class="cw-image-float" id="cwImageFloat"></div>
            </div>
        `;

        const cwGrid        = document.getElementById('cwGrid');
        const cwGridWrapper = document.getElementById('cwGridWrapper');
        const viewer        = createImageViewer(document.getElementById('cwImageFloat'), { floating: true });

        // ── Grid size and zoom ────────────────────────────────────────────
        // At 100% the whole crossword fits the box (cells sized on the space it really
        // has, recomputed whenever it changes: the on-screen keyboard appears after this
        // runs). Zooming in makes cells bigger and the box scrolls; the cell being typed
        // in is kept in view.
        const fitCellSize = () => {
            const st = getComputedStyle(cwGridWrapper);
            const availW = cwGridWrapper.clientWidth  - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
            const availH = cwGridWrapper.clientHeight - parseFloat(st.paddingTop)  - parseFloat(st.paddingBottom);
            const byW = Math.floor((availW - (cols-1)*2) / cols);
            const byH = Math.floor((availH - (rows-1)*2) / rows);
            return Math.max(8, Math.min(40, byW, byH));
        };
        const applyGridSize = cs => {
            cwGrid.style.setProperty('--cw-cell-size', cs + 'px');
            cwGrid.style.gridTemplateColumns = `repeat(${cols}, ${cs}px)`;
            cwGrid.style.gridTemplateRows    = `repeat(${rows}, ${cs}px)`;
        };
        const ZOOM_MAX = 5;
        let gridZoom = 1;
        const cwZoomLevel = document.getElementById('cwZoomLevel');
        const applyZoom = () => {
            applyGridSize(Math.round(fitCellSize() * gridZoom));
            cwZoomLevel.textContent = Math.round(gridZoom * 100) + '%';
        };
        const setGridZoom = z => {
            gridZoom = Math.max(1, Math.min(ZOOM_MAX, z));
            applyZoom();
            const cell = activeKey && keyToCell[activeKey];
            if (cell && gridZoom > 1) cell.scrollIntoView({ block: 'center', inline: 'center' });
        };
        applyZoom();
        new ResizeObserver(applyZoom).observe(cwGridWrapper);

        const cwZoomTools = document.getElementById('cwZoomTools');
        cwZoomTools.addEventListener('pointerdown', e => e.preventDefault()); // keep the focus on the cell
        cwZoomTools.addEventListener('click', e => {
            const a = e.target.closest('[data-gzoom]')?.dataset.gzoom;
            if (a === 'in')  setGridZoom(gridZoom * 1.25);
            if (a === 'out') setGridZoom(gridZoom / 1.25);
            if (a === 'fit') setGridZoom(1);
        });
        // Ctrl + wheel (and trackpad pinch, which browsers report the same way)
        cwGridWrapper.addEventListener('wheel', e => {
            if (!e.ctrlKey) return;
            e.preventDefault();
            setGridZoom(gridZoom * Math.exp(-e.deltaY * 0.0025)); // ~+28% per wheel notch
        }, { passive: false });
        // two-finger pinch on touchscreens (one finger still scrolls and taps cells)
        const touchPts = new Map();
        let pinch = null;
        const pinchDist = () => { const [a, b] = [...touchPts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
        cwGridWrapper.addEventListener('pointerdown', e => {
            if (e.pointerType !== 'touch') return;
            touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (touchPts.size === 2) pinch = { dist: pinchDist(), zoom: gridZoom };
        });
        cwGridWrapper.addEventListener('pointermove', e => {
            if (!touchPts.has(e.pointerId)) return;
            touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (pinch && touchPts.size === 2) setGridZoom(pinch.zoom * pinchDist() / pinch.dist);
        });
        const endTouch = e => { touchPts.delete(e.pointerId); if (touchPts.size < 2) pinch = null; };
        cwGridWrapper.addEventListener('pointerup', endTouch);
        cwGridWrapper.addEventListener('pointercancel', endTouch);

        // ── Maps ──────────────────────────────────────────────────────────
        const keyToCell  = {};
        const keyToInput = {};
        // cellWords[key] = [{wp, letterIdx}]  (one per word through that cell)
        const cellWords  = {};

        const startCellsMap = {};
        wordPlacements.forEach(w => { startCellsMap[`${w.x},${w.y}`] = w.originalIndex; });

        wordPlacements.forEach(wp => {
            for (let k = 0; k < wp.text.length; k++) {
                const key = `${wp.x + k*wp.dirX},${wp.y + k*wp.dirY}`;
                if (!cellWords[key]) cellWords[key] = [];
                cellWords[key].push({ wp, letterIdx: k });
            }
        });

        const wordCellKeys = {};
        wordPlacements.forEach(wp => {
            wordCellKeys[wp.originalIndex] = [];
            for (let k = 0; k < wp.text.length; k++)
                wordCellKeys[wp.originalIndex].push(`${wp.x + k*wp.dirX},${wp.y + k*wp.dirY}`);
        });

        const dirOf = wp => wp.dirX === 1 ? 'H' : 'V';

        // ── State ─────────────────────────────────────────────────────────
        let activeKey      = null;
        let activeDir      = 'H';
        const correctWords  = new Set();
        // key → original correct value: celle temporaneamente sbloccate per
        // permettere la scrittura dell'altra direzione
        const tempUnlocked  = new Map();

        const getEntry = (key, dir) =>
            (cellWords[key] || []).find(e => dirOf(e.wp) === dir);

        const isIntersection = key => (cellWords[key] || []).length > 1;

        // ── Direction indicator ───────────────────────────────────────────
        const updateIndicator = key => {
            cwGrid.querySelectorAll('.cw-dir-indicator').forEach(el => el.remove());
            const cell = keyToCell[key];
            if (!cell) return;
            const ind = document.createElement('div');
            ind.className = 'cw-dir-indicator';
            if (isIntersection(key)) {
                ['H','V'].forEach(d => {
                    const s = document.createElement('span');
                    s.className   = d === activeDir ? 'cw-dir-active' : 'cw-dir-inactive';
                    s.textContent = d === 'H' ? '→' : '↓';
                    ind.appendChild(s);
                });
            } else {
                const s = document.createElement('span');
                s.className   = 'cw-dir-active';
                s.textContent = activeDir === 'H' ? '→' : '↓';
                ind.appendChild(s);
            }
            cell.appendChild(ind);
        };

        // ── Word highlight ────────────────────────────────────────────────
        const highlightWord = idx => {
            if (idx != null) window.Traccia?.voce(idx);
            cwGrid.querySelectorAll('.cw-cell.highlighted').forEach(c => c.classList.remove('highlighted'));
            if (idx != null)
                (wordCellKeys[idx] || []).forEach(k => keyToCell[k]?.classList.add('highlighted'));
        };

        // ── setActive: single source of truth for focus state ─────────────
        const setActive = (key, dir) => {
            activeKey = key;
            const words = cellWords[key] || [];
            if (dir) {
                activeDir = dir;
            } else if (words.length === 1) {
                activeDir = dirOf(words[0].wp);
            } else {
                // Intersezione. Se qui inizia una sola parola ancora da risolvere (la casella
                // col numero), selezionare questa casella vuol dire scegliere quella parola.
                const startingHere = words.filter(e => e.letterIdx === 0 && !correctWords.has(e.wp.originalIndex));
                // Altrimenti preferisci la direzione con parola non ancora corretta
                const currentDirEntry = words.find(e => dirOf(e.wp) === activeDir);
                if (startingHere.length === 1) {
                    activeDir = dirOf(startingHere[0].wp);
                } else if (currentDirEntry && !correctWords.has(currentDirEntry.wp.originalIndex)) {
                    // La direzione attuale è ancora valida (parola non corretta) → tienila
                } else {
                    const nonCorrect = words.find(e => !correctWords.has(e.wp.originalIndex));
                    if (nonCorrect) activeDir = dirOf(nonCorrect.wp);
                    else if (!currentDirEntry) activeDir = dirOf(words[0].wp);
                }
            }
            updateIndicator(key);
            const entry = getEntry(key, activeDir);
            highlightWord(entry ? entry.wp.originalIndex : null);
            syncZoom(entry ? entry.wp.originalIndex : null);
        };

        // ── The image box follows the selected word ───────────────────────
        // Moving to another word shows its picture (fitted to the box); staying on the
        // same word keeps whatever zoom the player chose.
        let shownWordIdx = null;
        const syncZoom = idx => {
            if (idx == null || idx === shownWordIdx) return;
            shownWordIdx = idx;
            const wp = wordPlacements.find(w => w.originalIndex === idx);
            viewer.show(wp && wp.image, `${idx} ${wp && dirOf(wp) === 'V' ? '↓' : '→'}`);
        };

        // ── Temporary unlock helpers ──────────────────────────────────────
        const tempUnlock = key => {
            if (tempUnlocked.has(key)) return; // already unlocked
            const inp  = keyToInput[key];
            const cell = keyToCell[key];
            if (!inp || !inp.readOnly) return;
            tempUnlocked.set(key, inp.value);
            inp.readOnly = false;
            cell?.classList.remove('cw-cell-correct');
        };

        const restoreLocked = key => {
            if (!tempUnlocked.has(key)) return;
            const inp  = keyToInput[key];
            const cell = keyToCell[key];
            inp.value    = tempUnlocked.get(key);
            inp.readOnly = true;
            cell?.classList.add('cw-cell-correct');
            tempUnlocked.delete(key);
        };

        // ── Word correct / wrong ──────────────────────────────────────────
        const markWordCorrect = wp => {
            if (correctWords.has(wp.originalIndex)) return;
            correctWords.add(wp.originalIndex);
            for (let k = 0; k < wp.text.length; k++) {
                const key = `${wp.x + k*wp.dirX},${wp.y + k*wp.dirY}`;
                tempUnlocked.delete(key); // ora è definitivamente corretto
                keyToCell[key]?.classList.add('cw-cell-correct');
                if (keyToInput[key]) keyToInput[key].readOnly = true;
            }
            if (correctWords.size === wordPlacements.length)
                this.onWin('Cruciverba completato perfettamente!');
        };

        const flashAndClear = (wp, triggerDir) => {
            const keys = wordCellKeys[wp.originalIndex];
            keys.forEach(k => keyToCell[k]?.classList.add('cw-cell-wrong'));
            setTimeout(() => {
                keys.forEach(k => {
                    keyToCell[k]?.classList.remove('cw-cell-wrong');
                    if (tempUnlocked.has(k)) {
                        restoreLocked(k); // ripristina la cella di intersezione
                    } else if (keyToInput[k] && !keyToInput[k].readOnly) {
                        keyToInput[k].value = '';
                    }
                });
                // Rimetti il focus alla prima cella libera della parola
                for (const k of keys) {
                    if (keyToInput[k] && !keyToInput[k].readOnly) {
                        setActive(k, triggerDir || dirOf(wp));
                        keyToInput[k].focus();
                        break;
                    }
                }
            }, 700);
        };

        // A word is judged when it is full, or when its last letter is typed in the
        // direction being written: reaching the end with gaps (e.g. starting from the
        // middle) counts as a wrong answer and empties the word.
        const checkWordCompletion = (key, triggerDir) => {
            (cellWords[key] || []).forEach(({ wp, letterIdx }) => {
                if (correctWords.has(wp.originalIndex)) return;
                const inputs = wordCellKeys[wp.originalIndex].map(k => keyToInput[k]);
                if (!inputs.every(inp => inp && inp.value !== '')) {
                    if (dirOf(wp) === triggerDir && letterIdx === wp.text.length - 1) {
                        window.Traccia?.tentativo(wp.originalIndex, false, inputs.map(inp => (inp && inp.value) || '_').join(''));
                        flashAndClear(wp, triggerDir);
                    }
                    return;
                }
                const typed = inputs.map(inp => inp.value).join('');
                window.Traccia?.tentativo(wp.originalIndex, typed === wp.text, typed);
                if (typed === wp.text) markWordCorrect(wp);
                else flashAndClear(wp, triggerDir);
            });
        };

        // ── Build grid ────────────────────────────────────────────────────
        gridInfo.forEach((char, key) => {
            const [x, y] = key.split(',').map(Number);

            const cell = document.createElement('div');
            cell.className        = 'cw-cell';
            cell.style.gridColumn = x - minX + 1;
            cell.style.gridRow    = y - minY + 1;
            keyToCell[key] = cell;

            if (startCellsMap[key]) {
                cell.classList.add('start-cell');
                const num = document.createElement('span');
                num.className   = 'cw-number';
                num.textContent = startCellsMap[key];
                cell.appendChild(num);
            }

            const input = document.createElement('input');
            input.maxLength       = 1;
            input.dataset.correct = char;
            input.dataset.key     = key;
            keyToInput[key] = input;

            // Track if focus already belonged to this cell before the click
            let wasActiveBeforeClick = false;
            cell.addEventListener('mousedown', () => {
                wasActiveBeforeClick = activeKey === key && document.activeElement === input;
            });
            cell.addEventListener('click', () => {
                // When the cell wasn't active yet, the focus handler has already called setActive
                if (wasActiveBeforeClick && isIntersection(key)) {
                    activeDir = activeDir === 'H' ? 'V' : 'H';
                    updateIndicator(key);
                    const entry = getEntry(key, activeDir);
                    highlightWord(entry ? entry.wp.originalIndex : null);
                }
                const entry = getEntry(key, activeDir);
                syncZoom(entry ? entry.wp.originalIndex : null);
            });

            input.addEventListener('focus', () => {
                // Sblocca temporaneamente se è una cella corretta a un'intersezione
                // con una parola non ancora corretta
                if (input.readOnly) {
                    const hasNonCorrect = (cellWords[key] || [])
                        .some(e => !correctWords.has(e.wp.originalIndex));
                    if (hasNonCorrect) tempUnlock(key);
                }
                if (activeKey === key) return; // già gestito
                setActive(key);
            });

            input.addEventListener('keydown', e => {
                if (input.readOnly) return;
                const [cx, cy] = key.split(',').map(Number);

                if (e.key === 'Backspace') {
                    e.preventDefault();
                    if (input.value) { input.value = ''; return; }
                    const entry = getEntry(key, activeDir);
                    if (entry && entry.letterIdx > 0) {
                        const { wp, letterIdx } = entry;
                        const prevKey = `${wp.x + (letterIdx-1)*wp.dirX},${wp.y + (letterIdx-1)*wp.dirY}`;
                        const prevInp = keyToInput[prevKey];
                        if (prevInp) {
                            // Like a normal keyboard: from an empty cell, step back and delete
                            // that letter, unless it belongs to a word already solved
                            const solvedLetter = prevInp.readOnly || tempUnlocked.has(prevKey);
                            if (prevInp.readOnly) tempUnlock(prevKey);
                            setActive(prevKey, activeDir);
                            prevInp.focus();
                            if (!solvedLetter) prevInp.value = '';
                        }
                    }
                } else if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    const t = `${cx-1},${cy}`;
                    if (keyToInput[t]) { setActive(t, 'H'); keyToInput[t].focus(); }
                } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    const t = `${cx+1},${cy}`;
                    if (keyToInput[t]) { setActive(t, 'H'); keyToInput[t].focus(); }
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    const t = `${cx},${cy-1}`;
                    if (keyToInput[t]) { setActive(t, 'V'); keyToInput[t].focus(); }
                } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    const t = `${cx},${cy+1}`;
                    if (keyToInput[t]) { setActive(t, 'V'); keyToInput[t].focus(); }
                }
            });

            input.addEventListener('input', () => {
                if (input.readOnly) return;
                const val = input.value.replace(/\s/g, '');
                input.value = val ? val[val.length - 1].toUpperCase() : '';
                if (!input.value) return;

                // Avanza nella direzione corrente (sblocca temporaneamente se necessario)
                const entry = getEntry(key, activeDir);
                if (entry && entry.letterIdx < entry.wp.text.length - 1) {
                    const { wp, letterIdx } = entry;
                    const nextKey = `${wp.x + (letterIdx+1)*wp.dirX},${wp.y + (letterIdx+1)*wp.dirY}`;
                    const nextInp = keyToInput[nextKey];
                    if (nextInp) {
                        if (nextInp.readOnly) tempUnlock(nextKey);
                        activeKey = nextKey;
                        updateIndicator(nextKey);
                        nextInp.focus();
                    }
                }
                checkWordCompletion(key, activeDir);
            });

            cell.appendChild(input);
            cwGrid.appendChild(cell);
        });

        // Word 1 is the one selected at start
        wordPlacements.sort((a, b) => a.originalIndex - b.originalIndex);

        // Initial focus
        setTimeout(() => {
            const first = wordPlacements[0];
            if (!first) return;
            const firstKey = `${first.x},${first.y}`;
            setActive(firstKey, dirOf(first));
            keyToInput[firstKey]?.focus();
        }, 100);

        this.onRegisterSolution?.(() => {
            document.querySelectorAll('#cwGrid .cw-cell input').forEach(inp => {
                inp.value    = inp.dataset.correct;
                inp.readOnly = true;
                inp.closest('.cw-cell')?.classList.add('cw-cell-correct');
            });
            cwGrid.querySelectorAll('.cw-dir-indicator').forEach(el => el.remove());
        });

        this.onStartTimer();
    }
}
