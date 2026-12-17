import {validate, type Level} from './core.js';

export const levels: Level[] = [
  {id:'IA-0001',revision:1,title:'Марка на угол',brief:'На конверте не хватает одной синей марки. Поставьте её в верхний левый угол.',note:'Первая краска оставляет след только под выступами пластины.',target:['B.','..'],plates:[{id:'stamp',title:'Марка',ink:'B',mask:['#.','..'],turns:[0]}]},
  {id:'IA-0002',revision:1,title:'Башня на площади',brief:'Площадь пересекает башню. У пересечения должна остаться кирпичная краска.',note:'Поверх старой краски ложится новая. Порядок имеет значение.',target:['.B.','OOO','.B.'],plates:[
    {id:'square',title:'Площадь',ink:'O',mask:['...','###','...'],turns:[0]}, {id:'tower',title:'Башня',ink:'B',mask:['.#.','.#.','.#.'],turns:[0]}]},
  {id:'IA-0003',revision:1,title:'Ступень типографа',brief:'Поверните ступень так, чтобы внизу справа выглядывала бумага.',note:'Крутите рамку, а не маленький отпечаток внутри неё.',target:['BB','B.'],plates:[{id:'step',title:'Ступень',ink:'B',mask:['##','.#'],turns:[0,1,2,3]}]},
  {id:'IA-0004',revision:1,title:'Окно во дворе',brief:'Сложите две рамы. Сквозь центр должно быть видно небо цвета бумаги.',note:'Совпадающие по цвету края не мешают друг другу.',target:['KKK','K.K','KKK'],plates:[{id:'lintels',title:'Перемычки',ink:'K',mask:['###','...','###'],turns:[0]},{id:'posts',title:'Стойки',ink:'K',mask:['#.#','#.#','#.#'],turns:[0]}]},
  {id:'IA-0005',revision:1,title:'Город после дождя',brief:'Отпечатайте улицу поверх синего водостока. Два фонаря можно зажечь в любой момент.',note:'Не у каждой задачи один порядок. Сверяйте сам лист с заказом.',target:['KBK','OOO','.B.'],plates:[
    {id:'lanterns',title:'Фонари',ink:'K',mask:['#.#','...','...'],turns:[0]}, {id:'street',title:'Улица',ink:'O',mask:['...','###','...'],turns:[0]}, {id:'drain',title:'Водосток',ink:'B',mask:['.#.','.#.','.#.'],turns:[0]}]}
];
levels.forEach(validate);
if(new Set(levels.map(l=>l.id)).size!==levels.length)throw new Error('duplicate level id');
