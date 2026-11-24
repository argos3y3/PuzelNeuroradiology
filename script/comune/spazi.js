// Separate game spaces: accounts that work on their own archive, which starts empty and
// never mixes with the main one (folder 'root', used by the challenge and by play.html).
// A space is a folder tree in the 'filesystem' collection that is not linked from 'root'.
export const SPAZI = {
    licei: { root: 'licei', name: '🏫 Licei' }
};

// The space of the logged-in account, or null for the main archive (admin)
export function currentSpace() {
    let auth = null;
    try { auth = JSON.parse(sessionStorage.getItem('puzAuth') || 'null'); } catch (e) { /* no session */ }
    const s = auth && SPAZI[auth.role];
    return s ? { role: auth.role, root: s.root, name: s.name } : null;
}

// Ids of the folders reachable from rootId (rootId included); fs = { folderId: items }
export function folderTree(fs, rootId) {
    const seen = new Set([rootId]);
    const queue = [rootId];
    while (queue.length) {
        const fid = queue.shift();
        (fs[fid] || []).forEach(item => {
            if (item.type === 'folder' && !seen.has(item.id)) { seen.add(item.id); queue.push(item.id); }
        });
    }
    return seen;
}

// Folders of all the separate spaces: to leave out of the main archive
export function separateFolders(fs) {
    const out = new Set();
    Object.keys(SPAZI).forEach(k => folderTree(fs, SPAZI[k].root).forEach(id => out.add(id)));
    return out;
}
