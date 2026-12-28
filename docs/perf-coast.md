# Запуск каталога и первое обращение к пластинам

При загрузке новой игры нужен один заказ из 1 000. В сборке Vite каждый заказ сразу проходит `validate`. Маска до 25 клеток проверяется в исходном битовом представлении. Она должна быть целым положительным числом, все её отметки должны помещаться в квадрат. Проверка поворотов отслеживает четыре возможных угла в одном числе. Повторы, дробные углы и значения другого типа отклоняются. Остались проверки целей, идентификаторов, красок, миграций и порядка кампании.

При первом обращении к пластинам заказа игра раскрывает его маски в строки, копирует повороты и подключает названия. Массивы остаются независимыми. Ссылка на готовый массив стабильна. При проверке после замены массива или изменения размера листа игра обращается к актуальным данным. При чтении знаков мастера число пластин в ещё не открытых заказах доступно без распаковки. Формат сборки, исходные уровни и сохранения прежние.

## Замер

Базовая версия — `2e57d12508900bbf8beb10aa40404fd06fa563f6`. В экспериментальной копии изменены `src/core.ts`, `src/decode-orders.ts`, `src/mastery.ts`, добавлен `src/packed-plates.ts`. Linux, Chromium 156.0.8078.79, Node.js 24.22.3.

| Показатель | До | После |
| --- | ---: | ---: |
| CPU на создание и проверку каталога, мс | 46,21 | 29,26 |
| CPU на первое обращение ко всем 5 308 пластинам, мс | 1,75 | 11,30 |
| CPU на обе операции вместе, мс | 48,37 | 41,06 |
| Куча V8 после создания каталога, байт | 2 764 730 | 2 314 464 |
| Куча V8 после чтения всех пластин, байт | 2 764 730 | 2 794 624 |
| Файл JS полной игры, байт | 445 530 | 446 446 |

Изолированный модуль каталога исполняется в новом `iframe` без сети и интерфейса. За тремя парами прогрева следуют 12 пар с чередованием порядка. Время потока берётся из CDP `ThreadTime`, включая вызов команды браузера. Сборка мусора выполняется вне измеряемых интервалов перед каждым измерением размера кучи. Для каждой строки берётся медиана. Для общей длительности сначала суммируются два интервала каждого запуска.

Часть затрат перенесена на первое обращение к конкретному заказу. Если уже собран весь альбом, проверка рецептов потребует раскрыть все пластины. В таком случае в замере оставалось на 29 894 байта больше занятой памяти. Время чтения хранилища измеряется отдельно.

В полной игре с локального сервера gzip после запуска и сборки мусора медиана занятой кучи V8 уменьшилась с 3 705 752 до 3 250 920 байт. Размер JS в gzip уровня 9 вырос с 249 602 до 249 971 байта. Замер проведён с окном 390×840 при замедлении CPU в четыре раза, в новых контекстах браузера. После пары прогрева выполнены 10 пар с чередованием порядка.

От начала навигации до появления пластины и доступной кнопки пресса прошло 1 936,30 мс до изменения и 1 924,95 мс после по медиане. При параллельной нагрузке разброс составил 682–4 532 мс и 871–2 700 мс соответственно. Эти данные не позволяют оценить выигрыш в общем времени загрузки или скорости на физическом телефоне.

После смены сборки на том же адресе сохранились оба слота с незавершённым IA-0984. Заказы IA-0984 и IA-1000 удалось закончить при отключённой сети без дополнительных запросов.

## Проверка и повтор

`tests/packed-plates.test.mjs` проверяет отказ на повреждённых данных до открытия заказа, повторную проверку при изменении масок, доступ к замороженному заказу, независимость массивов и чтение знаков мастера. `tests/bundled-campaign.test.mjs` сравнивает все поля собранных и исходных уровней, включая тексты, при обходе в разном порядке.

Подготовьте две отдельные копии с зависимостями по `package-lock.json`. В примере исходная копия лежит в `../before`. В обеих выполните сборку игры и библиотеки каталога.

```sh
npm run build
node --input-type=module - catalog <<'JS'
import {build} from 'vite'
import {writeFileSync} from 'node:fs'
import {compactCampaign} from './scripts/pack-orders.mjs'
const result=await build({configFile:false,publicDir:false,logLevel:'silent',plugins:[compactCampaign()],
  build:{write:false,lib:{entry:'src/levels.ts',name:'campaign',formats:['iife']},target:'es2022',minify:'esbuild'}})
writeFileSync(process.argv[2]+'.js',[result].flat().flatMap(r=>r.output)[0].code)
JS
```

В новой копии с установленными Playwright и Chromium выполните проверки и оба замера.

```sh
npm test
python -B qa/benchmark-campaign-start.py --baseline ../before/dist --candidate dist --report ../coast-ab.json --heap --chromium /usr/bin/chromium --cpu 4 --pairs 10
python -B - ../before/catalog catalog <<'PY'
from pathlib import Path
from statistics import median
from playwright.sync_api import sync_playwright
import sys
names=sys.argv[1:]
sources=[Path(p+'.js').read_text('utf8') for p in names]
results=[[] for p in names]
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', args=['--disable-background-networking'])
    print(browser.version)
    page = browser.new_page()
    cdp = page.context.new_cdp_session(page)
    cdp.send('Performance.enable', {'timeDomain':'threadTicks'})
    def cpu():
        return next(v['value'] for v in cdp.send('Performance.getMetrics')['metrics'] if v['name']=='ThreadTime')
    for i in range(-3,12):
        for j in [(i+j)%len(sources) for j in range(len(sources))]:
            page.evaluate('''source=>{window.frame=document.createElement('iframe');
                document.body.append(frame);window.source=source}''',sources[j]+f'\n//# sourceURL=run-{i}-{j}.js')
            cdp.send('HeapProfiler.collectGarbage')
            start = cpu()
            count = page.evaluate('()=>{frame.contentWindow.eval(source);return frame.contentWindow.campaign.levels.length}')
            elapsed = cpu()-start
            assert count==1000
            cdp.send('HeapProfiler.collectGarbage')
            heap=cdp.send("Runtime.getHeapUsage")["usedSize"]
            start = cpu()
            count=page.evaluate('()=>frame.contentWindow.campaign.levels.reduce((sum,l)=>sum+l.plates.length,0)')
            pressure=cpu()-start
            assert count==5308
            cdp.send('HeapProfiler.collectGarbage')
            final=cdp.send("Runtime.getHeapUsage")["usedSize"]
            page.evaluate('window.frame.remove();window.frame=null;window.source=null;')
            if i>=0:
                results[j].append([elapsed*1000,heap,pressure*1000,final])
    browser.close()
for n,r in zip(names,results):print(n,[round(median(line),2) for line in zip(*r)])
for n,r in zip(names,results):print(n,'total',round(median(x[0]+x[2] for x in r),2))
PY
```
