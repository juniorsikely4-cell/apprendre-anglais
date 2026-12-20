/**
 * Tests du correcteur de réponses.
 */
import { describe, expect, it } from 'vitest';
import {
  allowedTypos, checkAnswer, containsPattern, expandPattern, levenshtein, modelAnswer, normalize, wordDiff,
} from '../../src/core/answer-matcher.js';

describe('expandPattern', () => {
  it('développe les choix et les parties facultatives', () => {
    expect(expandPattern("I'd like to [book|reserve] a (double) room")).toEqual([
      "I'd like to book a double room",
      "I'd like to book a room",
      "I'd like to reserve a double room",
      "I'd like to reserve a room",
    ]);
  });

  it('nettoie la ponctuation autour d’une partie facultative', () => {
    expect(expandPattern('Could I leave it here(, please)?')).toEqual(['Could I leave it here, please?', 'Could I leave it here?']);
  });

  it('accepte des choix à l’intérieur d’une partie facultative', () => {
    expect(expandPattern('a ([big|small]) room')).toEqual(['a big room', 'a small room', 'a room']);
  });

  it('renvoie le texte tel quel sans syntaxe spéciale', () => {
    expect(expandPattern('Hello')).toEqual(['Hello']);
  });

  it('donne la version la plus complète comme modèle', () => {
    expect(modelAnswer(['Could I leave my [luggage|bags] here(, please)?'])).toBe('Could I leave my luggage here, please?');
  });
});

describe('normalize', () => {
  it('ignore majuscules, ponctuation et espaces en trop', () => {
    expect(normalize('  Hello,   World!  ')).toBe('hello world');
  });

  it('unifie les apostrophes et développe les contractions', () => {
    expect(normalize('I’m fine')).toBe('i am fine');
    expect(normalize("I am fine")).toBe('i am fine');
    expect(normalize("It doesn't work")).toBe(normalize('It does not work'));
    expect(normalize('im tired')).toBe('i am tired');
    expect(normalize("can't")).toBe(normalize('can not'));
  });

  it('ne transforme pas les mots ambigus', () => {
    expect(normalize('its color')).toBe('its color');
    expect(normalize('we were')).toBe('we were');
  });

  it('traite le trait d’union comme un espace', () => {
    expect(normalize('petit-déjeuner')).toBe('petit déjeuner');
    expect(normalize('Wi-Fi')).toBe(normalize('wifi'));
  });

  it('peut retirer les accents', () => {
    expect(normalize('Réservation', { keepAccents: false })).toBe('reservation');
  });
});

describe('checkAnswer', () => {
  const patterns = ['Could I leave my [luggage|bags|suitcases] here(, please)?', 'Can I leave my [luggage|bags] here(, please)?'];

  it('accepte toutes les variantes', () => {
    expect(checkAnswer('could i leave my bags here', patterns).status).toBe('correct');
    expect(checkAnswer('Can I leave my luggage here, please?', patterns).status).toBe('correct');
  });

  it('signale une faute de frappe comme « presque juste »', () => {
    const result = checkAnswer('Could I leave my lugage here?', patterns);
    expect(result.status).toBe('almost');
    expect(result.reason).toBe('typo');
  });

  it('refuse une réponse trop différente', () => {
    expect(checkAnswer('I want my luggage', patterns).status).toBe('wrong');
  });

  it('signale une erreur d’accent', () => {
    const result = checkAnswer('Le petit dejeuner est compris', ['Le petit-déjeuner est [compris|inclus].']);
    expect(result).toMatchObject({ status: 'almost', reason: 'accents' });
  });

  it('ne tolère aucune faute en mode strict', () => {
    expect(checkAnswer('lugage', ['luggage'], { tolerance: 'strict' }).status).toBe('wrong');
  });

  it('ne confond pas deux petits mots', () => {
    expect(checkAnswer('on', ['in']).status).toBe('wrong');
  });

  it('signale une réponse vide', () => {
    expect(checkAnswer('   ', patterns).status).toBe('empty');
  });

  it('renvoie la réponse modèle', () => {
    expect(checkAnswer('x', patterns).expected).toBe('Could I leave my luggage here, please?');
  });
});

describe('outils', () => {
  it('levenshtein compte les modifications', () => {
    expect(levenshtein('chat', 'chats')).toBe(1);
    expect(levenshtein('kitten', 'sitting')).toBe(3);
  });

  it('allowedTypos dépend de la longueur et de la tolérance', () => {
    expect(allowedTypos(3)).toBe(0);
    expect(allowedTypos(16)).toBe(2);
    expect(allowedTypos(16, 'lenient')).toBe(3);
    expect(allowedTypos(16, 'strict')).toBe(0);
  });

  it('containsPattern trouve une expression dans un texte', () => {
    const text = 'Hello, I have a booking under the name Dupont for three nights.';
    expect(containsPattern(text, ['have a [booking|reservation]'])).toBe(true);
    expect(containsPattern(text, ['for [three|3] nights'])).toBe(true);
    expect(containsPattern(text, ['is breakfast included'])).toBe(false);
    expect(containsPattern('I have a bookin here', ['have a booking'])).toBe(true);
  });

  it('wordDiff repère les mots manquants et en trop', () => {
    expect(wordDiff('the lift is in left', 'The lift is on your left')).toEqual([
      { word: 'The', kind: 'same' },
      { word: 'lift', kind: 'same' },
      { word: 'is', kind: 'same' },
      { word: 'in', kind: 'extra' },
      { word: 'on', kind: 'missing' },
      { word: 'your', kind: 'missing' },
      { word: 'left', kind: 'same' },
    ]);
  });
});
