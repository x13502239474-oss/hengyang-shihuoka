# 衡阳十胡卡 · 三人制单机跑胡子 PWA

一款面向手机竖屏优化的衡阳传统十胡卡三人制单机跑胡子游戏（React + TypeScript + Vite + IndexedDB + PWA）。

## 核心特性

- **严格三人制**：1 名真人玩家 + 2 名本地 AI（稳健型 · 岳麓 / 进攻型 · 衡山），无第四玩家占位。
- **标准 80 张衡阳字牌**：小字一～十（40 张）+ 大字壹～拾（40 张），红字为二/七/十、贰/柒/拾，每张实体牌唯一 `cardId`。
- **三人发牌规范**：庄家 21 张（第 21 张单独标记为示众牌）、闲家各 20 张、牌墩 19 张，支持随机种子复现。
- **完整规则引擎 (`src/rules/hengyang/`)**：独立实现碰、坎、笑、跑、倾、恰（含比牌/下火）、胡息、不连续囤数查表、点胡/红胡/黑胡/自摸/放炮/天胡/地胡/地到底/翻醒/随醒/海底胡、臭牌、过张子与可配置规则中心。
- **离线运行 & PWA**：纯前端架构，IndexedDB 持久化战绩、完整牌局回放与断线恢复，支持添加到主屏幕与完全断网游玩。

## 本地开发与测试

```bash
npm install
npm run typecheck
npm test
npm run dev
npm run build
```

## 部署至 Cloudflare Pages

- Build command: `npm run build`
- Build output directory: `dist`
- 已内置 `public/_redirects` 与 Workbox 离线 Service Worker。

## 音频致谢

- 背景音乐：`"Shenyang"` by Kevin MacLeod (incompetech.com), Licensed under Creative Commons: By Attribution 4.0 License (http://creativecommons.org/licenses/by/4.0/).
