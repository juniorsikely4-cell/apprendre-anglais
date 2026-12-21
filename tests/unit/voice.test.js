/**
 * Tests de la partie « voix » qui ne dépend pas du navigateur :
 * choix de la voix, découpage en phrases, score de prononciation.
 */
import { describe, expect, it } from 'vitest';
import { englishVoices, guessGender, pickBestVoice, splitSentences } from '../../src/voice/voices.js';
import { sameWord, scorePronunciation, scoreTranscript } from '../../src/voice/pronunciation-score.js';

const voice = (name, lang, extra = {}) => ({ name, lang, localService: false, default: false, ...extra });
const VOICES = [
  voice('Thomas', 'fr-FR', { localService: true }),
  voice('Samantha', 'en-US', { localService: true }),
  voice('Daniel', 'en-GB', { localService: true }),
  voice('Google UK English Female', 'en-GB'),
  voice('Microsoft Ryan Online (Natural) - English (United Kingdom)', 'en-GB'),
  voice('Bad News', 'en-US', { localService: true }),
];

describe('choix de la voix', () => {
  it('ignore les voix non anglaises et les voix « gadgets »', () => {
    expect(englishVoices(VOICES).map((v) => v.name)).not.toContain('Thomas');
    expect(englishVoices(VOICES).map((v) => v.name)).not.toContain('Bad News');
  });

  it('préfère le bon accent et une voix de qualité', () => {
    expect(pickBestVoice(VOICES, { lang: 'en-US' }).name).toBe('Samantha');
    expect(pickBestVoice(VOICES, { lang: 'en-GB' }).lang).toBe('en-GB');
  });

  it('respecte le genre demandé par un personnage', () => {
    expect(pickBestVoice(VOICES, { lang: 'en-GB', gender: 'female' }).name).toBe('Google UK English Female');
    expect(pickBestVoice(VOICES, { lang: 'en-GB', gender: 'male' }).name).toMatch(/Ryan|Daniel/);
  });

  it('utilise la voix choisie par l\'utilisateur', () => {
    expect(pickBestVoice(VOICES, { lang: 'en-GB', preferredName: 'Samantha' }).name).toBe('Samantha');
  });

  it('devine le genre d\'après le nom', () => {
    expect(guessGender(voice('Karen', 'en-AU'))).toBe('female');
    expect(guessGender(voice('Daniel', 'en-GB'))).toBe('male');
    expect(guessGender(voice('English 3', 'en-GB'))).toBeNull();
  });

  it('utilise Karen en mode automatique quand elle est disponible', () => {
    const karen = voice('Karen', 'en-AU', { localService: true });
    const enhanced = voice('Karen (Enhanced)', 'en-AU', { localService: true });
    const withKaren = [...VOICES, karen, enhanced];
    expect(pickBestVoice(withKaren, { lang: 'en-GB' })).toBe(enhanced);
    expect(pickBestVoice(withKaren, { lang: 'en-GB', gender: 'female' })).toBe(enhanced);
    expect(pickBestVoice(withKaren, { lang: 'en-GB', preferredName: 'Daniel' }).name).toBe('Daniel');
    expect(pickBestVoice(withKaren, { lang: 'en-GB', gender: 'male' }).name).toMatch(/Ryan|Daniel/);
    expect(pickBestVoice(withKaren, { lang: 'en-US' }).name).toBe('Samantha');
    expect(pickBestVoice(VOICES, { lang: 'en-GB' }).lang).toBe('en-GB');
  });

  it('ne renvoie rien sans voix anglaise', () => {
    expect(pickBestVoice([voice('Thomas', 'fr-FR')], { lang: 'en-GB' })).toBeNull();
  });
});

describe('découpage en phrases', () => {
  it('coupe aux points, points d\'exclamation et d\'interrogation', () => {
    expect(splitSentences('Hello! How are you? I am fine.')).toEqual(['Hello!', 'How are you?', 'I am fine.']);
  });

  it('coupe une phrase trop longue aux virgules', () => {
    const long = `${'word '.repeat(30).trim()}, ${'other '.repeat(30).trim()}.`;
    const chunks = splitSentences(long, 200);
    expect(chunks.length).toBe(2);
    expect(chunks.every((c) => c.length <= 200)).toBe(true);
  });
});

describe('score de prononciation', () => {
  it('100 % quand tout est reconnu (casse et ponctuation ignorées)', () => {
    const result = scoreTranscript('Could I have a quiet room, please?', 'could I have a quiet room please');
    expect(result.score).toBe(100);
    expect(result.words.every((w) => w.ok)).toBe(true);
  });

  it('surligne le mot mal reconnu et calcule le pourcentage', () => {
    const result = scoreTranscript('Could I have a quiet room?', 'could I have a quite room');
    expect(scoreTranscript('I have a booking under the name Martin.', 'I have a cooking under the gain').score).toBe(63);
    expect(result.score).toBe(83);
    expect(result.words.filter((w) => !w.ok).map((w) => w.text)).toEqual(['quiet']);
  });

  it('accepte contractions, chiffres et homophones', () => {
    expect(scoreTranscript("I'm in room 512.", 'I am in room 512').score).toBe(100);
    expect(scoreTranscript("It's on the fifth floor.", "it's on the 5th floor").score).toBe(100);
    expect(scoreTranscript('I need two keys.', 'I need to keys').score).toBe(100);
    expect(sameWord('ship', 'sheep')).toBe(false);
  });

  it('accepte les orthographes britannique et américaine, sans tolérer les mots proches', () => {
    for (const [uk, us] of [['colour', 'color'], ['favourite', 'favorite'], ['centre', 'center'], ['realise', 'realize'],
      ['organisation', 'organization'], ['travelled', 'traveled'], ['catalogue', 'catalog'], ['grey', 'gray'], ['licence', 'license']]) {
      expect(sameWord(uk, us), `${uk} / ${us}`).toBe(true);
    }
    expect(sameWord('booking', 'cooking')).toBe(false);
    expect(sameWord('light', 'right')).toBe(false);
    expect(sameWord('hour', 'hor')).toBe(false);
  });

  it('un mot contracté n\'est reconnu que si toutes ses parties le sont', () => {
    const result = scoreTranscript("The lift doesn't work.", 'the lift does work');
    expect(result.words.find((w) => w.text === "doesn't").ok).toBe(false);
  });

  it('les mots oubliés comptent comme non reconnus, l\'ordre est respecté', () => {
    expect(scoreTranscript('one two three four', 'one four').score).toBe(50);
    expect(scoreTranscript('I like tea', '').score).toBe(0);
  });

  it('garde la meilleure des propositions du navigateur', () => {
    const result = scorePronunciation('a quiet room', ['a quite room', 'a quiet room']);
    expect(result.score).toBe(100);
    expect(result.heard).toBe('a quiet room');
  });
});
