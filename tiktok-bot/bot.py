"""Telegram-бот: видит ссылку и присылает видео, фото или музыку в тот же чат."""

import asyncio
import logging
import os
import tempfile
import time
from collections import OrderedDict
from pathlib import Path

from aiogram import Bot, Dispatcher, F, Router
from aiogram.enums import ChatAction, ChatType
from aiogram.filters import CommandStart
from aiogram.types import FSInputFile, InputMediaPhoto, InputMediaVideo, Message

import media
from media import Item, MediaError, Request

log = logging.getLogger("tiktok-bot")

MAX_PARALLEL_DOWNLOADS = 5
ALBUM_SIZE = 10  # больше Telegram не принимает
CACHE_SIZE = 5000

HELP = """Пришлите ссылку, и я отправлю медиа сюда:
• TikTok: видео и фото-карусели
• Instagram: Reels и посты
• YouTube Shorts
• Twitter (X)

После ссылки можно добавить:
• номер, чтобы получить одно фото из карусели: ссылка 3
• mp3, чтобы получить только звук: ссылка mp3"""

router = Router()
slots = asyncio.Semaphore(MAX_PARALLEL_DOWNLOADS)
# Telegram хранит отправленные файлы, поэтому повторную ссылку шлём мгновенно.
cache: OrderedDict[Request, list[Item]] = OrderedDict()


def find_requests(message: Message) -> list[Request]:
    entities = message.entities or message.caption_entities or []
    return media.find_requests(
        message.text or message.caption or "", [e.url for e in entities if e.url])


@router.message(CommandStart())
async def start(message: Message) -> None:
    await message.answer(HELP)


@router.message(F.func(find_requests).as_("requests"))
@router.channel_post(F.func(find_requests).as_("requests"))
async def handle(message: Message, bot: Bot, requests: list[Request]) -> None:
    for request in requests:
        try:
            await process(message, bot, request)
        except MediaError as error:
            await report(message, str(error))
        except Exception:
            log.exception("Не удалось обработать %s", request.url)
            await report(message, "Что-то пошло не так, попробуйте позже.")


async def process(message: Message, bot: Bot, request: Request) -> None:
    started = time.monotonic()
    if cached := cache.get(request):
        cache.move_to_end(request)
        try:
            await send(message, cached)
            log.info("%s: из кэша за %.1f с", request.url, time.monotonic() - started)
            return
        except Exception:
            log.exception("Кэш не сработал, скачиваю заново: %s", request.url)
            cache.pop(request, None)

    async with slots:
        await bot.send_chat_action(message.chat.id, ChatAction.UPLOAD_VIDEO)
        with tempfile.TemporaryDirectory() as folder:
            items = await asyncio.to_thread(media.fetch, request, Path(folder))
            downloaded = time.monotonic()
            sent = await send(message, items)
    log.info("%s: скачано за %.1f с, отправлено за %.1f с",
             request.url, downloaded - started, time.monotonic() - downloaded)

    uploaded = [item for m in sent if (item := uploaded_item(m))]
    if len(uploaded) == len(items):
        cache[request] = uploaded
        if len(cache) > CACHE_SIZE:
            cache.popitem(last=False)


async def send(message: Message, items: list[Item]) -> list[Message]:
    sent = []
    for group in albums([i for i in items if i.kind != "audio"]):
        if len(group) == 1:
            sent.append(await send_one(message, group[0]))
        else:
            sent += await message.reply_media_group([album_part(i) for i in group])
    for item in items:
        if item.kind == "audio":
            sent.append(await send_one(message, item))
    return sent


def albums(items: list[Item]) -> list[list[Item]]:
    """Делит файлы на альбомы: до 10 штук и до 50 МБ в одном запросе."""
    groups: list[list[Item]] = []
    for item in items:
        last = groups[-1] if groups else None
        if last and len(last) < ALBUM_SIZE and sum(i.size for i in last) + item.size <= media.MAX_BYTES:
            last.append(item)
        else:
            groups.append([item])
    return groups


def source(item: Item) -> str | FSInputFile:
    return item.file_id or FSInputFile(item.path)


def video_options(item: Item) -> dict:
    return dict(width=item.width, height=item.height, duration=item.duration, supports_streaming=True)


def album_part(item: Item) -> InputMediaPhoto | InputMediaVideo:
    if item.kind == "photo":
        return InputMediaPhoto(media=source(item))
    return InputMediaVideo(media=source(item), **video_options(item))


async def send_one(message: Message, item: Item) -> Message:
    if item.kind == "photo":
        return await message.reply_photo(source(item))
    if item.kind == "audio":
        return await message.reply_audio(source(item), duration=item.duration)
    if item.kind == "animation":
        return await message.reply_animation(source(item))
    return await message.reply_video(source(item), **video_options(item))


def uploaded_item(message: Message) -> Item | None:
    # Видео без звука Telegram превращает в animation (GIF).
    if message.animation:
        return Item("animation", file_id=message.animation.file_id)
    if message.video:
        video = message.video
        return Item("video", file_id=video.file_id, width=video.width,
                    height=video.height, duration=video.duration)
    if message.photo:
        return Item("photo", file_id=message.photo[-1].file_id)
    if message.audio:
        return Item("audio", file_id=message.audio.file_id, duration=message.audio.duration)
    return None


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
