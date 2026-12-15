// 기사 댓글 목록: 원 댓글 아래에 답글을 묶고, 답글은 "답글 N개"로 접어 둔다. 많으면 처음엔 일부만 보여 준다.
import { useMemo, useState } from 'react';
import { threadComments, type ArticleComment } from '../../engine/articleComments';
import { ago } from '../format';
import { Avatar } from './Avatar';

const FIRST = 30;

export function CommentList({ comments, now, newsTime }: { comments: ArticleComment[]; now: number; newsTime: number }) {
  const groups = useMemo(() => threadComments(comments), [comments]);
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [all, setAll] = useState(false);
  const shown = all ? groups : groups.slice(0, FIRST);
  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  if (!groups.length) return <ul className="art-comments"><li className="dim small">{now - newsTime < 3600_000 ? '아직 댓글이 없어요. 곧 달릴 거예요.' : '댓글이 없어요.'}</li></ul>;
  return (
    <ul className="art-comments">
      {shown.map(({ top, replies }) => (
        <li key={top.id}>
          <Row c={top} now={now} />
          {replies.length > 0 && (
            <button className="cm-replies small" onClick={() => toggle(top.id)}>
              답글 {replies.length}개 {open.has(top.id) ? '▴' : '▾'}
            </button>
          )}
          {open.has(top.id) && (
            <ul className="cm-reply-list">
              {replies.map((r) => (
                <li key={r.id} className="reply">
                  <Row c={r} now={now} />
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
      {!all && groups.length > FIRST && (
        <li>
          <button className="cm-more small" onClick={() => setAll(true)}>
            댓글 {groups.length - FIRST}개 더 보기
          </button>
        </li>
      )}
    </ul>
  );
}

function Row({ c, now }: { c: ArticleComment; now: number }) {
  return (
    <>
      <div className="small nd-cm-head">
        <Avatar name={c.author} size={20} />
        <b className={c.fixed ? 'author fixed' : 'author'}>{c.author}</b>
        <span className="dim"> · {ago(c.time, now)}</span>
        <span className="dim right">♡ {c.likes}</span>
      </div>
      <p>{c.text}</p>
    </>
  );
}
