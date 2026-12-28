# Архив черновиков и переходы между заказами

Игра проверяет сохранённый лист после каждого слоя. Если игрок однажды точно повторил образец, следующий слой уже нельзя было напечатать в обычной кампании. Такой лист не предлагается как черновик, даже если последний слой закрыл часть победного рисунка.

Теперь эта проверка печатает каждую пластину один раз. Раньше для четырёх ходов целый лист воспроизводился один раз для проверки правил, затем отдельно выполнялись первые один, два, три и четыре хода. При сравнении отпечатков различие двух отдельных символов сразу даёт ответ. Для нестандартных значений краски сохранено сравнение склеенных строк.

Для показа кнопки восстановления достаточно найти два разных доступных черновика. Текущий лист может скрыть только один из них. При открытии списка всё ещё проверяется весь архив. Исторический список использует уже разобранную в этом же вызове резервную копию. Подтверждение заново сверяет слоты, каталог и выбранный заказ, в том числе все записи с тем же идентификатором. Изменение данных списка после открытия не может изменить восстанавливаемые ходы.

## Замеры в игре

Сравнивались две производственные сборки одного снимка проекта. Различались только `src/core.ts` и `src/save.ts`. SHA-256 исходных версий этих файлов до изменения приведены ниже.

```text
a7794729513a70203256a178ca954dab9353366aac4ee1a076846021b868c05f  src/core.ts
7f31b7fa6955c0fdb3e65dedf2dcad40bb2b0fd44612344a7f1aa87150731722  src/save.ts
```

В большом профиле альбом содержит 480 побед. В основном слоте 400 незаконченных листов, в резерве есть ещё один. Малый профиль содержит 80 побед и 4 или 5 черновиков соответственно. Все ходы взяты из манифеста. У черновиков убран последний ход. Используется настоящее хранилище Chromium. После каждой пары сверяются обе строки сохранений и неизменность резерва.

| Действие | До, мс CPU | После, мс CPU |
| --- | ---: | ---: |
| Открыть 400 черновиков | 29,26 | 23,42 |
| Найти дополнительный лист в резерве из 401 записи | 35,81 | 25,06 |
| Перейти между № 999 и № 1000, большой архив | 30,46 | 29,89 |
| Открыть 4 черновика | 15,37 | 16,51 |
| Найти дополнительный лист в резерве из 5 записей | 15,43 | 16,29 |
| Перейти между № 999 и № 1000, малый архив | 21,61 | 22,74 |

Chromium 156.0.8078.79 в Linux, окно 390×844 с сенсорным вводом, без замедления CPU, уменьшение движения включено. Для каждого профиля выполнены две серии по четыре пары прогрева и 16 измеряемых пар с чередованием порядка сборок. В таблице медианы 32 измерений `ThreadTime` основного потока через CDP. Запускаются штатные кнопки игры и переход по номеру заказа. Время включает вызов команды браузера и синхронную работу обработчика. Отрисовка следующего кадра и задержка от реального касания отдельно не измерялись.

Фоновые задачи на общей машине дают ощутимый разброс. В большом архиве один замер открытия до изменения занял 336 мс. В обеих сериях большие списки открывались быстрее по медиане, но для переходов результат менял знак. В малом профиле медианы выросли на 0,86–1,14 мс. Ускорение обычной навигации и задержку на физическом телефоне эти данные не подтверждают. Файл JS вырос на 622 байта.

## Проверка и повтор

`tests/perf-drafts.test.mjs` проверяет каждый префикс решения всех 1 000 заказов в прямом и обратном порядке, победу под лишней пластиной, доступность списка и повторную проверку выбранного черновика. Дополнительно в ходе разработки результаты загрузки и записи 2 200 пар слотов, включая повреждённые записи, совпали с исходными по состоянию и содержимому хранилища.

Подготовьте две копии с одинаковыми зависимостями из `package-lock.json`. Выполните `npm run build` в каждой, затем `npm test` в новой. Базовая копия в примере расположена в `../before`. Сценарий запускается из новой копии с Playwright и Chromium. Для малого профиля передайте вместо `480 400` аргументы `80 4`.

```sh
python -B - 480 400 <<'PY'
from pathlib import Path
from statistics import median
from playwright.sync_api import sync_playwright
import runpy,json,sys
count,total=map(int,sys.argv[1:])
qa=runpy.run_path('qa/benchmark-campaign-start.py')
orders=json.loads(Path('docs/campaign-manifest.json').read_bytes())
def entry(o,m):return dict(revision=o['revision'],moves=m)
def recipe(o):return o['verifiedRecipe']
album={o['id']:entry(o,recipe(o)) for o in orders[:count]}
held=[dict(kind='current',id=o['id'],value=entry(o,recipe(o)[:-1])) for o in orders[count:] if len(recipe(o))>1]
def seed(n):
    data=dict(levelId='IA-1000',current=entry(orders[-1],[]),album=album,muted=True,patterns=True,held=held[:n])
    return json.dumps(dict(schema=2,data=data),separators=(',',':'))
slots=[seed(n) for n in [total,total+1]]
keys=['inkfold.v1.primary','inkfold.v1.backup']
actions=['draft-open','draft-backup-open','jump']
results={a:[[],[]] for a in actions}
for _ in range(2):
    with qa['host'](qa['read_files'](Path('../before/dist'))) as old,qa['host'](qa['read_files'](Path('dist'))) as new,sync_playwright() as p:
        browser=p.chromium.launch(executable_path='/usr/bin/chromium')
        print(browser.version,list(map(len,slots)))
        pages=[]
        for origin in [old,new]:
            page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,reduced_motion='reduce')
            page.add_init_script('for (const [k,v] of '+json.dumps(list(zip(keys,slots)))+') localStorage.setItem(k,v)')
            page.goto(origin+qa['PREFIX'])
            page.wait_for_selector('#draft-backup-open',timeout=5000)
            cdp=page.context.new_cdp_session(page)
            cdp.send('Performance.enable',{'timeDomain':'threadTicks'})
            pages.append((page,cdp))
        def cpu(cdp):
            return next(m['value'] for m in cdp.send('Performance.getMetrics')['metrics'] if m['name']=='ThreadTime')
        for i in range(-4,16):
            for action in actions:
                for j in (i%2,1-i%2):
                    page,cdp=pages[j]
                    start=cpu(cdp)
                    label=page.evaluate("""k=>{
                      const el=id=>document.getElementById(id)
                      if(k==='jump'){
                        const field=el('album-order-number')
                        field.value=field.value==='1000'?'999':'1000'
                        field.form.requestSubmit()
                        return el('title').textContent
                      }
                      el(k).click()
                      if(!el('draft-dialog').open)throw Error(el('draft-status').textContent)
                      return el('draft-page').textContent
                    }""",action)
                    elapsed=(cpu(cdp)-start)*1000
                    if action!='jump':
                        assert label.endswith(f'из {(total+7)//8}' if action=='draft-open' else 'из 1'),label
                        page.evaluate("document.getElementById('draft-cancel').click()")
                    else:assert label==orders[998+i%2]['name'],label
                    if i>=0:results[action][j].append(elapsed)
            snapshots=[page.evaluate('keys=>keys.map(k=>localStorage.getItem(k))',keys) for page,cdp in pages]
            assert snapshots[0]==snapshots[1] and snapshots[0][1]==slots[1]
        browser.close()
for k,rows in results.items():print(k,[round(median(row),2) for row in rows])
PY
```
