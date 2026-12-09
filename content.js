(() => {
  let scope, currentRoute, settings, matchers = [], editor, lineBadge, frame;
  let cache = newCache();
  let keyGeneration = 0;
  const comparison = PRComparison.create(schedule);
  const singleFile = PRFileView.singleFileNavigation();
  const observer = new MutationObserver(records => {
    // Ignore our own DOM edits, plus diff-line text changes. New review rows,
    // overlay mounts and native visibility changes trigger one batched update.
    const relevant = records.some(r => {
      const el = r.target.nodeType === Node.ELEMENT_NODE ? r.target : r.target.parentElement;
      if (!el || el.closest(".prff-panel, .prff-lines")) return false;
      if (r.type === "childList") {
        const changed = [...r.addedNodes, ...r.removedNodes];
        return changed.some(n => n.nodeType === Node.ELEMENT_NODE && !n.matches(".prff-panel, .prff-lines"));
      }
      return !!el.closest('[role="tree"], file-filter, #diff-file-tree-filter, [role="menu"], .js-file, [data-diff-header-wrapper]');
    });
    if (relevant) schedule();
  });

  function newCache() { return {signature: "", paths: new Set(), anchors: new Map()}; }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; refresh(); });
  }
  function updateSettings(value) {
    const rules = Array.isArray(value?.rules) ? value.rules.filter(p => typeof p === "string" && p) : [];
    settings = {rules, inverted: rules.length > 0 && value?.inverted === true, paused: value?.paused === true};
    matchers = rules.map(p => PRFilePatterns.create({ignorecase: false}).add(p));
    schedule();
  }
  function cleanup() {
    singleFile.reset();
    editor?.panel.remove(); editor = null;
    lineBadge?.remove(); lineBadge = null;
    for (const el of document.querySelectorAll("[data-prff-visible-count], [data-prff-visible-label]")) {
      delete el.dataset.prffVisibleCount; delete el.dataset.prffVisibleLabel;
    }
    for (const el of document.querySelectorAll("[data-prff-hidden], [data-prff-active]")) {
      el.removeAttribute("data-prff-hidden"); el.removeAttribute("data-prff-active");
    }
  }
  function route() {
    const match = location.pathname.match(/^\/([^/]+\/[^/]+)\/pull\/\d+\/(?:files|changes)(?:\/|$)/);
    const key = match && "review-filter:" + match[1].toLowerCase();
    if (currentRoute !== location.pathname) {
      currentRoute = location.pathname;
      cleanup(); cache = newCache(); comparison.reset();
    }
    if (scope !== key) {
      const generation = ++keyGeneration;
      scope = key; settings = null;
      observer.disconnect();
      if (!key) return;
      observer.observe(document.documentElement, {childList:true, subtree:true, attributes:true,
        attributeFilter:["class", "hidden", "open", "aria-expanded", "aria-checked", "aria-hidden", "data-path-digest"]});
      chrome.storage.local.get(key).then(data => {
        if (generation === keyGeneration && settings === null) updateSettings(data[key]);
      });
    }
    if (key) schedule();
  }

  function refresh() {
    if (currentRoute !== location.pathname) { route(); return; }
    if (!scope || !settings) return;
    const {button, mount} = PRFileView.controls();
    const metadata = comparison.get();
    for (const row of metadata.values()) cache.anchors.set("diff-" + row.pathDigest, row.path);
    const view = PRFileView.read(cache, metadata);
    const selection = PRComparison.select(view.eligible, matchers, settings.inverted);
    const filtering = matchers.length > 0 && !settings.paused;
    const visible = filtering ? selection.visible : view.eligible;
    PRFileView.apply(view, visible, filtering);
    singleFile.update(view, visible, cache.anchors, metadata, filtering);
    button?.toggleAttribute("data-prff-active", visible.size < view.eligible.size);

    if (mount) {
      if (!editor || editor.panel.parentElement !== mount) {
        editor?.panel.remove();
        const key = scope;
        editor = PRFilePanel.create(async edit => {
          if (key !== scope) throw new Error("Open this repository’s filter menu again.");
          const result = await chrome.runtime.sendMessage({...edit, key});
          if (!result || result.error) throw new Error(result?.error || "Could not save this change.");
        });
        mount.append(editor.panel);
      }
      editor.render(settings, selection.counts, selection.matched);
    } else if (editor) { editor.panel.remove(); editor = null; }

    const wholePrStats = document.getElementById("diffstat");
    const toolbar = document.querySelector("#changes-selector-button")?.closest("section") ||
      document.querySelector("file-filter")?.parentElement;
    if (toolbar) PRFileView.updateViewedCount(toolbar, visible.size);
    if (!wholePrStats && !toolbar) return;
    if (!lineBadge) {
      lineBadge = document.createElement("span"); lineBadge.className = "prff-lines";
      lineBadge.setAttribute("role", "status");
    }
    if (wholePrStats && lineBadge.nextElementSibling !== wholePrStats) wholePrStats.before(lineBadge);
    else if (!wholePrStats && lineBadge.parentElement !== toolbar) toolbar.append(lineBadge);
    PRFilePanel.updateLines(lineBadge, visible.size, PRComparison.totals(visible, metadata, view.stats));
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (scope && area === "local" && changes[scope]) updateSettings(changes[scope].newValue);
  });
  document.addEventListener("input", event => {
    if (scope && event.target.matches("#diff-file-tree-filter input, #file-tree-filter-field")) schedule();
  });
  window.navigation?.addEventListener("currententrychange", route);
  window.addEventListener("popstate", route);
  for (const event of ["turbo:load", "turbo:render", "pjax:end"]) document.addEventListener(event, route);
  route();
})();
