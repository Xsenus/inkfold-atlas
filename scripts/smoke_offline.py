"""Start the exact self-contained HTML from disk and play with networking off."""
import argparse
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--channel',default='chromium')
args=parser.parse_args()
url=Path('offline-dist/inkfold-atlas.html').resolve(strict=True).as_uri()

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel=args.channel)
    page=browser.new_page(offline=True,viewport={'width':390,'height':844},reduced_motion='reduce')
    failures=[]
    page.on('request',lambda r:failures.append(r.url) if r.url!=url else None)
    page.on('pageerror',lambda e:failures.append(str(e)))
    page.goto(url)
    page.locator('#light-switch').click()
    expect(page.locator('#light-report')).to_have_attribute('data-outcome','final')
    page.locator('#press').click()
    expect(page.locator('#progress')).to_have_attribute('value','1')
    page.locator('#clock-open').click()
    page.locator('#clock-hint').click()
    page.locator('.clock-tip').click()
    expect(page.locator('#clock-next')).to_be_visible()
    page.reload()
    expect(page.locator('#clock-next')).to_be_visible()
    page.locator('#clock-close').click()
    page.locator('#shadow-open').click()
    page.locator('#shadow-lamps button').nth(2).click()
    expect(page.locator('#shadow-next')).to_be_visible()
    page.reload()
    expect(page.locator('#shadow-next')).to_be_visible()
    page.locator('#shadow-close').click()
    page.locator('#album-search').fill('IA-1000')
    page.locator('#album-search').press('Enter')
    expect(page.locator('#title')).to_have_text('Печать атласа')
    page.locator('#studio-open').click()
    expect(page.locator('#studio')).to_be_visible()
    assert not failures,failures
    print('Offline HTML: first win, clock, theatre, reload, search for order 1000 and restoration list passed')
    browser.close()
