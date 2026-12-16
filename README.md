# FYFEDWATCH · 美联储政策跟踪看板

政策利率 4.00%–4.25%（2026-12-09 全票加息）· 单文件 HTML + 内嵌 echarts

## 结构

| 分区 | 板块 |
|---|---|
| 一、市场预期 | 1.1 CME加息预期 / 1.2 外资机构观点 / 1.3 美债定价 |
| 二、美联储情况 | 2.1 点阵图对比 / 2.2 泰勒规则 / 2.3 初请·扩散 / 2.4 票委态度 |

## 文件

- `index.html` 主页（7个板块、14张图表、9张表格）
- `app.js` 图表逻辑（echarts 5.5）
- `style.css` 样式
- `fed_data.js` FRED 数据序列（美债/初请/PCE/失业率/盈亏平衡）
- `cme_data.js` CME FedWatch 概率分布
- `jin10_mcp.py` 金十数据 MCP 客户端
- `data/` 原始数据与来源存档

## 数据来源

FRED（圣路易斯联储）、美联储官网（SEP/声明/记者会实录）、CME FedWatch、BLS、BEA、金十数据、NYMEX。

## 更新

```bash
python jin10_mcp.py search-flash 美联储    # 票委表态
python jin10_mcp.py quote XAUUSD          # 实时报价
```

CME FedWatch 数据需人工录入 `data/cme.json`（官网封禁爬虫），
改完后运行 `python -c "import json;d=json.load(open('data/cme.json'));open('cme_data.js','w').write('window.CME='+json.dumps(d,ensure_ascii=False)+';')"` 同步。

## 免责

研究分析用途，不构成投资建议。
