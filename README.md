# BLOOM GUARD — Garden Lane Defense

[![make.fun bounty](https://make.fun/badge/best-gardening-game-20261201-2200.svg)](https://make.fun/c/best-gardening-game-20261201-2200)
[![rank](https://make.fun/badge/best-gardening-game-20261201-2200/iqbalmaulana25/bloom-guard-gardening/rank.svg)](https://make.fun/c/best-gardening-game-20261201-2200)
[![reward](https://make.fun/badge/best-gardening-game-20261201-2200/iqbalmaulana25/bloom-guard-gardening/reward.svg)](https://make.fun/c/best-gardening-game-20261201-2200)

An original gardening lane-defense game. Defend 4 garden beds × 7 plots from aphids, beetles and slugs.

**A complete gardening game on screen:** beds with crops at 4 growth stages (Seed → Sprout → Bloom → Mature, labelled in-game), a watering can in hand (select it with W or the WATER CAN card, then click a crop to water it and boost growth), a seed inventory and a harvest inventory in the HUD, and a season calendar (Spring → Summer → Autumn, Day 1–7) that advances with every wave.

## How to play

- Sun falls from the sky and Sunflowers generate more — click sun tokens to collect.
- Pick a seed card (Sunflower 50, Bloom Shooter 100, Wall-Nut 50, Tomato 75), then click a bed plot to plant.
- Water crops with the watering can so they grow; mature tomatoes and other crops can be harvested (H) into the harvest inventory for sun and score.
- Bloom Shooters fire pollen peas down their lane. Wall-Nuts block pests.
- Waves grow harder; every 5th wave a Giant Beetle Boss arrives with its own HP bar and 3 enrage phases that spawn aphid guards.
- Power-ups drop from pests: Golden Can (double watering growth), Compost (all crops grow), Sun Drop (+50 sun).
- You have 10 garden lives. If pests cross the flower fence, you lose lives. Game over screen shows score, wave, season and harvest totals, with click-to-restart.
- Sound is synthesized live with WebAudio — no audio files, no network.

Keys: `1–4` seed cards, `W` watering can, `H` harvest, `P` plant, `Space/Enter` start/restart.

## Run locally

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser.

Deterministic screenshot scenes: `?shot=title|play|boss|over&seed=1` on the game page.

## Hand-in

`MAKEFUN_OUTPUT_DIR=out node main.ts` copies `game/` and `screenshots/` to the output directory and writes `dossier.json` via `vendor/makefun-game.ts`.
