/**
 * Tests des fonctions sans affichage : routeur, mise en forme, dates, progression.
 */
import { describe, expect, it } from 'vitest';
import { compileRoute, currentPath, matchRoute } from '../../src/router.js';
import { parseInline, parseRichText } from '../../src/core/rich-text.js';
import { daysBetween, localDateKey } from '../../src/core/dates.js';
import { countCompleted, lessonStatus, suggestedLesson, xpToday } from '../../src/core/progress.js';
import { createDefaultState } from '../../src/storage/defaults.js';

describe('routeur', () => {
  const routes = [
    { path: '/' },
    { path: '/parcours' },
    { path: '/parcours/:module' },
    { path: '/lecon/:id' },
    { path: '/lecon/:id/exercices' },
  ];

  it('reconnaît les adresses avec paramètres', () => {
    const found = matchRoute(routes, '/lecon/voyage-03-hotel');
    expect(found.route.path).toBe('/lecon/:id');
    expect(found.params).toEqual({ id: 'voyage-03-hotel' });
  });

  it('distingue une leçon de ses exercices', () => {
    expect(matchRoute(routes, '/lecon/x/exercices').route.path).toBe('/lecon/:id/exercices');
  });

  it('accepte une barre oblique finale', () => {
    expect(matchRoute(routes, '/parcours/').route.path).toBe('/parcours');
  });

  it('renvoie null pour une adresse inconnue', () => {
    expect(matchRoute(routes, '/nimporte/quoi/du/tout')).toBeNull();
  });

  it('décode les caractères spéciaux', () => {
    expect(matchRoute(routes, '/parcours/vie%20quotidienne').params.module).toBe('vie quotidienne');
  });

  it('lit le chemin derrière le #', () => {
    expect(currentPath('')).toBe('/');
    expect(currentPath('#/profil')).toBe('/profil');
    expect(currentPath('#/profil?x=1')).toBe('/profil');
  });

  it('compileRoute protège les caractères spéciaux', () => {
    expect(compileRoute('/a.b').regex.test('/aXb')).toBe(false);
  });
});

describe('mise en forme des textes', () => {
  it('reconnaît gras, italique et barré', () => {
    expect(parseInline('**Could** you *help* ~~to~~')).toEqual([
      { type: 'strong', children: [{ type: 'text', text: 'Could' }] },
      { type: 'text', text: ' you ' },
      { type: 'em', children: [{ type: 'text', text: 'help' }] },
      { type: 'text', text: ' ' },
      { type: 'del', children: [{ type: 'text', text: 'to' }] },
    ]);
  });

  it('laisse le HTML en texte brut', () => {
    expect(parseInline('<script>alert(1)</script>')).toEqual([{ type: 'text', text: '<script>alert(1)</script>' }]);
  });

  it('sépare paragraphes et listes', () => {
    const blocks = parseRichText('Intro\nsuite\n\n- un\n- deux\nfin');
    expect(blocks.map((b) => b.type)).toEqual(['p', 'ul', 'p']);
    expect(blocks[0].lines).toHaveLength(2);
    expect(blocks[1].items).toHaveLength(2);
  });

  it('accepte un texte vide', () => {
    expect(parseRichText('')).toEqual([]);
  });
});

describe('dates', () => {
  it('utilise la date locale', () => {
    expect(localDateKey(new Date(2027, 0, 3, 23, 30))).toBe('2027-01-03');
  });

  it('compte les jours, y compris à travers un changement d’heure', () => {
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
  });
});

describe('progression', () => {
  const lessons = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  it('donne le statut des leçons et compte les terminées', () => {
    const state = createDefaultState();
    state.progress.lessons.a = { status: 'completed' };
    state.progress.lessons.b = { status: 'started' };
    expect(lessonStatus(state, 'b')).toBe('started');
    expect(lessonStatus(state, 'c')).toBe('new');
    expect(countCompleted(state, lessons)).toBe(1);
  });

  it('conseille la première leçon non terminée, hors modules transversaux', () => {
    const state = createDefaultState();
    state.progress.lessons.a = { status: 'completed' };
    const modules = [{ id: 'grammaire', transversal: true }, { id: 'bases' }];
    const byModule = (id) => (id === 'bases' ? lessons : [{ id: 'g1' }]);
    expect(suggestedLesson(state, modules, byModule).id).toBe('b');
  });

  it('lit les XP du jour', () => {
    const state = createDefaultState();
    const now = new Date(2027, 0, 3);
    state.stats.dailyXp['2027-01-03'] = 15;
    expect(xpToday(state, now)).toBe(15);
  });
});
