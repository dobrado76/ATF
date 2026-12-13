import type { ReactNode } from 'react';
import {
  Book,
  Clapperboard,
  Film,
  Globe,
  GraduationCap,
  Images,
  Mail,
  Newspaper,
  ScrollText,
  User,
} from 'lucide-react';
import mmgLogoUrl from '@brand/mmg-logo-16.png';
import { formatLabel } from '../lib/formatLabel';

type Props = {
  expectation: string;
  size?: number;
};

/** Human label for coverage expectation keys (channels, platforms, media). */
export function expectationLabel(key: string): string {
  const labels: Record<string, string> = {
    linkedin_mmg: 'LinkedIn (legacy)',
    linkedin_personal: 'LinkedIn (Personal)',
    linkedin: 'LinkedIn',
    x: 'X',
    instagram: 'Instagram',
    facebook: 'Facebook',
    medium: 'Medium',
    substack: 'Substack',
    mmg_website: 'Website',
    spotify: 'Spotify',
    youtube: 'YouTube',
    dailymotion: 'Dailymotion',
    tiktok: 'TikTok',
    newsletter: 'Newsletter',
    reddit: 'Reddit',
    github: 'GitHub',
    zenodo: 'Zenodo',
    orcid: 'ORCID',
    researchgate: 'ResearchGate',
    philarchive: 'PhilArchive',
    google_scholar: 'Google Scholar',
    ssrn: 'SSRN',
    book_retailer: 'Book retailer',
    news_website: 'News website',
    video_explainer: 'Video explainer',
    supporting_media: 'Supporting media',
  };
  return labels[key] ?? formatLabel(key);
}

function BrandSvg({
  path,
  viewBox = '0 0 24 24',
  size,
  label,
}: {
  path: string;
  viewBox?: string;
  size: number;
  label: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={viewBox}
      fill="currentColor"
      aria-hidden
      focusable="false"
      className="expectation-brand-icon"
      data-label={label}
    >
      <path d={path} />
    </svg>
  );
}

function MmgMark({ size }: { size: number }) {
  return (
    <img
      src={mmgLogoUrl}
      alt=""
      width={size}
      height={size}
      className="expectation-mmg-mark"
      draggable={false}
    />
  );
}

/** Simple Icons–style paths (brand marks for recognition in coverage UI). */
const PATHS = {
  x: 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z',
  linkedin:
    'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z',
  youtube:
    'M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z',
  instagram:
    'M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z',
  facebook:
    'M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z',
  spotify:
    'M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.092-.779-.154-.871-.571-.092-.418.154-.78.57-.872 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.242 1.021zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z',
  tiktok:
    'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z',
  medium:
    'M13.54 12a6.8 6.8 0 01-6.77 6.82A6.8 6.8 0 010 12a6.8 6.8 0 016.77-6.82A6.8 6.8 0 0113.54 12zM20.96 12c0 3.54-1.51 6.42-3.38 6.42-1.87 0-3.39-2.88-3.39-6.42s1.52-6.42 3.39-6.42 3.38 2.88 3.38 6.42M24 12c0 3.17-.53 5.75-1.19 5.75-.66 0-1.19-2.58-1.19-5.75s.53-5.75 1.19-5.75C23.47 6.25 24 8.83 24 12z',
  substack: 'M22.539 8.242H1.46V5.406h21.08v2.836zM1.46 10.812V24L12 18.45 22.54 24V10.812H1.46zM22.54 0H1.46v2.836h21.08V0z',
  reddit:
    'M12 0A12 12 0 000 12a12 12 0 0012 12 12 12 0 0012-12A12 12 0 0012 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 01-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.61C18.25 13.9 18 14.939 18 16.083 18 19.028 15.239 21.5 12 21.5c-3.192 0-6-2.566-6-5.417 0-1.12.242-2.137.681-3.027-.576-.277-1.012-.895-1.012-1.611 0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 01.14-.197.35.35 0 01.238-.042l2.906.617a1.214 1.214 0 011.183-.89zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 00-.231.094.33.33 0 000 .463c.842.841 2.484.888 2.961.888.477 0 2.116-.043 2.961-.888a.33.33 0 000-.463.325.325 0 00-.463 0c-.547.533-1.684.73-2.498.73-.813 0-1.969-.195-2.498-.73a.327.327 0 00-.232-.095z',
  orcid:
    'M12 0C5.372 0 0 5.372 0 12s5.372 12 12 12 12-5.372 12-12S18.628 0 12 0zM7.369 4.378c.525 0 .947.431.947.947s-.422.947-.947.947a.95.95 0 01-.947-.947c0-.525.422-.947.947-.947zm-.722 3.038h1.444v10.041H6.647V7.416zm3.562 0h3.9c3.712 0 5.344 2.653 5.344 5.025 0 2.578-2.016 5.016-5.325 5.016h-3.919V7.416zm1.444 1.303v7.444h2.297c2.359 0 3.688-1.381 3.688-3.722 0-2.482-1.734-3.722-3.916-3.722h-2.069z',
  github:
    'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12',
} as const;

function iconsFor(expectation: string, size: number): ReactNode[] {
  const lucide = { size, strokeWidth: 1.75 as const, 'aria-hidden': true as const };
  switch (expectation) {
    case 'x':
      return [<BrandSvg key="x" path={PATHS.x} size={size} label="X" />];
    case 'linkedin':
      return [<BrandSvg key="li" path={PATHS.linkedin} size={size} label="LinkedIn" />];
    case 'linkedin_mmg':
      return [
        <BrandSvg key="li" path={PATHS.linkedin} size={size} label="LinkedIn" />,
        <MmgMark key="mmg" size={size} />,
      ];
    case 'linkedin_personal':
      return [
        <BrandSvg key="li" path={PATHS.linkedin} size={size} label="LinkedIn" />,
        <User key="user" {...lucide} />,
      ];
    case 'mmg_website':
      return [<MmgMark key="mmg" size={size} />, <Globe key="web" {...lucide} />];
    case 'instagram':
      return [<BrandSvg key="ig" path={PATHS.instagram} size={size} label="Instagram" />];
    case 'facebook':
      return [<BrandSvg key="fb" path={PATHS.facebook} size={size} label="Facebook" />];
    case 'youtube':
      return [<BrandSvg key="yt" path={PATHS.youtube} size={size} label="YouTube" />];
    case 'spotify':
      return [<BrandSvg key="sp" path={PATHS.spotify} size={size} label="Spotify" />];
    case 'tiktok':
      return [<BrandSvg key="tt" path={PATHS.tiktok} size={size} label="TikTok" />];
    case 'medium':
      return [<BrandSvg key="md" path={PATHS.medium} size={size} label="Medium" />];
    case 'substack':
      return [<BrandSvg key="ss" path={PATHS.substack} size={size} label="Substack" />];
    case 'reddit':
      return [<BrandSvg key="rd" path={PATHS.reddit} size={size} label="Reddit" />];
    case 'dailymotion':
      return [<Clapperboard key="dm" {...lucide} />];
    case 'newsletter':
      return [<Mail key="nl" {...lucide} />];
    case 'github':
      return [<BrandSvg key="gh" path={PATHS.github} size={size} label="GitHub" />];
    case 'orcid':
      return [<BrandSvg key="orcid" path={PATHS.orcid} size={size} label="ORCID" />];
    case 'zenodo':
      return [<ScrollText key="zen" {...lucide} />];
    case 'researchgate':
    case 'google_scholar':
      return [<GraduationCap key="sch" {...lucide} />];
    case 'philarchive':
      return [<ScrollText key="phil" {...lucide} />];
    case 'ssrn':
      return [<Newspaper key="ssrn" {...lucide} />];
    case 'book_retailer':
      return [<Book key="book" {...lucide} />];
    case 'news_website':
      return [<Newspaper key="news" {...lucide} />];
    case 'video_explainer':
      return [<Film key="video" {...lucide} />];
    case 'supporting_media':
      return [<Images key="media" {...lucide} />];
    default:
      return [<Globe key="fallback" {...lucide} />];
  }
}

/** Icon-only coverage expectation (tooltip carries the text label). */
export function ExpectationIcons({ expectation, size = 16 }: Props) {
  const label = expectationLabel(expectation);
  const icons = iconsFor(expectation, size);
  return (
    <span className="expectation-icons" title={label} aria-label={label}>
      {icons}
    </span>
  );
}
