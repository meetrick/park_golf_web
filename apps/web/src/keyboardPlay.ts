function hasClosest(target: EventTarget | null): target is Element {
  return Boolean(target && typeof (target as Element).closest === 'function');
}

/** 포커스된 폼·버튼에서 Enter/Space는 해당 컨트롤만 활성화하고 샷 단축키는 무시한다. */
export function shouldIgnorePlayShortcut(target: EventTarget | null): boolean {
  if (!hasClosest(target)) {
    return false;
  }
  return Boolean(
    target.closest(
      'button, input, select, textarea, option, [role="button"], [contenteditable="true"]',
    ),
  );
}

/** 슬라이더·입력에 포커스면 화살표는 브라우저 기본 동작을 살린다. */
export function shouldIgnoreAimShortcut(target: EventTarget | null): boolean {
  if (!hasClosest(target)) {
    return false;
  }
  return Boolean(target.closest('input, select, textarea, [contenteditable="true"]'));
}

/** 플레이 화면이 아니면 샷·조준 단축키를 쓰지 않는다. */
export function isPlayScreenShortcutAllowed(screen: string): boolean {
  return screen === 'play';
}
