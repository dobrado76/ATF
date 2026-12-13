import { journalService } from './journalService.js';
import { readNewsletterAdminToken } from './settingsStore.js';

type SummaryRow = { status: string; count: number };
type FrequencyRow = { frequency: string; count: number };

export type MailingListReadResult = {
  configured: boolean;
  ok: boolean;
  message: string;
  summary?: {
    monthTimeZone: string;
    signupSourceAvailable: boolean;
    createdThisMonth: number;
    subscribers: SummaryRow[];
    deliveries: SummaryRow[];
    activeByFrequency: FrequencyRow[];
  };
  subscribers?: Array<{
    id: string;
    email: string;
    status: string;
    frequency: string;
    consentTextVersion?: string;
    consentedAt?: string;
    confirmedAt?: string | null;
    unsubscribedAt?: string | null;
    createdAt?: string;
  }>;
  deliveries?: Array<{
    id: string;
    email: string;
    frequency: string;
    period: string;
    status: string;
    attempts: number;
    sentAt?: string | null;
    deliveredAt?: string | null;
    errorCode?: string | null;
    postIds?: string[];
  }>;
};

export async function readMailingList(input: { query?: string; status?: string } = {}): Promise<MailingListReadResult> {
  const origin = journalService.status().siteOrigin.replace(/\/$/, '');
  const token = readNewsletterAdminToken().trim();
  if (!origin) {
    return {
      configured: false,
      ok: false,
      message: 'Set the website origin in Settings → Journal publishing before reading subscribers.',
    };
  }
  if (!token) {
    return {
      configured: false,
      ok: false,
      message: 'Save the newsletter admin token in this panel. The database password is not used.',
    };
  }
  const headers = { authorization: `Bearer ${token}`, accept: 'application/json' };
  try {
    const [summaryResponse, subscribersResponse, deliveriesResponse] = await Promise.all([
      fetch(`${origin}/api/newsletter/admin/summary`, { headers }),
      fetch(`${origin}/api/newsletter/admin/subscribers?${subscriberQuery(input)}`, { headers }),
      fetch(`${origin}/api/newsletter/admin/deliveries?limit=50`, { headers }),
    ]);
    const failed = [summaryResponse, subscribersResponse, deliveriesResponse].find((response) => !response.ok);
    if (failed) return { configured: true, ok: false, message: await failureMessage(failed) };
    const summary = await summaryResponse.json() as {
      monthTimeZone?: string;
      signupSourceAvailable?: boolean;
      createdThisMonth?: number;
      subscribers?: SummaryRow[];
      deliveries?: SummaryRow[];
      activeByFrequency?: FrequencyRow[];
    };
    const directory = await subscribersResponse.json() as { subscribers?: Array<Record<string, unknown>> };
    const history = await deliveriesResponse.json() as { deliveries?: Array<Record<string, unknown>> };
    return {
      configured: true,
      ok: true,
      message: 'Read from the website. Nothing was changed.',
      summary: {
        monthTimeZone: summary.monthTimeZone ?? 'UTC',
        signupSourceAvailable: summary.signupSourceAvailable === true,
        createdThisMonth: summary.createdThisMonth ?? 0,
        subscribers: summary.subscribers ?? [],
        deliveries: summary.deliveries ?? [],
        activeByFrequency: summary.activeByFrequency ?? [],
      },
      subscribers: (directory.subscribers ?? []).map(subscriber),
      deliveries: (history.deliveries ?? []).map(delivery),
    };
  } catch {
    return {
      configured: true,
      ok: false,
      message: 'The website could not be reached. Nothing was changed.',
    };
  }
}

function subscriberQuery(input: { query?: string; status?: string }): string {
  const params = new URLSearchParams({ limit: '50' });
  if (input.query?.trim()) params.set('q', input.query.trim());
  if (input.status?.trim()) params.set('status', input.status.trim());
  return params.toString();
}

async function failureMessage(response: Response): Promise<string> {
  const detail = await readError(response);
  if (response.status === 404) {
    return 'The website has no subscriber admin route, or the admin token is not set on the server.';
  }
  if (response.status === 401) return 'The token saved in MCC does not match the website token.';
  const where = response.url.includes('/subscribers')
    ? 'subscriber directory'
    : response.url.includes('/deliveries')
      ? 'delivery history'
      : 'subscriber summary';
  return detail
    ? `The ${where} failed (${response.status}): ${detail} Nothing was changed.`
    : `The website refused the subscriber read (${response.status}). Nothing was changed.`;
}

async function readError(response: Response): Promise<string> {
  try {
    const body = await response.json() as { error?: unknown };
    return typeof body.error === 'string' ? body.error : '';
  } catch {
    return '';
  }
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

function subscriber(row: Record<string, unknown>): NonNullable<MailingListReadResult['subscribers']>[number] {
  return {
    id: String(row.id ?? ''),
    email: String(row.email ?? ''),
    status: String(row.status ?? ''),
    frequency: String(row.frequency ?? ''),
    consentTextVersion: text(row.consent_text_version),
    consentedAt: text(row.consented_at),
    confirmedAt: text(row.confirmed_at) ?? null,
    unsubscribedAt: text(row.unsubscribed_at) ?? null,
    createdAt: text(row.created_at),
  };
}

function delivery(row: Record<string, unknown>): NonNullable<MailingListReadResult['deliveries']>[number] {
  return {
    id: String(row.id ?? ''),
    email: String(row.email ?? ''),
    frequency: String(row.frequency ?? ''),
    period: String(row.period ?? ''),
    status: String(row.status ?? ''),
    attempts: Number(row.attempts ?? 0),
    sentAt: text(row.sent_at) ?? null,
    deliveredAt: text(row.delivered_at) ?? null,
    errorCode: text(row.error_code) ?? null,
    postIds: Array.isArray(row.post_ids) ? row.post_ids.filter((item): item is string => typeof item === 'string') : [],
  };
}
