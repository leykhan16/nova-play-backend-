const crypto = require("crypto");

// Generate a cryptographically secure random server seed
const generateServerSeed = () => {
  return crypto.randomBytes(32).toString("hex");
};

// Hash the server seed — published before round starts
const hashServerSeed = (serverSeed) => {
  return crypto.createHash("sha256").update(serverSeed).digest("hex");
};

// Derive crash point from server seed
// This is deterministic — same seed always produces same crash point
const generateCrashPoint = (serverSeed) => {
  const hash = crypto.createHash("sha256").update(serverSeed).digest("hex");

  // Take first 8 characters of hash and convert to integer
  const hashInt = parseInt(hash.slice(0, 8), 16);

  // Maximum value of 8 hex characters
  const maxHashInt = 0xffffffff;

  // House edge — 4%
  const houseEdge = 0.04;

  // If hash falls in house edge range → instant crash at 1.00x
  if (hashInt < maxHashInt * houseEdge) {
    return 1.0;
  }

  // Otherwise derive multiplier
  // Formula produces a distribution where:
  // ~50% of games crash below 2x
  // ~10% of games crash above 10x
  // ~1%  of games crash above 100x
  const crashPoint = (maxHashInt / (maxHashInt - hashInt)) * (1 - houseEdge);

  return Math.floor(crashPoint * 100) / 100;
};

// Verify a round — called by players to confirm fairness
const verifyRound = (serverSeed, publishedHash, claimedCrashPoint) => {
  // Step 1 — verify seed matches published hash
  const computedHash = hashServerSeed(serverSeed);
  const seedIsValid = computedHash === publishedHash;

  // Step 2 — recompute crash point from seed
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
