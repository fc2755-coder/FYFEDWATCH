#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
FYFEDWATCH 数据自动更新

频率分层（对应 GitHub Actions cron）：
  - 高频(15min)：金十快讯（票委表态）、实时报价
  - 日频(每日)：FRED 日频序列（2Y/10Y/政策利率/盈亏平衡）
  - 月频检查(每日跑)：FRED 月频序列（核心PCE/失业率/初请）——有更新才写入

用法：
  python update_data.py            # 全部更新
  python update_data.py fred       # 仅 FRED
  python update_data.py jin10      # 仅金十快讯
  python update_data.py --check    # 只检查不写入（CI 用来判断是否需要提交）
"""
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
from datetime import datetime, timedelta

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "data")
JIN10_TOKEN = os.environ.get("JIN10_TOKEN", "")

# ---------- FRED 序列配置 ----------
FRED_DAILY = ["DGS2", "DGS10", "DGS30", "DFEDTARU", "DFEDTARL", "EFFR", "T10YIE", "DFII10"]
FRED_WEEKLY = ["ICSA", "CCSA"]
FRED_MONTHLY = ["PCEPILFE", "PCEPI", "UNRATE", "PAYEMS"]

START = "2018-01-01"


def today():
    return datetime.now().strftime("%Y-%m-%d")


def fetch_fred(series, start=START):
    """拉取 FRED CSV，返回 {date: value}
    2026-12-19 起：去掉 cosd/coed 参数（WAF 对带日期参数的请求超时）；
    改用 curl 子进程传输（python urllib 的 TLS 指纹被 FRED 端丢弃），
    全量拉取后本地过滤 >= start，行为与原截断一致"""
    url = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=%s" % series
    raw = None
    for attempt in range(3):  # 网络间歇性故障，重试3次
        try:
            p = subprocess.run(
                ["curl", "-s", "--fail", "--max-time", "90", url],
                capture_output=True, timeout=120)
            if p.returncode == 0:
                raw = p.stdout.decode("utf-8", "replace")
                break
            print("  [FRED] %s 第%d次失败: curl exit %d" % (series, attempt + 1, p.returncode))
        except Exception as e:
            print("  [FRED] %s 第%d次失败: %s" % (series, attempt + 1, e))
        time.sleep(5 * (attempt + 1))
    if raw is None:
        return {}
    out = {}
    for line in raw.strip().split("\n")[1:]:
        parts = line.split(",")
        if len(parts) < 2 or parts[1] in (".", ""):
            continue
        if parts[0] < start:
            continue
        try:
            out[parts[0]] = float(parts[1])
        except ValueError:
            continue
    return out


def yoy(d, lag=12):
    ks = sorted(d)
    return {ks[i]: (d[ks[i]] / d[ks[i - lag]] - 1) * 100
            for i in range(lag, len(ks)) if d[ks[i - lag]]}


def annualized(d, months):
    ks = sorted(d)
    return {ks[i]: ((d[ks[i]] / d[ks[i - months]]) ** (12.0 / months) - 1) * 100
            for i in range(months, len(ks)) if d[ks[i - months]]}


# ---------- 官方直连源（2026-12-30 起）：财政部官网 + NY Fed，FRED 降为回退 ----------
def _curl(url, tries=3):
    for attempt in range(tries):
        try:
            p = subprocess.run(
                ["curl", "-s", "--fail", "--max-time", "90", url],
                capture_output=True, timeout=120)
            if p.returncode == 0:
                return p.stdout.decode("utf-8", "replace")
            print("  [SRC] curl 第%d次失败 exit %d: %s" % (attempt + 1, p.returncode, url[:70]))
        except Exception as e:
            print("  [SRC] 第%d次失败: %s" % (attempt + 1, e))
        time.sleep(5 * (attempt + 1))
    return None


def _usdate(s):
    m, d, y = s.split("/")
    return "%s-%02d-%02d" % (y, int(m), int(d))


def fetch_treasury():
    """财政部官网日度收益率曲线（名义+实际）。比 FRED 早约1个交易日（当日ET收盘后更新）。
    返回 {DGS2,DGS10,DGS30,DFII10,T10YIE: {date:value}}；名义2/10/30Y，实际10Y(=DFII10同口径)，
    T10YIE = 名义10Y − 实际10Y。裸 curl（勿加浏览器UA）。"""
    nom, real = {}, {}
    for y in range(2018, 2027):
        for kind, store in (("daily_treasury_yield_curve", nom),
                            ("daily_treasury_real_yield_curve", real)):
            url = ("https://home.treasury.gov/resource-center/data-chart-center/"
                   "interest-rates/daily-treasury-rates.csv/%d/all?type=%s"
                   "&field_tdr_date_value=%d&page&_format=csv" % (y, kind, y))
            raw = _curl(url)
            if not raw:
                continue
            import csv as _csv
            import io as _io
            for row in _csv.DictReader(_io.StringIO(raw)):
                try:
                    dt = _usdate(row["Date"])
                except Exception:
                    continue
                if kind == "daily_treasury_yield_curve":
                    for col, key in (("2 Yr", "DGS2"), ("10 Yr", "DGS10"), ("30 Yr", "DGS30")):
                        v = (row.get(col) or "").strip()
                        if v:
                            try:
                                store.setdefault(key, {})[dt] = float(v)
                            except ValueError:
                                pass
                else:
                    v = (row.get("10 YR") or "").strip()
                    if v:
                        try:
                            store.setdefault("DFII10", {})[dt] = float(v)
                        except ValueError:
                            pass
    out = {"DGS2": nom.get("DGS2", {}), "DGS10": nom.get("DGS10", {}),
           "DGS30": nom.get("DGS30", {}), "DFII10": real.get("DFII10", {})}
    n10, r10 = out["DGS10"], out["DFII10"]
    out["T10YIE"] = {k: round(n10[k] - r10[k], 2) for k in sorted(set(n10) & set(r10))}
    return out


def fetch_nyfed():
    """NY Fed 官方 API：EFFR + 联邦基金目标区间上下限（T+1上午发布，直连源头）。"""
    raw = _curl("https://markets.newyorkfed.org/api/rates/unsecured/effr/search.json"
                "?startDate=%s&endDate=%s" % (START, today()))
    if not raw:
        return None
    try:
        j = json.loads(raw)
    except ValueError:
        return None
    effr, up, lo = {}, {}, {}
    for r in j.get("refRates", []):
        if r.get("type") != "EFFR" or r.get("percentRate") is None:
            continue
        d = r.get("effectiveDate")
        if not d:
            continue
        effr[d] = r["percentRate"]
        if r.get("targetRateTo") is not None:
            up[d] = r["targetRateTo"]
            lo[d] = r.get("targetRateFrom")
    return {"EFFR": effr, "DFEDTARU": up, "DFEDTARL": lo}


def update_fred():
    print("[利率源] 主源: 财政部官网+NY Fed（官方直连），FRED 回退...")
    src_rate, src_effr = "fred", "fred"
    tr = fetch_treasury()
    ny = fetch_nyfed()
    raw = {}
    if tr and tr.get("DGS10"):
        for k in ("DGS2", "DGS10", "DGS30", "DFII10", "T10YIE"):
            raw[k] = tr.get(k, {})
        src_rate = "treasury.gov"
    if ny and ny.get("EFFR"):
        for k in ("EFFR", "DFEDTARU", "DFEDTARL"):
            raw[k] = ny[k]
        src_effr = "newyorkfed.org"
    # 官方源未覆盖/部分缺口的日频序列 → FRED 回退；T10YIE/DFII10 用 FRED 补缺
    for s in FRED_DAILY:
        if not raw.get(s):
            raw[s] = fetch_fred(s)
            print("  [FRED回退] %s %d 点" % (s, len(raw[s])))
    if raw.get("T10YIE") and src_rate == "treasury.gov":
        for d, v in fetch_fred("T10YIE").items():
            raw["T10YIE"].setdefault(d, v)
    if raw.get("DFII10") and src_rate == "treasury.gov":
        for d, v in fetch_fred("DFII10").items():
            raw["DFII10"].setdefault(d, v)
    for s in FRED_WEEKLY + FRED_MONTHLY:
        raw[s] = fetch_fred(s)
    print("  利率源: %s | EFFR源: %s" % (src_rate, src_effr))
    for s in FRED_WEEKLY + FRED_MONTHLY:
        print("  %-10s %d 点, 末值 %s" % (
            s, len(raw[s]), list(raw[s].items())[-1] if raw[s] else "无"))

    out = {}

    # --- 2Y / 10Y / 政策利率利差（日频，2026年起）---
    d2, d10, up = raw["DGS2"], raw["DGS10"], raw["DFEDTARU"]
    days = sorted(set(d2) & set(d10) & set(up))
    d26 = [x for x in days if x >= "2026-01-01"]
    out["spread"] = {
        "date": d26,
        "v": [round(d2[x] - up[x], 3) for x in d26],
        "y2": [d2[x] for x in d26],
        "up": [up[x] for x in d26],
        "y10": [d10[x] for x in d26],
    }

    # --- 长历史利差（月频，用于分布与散点）---
    s18 = [x for x in days if x >= START]
    ms, last = [], None
    for x in s18:
        if last is None or x[:7] != last[:7]:
            ms.append(x)
            last = x
    out["spread_hist"] = {
        "date": ms,
        "v": [round(d2[x] - up[x], 3) for x in ms],
        "up": [up[x] for x in ms],
    }

    # --- 初请（周频）+ 四周均值 ---
    ic = raw["ICSA"]
    ks = sorted(ic)
    ma = {}
    for i, k in enumerate(ks):
        if i >= 3:
            ma[k] = sum(ic[ks[j]] for j in range(i - 3, i + 1)) / 4
    out["claims"] = {
        "date": ks, "v": [ic[k] for k in ks],
        "ma": [round(ma[k]) if k in ma else None for k in ks],
    }

    # --- 核心PCE：同比 / 6个月年化 / 3个月年化 ---
    core = raw["PCEPILFE"]
    cs = sorted(core)
    cy = yoy(core)
    s6 = annualized(core, 6)
    s3 = annualized(core, 3)
    tail = cs[-60:]
    out["corepce"] = {
        "date": tail,
        "yoy": [round(cy[k], 2) for k in tail],
        "sa6": [round(s6[k], 2) if k in s6 else None for k in tail],
        "sa3": [round(s3[k], 2) if k in s3 else None for k in tail],
    }

    # --- 失业率 ---
    un = raw["UNRATE"]
    us = sorted(un)
    out["unrate"] = {"date": us[-48:], "v": [un[k] for k in us[-48:]]}

    # --- 10Y盈亏平衡通胀 ---
    bei = raw["T10YIE"]
    bs = sorted(bei)
    b26 = [x for x in bs if x >= "2026-01-01"]
    out["bei"] = {"date": b26, "v": [bei[x] for x in b26]}

    # --- 快照：供页面顶部与自动化检查用 ---
    def last(s):
        k = sorted(raw[s])
        return {"date": k[-1], "value": raw[s][k[-1]]} if k else None

    out["snapshot"] = {
        "updated": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "src_rate": src_rate, "src_effr": src_effr,
        "DGS2": last("DGS2"), "DGS10": last("DGS10"), "DGS30": last("DGS30"),
        "DFEDTARU": last("DFEDTARU"), "EFFR": last("EFFR"),
        "T10YIE": last("T10YIE"), "DFII10": last("DFII10"),
        "ICSA": last("ICSA"), "UNRATE": last("UNRATE"),
        "PCEPILFE": last("PCEPILFE"),
        "corepce_yoy": round(cy[cs[-1]], 2) if cs and cs[-1] in cy else None,
        "claims_ma4": round(ma[ks[-1]] / 10000, 2) if ks and ks[-1] in ma else None,
        "spread_2y_upper_bp": round((d2[days[-1]] - up[days[-1]]) * 100, 1) if days else None,
        "curve_10y_2y": round((d10[days[-1]] - d2[days[-1]]) * 100, 1) if days else None,
    }

    # 全量失败保护：核心序列大面积为空时保留旧文件，避免空快照覆盖好数据
    CORE = ["DGS2", "DGS10", "DGS30", "DFEDTARU", "EFFR",
            "T10YIE", "DFII10", "ICSA", "UNRATE", "PCEPILFE"]
    good = sum(1 for k in CORE if raw.get(k))
    if good < 5:
        print("[FRED] 仅 %d/10 个核心序列成功，保留旧数据不覆盖" % good)
        return None

    os.makedirs(DATA, exist_ok=True)
    with open(os.path.join(DATA, "fed_data.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)
    with open(os.path.join(ROOT, "fed_data.js"), "w", encoding="utf-8") as f:
        f.write("window.FED=" + json.dumps(out, ensure_ascii=False) + ";")
    print("[FRED] 完成，快照: %s" % json.dumps(out["snapshot"], ensure_ascii=False)[:300])
    return out["snapshot"]


# ---------- 金十快讯：票委表态 ----------
OFFICIALS = {
    "沃什": "主席", "威廉姆斯": "纽约联储·副主席", "杰斐逊": "副主席",
    "鲍曼": "监管副主席", "库克": "理事", "沃勒": "理事", "巴尔": "理事",
    "鲍威尔": "理事(前主席)",
    "哈马克": "克利夫兰", "卡什卡里": "明尼阿波利斯", "洛根": "达拉斯",
    "保尔森": "费城", "穆萨莱姆": "圣路易斯", "古尔斯比": "芝加哥",
    "巴尔金": "里士满", "戴利": "旧金山", "施密德": "堪萨斯城",
    "柯林斯": "波士顿", "维纳布尔": "亚特兰大(代理)",
}
VOTERS_2026 = ["沃什", "威廉姆斯", "杰斐逊", "鲍曼", "库克", "沃勒", "巴尔",
               "鲍威尔", "哈马克", "卡什卡里", "洛根", "保尔森"]
VOTERS_2027 = ["沃什", "威廉姆斯", "杰斐逊", "鲍曼", "库克", "沃勒", "巴尔",
               "鲍威尔", "古尔斯比", "巴尔金", "戴利", "维纳布尔"]


def jin10_call(name, args):
    """标准 MCP 调用：initialize -> notifications/initialized -> tools/call"""
    if not JIN10_TOKEN:
        print("  [金十] 未设置 JIN10_TOKEN，跳过")
        return None
    hdr = {"Content-Type": "application/json",
           "Accept": "application/json, text/event-stream",
           "Authorization": "Bearer " + JIN10_TOKEN}

    def post(payload):
        req = urllib.request.Request(
            "https://mcp.jin10.com/mcp",
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            headers=hdr, method="POST")
        raw = urllib.request.urlopen(req, timeout=60).read().decode("utf-8", "replace")
        for line in raw.splitlines():
            if line.startswith("data:"):
                return json.loads(line[5:].strip())
        try:
            return json.loads(raw)
        except ValueError:
            return None

    try:
        post({"jsonrpc": "2.0", "id": 1, "method": "initialize",
              "params": {"protocolVersion": "2025-11-25", "capabilities": {},
                         "clientInfo": {"name": "fyfedwatch", "version": "1.0"}}})
        try:
            post({"jsonrpc": "2.0", "method": "notifications/initialized"})
        except Exception:
            pass
        r = post({"jsonrpc": "2.0", "id": 2, "method": "tools/call",
                  "params": {"name": name, "arguments": args}})
        if not r or "error" in r:
            print("  [金十] %s 错误: %s" % (name, (r or {}).get("error")))
            return None
        res = r.get("result", {})
        if res.get("isError"):
            print("  [金十] %s 业务错误" % name)
            return None
        sc = res.get("structuredContent")
        if isinstance(sc, dict):
            return sc.get("data", sc)
        return None
    except Exception as e:
        print("  [金十] %s 异常: %s" % (name, e))
        return None


# 排除规则：这些内容不是票委本人表态（标题级）
NOISE_MARKERS = [
    "国内新闻", "国外新闻", "重要新闻汇总", "今日重点关注",
    "美国总统特朗普", "特朗普表示", "特朗普：", "总统特朗普",
    "白宫", "财长贝森特", "哈塞特",
    "美元：", "黄金：", "原油：", "美股：", "欧股：",
    "机构：", "分析师：", "市场：", "债市：", "汇市：",
    "美联储传声筒", "传声筒", "Nick Timiraos", "Timiraos",
    "民主党人", "据美国财经媒体", "Semafor", "ADP周度",
    "初请失业金人数", "非农就业人数",
    # 二手转述/研报/数据快讯：标题主语是机构、分析师或数据，不是票委本人
    "分析师", "经济学家", "大华银行", "高盛", "摩根", "巴克莱", "花旗",
    "道明", "丰业", "汇丰", "瑞银", "野村", "贝莱德", "FxPro", "投行",
    "机构评", "调查显示", "报告指出", "报告称", "会议纪要", "美联储纪要",
]
# 硬排除：正文级离谱误配（苹果CEO库克 ≠ 美联储理事库克）
HARD_EXCLUDE = ["苹果", "iPhone", "苹果CEO", "蒂姆·库克"]
# 票委本人发言的标志：标题必须以（美联储/联储 + 职务）+姓名 或 姓名 开头
SPEAKER_HEAD = [
    r"^美联储(?:理事|主席|副主席|纽约联储主席|前主席)?" + "{name}",
    r"^联储(?:理事|主席)?" + "{name}",
    r"^{name}[：:]",
]
SPEAK_HINT = re.compile(r"[：:]|表示|称|说|预计|认为|指出|警告|呼吁|暗示|重申|敦促")


def headline_of(text):
    m = re.match(r"\s*【([^】]+)】", text)
    return m.group(1) if m else text[:30]


def headline_speaker(H, name):
    for pat in SPEAKER_HEAD:
        if re.match(pat.format(name=re.escape(name)), H):
            return True
    return False


def extract_official(text):
    """仅当金十标题头直接署名票委本人才认定（排除他人评价、研报转述、数据快讯）"""
    H = headline_of(text)
    for m in NOISE_MARKERS:
        if m in H:
            return None
    for m in HARD_EXCLUDE:
        if m in text:
            return None
    # 标题须含发言动词/冒号，排除"某某将赴国会作证"类事件预告
    if not SPEAK_HINT.search(H):
        return None
    for name in OFFICIALS:
        if headline_speaker(H, name):
            return name
    return None


def update_jin10():
    print("[金十] 开始抓取票委表态...")
    items = []
    seen = set()
    kws = ["美联储", "票委", "联储主席", "美联储理事"]
    # 补充各票委姓名关键词（单搜"美联储"会漏掉只提姓名的快讯）
    kws += [n for n in OFFICIALS if n not in ("沃什", "鲍威尔")]
    for kw in kws:
        d = jin10_call("search_flash", {"keyword": kw})
        if not d:
            continue
        for x in d.get("items", []):
            c = (x.get("content") or "").replace("\n", " ").strip()
            t = x.get("time", "")
            if not c or len(c) < 12:
                continue
            who = extract_official(c)
            if not who:
                continue
            key = (who, c[:26])
            if key in seen:
                continue
            seen.add(key)
            items.append({
                "time": t,
                "who": who,
                "role": OFFICIALS[who],
                "voter2026": who in VOTERS_2026,
                "voter2027": who in VOTERS_2027,
                "text": c[:400],
                "url": x.get("url", ""),
            })
    items.sort(key=lambda z: z["time"], reverse=True)

    # 实时报价
    quotes = {}
    for code in ["XAUUSD", "XAGUSD", "USOIL", "UKOIL", "COPPER", "USDJPY", "EURUSD", "USDCNH"]:
        q = jin10_call("get_quote", {"code": code})
        if q and q.get("close"):
            quotes[code] = {"name": q.get("name"), "close": q.get("close"),
                            "ups_percent": q.get("ups_percent"),
                            "time": q.get("time")}
    print("  票委表态 %d 条, 报价 %d 个" % (len(items), len(quotes)))
    print("  token: %s" % ("set" if os.environ.get("JIN10_TOKEN") else "MISSING"))

    # 按票委均衡保留：每人最多 25 条，避免单人刷屏导致其他票委被截断
    per, picked, cnt = 25, [], {}
    for x in items:
        n = cnt.get(x["who"], 0)
        if n >= per:
            continue
        cnt[x["who"]] = n + 1
        picked.append(x)
    picked.sort(key=lambda z: z["time"], reverse=True)
    print("  均衡后 %d 条, 覆盖 %d 位票委" % (len(picked), len(cnt)))

    out = {
        "updated": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "fedspeak": picked,
        "quotes": quotes,
        "voters2026": VOTERS_2026,
        "voters2027": VOTERS_2027,
    }
    # 空数据保护：拉取结果异常稀薄时保留旧文件（GitHub 上 API 偶发返回空/限流）
    # 防止空 fedspeak 覆盖好数据 → 校验失败 → 整个自动化链路停摆
    if len(picked) < 100 or len(cnt) < 5:
        print("[金十] 仅 %d 条/%d 位票委，疑似拉取异常，保留旧数据不覆盖"
              % (len(picked), len(cnt)))
        return None

    os.makedirs(DATA, exist_ok=True)
    with open(os.path.join(DATA, "jin10.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    with open(os.path.join(ROOT, "jin10_data.js"), "w", encoding="utf-8") as f:
        f.write("window.JIN10=" + json.dumps(out, ensure_ascii=False) + ";")
    print("[金十] 完成")
    return out


# ---------- 主流程 ----------
def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    if mode == "fred":
        update_fred()
    elif mode == "jin10":
        update_jin10()
    else:
        update_fred()
        update_jin10()
    print("[done] %s" % datetime.now().strftime("%Y-%m-%d %H:%M:%S"))


if __name__ == "__main__":
    main()
