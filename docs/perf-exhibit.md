# Печать и поиск подсказок

При воспроизведении рецепта игра сразу наносит краску на лист. Предпросмотр по-прежнему возвращает отдельный массив координат в порядке обхода исходной пластины. Поворот учитывает поля квадратной рамки. Функция проверки победы сравнивает ячейки без склеивания двух строк для каждого правильного рецепта. Сохранились проверки повторных пластин и недопустимых поворотов.

Подсказка проходит по ходам один раз. Для каждого шага сохраняются номера использованных пластин и клетки, отличающиеся от цели. Новый отпечаток меняет только закрытые им клетки. Если игрок попал в тупик, поиск использует уже известное состояние перед каждым шагом. Для шести пластин получается до семи состояний с учётом чистого листа. После ответа эти данные освобождаются.

## Измерения

Базовая версия — `eacc599f2737a864cc63acaaa0e42ea00f9e383a`. В экспериментальной копии изменены только `src/core.ts` и `src/guidance.ts`. Время указано в миллисекундах для каждой операции из таблицы.

| Задача | До | После |
| --- | ---: | ---: |
| Воспроизведение 1 000 решений | 12,4 | 8,7 |
| Проверка 1 000 побед | 11,1 | 6,3 |
| Подсказка и показ хода на 1 000 листах | 51,3 | 25,9 |
| Подсказка для 1 000 решений в обратном порядке | 63,4 | 29,9 |
| Запись одного хода при 1 000 принятых заказах | 75,2 | 65,2 |

Три запуска Chromium 156.0.8078.79 в Linux. Эмуляция мобильного окна 390×844 с сенсорным вводом и замедлением CPU в четыре раза. Для каждой операции в одном процессе чередуются две версии. После пяти пар прогрева берётся медиана 15 пар, в таблице приведена медиана трёх запусков. Измеряются скомпилированные модули без отрисовки и сетевого ввода. Скорость на реальном устройстве и задержка от касания до следующего кадра требуют отдельной проверки.

Для подсказок берутся проверенные рецепты из манифеста без последнего слоя, затем те же рецепты целиком в обратном порядке. Обратный порядок не обязательно приводит в тупик. Для записи используются два слота в памяти. В последнем заказе чередуются один и два слоя. Время записи включает разбор и сериализацию данных полного альбома. Ускорение записи менее устойчиво, чем результат для подсказок. В одном из трёх запусков запись заняла 75,2 мс до изменения и 75,8 мс после него.

## Проверка и повтор

`tests/press-geometry.test.mjs` проверяет порядок координат для четырёх поворотов каждой пластины, перенос за пределы листа, изменение маски и разрешённых углов, ошибочные ходы и вызовы с нестандартными данными. Независимый прямой перебор `scripts/audit-guidance.mjs` проверяет все 355 122 состояния из 1 000 заказов. Дополнительно при разработке сопоставлены 729 084 полных ответа старой и новой функции `guide`, включая текст, клетку, ход и число отмен. Различий не обнаружено.

Для повтора подготовьте две отдельные копии с установленными по `package-lock.json` зависимостями. Базовая копия в примере расположена в `../before`. Выполните в новой копии на Linux с Playwright и Chromium следующие команды.

```sh
npm test
node scripts/audit-guidance.mjs
(cd ../before && node_modules/.bin/tsc -p tsconfig.engine.json)
cp -R ../before/.test-build ./base
```

Для каждой серии измерений запустите из того же каталога этот сценарий.

```sh
python -B - <<'PYTHON'
from pathlib import Path
from statistics import median
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium')
    page = browser.new_page(viewport={'width':390,'height':844}, has_touch=True, is_mobile=True)
    def serve(route):
        path = urlsplit(route.request.url).path[1:]
        if path:
            route.fulfill(path=Path(path))
        else:
            route.fulfill(body='<title>Lab</title>',content_type='text/html')
    page.route('http://localhost/**',serve)
    page.goto('http://localhost/')
    cdp = page.context.new_cdp_session(page)
    cdp.send('Emulation.setCPUThrottlingRate',{'rate':4})
    result = page.evaluate("""async () => {
      const paths=(await (await fetch('/docs/campaign-manifest.json')).json()).map(r=>r.verifiedRecipe)
      const short=paths.map(p=>p.slice(0,-1)),reverse=paths.map(p=>p.slice().reverse())
      const cases=[]
      for(const dir of ['base','.test-build']){
        const [{levels},{guide},{replay,won},{SLOTS,loadSession,writeSession}]=
          await Promise.all(['levels','guidance','core','save'].map(m=>import('/'+dir+'/'+m+'.js')))
        const album=Object.fromEntries(levels.map(({id,revision},i)=>[id,{revision,moves:paths[i]}]))
        const last=levels.at(-1)
        const bytes=[0,1].map(i=>JSON.stringify({schema:2,data:{levelId:last.id,
          current:{revision:last.revision,moves:paths.at(-1).slice(0,i)},album,muted:true,patterns:true,held:[]}}))
        const store={getItem:k=>bytes[SLOTS.indexOf(k)],setItem:(k,v)=>{bytes[SLOTS.indexOf(k)]=v}}
        const {s}=loadSession(store,levels)
        let n=0
        cases.push({
          replay(){for(let i=0;i<1000;i++)replay(levels[i],paths[i])},
          won(){for(let i=0;i<1000;i++)if(!won(levels[i],paths[i]))throw Error('win')},
          hints(){for(let i=0;i<1000;i++){guide(levels[i],short[i]);guide(levels[i],short[i],true)}},
          undo(){for(let i=0;i<1000;i++)guide(levels[i],reverse[i],true)},
          write(){
            s.moves=paths.at(-1).slice(0,1+n++%2)
            if(writeSession(store,levels,s).primary!=='confirmed')throw Error('write')
          }
        })
      }
      const stats={}
      for(const name of Object.keys(cases[0])){
        const times=[[],[]]
        for(let i=-5;i<15;i++)for(const j of (i%2?[1,0]:[0,1])){
          const t=performance.now()
          cases[j][name]()
          const elapsed=performance.now()-t
          if(i>=0)times[j].push(elapsed)
        }
        stats[name]=times
      }
      return stats
    }""")
    print(browser.version)
    for key,rows in result.items():
        print(key,*[round(median(row),2) for row in rows])
    browser.close()
PYTHON
```
