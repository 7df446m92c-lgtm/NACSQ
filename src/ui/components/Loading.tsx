export function Loading({ stage, p, error }: { stage: string; p: number; error: string | null }) {
  return (
    <div className="loading">
      <div className="loading-globe" aria-hidden>
        <div className="ring r1" />
        <div className="ring r2" />
        <div className="ring r3" />
      </div>
      <h1>NACSQ</h1>
      <p className="muted">{error ? '엔진을 켜지 못했어요' : stage}</p>
      {!error && (
        <div className="bar">
          <i style={{ width: `${Math.round(Math.min(1, Math.max(0.03, p)) * 100)}%` }} />
        </div>
      )}
      {error && <pre className="err">{error}</pre>}
    </div>
  );
}
