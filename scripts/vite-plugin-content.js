/**
 * Plugin Vite « contenu ».
 *
 * Problème résolu : la carte des parcours doit connaître TOUTES les leçons
 * (titre, niveau, durée…) sans télécharger leur contenu complet, qui peut peser
 * des dizaines de Ko chacune.
 *
 * Solution : au moment de la construction (et en direct pendant le développement),
 * ce plugin lit content/modules/*.json et content/lessons/*.json, puis fabrique
 * un « module virtuel » nommé `virtual:content-index`. Ce module n'existe pas sur
 * le disque : Vite le génère à la volée. Il contient :
 *   - la liste complète des modules ;
 *   - un résumé de chaque leçon (sans le vocabulaire ni les exercices) ;
 *   - un résumé de chaque activité courte (content/activities/).
 *
 * Le contenu complet d'une leçon est chargé seulement à son ouverture
 * (voir src/core/content.js).
 *
 * Ajouter un fichier JSON suffit donc : aucune liste à tenir à jour à la main.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const VIRTUAL_ID = 'virtual:content-index';
// Le préfixe \0 est une convention Vite/Rollup : « ce module est virtuel ».
const RESOLVED_ID = '\0' + VIRTUAL_ID;

/** Lit tous les fichiers .json d'un dossier et renvoie leur contenu analysé. */
function readJsonFolder(folder) {
  return readdirSync(folder)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => {
      const text = readFileSync(join(folder, name), 'utf8');
      try {
        return JSON.parse(text);
      } catch (error) {
        // Message clair plutôt qu'une erreur incompréhensible au milieu de la construction.
        throw new Error(`Le fichier ${join(folder, name)} n'est pas un JSON valide : ${error.message}`);
      }
    });
}

/** Ne garde de la leçon que ce qui sert à la carte des parcours. */
function summarizeLesson(lesson) {
  return {
    id: lesson.id,
    module: lesson.module,
    order: lesson.order,
    level: lesson.level,
    title: lesson.title,
    titleEn: lesson.titleEn,
    duration: lesson.duration,
    exerciseCount: (lesson.exercises?.length ?? 0) + (lesson.checkpoint?.exercises?.length ?? 0),
    // Comptés séparément : exercices de la leçon, puis questions du mini-bilan.
    mainCount: lesson.exercises?.length ?? 0,
    checkpointCount: lesson.checkpoint?.exercises?.length ?? 0,
    vocabularyCount: lesson.vocabulary?.length ?? 0,
  };
}

/** Construit l'index complet, trié pour un affichage stable. */
export function buildContentIndex(contentDir) {
  const modules = readJsonFolder(join(contentDir, 'modules'))
    .map(({ $schema, ...module }) => module) // le champ $schema ne sert qu'à l'éditeur
    .sort((a, b) => a.order - b.order);
  const lessons = readJsonFolder(join(contentDir, 'lessons'))
    .map(summarizeLesson)
    .sort((a, b) => a.module.localeCompare(b.module) || a.order - b.order);
  // Activités courtes proposées après le test de niveau (facultatives).
  const activitiesDir = join(contentDir, 'activities');
  const activities = (existsSync(activitiesDir) ? readJsonFolder(activitiesDir) : [])
    .map(({ id, level, title, duration }) => ({ id, level, title, duration }))
    .sort((a, b) => a.level.localeCompare(b.level) || a.id.localeCompare(b.id));
  return { modules, lessons, activities };
}

export default function contentPlugin({ contentDir = 'content' } = {}) {
  const absoluteDir = resolve(contentDir);
  return {
    name: 'apprendre-anglais:content',

    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_ID;
      return null;
    },

    load(id) {
      if (id !== RESOLVED_ID) return null;
      const index = buildContentIndex(absoluteDir);
      // On indique à Vite les fichiers lus, pour qu'il sache quand reconstruire.
      for (const sub of ['modules', 'lessons', 'activities']) {
        if (!existsSync(join(absoluteDir, sub))) continue;
        for (const name of readdirSync(join(absoluteDir, sub))) this.addWatchFile(join(absoluteDir, sub, name));
      }
      return `export default ${JSON.stringify(index)};`;
    },

    // Pendant le développement : un fichier de contenu ajouté, modifié ou supprimé
    // => on régénère l'index et on recharge la page.
    configureServer(server) {
      server.watcher.add(absoluteDir);
      const onChange = (file) => {
        if (!resolve(file).startsWith(absoluteDir) || !file.endsWith('.json')) return;
        const mod = server.moduleGraph.getModuleById(RESOLVED_ID);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', onChange);
      server.watcher.on('change', onChange);
      server.watcher.on('unlink', onChange);
    },
  };
}
