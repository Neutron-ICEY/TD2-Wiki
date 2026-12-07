let observer;

/** Allocate a picker thumbnail when its cell enters the visible scroll area.
 * Disconnect on filtering and drawer teardown. Reinserted cells keep their image. */
export function pickerArt(makeImage) {
  const name = 'td2-picker-art';
  if (!customElements.get(name)) {
    customElements.define(name, class extends HTMLElement {
      connectedCallback() {
        if (this.firstChild) return;
        observer ??= new IntersectionObserver(entries => {
          for (const {target, isIntersecting} of entries) {
            if (!isIntersecting || !target.isConnected) continue;
            const factory = target.makeImage;
            if (!factory) continue;
            target.append(factory());
            delete target.makeImage;
            observer.unobserve(target);
          }
        });
        observer.observe(this);
      }
      disconnectedCallback() { observer?.unobserve(this); }
    });
  }
  const cell = document.createElement(name);
  cell.makeImage = makeImage;
  return cell;
}
