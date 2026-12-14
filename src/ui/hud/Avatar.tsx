// 간단한 프로필 이미지: 동물 닉네임이면 그 동물, 아니면 닉네임으로 만든 대칭 픽셀 무늬
import { NICK_NOUN } from '../../engine/data/community';

const ANIMAL: Record<string, string> = {
  수달: '🦦',
  펭귄: '🐧',
  고양이: '🐱',
  여우: '🦊',
  판다: '🐼',
  다람쥐: '🐿️',
  부엉이: '🦉',
  고래: '🐳',
  호랑이: '🐯',
  너구리: '🦝',
  알파카: '🦙',
  거북이: '🐢',
  햄스터: '🐹',
  코알라: '🐨',
  돌고래: '🐬',
  사슴: '🦌',
  오리: '🦆',
  물개: '🦭',
  치타: '🐆',
  두더지: '🐭',
};

function hash(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function Avatar({ name, size = 34 }: { name: string; size?: number }) {
  const h = hash(name);
  const hue = h % 360;
  const noun = NICK_NOUN.find((n) => name.includes(n));
  if (noun) {
    return (
      <span className="ava" style={{ width: size, height: size, background: `hsl(${hue} 55% 82%)`, fontSize: size * 0.58 }} aria-hidden>
        {ANIMAL[noun]}
      </span>
    );
  }
  // 5×5 좌우 대칭 무늬 (익명·고정닉)
  const cells: [number, number][] = [];
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 3; x++) {
      if ((h >>> (y * 3 + x)) & 1) {
        cells.push([x, y]);
        if (x < 2) cells.push([4 - x, y]);
      }
    }
  const fg = `hsl(${hue} 70% 62%)`;
  return (
    <svg className="ava" width={size} height={size} viewBox="-1 -1 7 7" aria-hidden style={{ background: `hsl(${hue} 35% 16%)` }}>
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1.02} height={1.02} fill={fg} />
      ))}
    </svg>
  );
}
