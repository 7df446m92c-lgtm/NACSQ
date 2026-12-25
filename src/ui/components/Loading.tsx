// 엔진 시작 화면: 가운데 로고와 이름, 아래에 진행 막대와 안내 한 줄만 둔다
import { NacsqMark } from './Logo';
import './loading.css';

export function Loading({ stage, p, error }: { stage: string; p: number; error: string | null }) {
  const catching = stage.includes('따라잡');
  const pct = Math.round(Math.min(1, Math.max(0, p)) * 100);
  const width = catching ? 8 + pct * 0.92 : 8;
  const note = !catching ? '차트를 불러오고 있어요' : pct >= 100 ? '화면을 준비하고 있어요' : `밀린 시세를 따라잡는 중 ${pct}%`;
  return (
    <div className={`ld${error ? ' ld-fail' : ''}`}>
      <div className="ld-brand">
        <NacsqMark className="ld-logo" size={104} />
        <b>NACSQ</b>
      </div>
      {!error ? (
        <div className="ld-foot">
          <div className="ld-bar" role="progressbar" aria-label="시작하는 중" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(width)}>
            <i style={{ width: `${width}%` }} />
          </div>
          <p>{note}</p>
        </div>
      ) : (
        <div className="ld-foot">
          <p className="ld-err-t">엔진을 켜지 못했어요</p>
          <button onClick={() => location.reload()}>다시 시도</button>
          <details>
            <summary>오류 내용 보기</summary>
            <pre>{error}</pre>
          </details>
        </div>
      )}
    </div>
  );
}
