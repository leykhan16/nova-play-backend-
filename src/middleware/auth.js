const jwt = require("jsonwebtoken");
require("dotenv").config();

const authenticate = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      status: "error",
      message: "Access token required",
    });
  }

  const token = authHeader.split(" ")[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return res.status(401).json({
        status: "error",
        message: "Access token expired",
      });
    }

    return res.status(401).json({
      status: "error",
      message: "Invalid access token",
    });
  }
};

const authorizeAdmin = (req, res, next) => {
  if (!["admin", "super_admin"].includes(req.user.role)) {
    return res.status(403).json({
      status: "error",
      message: "Admin access required",
    });
  }
  next();
};

const authorizeSuperAdmin = (req, res, next) => {
  if (req.user.role !== "super_admin") {
    return res.status(403).json({
      status: "error",
      message: "Super admin access required",
    });
  }
  next();
};

module.exports = { authenticate, authorizeAdmin, authorizeSuperAdmin };
