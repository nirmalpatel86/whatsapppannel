import { useState, useEffect, useCallback } from 'react';
import api from '../../services/api';
import alert from '../../utils/alert';
import { FiPlus, FiTrash2, FiUsers, FiUserPlus, FiChevronDown, FiChevronUp, FiSearch, FiX } from 'react-icons/fi';
import usePaginatedList from '../../hooks/usePaginatedList';
import Pagination from '../../components/Pagination';

const ACCENT = '#3B82F6';

const BmContactGroups = () => {
  const [contacts, setContacts] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [expandedGroup, setExpandedGroup] = useState(null);
  const [groupMembers, setGroupMembers] = useState([]);
  const [showAddMembers, setShowAddMembers] = useState(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedContacts, setSelectedContacts] = useState([]);
  const [form, setForm] = useState({ name: '', description: '' });

  const fetchGroups = useCallback(async (params) => {
    const res = await api.get('/bulkmail/contact-groups', { params });
    return res.data;
  }, []);

  const {
    rows: groups, total, totalPages, page, setPage, limit,
    filters, setFilters, resetFilters, loading, reload,
  } = usePaginatedList(fetchGroups, { initialFilters: { search: '' } });

  useEffect(() => {
    api.get('/bulkmail/contacts?limit=1000').then((res) => setContacts(res.data.contacts || [])).catch(() => alert.error('Failed to load contacts'));
  }, []);

  const createGroup = async () => {
    if (!form.name.trim()) { alert.error('Group name is required'); return; }
    try {
      await api.post('/bulkmail/contact-groups', { name: form.name, description: form.description, contactIds: selectedContacts });
      alert.success('Group created'); setShowCreate(false); setForm({ name: '', description: '' }); setSelectedContacts([]); reload();
    } catch (err) { alert.error(err.response?.data?.error || 'Failed to create group'); }
  };

  const deleteGroup = async (id) => {
    if (!window.confirm('Delete this group?')) return;
    try { await api.delete(`/bulkmail/contact-groups/${id}`); alert.success('Deleted'); if (expandedGroup === id) setExpandedGroup(null); reload(); }
    catch { alert.error('Failed to delete'); }
  };

  const toggleExpand = async (groupId) => {
    if (expandedGroup === groupId) { setExpandedGroup(null); setGroupMembers([]); return; }
    try { const res = await api.get(`/bulkmail/contact-groups/${groupId}/members`); setGroupMembers(res.data.contacts || []); setExpandedGroup(groupId); }
    catch { alert.error('Failed to load members'); }
  };

  const addMembersToGroup = async (groupId) => {
    if (selectedContacts.length === 0) { alert.error('Select contacts first'); return; }
    try {
      await api.post(`/bulkmail/contact-groups/${groupId}/members`, { contactIds: selectedContacts });
      alert.success('Members added'); setShowAddMembers(null); setSelectedContacts([]); setMemberSearch('');
      const res = await api.get(`/bulkmail/contact-groups/${groupId}/members`); setGroupMembers(res.data.contacts || []); reload();
    } catch { alert.error('Failed to add members'); }
  };

  const removeMember = async (groupId, contactId) => {
    try { await api.delete(`/bulkmail/contact-groups/${groupId}/members`, { data: { contactIds: [contactId] } }); alert.success('Removed'); setGroupMembers(prev => prev.filter(c => c.id !== contactId)); reload(); }
    catch { alert.error('Failed to remove'); }
  };

  const toggleContact = (id) => setSelectedContacts(prev => prev.includes(id) ? prev.filter(c => c !== id) : [...prev, id]);
  const filteredContacts = contacts.filter(c => { const q = memberSearch.toLowerCase(); return (c.email?.toLowerCase().includes(q) || c.name?.toLowerCase().includes(q)); });
  const existingIds = groupMembers.map(m => m.id);
  const availableContacts = filteredContacts.filter(c => !existingIds.includes(c.id));

  if (loading && groups.length === 0) return <div style={{ padding: 28, color: '#6b7280' }}>Loading...</div>;

  return (
    <div className="rp-page" style={{ padding: '24px 28px' }}>
      <div className="rp-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: '0 0 4px', color: '#111827', fontSize: 24, fontWeight: 700 }}>Contact Groups</h2>
          <p style={{ margin: 0, fontSize: 15, color: '#6b7280' }}>{total} groups</p>
        </div>
        <button onClick={() => { setShowCreate(true); setSelectedContacts([]); }} style={styles.primaryBtn}><FiPlus size={18} /> New Group</button>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <div className="rp-search" style={styles.searchBox}>
          <FiSearch size={15} color="#9ca3af" />
          <input value={filters.search} onChange={e => setFilters({ ...filters, search: e.target.value })} placeholder="Search groups..." style={styles.searchInput} />
          {filters.search && <button onClick={resetFilters} style={styles.clearIcon}><FiX size={14} /></button>}
        </div>
      </div>

      {showCreate && (
        <div className="rp-modal-overlay" style={styles.modalOverlay} onClick={() => setShowCreate(false)}>
          <div className="rp-modal" style={styles.modal} onClick={e => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#111827' }}>Create Group</h3>
              <button onClick={() => setShowCreate(false)} style={{ ...styles.iconBtn, padding: 6, borderRadius: 8, background: '#f3f4f6' }}><FiX size={18} /></button>
            </div>
            <div style={styles.modalBody}>
              <div className="rp-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                <div><label style={styles.label}>Group Name *</label><input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} style={styles.input} placeholder="e.g. Newsletter Subscribers" /></div>
                <div><label style={styles.label}>Description</label><input value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} style={styles.input} placeholder="Optional" /></div>
              </div>
              <label style={styles.label}>Add Contacts ({selectedContacts.length} selected)</label>
              <div style={styles.contactPicker}>
                <div style={styles.pickerSearch}><FiSearch size={14} color="#9ca3af" /><input value={memberSearch} onChange={e => setMemberSearch(e.target.value)} placeholder="Search contacts..." style={styles.pickerInput} /></div>
                <div style={styles.contactList}>
                  {filteredContacts.map(c => (
                    <label key={c.id} style={styles.contactOption}>
                      <input type="checkbox" checked={selectedContacts.includes(c.id)} onChange={() => toggleContact(c.id)} style={{ accentColor: ACCENT }} />
                      <div style={styles.miniAvatar}>{(c.email || '?')[0].toUpperCase()}</div>
                      <div style={{ flex: 1 }}><div style={{ fontSize: 15, fontWeight: 500, color: '#111827' }}>{c.email}</div><div style={{ fontSize: 13, color: '#9ca3af' }}>{c.name || ''}</div></div>
                    </label>
                  ))}
                  {filteredContacts.length === 0 && <div style={{ padding: 20, textAlign: 'center', color: '#9ca3af', fontSize: 15 }}>No contacts found</div>}
                </div>
              </div>
            </div>
            <div style={styles.modalFooter}>
              <button onClick={() => setShowCreate(false)} style={styles.secondaryBtn}>Cancel</button>
              <button onClick={createGroup} style={styles.primaryBtn}>Create Group</button>
            </div>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {groups.map(group => (
          <div key={group.id} style={styles.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={styles.groupIcon}><FiUsers size={18} /></div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 17, color: '#111827' }}>{group.name}</div>
                  <div style={{ fontSize: 14, color: '#9ca3af' }}>{group.memberCount || 0} contacts{group.description ? ` · ${group.description}` : ''}</div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={() => { setShowAddMembers(showAddMembers === group.id ? null : group.id); setSelectedContacts([]); setMemberSearch(''); toggleExpand(group.id); }} style={styles.actionBtn}><FiUserPlus size={15} /></button>
                <button onClick={() => toggleExpand(group.id)} style={styles.actionBtn}>{expandedGroup === group.id ? <FiChevronUp size={15} /> : <FiChevronDown size={15} />}</button>
                <button onClick={() => deleteGroup(group.id)} style={{ ...styles.actionBtn, color: '#ef4444' }}><FiTrash2 size={15} /></button>
              </div>
            </div>
            {expandedGroup === group.id && (
              <div style={{ marginTop: 16, borderTop: '1px solid #f3f4f6', paddingTop: 12 }}>
                {showAddMembers === group.id && (
                  <div style={{ marginBottom: 16, padding: 12, background: '#f9fafb', borderRadius: 10, border: '1px solid #f3f4f6' }}>
                    <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8, color: '#111827' }}>Add Contacts</div>
                    <div style={styles.pickerSearch}><FiSearch size={14} color="#9ca3af" /><input value={memberSearch} onChange={e => setMemberSearch(e.target.value)} placeholder="Search..." style={styles.pickerInput} /></div>
                    <div style={{ ...styles.contactList, maxHeight: 160 }}>
                      {availableContacts.map(c => (
                        <label key={c.id} style={styles.contactOption}>
                          <input type="checkbox" checked={selectedContacts.includes(c.id)} onChange={() => toggleContact(c.id)} style={{ accentColor: ACCENT }} />
                          <span style={{ fontSize: 15, color: '#111827' }}>{c.email}</span>
                          <span style={{ fontSize: 13, color: '#9ca3af', marginLeft: 'auto' }}>{c.name}</span>
                        </label>
                      ))}
                    </div>
                    <button onClick={() => addMembersToGroup(group.id)} style={{ ...styles.primaryBtn, marginTop: 8, padding: '6px 16px', fontSize: 15 }}>Add {selectedContacts.length} Contact{selectedContacts.length !== 1 ? 's' : ''}</button>
                  </div>
                )}
                {groupMembers.length > 0 ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {groupMembers.map(m => (
                      <div key={m.id} style={styles.memberChip}>
                        <div style={styles.miniAvatar}>{(m.email || '?')[0].toUpperCase()}</div>
                        <div><div style={{ fontSize: 14, fontWeight: 500, color: '#111827' }}>{m.email}</div><div style={{ fontSize: 12, color: '#9ca3af' }}>{m.name}</div></div>
                        <button onClick={() => removeMember(group.id, m.id)} style={{ ...styles.iconBtn, padding: 2 }}><FiX size={12} color="#ef4444" /></button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ padding: 16, textAlign: 'center', color: '#9ca3af', fontSize: 15 }}>No members yet.</div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {total === 0 && !showCreate && (
        <div style={{ textAlign: 'center', padding: 60, color: '#9ca3af' }}>
          <FiUsers size={48} style={{ opacity: 0.3, marginBottom: 12 }} />
          <h3 style={{ color: '#6b7280', margin: '0 0 8px' }}>No groups yet</h3>
          <p style={{ margin: 0, fontSize: 16 }}>
            {filters.search ? 'No groups match this search.' : 'Create a group to organize contacts for email campaigns.'}
          </p>
        </div>
      )}

      <Pagination page={page} totalPages={totalPages} total={total} limit={limit} onPageChange={setPage} accent={ACCENT} />
    </div>
  );
};

const styles = {
  primaryBtn: { display: 'flex', alignItems: 'center', gap: 6, padding: '10px 20px', background: ACCENT, color: '#ffffff', border: 'none', borderRadius: 10, fontWeight: 600, cursor: 'pointer', fontSize: 16, boxShadow: '0 2px 8px rgba(59,130,246,0.25)' },
  searchBox: { display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', background: 'white', borderRadius: 10, border: '1px solid #e5e7eb' },
  searchInput: { border: 'none', outline: 'none', fontSize: 15, width: 200, color: '#111827' },
  clearIcon: { background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', padding: 2 },
  secondaryBtn: { padding: '10px 20px', background: '#f3f4f6', color: '#374151', border: 'none', borderRadius: 10, cursor: 'pointer', fontSize: 16 },
  card: { background: 'white', borderRadius: 14, padding: 20, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', border: '1px solid #e5e7eb' },
  label: { display: 'block', marginBottom: 6, fontWeight: 500, color: '#374151', fontSize: 15 },
  input: { width: '100%', padding: '10px 12px', border: '1px solid #e5e7eb', borderRadius: 10, fontSize: 16, outline: 'none', boxSizing: 'border-box', background: '#f9fafb' },
  groupIcon: { width: 42, height: 42, borderRadius: 10, background: ACCENT, color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  actionBtn: { display: 'flex', alignItems: 'center', padding: 8, background: '#f3f4f6', border: '1px solid #e5e7eb', borderRadius: 8, cursor: 'pointer', color: '#374151' },
  iconBtn: { background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', padding: 4 },
  contactPicker: { border: '1px solid #e5e7eb', borderRadius: 10, overflow: 'hidden' },
  pickerSearch: { display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderBottom: '1px solid #f3f4f6', background: '#f9fafb' },
  pickerInput: { flex: 1, border: 'none', outline: 'none', fontSize: 15, background: 'transparent', color: '#111827' },
  contactList: { maxHeight: 220, overflow: 'auto' },
  contactOption: { display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', cursor: 'pointer', borderBottom: '1px solid #f9fafb', fontSize: 15 },
  miniAvatar: { width: 28, height: 28, borderRadius: '50%', background: '#374151', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: 14, flexShrink: 0 },
  memberChip: { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', background: '#f9fafb', borderRadius: 20, border: '1px solid #e5e7eb' },
  modalOverlay: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, backdropFilter: 'blur(4px)' },
  modal: { background: 'white', borderRadius: 16, width: '100%', maxWidth: 640, boxShadow: '0 20px 60px rgba(0,0,0,0.15)', overflow: 'hidden', maxHeight: '90vh', display: 'flex', flexDirection: 'column' },
  modalHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', padding: '20px 24px', borderBottom: '1px solid #f3f4f6', flexShrink: 0 },
  modalBody: { padding: '20px 24px', overflow: 'auto', flex: 1 },
  modalFooter: { display: 'flex', justifyContent: 'flex-end', gap: 12, padding: '16px 24px', borderTop: '1px solid #f3f4f6', background: '#f9fafb', flexShrink: 0 },
};

export default BmContactGroups;
