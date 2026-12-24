"""Поиск ссылок в тексте и скачивание медиа. Про Telegram этот модуль не знает."""

import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path

import yt_dlp

log = logging.getLogger("tiktok-bot")

# Обычный Bot API принимает от бота файлы до 50 МБ; берём с запасом.
MAX_BYTES = 49 * 1024 * 1024
MAX_LINKS_PER_MESSAGE = 5
GALLERY_TIMEOUT = 90

LINK = re.compile(
    r"""(?<![\w.@/-])(?:https?://)?(?P<url>
        (?:vm|vt)\.tiktok\.com/\w+
      | (?:www\.|m\.)?tiktok\.com/(?:t/\w+|@[\w.-]*/(?:video|photo)/\d+)
      | (?:www\.)?instagram\.com/(?:share/(?:(?:p|tv|reels?)/)?|(?:[\w.]+/)?(?:p|tv|reels?)/)[\w-]+
      | (?:www\.|m\.)?youtube\.com/shorts/[\w-]{11}
      | (?:www\.|mobile\.)?(?:twitter|x)\.com/\w+/status/\d+
    )(?P<rest>[^\s<>"']*)
    # Необязательное уточнение в конце строки: номер фото или «mp3».
    (?:[ \t]+(?:(?P<number>\d{1,2})|(?P<audio>mp3|музыка|музика|звук|аудио))[ \t]*$)?""",
    re.IGNORECASE | re.MULTILINE | re.VERBOSE,
)
# Страницы, где обычно фото: для них сразу запускаем gallery-dl.
PHOTO_FIRST = re.compile(r"/photo/|instagram\.com/(?:share/|(?:[\w.]+/)?p/)", re.IGNORECASE)
ALLOWED_EXTRACTORS = ["tiktok", "vm.tiktok", "instagram", "youtube", "twitter"]

KINDS = {
    ".mp4": "video", ".mov": "video", ".webm": "video", ".mkv": "video",
    ".jpg": "photo", ".jpeg": "photo", ".png": "photo", ".webp": "photo", ".heic": "photo",
    ".mp3": "audio", ".m4a": "audio", ".aac": "audio",
}


class MediaError(Exception):
    """Ошибка, текст которой можно показать пользователю."""


@dataclass(frozen=True)
class Request:
    url: str
    number: int | None = None  # какое фото или видео прислать из поста
    audio: bool = False  # прислать только звук


@dataclass
class Item:
    kind: str  # photo, video, animation или audio
    path: Path | None = None
    file_id: str | None = None
    width: int | None = None
    height: int | None = None
    duration: int | None = None

    @property
    def size(self) -> int:
        return self.path.stat().st_size if self.path else 0


def find_requests(text: str, hidden_urls: list[str] = ()) -> list[Request]:
    found = []
    for source in (text, *hidden_urls):
        for match in LINK.finditer(source):
            number = match["number"]
            if not number and "instagram.com" in match["url"].lower():
                # Instagram пишет в ссылку номер открытого слайда. Первый
                # открыт по умолчанию, поэтому это не выбор пользователя.
                slide = re.search(r"[?&]img_index=(\d+)", match["rest"])
                number = slide[1] if slide and slide[1] != "1" else None
            found.append(Request(
                "https://" + match["url"],
                int(number) if number else None,
                bool(match["audio"]),
            ))
    return list(dict.fromkeys(found))[:MAX_LINKS_PER_MESSAGE]


def fetch(request: Request, folder: Path) -> list[Item]:
    """Скачивает медиа в folder. Блокирующая: вызывать в отдельном потоке."""
    sources = [_run_ytdlp, _run_gallery]
    if "youtube.com" in request.url.lower():
        sources = [_run_ytdlp]
    elif PHOTO_FIRST.search(request.url):
        sources.reverse()

    too_large = False
    for source in sources:
        target = folder / source.__name__
        target.mkdir()
        try:
            source(request.url, target)
        except Exception as error:
            log.info("%s: %s: %s", source.__name__, request.url, error)
        files = [f for f in sorted(target.iterdir()) if f.suffix.lower() in KINDS]
        allowed = [f for f in files if 0 < f.stat().st_size <= MAX_BYTES]
        too_large = too_large or len(allowed) < len(files) or (target / "too_large").exists()
        if allowed:
            return _select(request, [_describe(f) for f in allowed])
    if too_large:
        raise MediaError("Файл больше 50 МБ, Telegram не даёт боту его отправить.")
    raise MediaError("Не получилось скачать. Возможно, пост закрыт, удалён или требует входа в аккаунт.")


def _select(request: Request, items: list[Item]) -> list[Item]:
    visual = [i for i in items if i.kind != "audio"]
    audio = [i for i in items if i.kind == "audio"]
    if request.audio:
        if audio:
            return audio[:1]
        for item in visual:
            if item.kind == "video":
                return [_extract_audio(item)]
        raise MediaError("В этом посте нет звука.")
    if request.number is not None:
        if not 1 <= request.number <= len(visual):
            raise MediaError(f"В посте нет файла № {request.number}, всего их {len(visual)}.")
        return [visual[request.number - 1]]
    return visual + audio


def _run_ytdlp(url: str, folder: Path) -> None:
    # Готовый файл со звуком качается быстрее, чем отдельные дорожки. Но у
    # YouTube такие файлы только в 360p, поэтому там дорожки склеиваем.
    single = f"b[filesize<?{MAX_BYTES}]"
    merged = "bv*[filesize<?40M]+ba[filesize<?8M]"
    options = {
        "outtmpl": f"{folder}/%(playlist_index|1)03d.%(ext)s",
        "format": f"{merged}/{single}/b" if "youtube.com" in url.lower() else f"{single}/{merged}/b/bv",
        # H.264 играет в Telegram на любых устройствах, H.265 и VP9 — нет.
        "format_sort": ["vcodec:h264", "res:1080", "acodec:aac"],
        "merge_output_format": "mp4",
        "allowed_extractors": ALLOWED_EXTRACTORS,
        "playlist_items": "1-10",
        "max_filesize": MAX_BYTES,
        "concurrent_fragment_downloads": 4,
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "socket_timeout": 15,
        "retries": 2,
        "logger": log,
    }
    with tempfile.TemporaryDirectory() as private:
        if cookies := _copy_cookies(private):
            options["cookiefile"] = cookies
        with yt_dlp.YoutubeDL(options) as ydl:
            ydl.extract_info(url, download=True)
    if not any(folder.iterdir()):
        # Файл больше max_filesize yt-dlp пропускает без ошибки.
        (folder / "too_large").touch()


def _run_gallery(url: str, folder: Path) -> None:
    with tempfile.TemporaryDirectory() as private:
        command = [
            "gallery-dl", "--config-ignore", "--quiet", "--no-mtime",
            "--retries", "1", "--http-timeout", "15",
            "--directory", str(folder), "--filename", "{num:>03}.{extension}",
        ]
        if cookies := _copy_cookies(private):
            command += ["--cookies", cookies]
        done = subprocess.run([*command, url], capture_output=True, text=True, timeout=GALLERY_TIMEOUT)
    if done.returncode:
        log.info("gallery-dl %s: код %s %s", url, done.returncode, done.stderr.strip()[-500:])


def _copy_cookies(folder: str) -> str | None:
    """Обе программы могут переписать файл cookies, поэтому даём им копию."""
    source = os.environ.get("COOKIES_FILE")
    return shutil.copy(source, folder) if source else None


def _describe(path: Path) -> Item:
    kind = KINDS[path.suffix.lower()]
    if kind == "photo" and path.suffix.lower() in (".webp", ".heic"):
        path = _ffmpeg(path, path.with_suffix(".conv.jpg"), "-frames:v", "1") or path
    if kind != "video":
        return Item(kind, path)
    # Без размеров Telegram может показать вертикальное видео квадратным.
    try:
        probe = subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "v:0", "-of", "json",
             "-show_entries", "stream=width,height:format=duration", str(path)],
            capture_output=True, text=True, timeout=15, check=True)
        data = json.loads(probe.stdout)
        stream = data["streams"][0]
        return Item(kind, path, width=stream["width"], height=stream["height"],
                    duration=round(float(data["format"]["duration"])))
    except Exception as error:
        log.warning("ffprobe %s: %s", path.name, error)
        return Item(kind, path)


def _extract_audio(item: Item) -> Item:
    path = _ffmpeg(item.path, item.path.with_suffix(".mp3"), "-vn", "-q:a", "2")
    if not path:
        raise MediaError("В этом видео нет звука.")
    return Item("audio", path, duration=item.duration)


def _ffmpeg(source: Path, target: Path, *options: str) -> Path | None:
    done = subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(source), *options, str(target)],
        capture_output=True, text=True, timeout=60)
    if done.returncode or not target.exists():
        log.info("ffmpeg %s: %s", source.name, done.stderr.strip()[-300:])
        return None
    return target
