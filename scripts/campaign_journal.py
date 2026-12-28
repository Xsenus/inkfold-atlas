"""Export only the public boards and turns observed by the browser test."""
import json
from pathlib import Path


def write_journal(page, orders, logs, output):
    assert len(orders) == len(logs) == 1000
    lessons = page.evaluate("""() => {
        const topics = {};
        document.querySelector('#practice').open = true;
        for (const button of document.querySelectorAll('#practice-tabs button')) {
            button.click();
            const title = button.querySelector('span').textContent.split(' · ')[0];
            for (const item of document.querySelectorAll('#practice-list button'))
                topics[item.id.slice('lesson-'.length)] = title;
        }
        return topics;
    }""")
    assert len(lessons) == 30
    for number, (order, row) in enumerate(zip(orders, logs), 1):
        assert row['id'] == order['id']
        assert row['steps'][-1]['sheet'] == row['target']
        # Master challenges are shown exactly when fewer plates suffice.
        minimum = row['goal'] or row['plates']
        assert len(row['steps']) == minimum
        before = '.' * len(row['target'])
        over = False
        for step in row['steps']:
            over |= any(a != '.' and a != b for a, b in zip(before, step['sheet']))
            before = step['sheet']
        row.update(name=order['name'], series=order['series'], brief=order['teachingObjective'],
                   lesson=lessons.get(str(number), ''), minimum=minimum, over=over)

    template = Path(__file__).with_name('campaign_journal.html').read_text(encoding='utf-8')
    logo = page.locator('svg.logo').evaluate('e=>e.outerHTML')
    data = json.dumps(logs, ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c')
    html = template.replace('[[LOGO]]', logo).replace('[[DATA]]', data)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(html, encoding='utf-8')
    print('Journal', output, len(logs), 'orders')
