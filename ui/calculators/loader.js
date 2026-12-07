const glyphs = {
  native: `<svg viewBox="0 0 120 120" aria-hidden="true">
            <circle class="td2-nl-track" cx="60" cy="60" r="38.4"></circle>
            <circle class="td2-nl-inner" cx="60" cy="60" r="20.4" pathLength="360"></circle>
            <circle class="td2-nl-outline" cx="60" cy="60" r="52.8"></circle>
            <circle class="td2-nl-accent" cx="60" cy="60" r="55.2" pathLength="360"></circle>
          </svg>
          <span class="td2-nl-sweep-wrap" aria-hidden="true">
            <svg viewBox="0 0 120 120">
              <circle class="td2-nl-sweep" cx="60" cy="60" r="38.4" pathLength="360"></circle>
            </svg>
          </span>`,
  ring: `<svg viewBox="0 0 100 100" aria-hidden="true">
            <circle class="td2-rl-track" cx="50" cy="50" r="33.6"></circle>
            <circle class="td2-rl-sweep" cx="50" cy="50" r="44.4" pathLength="360"></circle>
          </svg>`,
};

export function defineLoader() {
  if (customElements.get('td2-loading')) return;
  customElements.define('td2-loading', class extends HTMLElement {
    connectedCallback() {
      const variant = this.getAttribute('variant') || 'compact';
      this.classList.add('td2-loader', 'td2-loader--' + variant);
      this.setAttribute('aria-hidden', 'true');
      this.innerHTML = glyphs[variant] || '';
      this.classList.add('is-paused');
      this.updateMotion = () => this.classList.toggle('is-paused', document.hidden || !this.visible);
      this.observer = new IntersectionObserver(([entry]) => {
        this.visible = entry.isIntersecting;
        this.updateMotion();
      });
      this.observer.observe(this);
      document.addEventListener('visibilitychange', this.updateMotion);
    }

    disconnectedCallback() {
      this.observer.disconnect();
      document.removeEventListener('visibilitychange', this.updateMotion);
      this.visible = false;
    }
  });
}
