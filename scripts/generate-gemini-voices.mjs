/**
 * Google AI Studio (Gemini TTS) 离线语音包一次性生成脚本
 * 用法（先 cd 到项目目录，API Key 绝不写入前端代码）：
 *   cd C:\Users\1\.gemini\antigravity\scratch\hengyang-shihuoka
 *   $env:GEMINI_API_KEY="AIza你的真实Key"
 *   node scripts/generate-gemini-voices.mjs
 *
 * 自动将 Gemini TTS 返回的 24kHz PCM 封装为浏览器全平台通用的标准 WAV 文件，
 * 存放在 public/voices/，执行 npm run build 即可自动随 PWA 离线缓存。
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';

let API_KEY = (process.env.GEMINI_API_KEY || '').trim();
if (!API_KEY || API_KEY === '你的AIStudioKey') {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  API_KEY = (await rl.question('请直接粘贴你的 Google AI Studio Key（AIzaSy 开头）并按回车：')).trim();
  rl.close();
}

if (!API_KEY || API_KEY === '你的AIStudioKey') {
  console.error('未输入有效 Key，已取消。');
  process.exit(1);
}

const MODEL = 'gemini-2.5-flash-preview-tts';
const OUT_DIR = path.resolve(process.cwd(), 'public/voices');
fs.mkdirSync(OUT_DIR, { recursive: true });

const CLIPS = [
  ['s1', '小一'], ['s2', '小二'], ['s3', '小三'], ['s4', '小四'], ['s5', '小五'],
  ['s6', '小六'], ['s7', '小七'], ['s8', '小八'], ['s9', '小九'], ['s10', '小十'],
  ['b1', '大一'], ['b2', '大二'], ['b3', '大三'], ['b4', '大四'], ['b5', '大五'],
  ['b6', '大六'], ['b7', '大七'], ['b8', '大八'], ['b9', '大九'], ['b10', '大十'],
  ['act_peng', '碰！'],
  ['act_qia', '恰！'],
  ['act_xiao', '笑！'],
  ['act_pao', '跑！'],
  ['act_qing', '倾！'],
  ['act_hu', '胡啦！'],
  ['act_zi_mo', '自摸！'],
  ['act_tian_hu', '天胡！'],
];

/** 将 16-bit 单声道 PCM 封装为标准 WAV */
function pcmToWav(pcmBuffer, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

async function requestAudio(promptText) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${API_KEY}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ text: promptText }],
        },
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' },
          },
        },
      },
    }),
  });

  if (!res.ok) {
    return { ok: false, status: res.status, error: await res.text() };
  }
  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts ?? [];
  const audioPart = parts.find((p) => p?.inlineData?.data);
  if (audioPart?.inlineData?.data) {
    return { ok: true, inline: audioPart.inlineData };
  }
  return {
    ok: false,
    status: 200,
    error: `finishReason=${data?.candidates?.[0]?.finishReason ?? 'UNKNOWN'}`,
  };
}

async function generateOne(key, text) {
  const outPath = path.join(OUT_DIR, `${key}.wav`);
  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 1000) {
    console.log(`- 跳过已存在 ${key}.wav`);
    return;
  }

  // 多套中性话术兜底，避免如“小三”“跑”“倾”等短词偶发触发 OTHER
  const prompts = [
    `Say aloud in clear Mandarin Chinese: ${text}`,
    `Read this traditional Chinese number tile name aloud: ${text}`,
    `Pronounce only the Chinese words: ${text}`,
    `Speak: ${text}`,
  ];

  for (let attempt = 0; attempt < 6; attempt++) {
    const prompt = prompts[attempt % prompts.length];
    const result = await requestAudio(prompt);
    if (result.ok) {
      const rawBuf = Buffer.from(result.inline.data, 'base64');
      const mime = String(result.inline.mimeType || '').toLowerCase();
      const finalBuf = mime.includes('wav') ? rawBuf : pcmToWav(rawBuf, 24000, 1, 16);
      fs.writeFileSync(outPath, finalBuf);
      console.log(`✓ 已生成 public/voices/${key}.wav (${(finalBuf.length / 1024).toFixed(1)} KB)`);
      return true;
    }
    if (result.status === 429) {
      console.warn(`  ⏳ ${key} 触发免费版每分钟 3 次限流，等待 62 秒后自动继续...`);
      await new Promise((r) => setTimeout(r, 62000));
    } else {
      console.warn(`  ! ${key} 第 ${attempt + 1} 次未返回音频 (${result.error})，等待 21 秒后换话术重试...`);
      await new Promise((r) => setTimeout(r, 21000));
    }
  }

  console.warn(`⚠ ${key} (${text}) 多次尝试后跳过（游戏运行时会自动用本地语音无缝兜底）`);
  return false;
}

for (const [key, text] of CLIPS) {
  const generated = await generateOne(key, text);
  // 严格遵守 Google 免费版 3 RPM 限制：每次实际请求后间隔 21 秒
  if (generated) {
    await new Promise((r) => setTimeout(r, 21000));
  }
}
console.log('\nGemini TTS 语音包生成流程完成！');
console.log('接下来告诉我「生成好了」，我帮你重新打包并发布到双节点。');
