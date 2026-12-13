import { skillWikiRelativePath } from '@mmg/domain/workforce/workbench';
import { isPhoneLocation } from '../../phone/phoneLocation';

export function skillWikiHref(skillIdOrPath: string): string {
  const path = skillIdOrPath.includes('/') || skillIdOrPath.endsWith('.md')
    ? skillIdOrPath.replaceAll('\\', '/')
    : skillWikiRelativePath(skillIdOrPath);
  const encoded = encodeURIComponent(path);
  return isPhoneLocation()
    ? `/phone/wiki?path=${encoded}`
    : `/wiki?tab=vault&path=${encoded}`;
}

export function skillsBankHref(tab: 'discover' | 'installed' = 'installed'): string {
  if (isPhoneLocation()) {
    // Skills Bank UI is desktop-only; Phone opens wiki documentation instead.
    return '/phone/wiki';
  }
  return tab === 'discover' ? '/skills?tab=discover' : '/skills?tab=installed';
}
