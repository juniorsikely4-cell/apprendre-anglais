/**
 * Page provisoire : voir components/placeholder.js.
 */
import { renderPlaceholder } from '../components/placeholder.js';
import { t } from '../i18n/i18n.js';

export default {
  title: () => t('pages.placement.title'),
  render() {
    return renderPlaceholder('placement');
  },
};
