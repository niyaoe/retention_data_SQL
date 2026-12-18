
const crypto = require("crypto");

const verifyChassisExcelApiKey = (req, res, next) => {
  try {
    const expectedKey = process.env.CHASSIS_EXCEL_API_KEY;
    const providedKey = req.headers["x-api-key"];

    if (!expectedKey) {
      console.error("CHASSIS_EXCEL_API_KEY is not configured");
      return res.status(503).json({
        success: false,
        message: "External API is not configured",
      });
    }

    if (typeof providedKey !== "string") {
      return res.status(401).json({
        success: false,
        message: "API key required",
      });
    }

    const expectedBuffer = Buffer.from(expectedKey);
    const providedBuffer = Buffer.from(providedKey);

    if (
      expectedBuffer.length !== providedBuffer.length ||
      !crypto.timingSafeEqual(expectedBuffer, providedBuffer)
    ) {
      return res.status(403).json({
        success: false,
        message: "Invalid API key",
      });
    }

    next();
  } catch (error) {
    console.error("Excel API authentication error:", error);

    return res.status(500).json({
      success: false,
      message: "Authentication failed",
    });
  }
};

module.exports = { verifyChassisExcelApiKey };
