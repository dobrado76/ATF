export type ProviderSetupGuide = {
  providerId: string;
  accountType: string;
  portal: string;
  permissions: string;
  billing: string;
  fields: string[];
};

export const PROVIDER_SETUP_GUIDES: readonly ProviderSetupGuide[] = [
  {
    providerId: 'buffer',
    accountType: 'Buffer account with a personal API key. Prefer the Facebook Page and LinkedIn organization Page as two of the three free channels.',
    portal: 'https://buffer.com',
    permissions: 'The key must see the three connected channels. MCC maps them; it does not invent account ids.',
    billing: 'Free tier: three channels and ten queued posts per channel. MCC holds the rest of the schedule.',
    fields: ['apiKey'],
  },
  {
    providerId: 'bluesky',
    accountType: 'Bluesky handle plus an app password.',
    portal: 'https://bsky.app/settings/app-passwords',
    permissions: 'An app password is enough to create a post.',
    billing: 'No paid API plan.',
    fields: ['identifier', 'appPassword'],
  },
  {
    providerId: 'mastodon',
    accountType: 'Account on a Mastodon instance you control or are allowed to automate.',
    portal: 'Instance Preferences → Development',
    permissions: 'write:statuses and write:media.',
    billing: 'No paid API plan.',
    fields: ['instanceUrl', 'accessToken'],
  },
  {
    providerId: 'linkedin',
    accountType: 'Personal LinkedIn member. Organization Pages stay on Buffer.',
    portal: 'https://www.linkedin.com/developers/',
    permissions: 'w_member_social. Organization posting needs a separate product approval.',
    billing: 'No posting fee. App review may be required.',
    fields: ['accessToken', 'authorUrn'],
  },
  {
    providerId: 'threads',
    accountType: 'Threads profile connected to a Meta developer app.',
    portal: 'https://developers.facebook.com/docs/threads',
    permissions: 'threads_basic and threads_content_publish.',
    billing: 'No paid posting API. Meta app review may be required.',
    fields: ['accessToken', 'identifier'],
  },
  {
    providerId: 'instagram',
    accountType: 'Instagram professional account linked to a Facebook Page.',
    portal: 'https://developers.facebook.com/docs/instagram-platform',
    permissions: 'instagram_content_publish. The image must already be a public HTTPS URL.',
    billing: 'No paid posting API. Meta app review may be required.',
    fields: ['accessToken', 'identifier'],
  },
  {
    providerId: 'x',
    accountType: 'X developer project with write access.',
    portal: 'https://developer.x.com',
    permissions: 'tweet.write.',
    billing: 'Paid API access is required. MCC will not enable this adapter until that billing is explicitly authorized.',
    fields: [],
  },
];

export function setupGuideFor(providerId: string): ProviderSetupGuide | undefined {
  return PROVIDER_SETUP_GUIDES.find((guide) => guide.providerId === providerId);
}
