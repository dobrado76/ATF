import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { MEANINGFULNESS_BLOG_ID } from '@mmg/domain/journal/blogIds';
import type { JournalMediaItemDto, JournalMediaPageDto } from '../../../shared/contracts';
import { DEFAULT_JOURNAL_VIEW, usePersistedView } from '../../hooks/usePersistedView';
import { flashStatus } from '../../state/statusBar';
import { PageTitle } from '../../components/PageTitle';
import { MediaLibrary } from './MediaLibrary';

const EMPTY: JournalMediaPageDto = { ok: true, items: [], nextToken: null };

export function JournalMediaPage() {
  const { blogId } = useParams();
  const id = blogId || MEANINGFULNESS_BLOG_ID;
  const navigate = useNavigate();
  const [view, setView] = usePersistedView('journalView', DEFAULT_JOURNAL_VIEW);
  const [page, setPage] = useState<JournalMediaPageDto>(EMPTY);
  const [title, setTitle] = useState('Blog');
  const [busy, setBusy] = useState(false);
  const seeded = useRef(false);

  const apply = useCallback((next: JournalMediaPageDto, failure: 'error' | 'warning' = 'error') => {
    setPage(next);
    if (next.message) flashStatus(next.message, next.ok ? 'success' : failure);
  }, []);

  const load = useCallback(async () => {
    const next = await window.mmg.journal.listMedia({ blogId: id });
    if (!seeded.current && next.ok && next.items.length === 0) {
      seeded.current = true;
      setBusy(true);
      try {
        apply(await window.mmg.journal.syncMedia(id), 'warning');
      } finally {
        setBusy(false);
      }
      return;
    }
    seeded.current = true;
    setPage(next);
    if (!next.ok && next.message) flashStatus(next.message, 'error');
  }, [apply, id]);

  useEffect(() => {
    void window.mmg.journal.listBlogs().then((result) => {
      setTitle(result.blogs.find((blog) => blog.id === id)?.title || 'Blog');
    }).catch(() => undefined);
  }, [id]);

  useEffect(() => {
    void load();
    const onFocus = () => { void load(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  const upload = async (file: File) => {
    const bytesBase64 = await fileToBase64(file);
    setBusy(true);
    try {
      const result = await window.mmg.journal.uploadMedia({ blogId: id, fileName: file.name, bytesBase64 });
      flashStatus(result.ok ? (result.message ?? 'Image saved in the media folder.') : result.message, result.ok ? 'success' : 'error');
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="journal-page">
      <header className="journal-editor-head">
        <div className="journal-editor-identity">
          <button type="button" className="btn" onClick={() => navigate(`/blogs/${id}`)}>Back to articles</button>
          <PageTitle hint={`Images for ${title}. They live in this blog's media folder. Refresh compares that folder with the server.`}>Media</PageTitle>
        </div>
      </header>
      <MediaLibrary
        view={view}
        setView={setView}
        items={page.items}
        busy={busy}
        message={page.message}
        onRefresh={() => {
          setBusy(true);
          void window.mmg.journal.syncMedia(id).then((next) => apply(next)).finally(() => setBusy(false));
        }}
        onUpload={(file) => void upload(file)}
        onImportSource={async (source) => {
          setBusy(true);
          try {
            const result = await window.mmg.journal.importMedia({ blogId: id, source });
            flashStatus(result.ok ? (result.message ?? 'Image saved in the media folder.') : result.message, result.ok ? 'success' : 'error');
            if (result.ok) await load();
            return result.ok;
          } finally {
            setBusy(false);
          }
        }}
        onPush={(item) => {
          setBusy(true);
          void window.mmg.journal.pushMedia({ blogId: id, localName: item.localName }).then((next) => apply(next, 'warning')).finally(() => setBusy(false));
        }}
        onPushAll={() => {
          setBusy(true);
          void window.mmg.journal.pushMedia({ blogId: id }).then((next) => apply(next, 'warning')).finally(() => setBusy(false));
        }}
        onDelete={(item) => void removeMedia(id, item, apply)}
        onDownload={(item) => void downloadMedia(item, id)}
        onOpenFolder={() => void window.mmg.journal.openMediaFolder(id).then((result) => {
          if (!result.ok && result.message) flashStatus(result.message, 'error');
        })}
      />
    </div>
  );
}

async function removeMedia(
  blogId: string,
  item: JournalMediaItemDto,
  apply: (next: JournalMediaPageDto, failure?: 'error' | 'warning') => void,
) {
  const result = await window.mmg.journal.deleteMedia(item.key, blogId, item.localName);
  flashStatus(result.message, result.ok ? 'success' : 'warning');
  if (result.ok) apply(await window.mmg.journal.listMedia({ blogId }), 'warning');
}

async function downloadMedia(item: JournalMediaItemDto, blogId: string) {
  const result = await window.mmg.journal.downloadMedia(item.key, blogId, item.localName);
  if (!result.ok) {
    flashStatus(result.message, 'error');
    return;
  }
  const anchor = document.createElement('a');
  anchor.href = `data:${result.contentType};base64,${result.bytesBase64}`;
  anchor.download = result.fileName;
  anchor.click();
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? '').split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
