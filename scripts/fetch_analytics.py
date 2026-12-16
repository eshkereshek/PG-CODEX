"""Read-only Pagrysha analytics. Python 3.9+, no paid services or required packages."""
import csv
import json
import os
import re
import sys
import tempfile
import time
import urllib.parse
import urllib.request
import uuid
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None  # Never forward credentials.


def request(url, data=None, headers=None):
    req = urllib.request.Request(url, data=data, headers={'User-Agent': 'Pagrysha/1.5', **(headers or {})})
    with urllib.request.build_opener(NoRedirect).open(req, timeout=9) as result:
        return result.status, result.read(3_000_000).decode('utf-8-sig')


def direct(env):
    headers = {'Authorization': 'Bearer ' + env['YANDEX_DIRECT_TOKEN'],
               'Accept-Language': 'ru', 'Content-Type': 'application/json; charset=utf-8',
               'processingMode': 'auto', 'returnMoneyInMicros': 'false',
               'skipReportHeader': 'true', 'skipReportSummary': 'true'}
    if env.get('YANDEX_CLIENT_LOGIN'):
        headers['Client-Login'] = env['YANDEX_CLIENT_LOGIN']
    payload = json.dumps({'params': {
        'SelectionCriteria': {}, 'FieldNames': ['Date', 'Impressions', 'Clicks', 'Cost', 'Conversions'],
        'ReportName': 'Pagrysha-' + uuid.uuid4().hex,
        'ReportType': 'ACCOUNT_PERFORMANCE_REPORT', 'DateRangeType': 'YESTERDAY',
        'Format': 'TSV', 'IncludeVAT': 'YES', 'IncludeDiscount': 'NO',
    }}).encode()
    for attempt in range(3):
        status, text = request('https://api.direct.yandex.com/json/v5/reports', payload, headers)
        if status == 200:
            rows = list(csv.DictReader(text.splitlines(), delimiter='\t'))
            if not rows:
                return {'status': 'За вчера нет строк в отчёте.'}
            row = rows[0]
            stats = {k: float(row[k]) if row[k] not in ('--', '') else None
                     for k in ('Impressions', 'Clicks', 'Cost', 'Conversions')}
            return dict(stats, date=row['Date'], vat=True, currency='Валюта кабинета')
        if attempt < 2:
            time.sleep(2)
    return {'status': 'Яндекс готовит отчёт. Повторите сбор позже.'}


def vk(env):
    params = urllib.parse.urlencode(dict(access_token=env['VK_TOKEN'], v='5.199',
                                         group_ids=env['VK_GROUP_ID'], fields='members_count'))
    data = json.loads(request('https://api.vk.com/method/groups.getById', params.encode())[1])['response']
    groups = data if isinstance(data, list) else data['groups']
    return {'subscribers': int(groups[0]['members_count'])}


def telegram(env):
    if not re.fullmatch(r'\d+:[\w-]+', env['TG_BOT_TOKEN']):
        raise ValueError()
    url = 'https://api.telegram.org/bot' + env['TG_BOT_TOKEN'] + '/getChatMemberCount'
    count = json.loads(request(url, urllib.parse.urlencode({'chat_id': env['TG_CHANNEL_ID']}).encode())[1])
    return {'subscribers': int(count['result'])}


class Description(HTMLParser):
    content = ''

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == 'meta' and values.get('property') == 'og:description':
            self.content = values.get('content', '')


def instagram(env):
    name = env['IG_USERNAME'].lstrip('@')
    if not re.fullmatch(r'[\w.]{1,30}', name):
        raise ValueError()
    parser = Description()
    parser.feed(request('https://www.instagram.com/' + name + '/', headers={'Accept-Language': 'en-US'})[1])
    stats = {}
    for value, label in re.findall(r'([\d,.]+[KMB]?)\s+(Followers|Following|Posts)\b', parser.content, re.I):
        stats[label.lower()] = value  # Preserve public rounded values, e.g. 1.2M.
    if not stats:
        raise ValueError()
    return stats


def youtube(env):
    channel = env['YT_CHANNEL_ID']
    if env.get('YT_API_KEY'):
        query = {'part': 'statistics', 'forHandle' if channel.startswith('@') else 'id': channel}
        url = 'https://www.googleapis.com/youtube/v3/channels?' + urllib.parse.urlencode(query)
        data = json.loads(request(url, headers={'X-Goog-Api-Key': env['YT_API_KEY']})[1])
        return {k: int(v) for k, v in data['items'][0]['statistics'].items()
                if k in ('viewCount', 'subscriberCount', 'videoCount')}
    if not re.fullmatch(r'UC[\w-]{22}', channel):
        return {'status': 'Для ленты YouTube укажите ID канала UC… или добавьте YT_API_KEY для @имени.'}
    root = ET.fromstring(request('https://www.youtube.com/feeds/videos.xml?channel_id=' + channel)[1])
    entries = root.findall('{http://www.w3.org/2005/Atom}entry')
    counts = [int(el.get('views')) for el in root.iter('{http://search.yahoo.com/mrss/}statistics') if el.get('views')]
    return {'recent_videos': len(entries), 'views_in_feed': sum(counts) if counts else None}


SOURCES = {
    'yandex': (direct, ['YANDEX_DIRECT_TOKEN']),
    'vk': (vk, ['VK_TOKEN', 'VK_GROUP_ID']),
    'telegram': (telegram, ['TG_BOT_TOKEN', 'TG_CHANNEL_ID']),
    'instagram': (instagram, ['IG_USERNAME']),
    'youtube': (youtube, ['YT_CHANNEL_ID']),
}


def collect(env, targets):
    def fetch(name):
        handler, required = SOURCES[name]
        missing = [k for k in required if not env.get(k)]
        if missing:
            return {'missing': missing}
        try:
            return handler(env)
        except Exception:
            # URLs and API errors may include credentials. Never expose them to the chat.
            return {'status': 'Нет доступа к показателям. Проверьте сеть, права и настройки источника.'}

    with ThreadPoolExecutor(max_workers=5) as pool:
        return {'collected_at': datetime.now(timezone.utc).isoformat(),
                'sources': dict(zip(targets, pool.map(fetch, targets)))}


def serve(kind, report):
    """Minimal stdio MCP. Exposes only the last snapshot for this connector."""
    name = kind + '_statistics'
    for line in sys.stdin:
        msg = json.loads(line)
        if 'id' not in msg:
            continue
        method = msg['method']
        response = {'jsonrpc': '2.0', 'id': msg['id']}
        if method == 'initialize':
            result = {'protocolVersion': msg['params']['protocolVersion'], 'capabilities': {'tools': {}},
                      'serverInfo': {'name': name, 'version': '1.0'}}
        elif method == 'tools/list':
            result = {'tools': [{'name': name, 'description': 'Последний снимок аналитики с датой сбора',
                                 'inputSchema': {'type': 'object', 'properties': {}, 'additionalProperties': False}}]}
        elif method == 'tools/call' and msg['params'].get('name') == name:
            try:
                data = json.loads(report.read_text(encoding='utf-8'))
                data['sources'] = {k: v for k, v in data['sources'].items() if (k == 'yandex') == (kind == 'yandex')}
                text = json.dumps(data, ensure_ascii=False)
            except (OSError, ValueError, KeyError):
                text = 'Нет отчёта. Обновите статистику в Pagrysha Codex.'
            result = {'content': [{'type': 'text', 'text': text}]}
        elif method == 'ping':
            result = {}
        else:
            response['error'] = {'code': -32601, 'message': 'Unknown method'}
        if 'error' not in response:
            response['result'] = result
        print(json.dumps(response), flush=True)


if __name__ == '__main__':
    if sys.argv[1:2] == ['--mcp']:
        serve(sys.argv[2], Path(sys.argv[3]))
    else:
        config = json.load(sys.stdin) if '--stdin' in sys.argv else {'env': os.environ, 'targets': list(SOURCES)}
        payload = json.dumps(collect(config['env'], config['targets']), ensure_ascii=False, indent=2)
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir='.', delete=False) as out:
            out.write(payload)
        os.replace(out.name, 'analytics_latest.json')
        print(payload)
