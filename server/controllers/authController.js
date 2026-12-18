
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");

const formatUserResponse = (user) => ({
  id: user.id,
  _id: user.id,
  name: user.name,
  fullName: user.fullName,
  email: user.email,
  phone: user.phone,
  role: user.role,

  // Keep existing property for compatibility
  branch: user.branchId,

  // New multi-branch properties
  branchId: user.branchId,
  branches: user.branches || [],
  branchIds: user.branchIds || [],
  hasAllBranches: user.hasAllBranches || false,

  status: user.status,
  isActive: user.isActive,
});

// LOGIN
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required.",
      });
    }

    const user = await User.findByEmail(email);

    if (!user || user.status !== "active") {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const isPasswordValid = await bcrypt.compare(
      password,
      user.password
    );

    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const token = jwt.sign(
      { id: user.id },
      process.env.JWT_SECRET,
      { expiresIn: "1d" }
    );

    return res.status(200).json({
      success: true,
      message: "Login successful.",
      token,
      user: formatUserResponse(user),
    });

  } catch (error) {
    console.error("MySQL Login error:", error);

    return res.status(500).json({
      success: false,
      message: "Server error during login.",
    });
  }
};

// GET LOGGED-IN USER PROFILE
const getMe = async (req, res) => {
  try {
    return res.status(200).json({
      success: true,
      user: formatUserResponse(req.user),
    });

  } catch (error) {
    console.error("Get profile error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch user profile.",
    });
  }
};

module.exports = {
  login,
  getMe,
};
