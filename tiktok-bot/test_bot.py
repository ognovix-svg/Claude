import asyncio
import functools
import http.server
import subprocess
import threading
from datetime import datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
import yt_dlp
from aiogram import Bot, Dispatcher
from aiogram.methods import (SendAnimation, SendAudio, SendChatAction, SendMediaGroup,
                             SendMessage, SendPhoto, SendVideo)
from aiogram.types import (Animation, Audio, Chat, Message, MessageEntity, PhotoSize, Update, Video)

import bot as app
import media
from media import Item, MediaError, Request

TT = "https://vm.tiktok.com/A"


@pytest.mark.parametrize("text,expected", [
    ("https://vm.tiktok.com/ZMabc/", [Request("https://vm.tiktok.com/ZMabc")]),
    ("смотри vt.tiktok.com/ZS1/, класс", [Request("https://vt.tiktok.com/ZS1")]),
    ("(https://www.tiktok.com/@a.b/video/12?x=1)", [Request("https://www.tiktok.com/@a.b/video/12")]),
    ("https://www.tiktok.com/t/ZT1/", [Request("https://www.tiktok.com/t/ZT1")]),
    ("https://www.tiktok.com/@a/photo/12?x=1 3", [Request("https://www.tiktok.com/@a/photo/12", 3)]),
    (f"{TT}/ mp3", [Request(TT, audio=True)]),
    (f"{TT}/ музика\nпривет", [Request(TT, audio=True)]),
    (f"{TT}/ 3 дня назад", [Request(TT)]),
    (f"{TT} {TT}/", [Request(TT)]),
    ("https://www.instagram.com/reel/C-_1/?igsh=x==", [Request("https://www.instagram.com/reel/C-_1")]),
    ("https://instagram.com/user.a/p/C1/?img_index=4", [Request("https://instagram.com/user.a/p/C1", 4)]),
    ("https://instagram.com/p/C1/?img_index=1", [Request("https://instagram.com/p/C1")]),
    ("https://www.instagram.com/share/reel/Ab1/", [Request("https://www.instagram.com/share/reel/Ab1")]),
    ("https://youtube.com/shorts/abcdefghi-k?si=z", [Request("https://youtube.com/shorts/abcdefghi-k")]),
    ("https://x.com/u/status/77?s=20", [Request("https://x.com/u/status/77")]),
    ("https://twitter.com/u/status/77/photo/1", [Request("https://twitter.com/u/status/77")]),
    ("https://www.tiktok.com/@user https://x.com/user https://instagram.com/user", []),
    ("https://youtube.com/watch?v=abcdefghijk", []),
    ("https://eviltiktok.com/t/x https://vm.tiktok.com.evil.io/x https://netflix.com/u/status/1", []),
    ("https://evil.io/vm.tiktok.com/x", []),
    ("просто текст", []),
])
def test_find_requests(text, expected):
    assert media.find_requests(text) == expected


def test_hidden_link():
    entity = MessageEntity(type="text_link", offset=0, length=3, url=TT)
    assert app.find_requests(msg("тут", entities=[entity])) == [Request(TT)]


def pick(formats, url):
    """Какой формат выберет yt-dlp с нашими настройками."""
    captured = {}

    class Spy(yt_dlp.YoutubeDL):
        def extract_info(self, *args, **kwargs):
            info = {"id": "1", "title": "t", "extractor": "x", "formats": formats}
            captured.update(self.process_ie_result(info, download=False))

    real, yt_dlp.YoutubeDL = yt_dlp.YoutubeDL, Spy
    try:
        media._run_ytdlp(url, media.Path(media.tempfile.mkdtemp()))
    finally:
        yt_dlp.YoutubeDL = real
    return captured["format_id"]


def fmt(name, vcodec, acodec="aac", size=9, height=1024, preference=None):
    return {"format_id": name, "url": "http://x/" + name, "ext": "mp4", "vcodec": vcodec, "acodec": acodec,
            "filesize": size, "height": height, "width": height * 9 // 16, "preference": preference}


def test_format_choice():
    big = 99 * 2**20
    youtube, twitter = "https://youtube.com/shorts/a", "https://x.com/u/status/1"
    assert pick([fmt("wm", "h264", preference=-2), fmt("h265", "h265", height=1920), fmt("h264", "h264")], TT) == "h264"
    assert pick([fmt("big", "h264", size=big), fmt("small", "h265")], TT) == "small"
    tracks = [fmt("360", "h264", height=640), fmt("vp9", "vp9", "none", height=3840),
              fmt("v", "h264", "none", height=1920), fmt("a", "none")]
    assert pick(tracks, youtube) == "v+a"
    assert pick(tracks, twitter) == "360"
    assert pick([fmt("gif", "h264", "none")], twitter) == "gif"


def make(path, *options):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *options, str(path)], check=True)


@pytest.fixture(scope="session")
def files(tmp_path_factory):
    folder = tmp_path_factory.mktemp("files")
    video = ["-f", "lavfi", "-i", "color=red:s=90x160:d=2"]
    sound = ["-f", "lavfi", "-i", "sine=d=2"]
    make(folder / "v.mp4", *video, *sound, "-pix_fmt", "yuv420p")
    make(folder / "silent.mp4", *video, "-pix_fmt", "yuv420p")
    make(folder / "p.jpg", *video, "-frames:v", "1")
    make(folder / "p.webp", *video, "-frames:v", "1")
    make(folder / "s.mp3", *sound)
    return folder


@pytest.fixture(scope="session")
def server(files):
    class Handler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(files)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_port}/"
    srv.shutdown()


def test_ytdlp_downloads(server, tmp_path, monkeypatch):
    monkeypatch.setattr(media, "ALLOWED_EXTRACTORS", ["generic"])
    [item] = media.fetch(Request(server + "v.mp4"), tmp_path)
    assert (item.kind, item.width, item.height, item.duration) == ("video", 90, 160, 2)


def test_ytdlp_too_large(server, tmp_path, monkeypatch):
    monkeypatch.setattr(media, "ALLOWED_EXTRACTORS", ["generic"])
    monkeypatch.setattr(media, "MAX_BYTES", 1000)
    monkeypatch.setattr(media, "_run_gallery", lambda url, folder: None, raising=True)
    media._run_gallery.__name__ = "_run_gallery"
    with pytest.raises(MediaError, match="50 МБ"):
        media.fetch(Request(server + "v.mp4"), tmp_path)


def test_ytdlp_refuses_profiles():
    for url in ("https://www.tiktok.com/@user", "https://example.com/v.mp4"):
        with pytest.raises(yt_dlp.utils.DownloadError, match="No suitable extractor"):
            media._run_ytdlp(url, media.Path(media.tempfile.mkdtemp()))


def test_allowed_extractors_exist():
    with yt_dlp.YoutubeDL({"allowed_extractors": media.ALLOWED_EXTRACTORS, "quiet": True}) as ydl:
        assert {"TikTok", "TikTokVM", "Instagram", "Youtube", "Twitter"} <= set(ydl._ies)


def test_gallery_command_accepted(tmp_path, monkeypatch, caplog):
    """Настоящий gallery-dl принимает наши параметры и cookies (падает уже на самой ссылке)."""
    cookies = tmp_path / "c.txt"
    cookies.write_text("# Netscape HTTP Cookie File\n")
    monkeypatch.setenv("COOKIES_FILE", str(cookies))
    caplog.set_level("INFO")
    media._run_gallery("https://unsupported.invalid/x", tmp_path)
    assert "код 64" in caplog.text and "nsupported URL" in caplog.text


def fake_source(name, files, *names):
    def run(url, folder):
        if not names:
            raise RuntimeError("нет")
        for index, source in enumerate(names):
            media.shutil.copy(files / source, folder / f"{index:03}{media.Path(source).suffix}")
    run.__name__ = name
    return run


@pytest.fixture
def carousel(files, monkeypatch):
    monkeypatch.setattr(media, "_run_ytdlp", fake_source("_run_ytdlp", files))
    monkeypatch.setattr(media, "_run_gallery", fake_source("_run_gallery", files, "s.mp3", "p.jpg", "p.webp"))


def test_carousel_falls_back_to_gallery(carousel, tmp_path):
    items = media.fetch(Request(TT), tmp_path)
    assert [i.kind for i in items] == ["photo", "photo", "audio"]
    assert all(i.path.suffix == ".jpg" for i in items[:2])


def test_carousel_number_and_audio(carousel, tmp_path):
    for name in "abc":
        (tmp_path / name).mkdir()
    [second] = media.fetch(Request(TT, 2), tmp_path / "a")
    assert second.path.name.startswith("002")
    [audio] = media.fetch(Request(TT, audio=True), tmp_path / "b")
    assert audio.kind == "audio"
    with pytest.raises(MediaError, match="всего их 2"):
        media.fetch(Request(TT, 9), tmp_path / "c")


def test_audio_from_video(files, tmp_path, monkeypatch):
    for name in "ab":
        (tmp_path / name).mkdir()
    monkeypatch.setattr(media, "_run_ytdlp", fake_source("_run_ytdlp", files, "v.mp4"))
    [audio] = media.fetch(Request(TT, audio=True), tmp_path / "a")
    assert audio.path.suffix == ".mp3" and audio.path.stat().st_size > 1000
    monkeypatch.setattr(media, "_run_ytdlp", fake_source("_run_ytdlp", files, "silent.mp4"))
    with pytest.raises(MediaError, match="нет звука"):
        media.fetch(Request(TT, audio=True), tmp_path / "b")


def test_albums_split_by_count_and_size(monkeypatch):
    assert [len(g) for g in app.albums([Item("photo", file_id="x")] * 21)] == [10, 10, 1]
    monkeypatch.setattr(media, "MAX_BYTES", 100)
    heavy = [SimpleNamespace(size=60), SimpleNamespace(size=30), SimpleNamespace(size=30)]
    assert [len(g) for g in app.albums(heavy)] == [2, 1]


def msg(text=None, chat_type="private", **kw):
    return Message(message_id=1, date=datetime.now(), chat=Chat(id=5, type=chat_type), text=text, **kw)


ids = dict(file_id="FID", file_unique_id="u")
PHOTO = msg(photo=[PhotoSize(**ids, width=1, height=1)])
REPLIES = {
    SendVideo: msg(video=Video(**ids, width=1, height=2, duration=3)),
    SendPhoto: PHOTO,
    SendAudio: msg(audio=Audio(**ids, duration=3)),
    SendAnimation: msg(animation=Animation(**ids, width=1, height=2, duration=3)),
}


@pytest.fixture(scope="module")
def dispatcher():
    dp = Dispatcher()
    dp.include_router(app.router)
    return dp


@pytest.fixture
def feed(dispatcher, monkeypatch):
    app.cache.clear()

    def run(message, kinds, replies=REPLIES):
        def fetch(request, folder):
            if kinds is None:
                raise MediaError("закрыто")
            (folder / "f").write_bytes(b"x")
            return [Item(kind, folder / "f") for kind in kinds]

        async def answer(bot, method, timeout=None):
            if isinstance(method, SendMediaGroup):
                return [PHOTO] * len(method.media)
            return replies.get(type(method))

        monkeypatch.setattr(media, "fetch", fetch)
        session = AsyncMock(side_effect=answer)
        field = "channel_post" if message.chat.type == "channel" else "message"
        asyncio.run(dispatcher.feed_update(Bot("1:x", session=session), Update(update_id=1, **{field: message})))
        return [c.args[1] for c in session.call_args_list]
    return run


def types(calls):
    return [type(c) for c in calls]


@pytest.mark.parametrize("chat", ["private", "supergroup", "channel"])
def test_video_then_cache(feed, chat):
    assert types(feed(msg(TT, chat), ["video"])) == [SendChatAction, SendVideo]
    [again] = feed(msg(TT, chat), None)
    assert isinstance(again, SendVideo) and again.video == "FID"


def test_silent_video_cached_as_animation(feed):
    feed(msg(TT), ["video"], {SendVideo: REPLIES[SendAnimation]})
    [again] = feed(msg(TT), None)
    assert isinstance(again, SendAnimation)


def test_carousel_sent_as_albums(feed):
    calls = feed(msg(TT), ["photo"] * 12 + ["audio"])
    assert types(calls) == [SendChatAction, SendMediaGroup, SendMediaGroup, SendAudio]
    assert [len(c.media) for c in calls[1:3]] == [10, 2]
    assert types(feed(msg(TT), None)) == [SendMediaGroup, SendMediaGroup, SendAudio]


def test_error_reported_in_group_but_not_channel(feed):
    assert feed(msg(TT, "group"), None)[-1].text == "закрыто"
    assert types(feed(msg(TT, "channel"), None)) == [SendChatAction]


def test_ignores_other_messages(feed):
    assert feed(msg("привет", "group"), ["video"]) == []


def test_start(feed):
    [help_message] = feed(msg("/start"), None)
    assert isinstance(help_message, SendMessage)
