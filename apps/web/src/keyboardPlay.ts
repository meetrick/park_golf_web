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
