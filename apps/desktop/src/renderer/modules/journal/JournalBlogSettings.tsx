import { useParams } from 'react-router-dom';
import { JournalConnectionPanel } from '../settings/JournalConnectionPanel';

export function JournalBlogSettings() {
  const { blogId } = useParams();
  return <JournalConnectionPanel blogId={blogId ?? ''} creating={!blogId} page />;
}
