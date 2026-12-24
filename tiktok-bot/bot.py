"""Telegram-бот: видит ссылку на TikTok и присылает видео в тот же чат."""

import asyncio
import logging
import os
import re
import tempfile
from dataclasses import dataclass
from pathlib import Path

import yt_dlp
from aiogram import Bot, Dispatcher, F, Router
from aiogram.enums import ChatAction, ChatType
from aiogram.filters import CommandStart
from aiogram.types import FSInputFile, Message

log = logging.getLogger("tiktok-bot")

# Обычный Bot API принимает от бота файлы до 50 МБ; берём с запасом.
MAX_BYTES = 49 * 1024 * 1024
MAX_LINKS_PER_MESSAGE = 5
MAX_PARALLEL_DOWNLOADS = 3

TIKTOK_LINK = re.compile(
    r"(?<![\w.@/-])(?:https?://)?((?:www\.|m\.|vm\.|vt\.)?tiktok\.com/[^\s<>\"']+)",
    re.IGNORECASE,
)


class TooLarge(Exception):
    pass


@dataclass
class Video:
    path: Path
    width: int | None
    height: int | None
    duration: int | None


def extract_links(message: Message) -> list[str]:
    """Ссылки на TikTok из текста, подписи и скрытых гиперссылок, без повторов."""
    text = message.text or message.caption or ""
    entities = message.entities or message.caption_entities or []
    sources = [text, *(e.url for e in entities if e.url)]
    links = [
        "https://" + match.rstrip(".,;:!?)]}»")
        for source in sources
        for match in TIKTOK_LINK.findall(source)
    ]
    return list(dict.fromkeys(links))[:MAX_LINKS_PER_MESSAGE]


def download(url: str, folder: str) -> Video:
    """Скачивает видео в folder. Блокирующая: вызывать в отдельном потоке."""
    options = {
        "outtmpl": f"{folder}/%(id)s.%(ext)s",
        "format": f"b[filesize<?{MAX_BYTES}]/b",
        # H.264 играет в Telegram на любых устройствах, H.265 — нет.
        "format_sort": ["vcodec:h264"],
        "max_filesize": MAX_BYTES,
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "socket_timeout": 20,
        "retries": 3,
    }
    with yt_dlp.YoutubeDL(options) as ydl:
        info = ydl.extract_info(url, download=True)

    # Если файл больше max_filesize, yt-dlp молча его пропускает.
    files = [p for p in Path(folder).iterdir() if p.suffix != ".part"]
    if not files or files[0].stat().st_size > MAX_BYTES:
        raise TooLarge(url)
    duration = info.get("duration")
    return Video(
        path=files[0],
        width=info.get("width"),
        height=info.get("height"),
        duration=int(duration) if duration else None,
    )


router = Router()
slots = asyncio.Semaphore(MAX_PARALLEL_DOWNLOADS)


@router.message(CommandStart())
async def start(message: Message) -> None:
    await message.answer("Пришлите ссылку на TikTok, и я отправлю видео сюда.")


@router.message(F.func(extract_links).as_("links"))
@router.channel_post(F.func(extract_links).as_("links"))
async def send_videos(message: Message, bot: Bot, links: list[str]) -> None:
    for url in links:
        try:
            async with slots:
                await bot.send_chat_action(message.chat.id, ChatAction.UPLOAD_VIDEO)
                with tempfile.TemporaryDirectory() as folder:
                    video = await asyncio.to_thread(download, url, folder)
                    await message.reply_video(
                        FSInputFile(video.path),
                        width=video.width,
                        height=video.height,
                        duration=video.duration,
                        supports_streaming=True,
                    )
        except TooLarge:
            await report(message, "Видео больше 50 МБ, Telegram не даёт боту его отправить.")
        except Exception:
            log.exception("Не удалось отправить %s", url)
            await report(message, "Не получилось скачать. Возможно, видео закрыто, удалено или это фото.")


async def report(message: Message, text: str) -> None:
    """Сообщает об ошибке. В канале молчим: её увидели бы все подписчики."""
    if message.chat.type == ChatType.CHANNEL:
        log.warning("Канал %s: %s", message.chat.id, text)
        return
    try:
        await message.reply(text)
    except Exception:
        log.exception("Не удалось сообщить об ошибке")


async def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    token = os.environ.get("BOT_TOKEN")
    if not token:
        raise SystemExit("Задайте переменную BOT_TOKEN (токен от @BotFather).")
    dispatcher = Dispatcher()
    dispatcher.include_router(router)
    await dispatcher.start_polling(Bot(token))


if __name__ == "__main__":
    asyncio.run(main())
