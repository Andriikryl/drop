// Runs before first paint (kept external because the CSP only allows same-origin scripts).
// Marks the page as JS-enabled and decides whether to show the preloader (home, first visit per session).
(function () {
  var r = document.documentElement;
  r.classList.add('js');
  try {
    if (
      location.pathname === '/' &&
      !sessionStorage.getItem('seen') &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      r.classList.add('preload');
    }
  } catch (e) {}
})();
