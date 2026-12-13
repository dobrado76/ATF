import { CircleDot, icons, type LucideIcon } from 'lucide-react';
import type { DailyChecksBalanceIconKey } from '../../../shared/contracts';

/** The complete Lucide React icon registry, alphabetised for the settings palette. */
export const BALANCE_ICON_OPTIONS: Array<{
  key: DailyChecksBalanceIconKey;
  label: string;
  icon: LucideIcon;
}> = Object.entries(icons as Record<string, LucideIcon>)
  .map(([key, icon]) => ({ key, label: key, icon }))
  .sort((a, b) => a.label.localeCompare(b.label));

const ICONS = new Map(BALANCE_ICON_OPTIONS.map((option) => [option.key, option.icon]));
const ICON_NAMES_BY_LOWER = new Map(
  BALANCE_ICON_OPTIONS.map((option) => [option.key.toLowerCase(), option.key]),
);

export function normalizeBalanceIconKey(
  iconKey: DailyChecksBalanceIconKey | undefined,
): DailyChecksBalanceIconKey {
  if (!iconKey) return 'CircleDot';
  if (ICONS.has(iconKey)) return iconKey;
  return ICON_NAMES_BY_LOWER.get(iconKey.toLowerCase()) ?? 'CircleDot';
}

export function BalanceIcon({
  iconKey,
  size = 14,
  strokeWidth = 1.75,
}: {
  iconKey: DailyChecksBalanceIconKey | undefined;
  size?: number;
  strokeWidth?: number;
}) {
  const Icon = ICONS.get(normalizeBalanceIconKey(iconKey)) ?? CircleDot;
  return <Icon size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
}

