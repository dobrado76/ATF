import Markdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import { markdownIncludesImage, resolvePreviewImageUrl } from './previewCover';

export function ArticlePreview({
  markdown,
  featuredImage = '',
  featuredAlt = '',
  imageBaseUrl = '',
}: {
  markdown: string;
  featuredImage?: string;
  featuredAlt?: string;
  imageBaseUrl?: string;
}) {
  const storedCover = featuredImage.trim();
  const cover = resolvePreviewImageUrl(storedCover, imageBaseUrl);
  const showCover = Boolean(cover) && !markdownIncludesImage(markdown, storedCover);
  return (
    <div className="journal-preview markdown">
      {showCover ? <img className="journal-preview-cover" src={cover} alt={featuredAlt.trim()} /> : null}
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, rehypeSanitize]}
        components={{
          img: ({ src, alt, title }) => (
            <img
              src={resolvePreviewImageUrl(typeof src === 'string' ? src : '', imageBaseUrl)}
              alt={typeof alt === 'string' ? alt : ''}
              title={typeof title === 'string' ? title : undefined}
            />
          ),
        }}
      >
        {markdown}
      </Markdown>
    </div>
  );
}
