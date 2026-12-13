import folderClosedUrl from '../assets/icons/folder-closed.png';
import folderOpenUrl from '../assets/icons/folder-open.png';

type Props = {
  open?: boolean;
  size?: number;
  className?: string;
};

/**
 * File Explorer–style folder mark (PNG assets — edit the files under assets/icons).
 */
export function ExplorerFolderIcon({ open = false, size = 22, className = '' }: Props) {
  return (
    <img
      className={className}
      src={open ? folderOpenUrl : folderClosedUrl}
      width={size}
      height={size}
      alt=""
      draggable={false}
      aria-hidden
    />
  );
}
