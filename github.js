// Adapter for GitHub's React Files changed view and its classic file-filter menu.
const PRFileView = (() => {
  const previousFileButton = '[data-telemetry-action="pull_requests.review.view_previous"]';
  const nextFileButton = '[data-telemetry-action="pull_requests.review.view_next"]';
  const treeSelector = '[role="tree"][aria-label="File Tree" i]';
  const cardSelector = '[role="region"][id^="diff-"], .js-file[id^="diff-"], [data-index][data-path-digest]';

  function controls() {
    const button = document.querySelector('#diff-file-tree-filter button[aria-haspopup]');
    if (button) {
      const label = button.getAttribute("aria-labelledby");
      const menu = button.getAttribute("aria-expanded") === "true" &&
        [...document.querySelectorAll('[role="menu"]')].find(item =>
          [label, button.id].some(id => id && item.getAttribute("aria-labelledby") === id) ||
          (item.id && item.id === button.getAttribute("aria-controls"))
        );
      return {button, mount: menu?.parentElement || null};
    }
    const details = document.querySelector('file-filter details');
    return {
      button: details?.querySelector("summary"),
      mount: details?.open ? details.querySelector(".SelectMenu-list") : null
    };
  }

  function isNativeHidden(node) {
    return node.hidden || node.classList.contains("d-none") ||
      node.getAttribute("aria-hidden") === "true" || node.style.display === "none";
  }

  function updateViewedCount(toolbar, count) {
    const value = count.toLocaleString();
    const label = value + (count === 1 ? " visible file" : " visible files");
    for (const progress of toolbar.querySelectorAll('[class*="ProgressContainer"]')) {
      const total = progress.querySelector(':scope > [class*="FilesCountText"] + [class*="FilesCountText"]');
      if (!total) continue;
      if (total.dataset.prffVisibleCount !== value) total.dataset.prffVisibleCount = value;
      const narration = progress.nextElementSibling;
      if (narration?.matches(".sr-only") && narration.dataset.prffVisibleLabel !== label) {
        narration.dataset.prffVisibleLabel = label;
      }
    }
  }

  function read(cache, metadata) {
    const tree = document.querySelector(treeSelector) || document.querySelector("file-tree");
    const classic = !!document.querySelector("diff-layout file-tree");
    const singleFileButton = document.querySelector(nextFileButton);
    const search = document.querySelector("#diff-file-tree-filter input, #file-tree-filter-field");
    const eligible = new Set();
    const files = new Map();
    const folders = [];
    const stats = new Map();
    const cards = new Map();
    const closed = new Map();
    const signature = location.pathname + location.search + "\n" + (search?.value || "");
    if (signature !== cache.signature) {
      cache.paths.clear();
      cache.signature = signature;
    }

    for (const row of tree?.querySelectorAll('[role="treeitem"]') || []) {
      if (row.matches('[data-tree-entry-type="directory"]') ||
          (!classic && row.hasAttribute("aria-expanded"))) {
        folders.push(row);
        if (!classic && row.getAttribute("aria-expanded") === "false") closed.set(row.id, row);
        continue;
      }
      const path = classic ? row.querySelector("[data-filterable-item-text]")?.textContent : row.id;
      if (!path) continue;
      files.set(row, path);
      const anchor = row.querySelector('a[href*="#diff-"]')?.hash.slice(1);
      if (anchor) cache.anchors.set(anchor, path);
      if (!isNativeHidden(row)) eligible.add(path);
    }

    for (const region of document.querySelectorAll(cardSelector)) {
      // Virtualised rows wrap the labelled region. Process the outer row once.
      const wrapper = region.closest("[data-index][data-path-digest]") ||
        region.closest('[class*="diffEntry__"]') || region;
      if (cards.has(wrapper)) continue;
      const id = region.dataset.pathDigest ? "diff-" + region.dataset.pathDigest : region.id;
      const heading = region.querySelector("h3 code, h3 a");
      const path = cache.anchors.get(id) || region.getAttribute("data-tagsearch-path") ||
        heading?.textContent?.replace(/^\u200e|\u200e$/g, "");
      if (!path) continue;
      cache.anchors.set(id, path);
      cards.set(wrapper, path);
      if (!metadata.has(path) || classic) {
        const change = PRComparison.readHeader(region);
        if (change) stats.set(path, change);
      }
      // Classic search may narrow just the tree, leaving all diff cards mounted.
      if (!classic && !(tree && singleFileButton) && !isNativeHidden(region) && !isNativeHidden(wrapper)) eligible.add(path);
      if (classic && !tree && !isNativeHidden(region)) eligible.add(path);
    }

    // Collapsing a React folder unmounts its children. Keep its previously
    // indexed files while it is closed, even if the diff list is virtualised.
    // On a direct visit with the sidebar hidden or folders already collapsed,
    // the initial comparison supplies the files that have never had a DOM row.
    const params = new URLSearchParams(location.search);
    const extensions = params.getAll("file-filters[]");

    const list = document.querySelector('[data-testid="progressive-diffs-list"]');
    const allCardsMounted = !!list && !list.querySelector("[data-index][data-path-digest]") &&
      Array.from(list.children).every(child => cards.has(child));
    const candidateFiles = allCardsMounted ? new Set() : new Set(cache.paths);
    if (!allCardsMounted && (closed.size || !tree)) {
      const query = (search?.value || params.get("filter") || "").trim().toLowerCase();
      for (const file of metadata.values()) {
        if (query && !file.path.toLowerCase().includes(query)) continue;
        const name = file.path.slice(file.path.lastIndexOf("/") + 1);
        const dot = name.lastIndexOf(".");
        const ext = dot < 0 ? "No extension" : dot === 0 ? "dotfile" : name.slice(dot);
        if (extensions.length && !extensions.includes(ext)) continue;
        if (params.get("show-viewed-files") === "false" && file.markedAsViewed) continue;
        if (params.get("show-deleted-files") === "false" && file.changeType === "DELETED") continue;
        if (params.get("show-vendored-files") === "false" && file.isVendored) continue;
        if (params.get("show-only-manifest-files") === "true" && !file.isManifestFile) continue;
        if (params.get("show-only-owned-files") === "true" && !file.isCodeowner) continue;
        candidateFiles.add(file.path);
      }
    }
    if (closed.size || !tree) {
      for (const path of candidateFiles) {
        let dir = path;
        if (!tree) eligible.add(path);
        while (dir.includes("/")) {
          dir = dir.slice(0, dir.lastIndexOf("/"));
          if (closed.has(dir)) { eligible.add(path); break; }
        }
      }
    }
    cache.paths = new Set(eligible);
    return {eligible, files, folders, cards, classic, stats, singleFileButton};
  }

  function visibleDirectories(paths) {
    const directories = new Set();
    for (const path of paths) {
      let slash = path.lastIndexOf("/");
      while (slash >= 0) {
        const directory = path.slice(0, slash);
        if (directories.has(directory)) break;
        directories.add(directory);
        slash = path.lastIndexOf("/", slash - 1);
      }
    }
    return directories;
  }

  function apply(view, visible, filtering) {
    const hidden = new Set();
    if (filtering) {
      if (!visible.size) {
        // A virtual list reserves space for off-screen rows even if all
        // currently mounted rows have zero height.
        const virtualList = document.querySelector('[data-index][data-path-digest]')?.parentElement;
        if (virtualList) hidden.add(virtualList);
      }
      for (const [node, path] of view.files) if (!visible.has(path)) hidden.add(node);
      for (const [node, path] of view.cards) if (!visible.has(path)) hidden.add(node);
      const keepFolders = visibleDirectories(visible);
      // Classic compound folder rows have no path attribute. Walk the tree
      // ancestors of surviving leaves, including leaves in collapsed groups.
      const classicAncestors = new Set();
      if (view.classic) {
        for (const [node, path] of view.files) {
          if (!visible.has(path)) continue;
          let folder = node.parentElement.closest('[data-tree-entry-type="directory"]');
          while (folder && !classicAncestors.has(folder)) {
            classicAncestors.add(folder);
            folder = folder.parentElement.closest('[data-tree-entry-type="directory"]');
          }
        }
      }
      for (const folder of view.folders) {
        if (!(view.classic ? classicAncestors.has(folder) : keepFolders.has(folder.id))) hidden.add(folder);
      }
    }
    // Only our own attribute changes. Native filters and user collapse state survive.
    for (const node of document.querySelectorAll("[data-prff-hidden]")) {
      if (!hidden.has(node)) node.removeAttribute("data-prff-hidden");
    }
    for (const node of hidden) {
      if (!node.hasAttribute("data-prff-hidden")) node.setAttribute("data-prff-hidden", "");
    }
  }
  function singleFileNavigation() {
    let state, lastVisible;
    let emptyMessage;

    function reset() {
      state = lastVisible = null;
      emptyMessage?.remove();
      emptyMessage = null;
      for (const button of document.querySelectorAll("[data-prff-disabled]")) {
        button.disabled = false;
        button.removeAttribute("data-prff-disabled");
      }
    }

    function destination(from, direction) {
      const path = PRComparison.stepFile(state.order, state.visible, from, direction);
      return path && state.fragments.get(path);
    }

    // Native toolbar clicks can go directly to their final destination. File
    // links are also valid when their tree row is inside a collapsed folder.
    document.addEventListener("click", event => {
      if (!state?.hidesFiles || event.defaultPrevented || !(event.target instanceof Element)) return;
      const button = event.target.closest(previousFileButton + ", " + nextFileButton);
      if (!button) return;
      const current = state.hashPath();
      const fragment = destination(current, button.matches(previousFileButton) ? -1 : 1);
      if (!fragment) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (state.visible.size > 1) location.hash = fragment;
    }, true);

    function update(view, visible, anchors, metadata, filtering) {
      const next = view.singleFileButton;
      if (!next || !filtering || !view.eligible.size) {
        if (state) reset();
        return;
      }
      const order = new Set();
      for (const path of metadata.keys()) if (view.eligible.has(path)) order.add(path);
      for (const path of view.eligible) order.add(path);
      const fragments = new Map();
      for (const [anchor, path] of anchors) fragments.set(path, "#" + anchor);
      const mounted = view.cards.values().next().value;
      const hashPath = () => {
        const path = anchors.get(location.hash.match(/^#(diff-[a-f0-9]{64})/)?.[1]);
        // A native search can leave a hash pointing outside its new file list.
        return view.eligible.has(path) ? path : mounted || path;
      };
      state = {order: [...order], visible, fragments, hashPath, hidesFiles: visible.size < view.eligible.size};
      for (const button of [next, document.querySelector(previousFileButton)]) {
        if (!button) continue;
        if (visible.size <= 1 && !button.disabled) {
          button.setAttribute("data-prff-disabled", "");
          button.disabled = true;
        } else if (visible.size > 1 && button.hasAttribute("data-prff-disabled")) {
          button.disabled = false;
          button.removeAttribute("data-prff-disabled");
        }
      }
      if (visible.size === 0) {
        if (!emptyMessage) {
          emptyMessage = document.createElement("p");
          emptyMessage.className = "prff-empty";
          emptyMessage.setAttribute("role", "status");
          emptyMessage.textContent = "No files in this filtered view.";
        }
        const bar = next.closest("section");
        if (bar && bar.nextElementSibling !== emptyMessage) bar.after(emptyMessage);
        return;
      }
      emptyMessage?.remove();
      // GitHub itself handles J/K, including its shortcut preferences and input
      // focus rules. If it lands on a hidden neighbour, follow it in the same
      // direction. The replacement keeps that intermediate file out of history.
      const current = hashPath();
      if (visible.has(current)) { lastVisible = current; return; }
      let direction = 1;
      if (lastVisible && lastVisible !== current &&
          PRComparison.stepFile(state.order, view.eligible, lastVisible, -1) === current) direction = -1;
      const fragment = destination(current, direction);
      if (fragment && location.hash !== fragment) location.replace(fragment);
    }
    return {update, reset};
  }

  return {controls, read, apply, singleFileNavigation, updateViewedCount};
})();
