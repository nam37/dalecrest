// Enhance the same snapshot that supplied the readable HTML, without a second request.
export function initialPage() {
  const script = document.getElementById('initial-page');
  if (!script) return null;
  const data = JSON.parse(script.textContent);
  script.remove();
  return data;
}
