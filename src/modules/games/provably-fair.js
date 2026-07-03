const crypto = require('crypto');

const generateServerSeed = () => {
  return crypto.randomBytes(32).toString('hex');
};

const hashServerSeed = (serverSeed) => {
  return crypto.createHash('sha256').update(serverSeed).digest('hex');
};

const generateCrashPoint = (serverSeed) => {
  const hash = crypto.createHash('sha256').update(serverSeed).digest('hex');
  const hashInt = parseInt(hash.slice(0, 8), 16);
  const maxHashInt = 0xffffffff;
  const houseEdge = 0.04;

  if (hashInt < maxHashInt * houseEdge) return 1.00;

  const roll = hashInt / maxHashInt;

  if (roll < 0.40) return parseFloat((1.00 + Math.random() * 0.50).toFixed(2));
  if (roll < 0.65) return parseFloat((1.50 + Math.random() * 0.50).toFixed(2));
  if (roll < 0.80) return parseFloat((2.00 + Math.random() * 1.00).toFixed(2));
  if (roll < 0.90) return parseFloat((3.00 + Math.random() * 2.00).toFixed(2));
  if (roll < 0.97) return parseFloat((5.00 + Math.random() * 5.00).toFixed(2));
  return parseFloat((10.00 + Math.random() * 90.00).toFixed(2));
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
    computedCrashPoint
  };
};

module.exports = { generateServerSeed, hashServerSeed, generateCrashPoint, verifyRound };
