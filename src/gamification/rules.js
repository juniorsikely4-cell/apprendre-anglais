/**
 * Barèmes, badges et articles de la boutique, lus depuis content/gamification/.
 *
 * Ces fichiers JSON sont intégrés au site au moment de la construction :
 * modifier un barème, ajouter un badge ou un thème = modifier le JSON,
 * sans toucher au code (npm run check:content vérifie qu'ils sont valides).
 */
import rulesFile from '../../content/gamification/rules.json';
import badgesFile from '../../content/gamification/badges.json';
import shopFile from '../../content/gamification/shop.json';

export const RULES = rulesFile;
export const BADGES = badgesFile.badges;
export const SHOP_ITEMS = shopFile.items;

/** Avatar par défaut (gratuit), quand aucun n'a été acheté. */
export const DEFAULT_AVATAR = { id: 'default', name: 'Sourire', image: 'avatars/openmoji/sourire.svg' };

/** Article de la boutique par identifiant (ou undefined). */
export function shopItem(id) {
  return SHOP_ITEMS.find((item) => item.id === id);
}

/** Image de l'avatar choisi (ou l'avatar par défaut). */
export function avatarImage(avatarId) {
  return shopItem(avatarId)?.image ?? DEFAULT_AVATAR.image;
}
