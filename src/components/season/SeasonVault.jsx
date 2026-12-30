import { useState } from 'react';
import { promoteVaultItem } from '../../features/season/seasonModel.mjs';

// 다음 시즌 보관함: 담기·이름 고치기·삭제, 이번 시즌 퀘스트로 올리기
export default function SeasonVault({ vault, actStats, today, saveBoard }) {
  const [vaultOpen, setVaultOpen] = useState(false);
  const [vaultTitle, setVaultTitle] = useState('');
  const [editingVaultId, setEditingVaultId] = useState(null);
  const [vaultEditTitle, setVaultEditTitle] = useState('');

  const handleAddVault = async e => {
    e.preventDefault();
    if (!vaultTitle.trim()) return;
    const st = actStats[0];
    const saved = await saveBoard((prev, now) => ({
      ...prev,
      vault: [...prev.vault, { id: `v-${now}`, title: vaultTitle.trim(), statId: st?.id || '', emoji: st?.emoji || '✨', color: st?.color || '#6366f1' }],
    }));
    if (!saved) return;
    setVaultTitle('');
  };

  const handlePromoteVault = async (item, tier) => {
    await saveBoard((prev, now) => promoteVaultItem(prev, item.id, { tier, today, now }));
  };

  return (
    <section className="vault-card" aria-label="다음 시즌 보관함">
      <div className="vault-header-bar" onClick={() => setVaultOpen(v => !v)}>
        <span>📦 다음 시즌 보관함 <span className="season-count-pill" style={{ background: '#f1f5f9', color: '#475569' }}>{vault.length}</span></span>
        <span>{vaultOpen ? '접기 ▲' : '펼치기 ▼'}</span>
      </div>
      {vaultOpen && (
        <div className="vault-body">
          <form onSubmit={handleAddVault} style={{ display: 'flex', gap: 6 }}>
            <input
              value={vaultTitle}
              onChange={e => setVaultTitle(e.target.value)}
              placeholder="다음 시즌에 도전할 관심사나 목표 추가…"
              style={{ flex: 1, border: '1px solid var(--border)', borderRadius: 8, padding: '7px 10px', fontSize: '0.84rem' }}
            />
            <button type="submit" className="season-btn-outline">+ 담기</button>
          </form>
          <div className="vault-grid">
            {vault.map(item => (
              <div key={item.id} className="vault-item">
                {editingVaultId === item.id ? (
                  <form
                    onSubmit={e => {
                      e.preventDefault();
                      if (!vaultEditTitle.trim()) return;
                      saveBoard(prev => ({
                        ...prev,
                        vault: prev.vault.map(v => (v.id === item.id ? { ...v, title: vaultEditTitle.trim() } : v)),
                      }));
                      setEditingVaultId(null);
                    }}
                    style={{ display: 'flex', gap: 5 }}
                  >
                    <input value={vaultEditTitle} onChange={e => setVaultEditTitle(e.target.value)} style={{ flex: 1, border: '1px solid var(--border)', borderRadius: 6, padding: '4px 7px', fontSize: '0.82rem' }} />
                    <button type="submit" className="quest-foot-btn">저장</button>
                  </form>
                ) : (
                  <div className="vault-item-top">
                    <span className="vault-item-title">{item.emoji} {item.title}</span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button type="button" className="quest-foot-btn" onClick={() => { setEditingVaultId(item.id); setVaultEditTitle(item.title); }}>✏️</button>
                      <button type="button" className="quest-foot-btn is-danger" onClick={() => window.confirm(`"${item.title}"을(를) 보관함에서 삭제할까요?`) && saveBoard(prev => ({ ...prev, vault: prev.vault.filter(v => v.id !== item.id) }))}>🗑️</button>
                    </div>
                  </div>
                )}
                <div className="vault-item-actions">
                  <button type="button" className="quest-foot-btn" onClick={() => handlePromoteVault(item, 'main')}>⚔️ 메인으로</button>
                  <button type="button" className="quest-foot-btn" onClick={() => handlePromoteVault(item, 'side')}>🌿 사이드로</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
