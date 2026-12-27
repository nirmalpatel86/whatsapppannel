// Shared helper for list endpoints: turns req.query.page/limit into a Sequelize
// offset/limit pair, and wraps a findAndCountAll result into a consistent shape
// the frontend's usePaginatedList hook expects everywhere.
function parsePagination(query, { defaultLimit = 20, maxLimit = 1000 } = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

function paginated(rows, count, { page, limit }) {
  return { rows, total: count, page, limit, totalPages: Math.max(1, Math.ceil(count / limit)) };
}

module.exports = { parsePagination, paginated };
