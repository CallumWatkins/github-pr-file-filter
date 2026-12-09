// GitHub sends a summary for each file, including diffs it has not rendered.
const PRComparison = (() => {
  function key(url) {
    const range = new URL(url);
    for (const field of [...range.searchParams.keys()]) {
      if (/^file-filters|^show-|^filter(?:$|-)|^q$/.test(field)) range.searchParams.delete(field);
    }
    return range.pathname + range.search;
  }

  function summaries(data, url) {
    const route = data?.payload?.pullRequestsChangesRoute ?? data?.pullRequestsChangesRoute;
    if (!route?.pullRequestUrl || !Array.isArray(route.diffSummaries)) return null;
    const pr = new URL(route.pullRequestUrl, location.origin);
    if (!url.pathname.toLowerCase().startsWith(pr.pathname.toLowerCase() + "/")) return null;
    return new Map(route.diffSummaries.map(file => [file.path, file]));
  }

  function create(notify) {
    let current = "", rows = new Map(), request;
    let sourceScript, initialRows;
    const initialURL = performance.getEntriesByType("navigation")[0]?.name || location.href;
    return {
      get() {
        const url = new URL(location.href);
        const script = document.querySelector('react-app script[data-target="react-app.embeddedData"]');
        if (!script && !document.querySelector("#diff-file-tree-filter, [data-testid='diff-content']")) return rows;
        if (key(url) === current && script === sourceScript) return rows;
        request?.abort();
        current = key(url);
        if (sourceScript !== script) {
          sourceScript = script;
          try { initialRows = script && summaries(JSON.parse(script.textContent), url); }
          catch { initialRows = null; }
        }
        if (initialRows && current === key(initialURL)) {
          rows = initialRows;
          return rows;
        }
        rows = new Map();
        if (!document.querySelector("#diff-file-tree-filter, [data-testid='diff-content']")) return rows;
        // A client-side PR/commit switch can leave the initial HTML payload behind.
        // Request this comparison from GitHub using the signed-in page's own origin.
        const controller = new AbortController();
        request = controller;
        fetch(url.pathname + url.search, {
          signal: controller.signal, credentials: "same-origin",
          headers: {Accept: "application/json", "GitHub-Is-React": "true"}
        }).then(async response => {
          if (!response.ok) return;
          let data;
          if (response.headers.get("content-type")?.includes("json")) {
            data = await response.json();
          } else {
            const html = new DOMParser().parseFromString(await response.text(), "text/html");
            const payload = html.querySelector('react-app script[data-target="react-app.embeddedData"]');
            if (payload) data = JSON.parse(payload.textContent);
          }
          const fresh = summaries(data, url);
          if (fresh && !controller.signal.aborted) { rows = fresh; notify(); }
        }).catch(() => {}); // Rendered file headers still supply individual counts.
        return rows;
      },
      reset() { request?.abort(); current = ""; sourceScript = undefined; initialRows = null; rows.clear(); }
    };
  }

  const headerStats = new WeakMap();
  function readHeader(region) {
    const header = region.querySelector('[data-diff-header-wrapper], .file-header, [class*="diff-file-header"]');
    if (!header) return null;
    const label = [...header.querySelectorAll(".sr-only")].find(el =>
      /\b(?:additions?|deletions?|changes?)\b/i.test(el.textContent) &&
      /\d/.test(el.textContent)
    );
    if (!label) return null;
    const text = label.textContent;
    if (!/\d[\d,]*\s+(?:additions?|deletions?)\b/i.test(text) && !/^\s*0 changes?\b/i.test(text)) return null;
    const cached = headerStats.get(label);
    if (cached?.text === text) return cached.stats;
    const count = word => Number((text.match(new RegExp("([\\d,]+)\\s+" + word, "i"))?.[1] || "0").replaceAll(",", ""));
    const stats = {linesAdded: count("addition"), linesDeleted: count("deletion")};
    headerStats.set(label, {text, stats});
    return stats;
  }

  function select(paths, matchers, inverted) {
    const counts = matchers.map(() => 0);
    const visible = new Set();
    let matched = 0;
    for (const path of paths) {
      let any = false;
      matchers.forEach((matcher, i) => {
        if (matcher.ignores(path)) { counts[i]++; any = true; }
      });
      if (any) matched++;
      if (inverted ? any : !any) visible.add(path);
    }
    return {counts, matched, visible};
  }

  // GitHub's single-file controls wrap around in comparison order.
  function stepFile(order, visible, current, direction) {
    if (!visible.size || !order.length) return null;
    let index = order.indexOf(current);
    if (index < 0) index = direction === 1 ? -1 : 0;
    for (let step = 0; step < order.length; step++) {
      index = (index + direction + order.length) % order.length;
      if (visible.has(order[index])) return order[index];
    }
    return null;
  }

  function totals(paths, metadata, cardStats) {
    let added = 0, removed = 0, missing = 0;
    for (const path of paths) {
      const stats = cardStats.get(path) || metadata.get(path);
      if (!Number.isFinite(stats?.linesAdded) || !Number.isFinite(stats?.linesDeleted)) { missing++; continue; }
      added += stats.linesAdded;
      removed += stats.linesDeleted;
    }
    return {added, removed, missing};
  }
  return {create, readHeader, select, stepFile, totals};
})();
