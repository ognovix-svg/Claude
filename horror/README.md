# Шестое отделение

3D-хоррор от первого лица для браузера (iPhone и компьютер). Three.js, без внешних ассетов: текстуры, звук и монстр генерируются скриптами из `tools/`.

- `npm install`, `npm run dev`, `npm test` (бот проходит игру до концовки), `npm run build` → `dist/`.
- `src/level` план этажа, навигация, геометрия; `src/game/sim.ts` вся логика без отрисовки; `src/monster` скелет и позы; `src/render` свет, материалы, постобработка; `src/audio` объёмный звук.
- Проверка глазами: `npx vite preview --port 4180`, затем `node tools/shots.mjs`, `node tools/scares.mjs`, `node tools/live.mjs`.
- Ассеты заново: `python tools/gen_textures.py`, `gen_monster.py`, `gen_audio.py` (numpy, scipy, pillow, scikit-image, fast-simplification, ffmpeg).
