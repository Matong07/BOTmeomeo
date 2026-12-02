import 'dotenv/config';
import { Client, GatewayIntentBits } from 'discord.js';
import {
    joinVoiceChannel,
    createAudioPlayer,
    createAudioResource,
    VoiceConnectionStatus,
    entersState,
    StreamType
} from '@discordjs/voice';
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ytDlpPath = path.join(__dirname, 'yt-dlp.exe');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildVoiceStates
    ]
});

const player = createAudioPlayer();

player.on('error', error => {
    console.error('Lỗi AudioPlayer:', error.message);
});

client.once('clientReady', () => {
    console.log(`Bot đã sẵn sàng hoạt động: ${client.user.tag}`);
});

// Hàm lấy tên bài hát và stream âm thanh qua yt-dlp + ffmpeg
function createYtDlpStream(query) {
    return new Promise((resolve, reject) => {
        const isUrl = query.startsWith('http://') || query.startsWith('https://');
        const target = isUrl ? query : `ytsearch1:${query}`;

        // Lấy tiêu đề bài hát trước
        const titleProc = spawn(ytDlpPath, ['--get-title', '--no-playlist', target]);
        let title = '';
        titleProc.stdout.on('data', data => title += data.toString());

        titleProc.on('close', (code) => {
            if (code !== 0 || !title.trim()) {
                return reject(new Error('Không tìm thấy video hoặc bị YouTube chặn.'));
            }

            // Stream audio từ yt-dlp sang ffmpeg để xuất ra chuẩn PCM cho Discord
            const ytdlp = spawn(ytDlpPath, [
                '-f', 'bestaudio/best',
                '--no-playlist',
                '-o', '-',
                target
            ]);

            const ffmpeg = spawn('ffmpeg', [
                '-i', 'pipe:0',
                '-analyzeduration', '0',
                '-loglevel', '0',
                '-f', 's16le',
                '-ar', '48000',
                '-ac', '2',
                'pipe:1'
            ]);

            ytdlp.stdout.pipe(ffmpeg.stdin);

            ytdlp.stderr.on('data', () => {}); // Bỏ qua log tiến trình tải
            ffmpeg.stdin.on('error', () => {});

            const resource = createAudioResource(ffmpeg.stdout, {
                inputType: StreamType.Raw
            });

            resolve({ resource, title: title.trim() });
        });
    });
}

client.on('messageCreate', async (message) => {
    if (message.author.bot || !message.content.startsWith('!')) return;

    const args = message.content.slice(1).trim().split(/ +/);
    const command = args.shift().toLowerCase();

    if (command === 'play') {
        const query = args.join(' ');
        if (!query) return message.reply('Nhập tên bài hát hoặc dán link YouTube!');

        const voiceChannel = message.member?.voice?.channel;
        if (!voiceChannel) return message.reply('Bạn cần vào kênh thoại trước!');

        const connection = joinVoiceChannel({
            channelId: voiceChannel.id,
            guildId: message.guild.id,
            adapterCreator: message.guild.voiceAdapterCreator,
            selfDeaf: false
        });

        try {
            await entersState(connection, VoiceConnectionStatus.Ready, 15_000);
        } catch (error) {
            connection.destroy();
            return message.reply('Không thể kết nối vào kênh thoại.');
        }

        const msg = await message.reply(`Đang tải luồng nhạc: \`${query}\`...`);

        try {
            const { resource, title } = await createYtDlpStream(query);
            connection.subscribe(player);
            player.play(resource);
            await msg.edit(`Đang phát: **${title}**`);
        } catch (err) {
            console.error(err);
            await msg.edit(`Lỗi: ${err.message}`);
        }
    }

    if (command === 'stop') {
        player.stop();
        const connection = joinVoiceChannel({
            channelId: message.member.voice.channel.id,
            guildId: message.guild.id,
            adapterCreator: message.guild.voiceAdapterCreator
        });
        connection.destroy();
        message.reply('Đã dừng phát nhạc và rời phòng.');
    }
});

client.login(process.env.DISCORD_TOKEN);