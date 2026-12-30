
const psfAccess = (req, res, next) => {
  try {
    const user = req.user;

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    // Admin: access to all branches
    if (user.role === "admin") {
      req.psfBranchIds = null;
      req.psfIsAdmin = true;
      return next();
    }

    // Manager: access assigned through user_branch_access
    if (user.role === "manager") {
      const branchIds = (user.branchIds || [])
        .map(Number)
        .filter(id => Number.isInteger(id) && id > 0);

      if (!branchIds.length) {
        return res.status(403).json({
          success: false,
          message: "No branches assigned to this manager.",
        });
      }

      req.psfBranchIds = branchIds;
      req.psfIsAdmin = false;
      return next();
    }

    // User: access only their primary assigned branch
    if (user.role === "user") {
      const branchId = Number(user.branchId?.id);

      if (!Number.isInteger(branchId) || branchId <= 0) {
        return res.status(403).json({
          success: false,
          message: "No valid branch assigned to this account.",
        });
      }

      req.psfBranchIds = [branchId];
      req.psfIsAdmin = false;
      return next();
    }

    return res.status(403).json({
      success: false,
      message: "You do not have PSF access.",
    });

  } catch (error) {
    console.error("PSF access error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to verify PSF access.",
    });
  }
};

module.exports = psfAccess;
