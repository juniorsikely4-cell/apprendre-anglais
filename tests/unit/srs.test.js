/**
 * Tests de la répétition espacée (Leitner) et de l'acceptation des répliques
 * du jeu de rôle.
 */
import { describe, expect, it } from 'vitest';
import { addLessonCards, boxCounts, cardKey, dueCardKeys, INTERVALS, newCard, reviewCard } from '../../src/srs/leitner.js';
import { isReplyAccepted } from '../../src/exercises/roleplay.js';

const TODAY = '2026-03-10';

describe('Leitner', () => {
  it('une nouvelle carte est en boîte 1, à revoir le lendemain', () => {
    expect(newCard(TODAY)).toEqual({ box: 1, due: '2026-03-11' });
  });

  it('un mot su fait monter la carte et espace la révision', () => {
    expect(reviewCard({ box: 1, due: TODAY }, true, TODAY)).toEqual({ box: 2, due: '2026-03-12' });
    expect(reviewCard({ box: 3, due: TODAY }, true, TODAY)).toEqual({ box: 4, due: '2026-03-18' });
  });

  it('la boîte 5 est un plafond', () => {
    const card = reviewCard({ box: 5, due: TODAY }, true, TODAY);
    expect(card.box).toBe(5);
    expect(card.due).toBe('2026-03-26');
    expect(INTERVALS[5]).toBe(16);
  });

  it('un mot oublié redescend en boîte 1', () => {
    expect(reviewCard({ box: 4, due: TODAY }, false, TODAY)).toEqual({ box: 1, due: '2026-03-11' });
  });

  it('ajoute les mots d\'une leçon sans écraser les cartes existantes', () => {
    const lesson = { id: 'l1', vocabulary: [{ id: 'a' }, { id: 'b' }] };
    const existing = { [cardKey('l1', 'a')]: { box: 3, due: '2026-04-01' } };
    const cards = addLessonCards(existing, lesson, TODAY);
    expect(cards['l1:a']).toEqual({ box: 3, due: '2026-04-01' });
    expect(cards['l1:b']).toEqual({ box: 1, due: '2026-03-11' });
    expect(existing['l1:b']).toBeUndefined(); // l'objet d'origine n'est pas modifié
  });

  it('liste les cartes dues, les plus en retard d\'abord', () => {
    const cards = {
      'l:x': { box: 2, due: '2026-03-10' },
      'l:y': { box: 1, due: '2026-03-01' },
      'l:z': { box: 1, due: '2026-03-20' },
    };
    expect(dueCardKeys(cards, TODAY)).toEqual(['l:y', 'l:x']);
  });

  it('compte les cartes par boîte', () => {
    expect(boxCounts({ a: { box: 1 }, b: { box: 1 }, c: { box: 5 } })).toEqual({ 1: 2, 2: 0, 3: 0, 4: 0, 5: 1 });
  });
});

describe('jeu de rôle : acceptation des répliques', () => {
  const step = {
    answers: ['Hello, this is room 512. The air conditioning doesn\'t work.'],
    keywords: ['[512|five one two|five twelve]', '[air conditioning|AC|air con]', '[doesn\'t|does not|isn\'t|is not]'],
  };

  it('accepte une réplique proche du modèle', () => {
    expect(isReplyAccepted('hello this is room 512, the air conditioning doesnt work', step)).toBe(true);
  });

  it('accepte une autre formulation qui contient les mots-clés', () => {
    expect(isReplyAccepted('Room 512 here, the AC is not working', step)).toBe(true);
  });

  it('refuse une réplique à laquelle il manque une information', () => {
    expect(isReplyAccepted('The air conditioning is not working', step)).toBe(false);
    expect(isReplyAccepted('', step)).toBe(false);
  });
});
