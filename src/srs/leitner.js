/**
 * Répétition espacée, méthode Leitner à 5 boîtes.
 *
 * Principe : chaque mot est une carte rangée dans une boîte.
 *   - Boîte 1 : à revoir le lendemain ; boîte 2 : 2 jours plus tard ;
 *     boîte 3 : 4 jours ; boîte 4 : 8 jours ; boîte 5 : 16 jours.
 *   - Mot su : la carte monte d'une boîte (elle reviendra plus tard).
 *   - Mot oublié : la carte redescend en boîte 1.
 * On révise ainsi souvent ce qu'on oublie, et rarement ce qu'on sait :
 * c'est l'une des méthodes de mémorisation les plus efficaces.
 *
 * Fonctions « pures » : elles reçoivent et renvoient des données, sans rien
 * enregistrer elles-mêmes (testées dans tests/unit/srs.test.js).
 */
import { addDays } from '../core/dates.js';

/** Nombre de jours avant la prochaine révision, selon la boîte. */
export const INTERVALS = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 16 };
export const BOX_COUNT = 5;

/** Clé unique d'une carte : « leçon:mot ». */
export function cardKey(lessonId, vocabId) {
  return `${lessonId}:${vocabId}`;
}

/** Nouvelle carte : boîte 1, à revoir demain (on vient d'apprendre le mot). */
export function newCard(today) {
  return { box: 1, due: addDays(today, INTERVALS[1]) };
}

/** Met à jour une carte après une révision. */
export function reviewCard(card, known, today) {
  const box = known ? Math.min(BOX_COUNT, card.box + 1) : 1;
  return { box, due: addDays(today, INTERVALS[box]) };
}

/** Ajoute au paquet les mots d'une leçon (sans toucher aux cartes existantes). */
export function addLessonCards(cards, lesson, today) {
  const next = { ...cards };
  for (const word of lesson.vocabulary) {
    const key = cardKey(lesson.id, word.id);
    if (!next[key]) next[key] = newCard(today);
  }
  return next;
}

/** Clés des cartes à réviser aujourd'hui (date dépassée ou atteinte), les plus en retard d'abord. */
export function dueCardKeys(cards, today) {
  return Object.entries(cards)
    .filter(([, card]) => card.due <= today)
    .sort(([, a], [, b]) => a.due.localeCompare(b.due) || a.box - b.box)
    .map(([key]) => key);
}

/** Nombre de cartes par boîte : { 1: 12, 2: 4, … }. */
export function boxCounts(cards) {
  const counts = Object.fromEntries(Array.from({ length: BOX_COUNT }, (_, i) => [i + 1, 0]));
  for (const card of Object.values(cards)) counts[card.box] = (counts[card.box] ?? 0) + 1;
  return counts;
}
