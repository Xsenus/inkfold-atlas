// Local browser harness only. Repeated stamps intentionally stand in for content;
// never imported by the shipped app, manifest, or release command.
import {makeCampaign} from '../../src/campaign.js';
import {startGame} from '../../src/start.js';
import type {Level} from '../../src/core.js';

const levels:Level[]=Array.from({length:1000},(_,i)=>({
  id:'IA-'+String(i+1).padStart(4,'0'),revision:1,title:'Синтетический заказ '+(i+1),
  brief:'Макет для проверки интерфейса. Не контент кампании.',note:'Проверка интерфейса.',
  target:['B.','..'],plates:[{id:'scale-stamp',title:'Штамп теста',ink:'B',mask:['#.','..'],turns:[0]}]
}));
const definitions=Array.from({length:50},(_,i)=>({
  id:'synthetic-'+(i+1),title:'Тестовая серия '+(i+1),first:20*i+1,last:20*i+20
}));
startGame(makeCampaign(definitions,levels));
