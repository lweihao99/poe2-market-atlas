"""Product worker: collect only rendered public aggregate text for one chosen league."""
import datetime
import json
import re
import sys
from pathlib import Path
from urllib.parse import urljoin, urlparse


def parse_percent_rows(section_text):
    text_lines = [line_text.strip() for line_text in section_text.splitlines() if line_text.strip()]
    result_rows = []
    for line_index, line_text in enumerate(text_lines):
        if line_index and re.fullmatch(r'\d+(?:\.\d+)?%', line_text):
            key_name = text_lines[line_index - 1]
            share_pct = float(line_text[:-1])
            if not 0 <= share_pct <= 100 or len(key_name) > 160:
                raise ValueError('页面统计格式已变化')
            result_rows.append({'key': key_name, 'share_pct': share_pct})
    if len({row_data['key'] for row_data in result_rows}) != len(result_rows):
        raise ValueError('页面统计出现重复分类')
    return result_rows[:12]


def parse_public_summary(body_text, league_name, source_url, selected_league, level_floor):
    if selected_league != league_name:
        raise ValueError('公开页面实际赛季与请求不符')
    if urlparse(source_url).netloc != 'poe.ninja' or not re.fullmatch(r'/poe2/builds/[a-zA-Z0-9_-]+', urlparse(source_url).path):
        raise ValueError('公开页面来源不符合允许范围')
    found_match = re.search(r'Found\s+([\d,]+)\s+characters\.', body_text)
    if not found_match or 'MAIN SKILLS\n' not in body_text or 'ITEMS\n' not in body_text:
        raise ValueError('公开页面没有加载完整统计，可能暂时不可用或需要人工验证')
    class_text, remainder_text = body_text.split('ITEMS\n', 1)
    item_text, skill_text = remainder_text.split('MAIN SKILLS\n', 1)
    skill_text = skill_text.split('SPIRIT SKILLS\n', 1)[0]
    class_rows = parse_percent_rows(class_text)
    skill_rows = parse_percent_rows(skill_text)
    item_rows = [row_data for row_data in parse_percent_rows(item_text) if not row_data['key'].startswith(('Rare ', 'Magic ', 'Normal '))]
    if not class_rows or not skill_rows:
        raise ValueError('公开页面统计结构已变化，需要更新采集器')
    return {'league': league_name, 'source_url': source_url, 'mode': ('HC' if league_name.startswith('HC ') or league_name=='Hardcore' else 'SC') + (' SSF' if 'SSF' in league_name else ' Trade'),
            'population_scope': '公开天梯默认筛选，等级 '+str(level_floor)+'–100；只读取可见头部汇总，不代表全服人口',
            'level_floor': level_floor, 'sample_size': int(found_match.group(1).replace(',', '')), 'snapshot_at': None,
            'observed_at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
            'dimensions': {'ascendancy': class_rows, 'ninja_main_skill': skill_rows, 'item_usage': item_rows}}


def open_collection_browser(browser_runtime, verification_mode=False):
    profile_path=Path(__file__).resolve().parents[2]/'.local-pob/meta-browser-profile'
    profile_path.mkdir(parents=True,exist_ok=True)
    return browser_runtime.chromium.launch_persistent_context(str(profile_path),channel='msedge',headless=False,
        locale='en-US',viewport={'width':1440,'height':1000},args=[] if verification_mode else ['--start-minimized'])


def verify_collection_browser():
    from playwright.sync_api import sync_playwright
    verification_marker=Path(__file__).resolve().parents[2]/'.local-pob/meta-agent/verification.lock'
    verification_marker.parent.mkdir(parents=True,exist_ok=True)
    verification_marker.write_text('manual browser verification in progress',encoding='utf-8')
    try:
        with sync_playwright() as browser_runtime:
            browser_context=open_collection_browser(browser_runtime,True)
            page_instance=browser_context.pages[0] if browser_context.pages else browser_context.new_page()
            page_instance.goto('https://poe.ninja/poe2/builds',wait_until='domcontentloaded')
            print('Verification window opened. Complete verification manually, then close this dedicated window.',flush=True)
            # No automated clicks on challenges. Only the user completes verification.
            try:
                while browser_context.pages:
                    browser_context.pages[0].wait_for_timeout(1000)
            except Exception:
                pass
            finally:
                browser_context.close()
    finally:
        verification_marker.unlink(missing_ok=True)


def collect_public_summary(league_name):
    from playwright.sync_api import sync_playwright
    if not isinstance(league_name, str) or not 1 <= len(league_name) <= 100:
        raise ValueError('赛季名称无效')
    with sync_playwright() as browser_runtime:
        browser_instance = open_collection_browser(browser_runtime)
        try:
            page_instance = browser_instance.pages[0] if browser_instance.pages else browser_instance.new_page()
            page_instance.set_default_timeout(45000)
            page_instance.goto('https://poe.ninja/poe2/builds', wait_until='domcontentloaded')
            league_link = page_instance.get_by_role('link', name=re.compile('^' + re.escape(league_name) + r'\s+[\d,]+\s+characters$'))
            league_link.wait_for(state='visible')
            league_path = league_link.get_attribute('href')
            source_url = urljoin('https://poe.ninja', league_path)
            if urlparse(source_url).netloc != 'poe.ninja' or not re.fullmatch(r'/poe2/builds/[a-zA-Z0-9_-]+', urlparse(source_url).path):
                raise ValueError('未找到安全的对应赛季公开链接')
            # Normal document navigation; never read the page's network/internal JSON APIs.
            page_instance.goto(source_url, wait_until='domcontentloaded')
            page_instance.get_by_text(re.compile(r'^Found\s+[\d,]+\s+characters\.$')).wait_for(state='visible')
            selected_league = page_instance.get_by_role('combobox', name='League', exact=True).locator('option:checked').inner_text()
            level_cell = page_instance.get_by_role('cell').filter(has=page_instance.get_by_role('button', name='Level', exact=True))
            level_floor = int(level_cell.get_by_role('combobox').first.locator('option:checked').inner_text())
            return parse_public_summary(page_instance.locator('body').inner_text(), league_name, page_instance.url, selected_league, level_floor)
        except Exception as error_data:
            diagnostic_path=Path(__file__).resolve().parents[2]/'.local-pob/meta-agent/collection-diagnostic.json'
            diagnostic_path.parent.mkdir(parents=True,exist_ok=True)
            diagnostic_path.write_text(json.dumps({'error':str(error_data),'url':page_instance.url,'visible_text':page_instance.locator('body').inner_text()[:2500]},ensure_ascii=False),encoding='utf-8')
            raise
        finally:
            browser_instance.close()


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    try:
        input_data = json.load(sys.stdin)
        if input_data.get('verify'):
            verify_collection_browser()
        else:
            print(json.dumps({'status': 'completed', 'data': collect_public_summary(input_data['league'])}, ensure_ascii=False))
    except Exception as error_data:
        print(json.dumps({'status': 'failed', 'error': str(error_data)[:300]}, ensure_ascii=False))
