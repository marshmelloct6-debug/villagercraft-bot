# VillagerCraft bot

Connects to play.villagercraft.com, registers or logs in, joins Survival and sends `/tpa zakaria_tho`.
After that it sends the command again whenever chat contains the word `zakji` (at most once every
5 seconds; change `trigger` in `config.json`).

## Run

Needs Node.js 22 or newer.

```sh
npm ci
cp .env.example .env   # set BOT_USERNAME and BOT_PASSWORD
npm start
npm test               # runs against a fake local server
```

## Configure

Edit `config.json`. These environment variables override it: `BOT_USERNAME`, `BOT_PASSWORD`
(environment only), `TPA_TARGET`, `MC_HOST`, `MC_PORT`, `MC_VERSION`, `STATE_FILE`, `CONFIG_FILE`.

## Deploy on a Linux server

Docker:

```sh
docker compose -f deploy/docker-compose.yml up -d --build
docker compose -f deploy/docker-compose.yml logs -f
```

systemd (project copied to `/opt/villagercraft-bot`, with `.env` and `npm ci` done):

```sh
sudo useradd -r mcbot
sudo chown -R mcbot /opt/villagercraft-bot
sudo cp deploy/villagercraft-bot.service /etc/systemd/system/
sudo systemctl enable --now villagercraft-bot
journalctl -u villagercraft-bot -f
```

## Chat games

The bot answers the server's chat games: write out, unreverse, unscramble, fill in the word, sums,
symbol equations and questions. It learns revealed answers in `data/puzzles.json`. With
`ANTHROPIC_API_KEY` set, AI answers whatever it cannot solve itself: new questions, unknown words and
new kinds of game. Without it, only the rest is answered. Settings are under `solver` in `config.json`
(`"enabled": false` turns it off). Check that the server allows automated answers.

It also answers puzzles typed by `zakaria_tho` (`solver.players.allow`): `23+34`, `solve 6*7`,
`complete the word: Z_mbie`, `unscramble: Wtear`, `write: hello`, `unreverse: olleh` and
`question: <your question>`. A private `/msg` is answered privately.

When it wins a server chat game it sends `[inv]` (`solver.winMessage`).

It also sends `/tpa zakaria_tho` again after every death.

## Behaviour

- Registration status is kept in `data/state.json`. If it is lost or wrong, the server's reply
  switches the bot between `/register` and `/login`.
- If Survival restarts and you are sent back to the lobby, it joins again the same way and sends the
  `/tpa` again. While Survival is down it retries every 30s, slowing to every 5 minutes.
- It reconnects with increasing delays (5s up to 5min). It stops on a wrong password or a ban.
- Survival is tried in this order: NPC, item named "survival", then the "Server Selector" menu.
  If all fail, the log lists the nearby names and inventory so you can adjust `config.json`.
