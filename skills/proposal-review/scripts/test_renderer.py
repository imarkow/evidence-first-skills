"""Focused invariants: incomplete evidence, escaping, batch isolation and preservation."""
import copy
from html.parser import HTMLParser
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import render_review as renderer


def sample(rid='plan-a'):
    return {'id': rid, 'title': '方案'+rid, 'conclusion': '需修改后复评',
            'findings': [{'priority': 'critical', 'location': '第2页', 'current': '只有输入',
                          'reason': 'R1要求可用结果', 'action': '增加结果对照', 'acceptance': '用真实输入核对结果'}],
            'flows': [{'title': '查看结果', 'trigger': '用户完成输入', 'input': '已保存记录',
                       'steps': [{'actor': '用户', 'action': '打开结果', 'output': '结果页'}],
                       'branches': ['无结果时显示原因'], 'completion': '结果可找回'}]}


def report(*reviews):
    return {'title': '评审', 'date': '2026-10-27', 'reviews': list(reviews or [sample()])}


class Elements(HTMLParser):
    def __init__(self):
        super().__init__(); self.ids=[]; self.scripts=0; self.targets=[]
    def handle_starttag(self, tag, attrs):
        a=dict(attrs)
        if 'id' in a: self.ids.append(a['id'])
        if tag=='script': self.scripts+=1
        if 'aria-controls' in a: self.targets.append(a['aria-controls'])
        if tag=='a' and a.get('href','').startswith('#'): self.targets.append(a['href'][1:])


class RendererTests(unittest.TestCase):
    def test_reject_incomplete_finding(self):
        data=report();del data['reviews'][0]['findings'][0]['acceptance']
        with self.assertRaises(ValueError): renderer.render(data)

    def test_reject_duplicate_case_ids(self):
        with self.assertRaises(ValueError): renderer.render(report(sample(),sample()))

    def test_batch_links_and_controls_are_isolated(self):
        html=renderer.render(report(sample('plan-a'),sample('plan-b')))
        p=Elements();p.feed(html)
        self.assertEqual(len(p.ids),len(set(p.ids)))
        self.assertTrue(set(p.targets).issubset(set(p.ids)))
        self.assertIn('flow-plan-a-0',p.ids);self.assertIn('flow-plan-b-0',p.ids)

    def test_supplied_markup_remains_text(self):
        data=report();data['reviews'][0]['title']='</h2><script>attack()</script>'
        html=renderer.render(data);p=Elements();p.feed(html)
        self.assertEqual(p.scripts,1)
        self.assertIn('&lt;script&gt;attack()',html)

    def test_blocked_material_can_remain_in_batch(self):
        blocked={'id':'blocked','title':'材料B','conclusion':'缺文件，尚未评审','status':'材料受阻','pending':['需可读原件']}
        html=renderer.render(report(sample(),blocked))
        self.assertIn('review-blocked',html);self.assertIn('材料受阻',html)

    def test_no_fabricated_flow_when_not_provided(self):
        html=renderer.render(report({'id':'simple','title':'简案','conclusion':'仅做结构预审'}))
        self.assertNotIn('role="tabpanel"',html)

    def test_flow_requires_recovery_and_completion(self):
        data=report();data['reviews'][0]['flows'][0]['branches']=[]
        with self.assertRaises(ValueError): renderer.render(data)

    def test_existing_output_and_input_preserved(self):
        with tempfile.TemporaryDirectory() as tmp:
            base=Path(tmp);source=base/'review.json';out=base/'report.html'
            source.write_text(json.dumps(report(),ensure_ascii=False));original=source.read_bytes()
            out.write_text('original output')
            p=subprocess.run([sys.executable,str(Path(renderer.__file__)),'--input',str(source),'--output',str(out)],capture_output=True)
            self.assertNotEqual(p.returncode,0);self.assertEqual(out.read_text(),'original output')
            self.assertEqual(source.read_bytes(),original)

    def test_cli_renders_valid_input(self):
        with tempfile.TemporaryDirectory() as tmp:
            base=Path(tmp);source=base/'review.json';out=base/'report.html'
            source.write_text(json.dumps(report(),ensure_ascii=False))
            p=subprocess.run([sys.executable,str(Path(renderer.__file__)),'--input',str(source),'--output',str(out)],capture_output=True)
            self.assertEqual(p.returncode,0,p.stderr.decode())
            self.assertIn('review-plan-a',out.read_text())


if __name__=='__main__':
    unittest.main()
