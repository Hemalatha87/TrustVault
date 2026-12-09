const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { revokeToken } = require("../middleware/authMiddleware");
const { recordAuditEvent } = require("../services/auditService");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Generates a signed JWT access token for an authenticated user.
 */
function generateToken(user) {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is not configured.");
  }

  return jwt.sign(
    { id: user._id.toString(), role: user.role },
    secret,
    { expiresIn: process.env.JWT_EXPIRES_IN || "1d" }
  );
}

/**
 * Validates and normalizes user registration payload.
 */
function validateRegisterInput(body) {
  const errors = [];
  const rawFullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const rawEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const confirmPassword =
    typeof body.confirmPassword === "string" ? body.confirmPassword : "";

  if (!rawFullName) {
    errors.push("Full name is required.");
  } else if (rawFullName.length < 2 || rawFullName.length > 100) {
    errors.push("Full name must be between 2 and 100 characters.");
  }

  if (!rawEmail) {
    errors.push("Email is required.");
  } else if (!EMAIL_REGEX.test(rawEmail)) {
    errors.push("Please provide a valid email address.");
  }

  if (!password) {
    errors.push("Password is required.");
  } else if (password.length < 8) {
    errors.push("Password must be at least 8 characters.");
  } else if (password.length > 128) {
    errors.push("Password cannot exceed 128 characters.");
  }

  if (!confirmPassword) {
    errors.push("Confirm password is required.");
  } else if (password !== confirmPassword) {
    errors.push("Passwords do not match.");
  }

  return {
    errors,
    sanitized: {
      fullName: rawFullName,
      email: rawEmail,
      password,
    },
  };
}

/**
 * POST /api/auth/register
 * Registers a new user account and returns a JWT access token.
 */
async function register(req, res, next) {
  try {
    const { errors, sanitized } = validateRegisterInput(req.body || {});
    if (errors.length > 0) {
      return res.status(400).json({
        success: false,
        message: errors[0],
        errors,
      });
    }

    const existingUser = await User.findOne({ email: sanitized.email });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists.",
      });
    }

    const user = await User.create({
      fullName: sanitized.fullName,
      email: sanitized.email,
      password: sanitized.password,
      role: "user",
    });

    const token = generateToken(user);

    return res.status(201).json({
      success: true,
      message: "User registered successfully.",
      token,
      user,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists.",
      });
    }
    next(error);
  }
}

/**
 * POST /api/auth/login
 * Authenticates user credentials and returns a JWT access token.
 */
async function login(req, res, next) {
  try {
    const body = req.body || {};
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required.",
      });
    }

    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
    }

    const user = await User.findOne({ email }).select("+password");
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const token = generateToken(user);
    await recordAuditEvent({ actorId: user._id, action: "LOGIN" });

    return res.status(200).json({
      success: true,
      message: "Login successful.",
      token,
      user,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/auth/me
 * Returns the currently authenticated user's profile.
 */
function getMe(req, res) {
  return res.status(200).json({
    success: true,
    user: req.user,
  });
}

/**
 * POST /api/auth/logout
 * Revokes the current Bearer token and confirms logout.
 */
async function logout(req, res, next) {
  try {
    if (req.token) {
      await revokeToken(req.token);
    }

    return res.status(200).json({
      success: true,
      message: "Logged out successfully.",
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  register,
  login,
  getMe,
  logout,
};
