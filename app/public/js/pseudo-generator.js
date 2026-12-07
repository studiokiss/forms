// Bouton « Proposer un pseudo » des champs texte marqués generator: "pseudo",
// partagé par /f/ et /p/. Tirage dans le navigateur, sans réseau.
// Les listes restent neutres : animaux et plantes de montagne, adjectifs
// identiques au masculin et au féminin. Ni prénom, ni mot moqueur ou connoté.

const PSEUDO_NOUNS = [
    'Chamois', 'Bouquetin', 'Mouflon', 'Isard', 'Tétras', 'Gypaète', 'Hibou', 'Écureuil', 'Lièvre', 'Lynx',
    'Renard', 'Cerf', 'Chevreuil', 'Hérisson', 'Mélèze', 'Épicéa', 'Sapin', 'Bouleau', 'Sorbier', 'Genévrier',
    'Génépi', 'Arolle', 'Lichen', 'Sureau', 'Noisetier', 'Érable', 'Tilleul', 'Roseau', 'Trèfle', 'Crocus',
    'Chardon', 'Pinson', 'Cincle', 'Bruant', 'Merle', 'Loriot', 'Héron', 'Triton', 'Papillon', 'Scarabée',
    'Grillon', 'Frêne', 'Aulne', 'Saule', 'Orme', 'Hêtre', 'Rougegorge', 'Loutre', 'Chouette', 'Mésange',
    'Fougère', 'Bruyère', 'Campanule', 'Linaigrette', 'Salamandre', 'Libellule', 'Perdrix', 'Martre', 'Sittelle', 'Fauvette',
    'Alouette', 'Coccinelle', 'Luciole', 'Primevère', 'Joubarbe', 'Saxifrage', 'Soldanelle', 'Arnica', 'Menthe', 'Sauge',
    'Noisette', 'Hulotte', 'Gélinotte', 'Niverolle', 'Grive', 'Ancolie', 'Digitale', 'Bergeronnette', 'Marmotte'
];

// Adjectifs épicènes uniquement : le pseudo ne porte aucune marque de genre.
const PSEUDO_ADJECTIVES = [
    'tranquille', 'agile', 'paisible', 'calme', 'tenace', 'habile', 'sage', 'rapide', 'aimable', 'fidèle',
    'souple', 'lucide', 'intrépide', 'espiègle', 'placide', 'sincère', 'solidaire', 'optimiste', 'fiable', 'énergique',
    'pacifique', 'poétique', 'champêtre', 'nocturne', 'céleste', 'alerte', 'turquoise', 'émeraude', 'indigo', 'magnifique'
];

const UINT32_RANGE = 0x100000000;

// Les valeurs au-delà du plus grand multiple de `length` sont rejetées : un
// simple modulo favoriserait les premiers éléments de la liste.
function pickRandomIndex(length) {
    const limit = UINT32_RANGE - (UINT32_RANGE % length);
    const buffer = new Uint32Array(1);
    do {
        crypto.getRandomValues(buffer);
    } while (buffer[0] >= limit);
    return buffer[0] % length;
}

function generatePseudo() {
    const noun = PSEUDO_NOUNS[pickRandomIndex(PSEUDO_NOUNS.length)];
    const adjective = PSEUDO_ADJECTIVES[pickRandomIndex(PSEUDO_ADJECTIVES.length)];
    return `${noun} ${adjective}`;
}

function proposePseudo(input, status) {
    let pseudo = generatePseudo();
    while (pseudo === input.value) pseudo = generatePseudo();

    input.value = pseudo;
    status.textContent = `Pseudo proposé : ${pseudo}. Vous pouvez le modifier.`;
    // Même événement qu'une frappe : la page met ses données à jour et
    // déclenche sa sauvegarde automatique.
    input.dispatchEvent(new Event('input', { bubbles: true }));
}

// Ajoute le bouton et l'annonce de la valeur proposée au champ texte de `fieldElement`.
function addPseudoGenerator(fieldElement) {
    const input = fieldElement.querySelector('input');
    const row = document.createElement('div');
    row.className = 'pseudo-generator';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-secondary btn-sm';
    button.textContent = 'Proposer un pseudo';
    const status = document.createElement('p');
    status.className = 'pseudo-generator-status';
    status.setAttribute('aria-live', 'polite');

    input.replaceWith(row);
    row.append(input, button);
    row.after(status);
    button.addEventListener('click', () => proposePseudo(input, status));
}
