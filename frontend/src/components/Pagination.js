import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';

// Shared pager for every paginated list page. `accent` lets each panel keep its
// own brand color (WhatsApp green, SMS/BulkMail blue) on the active page button.
const Pagination = ({ page, totalPages, total, limit, onPageChange, accent = '#3B82F6' }) => {
  if (totalPages <= 1) return null;

  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);

  const pageNumbers = () => {
    const nums = [];
    const span = 2;
    for (let p = Math.max(1, page - span); p <= Math.min(totalPages, page + span); p++) nums.push(p);
    return nums;
  };

  return (
    <div style={styles.wrap}>
      <span style={styles.info}>Showing {from}-{to} of {total}</span>
      <div style={styles.controls}>
        <button
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          style={{ ...styles.btn, opacity: page <= 1 ? 0.4 : 1, cursor: page <= 1 ? 'default' : 'pointer' }}
        ><FiChevronLeft size={16} /></button>
        {pageNumbers()[0] > 1 && <span style={styles.ellipsis}>…</span>}
        {pageNumbers().map((p) => (
          <button
            key={p}
            onClick={() => onPageChange(p)}
            style={{
              ...styles.btn,
              background: p === page ? accent : '#fff',
              color: p === page ? '#fff' : '#374151',
              borderColor: p === page ? accent : '#e5e7eb',
            }}
          >{p}</button>
        ))}
        {pageNumbers()[pageNumbers().length - 1] < totalPages && <span style={styles.ellipsis}>…</span>}
        <button
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          style={{ ...styles.btn, opacity: page >= totalPages ? 0.4 : 1, cursor: page >= totalPages ? 'default' : 'pointer' }}
        ><FiChevronRight size={16} /></button>
      </div>
    </div>
  );
};

const styles = {
  wrap: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginTop: 20, padding: '12px 0' },
  info: { fontSize: 14, color: '#6b7280' },
  controls: { display: 'flex', alignItems: 'center', gap: 6 },
  btn: { minWidth: 34, height: 34, padding: '0 8px', border: '1px solid #e5e7eb', borderRadius: 8, background: '#fff', fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  ellipsis: { color: '#9ca3af', padding: '0 4px' },
};

export default Pagination;
