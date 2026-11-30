/**
 * "Skip to content", first in the page, shown on focus: moves focus to the
 * page's `<main id="main" tabIndex={-1}>`. It moves focus itself rather than
 * following the hash: a hash navigation clears the route's action data (an
 * account form's error, or its "check your email" code box). Without
 * JavaScript the link still works.
 */
export function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only z-50 rounded-field bg-base-100 px-4 py-2 font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      onClick={(e) => {
        const main = document.getElementById("main");
        if (!main) return;
        e.preventDefault();
        main.focus();
      }}
    >
      Skip to content
    </a>
  );
}
