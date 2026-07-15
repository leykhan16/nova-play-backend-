const pool = require("../../config/db");
const { credit } = require("../wallet/wallet.service");
const { notifyAdminBigWin } = require("../../config/notifications");
const { notifyAdminJackpot } = require("../../config/notifications");

const awardPhysicalPrize = async (client, userId, betId, gameId, source) => {
  const prize = await getRandomPrize(client);

  if (prize?.id && betId) {
    await client.query(
      `INSERT INTO bet_prizes (bet_id, prize_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [betId, prize.id],
    );
  }

  const userResult = await pool.query(
    "SELECT username, email FROM users WHERE id = $1",
    [userId],
  );
  const user = userResult.rows[0];

  // Notify admin via email
  notifyAdminJackpot(
    user?.username,
    userId,
    prize?.name || "Physical Prize",
    prize?.estimated_value || 0,
    source,
    gameId,
  ).catch(() => {});

  return prize;
};
// Physical prizes list — synced with frontend
const PHYSICAL_PRIZES = [
  { name: "Lamborghini Urus", category: "Luxury Car", estimated_value: 250000 },
  {
    name: "Rolls-Royce Ghost",
    category: "Luxury Car",
    estimated_value: 350000,
  },
  {
    name: "Manhattan Penthouse",
    category: "Real Estate",
    estimated_value: 2000000,
  },
  {
    name: "Malibu Beach House",
    category: "Real Estate",
    estimated_value: 1500000,
  },
  { name: "Maldives 7 Nights", category: "Vacation", estimated_value: 25000 },
  { name: "Paris Luxury Trip", category: "Vacation", estimated_value: 15000 },
  {
    name: "Dubai VIP Experience",
    category: "Vacation",
    estimated_value: 20000,
  },
  {
    name: "Bali Honeymoon Suite",
    category: "Vacation",
    estimated_value: 18000,
  },
  {
    name: "Rolex Submariner",
    category: "Luxury Watch",
    estimated_value: 40000,
  },
  { name: "Patek Philippe", category: "Luxury Watch", estimated_value: 80000 },
  {
    name: "Sub-Zero Refrigerator",
    category: "Appliance",
    estimated_value: 12000,
  },
  { name: "Louis Vuitton Set", category: "Fashion", estimated_value: 30000 },
];

// Pick a random prize from DB, fallback to hardcoded list
const getRandomPrize = async (client) => {
  try {
    const result = await client.query(
      `SELECT * FROM prizes WHERE prize_type != 'cash' ORDER BY RANDOM() LIMIT 1`,
    );
    if (result.rows.length > 0) return result.rows[0];
  } catch {}

  // Fallback to hardcoded
  return PHYSICAL_PRIZES[Math.floor(Math.random() * PHYSICAL_PRIZES.length)];
};

// Award a physical prize to a user
const awardPhysicalPrize = async (client, userId, betId, gameId, source) => {
  const prize = await getRandomPrize(client);

  // Record in bet_prizes if prize has an id
  if (prize.id && betId) {
    await client.query(
      `INSERT INTO bet_prizes (bet_id, prize_id) VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [betId, prize.id],
    );
  }

  // Get user info for notification
  const userResult = await pool.query(
    "SELECT username, email FROM users WHERE id = $1",
    [userId],
  );
  const user = userResult.rows[0];

  // Notify admin
  notifyAdminBigWin(
    user?.username,
    prize.estimated_value || prize.estimated_value,
    `${source} — Physical Prize`,
  ).catch(() => {});

  return prize;
};

module.exports = { getRandomPrize, awardPhysicalPrize, PHYSICAL_PRIZES };
