/**
 * Classement : XP de la semaine ou depuis le début, sous un pseudo.
 *
 * Les XP affichés sont ceux calculés par le SERVEUR à partir des activités
 * envoyées (voir supabase/migrations) : modifier sa progression locale ne
 * change pas le classement. Il faut être en ligne pour le voir.
 */
import { h, icon } from '../core/dom.js';
import { avatarView } from '../components/rewards-ui.js';
import { formatNumber, t } from '../i18n/i18n.js';
import { href } from '../router.js';
import { fetchLeaderboard, hasStoredSession, isAccountConfigured } from '../account/session.js';

const PERIODS = ['week', 'all'];

/** Message d'information encadré. */
function notice(text, iconName = 'info', link = null) {
  return h('div', { class: 'card card--notice' },
    icon(`icons/ui/${iconName}.svg`, 'icon--large'),
    h('div', {}, h('p', {}, text), link),
  );
}

/** Une ligne du classement. */
function row(entry) {
  return h('li', { class: ['leaderboard__row', entry.is_me && 'leaderboard__row--me'] },
    h('span', { class: 'leaderboard__rank' }, String(entry.rank)),
    avatarView(entry.avatar, { size: 40 }),
    h('span', { class: 'leaderboard__pseudo' },
      entry.pseudo,
      entry.is_me ? h('span', { class: 'visually-hidden' }, ` (${t('leaderboard.you')})`) : null,
    ),
    h('span', { class: 'leaderboard__xp' }, t('leaderboard.xp', { xp: formatNumber(entry.xp) })),
  );
}

/** Charge et affiche une période dans la zone donnée. */
async function showPeriod(zone, period) {
  zone.replaceChildren(h('p', { role: 'status' }, t('leaderboard.loading')));
  if (!navigator.onLine) {
    zone.replaceChildren(notice(t('leaderboard.offline'), 'wifi-off'));
    return;
  }
  try {
    const entries = await fetchLeaderboard(period);
    if (!entries.length) {
      zone.replaceChildren(h('p', {}, t('leaderboard.empty')));
      return;
    }
    const me = entries.find((e) => e.is_me);
    zone.replaceChildren(
      me ? h('p', { class: 'lead' }, t('leaderboard.myRank', { rank: me.rank, xp: formatNumber(me.xp) })) : null,
      h('ol', { class: 'leaderboard', 'aria-label': t(`leaderboard.${period}`) }, entries.map(row)),
    );
  } catch {
    zone.replaceChildren(notice(t('leaderboard.error'), 'x'));
  }
}

export default {
  title: () => t('leaderboard.title'),
  render(context) {
    const page = h('section', { class: 'page' },
      h('h1', {}, t('leaderboard.title')),
      h('p', {}, t('leaderboard.intro')),
    );
    if (!isAccountConfigured()) {
      page.append(notice(t('leaderboard.notConfigured')));
      return page;
    }
    if (!hasStoredSession()) {
      page.append(notice(t('leaderboard.join'), 'trophy', h('a', { class: 'btn btn--primary', href: href('/compte') }, t('leaderboard.joinButton'))));
    }

    // Onglets accessibles (rôle tablist, flèches gauche/droite).
    const zone = h('div', { id: 'leaderboard-panel', role: 'tabpanel' });
    const tabs = PERIODS.map((period, index) => h('button', {
      class: 'btn btn--secondary', type: 'button', role: 'tab', id: `tab-${period}`,
      'aria-controls': 'leaderboard-panel', 'aria-selected': String(index === 0), tabindex: index === 0 ? '0' : '-1',
      onclick: () => select(index),
      onkeydown: (event) => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          event.preventDefault();
          const next = (index + (event.key === 'ArrowRight' ? 1 : -1) + PERIODS.length) % PERIODS.length;
          select(next);
          tabs[next].focus();
        }
      },
    }, t(`leaderboard.${period}`)));

    function select(index) {
      tabs.forEach((tab, i) => {
        tab.setAttribute('aria-selected', String(i === index));
        tab.tabIndex = i === index ? 0 : -1;
      });
      zone.setAttribute('aria-labelledby', tabs[index].id);
      showPeriod(zone, PERIODS[index]);
    }

    const onOnline = () => select(tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true'));
    window.addEventListener('online', onOnline);
    context.onLeave(() => window.removeEventListener('online', onOnline));

    page.append(h('div', { class: 'tabs', role: 'tablist', 'aria-label': t('leaderboard.periods') }, tabs), zone,
      h('p', { class: 'field__help' }, t('leaderboard.rules')));
    select(0);
    return page;
  },
};
