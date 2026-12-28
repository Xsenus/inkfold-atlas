# Запуск кампании и размер каталога

В изолированном сравнении единственный файл JS стал меньше на **117 929 байт**. Обе сборки содержат одни и те же 1 000 заказов. За основу взята версия `79c5240f7574c9e63bf66a87d19ea4e701a62eea`. Вторая сборка отличается только файлами `scripts/pack-orders.mjs` и `src/decode-orders.ts`. Иллюстрации и игровые режимы последующих версий в этот замер не входят.

| Показатель | До | После |
| --- | ---: | ---: |
| JS, байт | 487 401 | 369 472 |
| JS с gzip уровня 9, байт | 243 117 | 217 078 |
| Куча V8 после запуска и сборки мусора, байт | 3 765 118 | 3 578 016 |
| Процессорное время загрузки модуля каталога, мс | 31,01 | 28,65 |
| Время от начала навигации до доступного пресса, мс | 357,3 | 333,2 |

Замеры проведены в Linux с Node.js 24.22.3 и Chromium 156.0.8078.79. Для полной игры использован локальный сервер gzip, экран 390×840, обычная скорость CPU. После одного прогрева каждой сборки выполнено десять пар с чередованием порядка и новым браузерным контекстом на каждую загрузку. Приведены медианы. Отсчёт заканчивается, когда `MutationObserver` видит пластину и доступную кнопку пресса. Только после этого выполняется сборка мусора. Разброс времени запуска на общей машине велик — 203–778 мс до изменения и 193–784 мс после него. Фиксированное ускорение на телефоне из этих замеров вывести нельзя.

## Что изменилось

- В производственной сборке у каждого блока свой словарь идентификаторов пластин и порядков поворотов. Номер заказа, размеры, строки цели и маски переносятся в компактную последовательность байтов. В порядке поворотов сохраняется в том числе первая поза. Для ревизий и миграций остаётся отдельная таблица без усечения чисел.
- При старте декодируются все 1 000 заказов и 5 308 пластин. Сохраняются вызовы `validate` и `makeCampaign`. Повторяющиеся строки образца используют общую таблицу. Изменяемые массивы остаются раздельными. Для трёх текстовых полей используются заранее созданные дескрипторы и отдельные вызовы `Object.defineProperty`.
- Первая серия по-прежнему доступна сразу. Дальнейшие тексты распаковываются при первом чтении блока из 256 заказов. Перед DEFLATE сборщик заменяет кодовые единицы UTF-16 однобайтовыми индексами. При более чем 256 разных единицах блок целиком сохраняется в UTF-8. Все данные и лицензия fflate включены в тот же JS.
- Исходные заказы, режим разработки, самостоятельный формат `packOrder` и сохранения не менялись. `tests/bundled-campaign.test.mjs` сравнивает собранный каталог с исходным по всем полям, включая каждую подпись и пояснение. Синтетический набор проверяет все 64 допустимые последовательности поворотов, словарь из 265 разных идентификаторов, старшие биты масок, миграцию, оба пути Unicode и независимость массивов.

## Повтор проверки

Для двух отдельных копий проекта с одинаковым `package-lock.json` установите зависимости командой `npm ci`, затем соберите обе через `npm run build`. В приведённом примере старая копия находится в `../before`. В новой копии выполните команды ниже.

```sh
npm test
python -B qa/benchmark-campaign-start.py --baseline ../before/dist --candidate dist --report ../folio-ab.json --pairs 10 --cpu 1 --chromium /usr/bin/chromium --heap
```

Этот сценарий также открывает незаконченный заказ IA-0984 в прежней игре, подменяет сборку на том же адресе и проверяет оба слота до следующего действия. В прогоне оба сохранились побайтно. После отключения сети удалось завершить IA-0984 и IA-1000 без запросов.

### Отдельный замер CPU

Модуль каталога измерен без интерфейса и сети. Командой ниже в каждой копии собирается библиотека Vite с тем же плагином.

```sh
node --input-type=module <<'JS'
import {build} from 'vite'
import {writeFileSync} from 'node:fs'
import {compactCampaign} from './scripts/pack-orders.mjs'
const result=await build({configFile:false,publicDir:false,plugins:[compactCampaign()],
  build:{write:false,lib:{entry:'src/levels.ts',name:'campaign',formats:['iife']},target:'es2022',minify:'esbuild'}})
writeFileSync('catalog.js',[result].flat().flatMap(r=>r.output)[0].code)
JS
```

В новой копии сценарий ниже предварительно передаёт локальный код в пустую страницу. Внутри измеряемого интервала Chromium исполняет библиотеку в новом `iframe`, включая создание объектов и проверку кампании. CDP `ThreadTime` включает затраты на вызов браузерной команды. Четыре пары прогрева и сборка мусора исключены из 20 измеряемых пар.

```sh
python -B - <<'PY'
from pathlib import Path
from statistics import median
from playwright.sync_api import sync_playwright

sources = [Path(p).read_text('utf8') for p in ('../before/catalog.js','catalog.js')]
results = [[], []]
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', args=['--disable-background-networking'])
    page = browser.new_page()
    cdp = page.context.new_cdp_session(page)
    cdp.send('Performance.enable', {'timeDomain':'threadTicks'})
    def cpu():
        return next(v['value'] for v in cdp.send('Performance.getMetrics')['metrics'] if v['name']=='ThreadTime')
    for i in range(-4,20):
        for j in (i%2, 1-i%2):
            page.evaluate('''source=>{window.frame=document.createElement('iframe');
                document.body.append(frame);window.source=source}''',sources[j]+f'\n//# sourceURL=run-{i}-{j}.js')
            start = cpu()
            count = page.evaluate('()=>{frame.contentWindow.eval(source);return frame.contentWindow.campaign.levels.length}')
            elapsed = cpu()-start
            assert count==1000
            page.evaluate('window.frame.remove();window.frame=null;window.source=null;')
            cdp.send('HeapProfiler.collectGarbage')
            if i>=0:
                results[j].append(elapsed*1000)
    browser.close()
print([median(row) for row in results])
PY
```
