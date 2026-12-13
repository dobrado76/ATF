import { ulid } from 'ulid';

export const ENTITY_PREFIXES = [
  'LIB',
  'ORG',
  'IP',
  'ASSET',
  'BLOG',
  'SOE',
  'SOURCE',
  'PUB',
  'PROMO',
  'IDEA',
  'MKTPROFILE',
  'MEDIA',
  'PROJECT',
  'SPRINT',
  'TASK',
  'CAMP',
  'REL',
  'CONTACT',
  'DECISION',
  'JOBREQ',
  'PROVIDER',
  'PROPOSAL',
  'ENGAGE',
  'MILESTONE',
  'SUBMISSION',
  'REVIEW',
  'REVISION',
  'PAYMENT',
  'RIGHTS',
  'METRIC',
  'METRICOBS',
  'ORGN',
  'VERSION',
  'RELEASE',
  'DISTRO',
  'REPORT',
  'IMPORTSESS',
  'JOURNAL',
  'UNIT',
  'POSITION',
  'EMP',
  'TEAM',
  'WFPROP',
  'WFPLAN',
  'WFEXEC',
  'WFEVT',
  'WFPOL',
  'WFGAP',
  'WFINT',
  'WSPEC',
  'WSTEP',
  'WCRIT',
  'WDELIV',
  'WAPPR',
  'WFIND',
  'PREF',
  'NEED',
  'ATTN',
  'ASSUM',
  'LEARN',
  'LEXP',
  'LOBS',
  'CPKG',
  'STWIN',
  'SCEN',
  'SRUN',
  'SPINE',
  'CONST',
  'CLAUSE',
  'AMEND',
  'META',
  'MPROP',
  'RCAMP',
  'REVID',
  'RFIND',
  'REXP',
  'RPROP',
  'RSRC',
  'RBUD',
  'RALL',
  'RQUO',
  'RDEM',
  'RPLAN',
  'SOPP',
  'SCAND',
  'SUCC',
  'HAND',
  'EVOL',
  'CONT',
  'HATT',
  'HGRP',
  'HDIG',
  'HFBK',
  'CEXP',
  'CARM',
  'CRUN',
  'CFND',
  'EWATCH',
  'ESRC',
  'EDEV',
  'EOBS',
  'IRINC',
  'IRJOB',
  'IRBAK',
  'IRDEP',
  'IRPF',
  'ALAB',
  'ACAMP',
  'AMET',
  'AINT',
  'ARPT',
  'BRUN',
  'BCMP',
  'CRASS',
  'CRATT',
] as const;

export type EntityPrefix = (typeof ENTITY_PREFIXES)[number];

export const SCHEMA_VERSION = '1.0.0';

const ID_PATTERN = /^MMG-([A-Z]+)-([0-9A-HJKMNP-TV-Z]{26})$/;

export function generateEntityId(prefix: EntityPrefix): string {
  return `MMG-${prefix}-${ulid()}`;
}

export function parseEntityId(id: string): { prefix: string; ulid: string } | null {
  const match = ID_PATTERN.exec(id);
  if (!match) return null;
  return { prefix: match[1]!, ulid: match[2]! };
}

export function isValidEntityId(id: string, expectedPrefix?: EntityPrefix): boolean {
  const parsed = parseEntityId(id);
  if (!parsed) return false;
  if (expectedPrefix && parsed.prefix !== expectedPrefix) return false;
  return (ENTITY_PREFIXES as readonly string[]).includes(parsed.prefix);
}

export function assertEntityId(id: string, expectedPrefix?: EntityPrefix): void {
  if (!isValidEntityId(id, expectedPrefix)) {
    throw new Error(`Invalid entity ID: ${id}`);
  }
}
