// expect: no-restricted-properties
export function render(element: HTMLElement, markup: string): void {
  element.innerHTML = markup;
}
