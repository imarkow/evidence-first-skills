#!/usr/bin/env python3
"""Render grounded review data as a self-contained HTML. Python stdlib only."""
import argparse
import base64
from html import escape
import json
from pathlib import Path
import re
import sys

PRIORITIES = {'critical': '优先修改', 'important': '重点补充', 'later': '后续建议'}


def text(value):
    return escape(str(value), quote=True)


def required(obj, keys, where):
    if not isinstance(obj, dict):
        raise ValueError(f'{where} must be an object')
    for key in keys:
        if not isinstance(obj.get(key), str) or not obj[key].strip():
            raise ValueError(f'{where}.{key} requires non-empty text')


def items(obj, key):
    value = obj.get(key, [])
    if not isinstance(value, list):
        raise ValueError(f'{key} must be an array')
    return value


def strings(obj, key):
    values = items(obj, key)
    if any(not isinstance(v, str) or not v.strip() for v in values):
        raise ValueError(f'{key} must contain non-empty text')
    return values


def validate(data):
    required(data, ['title', 'date'], 'report')
    reviews = items(data, 'reviews')
    if not reviews:
        raise ValueError('reviews must not be empty')
    strings(data, 'common_findings')
    if data.get('common_findings') and len(reviews) < 2:
        raise ValueError('common_findings requires multiple reviews')
    seen = set()
    for i, review in enumerate(reviews):
        where = f'reviews[{i}]'
        required(review, ['id', 'title', 'conclusion'], where)
        rid = review['id']
        if not re.fullmatch(r'[a-z][a-z0-9-]{0,63}', rid) or rid in seen:
            raise ValueError(f'{where}.id must be unique ASCII slug')
        seen.add(rid)
        for key in ('baseline', 'strengths', 'structural_issues', 'outline', 'pending'):
            strings(review, key)
        if len(review.get('structural_issues', [])) > 3:
            raise ValueError(f'{where}.structural_issues exceeds three root issues')
        for j, finding in enumerate(items(review, 'findings')):
            required(finding, ['location', 'current', 'reason', 'action', 'acceptance'], f'{where}.findings[{j}]')
            if finding.get('priority') not in PRIORITIES:
                raise ValueError(f'{where}.findings[{j}].priority is invalid')
        for j, flow in enumerate(items(review, 'flows')):
            required(flow, ['title', 'trigger', 'input', 'completion'], f'{where}.flows[{j}]')
            if not items(flow, 'steps'):
                raise ValueError(f'{where}.flows[{j}].steps must not be empty')
            for step in flow['steps']:
                required(step, ['actor', 'action', 'output'], f'{where}.flows[{j}].step')
            if not strings(flow, 'branches'):
                raise ValueError(f'{where}.flows[{j}].branches requires boundary explanation')
        if 'example' in review:
            required(review['example'], ['label', 'input', 'process', 'output', 'next'], f'{where}.example')
        for scope in items(review, 'scope'):
            required(scope, ['stage', 'acceptance', 'dependencies'], f'{where}.scope')
            if not strings(scope, 'items'):
                raise ValueError(f'{where}.scope.items must not be empty')


def listing(values, ordered=False):
    tag = 'ol' if ordered else 'ul'
    return f'<{tag}>' + ''.join(f'<li>{text(x)}</li>' for x in values) + f'</{tag}>'


def section(title, content, cls=''):
    return f'<section class="block {cls}"><h3>{text(title)}</h3>{content}</section>'


def field(label, value):
    return f'<div class="field"><span class="label">{text(label)}</span><p>{text(value)}</p></div>'


def render(data, logo=None):
    validate(data)
    reviews = data['reviews']
    image = ''
    if logo is not None:
        png = Path(logo).read_bytes()
        if not png.startswith(b'\x89PNG\r\n\x1a\n'):
            raise ValueError('logo must be a PNG image')
        image = '<img alt="品牌 Logo" width="44" height="44" src="data:image/png;base64,' + base64.b64encode(png).decode() + '">'
    nav = ''.join(f'<a href="#review-{r["id"]}">{text(r["title"])}</a>' for r in reviews)
    body = '<header>' + image + '<div><strong>产品方案评审</strong><small>' + text(data['date']) + '</small></div><button id="print" class="quiet">打印 / 保存 PDF</button></header>'
    body += '<nav aria-label="方案导航"><a href="#overview">总览</a>' + nav + '</nav><main>'
    body += '<section id="overview" class="hero"><span class="label">需求 · 修改逻辑 · 关键流程</span><h1>' + text(data['title']) + '</h1>'
    if data.get('perspective'):
        body += '<p>' + text(data['perspective']) + '</p>'
    body += '<div class="table-wrap"><table><caption>方案总览</caption><thead><tr><th>方案</th><th>阶段与状态</th><th>评审结论</th></tr></thead><tbody>'
    for r in reviews:
        body += f'<tr><th><a href="#review-{r["id"]}">{text(r["title"])}</a></th><td>{text(r.get("stage", "方案评审"))}<br>{text(r.get("status", "评审建议"))}</td><td>{text(r["conclusion"])}</td></tr>'
    body += '</tbody></table></div></section>'
    if data.get('common_findings'):
        body += section('多方案共性问题', listing(data['common_findings']))
    for review in reviews:
        rid = review['id']
        body += f'<article id="review-{rid}" class="review"><div class="review-heading"><span class="tag">{text(review.get("status", "评审建议"))}</span><h2>{text(review["title"])}</h2><p class="conclusion">{text(review["conclusion"])}</p></div>'
        for key, title in [('baseline', '需求基线'), ('strengths', '保留的基础'), ('structural_issues', '优先解决的结构问题')]:
            if review.get(key):
                body += section(title, listing(review[key]))
        findings = review.get('findings', [])
        if findings:
            body += '<section class="block"><h3>修改清单与复评标准</h3><div class="controls"><div role="group" aria-label="修改优先级">'
            for priority, label in [('all', '全部'), *PRIORITIES.items()]:
                body += f'<button data-filter="{priority}" aria-pressed="{str(priority=="all").lower()}">{text(label)}</button>'
            body += '</div><button data-expand aria-expanded="false">展开全部</button></div>'
            for i, f in enumerate(findings, 1):
                body += f'<details class="finding" data-priority="{f["priority"]}"><summary><span>{i:02}</span><strong>{text(f["location"])}</strong><span class="tag">{PRIORITIES[f["priority"]]}</span></summary><div class="finding-body">'
                for label, key in [('现状', 'current'), ('为什么改', 'reason'), ('具体动作', 'action'), ('复评看什么', 'acceptance')]:
                    body += field(label, f[key])
                for label, key in [('依据', 'basis'), ('意见性质', 'nature')]:
                    if f.get(key):
                        body += field(label, f[key])
                body += '</div></details>'
            body += '</section>'
        flows = review.get('flows', [])
        if flows:
            body += '<section class="block"><h3>关键流程</h3><div class="tabs" role="tablist" aria-label="关键流程">'
            for i, flow in enumerate(flows):
                body += f'<button id="tab-{rid}-{i}" role="tab" aria-controls="flow-{rid}-{i}" aria-selected="{str(i==0).lower()}" tabindex="{0 if i==0 else -1}">{text(flow["title"])}</button>'
            body += '</div>'
            for i, flow in enumerate(flows):
                body += f'<section class="flow" id="flow-{rid}-{i}" role="tabpanel" aria-labelledby="tab-{rid}-{i}" {"hidden" if i else ""}><h4>{text(flow["title"])}</h4>'
                if flow.get('status'):
                    body += '<p class="label">' + text(flow['status']) + '</p>'
                body += '<div class="two">' + field('触发与目标', flow['trigger']) + field('输入', flow['input']) + '</div><ol class="steps">'
                for step in flow['steps']:
                    body += '<li><span class="label">' + text(step['actor']) + '</span><h4>' + text(step['action']) + '</h4><p>' + text(step['output']) + '</p></li>'
                body += '</ol>' + section('判断与恢复', listing(flow['branches'])) + field('完成与回看', flow['completion']) + '</section>'
            body += '</section>'
        if review.get('example'):
            e = review['example']
            body += section('贯穿案例', '<p class="example-label">' + text(e['label']) + '</p><div class="two">' + ''.join(field(label, e[key]) for label, key in [('输入', 'input'), ('处理', 'process'), ('结果', 'output'), ('后续使用', 'next')]) + '</div>')
        if review.get('scope'):
            content = '<div class="scope-grid">'
            for s in review['scope']:
                content += '<div class="scope"><h4>' + text(s['stage']) + '</h4>' + listing(s['items']) + field('完成判断', s['acceptance']) + field('依赖', s['dependencies']) + '</div>'
            body += section('范围与验收建议', content + '</div>')
        for key, title in [('outline', '建议汇报顺序'), ('pending', '待核与下一步')]:
            if review.get(key):
                body += section(title, listing(review[key], ordered=key == 'outline'))
        body += '</article>'
    body += '</main><footer>产品方案评审 · ' + text(data['date']) + '<p>修改建议与示例的适用范围以各方案标注为准；规划、原型与实际运行状态分别核验。</p></footer>'
    return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>' + text(data['title']) + '</title><style>' + CSS + '</style></head><body>' + body + '<script>' + JS + '</script></body></html>'


CSS = '''
:root{--ink:#060D17;--sub:#64748B;--line:#D8E1EA;--bg:#F4F7FA;--blue:#398BF7;--grad:linear-gradient(135deg,#D3AAFF,#76CCFF 34%,#20DFE9 68%,#00E1F8);font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;font-synthesis:none;color:var(--ink);font-size:15px;line-height:1.76}*{box-sizing:border-box}body{margin:0;background:var(--bg)}h1,h2,h3,h4,p{margin:0}h1,h2,h3{text-wrap:balance}h1{font-size:clamp(40px,4.2vw,56px);line-height:1.15;margin:14px 0 20px}h2{font-size:clamp(28px,2.8vw,36px);line-height:1.25;margin:12px 0}h3{font-size:20px;line-height:1.4;font-weight:600;margin-bottom:18px}h4{font-size:15px;font-weight:600;line-height:1.5}p,li,td{color:var(--sub)}p{white-space:pre-line}a{color:#1769C2;text-decoration:none}button{font:inherit;cursor:pointer;min-height:42px;border:1px solid var(--line);background:#fff;color:var(--ink);padding:9px 13px;border-radius:9px;font-size:12px;font-weight:600}button:focus-visible,a:focus-visible,summary:focus-visible{outline:3px solid var(--blue);outline-offset:3px}header{height:66px;display:flex;align-items:center;gap:12px;padding:0 max(22px,calc((100vw - 1172px)/2));background:#fff;border-bottom:1px solid var(--line)}header img{object-fit:contain}header strong{font-size:15px;line-height:1.2}header small{display:block;font-size:12px;font-weight:500;color:var(--sub)}header button{margin-left:auto}nav{position:sticky;top:0;z-index:5;background:rgba(255,255,255,.96);padding:12px max(22px,calc((100vw - 1172px)/2));border-bottom:1px solid var(--line);display:flex;gap:22px;overflow:auto;white-space:nowrap;font-size:13px}main,footer{max-width:1220px;margin:auto;padding:24px}section,article{scroll-margin-top:80px}.hero{border:1px solid #D0E3F2;border-radius:24px;padding:36px;background:linear-gradient(125deg,#FCFEFF,#EAF7FF 55%,#F3ECFF)}.label,.tag{font-size:12px;line-height:1.6;font-weight:500;color:#40546C}.label{display:block;margin-bottom:6px}.tag{display:inline-block;background:#EAF2FC;padding:5px 10px;border-radius:6px}.table-wrap{overflow:auto;margin-top:22px;background:#fff;border:1px solid var(--line);border-radius:12px}table{border-collapse:collapse;width:100%;min-width:540px;text-align:left}caption{text-align:left;padding:18px;font-weight:600}td,th{padding:14px 18px;vertical-align:top;border-top:1px solid var(--line);font-size:15px;font-weight:400}thead th{background:#F0F5FA;font-weight:600}.review{margin-top:46px}.review-heading{padding:0 0 10px}.conclusion{font-size:18px;line-height:1.6;color:#40546C}.block{padding:24px;background:#fff;border:1px solid var(--line);border-radius:16px;margin-top:20px}.block .block{padding:16px;background:#F5F8FB;border:0}ul,ol{margin:10px 0 0;padding-left:22px}li+li{margin-top:8px}.controls{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:14px}.controls>div{display:flex;flex-wrap:wrap;gap:5px}button[aria-pressed="true"],button[aria-selected="true"]{background:var(--grad);border-color:transparent}.finding{margin-top:12px;border:1px solid var(--line);border-radius:12px;overflow:hidden}.finding summary{padding:16px;display:flex;align-items:center;gap:14px;cursor:pointer;list-style:none}.finding summary::-webkit-details-marker{display:none}.finding summary>span:first-child{font-size:18px;color:#7E9DB7}.finding summary strong{font-weight:600;flex:1}.finding summary::after{content:'＋';color:#64748B}.finding[open] summary::after{content:'−'}.finding-body,.two{display:grid;grid-template-columns:1fr 1fr;gap:20px}.finding-body{padding:4px 20px 20px}.field p{font-size:15px}.tabs{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:18px}.flow{padding:22px;border:1px solid var(--line);border-radius:12px}.flow>.two{margin-top:18px}.steps{list-style:none;counter-reset:step;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;padding:0;margin:24px 0}.steps li{margin:0;background:#EDF5FC;border-radius:10px;padding:18px;counter-increment:step}.steps li::before{content:counter(step,decimal-leading-zero) ' →';display:block;color:#1769C2;font-size:13px;margin-bottom:10px}.steps li:last-child::before{content:counter(step,decimal-leading-zero) ' 完成'}.steps h4{margin:7px 0}.example-label{font-size:12px;margin-bottom:20px;padding:10px 14px;background:#F1EDF9;color:#684E86;border-radius:8px}.scope-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}.scope{background:#F5F8FB;border-radius:12px;padding:20px}.scope .field{margin-top:16px}footer{font-size:12px;color:var(--sub);padding-top:30px;padding-bottom:36px}footer p{margin-top:6px}[hidden]{display:none!important}@media(max-width:719px){:root{font-size:14px}main,footer{padding:18px 16px}header{height:64px;padding:0 16px}header strong{font-size:14px}header button{padding:8px;font-size:12px}nav{padding:12px 16px;font-size:12px;gap:18px}.hero{padding:26px 20px}h1{font-size:clamp(30px,8.2vw,36px)}h2{font-size:clamp(24px,6.4vw,28px)}h3{font-size:18px}.conclusion{font-size:17px}.block{padding:22px 18px}.two,.finding-body,.steps,.scope-grid{grid-template-columns:1fr}.finding summary{gap:9px;flex-wrap:wrap}.finding summary strong{flex-basis:calc(100% - 40px)}.finding summary>.tag{margin-left:28px}.finding summary::after{margin-left:auto}.field p,h4,td,th{font-size:14px}.finding-body{padding:0 16px 18px}.flow{padding:18px}.steps{gap:12px}.tabs button{flex:1 1 40%}.controls button{font-size:12px}.review{margin-top:36px}}@media print{@page{size:A4;margin:14mm}:root{font-size:15px}body{background:#fff}header{height:auto;padding:0 0 14px}nav,button,.controls,.tabs{display:none!important}main,footer{max-width:none;padding:16px 0}.hero{background:#fff;padding:20px}h1{font-size:32px}h2{font-size:26px}h3{font-size:20px}h1,h2,h3{break-after:avoid}.review{margin-top:26px}.block{border:0;padding:16px 0}.finding{break-inside:avoid}.finding-body{display:grid!important}.finding[hidden],.flow[hidden]{display:block!important}.flow{margin-top:20px}.steps{grid-template-columns:1fr 1fr}.steps li,.field,.scope,tr{break-inside:avoid}.table-wrap{overflow:visible}table{min-width:0}thead{display:table-header-group}.scope-grid{grid-template-columns:1fr}.finding summary::after{display:none}footer{font-size:12px}}@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
'''

JS = '''
document.querySelectorAll('.review').forEach(review=>{
review.querySelectorAll('[data-filter]').forEach(button=>button.addEventListener('click',()=>{review.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));review.querySelectorAll('.finding').forEach(f=>f.hidden=button.dataset.filter!=='all'&&f.dataset.priority!==button.dataset.filter);}));
const expand=review.querySelector('[data-expand]');if(expand)expand.addEventListener('click',()=>{const state=expand.getAttribute('aria-expanded')!=='true';review.querySelectorAll('.finding').forEach(d=>d.open=state);expand.setAttribute('aria-expanded',String(state));expand.textContent=state?'收起全部':'展开全部';});
const tabs=[...review.querySelectorAll('[role="tab"]')];const select=tab=>tabs.forEach(t=>{const yes=t===tab;t.setAttribute('aria-selected',String(yes));t.tabIndex=yes?0:-1;document.getElementById(t.getAttribute('aria-controls')).hidden=!yes;});
tabs.forEach((tab,i)=>{tab.addEventListener('click',()=>select(tab));tab.addEventListener('keydown',e=>{let n=i;if(e.key==='ArrowRight')n=(i+1)%tabs.length;else if(e.key==='ArrowLeft')n=(i-1+tabs.length)%tabs.length;else if(e.key==='Home')n=0;else if(e.key==='End')n=tabs.length-1;else return;e.preventDefault();select(tabs[n]);tabs[n].focus();});});
});
let saved=[];window.addEventListener('beforeprint',()=>{saved=[...document.querySelectorAll('.finding')].map(d=>({d,open:d.open,hidden:d.hidden}));saved.forEach(({d})=>{d.open=true;d.hidden=false;});});window.addEventListener('afterprint',()=>saved.forEach(({d,open,hidden})=>{d.open=open;d.hidden=hidden;}));document.getElementById('print').addEventListener('click',()=>window.print());
'''


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--logo', type=Path)
    args = parser.parse_args()
    logo = args.logo
    try:
        if args.output.exists():
            raise ValueError('output exists; choose a new version')
        content = render(json.loads(args.input.read_text(encoding='utf-8')), logo)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open('x', encoding='utf-8') as target:
            target.write(content)
    except (ValueError, OSError, TypeError) as error:
        print(f'Render failed: {error}', file=sys.stderr)
        return 1
    if logo is None:
        print('Logo unavailable: text brand retained; visual brand check pending.', file=sys.stderr)
    print(args.output)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
