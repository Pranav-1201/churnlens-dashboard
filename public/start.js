// Runs before the first paint, while the page is still plain HTML.
(function () {
  var page = document.documentElement;
  var choice = null;
  try {
    choice = localStorage.getItem("churnlens-theme"); // the key of src/lib/theme.ts
  } catch (e) {
    // Storage can be blocked; the system preference still works.
  }
  var dark = choice ? choice === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  if (dark) page.classList.add("dark");
  // The HTML holds the answer for the starting inputs. A link with other inputs has another
  // answer, so hide the page until the app has worked it out.
  if (/[?&](value|cost|success|budget)=/.test(location.search)) page.dataset.waiting = "";
})();
