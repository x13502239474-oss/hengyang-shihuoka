/**
 * Google AI Studio (Gemini TTS) 离线语音包一次性生成脚本
 * 用法（仅在本地运行，API Key 绝不写入前端代码）：
 *   $env:GEMINI_API_KEY="你的AIStudioKey"
 *   node scripts/generate-gemini-voices.mjs
 *
 * 生成的音频将保存在 public/voices/，打包后自动随 PWA 离线缓存：
 * 0 延迟、100% 国内直连、完全断网可用！
 */
import fs from 'node:fs';
import path from 'node:path';

const API_KEY = process.env.GEMINI_API_KEY;
if (!API_KEY) {
  console.error('请先设置环境变量 GEMINI_API_KEY，例如：$env:GEMINI_API_KEY="AIza..."');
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

async function generateOne(key, text) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${API_KEY}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: `请用清晰、干脆、有湖南衡阳棋牌桌气势的中文播报这句牌语（不要多余解释，只读词本身）：${text}`,
            },
          ],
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
    throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  const inline = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!inline?.data) {
    throw new Error(`未返回音频数据: ${key}`);
  }

  const outPath = path.join(OUT_DIR, `${key}.mp3`);
  fs.writeFileSync(outPath, Buffer.from(inline.data, 'base64'));
  console.log(`✓ 已生成 ${outPath}`);
}

for (const [key, text] of CLIPS) {
  await generateOne(key, text);
}
console.log('全部 28 条牌桌语音已生成完毕，执行 npm run build 即可打包进 PWA 离线缓存！');
