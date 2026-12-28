"""Validate the campaign and restoration posters from the compiled game modules in Chromium."""
import argparse
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ORIGIN = 'http://localhost/'
CHECK = r"""async ([start,stop]) => {
    const [{catalog}, {restorations, restorationChapters}, {posterArt, motifs}] = await Promise.all([
        import('./levels.js'), import('./restoration.js'), import('./poster-art.js')
    ]);
    const orders = catalog.orders.map(({level, chapterIndex}, i) => ({
        number:i+1, series:catalog.chapters[chapterIndex].definition.title,
        title:level.title, target:level.target, restored:false
    }));
    const repairs = restorations(catalog).map(({level,title}, i) => ({
        number:i+1, series:restorationChapters[Math.floor(i/8)], title,
        target:level.target, restored:true
    }));
    if (orders.length !== 1000 || repairs.length !== 48) throw Error('Unexpected catalog size');
    const additions = [
        'Парусник','Маяк','Маяк','Парусник','Маяк','Маяк','Парусник','Маяк',
        'Экспресс','Виадук','Стрижи','Воздушный шар','Планетарий','Планетарий','Планетарий','Планетарий'
    ];

    // Keep the attached SVG measurable without painting a second full-size copy.
    document.body.style.visibility = 'hidden';
    const parser = new DOMParser(), pictures = [], subjects = new Set();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 112;
    const ctx = canvas.getContext('2d', {willReadFrequently:true});
    const colors = {'.':0xfff1ce, B:0x285d95, K:0x202635, O:0xc64f29};
    let cells = 0, rightmost = 0, textCount = 0;
    for (const p of [...orders, ...repairs].slice(start,stop)) {
        const edition = (p.restored ? 'РЕСТАВРАЦИЯ' : 'ЗАКАЗ')+' № '+String(p.number).padStart(4,'0');
        function check(ok, problem) {
            if (!ok) throw Error(edition+' '+p.title+' — '+problem);
        }
        const source = posterArt(p);
        check(source === posterArt(p), 'non-deterministic SVG');
        const xml = parser.parseFromString(source, 'image/svg+xml'), svg = xml.documentElement;
        check(!xml.querySelector('parsererror') && svg instanceof SVGSVGElement, 'invalid SVG');
        check(svg.getAttribute('viewBox') === '0 0 720 960', 'wrong viewBox');
        const subject = motifs.find(m => svg.querySelector('title')?.textContent ===
            p.title+' · '+m+' · '+edition);
        check(subject, 'wrong title or edition number');
        if (p.restored && p.number > 32) {
            check(p.series === (p.number <= 40 ? 'Берег огней' : 'Над перевалом'), 'new chapter');
            check(subject === additions[p.number-33], 'unexpected poster subject '+subject);
        }
        subjects.add(subject);
        check(!svg.querySelector('image,script,style,foreignObject,link,[href]') &&
              !source.includes('xlink:href'), 'unexpected resource');
        for (const [,ref] of source.matchAll(/url\(([^)]*)\)/g))
            check(ref.startsWith('#') && xml.getElementById(ref.slice(1)), 'unresolved reference '+ref);

        // Use real font metrics. getBBox reports SVG user units, not the doubled pixel size.
        document.body.replaceChildren(svg);
        const texts = [...svg.querySelectorAll('text')];
        check(texts.length === 4 || texts.length === 5, 'unexpected number of labels');
        check(texts[0].textContent === 'АТЛАС ОТТИСКОВ' && texts[1].textContent === edition, 'header');
        check(texts.slice(2,-1).map(t => t.textContent).join(' ') === p.title.toUpperCase(), 'caption');
        check(texts.at(-1).textContent === p.series.toUpperCase(), 'series');
        for (const [i,text] of texts.entries()) {
            const b = text.getBBox(), right = b.x+b.width, bottom = b.y+b.height;
            const label = text.textContent+' '+JSON.stringify(b);
            check(b.width>0 && b.height>0 && b.x>=0 && b.y>=0 && right<=720 && bottom<=960, label);
            if (i < 2) {
                check(bottom<=83 && (i === 0 ? right<308 : b.x>399), 'header overlaps artwork '+label);
            } else {
                check(b.y>754 && right<=555, 'caption overlaps artwork or mark '+label);
                rightmost = Math.max(rightmost,right);
            }
            textCount++;
        }

        document.body.replaceChildren();
        const img = new Image();
        const url = URL.createObjectURL(new Blob([source],{type:'image/svg+xml'}));
        try {
            img.src = url;
            await img.decode();
            check(img.naturalWidth === 1440 && img.naturalHeight === 1920, 'wrong image dimensions');

            // Compare rendered scenes only. A new title, serial or printer's mark cannot mask a duplicate.
            ctx.clearRect(0,0,112,112);
            ctx.drawImage(img,60,166,1320,1320,0,0,64,64);
            pictures.push([edition,canvas.toDataURL('image/png')]);

            // Read the visible printer's mark, including every unprinted paper cell.
            ctx.clearRect(0,0,112,112);
            ctx.drawImage(img,1140,1592,224,224,0,0,112,112);
            const mark = ctx.getImageData(0,0,112,112).data, n = p.target.length;
            const centre = i => Math.floor((i+.5)*112/n-1);
            for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
                const i = 4*(112*centre(y)+centre(x));
                const rgb = (mark[i]<<16) | (mark[i+1]<<8) | mark[i+2];
                check(mark[i+3]===255 && rgb===colors[p.target[y][x]],
                      'mark at '+(x+1)+','+(y+1)+' expected '+p.target[y][x]+' got '+rgb.toString(16));
                cells++;
            }
        } catch (error) {
            throw Error(edition+' '+p.title+' — '+error.message);
        } finally {
            img.removeAttribute('src');
            URL.revokeObjectURL(url);
        }
    }
    return {pictures, subjects:[...subjects], cells, labels:textCount, rightmost};
}"""


def check(browser, engine):
    errors = []

    def serve(route):
        url = route.request.url
        if url == ORIGIN:
            route.fulfill(content_type='text/html', body='<!doctype html><meta charset="utf-8"><body>')
            return
        name = urlsplit(url).path[1:]
        if url.startswith(ORIGIN) and '/' not in name and name.endswith('.js') and (engine / name).is_file():
            route.fulfill(path=engine / name, content_type='text/javascript')
            return
        errors.append(url)
        route.abort()

    # Release Chromium's decoded SVG cache in batches. Keep only small scene thumbnails
    # across pages, so two prints from different batches can still be compared exactly.
    seen, subjects = {}, set()
    cells = labels = rightmost = 0
    batch = 150
    for start in range(0, 1048, batch):
        page = browser.new_page(service_workers='block', offline=True)
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
        page.route('**/*', serve)
        page.goto(ORIGIN)
        result = page.evaluate(CHECK, [start, start+batch])
        page.close()
        if errors:
            raise AssertionError(errors[:5])
        for edition, thumbnail in result['pictures']:
            if thumbnail in seen:
                raise AssertionError(f"{edition} has the same picture as {seen[thumbnail]}")
            seen[thumbnail] = edition
        subjects.update(result['subjects'])
        cells += result['cells']
        labels += result['labels']
        rightmost = max(rightmost, result['rightmost'])
    if len(seen) != 1048 or len(subjects) != 10:
        raise AssertionError((len(seen), subjects))
    return dict(orders=1000, restorations=48, unique=len(seen), motifs=len(subjects),
                cells=cells, labels=labels, rightmost=round(rightmost, 2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--engine', type=Path, default=Path(__file__).resolve().parents[1] / '.test-build')
    parser.add_argument('--channel', default='chromium')
    args = parser.parse_args()
    if not (args.engine / 'poster-art.js').is_file():
        parser.error('Run npm test first, or pass --engine with the compiled modules.')
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=args.channel, headless=True)
        try:
            print(args.channel, browser.version, check(browser, args.engine.resolve()))
        finally:
            browser.close()
