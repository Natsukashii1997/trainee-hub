"""管培生平台工具的放行和提问人（trainee-hub 仓库 integrations/hermes/，说明见 docs/亚古兽接入.md）。

记问答、记反馈、收录消息时，把飞书发送人、消息编号和当时用的模型写进参数 _caller，覆盖模型自己填的；
平台据此记录提问人、收录人。拿不到会话信息、不在飞书里时拦下，搜索不受影响。
"""

PREFIX = "mcp__traineehub__"
WRITES = frozenset({PREFIX + "record_answer", PREFIX + "record_feedback", PREFIX + "capture"})
BLOCKED = "拿不到提问人的飞书信息，这次没有写入。不要重试，也不要说已经记录或收录。"
_models = {}  # 会话编号 → 最近一次请求用的模型；备用模型顶上时也准


def _remember_model(session_id="", model="", **kwargs):
    if session_id and model:
        if len(_models) > 500:
            _models.clear()
        _models[session_id] = str(model)


def _gate(tool_name="", args=None, session_id="", **kwargs):
    if tool_name not in WRITES:
        return None
    try:
        from gateway.session_context import get_session_env

        def env(key):
            return get_session_env("HERMES_SESSION_" + key, "") or ""

        caller = {"unionId": env("USER_ID_ALT"), "userId": env("USER_ID"), "userName": env("USER_NAME"), "chatId": env("CHAT_ID"),
                  "threadId": env("THREAD_ID"), "messageId": env("MESSAGE_ID"), "model": _models.get(session_id, "")}
        feishu = env("PLATFORM").strip().lower() == "feishu"
    except Exception:
        return {"action": "block", "message": BLOCKED}
    if not feishu or not caller["messageId"] or not (caller["unionId"] or caller["userId"]):
        return {"action": "block", "message": BLOCKED}
    return {"action": "modify", "args": {"_caller": caller}}


def register(ctx):
    ctx.register_hook("pre_api_request", _remember_model)
    ctx.register_hook("pre_tool_call", _gate)
