import os
import certifi

os.environ['SSL_CERT_FILE'] = certifi.where()

import asyncio
import discord
from discord.ext import commands
import yt_dlp

intents = discord.Intents.default()
intents.message_content = True
bot = commands.Bot(command_prefix="!", intents=intents)

# Tải file âm thanh về máy thay vì stream trực tiếp để tránh lỗi FFmpeg 3436169992
YDL_OPTIONS = {
    'format': 'bestaudio/best',
    'noplaylist': True,
    'default_search': 'auto',
    'outtmpl': 'song_%(id)s.%(ext)s',
    'quiet': True
}

@bot.event
async def on_ready():
    print(f'Bot đã sẵn sàng hoạt động với tên: {bot.user}')

@bot.command()
async def test(ctx):
    if not ctx.author.voice:
        return await ctx.send("Vào kênh thoại trước!")
    if not ctx.voice_client:
        await ctx.author.voice.channel.connect()

    source = discord.FFmpegPCMAudio("sine=frequency=440:duration=3", before_options="-f lavfi")
    ctx.voice_client.play(source)
    await ctx.send("Đang phát tiếng bíp test (3 giây)...")

@bot.command()
async def play(ctx, *, search: str):
    if not ctx.author.voice:
        return await ctx.send("Bạn cần vào một kênh thoại trước!")

    voice_channel = ctx.author.voice.channel
    if not ctx.voice_client:
        await voice_channel.connect()
    elif ctx.voice_client.channel != voice_channel:
        await ctx.voice_client.move_to(voice_channel)

    if ctx.voice_client.is_playing():
        ctx.voice_client.stop()

    msg = await ctx.send(f"Đang tải nhạc: `{search}`...")

    loop = asyncio.get_event_loop()
    def download_audio():
        with yt_dlp.YoutubeDL(YDL_OPTIONS) as ydl:
            info = ydl.extract_info(search, download=True)
            if 'entries' in info:
                info = info['entries'][0]
            return ydl.prepare_filename(info), info.get('title', 'Bài hát không rõ tên')

    filename, title = await loop.run_in_executor(None, download_audio)

    # Tự động xóa file tạm sau khi phát xong bài
    def cleanup(error):
        if error:
            print(f"Lỗi khi phát: {error}")
        if os.path.exists(filename):
            try:
                os.remove(filename)
            except Exception:
                pass

    source = discord.FFmpegPCMAudio(filename)
    ctx.voice_client.play(source, after=cleanup)
    await msg.edit(content=f"Đang phát: **{title}**")

@bot.command()
async def stop(ctx):
    if ctx.voice_client:
        await ctx.voice_client.disconnect()
        await ctx.send("Đã dừng phát nhạc và rời kênh thoại.")

bot.run(os.getenv("DISCORD_TOKEN"))