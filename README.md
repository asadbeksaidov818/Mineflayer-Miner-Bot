# Mineflayer Stone Miner

Simple Mineflayer bot that listens for chat commands from a controller player and mines stone/cobblestone blocks (useful for simple stone generators). The bot will only break blocks while holding a pickaxe; it will auto-equip a pickaxe if one exists in its inventory.

Configuration
- `MC_HOST` or first CLI arg: Minecraft server host (default `localhost`)
- `MC_PORT` or second CLI arg: Minecraft server port (default `25565`)
- `BOT_USERNAME`: bot username (default `minerBot`)
- `CONTROLLER`: controller player's username who can start/stop the bot (default `BotOwner`)
- `START_MSG`: message controller types to start mining (default `!start`)
- `STOP_MSG`: message controller types to stop mining (default `!stop`)
- `MINE_INTERVAL`: ms between mining attempts (default `800`)
 - `AUTH_PASSWORD`: password used for server `/register` and `/login` commands (default `your_password_here`)
 - `TELEPORT_CMD`: teleport command to go to the mining area (default `/is warp minezone`)
 - `TELEPORT_WAIT_MS`: ms to wait after sending teleport command before starting to mine (default `5000`)

Install

Open PowerShell in the project folder and run:

```powershell
npm install
```

Run

Basic example (connects to localhost):

```powershell
node miner.js
```

Connect to remote server example:

```powershell
$env:MC_HOST = 'play.example.com'; $env:BOT_USERNAME = 'Miner01'; node miner.js
```

Or pass host and port as args:

```powershell
node miner.js play.example.com 25565
```

Usage

- Have the controller player (set via `CONTROLLER` env var or default `ControllerName`) type `!start` in chat to start mining and `!stop` to stop.
- Give the bot a pickaxe in its inventory (drop it on the ground near the bot or use an item transfer plugin). The bot will equip the best available pickaxe automatically. If no pickaxe is available, the bot will request one and stop mining.

- If the server requires registration/login, the bot watches chat for messages containing the words `register` or `login` and will respond automatically using `AUTH_PASSWORD`. Set `AUTH_PASSWORD` to the desired password before running the bot.

Notes & Next Steps
- This implementation uses a simple proximity-based search for common stone-like blocks and does not use pathfinding. If your generator requires movement or more complex navigation, I can add `mineflayer-pathfinder` logic to walk to the block and handle switching sides.
 - The bot will send the `TELEPORT_CMD` when it receives the start command from the controller, then wait `TELEPORT_WAIT_MS` milliseconds before beginning to mine. Adjust these values for your server if necessary.
- If you want the bot to automatically pick up dropped items, or to drop items into a chest/hopper, I can implement inventory management routines next.
