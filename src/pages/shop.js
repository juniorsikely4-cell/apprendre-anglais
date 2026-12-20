/**
 * Page provisoire : voir components/placeholder.js.
 */
import { renderPlaceholder } from '../components/placeholder.js';
import { t } from '../i18n/i18n.js';

export default {
  title: () => t('pages.shop.title'),
  render() {
    return renderPlaceholder('shop');
  },
};
