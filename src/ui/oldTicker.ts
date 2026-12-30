// 캉 타오의 예전 티커 KANG으로 이 기기에 저장된 값(관심 종목, 가격 알림, 직접 고른 로고)을 KTAO로 옮긴다.
// 다른 파일이 저장소를 읽기 전에 돌아야 하므로 main.tsx에서 가장 먼저 부른다.
for (const store of ['localStorage', 'sessionStorage'] as const) {
  try {
    const s = window[store];
    for (const k of Object.keys(s)) {
      const v = s.getItem(k);
      if (k.startsWith('nacsq') && v?.includes('"KANG"')) s.setItem(k, v.replaceAll('"KANG"', '"KTAO"'));
    }
  } catch {
    /* 저장소를 못 쓰는 브라우저 */
  }
}
export {};
