export function enableCopyButtons() {
  for (const button of document.querySelectorAll('button[data-copy]')) {
    const code = document.getElementById(button.getAttribute('data-copy') ?? '');
    if (!code) continue;
    const label = button.getAttribute('aria-label') ?? 'Copy';
    let timer;
    button.addEventListener('click', async () => {
      let message;
      try {
        await navigator.clipboard.writeText(code.textContent ?? '');
        message = 'Copied';
      } catch {
        const range = document.createRange();
        range.selectNodeContents(code);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        message = 'Copy manually';
      }
      button.setAttribute('data-feedback', message);
      button.setAttribute('aria-label', message);
      clearTimeout(timer);
      timer = setTimeout(() => {
        button.removeAttribute('data-feedback');
        button.setAttribute('aria-label', label);
      }, 1800);
    });
  }
}
