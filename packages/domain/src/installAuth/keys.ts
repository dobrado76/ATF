/**
 * Embedded public verification keys only.
 * Private signing keys must never live in the distributed executable or Git.
 *
 * - `TEST_PUBLIC_KEY_SPKI_B64` — automated tests / E2E only.
 * - `PRODUCTION_PUBLIC_KEY_SPKI_B64` — packaged and owner production licences.
 * - Development licences are signed with the production key but purpose=development
 *   and are rejected in packaged builds.
 */
export const TEST_PUBLIC_KEY_SPKI_B64 = 'MCowBQYDK2VwAyEAtnbfdht9JGqlIP15Bk6Up8AirhJRYD295Xx6rd3rldc=';

export const PRODUCTION_PUBLIC_KEY_SPKI_B64 = 'MCowBQYDK2VwAyEAfaMrEmtu+k0UMofMBrTeypjEiy7owOiOPuTm/y3wgWc=';

/** Insecure test private key (PKCS8 DER base64) — CI/E2E only. Never use for production. */
export const TEST_PRIVATE_KEY_PKCS8_B64 = 'MC4CAQAwBQYDK2VwBCIEIARxMH1eNLiKo/IasI2yMptSvJhVinQLaeU/++AJAOIZ';
