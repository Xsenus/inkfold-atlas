# Сохранение полного альбома

В сохранении V2 активный заказ и текущие ходы предшествуют альбому, настройкам и архиву. После очередной печати часто меняются только ходы. Раньше игра заново разбирала большой альбом в каждой копии и в подготовленной записи.

Теперь `src/save.ts` повторно использует проверенную часть основной копии **в пределах одного синхронного вызова** `loadSession` или `writeSession`. Условие — точное совпадение строк. Игра воспроизводит исходную запись V2 из разобранных полей, чтобы исключить повторяющиеся ключи и скрытые поля. Каждый текущий лист проходит отдельную проверку. Если только на нём нашлась новая победа, его копия альбома получает отдельную запись. Это важно при решении, можно ли заменить резерв.

Для записей короче 4096 символов, старых схем, нестандартного JSON, изменившейся части с альбомом или записей с необработанными данными в архиве остаётся обычный разбор. На следующем ходе игра заново читает слоты и проверяет рецепты по текущему каталогу. Длина, версия, конфликты вкладок и чтение после записи проверяются по прежним правилам.

## Измерения

Базовая версия — `49006de77c6168283dadfbfbcc2a7e5f14154a83`. В копии для сравнения изменён только `src/save.ts`. Chromium 156.0.8078.79, Linux, окно 390×844 с сенсорным вводом. Время в миллисекундах включает работу с `localStorage`. Измеряются скомпилированные функции без отрисовки интерфейса.

| Замедление CPU | Операция | Медиана до | Медиана после | p95 до | p95 после |
| --- | --- | ---: | ---: | ---: | ---: |
| 1× | Чтение | 10,0 | 8,3 | 41,1 | 22,4 |
| 1× | Запись | 16,45 | 11,4 | 72,8 | 45,9 |
| 4× | Чтение | 38,4 | 35,3 | 91,0 | 92,7 |
| 4× | Запись | 73,65 | 52,0 | 165,9 | 162,9 |

Два слота каждой версии изначально содержат 1000 рецептов из манифеста, ноль и один ход в IA-1000. Запись чередует один и два хода. Порядок версий меняется в каждой паре. После пары сверяются обе строки хранилища. За восемью парами прогрева следуют 50 пар без замедления и 30 пар с замедлением. Это одна серия в каждом режиме. Высокие перцентили зависят от фоновой нагрузки и сборки мусора. При 4× p95 чтения немного вырос. На реальных телефонах задержки требуют отдельной проверки.

На дополнительной записи после серии `JSON.parse` получил строки длиной 139 091 и 139 071 символ до изменения, 139 091 и 96 символов после. Это объём входных данных парсера. Сама сериализация и проверка совпадения строк тоже требуют памяти.

## Проверка и повтор

В `tests/perf-saves.test.mjs` проверяются повторная проверка изменённого уровня, победы в разных активных листах, резерв, повреждённый архив, одинаковые длины разных рецептов, повторяющиеся ключи и неизвестная версия. Дополнительно при разработке сопоставлены результаты чтения и записи для 2200 пар слотов с разными сочетаниями повреждений, добавочных полей, настроек и рецептов. Расхождений в состояниях, статусах и содержимом слотов не обнаружено.

Подготовьте две отдельные копии с зависимостями по `package-lock.json`. В примере базовая копия находится в `../before`. В новой копии выполните тесты и при необходимости отдельный замер в Node.js с хранилищем в памяти.

```sh
npm test
node scripts/benchmark-saves.mjs
(cd ../before && node_modules/.bin/tsc -p tsconfig.engine.json)
cp -R ../before/.test-build ./base
```

Для замера в браузере нужен Playwright с Chromium. Запустите сценарий из новой копии дважды, во второй раз заменив аргументы `1 50` на `4 30`.

```sh
python -B - 1 50 <<'PYTHON'
from playwright.sync_api import sync_playwright
from pathlib import Path
from urllib.parse import urlsplit
import statistics,sys
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
    page=browser.new_page(viewport=dict(width=390,height=844),is_mobile=True,has_touch=True)
    def serve(route):
        path=urlsplit(route.request.url).path[1:]
        if path:route.fulfill(path=Path(path))
        else:route.fulfill(content_type='text/html',body='<title>Lab</title>')
    page.route('http://localhost/**',serve)
    page.goto('http://localhost/')
    cdp=page.context.new_cdp_session(page)
    cdp.send('Emulation.setCPUThrottlingRate',{'rate':float(sys.argv[1])})
    data=page.evaluate("""async n=>{
      const orders=await (await fetch('/docs/campaign-manifest.json')).json()
      const {levels}=await import('/base/levels.js')
      const album=Object.fromEntries(orders.map(({id,revision,verifiedRecipe:moves})=>[id,{revision,moves}]))
      const pairs=await Promise.all(['base','.test-build'].map(async dir=>{
        const {loadSession,writeSession,SLOTS}=await import('/'+dir+'/save.js')
        const last=orders.at(-1), rec=last.verifiedRecipe
        const store={getItem:k=>localStorage.getItem(dir+k),setItem:(k,v)=>localStorage.setItem(dir+k,v)}
        for (const [i,k] of SLOTS.entries()) store.setItem(k,JSON.stringify({schema:2,data:{
          levelId:last.id,current:{revision:last.revision,moves:rec.slice(0,i)},album,muted:true,patterns:true,held:[]
        }}))
        const {s}=loadSession(store,levels)
        let i=0
        return {
          load(){if(loadSession(store,levels).warning)throw Error('load')},
          write(){s.moves=rec.slice(0,1+i++%2);if(writeSession(store,levels,s).primary!=='confirmed')throw Error('write')},
          slots(){return SLOTS.map(k=>store.getItem(k))}
        }
      }))
      const times={load:[[],[]],write:[[],[]]}
      for(let i=-8;i<n;i++){
        for(const j of (i%2?[1,0]:[0,1])){
          for(const key of ['load','write']){
            const start=performance.now()
            pairs[j][key]()
            const elapsed=performance.now()-start
            if(i>=0)times[key][j].push(elapsed)
          }
        }
        if(!pairs[0].slots().every((raw,j)=>raw===pairs[1].slots()[j]))throw Error('Different slots')
      }
      const parser=JSON.parse, allocations=[]
      try{
        for(const pair of pairs){
          let sizes=[]
          JSON.parse=raw=>{sizes.push(raw.length);return parser(raw)}
          pair.write()
          allocations.push(sizes)
        }
      }finally{JSON.parse=parser}
      return {times,allocations}
    }""",int(sys.argv[2]))
    print(browser.version,sys.argv[1],sys.argv[2],data['allocations'])
    for k,rows in data['times'].items():
        print(k,[(round(statistics.median(row),2),round(sorted(row)[int(.95*len(row))],2)) for row in rows])
    browser.close()
PYTHON
```
