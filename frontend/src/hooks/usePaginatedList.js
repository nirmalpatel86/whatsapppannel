import { useState, useEffect, useCallback, useRef } from 'react';

// Shared list-fetching hook: owns page/limit/filters state, debounces filter
// changes, resets to page 1 whenever a filter changes, and calls fetchFn with
// { page, limit, ...filters }. fetchFn must return { rows, total, totalPages }
// (the shape backend/utils/pagination.js's `paginated()` produces).
export default function usePaginatedList(fetchFn, { initialFilters = {}, limit = 20, debounceMs = 350 } = {}) {
  const [page, setPage] = useState(1);
  const [filters, setFiltersState] = useState(initialFilters);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);
  const debounceRef = useRef(null);
  const fetchFnRef = useRef(fetchFn);
  fetchFnRef.current = fetchFn;

  const setFilters = useCallback((next) => {
    setFiltersState((prev) => (typeof next === 'function' ? next(prev) : next));
  }, []);

  const resetFilters = useCallback(() => setFiltersState(initialFilters), [initialFilters]);

  const reload = useCallback(() => setReloadTick((t) => t + 1), []);

  const filtersKey = JSON.stringify(filters);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setPage(1), debounceMs);
    return () => clearTimeout(debounceRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtersKey]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchFnRef.current({ page, limit, ...filters })
      .then((res) => {
        if (!active) return;
        setRows(res.rows || []);
        setTotal(res.total ?? (res.rows || []).length);
        setTotalPages(res.totalPages || 1);
      })
      .catch(() => { if (active) { setRows([]); setTotal(0); setTotalPages(1); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, limit, filtersKey, reloadTick]);

  return { rows, total, totalPages, page, setPage, limit, filters, setFilters, resetFilters, loading, reload };
}
