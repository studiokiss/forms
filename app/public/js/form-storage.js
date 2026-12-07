// Le stockage local sert de filet (reprise après rechargement, hors ligne).
// Un navigateur durci peut le refuser en lecture comme en écriture : le
// formulaire doit alors rester utilisable, sans ce filet, et le dire.
let localCacheRefused = false;

function noteLocalCacheRefused(error) {
    if (!localCacheRefused) console.warn('Stockage local indisponible, reprise après rechargement désactivée :', error.name);
    localCacheRefused = true;
}

function readLocalCache(key) {
    try {
        return localStorage.getItem(key);
    } catch (error) {
        noteLocalCacheRefused(error);
        return null;
    }
}

function writeLocalCache(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch (error) {
        noteLocalCacheRefused(error);
    }
}

function removeLocalCache(key) {
    try {
        localStorage.removeItem(key);
    } catch (error) {
        noteLocalCacheRefused(error);
    }
}

function isLocalCacheRefused() {
    return localCacheRefused;
}
