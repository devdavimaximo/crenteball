import { GROUND_CONTACT } from '@/engine/balance/strike';
import type { Contact } from '@/engine/sim/strike';
import { t } from '@/ui/i18n';
import type { TranslationKey } from '@/ui/i18n';

/** Contacts closer to the middle than this do not visibly bend the ball. */
const VISIBLE_CURL = 0.3;
const VISIBLE_LIFT = -0.45;

/** Names what a contact is about to do, so that the player learns the ball by hitting it. */
export function contactLabel(contact: Contact): string {
  const height: TranslationKey =
    contact.y >= GROUND_CONTACT * 0.6 ? 'strike.low' : contact.y <= VISIBLE_LIFT ? 'strike.high' : 'strike.firm';
  const name = t(height);
  return Math.abs(contact.x) >= VISIBLE_CURL ? t('strike.withCurl', { strike: name }) : name;
}
