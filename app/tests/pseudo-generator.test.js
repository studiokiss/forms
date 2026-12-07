/**
 * Tests du générateur de pseudos de la page publique. Le module est un script
 * de navigateur sans export : il est évalué dans un contexte isolé.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { webcrypto } = require('crypto');

const source = fs.readFileSync(path.join(__dirname, '../public/js/pseudo-generator.js'), 'utf8');
const context = { crypto: webcrypto };
const lists = vm.runInNewContext(
  `${source}\n({ nouns: PSEUDO_NOUNS, adjectives: PSEUDO_ADJECTIVES });`,
  context
);
const { generatePseudo, pickRandomIndex } = context;

const RESPONDENTS = 15;
const MAX_NAME_LENGTH = 40;

describe('générateur de pseudos', () => {
  test('un pseudo est un nom suivi d\'un adjectif des listes', () => {
    for (let draw = 0; draw < 500; draw++) {
      const [noun, adjective] = generatePseudo().split(' ');

      expect(lists.nouns).toContain(noun);
      expect(lists.adjectives).toContain(adjective);
    }
  });

  test('aucun mot en double dans les listes', () => {
    expect(new Set(lists.nouns).size).toBe(lists.nouns.length);
    expect(new Set(lists.adjectives).size).toBe(lists.adjectives.length);
  });

  test('moins de 5 % de chances qu\'un pseudo sorte deux fois pour 15 personnes', () => {
    const combinations = lists.nouns.length * lists.adjectives.length;
    const pairs = RESPONDENTS * (RESPONDENTS - 1) / 2;
    const collisionProbability = 1 - Math.exp(-pairs / combinations);

    expect(collisionProbability).toBeLessThan(0.05);
  });

  test('le plus long pseudo possible tient dans la longueur affichée par le récap', () => {
    const longest = (words) => Math.max(...words.map(word => word.length));
    const longestPseudo = longest(lists.nouns) + 1 + longest(lists.adjectives);

    expect(longestPseudo).toBeLessThanOrEqual(MAX_NAME_LENGTH);
  });

  test('le tirage reste dans les bornes et atteint toute la liste', () => {
    const drawn = new Set();
    for (let draw = 0; draw < 2000; draw++) drawn.add(pickRandomIndex(7));

    expect([...drawn].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  test('le module n\'utilise pas Math.random', () => {
    expect(source).not.toMatch(/Math\.random/);
  });
});
