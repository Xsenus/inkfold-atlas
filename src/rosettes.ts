export type Rosette = {
  title: string;
  brief: string;
  sectors: number;
  start: readonly number[];
  links: readonly (readonly number[])[];
  minimum: number;
};
export type Spin = {ring: number; dir: 1 | -1};

export const glassChapters: readonly string[] = [
  'Первый свет', 'Стеклянный сад', 'Морской ветер', 'Звёздное небо'
];

// Each row describes one clockwise press, from the innermost ring out.
// Neighbours move only when explicitly listed in that row. No cascade.
function pane(title: string, brief: string, sectors: number, start: number[], links: number[][], minimum: number): Rosette {
  return Object.freeze({
    title, brief, sectors, minimum,
    start: Object.freeze(start),
    links: Object.freeze(links.map(row => Object.freeze(row)))
  });
}

export const rosettes: readonly Rosette[] = Object.freeze([
  pane('Первый луч', 'Верните обе метки наверх. Каждое нажатие сдвигает кольцо на один сектор.',
    6, [0,5], [[1,0],[0,1]], 1),
  pane('Два окна', 'Кольца свободны. Для каждой метки выберите короткий путь до верха.',
    6, [1,5], [[1,0],[0,1]], 2),
  pane('Золотая кромка', 'Внутреннее кольцо тянет за собой внешнее. Внешнее можно повернуть отдельно.',
    6, [5,0], [[1,1],[0,1]], 2),
  pane('Длинная тень', 'Теперь ведёт внешнее кольцо. Посмотрите, какую часть пути метки пройдут вместе.',
    6, [3,2], [[1,0],[1,1]], 3),
  pane('Блик на стекле', 'Когда вы крутите внутреннее кольцо, соседняя метка идёт в другую сторону.',
    6, [2,5], [[1,-1],[0,1]], 3),
  pane('Солнечные часы', 'Внутренняя метка уже наверху. Что с ней сделает поворот внешнего кольца?',
    6, [0,2], [[1,0],[-1,1]], 4),

  pane('Первая почка', 'У третьего кольца нет связей. Найдите пару меток, которые могут двигаться вместе.',
    8, [1,0,6], [[1,1,0],[0,1,0],[0,0,1]], 4),
  pane('Три лепестка', 'Среднее кольцо поворачивает все три. Расстояния между метками при этом сохраняются.',
    8, [3,2,1], [[1,0,0],[1,1,1],[0,0,1]], 4),
  pane('Крылья бабочки', 'Среднее кольцо разводит соседей в разные стороны. Следите за внешней меткой.',
    8, [1,2,4], [[1,0,0],[1,1,-1],[0,0,1]], 5),
  pane('Вьюнок', 'Две метки стоят на одном луче. Можно ли вернуть их наверх одним и тем же кольцом?',
    8, [2,2,3], [[1,1,0],[0,1,1],[0,0,1]], 5),
  pane('Капли росы', 'Оба крайних кольца задевают среднее. При каких поворотах их действие сложится?',
    8, [6,6,2], [[1,1,0],[0,1,0],[0,-1,1]], 6),
  pane('Плетёная арка', 'Каждый ход сдвигает среднюю метку. Придумайте, как вернуть её на место.',
    8, [1,0,2], [[1,1,0],[1,1,1],[0,1,1]], 6),

  pane('Две бухты', 'Здесь две независимые пары. Сравните, в какую сторону движется сосед в каждой паре.',
    10, [9,0,4,8], [[1,1,0,0],[0,1,0,0],[0,0,1,0],[0,0,-1,1]], 6),
  pane('Встречные волны', 'На третье кольцо влияют два соседа. Попробуйте выровнять его только их поворотами.',
    10, [7,8,6,7], [[1,1,0,0],[0,1,-1,0],[0,0,1,0],[0,0,1,1]], 7),
  pane('Морской конёк', 'Второе кольцо разводит соседей. Что произойдёт с внешней меткой, когда вы повернёте третье?',
    10, [7,1,3,0], [[1,0,0,0],[-1,1,1,0],[0,0,1,1],[0,0,0,1]], 7),
  pane('Полный прилив', 'Внешней метке осталось пол-оборота. Сравните оба пути и движение её соседа.',
    10, [0,0,6,5], [[1,0,0,0],[-1,1,0,0],[0,-1,1,0],[0,0,-1,1]], 8),
  pane('Дальний маяк', 'Внешнее кольцо поворачивает третье. Проверьте, действует ли эта связь в обе стороны.',
    10, [9,1,5,9], [[1,1,0,0],[1,1,1,0],[0,1,1,0],[0,0,-1,1]], 8),
  pane('Ход под парусом', 'Два средних кольца задевают друг друга. Их встречные повороты сдвинут только края.',
    10, [0,8,3,1], [[1,1,0,0],[1,1,1,0],[0,1,1,1],[0,0,1,1]], 9),

  pane('След метеора', 'Средние метки совпали. Проверьте, как двигать их вместе, меняя положение крайних.',
    12, [7,11,11,8], [[1,1,0,0],[1,1,1,0],[0,1,1,-1],[0,0,0,1]], 9),
  pane('Двойная звезда', 'Сравните пары совпавших меток. Какое кольцо можно повернуть, не тревожа соседей?',
    12, [5,2,2,5], [[1,1,0,0],[-1,1,-1,0],[0,-1,1,1],[0,0,0,1]], 10),
  pane('Лунный узел', 'Средние метки по разные стороны от верха. Один поворот сближает их, другой сдвигает вместе.',
    12, [10,1,11,6], [[1,1,0,0],[1,1,-1,0],[0,1,1,-1],[0,0,1,1]], 10),
  pane('Пояс Ориона', 'В каждой паре соседей одно кольцо ведёт второе за собой, а второе крутит первое в обратную сторону.',
    12, [5,3,8,10], [[1,-1,0,0],[1,1,1,0],[0,-1,1,1],[0,0,-1,1]], 11),
  pane('Затмение', 'Средние метки уже наверху. Найдите пару поворотов, после которых они обе вернутся.',
    12, [11,0,0,4], [[1,-1,0,0],[-1,1,1,0],[0,1,1,-1],[0,0,-1,1]], 11),
  pane('Полярная звезда', 'Все метки на одном луче. Чтобы вернуть их наверх, сначала придётся их развести.',
    12, [1,1,1,1], [[1,-1,0,0],[1,1,-1,0],[0,1,1,-1],[0,0,1,1]], 12)
]);

function valid(level: Rosette, at: readonly number[]) {
  const n = level.start.length, s = level.sectors;
  if (!Array.isArray(at) || at.length !== n || n < 2 || n > 4 ||
      (s !== 6 && s !== 8 && s !== 10 && s !== 12) || level.links.length !== n) return false;
  for (let i=0; i<n; i++) {
    if (!Number.isInteger(at[i]) || at[i] < 0 || at[i] >= s) return false;
    const row = level.links[i];
    if (!row || row.length !== n || row[i] !== 1) return false;
    for (let j=0; j<n; j++) {
      if (row[j] !== 0 && (Math.abs(i-j) > 1 || (row[j] !== 1 && row[j] !== -1))) return false;
    }
  }
  return true;
}

export function spin(level: Rosette, at: readonly number[], move: Spin): number[] {
  if (!valid(level,at) || !move || !Number.isInteger(move.ring) || move.ring < 0 ||
      move.ring >= at.length || (move.dir !== 1 && move.dir !== -1))
    throw new RangeError('Invalid glass position or spin');
  const row = level.links[move.ring], s = level.sectors;
  return at.map((value,i) => (value + move.dir*row[i] + s) % s);
}

// A position is a base-s number. The smallest key is the goal and the largest
// is 12^4-1. Step through the digits without allocating an array per neighbour.
function turn(key: number, s: number, row: readonly number[], dir: number) {
  let result = 0, place = 1;
  for (const delta of row) {
    const digit = key % s;
    result += ((digit + s + dir*delta) % s) * place;
    key = (key-digit) / s;
    place *= s;
  }
  return result;
}

function search(level: Rosette) {
  const {sectors,links} = level, size = sectors ** links.length;
  const queue = new Uint16Array(size), toward = new Uint8Array(size);
  // Seed the queue with zero. Every other key is queued once, when assigned
  // its first (therefore shortest) step towards zero.
  let head = 0, tail = 1;
  return (key: number) => {
    while (!toward[key] && head < tail) {
      const here = queue[head++];
      for (let ring=0; ring<links.length; ring++) {
        for (let sign=0; sign<2; sign++) {
          const from = turn(here, sectors, links[ring], sign ? 1 : -1);
          if (from && !toward[from]) {
            toward[from] = 1 + 2*ring + sign;
            queue[tail++] = from;
          }
        }
      }
    }
    if (!toward[key]) return null;
    const plan: Spin[] = [];
    while (key) {
      const step = toward[key]-1, ring = step >> 1, dir = step & 1 ? -1 : 1;
      plan.push({ring,dir});
      key = turn(key,sectors,links[ring],dir);
    }
    return plan;
  };
}

let cache: {sectors: number; links: Rosette['links']; solve: ReturnType<typeof search>} | undefined;

export function solveGlass(level: Rosette, at: readonly number[]): Spin[] | null {
  if (!valid(level,at)) return null;
  let key = 0;
  for (let i=at.length-1; i>=0; i--) key = key*level.sectors + at[i];
  if (!key) return [];
  const {sectors,links} = level;
  if (cache?.links !== links || cache.sectors !== sectors) cache = {sectors,links,solve:search(level)};
  return cache.solve(key);
}
