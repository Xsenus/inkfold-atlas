import type {Campaign} from './campaign.js';
import {coverage, won, type Level, type Move, type Turn} from './core.js';
import {createPuzzleBook, tiles, type Store} from './puzzle-book.js';
import {SLOTS} from './save.js';

export type Binding = {
  id: string;
  title: string;
  brief: string;
  order: number;
  level: Level;
  layers: readonly Move[];
  minimum: number;
};
export type Swap = {at: number};

export const BINDING_KEY = SLOTS[0] + '.binding.v1.';
export const bindingChapters: readonly string[] = [
  'Первый разворот', 'Двойные листы', 'Скрытые швы', 'Золотой обрез'
];

// Bottom to top. The last digit is a fixed number of quarter turns.
// The order of these entries and of their layers is part of the save format.
const sheets = [
  [387, 1, 'blue0 line0',
    'Часовая риска', 'Верхняя пластина закрывает две синие метки. Поменяйте соседние слои местами.'],
  [33, 1, 'right0 left1 split0',
    'Развилка в депо', 'Тёмные метки уже на месте. Сравните две стрелки под развилкой.'],
  [937, 2, 'c0 a0 b0',
    'Кромка зари', 'Вторую клетку второго ряда делят три пластины. Видна только верхняя из них.'],
  [20, 2, 'light1 rail0 curtain2',
    'За кулисой', 'Сигнал и тяга не пересекаются. Найдите, какой слой закрыл их оба.'],
  [857, 3, 'a0 b0 f0',
    'Речное окно', 'Следите за синим углом внизу справа. На него претендует и тёмная пластина.'],
  [582, 3, 'a0 b0 d0 c0',
    'Тень калитки', 'Синий блик и тень одного цвета, но только тень доходит до левого верхнего угла.'],

  [453, 4, 'front0 r0 c0 l0',
    'Две рамки', 'Левая рамка спорит с правой в начале четвёртого ряда. Там должна остаться синяя метка.'],
  [530, 4, 'o0 cap0 rain0 wide0',
    'Под зонтом', 'Кирпичное крепление пересекает дождевую дорожку слева. Сверьте первый столбец с образцом.'],
  [298, 5, 'patch0 dark2 flap0 seal0',
    'Вскрытый пакет', 'Синяя пломба закрывает часть клапана. Различайте её и заплатку по нижнему ряду.'],
  [853, 5, 'd0 c0 a2 f0',
    'Край панно', 'У двух синих диагоналей разные соседи. Проверьте, какая из них закрывает тёмную плитку.'],
  [464, 6, 'chim0 tile0 gable0 join0',
    'Стая на крыше', 'Труба и черепица пересекаются под стаей. Скрытый обмен пригодится, когда стая сместится.'],
  [442, 6, 'rock0 b0 pin0 flag0 a0',
    'Огни долины', 'С дальним проблеском флаг делит левый край, с ближним — верхний. Сверьте оба края.'],

  [419, 7, 'dot0 switch0 rail2 sign0 wire0',
    'Ночная стрелка', 'Быстрый способ вернуть две метки удлиняет путь. Сначала присмотритесь к скрытым слоям.'],
  [563, 7, 'd0 b0 c0 a0 e2',
    'Меловой круг', 'Круг и штрихи встречаются в верхнем ряду. Чтобы различить их, проверьте правый край.'],
  [495, 8, 'e0 b0 d0 c0 a0',
    'Узел бахромы', 'Оба узла синие. Только один из них должен закрывать продольную нить в четвёртом ряду.'],
  [488, 8, 'tip0 ch0 k0 b0 o0',
    'Камни у брода', 'У воды две тёмные границы. Сравните начало второго и третьего рядов.'],
  [583, 9, 'd0 e0 c0 a0 b0',
    'След полоза', 'Синяя линия льда должна быть видна слева в третьем ряду, но скрыта во втором.'],
  [612, 10, 'e0 d0 c0 b0 a0',
    'Ход коня', 'Конь и рама спорят за левый верхний угол. Затем проследите за соседней синей меткой.'],

  [421, 10, 'beam0 clip0 under0 box0 rack0 reserve1',
    'Багажная полка', 'Торец чемодана нужен и тогда, когда его не видно. Сверьте правый нижний угол с образцом.'],
  [440, 11, 'glow0 b0 shade0 shelf2 a0 case0',
    'До открытия', 'Сразу три обмена вернут по одной метке. Сравните, куда после каждого попадёт полка.'],
  [450, 12, 'r0 t0 a0 b0 h0 v2',
    'Под паспарту', 'В образце осталась одна синяя клетка. Проверьте, что прикрывает каждую из двух полос.'],
  [600, 13, 'e0 f0 c0 d0 b0 a0',
    'Прожилки листа', 'В начале четвёртого ряда встречаются три краски. Сверьте цвет подписи с нижней рамкой.'],
  [416, 14, 'post0 joint0 rail0 beam0 span1 foot0',
    'Разводной мост', 'Нижний столб пересекает и опору, и поручень. Проверьте обе его метки справа внизу.'],
  [444, 15, 'mark0 a0 tip0 orange0 cloud0 dark0',
    'Низкое облако', 'Одни пары слоёв не соприкасаются. Свяжите их через третью пластину с общими метками.']
] as const;

const letters = 'ABCDE';
function moveAt(letter: string): Swap | undefined {
  const at = letters.indexOf(letter);
  if (letter && at >= 0) return {at};
}
function exchange(board: string, at: number) {
  return board.slice(0,at) + board[at+1] + board[at] + board.slice(at+2);
}

// Build a final order from the top down. A layer can be placed next if
// everything it would spoil is covered by already chosen layers. Lifting
// it costs one exchange per as-yet unchosen layer above it. Thus every
// inverted pair costs exactly one, the optimum for adjacent exchanges.
function hint(p: Binding, board: string): Swap | null {
  const goal = p.level.target.join('');
  const layers = tiles(board).map(i => {
    const {id,turn} = p.layers[i];
    const plate = p.level.plates.find(a=>a.id===id)!;
    let mask = 0, wrong = 0;
    for (const cell of coverage(plate.mask,turn)) {
      mask |= 1 << cell;
      if (goal[cell] !== plate.ink) wrong |= 1 << cell;
    }
    return {mask,wrong};
  });
  // A set determines the covered cells and the relative order of all
  // remaining plates. At most 2^6 sets, allocated only on a hint request.
  type Plan = {cost:number; move:Swap|null};
  const memo: Plan[] = [];
  function plan(placed: number, covered: number): Plan {
    if (memo[placed]) return memo[placed];
    let best: Plan = {cost:Infinity, move:null};
    let above = 0;
    for (let i=layers.length-1; i>=0; i--) {
      if (placed & (1<<i)) continue;
      const {mask,wrong} = layers[i];
      if (!(wrong & ~covered)) {
        const next = plan(placed | (1<<i), covered | mask);
        if (above + next.cost < best.cost)
          best = {cost:above + next.cost, move:above ? {at:i} : next.move};
      }
      above++;
    }
    return memo[placed] = above ? best : {cost:0, move:null};
  }
  return plan(0,0).move;
}

export function createBindingBook(catalog: Campaign, storage: Store, tab: Store) {
  const puzzles: readonly Binding[] = sheets.map(([order,minimum,stack,title,brief],i) => ({
    id:'binding-'+String(i+1).padStart(2,'0'), title, brief, order, minimum,
    level:catalog.orders[order-1].level,
    layers:stack.split(' ').map(token=>({id:token.slice(0,-1),turn:Number(token.at(-1)) as Turn}))
  }));
  const book = createPuzzleBook<Binding,Swap>(storage,tab,{
    puzzles, key:BINDING_KEY, moveAt,
    boardKey:p=>'012345'.slice(0,p.layers.length),
    target:p=>board=>won(p.level,tiles(board).map(i=>p.layers[i])),
    encode:(p,m)=>{
      if (m && Number.isInteger(m.at) && m.at>=0 && m.at+1<p.layers.length) return letters[m.at];
    },
    apply:(_,board,c)=>exchange(board,letters.indexOf(c)),
    suggest:(p,a)=>hint(p,a.boards[a.at]),
    unavailable:'Не удалось подтвердить сохранение переплёта. После перезагрузки изменения могут исчезнуть.',
    damaged:'Некоторые записи переплёта не распознаны и оставлены без изменений.'
  });
  return Object.assign(book,{puzzles});
}
