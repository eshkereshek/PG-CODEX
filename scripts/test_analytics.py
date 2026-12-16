import json
import subprocess
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

import fetch_analytics as analytics


def mock(url, data=None, headers=None):
    if 'yandex' in url:
        assert json.loads(data)['params']['DateRangeType'] == 'YESTERDAY'
        assert headers['Authorization'] == 'Bearer secret'
        return 200, 'Date\tImpressions\tClicks\tCost\tConversions\n2026-12-01\t56\t3\t5.31\t--\n'
    if 'vk.com' in url:
        return 200, '{"response":{"groups":[{"members_count":1200}]}}'
    if 'telegram' in url:
        return 200, '{"ok":true,"result":321}'
    if 'instagram' in url:
        return 200, '<meta property="og:description" content="1.5M Followers, 14 Following, 11 Posts">'
    if 'googleapis' in url:
        return 200, '{"items":[{"statistics":{"subscriberCount":"222"}}]}'
    raise RuntimeError('secret')


env = {k: 'secret' for _, keys in analytics.SOURCES.values() for k in keys}
env.update(TG_BOT_TOKEN='123:secret', YT_API_KEY='secret')
with patch.object(analytics, 'request', mock):
    result = analytics.collect(env, list(analytics.SOURCES))
    rows = result['sources']
    assert rows['yandex']['Cost'] == 5.31 and rows['yandex']['Conversions'] is None
    assert rows['vk']['subscribers'] == 1200
    assert rows['instagram']['followers'] == '1.5M'
    assert rows['telegram']['subscribers'] == 321
    assert rows['youtube']['subscriberCount'] == 222
    env.pop('YT_API_KEY')
    env['YT_CHANNEL_ID'] = 'UC' + '1' * 22
    assert 'status' in analytics.collect(env, ['youtube'])['sources']['youtube']
    assert 'secret' not in json.dumps(result)

with tempfile.TemporaryDirectory() as folder:
    file = Path(folder, 'snapshot.json')
    file.write_text(json.dumps(result), encoding='utf-8')
    for kind in ['yandex', 'social']:
        messages = [
            ('initialize', {'protocolVersion': '2025-06-18'}), ('tools/list', {}),
            ('tools/call', {'name': kind + '_statistics'}),
        ]
        lines = ''.join(json.dumps(dict(id=i, method=k, params=v)) + '\n' for i, (k, v) in enumerate(messages))
        proc = subprocess.run([sys.executable, '-I', analytics.__file__, '--mcp', kind, str(file)],
                              text=True, input=lines, capture_output=True, check=True)
        data = json.loads(json.loads(proc.stdout.splitlines()[2])['result']['content'][0]['text'])
        assert ('yandex' in data['sources']) == (kind == 'yandex')
        assert ('vk' in data['sources']) == (kind == 'social')
print('Five analytics sources, null metrics and isolated MCP tools OK')
