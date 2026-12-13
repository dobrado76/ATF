import type { JournalDetailDto } from '../../../shared/contracts';
import { ModalBackdrop } from '../../components/ModalBackdrop';
import { diffArticles, diffSummary, type DiffPart } from './articleDiff';

type Article = JournalDetailDto['record']['article'];

export function ArticleDiffDialog({
  title,
  base,
  local,
  onClose,
}: {
  title: string;
  base: Article | null;
  local: Article;
  onClose: () => void;
}) {
  const rows = base ? diffArticles(base, local) : [];
  return (
    <ModalBackdrop onClose={onClose} allowBackdropDismiss>
      <div className="modal-dialog journal-diff-dialog" role="dialog" aria-modal="true" aria-labelledby="journal-diff-title" onClick={(event) => event.stopPropagation()}>
        <header className="journal-diff-toolbar">
          <div>
            <h3 id="journal-diff-title">Diff · {title || 'Untitled article'}</h3>
            <p>{base ? diffSummary(rows) : 'The published revision could not be read.'}</p>
          </div>
          <button type="button" className="btn" onClick={onClose}>Close</button>
        </header>
        {base ? (
          <>
            <ul className="journal-diff-legend">
              <li className="is-removed">Removed</li>
              <li className="is-added">Added</li>
              <li className="is-changed">Changed</li>
            </ul>
            <div className="journal-diff" role="table" aria-label="Published base and local article">
              <div className="journal-diff-head" role="row">
                <span role="columnheader">Base</span>
                <span role="columnheader">Local</span>
              </div>
              <div className="journal-diff-body">
                {rows.map((row, index) => (
                  <div key={index} className={`journal-diff-row is-${row.kind}`} role="row">
                    <DiffCell number={row.leftNumber} parts={row.leftParts} text={row.left} />
                    <DiffCell number={row.rightNumber} parts={row.rightParts} text={row.right} />
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </ModalBackdrop>
  );
}

function DiffCell({ number, parts, text }: { number: number | null; parts: DiffPart[]; text: string }) {
  return (
    <div className="journal-diff-cell" role="cell">
      <span className="journal-diff-gutter">{number ?? ''}</span>
      <pre>{parts.length > 0 ? parts.map((part, index) => (
        <span key={index} className={part.mark ? `journal-diff-mark is-${part.mark}` : undefined}>{part.text}</span>
      )) : text}</pre>
    </div>
  );
}

export function articlesDiffer(base: Article | null, local: Article): boolean {
  if (!base) return false;
  return diffArticles(base, local).some((row) => row.kind !== 'equal');
}
