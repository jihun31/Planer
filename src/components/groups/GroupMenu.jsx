import { useEffect, useId, useRef } from 'react';

const itemsOf = (menu) => [...(menu?.querySelectorAll('button:not(:disabled)') || [])];

/**
 * 버튼으로 여닫는 작은 메뉴(설정 ⚙, 계획 ⋯).
 * - 마우스·Enter·Space로 열고, Esc나 메뉴 바깥 누르기·바깥으로 Tab 이동으로 닫는다.
 * - 열리면 첫 항목에 포커스, ↑↓·Home·End로 항목 이동. Esc로 닫으면 여는 버튼으로 포커스를 돌려준다.
 */
export default function GroupMenu({ open, onOpenChange, label, ariaLabel, buttonClassName = 'fg-btn', children }) {
  const wrapRef = useRef(null);
  const menuRef = useRef(null);
  const triggerRef = useRef(null);
  const menuId = useId();
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => { onOpenChangeRef.current = onOpenChange; });

  useEffect(() => {
    if (!open) return undefined;
    itemsOf(menuRef.current)[0]?.focus();
    const onPointerDown = (e) => {
      if (!wrapRef.current?.contains(e.target)) onOpenChangeRef.current(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onOpenChange(false);
      triggerRef.current?.focus();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const items = itemsOf(menuRef.current);
    if (!items.length) return;
    e.preventDefault();
    const at = items.indexOf(document.activeElement);
    const next = e.key === 'Home' ? 0
      : e.key === 'End' ? items.length - 1
        : e.key === 'ArrowDown' ? (at + 1) % items.length
          : (at - 1 + items.length) % items.length;
    items[next].focus();
  };

  // 포커스가 메뉴 밖의 다른 요소로 옮겨 가면 닫는다(항목이 확인 버튼으로 바뀌며 사라진 경우는 relatedTarget이 없어 닫지 않음).
  const onBlur = (e) => {
    if (open && e.relatedTarget && !wrapRef.current?.contains(e.relatedTarget)) onOpenChange(false);
  };

  return (
    <span className="fg-pop" ref={wrapRef} onKeyDown={open ? onKeyDown : undefined} onBlur={onBlur}>
      <button
        ref={triggerRef}
        type="button"
        className={buttonClassName}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => onOpenChange(!open)}
      >
        {label}
      </button>
      {open && (
        <span className="fg-menu" role="menu" id={menuId} ref={menuRef} aria-label={ariaLabel}>
          {children}
        </span>
      )}
    </span>
  );
}
