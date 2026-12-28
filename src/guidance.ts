import {coverage, inks, type Cell, type Level, type Move} from './core.js';

export type Guidance = {
  message: string;
  cell: number;
  move: Move | null;
  undo: number;
};

// A validated order has at most 25 cells and six plates. Each fits in its own bit set.
type Placement = {move: Move; plate: number; footprint: number; wrong: number};
type Step = {placement: Placement; layers: number; cell: number};

function placements(level: Level, target: string): Placement[] {
  const options: Placement[] = [];
  for (let i=0; i<level.plates.length; i++) {
    const p = level.plates[i];
    for (const turn of p.turns) {
      let footprint = 0, wrong = 0;
      for (const index of coverage(p.mask, turn)) {
        footprint |= 1 << index;
        if (p.ink !== target[index]) wrong |= 1 << index;
      }
      options.push({move: {id: p.id, turn}, plate: 1 << i, footprint, wrong});
    }
  }
  return options;
}

// Build a continuation from the top layer back. Only a later layer can hide a
// wrong mark. Even a currently correct cell may need that layer as a cover.
// Breadth first gives a shortest continuation. Keep the player's choice on ties.
function continuation(options: Placement[], used: number, missing: number, selected?: Move) {
  const rank = (m: Move) => m.id === selected?.id ? (m.turn === selected.turn ? 2 : 1) : 0;
  const seen = new Set<number>();
  let frontier = [{used, covered: 0}];
  for (let layers = 1; frontier.length; layers++) {
    const next: typeof frontier = [];
    let best: Step | undefined;
    for (const state of frontier) {
      for (const p of options) {
        if (state.used & p.plate || p.wrong & ~state.covered || !(p.footprint & ~state.covered)) continue;
        const covered = state.covered | p.footprint;
        if (!(missing & ~covered)) {
          // This mismatch is fixed now and remains visible through the later layers.
          const step = {placement: p, layers, cell: firstBit(missing & ~state.covered)};
          if (!selected || rank(p.move) === 2) return step;
          if (!best || rank(p.move) > rank(best.placement.move)) best = step;
        } else if (!best) {
          const used = state.used | p.plate;
          const key = (covered << 6) | used;
          if (seen.has(key)) continue;
          seen.add(key);
          next.push({used, covered});
        }
      }
    }
    if (best) return best;
    frontier = next;
  }
  return undefined;
}

// Orders are fixed during play. Keep this optional challenge off the startup
// path and independent of which solution a player has saved in their album.
const minima = new WeakMap<Level, number>();
export function minimumLayers(level: Level): number | null {
  const cached = minima.get(level);
  if (cached !== undefined) return cached;
  const target = level.target.join('');
  const missing = blankDifferences(target);
  const plan = continuation(placements(level, target), 0, missing);
  if (!plan) return null;
  minima.set(level, plan.layers);
  return plan.layers;
}

function blankDifferences(target: string) {
  let missing = 0;
  for (let i=0; i<target.length; i++) if (target[i] !== '.') missing |= 1 << i;
  return missing;
}

function firstBit(mask: number) {
  return 31 - Math.clz32(mask & -mask);
}

function clue(step: Step, selected?: Move) {
  const {move, wrong} = step.placement;
  if (selected?.id === move.id && selected.turn !== move.turn) return 'Проверьте поворот выбранной пластины.';
  if (step.layers === 1) return 'Хватит одного слоя. Сверьте пунктир со всеми оставшимися отличиями.';
  if (wrong) return 'Нужная пластина оставит и лишний след. Позже его можно перекрыть.';
  return 'Найдите пластину, которая добавит этот знак и сохранит все верные клетки.';
}

export function guide(level: Level, moves: readonly Move[], reveal = false, selected?: Move, goal = Infinity): Guidance | null {
  const target = level.target.join(''), n = level.target.length;
  const options = placements(level, target);
  const compare = (cell: number) =>
    'Сравните строку ' + (1 + Math.floor(cell / n)) + ', столбец ' + (1 + cell % n) +
    '. В образце: ' + inks[target[cell] as Cell].label + '.';
  // A pressed plate replaces the mismatches inside its footprint and leaves
  // everything else intact. At most seven prefix states are needed for undo.
  const differences = [blankDifferences(target)], taken = [0];
  for (let i=0; i<moves.length; i++) {
    const move = moves[i];
    const index = level.plates.findIndex(p => p.id === move.id);
    const p = options.find(q => q.plate === (1 << index) && q.move.turn === move.turn);
    if (index < 0 || !p || taken[i] & p.plate) throw new Error('illegal move');
    differences.push((differences[i] & ~p.footprint) | p.wrong);
    taken.push(taken[i] | p.plate);
  }
  let blocked = 0, overBudget = false;
  // Find the longest playable prefix, including an alternative route or repair.
  for (let undo = 0; undo <= moves.length; undo++) {
    const length = moves.length - undo;
    const missing = differences[length], used = taken[length];
    if (!missing && !undo) return null;
    const step = missing ? continuation(options, used, missing, selected) : undefined;
    // A route can require a master proof. Keep the longest prefix from
    // which the goal is still reachable, even after the limit was exceeded.
    if (step && length + step.layers > goal) {
      if (!undo) {
        blocked = step.cell;
        overBudget = true;
      }
      continue;
    }
    if (!step && missing) {
      if (!undo) {
        const reachable = options.reduce((bits, q) => used & q.plate ? bits : bits | (q.footprint & ~q.wrong), 0);
        const stain = [...target].findIndex((c, i) => c === '.' && (missing & (1 << i)) !== 0);
        blocked = stain >= 0 ? stain : firstBit((missing & ~reachable) || missing);
      }
      continue;
    }
    if (undo) {
      const layers = undo === 1 ? 'последний слой' : undo + (undo < 5 ? ' слоя' : ' слоёв');
      const reason = overBudget ? 'Для знака мастера нужно меньше слоёв.' : target[blocked] === '.' ? 'Здесь нужна чистая бумага.' : 'Оставшимися пластинами узор не собрать.';
      return {message: reason + ' Снимите ' + layers + '. ' + compare(blocked), cell: blocked, move: null, undo};
    }
    if (step) {
      const {cell, placement: {move}} = step;
      const plate = level.plates.find(q => q.id === move.id)!;
      const action = 'Попробуйте «' + plate.title + '» (' + move.turn * 90 + '°).';
      const message = reveal ? action + ' ' + compare(cell)
        : compare(cell) + ' ' + (moves.length ? clue(step, selected) : level.note);
      return {message, cell, move: reveal ? move : null, undo: 0};
    }
  }
  return null;
}

// One working stack, several possible angles. Compute the prefix once. The
// cache lives only as long as this exact stack on the illuminated press.
export function inspectStack(level: Level, stack: readonly Move[]) {
  const target = level.target.join('');
  const options = placements(level, target);
  const blank = blankDifferences(target);
  const find = (move: Move) => options.find(p => p.move.id === move.id && p.move.turn === move.turn);
  let used = 0, missing = blank;
  for (const move of stack) {
    const p = find(move);
    if (!p || used & p.plate) throw Error('Invalid layer');
    used |= p.plate;
    missing = (missing & ~p.footprint) | p.wrong;
  }
  const cache = new Map<Placement, {left: number | null; stain: number; matched: number}>();
  return (move: Move) => {
    const pose = find(move);
    if (!pose || used & pose.plate || !missing) throw Error('Unavailable plate');
    const cached = cache.get(pose);
    if (cached) return cached;
    const diff = (missing & ~pose.footprint) | pose.wrong;
    const paper = diff & ~blank;
    // An inked white margin cannot be restored by another ink.
    const left = !diff ? 0 : paper ? null :
      continuation(options, used | pose.plate, diff)?.layers ?? null;
    let matched = target.length;
    for (let bits = diff; bits; bits &= bits - 1) matched--;
    const result = {left, stain: paper ? firstBit(paper) : -1, matched};
    cache.set(pose, result);
    return result;
  };
}

// Short prompts for the press. The catalog retains its original briefs in
// historical checkpoints, while the workshop can describe the actual controls.
const prompts: Readonly<Record<string, string>> = {
  'IA-0001': 'Пунктир слева вверху показывает, где появится марка. Нажмите «Опустить пресс».',
  'IA-0002': 'Площадь и башня пересекаются в центре. Какая краска должна лечь сверху? «Отменить ход» снимает последний слой.',
  'IA-0003': 'Оставьте правый нижний угол пустым. Нажмите «Повернуть» или коснитесь синей клетки образца, чтобы подобрать угол.',
  'IA-0004': 'Соберите окно из стоек и перемычек. Углы можно закрасить дважды, а в центре оставьте чистую бумагу.',
  'IA-0005': 'Улица проходит поверх водостока. Что изменится, если зажечь фонари в самом начале?',
  'IA-0006': 'В «Пробе» поверните опоры так, чтобы вторая строка осталась чистой.',
  'IA-0007': 'Найдите изгиб рельсов по двум пустым клеткам слева. На пересечении оставьте кирпичный след остановки.',
  'IA-0009': 'Между верхними крестами видна синяя полоса. Какой след она закрывает?',
  'IA-0010': 'Сравните середину второго столбца. Где лист накрыл пыльцу, а где она легла на лист?',
  'IA-0011': 'Одну пластину можно отложить. Берегите верхнюю строку. Убрать с неё краску можно только отменой хода.',
  'IA-0012': 'От проволоки виден лишь крест слева. Что скрывает верхняя заклёпка?',
  'IA-0014': 'У двух узоров разные повороты. Сверьте их по пустой второй строке.',
  'IA-0016': 'Все четыре пластины касаются центра свода. Чей след останется на виду?',
  'IA-0017': 'У лодки три отметки. Две из них обрамляют синюю клетку в четвёртой строке.',
  'IA-0019': 'В середине второй строки сходятся три слоя. Что скрывает клипсу?',
  'IA-0020': 'Окна над и под сигналом одинаковы. Поворот кулисы выдаёт единственный пустой угол.',
  'IA-0022': 'По сторонам от нижнего креста видна медь. Где её перекрывает лента?',
  'IA-0024': 'У ночной афиши пять слоёв. Какая пластина без поворота ставит тёмный крест в левом нижнем углу?',
  'IA-0032': 'Вторая строка кончается двумя крестами. Под каким из них течёт синий рукав?',
  'IA-0038': 'В центре замка сходятся обе кромки. Какая пластина закроет стык?',
  'IA-0040': 'В среднем ряду круги чередуются с крестами. Где подпись прерывает тёмную полосу моста?',
  'IA-0048': 'Внизу справа два кирпичных круга рядом. Под каким из них скрыт синий след?',
  'IA-0053': 'Метка выреза всегда касается центра. Куда уходит второй след?',
  'IA-0056': 'Соберите знак на воротах. Малый номер меняет середину рисунка. На срезе диагонали оставьте чистую бумагу.',
  'IA-0057': 'Поворотную линию можно положить и под основу. Тогда найдите, где потребуется угловая поправка.',
  'IA-0062': 'У каждой каймы свои повороты. Оставьте верхний ряд и центр чистыми.',
  'IA-0070': 'У застёжек разные повороты. В центре карточки оставьте тёмный крест, под ним — синюю полосу.',
  'IA-0082': 'Сверьте косой рычаг по трём синим полосам во второй строке.',
  'IA-0084': 'В четвёртой строке синие клетки разделены крестом. Чей след под ним?',
  'IA-0089': 'У пробника два следа. Левый нужен в образце. Чем закрыть второй?',
  'IA-0100': 'Где тёмный отрезок пересекает синюю рейку в нижнем ряду?',
  'IA-0105': 'Угол линейки закреплён. Сверьте оба поворота крючка по левому краю.',
  'IA-0120': 'Три угла заняты крестами. Сверьте кирпичный край по трём просветам внизу.',
  'IA-0132': 'В образце нет тёмной краски. Какая из двух проб оставит крест на чистой бумаге?',
  'IA-0177': 'Где тёмную точку ещё можно скрыть, если подложка уже на листе?',
  'IA-0206': 'Справа три метки подряд, слева лишь одна. На каком краю поместится синяя пара?',
  'IA-0219': 'Поверните пробную строку. Где пятно можно перекрыть, а где нужна чистая бумага?',
  'IA-0233': 'При каком повороте синяя кромка заденет круг во второй строке?',
  'IA-0248': 'Цельную литеру можно заменить двумя частями. Сколько нажатий пресса сэкономит удачный поворот?',
  'IA-0267': 'В каждом уголке три стекла. Как совместить их, чтобы зажглись все четыре?',
  'IA-0336': 'Кирпичная кромка касается двух углов. Поверните её и найдите, куда переместится третий след.',
  'IA-0354': 'Две синие точки в одном столбце. Можно ли поставить обе без резервной пластины?',
  'IA-0450': 'В паспарту можно обойтись без вертикальной полосы. Если она уже на листе, найдите две рамки, которые скроют её.',
  'IA-0479': 'Примерьте общую складку к маске. Какие кресты скроются под росписью?',
  'IA-0600': 'У листа всего один просвет, справа в четвёртой строке. Проверьте, какой поворот рамки сохранит его.',
  'IA-0608': 'Узнайте, какая пластина должна лечь и под кирпичный посад, и под тёмную боковину. Дальше пути расходятся.',
  'IA-0615': 'Синие пластины отличаются одной клеткой. Чем скрыть лишний след?',
  'IA-0720': 'На карточке ветра пять отметок. Сколько из них скроется под другими красками?',
  'IA-0736': 'Внизу нет синего. Чем перекрыть след мерного знака в последней строке?',
  'IA-0931': 'На диагонали три синие клетки. Какую из них ставня теряет при повороте?',
  'IA-0950': 'В образце один крест в углу. Сравните крюки по числу лишних следов.',
  'IA-0987': 'У кирпичной метки три положения. Какое из них оставляет пятно на белом поле?',
  'IA-0998': 'У каждой метки свой поворот. Сверьте левый нижний угол с синим краем, а верхнюю строку — с кирпичной меткой.',
  'IA-1000': 'Соберите обложку атласа. На самом верху оставьте тёмный край, под ним — два кирпичных квадрата рядом.',
};

export function workshopBrief(level: Level): string {
  return prompts[level.id] ?? level.brief;
}
