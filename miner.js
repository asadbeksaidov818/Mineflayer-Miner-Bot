const mineflayer = require('mineflayer');
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder');

// ============ CONFIGURATION ============
const AUTHORIZED_USER = 'Asadbek'; // Change this to your username
const SERVER_HOST = 'localhost';
const SERVER_PORT = 25565;
const SERVER_USERNAME = 'MinerBot';
const RECONNECT_DELAY = 60000; // 1 minute before reconnect
const ONLINE_TIME_AFTER_RECONNECT = 10000; // 10 seconds online after reconnect
const MINE_CHECK_INTERVAL = 500; // Check for blocks to mine every 500ms
const FOOD_CHECK_INTERVAL = 2000; // Check food every 2 seconds
const HP_CHECK_INTERVAL = 1000; // Check HP every 1 second

// ============ STATE VARIABLES ============
let bot = null;
let isMining = false;
let isReconnecting = false;
let miningLoop = null;
let foodCheckLoop = null;
let hpCheckLoop = null;

// ============ BOT CREATION ============
function createBot() {
  console.log(`[INIT] Creating bot as ${SERVER_USERNAME}...`);
  
  bot = mineflayer.createBot({
    host: SERVER_HOST,
    port: SERVER_PORT,
    username: SERVER_USERNAME,
    version: false, // Auto-detect version
  });

  // Load pathfinder plugin
  bot.loadPlugin(pathfinder);

  // ============ EVENT HANDLERS ============

  bot.on('spawn', () => {
    console.log(`[SPAWN] Bot spawned at ${bot.player.entity.position}`);
    setupMovements();
    startHealthCheck();
    console.log('[SPAWN] Ready to accept commands!');
  });

  bot.on('error', (err) => {
    console.error(`[ERROR] Bot error: ${err.message}`);
  });

  bot.on('end', (reason) => {
    console.log(`[END] Bot disconnected: ${reason}`);
    clearAllIntervals();
    if (!isReconnecting) {
      scheduleReconnect();
    }
  });

  bot.on('chat', (username, message) => {
    if (username === bot.username) return; // Ignore own messages

    console.log(`[CHAT] ${username}: ${message}`);

    // Check if message is from authorized user
    if (username !== AUTHORIZED_USER) {
      return;
    }

    const cmd = message.toLowerCase().trim();

    // Command: start mining
    if (cmd === 'start mining') {
      if (!isMining) {
        console.log(`[CMD] Start mining command from ${username}`);
        bot.chat('Starting mining mode...');
        isMining = true;
        startMiningLoop();
        startFoodCheck();
      } else {
        bot.chat('Already mining!');
      }
      return;
    }

    // Command: stop mining
    if (cmd === 'stop mining') {
      if (isMining) {
        console.log(`[CMD] Stop mining command from ${username}`);
        bot.chat('Stopping mining mode...');
        isMining = false;
        stopMiningLoop();
        stopFoodCheck();
      } else {
        bot.chat('Not currently mining!');
      }
      return;
    }

    // Command: goto x y z
    if (cmd.startsWith('goto ')) {
      const coords = cmd.substring(5).trim().split(/\s+/);
      if (coords.length === 3) {
        const x = parseFloat(coords[0]);
        const y = parseFloat(coords[1]);
        const z = parseFloat(coords[2]);

        if (!isNaN(x) && !isNaN(y) && !isNaN(z)) {
          console.log(`[CMD] Goto command from ${username}: ${x} ${y} ${z}`);
          bot.chat(`Moving to ${x} ${y} ${z}...`);
          stopMiningLoop(); // Stop mining while traveling
          travelToCoordinates(x, y, z);
          return;
        }
      }
      bot.chat('Invalid coordinates! Use: goto x y z');
      return;
    }
  });

  bot.on('diggingAborted', (block) => {
    console.log(`[MINING] Digging aborted on block at ${block.position}`);
  });
}

// ============ MOVEMENT SETUP ============
function setupMovements() {
  const movements = new Movements(bot);
  movements.canDig = false; // Don't dig while navigating
  bot.pathfinder.setMovements(movements);
  console.log('[SETUP] Movements configured');
}

// ============ MINING BEHAVIOR ============
function startMiningLoop() {
  if (miningLoop) clearInterval(miningLoop);

  console.log('[MINING] Mining loop started');

  miningLoop = setInterval(async () => {
    try {
      if (!isMining || !bot || !bot.entity) return;

      // Ensure pickaxe is selected
      selectPickaxe();

      // Find stone block in front or nearby
      const target = findMineableBlock();

      if (target) {
        // Face the block
        await bot.lookAt(target.position.offset(0.5, 0.5, 0.5));

        // Start digging
        try {
          await bot.dig(target, true); // true = use the async dig
        } catch (err) {
          // Block already mined or other error, will find next block
        }
      } else {
        // No block found in range, move closer to stone generator
        console.log('[MINING] No mineable block in range, adjusting position...');
        adjustMiningPosition();
      }
    } catch (err) {
      console.error(`[ERROR] Mining loop error: ${err.message}`);
    }
  }, MINE_CHECK_INTERVAL);
}

function stopMiningLoop() {
  if (miningLoop) {
    clearInterval(miningLoop);
    miningLoop = null;
    console.log('[MINING] Mining loop stopped');
  }
  try {
    bot.stopDigging();
  } catch (err) {
    // Already stopped
  }
}

function findMineableBlock() {
  // Search for stone/cobblestone within 5 blocks
  const range = 5;
  for (let x = -range; x <= range; x++) {
    for (let y = -range; y <= range; y++) {
      for (let z = -range; z <= range; z++) {
        const pos = bot.entity.position.plus({ x, y, z });
        const block = bot.blockAt(pos);

        if (block && isMineable(block.name)) {
          // Distance check - prefer closer blocks
          const distance = bot.entity.position.distanceTo(block.position);
          if (distance <= range) {
            return block;
          }
        }
      }
    }
  }
  return null;
}

function isMineable(blockName) {
  const mineableBlocks = [
    'stone',
    'cobblestone',
    'granite',
    'diorite',
    'andesite',
    'deepslate',
    'cobbled_deepslate',
  ];
  return mineableBlocks.some((name) => blockName.includes(name));
}

function selectPickaxe() {
  // Find pickaxe in hotbar
  for (let i = 0; i < 9; i++) {
    const item = bot.inventory.slots[i + 36]; // Hotbar slots are 36-44
    if (item && item.name.includes('pickaxe')) {
      bot.inventory.selected = i;
      return true;
    }
  }
  // If no pickaxe found, select first tool-like item
  return false;
}

function adjustMiningPosition() {
  // Try to move forward to get closer to stone generator
  try {
    const forward = bot.entity.position.offset(1, 0, 0);
    const goal = new goals.GoalBlock(forward.x, forward.y, forward.z);
    bot.pathfinder.setGoal(goal, false);
  } catch (err) {
    console.error(`[ERROR] Failed to adjust position: ${err.message}`);
  }
}

// ============ TRAVEL BEHAVIOR ============
async function travelToCoordinates(x, y, z) {
  try {
    console.log(`[TRAVEL] Traveling to ${x} ${y} ${z}...`);

    const goal = new goals.GoalBlock(Math.floor(x), Math.floor(y), Math.floor(z));
    bot.pathfinder.setGoal(goal, false);

    // Wait for pathfinding to complete
    await new Promise((resolve) => {
      const checkArrival = setInterval(() => {
        const pos = bot.entity.position;
        const distance = Math.sqrt(
          Math.pow(pos.x - x, 2) + Math.pow(pos.y - y, 2) + Math.pow(pos.z - z, 2)
        );

        if (distance < 2) {
          clearInterval(checkArrival);
          console.log(`[TRAVEL] Arrived at destination`);
          bot.chat('Arrived at destination!');
          resolve();
        }
      }, 500);

      // Timeout after 5 minutes
      setTimeout(() => {
        clearInterval(checkArrival);
        bot.pathfinder.setGoal(null);
        console.log('[TRAVEL] Travel timeout');
        bot.chat('Travel timeout - stopped pathfinding');
        resolve();
      }, 300000);
    });

    // Resume mining if it was active
    if (isMining) {
      startMiningLoop();
    }
  } catch (err) {
    console.error(`[ERROR] Travel error: ${err.message}`);
    bot.chat(`Travel failed: ${err.message}`);
  }
}

// ============ EATING BEHAVIOR ============
function startFoodCheck() {
  if (foodCheckLoop) clearInterval(foodCheckLoop);

  console.log('[EATING] Food check started');

  foodCheckLoop = setInterval(async () => {
    try {
      if (!isMining || !bot || !bot.entity) return;

      // Check if food is low
      if (bot.food < 18) {
        console.log(`[EATING] Food is low (${bot.food}), looking for food...`);

        // Find food in inventory
        const food = findFoodInHotbar();

        if (food) {
          console.log(`[EATING] Found ${food.name}, consuming...`);
          await bot.equip(food, 'hand');
          await bot.consume();
          console.log('[EATING] Food consumed');
        } else {
          console.log('[EATING] No food found in hotbar!');
        }
      }
    } catch (err) {
      console.error(`[ERROR] Food check error: ${err.message}`);
    }
  }, FOOD_CHECK_INTERVAL);
}

function stopFoodCheck() {
  if (foodCheckLoop) {
    clearInterval(foodCheckLoop);
    foodCheckLoop = null;
    console.log('[EATING] Food check stopped');
  }
}

function findFoodInHotbar() {
  const foodItems = [
    'apple',
    'bread',
    'cooked_beef',
    'cooked_chicken',
    'cooked_mutton',
    'cooked_pork',
    'cooked_rabbit',
    'baked_potatoes',
    'golden_apple',
    'melon_slice',
    'mushroom_stew',
  ];

  for (let i = 0; i < 9; i++) {
    const item = bot.inventory.slots[i + 36]; // Hotbar slots
    if (item && foodItems.some((food) => item.name.includes(food))) {
      return item;
    }
  }
  return null;
}

// ============ HEALTH MONITORING ============
function startHealthCheck() {
  if (hpCheckLoop) clearInterval(hpCheckLoop);

  console.log('[HEALTH] Health check started');

  hpCheckLoop = setInterval(() => {
    try {
      if (!bot || !bot.entity) return;

      const hp = bot.health;

      if (hp < 10) {
        console.log(`[HEALTH] Low HP (${hp})! Disconnecting...`);
        bot.chat('Low HP! Disconnecting...');
        handleLowHealth();
      }
    } catch (err) {
      console.error(`[ERROR] Health check error: ${err.message}`);
    }
  }, HP_CHECK_INTERVAL);
}

function handleLowHealth() {
  clearAllIntervals();
  isReconnecting = true;

  try {
    bot.quit();
  } catch (err) {
    console.error(`[ERROR] Failed to quit: ${err.message}`);
  }

  scheduleReconnect();
}

function scheduleReconnect() {
  console.log(`[RECONNECT] Scheduling reconnect in ${RECONNECT_DELAY / 1000} seconds...`);

  setTimeout(() => {
    console.log('[RECONNECT] Attempting to reconnect...');
    isReconnecting = false;
    createBot();

    // Go offline after ONLINE_TIME_AFTER_RECONNECT
    setTimeout(() => {
      if (bot && bot.entity) {
        console.log(
          `[RECONNECT] Staying online for ${ONLINE_TIME_AFTER_RECONNECT / 1000} seconds, then will reconnect on next low HP`
        );
      }
    }, ONLINE_TIME_AFTER_RECONNECT);
  }, RECONNECT_DELAY);
}

// ============ CLEANUP ============
function clearAllIntervals() {
  if (miningLoop) clearInterval(miningLoop);
  if (foodCheckLoop) clearInterval(foodCheckLoop);
  if (hpCheckLoop) clearInterval(hpCheckLoop);
  miningLoop = null;
  foodCheckLoop = null;
  hpCheckLoop = null;
  isMining = false;
}

// ============ GRACEFUL SHUTDOWN ============
process.on('SIGINT', () => {
  console.log('\n[SHUTDOWN] Shutting down bot...');
  clearAllIntervals();
  if (bot) {
    try {
      bot.quit();
    } catch (err) {
      console.error(`[ERROR] Error during shutdown: ${err.message}`);
    }
  }
  process.exit(0);
});

// ============ START BOT ============
createBot();
