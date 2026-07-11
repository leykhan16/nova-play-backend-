const crypto = require("crypto");

const generateServerSeed = () => {
  return crypto.randomBytes(32).toString("hex");
};

const hashServerSeed = (serverSeed) => {
  return crypto.createHash("sha256").update(serverSeed).digest("hex");
};

const generateCrashPoint = (serverSeed) => {
  const hash = crypto.createHash("sha256").update(serverSeed).digest("hex");
  const hashInt = parseInt(hash.slice(0, 8), 16);
  const maxHashInt = 0xffffffff;

  const roll = hashInt / maxHashInt;

  // 80% of rounds crash at or below 1.5x — house wins
  if (roll < 0.5) return parseFloat((1.0 + Math.random() * 0.2).toFixed(2)); // 50% — 1.00-1.20x
  if (roll < 0.7) return parseFloat((1.2 + Math.random() * 0.3).toFixed(2)); // 20% — 1.20-1.50x
  if (roll < 0.82) return parseFloat((1.5 + Math.random() * 0.5).toFixed(2)); // 12% — 1.50-2.00x
  if (roll < 0.92) return parseFloat((2.0 + Math.random() * 1.0).toFixed(2)); // 10% — 2.00-3.00x
  if (roll < 0.97) return parseFloat((3.0 + Math.random() * 2.0).toFixed(2)); // 5%  — 3.00-5.00x
  if (roll < 0.99) return parseFloat((5.0 + Math.random() * 5.0).toFixed(2)); // 2%  — 5.00-10.00x
  return parseFloat((10.0 + Math.random() * 40.0).toFixed(2)); // 1%  — 10x-50x
};

const verifyRound = (serverSeed, publishedHash, claimedCrashPoint) => {
  const computedHash = hashServerSeed(serverSeed);
  const seedIsValid = computedHash === publishedHash;
  const computedCrashPoint = generateCrashPoint(serverSeed);
  const crashPointIsValid = computedCrashPoint === claimedCrashPoint;

  return {
    seedIsValid,
    crashPointIsValid,
    isFullyVerified: seedIsValid && crashPointIsValid,
    computedHash,
    computedCrashPoint,
  };
};

module.exports = {
  generateServerSeed,
  hashServerSeed,
  generateCrashPoint,
  verifyRound,
};
