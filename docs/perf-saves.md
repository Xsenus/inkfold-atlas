# Автосохранение на тысячном заказе

После каждого хода игра заново проверяет оба слота и все победы. В полном альбоме основной слот занимает около 139 тысяч символов. Если поменялся только текущий лист, следующая запись может обойтись разбором коротких заголовков. В контрольном вызове суммарная длина строк, переданных в `JSON.parse`, снизилась со 139 187 до 96 символов.

## Что хранится между ходами

Внутри `writeSession` для каждой открытой сессии остаётся не более одной разобранной записи V2. Игра составляет её из заголовка и общей части двух записей, прошедших точную проверку формата. Пользоваться ею можно только после подтверждения записи чтением из основного слота и при полном совпадении его строки на следующем ходе. Данные чужой вкладки, результаты `loadSession` и изменяемые объекты активного листа в этот кэш не попадают.

При каждой записи игра проверяет ходы против текущего каталога, включая случаи, когда у пластины поменялась маска без смены номера ревизии. Сверки перед записью, повторное чтение после неё и правила ротации резерва остались прежними. При передаче восстановленных архивных записей в открытую сессию и после восстановления черновика игра освобождает сохранённый разбор. Формат обоих слотов остаётся прежним.

## Измерения в Chromium

Сравнение с `c36a007`, изменён только `src/save.ts`. Chromium 156.0.8078.79, Linux, эмуляция окна 390×844 с сенсорным вводом. В таблице время синхронного вызова `writeSession` с настоящим `localStorage` по `performance.now()`. Измеряется скомпилированный модуль без рендера. После восьми пар прогрева порядок версий в каждой следующей паре меняется. Обе строки хранилища после каждой пары должны совпасть с базовой версией.

| Победы / черновики | Замедление CPU | Пар | Медиана до, мс | После, мс | p95 до, мс | После, мс |
|---|---|---|---|---|---|---|
| 1 000 / 0 | 1× | 100 | 6,2 | 4,6 | 11,9 | 7,8 |
| 1 000 / 0 | 4× | 60 | 34,2 | 25,8 | 52,1 | 38,9 |
| 500 / 350 | 1× | 50 | 5,6 | 4,3 | 13,0 | 7,9 |
| 12 / 0 | 1× | 100 | 0,3 | 0,3 | 0,6 | 0,9 |

На небольшом альбоме порог в 4096 символов отключает повторное использование. Изменения там остаются в пределах долей миллисекунды, p95 вырос. Каждая строка отражает одну серию. Сборка мусора и фоновая нагрузка заметно влияют на разброс. В отдельной серии, где перед каждой записью выполнялась ещё и загрузка альбома, при 1× p95 записи вырос с 24,4 до 53,5 мс. Ускорение первого открытия игры и время на физическом телефоне не измерялись.

Выигрыш на полных альбомах требует дополнительной памяти. В Chromium после сборки мусора средний прирост занятой кучи на открытую сессию составил примерно 285 КБ до изменения и 470 КБ после. В тесте удерживались пять сессий с 1 000 победами, затем ещё десять. Каждая сессия сохранялась четыре раза. Измерялась разница `Runtime.getHeapUsage().usedSize` после `HeapProfiler.collectGarbage`, делённая на десять. В обычной игре открыта одна сессия. Пиковая память во время записи может отличаться.

## Проверка и повтор

Тесты `tests/perf-saves.test.mjs` проверяют повторный ход после изменения маски и рецепта, независимость архива после второй победы, отказ хранилища и конфликт вкладок с одинаковой длиной записей. При разработке дополнительно сопоставлены 250 пар слотов в сериях из семи записей. Статусы, содержимое обоих слотов и повторно загруженные сессии совпали с исходной реализацией.

Подготовьте две копии с зависимостями из `package-lock.json`. В базовой выполните `node_modules/.bin/tsc -p tsconfig.engine.json`, в новой — `npm test`. Скопируйте `.test-build` базовой копии в папку `base` новой. Следующий сценарий запускается из новой копии. Для второго замера укажите аргументы `4 60`. Для меньших альбомов замените `orders.map` при сборке альбома на `orders.slice(0,500).map` или `orders.slice(0,12).map`. В сценарии с черновиками для каждого заказа из `orders.slice(500,850)` добавьте в `held` запись `current` с решением без последнего хода.

```sh
python -B - 1 100 <<'PY'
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
    page.evaluate("""async n=>{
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
      window.pairs=pairs
    }""")
    cdp.send('Performance.enable',{'timeDomain':'threadTicks'})
    def cpu():
        return next(m['value'] for m in cdp.send('Performance.getMetrics')['metrics'] if m['name']=='ThreadTime')
    elapsed=[[],[]]
    real=[[],[]]
    for i in range(-8,int(sys.argv[2])):
        for j in (i%2,1-i%2):
            start=cpu()
            duration=page.evaluate("j=>{const t=performance.now();pairs[j].write();return performance.now()-t}",j)
            dt=(cpu()-start)*1000
            if i>=0:
                elapsed[j].append(dt)
                real[j].append(duration)
        assert page.evaluate("pairs[0].slots().every((s,j)=>s===pairs[1].slots()[j])")
    print(browser.version,sys.argv[1],sys.argv[2])
    for k,rows in [('cpu',elapsed),('wall',real)]:
        print(k,[(round(statistics.median(row),2),round(sorted(row)[int(.95*len(row))],2)) for row in rows])
    browser.close()
PY
```
