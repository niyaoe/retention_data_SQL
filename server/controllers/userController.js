
const bcrypt = require("bcryptjs");
const { pool } = require("../config/db");

// Validate and normalize branch IDs
const normalizeBranchIds = (branchIds) => {
  if (!Array.isArray(branchIds) || branchIds.length === 0) {
    return null;
  }

  const ids = branchIds.map(Number);

  if (
    ids.some((id) => !Number.isInteger(id) || id <= 0) ||
    new Set(ids).size !== ids.length
  ) {
    return null;
  }

  return ids;
};

// Validate active branches
const validateBranches = async (connection, branchIds) => {
  if (!branchIds || branchIds.length === 0) return false;

  const placeholders = branchIds.map(() => "?").join(",");

  const [rows] = await connection.query(
    `
      SELECT id
      FROM branch_master
      WHERE id IN (${placeholders})
        AND is_active = 1
    `,
    branchIds
  );

  return rows.length === branchIds.length;
};

// Get user with branch information
const getUserById = async (id) => {
  const [rows] = await pool.query(
    `
      SELECT
        u.id,
        u.username,
        u.email,
        u.full_name,
        u.phone,
        u.role,
        u.branch_id,
        u.is_active,
        u.created_at,
        u.updated_at,
        b.branch_name,
        b.location_code,
        b.branch_short
      FROM users u
      LEFT JOIN branch_master b
        ON b.id = u.branch_id
      WHERE u.id = ?
      LIMIT 1
    `,
    [id]
  );

  if (!rows.length) return null;

  const row = rows[0];

  const branch = row.branch_id
    ? {
      _id: row.branch_id,
      id: row.branch_id,
      branchName: row.branch_name,
      locationCode: row.location_code,
      branchShort: row.branch_short,
    }
    : null;

  let branches = branch ? [branch] : [];

  // Load all assigned branches for managers
  if (row.role === "manager") {
    const [branchRows] = await pool.query(
      `
        SELECT
          b.id AS branch_id,
          b.branch_name,
          b.location_code,
          b.branch_short
        FROM user_branch_access uba
        INNER JOIN branch_master b
          ON b.id = uba.branch_id
        WHERE uba.user_id = ?
        ORDER BY b.branch_name ASC
      `,
      [id]
    );

    branches = branchRows.map((b) => ({
      id: b.branch_id,
      _id: b.branch_id,
      branchName: b.branch_name,
      locationCode: b.location_code,
      branchShort: b.branch_short,
    }));
  }

  return {
    _id: row.id,
    id: row.id,
    username: row.username,
    name: row.full_name,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    branchId: branch,
    branches,
    branchIds: branches.map((b) => Number(b.id)),
    hasAllBranches: row.role === "admin",
    status: Number(row.is_active) === 1 ? "active" : "inactive",
    isActive: Number(row.is_active) === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

// CREATE USER OR MANAGER
const createUser = async (req, res) => {
  let connection;

  try {
    const {
      name,
      email,
      password,
      role = "user",
      branchId,
      branchIds,
    } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "Name, email and password are required.",
      });
    }

    if (!["user", "manager"].includes(role)) {
      return res.status(400).json({
        success: false,
        message: "Only user and manager accounts can be created here.",
      });
    }

    if (typeof password !== "string" || password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Password must contain at least 8 characters.",
      });
    }

    const normalizedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedName || !normalizedEmail) {
      return res.status(400).json({
        success: false,
        message: "Please provide valid name and email.",
      });
    }

    let assignedBranchIds;

    if (role === "user") {
      const id = Number(branchId);

      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
          success: false,
          message: "Please select a valid branch.",
        });
      }

      assignedBranchIds = [id];
    } else {
      assignedBranchIds = normalizeBranchIds(branchIds);

      if (!assignedBranchIds) {
        return res.status(400).json({
          success: false,
          message: "Select at least one valid branch for the manager.",
        });
      }
    }

    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [existingUsers] = await connection.query(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [normalizedEmail]
    );

    if (existingUsers.length) {
      await connection.rollback();

      return res.status(409).json({
        success: false,
        message: "Email already exists.",
      });
    }

    const validBranches = await validateBranches(
      connection,
      assignedBranchIds
    );

    if (!validBranches) {
      await connection.rollback();

      return res.status(404).json({
        success: false,
        message: "One or more selected active branches were not found.",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const [result] = await connection.query(
      `
        INSERT INTO users
        (
          username,
          email,
          password_hash,
          full_name,
          role,
          branch_id,
          is_active
        )
        VALUES (?, ?, ?, ?, ?, ?, 1)
      `,
      [
        normalizedEmail,
        normalizedEmail,
        hashedPassword,
        normalizedName,
        role,
        role === "user" ? assignedBranchIds[0] : null,
      ]
    );

    const userId = result.insertId;

    if (role === "manager") {
      const values = assignedBranchIds.map((branch) => [
        userId,
        branch,
      ]);

      await connection.query(
        `
          INSERT INTO user_branch_access (user_id, branch_id)
          VALUES ?
        `,
        [values]
      );
    }

    await connection.commit();

    const createdUser = await getUserById(userId);

    return res.status(201).json({
      success: true,
      message: `${role === "manager" ? "Manager" : "User"} created successfully.`,
      user: createdUser,
    });
  } catch (error) {
    if (connection) await connection.rollback();

    console.error("Create user error:", error);

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "Username or email already exists.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to create user.",
    });
  } finally {
    if (connection) connection.release();
  }
};

// GET ALL USERS
const getUsers = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `
        SELECT id
        FROM users
        ORDER BY created_at DESC, id DESC
      `
    );

    const users = await Promise.all(
      rows.map((row) => getUserById(row.id))
    );

    return res.status(200).json({
      success: true,
      count: users.length,
      users,
    });
  } catch (error) {
    console.error("Get users error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch users.",
    });
  }
};

// UPDATE USER OR MANAGER
const updateUser = async (req, res) => {
  let connection;

  try {
    const id = Number(req.params.id);

    const {
      name,
      email,
      password,
      role,
      branchId,
      branchIds,
    } = req.body;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID.",
      });
    }

    const user = await getUserById(id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    if (!["user", "manager"].includes(user.role)) {
      return res.status(403).json({
        success: false,
        message: "Admin accounts cannot be edited here.",
      });
    }

    const newRole = role === undefined ? user.role : role;

    if (!["user", "manager"].includes(newRole)) {
      return res.status(400).json({
        success: false,
        message: "Invalid role.",
      });
    }

    connection = await pool.getConnection();
    await connection.beginTransaction();

    const updates = [];
    const values = [];

    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        await connection.rollback();

        return res.status(400).json({
          success: false,
          message: "Name cannot be empty.",
        });
      }

      updates.push("full_name = ?");
      values.push(name.trim());
    }

    if (email !== undefined) {
      if (typeof email !== "string" || !email.trim()) {
        await connection.rollback();

        return res.status(400).json({
          success: false,
          message: "Email cannot be empty.",
        });
      }

      const normalizedEmail = email.trim().toLowerCase();

      const [existingUsers] = await connection.query(
        "SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1",
        [normalizedEmail, id]
      );

      if (existingUsers.length) {
        await connection.rollback();

        return res.status(409).json({
          success: false,
          message: "Email already exists.",
        });
      }

      updates.push("email = ?", "username = ?");
      values.push(normalizedEmail, normalizedEmail);
    }

    let assignedBranchIds = null;

    if (newRole === "user") {
      // Existing user keeps their branch unless a new one is supplied.
      // Switching manager -> user requires a branchId.
      const selectedBranch =
        branchId !== undefined
          ? Number(branchId)
          : user.role === "user"
            ? Number(user.branchId?.id)
            : null;

      if (
        !Number.isInteger(selectedBranch) ||
        selectedBranch <= 0
      ) {
        await connection.rollback();

        return res.status(400).json({
          success: false,
          message: "Please select a valid branch for the user.",
        });
      }

      assignedBranchIds = [selectedBranch];
    } else {
      // Manager keeps existing assignments if branchIds is omitted.
      // Switching user -> manager requires branchIds.
      if (branchIds !== undefined) {
        assignedBranchIds = normalizeBranchIds(branchIds);
      } else if (user.role === "manager") {
        assignedBranchIds = normalizeBranchIds(user.branchIds);
      }

      if (!assignedBranchIds) {
        await connection.rollback();

        return res.status(400).json({
          success: false,
          message: "Select at least one valid branch for the manager.",
        });
      }
    }

    const validBranches = await validateBranches(
      connection,
      assignedBranchIds
    );

    if (!validBranches) {
      await connection.rollback();

      return res.status(404).json({
        success: false,
        message: "One or more selected active branches were not found.",
      });
    }

    updates.push("role = ?", "branch_id = ?");
    values.push(
      newRole,
      newRole === "user" ? assignedBranchIds[0] : null
    );

    if (password !== undefined && password !== "") {
      if (typeof password !== "string" || password.length < 8) {
        await connection.rollback();

        return res.status(400).json({
          success: false,
          message: "Password must contain at least 8 characters.",
        });
      }

      const hashedPassword = await bcrypt.hash(password, 12);

      updates.push("password_hash = ?");
      values.push(hashedPassword);
    }

    values.push(id);

    await connection.query(
      `UPDATE users SET ${updates.join(", ")} WHERE id = ?`,
      values
    );

    // Replace manager assignments, or clear them when switching to user.
    await connection.query(
      "DELETE FROM user_branch_access WHERE user_id = ?",
      [id]
    );

    if (newRole === "manager") {
      const mappingValues = assignedBranchIds.map((branch) => [
        id,
        branch,
      ]);

      await connection.query(
        `
          INSERT INTO user_branch_access (user_id, branch_id)
          VALUES ?
        `,
        [mappingValues]
      );
    }

    await connection.commit();

    const updatedUser = await getUserById(id);

    return res.status(200).json({
      success: true,
      message: `${newRole === "manager" ? "Manager" : "User"} updated successfully.`,
      user: updatedUser,
    });
  } catch (error) {
    if (connection) await connection.rollback();

    console.error("Update user error:", error);

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "Username or email already exists.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to update user.",
    });
  } finally {
    if (connection) connection.release();
  }
};

// ACTIVATE / DEACTIVATE USER OR MANAGER
const updateUserStatus = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { status } = req.body;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID.",
      });
    }

    if (!["active", "inactive"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be active or inactive.",
      });
    }

    const user = await getUserById(id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    if (!["user", "manager"].includes(user.role)) {
      return res.status(403).json({
        success: false,
        message: "Admin account status cannot be changed here.",
      });
    }

    await pool.query(
      "UPDATE users SET is_active = ? WHERE id = ?",
      [status === "active" ? 1 : 0, id]
    );

    const updatedUser = await getUserById(id);

    return res.status(200).json({
      success: true,
      message: `${user.role === "manager" ? "Manager" : "User"} ${status} successfully.`,
      user: updatedUser,
    });
  } catch (error) {
    console.error("Update user status error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update user status.",
    });
  }
};

module.exports = {
  createUser,
  getUsers,
  updateUser,
  updateUserStatus,
};
