import {validate, type Level} from './core.js';
import {makeCampaign} from './campaign.js';
import {controlOrders} from './orders-control.js';
import {secondaryOrders} from './orders-secondary.js';
import {tertiaryOrders} from './orders-tertiary.js';
import {quaternaryOrders} from './orders-quaternary.js';
import {fifthOrders} from './orders-fifth.js';
import {sixthOrders} from './orders-sixth.js';
import {seventhOrders} from './orders-seventh.js';
import {eighthOrders} from './orders-eighth.js';
import {ninthOrders} from './orders-ninth.js';
import {tenthOrders} from './orders-tenth.js';
import {eleventhOrders} from './orders-eleventh.js';
import {twelfthOrders} from './orders-twelfth.js';
import {thirteenthOrders} from './orders-thirteenth.js';
import {fourteenthOrders} from './orders-fourteenth.js';
import {fifteenthOrders} from './orders-fifteenth.js';
import {sixteenthOrders} from './orders-sixteenth.js';
import {seventeenthOrders} from './orders-seventeenth.js';
import {eighteenthOrders} from './orders-eighteenth.js';
import {nineteenthOrders} from './orders-nineteenth.js';
import {twentiethOrders} from './orders-twentieth.js';
import {twentyFirstOrders} from './orders-twenty-first.js';
import {twentySecondOrders} from './orders-twenty-second.js';
import {twentyThirdOrders} from './orders-twenty-third.js';
import {twentyFourthOrders} from './orders-twenty-fourth.js';
import {twentyFifthOrders} from './orders-twenty-fifth.js';
import {twentySixthOrders} from './orders-twenty-sixth.js';
import {twentySeventhOrders} from './orders-twenty-seventh.js';
import {twentyEighthOrders} from './orders-twenty-eighth.js';
import {twentyNinthOrders} from './orders-twenty-ninth.js';
import {thirtiethOrders} from './orders-thirtieth.js';
import {thirtyFirstOrders} from './orders-thirty-first.js';
import {thirtySecondOrders} from './orders-thirty-second.js';
import {thirtyThirdOrders} from './orders-thirty-third.js';
import {thirtyFourthOrders} from './orders-thirty-fourth.js';
import {thirtyFifthOrders} from './orders-thirty-fifth.js';
import {thirtySixthOrders} from './orders-thirty-sixth.js';
import {thirtySeventhOrders} from './orders-thirty-seventh.js';
import {thirtyEighthOrders} from './orders-thirty-eighth.js';
import {thirtyNinthOrders} from './orders-thirty-ninth.js';
import {fortiethOrders} from './orders-fortieth.js';
import {fortyFirstOrders} from './orders-forty-first.js';
import {fortySecondOrders} from './orders-forty-second.js';

export const chapterDefinitions = [
  {id:'street',title:'Улица',first:1,last:8},
  {id:'glasshouse',title:'Оранжерея',first:9,last:16},
  {id:'night',title:'Ночная афиша',first:17,last:24},
  // The next editorial block follows the same immutable ID sequence.
  {id:'mist-maps',title:'Карты тумана',first:25,last:32},
  {id:'depot-mosaic',title:'Мозаика депо',first:33,last:40},
  {id:'labels-and-seals',title:'Бирки и штампы',first:41,last:48},
  {id:'workshop-markings',title:'Разметка цеха',first:49,last:56},
  {id:'type-and-binding',title:'Литеры и переплёт',first:57,last:64},
  {id:'central-archive',title:'Главный архив',first:65,last:72},
  {id:'ghost-ink',title:'Призрачная краска',first:73,last:80},
  {id:'stencil-carousel',title:'Карусель трафаретов',first:81,last:88},
  {id:'last-proof',title:'Последняя правка',first:89,last:96},
  {id:'typecase-branches',title:'Развилки наборной кассы',first:97,last:104},
  {id:'scales-and-locks',title:'Шкалы и блокировки',first:105,last:112},
  {id:'batch-inspection',title:'Контроль партии',first:113,last:120},
  {id:'shelf-print',title:'Оттиски для полки',first:121,last:128},
  {id:'labels-in-motion',title:'Бирки на шарнирах',first:129,last:136},
  {id:'restoration-circuit',title:'Контур исправления',first:137,last:144},
  {id:'trial-press',title:'Пробный пресс',first:145,last:152},
  {id:'register-table',title:'Стол наладки',first:153,last:160},
  {id:'edition-layout',title:'Вёрстка тиража',first:161,last:168},
  {id:'type-inventory',title:'Касса пластин',first:169,last:176},
  {id:'checkpoint-sheet',title:'Контрольный лист',first:177,last:184},
  {id:'edition-proofs',title:'Три эталона',first:185,last:192},
  {id:'proof-choices',title:'Выбор пробного листа',first:193,last:200},
  {id:'little-workshop',title:'Малая мастерская',first:201,last:208},
  {id:'second-edition',title:'Второй тираж',first:209,last:216},
  {id:'marked-proof',title:'Оттиск с изъяном',first:217,last:224},
  {id:'print-window',title:'Окно печатника',first:225,last:232},
  {id:'city-prints',title:'Городские оттиски',first:233,last:240},
  {id:'restorer-choices',title:'Приёмы реставратора',first:241,last:248},
  {id:'binding-tables',title:'Переплётные столы',first:249,last:256},
  {id:'interchange-prints',title:'Схемы развязок',first:257,last:264},
  {id:'fog-harbour',title:'Порт в тумане',first:265,last:272},
  {id:'weather-office',title:'Метеосводка',first:273,last:280},
  {id:'after-last-tram',title:'После последнего трамвая',first:281,last:288},
  {id:'letterpress-post',title:'Литографическая почта',first:289,last:296},
  {id:'four-part-boxes',title:'Стол коробейника',first:297,last:304},
  {id:'shopfront-signs',title:'Мастерская вывесок',first:305,last:312},
  {id:'cartographers-desk',title:'Картографический стол',first:313,last:320},
  {id:'museum-labels',title:'Музейные этикетки',first:321,last:328},
  {id:'roof-engravings',title:'Гравюры на крыше',first:329,last:336},
  {id:'animal-tracks',title:'Звериные следы',first:337,last:344},
  {id:'observatory-windows',title:'Окна обсерватории',first:345,last:352},
  {id:'library-reserves',title:'Книжный фонд',first:353,last:360},
  {id:'ceramic-workshop',title:'Керамический цех',first:361,last:368},
  {id:'mill-diagrams',title:'Мельничные схемы',first:369,last:376},
  {id:'paper-theatre',title:'Бумажный театр',first:377,last:384},
  {id:'clock-workbench',title:'Стол часовщика',first:385,last:392},
  {id:'street-market',title:'Уличный рынок',first:393,last:400},
  {id:'stained-glass',title:'Стёкла и фаски',first:401,last:408},
  {id:'harbour-tides',title:'Пристань и прилив',first:409,last:416},
  {id:'night-tram',title:'Ночной трамвай',first:417,last:424},
  {id:'winter-greenhouse',title:'Зимняя теплица',first:425,last:432},
  {id:'bakery-at-dawn',title:'Тихая пекарня',first:433,last:440},
  {id:'alpine-beacons',title:'Горные маяки',first:441,last:448},
  {id:'exhibition-prints',title:'Выставочные гравюры',first:449,last:456},
  {id:'birds-in-print',title:'Птицы на оттиске',first:457,last:464},
  {id:'tea-table',title:'Чайный стол',first:465,last:472},
  {id:'paper-masks',title:'Бумажные маски',first:473,last:480},
  {id:'river-crossing',title:'Камни у переправы',first:481,last:488},
  {id:'weavers-patterns',title:'Чертежи ткача',first:489,last:496},
  {id:'photographers-negatives',title:'Негативы фотографа',first:497,last:504},
  {id:'orchestra-parts',title:'Листы для оркестра',first:505,last:512},
  {id:'bicycle-yard',title:'Велосипедный двор',first:513,last:520},
  {id:'old-antennas',title:'Альбом старых антенн',first:521,last:528},
  {id:'rain-umbrellas',title:'Зонты после ливня',first:529,last:536},
  {id:'folded-paper',title:'Оригами на столе',first:537,last:544},
  {id:'kiosk-windows',title:'Окна киоска',first:545,last:552},
  {id:'wind-kites',title:'Воздушные змеи',first:553,last:560},
  {id:'chalk-gym',title:'Мел в спортзале',first:561,last:568},
  {id:'lift-diagrams',title:'Чертежи подъёмника',first:569,last:576},
  {id:'snow-prints',title:'Тени на снегу',first:577,last:584},
  {id:'light-laboratory',title:'Лаборатория света',first:585,last:592},
  {id:'herbarium-sheets',title:'Листы гербария',first:593,last:600},
  {id:'shoemakers-bench',title:'Стол сапожника',first:601,last:608},
  {id:'chess-impressions',title:'Шахматные оттиски',first:609,last:616},
  {id:'magnified-marks',title:'Мелочи под лупой',first:617,last:624},
  {id:'bell-casting',title:'Литьё колоколов',first:625,last:632},
  {id:'rope-craft',title:'Морские узлы',first:633,last:640},
  {id:'dig-catalogue',title:'Каталог раскопа',first:641,last:648},
  {id:'lamplighter',title:'Дом фонарщика',first:649,last:656},
  {id:'courtyard-games',title:'Дворовые игры',first:657,last:664},
  {id:'toy-repair',title:'Починка игрушек',first:665,last:672},
  {id:'mineral-catalogue',title:'Картотека минералов',first:673,last:680},
  {id:'paper-pavilions',title:'Макеты павильонов',first:681,last:688},
  {id:'printing-codes',title:'Печатные шифры',first:689,last:696},
  {id:'observatory-prints',title:'Наблюдения обсерватории',first:697,last:704},
  {id:'confectionery-moulds',title:'Формы шоколатье',first:705,last:712},
  {id:'weather-station-cards',title:'Карточки метеостанции',first:713,last:720},
  {id:'seed-packets',title:'Пакеты семян',first:721,last:728},
  {id:'sluice-drawings',title:'Схемы шлюзов',first:729,last:736},
  {id:'printed-cinema',title:'Печатный кинозал',first:737,last:744},
  {id:'regatta-flags',title:'Флаги регаты',first:745,last:752},
  {id:'carving-blocks',title:'Резные доски',first:753,last:760},
  {id:'cave-maps',title:'Карты пещер',first:761,last:768},
  {id:'glass-vessels',title:'Стеклянная посуда',first:769,last:776},
  {id:'luggage-tags',title:'Багажные бирки',first:777,last:784},
  {id:'domino-score-sheets',title:'Домино и счёт',first:785,last:792},
  {id:'wax-cylinders',title:'Восковые цилиндры',first:793,last:800},
  {id:'honeycomb-prints',title:'Пчелиные соты',first:801,last:808},
  {id:'wood-inlay',title:'Деревянная инкрустация',first:809,last:816},
  {id:'shell-impressions',title:'Оттиски раковин',first:817,last:824},
  {id:'paper-fans',title:'Бумажные веера',first:825,last:832},
  {id:'garden-tools',title:'Садовые инструменты',first:833,last:840},
  {id:'seals-and-wax',title:'Сургуч и пломбы',first:841,last:848},
  {id:'tile-panels',title:'Панно из плиток',first:849,last:856},
  {id:'river-lanterns',title:'Фонари над рекой',first:857,last:864},
  {id:'clock-dials',title:'Циферблаты',first:865,last:872},
  {id:'tickets-and-stamps',title:'Билеты и марки',first:873,last:880},
  {id:'north-windows',title:'Северные окна',first:881,last:888},
  {id:'canal-gates',title:'Шлюзы',first:889,last:896},
  {id:'market-labels',title:'Рынок',first:897,last:904},
  {id:'wet-garden',title:'Мокрый сад',first:905,last:912},
  {id:'quiet-windowpanes',title:'Тихие окна',first:913,last:920},
  {id:'bridge-shadows',title:'Мост и тень',first:921,last:928},
  {id:'atlas-stamps',title:'Печати для атласа',first:929,last:936},
  {id:'cloth-light',title:'Ткань и свет',first:937,last:944},
  {id:'far-edges',title:'Дальний край',first:945,last:952},
  {id:'master-workbench',title:'Стол мастера',first:953,last:960},
  {id:'map-seams',title:'Края карты',first:961,last:968},
  {id:'hour-marks',title:'Час работы',first:969,last:976},
  {id:'signal-proof',title:'Сигнальный оттиск',first:977,last:984},
  {id:'before-print',title:'Перед тиражом',first:985,last:992},
  {id:'final-imprint',title:'Последняя печать',first:993,last:1000}
] as const;

export const levels: Level[] = [
  {id:'IA-0001',revision:1,title:'Марка на угол',brief:'На конверте не хватает одной синей марки. Поставьте её в верхний левый угол.',note:'Первая краска оставляет след только под выступами пластины.',target:['B.','..'],plates:[{id:'stamp',title:'Марка',ink:'B',mask:['#.','..'],turns:[0]}]},
  {id:'IA-0002',revision:1,title:'Башня на площади',brief:'Площадь пересекает башню. У пересечения должна остаться кирпичная краска.',note:'Поверх старой краски ложится новая. Порядок имеет значение.',target:['.B.','OOO','.B.'],plates:[
    {id:'square',title:'Площадь',ink:'O',mask:['...','###','...'],turns:[0]}, {id:'tower',title:'Башня',ink:'B',mask:['.#.','.#.','.#.'],turns:[0]}]},
  {id:'IA-0003',revision:1,title:'Ступень типографа',brief:'Поверните ступень так, чтобы внизу справа выглядывала бумага.',note:'Крутите рамку, а не маленький отпечаток внутри неё.',target:['BB','B.'],plates:[{id:'step',title:'Ступень',ink:'B',mask:['##','.#'],turns:[0,1,2,3]}]},
  {id:'IA-0004',revision:1,title:'Окно во дворе',brief:'Сложите две рамы. Сквозь центр должно быть видно небо цвета бумаги.',note:'Совпадающие по цвету края не мешают друг другу.',target:['KKK','K.K','KKK'],plates:[{id:'lintels',title:'Перемычки',ink:'K',mask:['###','...','###'],turns:[0]},{id:'posts',title:'Стойки',ink:'K',mask:['#.#','#.#','#.#'],turns:[0]}]},
  {id:'IA-0005',revision:1,title:'Город после дождя',brief:'Отпечатайте улицу поверх синего водостока. Два фонаря можно зажечь в любой момент.',note:'Не у каждой задачи один порядок. Сверяйте сам лист с заказом.',target:['KBK','OOO','.B.'],plates:[
    {id:'lanterns',title:'Фонари',ink:'K',mask:['#.#','...','...'],turns:[0]}, {id:'street',title:'Улица',ink:'O',mask:['...','###','...'],turns:[0]}, {id:'drain',title:'Водосток',ink:'B',mask:['.#.','.#.','.#.'],turns:[0]}]},
  ...controlOrders,
  ...secondaryOrders,
  ...tertiaryOrders,
  ...quaternaryOrders,
  ...fifthOrders,
  ...sixthOrders,
  ...seventhOrders,
  ...eighthOrders,
  ...ninthOrders,
  ...tenthOrders,
  ...eleventhOrders,
  ...twelfthOrders,
  ...thirteenthOrders,
  ...fourteenthOrders,
  ...fifteenthOrders,
  ...sixteenthOrders,
  ...seventeenthOrders,
  ...eighteenthOrders,
  ...nineteenthOrders,
  ...twentiethOrders,
  ...twentyFirstOrders,
  ...twentySecondOrders,
  ...twentyThirdOrders,
  ...twentyFourthOrders,
  ...twentyFifthOrders,
  ...twentySixthOrders,
  ...twentySeventhOrders,
  ...twentyEighthOrders,
  ...twentyNinthOrders,
  ...thirtiethOrders,
  ...thirtyFirstOrders,
  ...thirtySecondOrders,
  ...thirtyThirdOrders,
  ...thirtyFourthOrders,
  ...thirtyFifthOrders,
  ...thirtySixthOrders,
  ...thirtySeventhOrders,
  ...thirtyEighthOrders,
  ...thirtyNinthOrders,
  ...fortiethOrders,
  ...fortyFirstOrders,
  ...fortySecondOrders
];
levels.forEach(validate);
export const catalog=makeCampaign(chapterDefinitions,levels);
