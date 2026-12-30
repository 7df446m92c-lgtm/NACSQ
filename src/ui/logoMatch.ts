// 로고 파일 이름으로 회사를 찾는다. 티커(STRK.png)가 가장 확실하고, 한글·영문 회사 이름도 알아본다.
import { listingOf } from '../engine/listings';
import { ALL_COMPANIES } from '../engine/data/companies';
import { shortName } from '../engine/data/nicknames';
import { PROFILES } from '../engine/data/profiles';

/** 약칭·법인명에서 바로 나오지 않는 흔한 표기 */
const EXTRA: Record<string, string[]> = {
  STRK: ['stark', '스타크'],
  WYLT: ['weyland', 'yutani', '웨이랜드', '유타니'],
  KUAT: ['kuat', '쿠앗'],
  ARSK: ['arasaka'],
  KTAO: ['kang', 'kangtao', '캉타오'],
  BRAY: ['clovis', 'bray', '클로비스', '브레이'],
  ANHM: ['anaheim', '애너하임', '아나하임'],
  MLTC: ['militech'],
  UMBR: ['umbrella', '엄브렐라'],
  SHRA: ['shinra', '신라'],
  CYDY: ['cyberdyne', '사이버다인'],
  WAYN: ['wayne', '웨인'],
  TYRL: ['tyrell', '타이렐'],
  LUCH: ['lucheng', '루청'],
  ARQB: ['arquebus', '아르카부스'],
  ORCA: ['orca', '오르카'],
  BALM: ['balam', '발람'],
  VISK: ['vishkar', '비슈카르'],
  OMNC: ['omnica', '옴니카'],
  DPHI: ['delphi', '델파이'],
  VSKA: ['volskaya', '볼스카야'],
  OSCP: ['oscorp'],
  TRAT: ['traumateam', '트라우마팀'],
  APTS: ['aperture', '애퍼처', '애퍼쳐'],
  INGT: ['ingen', '인젠'],
  HELX: ['helix', '헬릭스'],
};

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9가-힣]/g, '');

const ALIASES: [string, string[]][] = ALL_COMPANIES.map((c) => {
  const all = [c.name, shortName(c.ticker, c.name), PROFILES[c.ticker]?.en ?? '', ...(EXTRA[c.ticker] ?? listingOf(c.ticker)?.aliases ?? [])].map(squash);
  return [c.ticker, [...new Set(all)].filter((a) => a.length >= 2)];
});

/** 짧은 영문 이름(orca, kuat)은 다른 낱말 속에 우연히 들어가기 쉬워 낱말이 통째로 같을 때만 인정한다 */
const wordOnly = (a: string) => /^[a-z0-9]{1,5}$/.test(a);

/** 회사를 하나로 정할 수 없으면 undefined */
export function matchTicker(fileName: string): string | undefined {
  // 맥에서 온 이름은 한글 자모가 풀려 있어 먼저 합친다
  const base = fileName
    .normalize('NFC')
    .split(/[\\/]/)
    .pop()!
    .replace(/\.[^.]+$/, '');
  const words = base.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const byTicker = ALL_COMPANIES.filter((c) => words.includes(c.ticker.toLowerCase()));
  if (byTicker.length === 1) return byTicker[0].ticker;
  if (byTicker.length > 1) return undefined;
  const flat = squash(base);
  const hit = ALIASES.filter(([, as]) => as.some((a) => (wordOnly(a) ? words.includes(a) : flat.includes(a))));
  return hit.length === 1 ? hit[0][0] : undefined;
}
