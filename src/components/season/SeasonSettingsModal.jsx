import { useState } from 'react';
import { CompassFields } from './SeasonCompass';
import { FocusStatPicker, SeasonPeriodFields } from './SeasonFormFields';

// 시즌 이름·기간·집중 분야·나침반 고치기. onFinish는 시즌 마무리 창으로 넘어간다.
export default function SeasonSettingsModal({ season, actStats, focusCompass, failure, saveBoard, onFinish, onClose }) {
  const [sForm, setSForm] = useState(() => {
    const { title, startDate, endDate, focusStatIds, compass } = season;
    return { title, startDate, endDate, focusStatIds: focusStatIds || [], compass };
  });

  const handleSaveSeasonSettings = async e => {
    e.preventDefault();
    if (!sForm.title.trim()) return;
    const saved = await saveBoard('updateSeason', { ...sForm, number: season.number || 1, title: sForm.title.trim() });
    if (!saved) return;
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <form className="modal-box" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()} onSubmit={handleSaveSeasonSettings}>
        <div className="modal-hdr">
          <span className="modal-ttl">⚙️ 시즌 설정</span>
          <button type="button" className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-bdy" style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '72vh', overflowY: 'auto' }}>
          <SeasonPeriodFields form={sForm} setForm={setSForm} />
          <FocusStatPicker stats={actStats} value={sForm.focusStatIds} onChange={focusStatIds => setSForm(f => ({ ...f, focusStatIds }))} />
          <CompassFields form={sForm} setForm={setSForm} autoFocus={focusCompass} />
          {failure && <p role="alert" className="habit-error">{failure}</p>}
        </div>
        <div className="modal-ftr">
          <button type="button" className="season-btn-outline" style={{ marginRight: 'auto' }} onClick={onFinish}>🏁 시즌 마무리</button>
          <button type="button" className="season-btn-outline" onClick={onClose}>취소</button>
          <button type="submit" className="season-btn-primary">저장</button>
        </div>
      </form>
    </div>
  );
}
