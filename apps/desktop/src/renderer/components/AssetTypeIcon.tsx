import type { LucideIcon } from 'lucide-react';
import {
  Book,
  BookMarked,
  Code2,
  FileQuestion,
  FileText,
  Film,
  Globe,
  Images,
  Library,
  Newspaper,
  ScrollText,
  Workflow,
} from 'lucide-react';
import type { AssetType } from '../../shared/assetTypes';

const ICONS: Record<AssetType, LucideIcon> = {
  software: Code2,
  website: Globe,
  documentation: FileText,
  scientific_paper: ScrollText,
  article: Newspaper,
  book: Book,
  book_series: Library,
  media_collection: Images,
  video: Film,
  diagram: Workflow,
  other: FileQuestion,
};

type Props = {
  assetType?: string | null;
  size?: number;
  className?: string;
};

export function AssetTypeIcon({ assetType, size = 16, className = 'asset-type-icon' }: Props) {
  const key = (assetType ?? 'other') as AssetType;
  const Icon = ICONS[key] ?? BookMarked;
  return <Icon size={size} className={className} aria-hidden strokeWidth={1.75} />;
}
