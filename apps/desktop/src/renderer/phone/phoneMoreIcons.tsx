import type { LucideIcon } from 'lucide-react';
import {
  BookOpen,
  Brain,
  Briefcase,
  Calendar,
  CheckSquare,
  Clapperboard,
  FileBarChart,
  FileCheck2,
  FileText,
  FolderKanban,
  Gauge,
  Glasses,
  HardDrive,
  Images,
  Megaphone,
  MessageCircle,
  MessagesSquare,
  Newspaper,
  Radar,
  Search,
  ShieldCheck,
  Timer,
  Waypoints,
} from 'lucide-react';
import type { PhoneModuleSurface } from '@mmg/domain/libraryProfile';

const ICONS: Record<string, LucideIcon> = {
  Timer,
  Briefcase,
  Waypoints,
  Calendar,
  MessageCircle,
  BookOpen,
  FolderKanban,
  Brain,
  ShieldCheck,
  FileCheck2,
  FileText,
  Search,
  CheckSquare,
  HardDrive,
  Images,
  Glasses,
  Megaphone,
  Newspaper,
  MessagesSquare,
  Radar,
  Gauge,
  FileBarChart,
  Clapperboard,
};

export function phoneMoreIcon(surface: PhoneModuleSurface, size = 20) {
  const Icon = ICONS[surface.icon] ?? Search;
  return <Icon size={size} style={{ color: surface.iconColor }} aria-hidden />;
}
