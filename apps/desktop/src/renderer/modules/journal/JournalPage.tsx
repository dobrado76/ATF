import { useParams } from 'react-router-dom';
import { MEANINGFULNESS_BLOG_ID } from '@mmg/domain/journal/blogIds';
import { JournalEditor } from './JournalEditor';
import { JournalList } from './JournalList';

export function JournalPage() {
  const { blogId, articleId } = useParams();
  const active = blogId || MEANINGFULNESS_BLOG_ID;
  if (articleId) return <JournalEditor blogId={active} articleId={articleId} />;
  return <JournalList blogId={active} />;
}
