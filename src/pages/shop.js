/**
 * Boutique : jokers de série, avatars et thèmes de couleur, payés avec les
 * jetons gagnés en apprenant. Jamais d'argent réel.
 *
 * Les articles sont décrits dans content/gamification/shop.json : en ajouter
 * un ne demande aucune modification du code.
 */
import { h, icon } from '../core/dom.js';
import { confirmDialog } from '../components/dialog.js';
import { showToast } from '../components/toast.js';
import { avatarView } from '../components/rewards-ui.js';
import { formatNumber, t } from '../i18n/i18n.js';
import { store } from '../storage/index.js';
import { DEFAULT_AVATAR, RULES, SHOP_ITEMS } from '../gamification/rules.js';
import { buyItem, equip } from '../gamification/rewards.js';

/** Bouton d'un article : Acheter, Utiliser ou « Utilisé ». */
function itemButton(item, state, rerender) {
  const isDefault = item.id === 'default';
  const owned = isDefault || state.inventory.items.includes(item.id);
  const equipped = item.type === 'theme'
    ? state.inventory.equipped.theme === item.id
    : state.profile.avatar === item.id;

  if (equipped) {
    // Simple étiquette (focalisable par le code pour garder le focus après un achat).
    return h('p', { class: 'tag tag--success shop-item__equipped', tabindex: '-1', dataset: { itemId: item.id } },
      icon('icons/ui/check.svg'), t('shop.equipped'));
  }
  if (owned) {
    return h('button', {
      class: 'btn btn--secondary btn--small', type: 'button', dataset: { itemId: item.id },
      onclick: () => {
        equip(item.type, item.id);
        showToast(t('shop.equipDone', { name: item.name }), { kind: 'success' });
        rerender(item.id);
      },
    }, t('shop.equip'));
  }
  return buyButton(item, state, rerender);
}

function buyButton(item, state, rerender) {
  const affordable = state.stats.tokens >= item.price;
  return h('button', {
    class: 'btn btn--primary btn--small', type: 'button', dataset: { itemId: item.id },
    // Pas assez de jetons : le bouton reste actif et explique pourquoi
    // (un bouton désactivé n'est pas toujours lu par les lecteurs d'écran).
    'aria-describedby': affordable ? null : 'shop-balance',
    onclick: async () => {
      if (store.get().stats.tokens < item.price) {
        showToast(t('shop.notEnough', { missing: item.price - store.get().stats.tokens }), { kind: 'error' });
        return;
      }
      if (!(await confirmDialog(t('shop.confirm', { name: item.name, price: item.price }), { confirmLabel: t('shop.buy') }))) return;
      const result = buyItem(item.id);
      if (result === 'ok') {
        // Un avatar ou un thème acheté est utilisé tout de suite.
        if (item.type !== 'joker') equip(item.type, item.id);
        showToast(t('shop.bought', { name: item.name }), { kind: 'success' });
      } else {
        showToast(t(`shop.errors.${result}`), { kind: 'error' });
      }
      rerender(item.id);
    },
  }, icon('icons/ui/coin.svg'), t('shop.buyFor', { price: item.price }));
}

function jokerSection(state, rerender) {
  const item = SHOP_ITEMS.find((i) => i.type === 'joker');
  if (!item) return null;
  const count = state.streak.extraJokers ?? 0;
  const max = RULES.streak.maxBoughtJokers;
  return h('section', { class: 'lesson-section', 'aria-labelledby': 'shop-jokers' },
    h('h2', { id: 'shop-jokers' }, icon('icons/ui/flame.svg'), t('shop.jokersTitle')),
    h('div', { class: 'card shop-item shop-item--wide' },
      h('div', {},
        h('p', { class: 'shop-item__name' }, item.name),
        h('p', {}, item.description),
        h('p', { class: 'muted' }, t('shop.jokersOwned', { count, max })),
      ),
      count >= max
        ? h('p', { class: 'tag tag--info', tabindex: '-1', dataset: { itemId: item.id } }, t('shop.jokersMax'))
        : buyButton(item, state, rerender),
    ),
  );
}

function avatarSection(state, rerender) {
  const items = [{ ...DEFAULT_AVATAR, type: 'avatar', price: 0 }, ...SHOP_ITEMS.filter((i) => i.type === 'avatar')];
  return h('section', { class: 'lesson-section', 'aria-labelledby': 'shop-avatars' },
    h('h2', { id: 'shop-avatars' }, icon('icons/ui/user.svg'), t('shop.avatarsTitle')),
    h('ul', { class: 'shop-grid' }, items.map((item) => h('li', { class: 'card shop-item' },
      avatarView(item.id, { size: 64 }),
      h('p', { class: 'shop-item__name' }, item.name),
      item.price ? null : h('p', { class: 'muted' }, t('shop.free')),
      itemButton(item, state, rerender),
    ))),
  );
}

function themeSection(state, rerender) {
  const items = [
    { id: 'default', type: 'theme', name: t('shop.defaultTheme'), description: t('shop.defaultThemeText'), price: 0, colors: { light: { primary: '#2353a8' }, dark: { primary: '#8ab4ff' } } },
    ...SHOP_ITEMS.filter((i) => i.type === 'theme'),
  ];
  return h('section', { class: 'lesson-section', 'aria-labelledby': 'shop-themes' },
    h('h2', { id: 'shop-themes' }, icon('icons/ui/star.svg'), t('shop.themesTitle')),
    h('ul', { class: 'shop-grid shop-grid--themes' }, items.map((item) => h('li', { class: 'card shop-item' },
      h('span', { class: 'theme-swatch', 'aria-hidden': 'true' },
        h('span', { style: { background: item.colors.light.primary } }),
        h('span', { style: { background: item.colors.dark.primary } }),
      ),
      h('p', { class: 'shop-item__name' }, item.name),
      item.description ? h('p', { class: 'muted' }, item.description) : null,
      itemButton(item, state, rerender),
    ))),
  );
}

export default {
  title: () => t('shop.title'),
  render() {
    const page = h('section', { class: 'page shop' });

    // Après un achat, on réaffiche la page et on remet le focus sur l'article.
    const rerender = (focusId) => {
      const state = store.get();
      page.replaceChildren(
        h('h1', {}, t('shop.title')),
        h('p', { class: 'lead' }, t('shop.intro')),
        h('p', { class: 'card shop-balance', id: 'shop-balance' }, icon('icons/ui/coin.svg', 'icon--large'),
          t('shop.balance', { tokens: formatNumber(state.stats.tokens) })),
        jokerSection(state, rerender),
        avatarSection(state, rerender),
        themeSection(state, rerender),
        h('p', { class: 'muted' }, t('shop.howToEarn')),
      );
      if (focusId) page.querySelector(`[data-item-id="${focusId}"]`)?.focus();
    };
    rerender();
    return page;
  },
};
