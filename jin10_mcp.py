#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
金十数据 MCP 标准接入客户端（HTTP + Bearer Token）

协议流程：initialize -> notifications/initialized -> tools/list|resources/list -> tools/call
协议版本：2025-11-25
读取约定：优先 result.structuredContent，result.content 仅作可读补充
分页约定：请求 cursor / 响应 data.next_cursor + data.has_more

用法：
  python jin10_mcp.py tools                     # 列出工具与参数
  python jin10_mcp.py resources                 # 列出资源
  python jin10_mcp.py quote USOIL               # 实时报价
  python jin10_mcp.py kline XAUUSD 60           # K线（末位=条数）
  python jin10_mcp.py flash                     # 最新快讯首页
  python jin10_mcp.py flash --pages 3           # 连续翻 3 页
  python jin10_mcp.py search-flash 美联储       # 搜索快讯
  python jin10_mcp.py news                      # 资讯列表
  python jin10_mcp.py search-news 美联储 --pages 2
  python jin10_mcp.py detail 237698             # 文章详情
  python jin10_mcp.py calendar                  # 财经日历
  python jin10_mcp.py codes                     # quote://codes 品种代码
"""
import json
import os
import sys
import urllib.request
import urllib.error

SERVER = "https://mcp.jin10.com/mcp"
# Token 从环境变量读取，避免明文写入公开仓库
# 本地使用：export JIN10_TOKEN="sk-xxx"  或  set JIN10_TOKEN=sk-xxx
TOKEN = os.environ.get("JIN10_TOKEN", "")
PROTOCOL = "2025-11-25"
TIMEOUT = 45

HEADERS = {
    "Content-Type": "application/json",
    "Accept": "application/json, text/event-stream",
    "Authorization": "Bearer " + TOKEN,
}

if not TOKEN:
    sys.stderr.write(
        "错误: 未设置 JIN10_TOKEN 环境变量。\n"
        "  Linux/macOS: export JIN10_TOKEN=\"sk-xxx\"\n"
        "  Windows    : set JIN10_TOKEN=sk-xxx\n")
    sys.exit(1)

_id = 0


def _next_id():
    global _id
    _id += 1
    return _id


def _post(payload):
    """发送 JSON-RPC 请求，返回解析后的 result。自动处理 SSE 与普通 JSON。"""
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(SERVER, data=body, headers=HEADERS, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
            raw = resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        raise RuntimeError("HTTP %s: %s" % (e.code, e.read().decode("utf-8", "replace")[:400]))
    except urllib.error.URLError as e:
        raise RuntimeError("网络错误: %s" % e)

    data = None
    for line in raw.splitlines():
        if line.startswith("data:"):
            try:
                data = json.loads(line[5:].strip())
                break
            except ValueError:
                continue
    if data is None:
        try:
            data = json.loads(raw)
        except ValueError:
            if not raw.strip():
                return None
            raise RuntimeError("无法解析响应: %s" % raw[:300])

    if isinstance(data, dict) and "error" in data:
        raise RuntimeError("JSON-RPC error %s: %s" % (
            data["error"].get("code"), data["error"].get("message")))
    return data.get("result") if isinstance(data, dict) else data


def initialize():
    """标准 MCP 握手：initialize -> notifications/initialized。"""
    r = _post({
        "jsonrpc": "2.0", "id": _next_id(), "method": "initialize",
        "params": {
            "protocolVersion": PROTOCOL,
            "capabilities": {},
            "clientInfo": {"name": "workbuddy-jin10", "version": "1.0"},
        },
    })
    # initialized 通知无 id，服务端返回 202
    try:
        _post({"jsonrpc": "2.0", "method": "notifications/initialized"})
    except RuntimeError:
        pass
    return r


def list_tools():
    return _post({"jsonrpc": "2.0", "id": _next_id(),
                  "method": "tools/list", "params": {}}).get("tools", [])


def list_resources():
    return _post({"jsonrpc": "2.0", "id": _next_id(),
                  "method": "resources/list", "params": {}}).get("resources", [])


def call(name, args=None):
    """调用工具，返回 structuredContent.data（优先）或 content 文本。"""
    r = _post({"jsonrpc": "2.0", "id": _next_id(), "method": "tools/call",
               "params": {"name": name, "arguments": args or {}}})
    if r is None:
        return None
    if r.get("isError"):
        txt = ""
        for c in r.get("content", []):
            if c.get("type") == "text":
                txt += c.get("text", "")
        raise RuntimeError("工具业务错误 [%s]: %s" % (name, txt[:300] or "isError=true"))
    sc = r.get("structuredContent")
    if isinstance(sc, dict):
        return sc.get("data", sc)
    for c in r.get("content", []):
        if c.get("type") == "text":
            try:
                obj = json.loads(c["text"])
                return obj.get("data", obj)
            except ValueError:
                return c.get("text")
    return None


def read_resource(uri):
    r = _post({"jsonrpc": "2.0", "id": _next_id(), "method": "resources/read",
               "params": {"uri": uri}})
    for c in r.get("contents", []):
        if c.get("text"):
            try:
                return json.loads(c["text"])
            except ValueError:
                return c["text"]
    return r


def paged(name, base_args, pages=1):
    """按 cursor 连续翻页，聚合 items。"""
    out, cursor = [], None
    for _ in range(max(1, pages)):
        args = dict(base_args or {})
        if cursor:
            args["cursor"] = cursor
        d = call(name, args) or {}
        out.extend(d.get("items", []))
        if not d.get("has_more"):
            break
        cursor = d.get("next_cursor")
        if not cursor:
            break
    return out


# ---------- 业务封装 ----------

def quote(code):
    return call("get_quote", {"code": code})


def kline(code, count=None, time=None):
    a = {"code": code}
    if count:
        a["count"] = int(count)
    if time:
        a["time"] = time
    return call("get_kline", a)


def flash(pages=1):
    return paged("list_flash", {}, pages)


def search_flash(keyword):
    return paged("search_flash", {"keyword": keyword}, 1)


def news(pages=1):
    return paged("list_news", {}, pages)


def search_news(keyword, pages=1):
    return paged("search_news", {"keyword": keyword}, pages)


def detail(news_id):
    return call("get_news", {"id": str(news_id)})


def calendar():
    return call("list_calendar", {})


def codes():
    return read_resource("quote://codes")


# ---------- CLI ----------

def _show(o):
    print(json.dumps(o, ensure_ascii=False, indent=2)[:6000])


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return
    cmd = sys.argv[1]
    initialize()
    try:
        if cmd == "tools":
            for t in list_tools():
                print(" -", t["name"], "| params:",
                      list(t.get("inputSchema", {}).get("properties", {}).keys()))
        elif cmd == "resources":
            for r in list_resources():
                print(" -", r.get("uri"), "|", r.get("name"))
        elif cmd == "quote":
            _show(quote(sys.argv[2]))
        elif cmd == "kline":
            _show(kline(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None))
        elif cmd == "flash":
            n = 1
            if "--pages" in sys.argv:
                n = int(sys.argv[sys.argv.index("--pages") + 1])
            for x in flash(n):
                print(x["time"][:19], "|", x["content"][:110].replace("\n", " "))
        elif cmd == "search-flash":
            for x in search_flash(sys.argv[2]):
                print(x["time"][:19], "|", x["content"][:110].replace("\n", " "))
        elif cmd == "news":
            n = 1
            if "--pages" in sys.argv:
                n = int(sys.argv[sys.argv.index("--pages") + 1])
            for x in news(n):
                print(x.get("time", "")[:19], "|", x.get("title", "")[:70], "| id=", x.get("id"))
        elif cmd == "search-news":
            n = 1
            if "--pages" in sys.argv:
                n = int(sys.argv[sys.argv.index("--pages") + 1])
            for x in search_news(sys.argv[2], n):
                print(x.get("time", "")[:19], "|", x.get("title", "")[:70], "| id=", x.get("id"))
        elif cmd == "detail":
            _show(detail(sys.argv[2]))
        elif cmd == "calendar":
            for x in (calendar() or []):
                print(x.get("pub_time", "")[:19], "|", "★" * int(x.get("star") or 0),
                      "|", x.get("title", "")[:50], "| 前值", x.get("previous"),
                      "| 预期", x.get("consensus"), "| 实际", x.get("actual"))
        elif cmd == "codes":
            _show(codes())
        else:
            print("未知命令:", cmd)
            print(__doc__)
    except RuntimeError as e:
        print("错误:", e)
        sys.exit(1)


if __name__ == "__main__":
    main()
