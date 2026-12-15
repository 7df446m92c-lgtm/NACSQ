// 저장 상태와 저장 파일 내보내기/불러오기 (다른 기기로 옮길 때)
import { useRef, useState } from 'react';
import type { EngineView } from '../useEngine';
import { ago, clock, int } from '../format';
import type { SaveFile } from '../../worker/protocol';
import { desktop } from '../desktop';

export function SavePanel({ eng }: { eng: EngineView }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const now = eng.snap?.now ?? Date.now();

  const exportSave = async () => {
    setBusy('내보내는 중');
    try {
      const r = await eng.request({ kind: 'export' });
      if (r.kind !== 'export') throw new Error('내보내기 실패');
      const blob = new Blob([JSON.stringify(r.data)], { type: 'application/json' });
      const a = document.createElement('a');
      const d = new Date(r.data.exportedAt + 9 * 3600_000);
      a.href = URL.createObjectURL(blob);
      a.download = `nacsq-save-${d.toISOString().slice(0, 16).replace(/[-:T]/g, '')}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      setMsg(`저장 파일을 만들었어요 (${(blob.size / 1e6).toFixed(1)}MB). 다른 기기에서 '불러오기'로 이어서 볼 수 있어요.`);
    } catch (e) {
      setMsg(String((e as Error).message ?? e));
    }
    setBusy(null);
  };

  const importSave = async (f: File) => {
    if (!confirm('지금 기기의 시장을 이 저장 파일로 바꿀까요? 지금 진행 상황은 덮어써져요.')) return;
    setBusy('불러오는 중');
    try {
      const data = JSON.parse(await f.text()) as SaveFile;
      await eng.request({ kind: 'import', data });
      setMsg(`불러왔어요. 저장 파일 시각(${clock(data.exportedAt)}) 이후의 시장을 따라잡았어요.`);
    } catch (e) {
      setMsg(`불러오지 못했어요: ${String((e as Error).message ?? e)}`);
    }
    setBusy(null);
  };

  return (
    <div className="save-panel">
      <h4>진행 상황 저장</h4>
      <p className="dim">
        {eng.memory
          ? '지금은 시계를 옮긴 임시 시장이라 저장하지 않아요.'
          : <>시장은 모든 기기가 함께 보는 공용 세계라서 폰·PC 어디서 열어도 같은 시각엔 같은 시세예요. 내 계좌(현금·보유 주식·주문)와 지난 기사는 이 기기에 저장돼요. 다른 기기로 계좌를 옮기려면 내보내기/불러오기를 쓰세요.{' '}
            {desktop ? <>PC 저장 파일: {desktop.saveDir} (5분마다·닫을 때 자동 저장{eng.pcSavedAt ? ` · 마지막 ${ago(eng.pcSavedAt, now)}` : ''}).</> : null}{' '}
            {desktop ? '앱 안에도 자동 저장돼요' : '이 브라우저에 자동 저장돼요'}{eng.savedAt ? ` · 마지막 저장 ${ago(eng.savedAt, now)}` : ''}. 보관 중: 기사 {int(eng.stored?.news ?? 0)}건 · NUX Space 글 {int(eng.stored?.posts ?? 0)}건.
            {eng.persisted === false && ' 브라우저가 영구 저장을 허락하지 않아서, 오래 안 들어오면 지워질 수 있어요. 홈 화면에 추가하면 더 안전해요.'}
            {eng.persisted === true && ' 영구 저장 허락됨.'}</>}
      </p>
      <div className="save-actions">
        <button onClick={exportSave} disabled={!!busy || eng.memory}>
          저장 파일 내보내기
        </button>
        <button onClick={() => file.current?.click()} disabled={!!busy || eng.memory}>
          저장 파일 불러오기
        </button>
        {desktop && (
          <>
            <button
              onClick={async () => {
                setBusy('PC에 저장하는 중');
                const path = await eng.saveToPc().catch((e) => `실패: ${String(e)}`);
                setBusy(null);
                setMsg(path ? `PC에 저장했어요: ${path}` : '저장하지 못했어요');
              }}
              disabled={!!busy}
            >
              지금 PC에 저장
            </button>
            <button onClick={() => void desktop!.openFolder()}>저장 폴더 열기</button>
          </>
        )}
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void importSave(f);
          }}
        />
      </div>
      {(busy || msg) && <p className="save-msg">{busy ?? msg}</p>}
    </div>
  );
}
