/**
 * Slim phone entry — do not import App.tsx (that eagerly loads every desktop page).
 * Served at /#/phone from the home library server.
 */
import { PhoneFrame } from './PhoneFrame';

export function PhoneApp() {
  return <PhoneFrame />;
}
