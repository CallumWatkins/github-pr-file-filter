const PRFilePanel = (() => {
  function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = text;
    return el;
  }

  function button(label, title) {
    const el = element("button", "prff-button", label);
    el.type = "button";
    if (title) el.setAttribute("aria-label", title);
    return el;
  }

  function create(onEdit) {
    const panel = element("section", "prff-panel");
    panel.setAttribute("aria-label", "Repository file filters");
    const heading = element("strong", "prff-title", "Repository file filters");
    const header = element("div", "prff-heading");
    const pausedStatus = element("span", "prff-paused-label", "Paused");
    pausedStatus.hidden = true;
    const pause = button("", "Pause custom filters");
    pause.classList.add("prff-pause");
    header.append(heading, pausedStatus, pause);
    const list = element("div", "prff-rules");
    const form = element("form", "prff-form");
    const input = element("input", "prff-input");
    input.type = "text";
    input.placeholder = "*.test.ts or __tests__/";
    input.setAttribute("aria-label", "File pattern");
    input.spellcheck = false;
    input.autocomplete = "off";
    const save = button("Add");
    const cancel = button("Cancel");
    cancel.hidden = true;
    const error = element("div", "prff-error");
    error.setAttribute("role", "alert");
    const invert = button("Show only matches");
    invert.classList.add("prff-invert");
    const total = element("span", "prff-total");
    const footer = element("div", "prff-footer");
    footer.append(invert, total);
    form.append(input, save, cancel);
    panel.append(header, list, form, error, footer);
    let editing = null, lastRules = "", currentSettings, busy = false;
    function stopEditing() {
      editing = null; input.value = ""; save.textContent = "Add"; cancel.hidden = true;
      error.textContent = "";
    }
    async function commit(edit) {
      if (busy) return false;
      error.textContent = ""; busy = true;
      try { await onEdit(edit); return true; }
      catch (e) { error.textContent = e.message; return false; }
      finally { busy = false; }
    }
    // The panel lives in GitHub's DOM, where any page script can dispatch
    // events at it. Rules change only on real key presses and clicks.
    const trusted = handler => event => { if (event.isTrusted) handler(event); };
    async function submit() {
      const pattern = input.value.trim();
      if (!pattern) { input.focus(); return; }
      if (await commit({action: "save", pattern, previous: editing})) { stopEditing(); input.focus(); }
    }
    // requestSubmit() raises a trusted submit event without any user input, so
    // saving listens for the Enter key and the button click that precede it.
    form.addEventListener("submit", event => event.preventDefault());
    input.addEventListener("keydown", trusted(event => {
      if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); submit(); }
    }));
    save.onclick = trusted(submit);
    cancel.onclick = trusted(() => { stopEditing(); input.focus(); });
    invert.onclick = trusted(() => commit({action: "invert", value: !currentSettings.inverted}));
    pause.onclick = trusted(() => commit({action: "pause", value: !currentSettings.paused}));
    // Let the native overlay handle Escape and Tab. Keep its typeahead and
    // arrow-key navigation out of the editable pattern field.
    panel.addEventListener("keydown", e => {
      if (e.key !== "Escape" && e.key !== "Tab") e.stopPropagation();
    });
    for (const type of ["click", "input", "change", "submit", "keypress", "keyup"])
      panel.addEventListener(type, e => e.stopPropagation());

    function render(settings, counts, matched) {
      const key = JSON.stringify(settings.rules);
      if (lastRules !== key) {
        lastRules = key;
        const rows = settings.rules.map(pattern => {
          const row = element("div", "prff-row");
          const name = button(pattern, "Edit " + pattern);
          name.className = "prff-pattern";
          name.title = pattern;
          name.onclick = trusted(() => {
            editing = pattern; input.value = pattern; save.textContent = "Save";
            cancel.hidden = false; error.textContent = ""; input.focus(); input.select();
          });
          const count = element("span", "prff-count");
          const remove = button("×", "Remove " + pattern);
          remove.className = "prff-remove";
          remove.onclick = trusted(async () => {
            if (await commit({action:"remove", previous:pattern}) && editing === pattern) stopEditing();
            input.focus();
          });
          row.append(name, count, remove);
          return row;
        });
        list.replaceChildren(...rows);
      }
      [...list.children].forEach((row, i) => {
        const count = row.querySelector(".prff-count"), value = String(counts[i]);
        if (count.textContent !== value) count.textContent = value;
      });
      currentSettings = settings;
      pause.disabled = !settings.rules.length;
      pausedStatus.hidden = !settings.paused;
      pause.title = settings.paused ? "Resume custom filters" : "Pause custom filters";
      pause.setAttribute("aria-label", pause.title);
      invert.disabled = !settings.rules.length || settings.paused;
      invert.setAttribute("aria-pressed", String(settings.inverted));
      const text = matched + (matched === 1 ? " file matched" : " files matched");
      if (total.textContent !== text) total.textContent = text;
    }
    return {panel, render};
  }

  function updateLines(node, count, stats) {
    const format = number => number.toLocaleString();
    const label = count + (count === 1 ? " visible file" : " visible files");
    const signature = [label, stats.added, stats.removed, stats.missing].join("|");
    if (node.dataset.value === signature) return;
    node.dataset.value = signature;
    const parts = [element("span", "", label)];
    if (stats.missing) {
      parts.push(element("span", "", "Line totals unavailable"));
      node.title = "GitHub has not supplied line counts for " + stats.missing + " visible file(s).";
    } else {
      parts.push(element("strong", "prff-added", "+" + format(stats.added)),
        element("strong", "prff-removed", "−" + format(stats.removed)));
      node.title = format(stats.added) + " lines added and " + format(stats.removed) + " lines removed in " + label;
    }
    node.replaceChildren(...parts);
  }
  return {create, updateLines};
})();
