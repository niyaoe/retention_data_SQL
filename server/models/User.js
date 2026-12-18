
const { pool } = require("../config/db");

const mapBranch = (row) => ({
  id: row.branch_id,
  _id: row.branch_id,
  branchName: row.branch_name,
  locationCode: row.location_code,
  branchShort: row.branch_short,
});

const mapUser = (row, includePassword = false) => {
  if (!row) return null;

  const branch = row.branch_id
    ? {
        id: row.branch_id,
        _id: row.branch_id,
        branchName: row.branch_name,
        locationCode: row.location_code,
        branchShort: row.branch_short,
      }
    : null;

  return {
    id: row.id,
    _id: row.id,
    username: row.username,
    name: row.full_name,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,

    // Preserve existing single-branch property
    branchId: branch,

    // Additional branch access properties
    branches: branch ? [branch] : [],
    branchIds: branch ? [Number(branch.id)] : [],

    // Admin has access to every branch
    hasAllBranches: row.role === "admin",

    status: Number(row.is_active) === 1 ? "active" : "inactive",
    isActive: Number(row.is_active) === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,

    ...(includePassword && {
      password: row.password_hash,
    }),
  };
};

const USER_SELECT = `
  SELECT
    u.id,
    u.username,
    u.email,
    u.password_hash,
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
`;

const loadUserBranches = async (user) => {
  if (!user) return null;

  // Admin can access all branches.
  if (user.role === "admin") {
    user.branches = [];
    user.branchIds = [];
    user.hasAllBranches = true;
    return user;
  }

  // Normal users retain their existing single branch.
  if (user.role === "user") {
    user.branches = user.branchId ? [user.branchId] : [];
    user.branchIds = user.branchId
      ? [Number(user.branchId.id)]
      : [];
    user.hasAllBranches = false;

    return user;
  }

  // Managers receive their assigned branches.
  if (user.role === "manager") {
    const [rows] = await pool.query(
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
          AND b.is_active = 1
        ORDER BY b.branch_name ASC
      `,
      [user.id]
    );

    user.branches = rows.map(mapBranch);
    user.branchIds = user.branches.map(
      (branch) => Number(branch.id)
    );
    user.hasAllBranches = false;

    return user;
  }

  return user;
};

const findByEmail = async (email) => {
  const [rows] = await pool.query(
    `${USER_SELECT} WHERE LOWER(u.email) = ? LIMIT 1`,
    [email.trim().toLowerCase()]
  );

  const user = mapUser(rows[0], true);

  return loadUserBranches(user);
};

const findById = async (id) => {
  const [rows] = await pool.query(
    `${USER_SELECT} WHERE u.id = ? LIMIT 1`,
    [id]
  );

  const user = mapUser(rows[0]);

  return loadUserBranches(user);
};

module.exports = {
  findByEmail,
  findById,
};
