import asyncio
import functools
import http.server
import threading
from datetime import datetime
from unittest.mock import AsyncMock

import pytest
from aiogram import Bot, Dispatcher
from aiogram.methods import SendChatAction, SendMessage, SendVideo
from aiogram.types import Chat, Message, MessageEntity, Update

import bot as app


def msg(text, chat_type="private", **kw):
    return Message(message_id=1, date=datetime.now(), chat=Chat(id=5, type=chat_type), text=text, **kw)


@pytest.mark.parametrize("text,expected", [
    ("https://vm.tiktok.com/ZMabc/", ["https://vm.tiktok.com/ZMabc/"]),
    ("смотри vt.tiktok.com/ZS1/, класс", ["https://vt.tiktok.com/ZS1/"]),
    ("(https://www.tiktok.com/@a.b/video/12?x=1)", ["https://www.tiktok.com/@a.b/video/12?x=1"]),
    ("https://vm.tiktok.com/A https://vm.tiktok.com/A", ["https://vm.tiktok.com/A"]),
    ("https://eviltiktok.com/x https://tiktok.com.evil.io/x", []),
    ("https://evil.io/tiktok.com/x", []),
    ("просто текст", []),
])
def test_extract_links(text, expected):
    assert app.extract_links(msg(text)) == expected


def test_hidden_link():
    entity = MessageEntity(type="text_link", offset=0, length=3, url="https://vm.tiktok.com/H/")
    assert app.extract_links(msg("тут", entities=[entity])) == ["https://vm.tiktok.com/H/"]


@pytest.fixture
def server(tmp_path):
    (tmp_path / "v.mp4").write_bytes(b"\0" * 5000)

    class Handler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    srv = http.server.ThreadingHTTPServer(
        ("127.0.0.1", 0), functools.partial(Handler, directory=str(tmp_path)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_port}/v.mp4"
    srv.shutdown()


def test_download(server, tmp_path_factory):
    video = app.download(server, str(tmp_path_factory.mktemp("out")))
    assert video.path.stat().st_size == 5000


def test_download_too_large(server, tmp_path_factory, monkeypatch):
    monkeypatch.setattr(app, "MAX_BYTES", 1000)
    with pytest.raises(app.TooLarge):
        app.download(server, str(tmp_path_factory.mktemp("out")))


@pytest.fixture(scope="module")
def dispatcher():
    dp = Dispatcher()
    dp.include_router(app.router)
    return dp


def feed(dp, monkeypatch, message, field, fake_download):
    monkeypatch.setattr(app, "download", fake_download)
    session = AsyncMock()
    asyncio.run(dp.feed_update(Bot("1:x", session=session), Update(update_id=1, **{field: message})))
    return [type(c.args[1]) for c in session.call_args_list]


def ok(url, folder):
    path = app.Path(folder) / "v.mp4"
    path.write_bytes(b"x")
    return app.Video(path, 1, 2, 3)


def fail(url, folder):
    raise RuntimeError("private")


@pytest.mark.parametrize("kind,field", [
    ("private", "message"), ("supergroup", "message"), ("channel", "channel_post")])
def test_sends_video(dispatcher, monkeypatch, kind, field):
    sent = feed(dispatcher, monkeypatch, msg("https://vm.tiktok.com/A/", kind), field, ok)
    assert sent == [SendChatAction, SendVideo]


def test_error_reported_in_group_but_not_channel(dispatcher, monkeypatch):
    link = "https://vm.tiktok.com/A/"
    assert feed(dispatcher, monkeypatch, msg(link, "group"), "message", fail)[-1] is SendMessage
    assert feed(dispatcher, monkeypatch, msg(link, "channel"), "channel_post", fail) == [SendChatAction]


def test_ignores_other_messages(dispatcher, monkeypatch):
    assert feed(dispatcher, monkeypatch, msg("привет", "group"), "message", ok) == []
