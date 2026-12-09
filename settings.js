// Serialise edits from all open PR tabs so two additions cannot overwrite each other.
let pending = Promise.resolve();

async function update(key, edit) {
  const stored = (await chrome.storage.local.get(key))[key];
  const rules = Array.isArray(stored?.rules) ? [...stored.rules] : [];
  let inverted = stored?.inverted === true;
  let paused = stored?.paused === true;
  const index = rules.indexOf(edit.previous);
  switch (edit.action) {
    case "pause":
      paused = edit.value === true;
      break;
    case "invert":
      inverted = edit.value === true;
      break;
    case "remove":
      if (index !== -1) rules.splice(index, 1);
      break;
    case "save": {
      const pattern = edit.pattern?.trim();
      if (!pattern || /^[#!]/.test(pattern) || /[\r\n]/.test(pattern))
        throw new Error("Enter one file or directory pattern.");
      if (rules.includes(pattern) && pattern !== edit.previous)
        throw new Error("This pattern already exists.");
      if (edit.previous != null && index < 0)
        throw new Error("This rule was removed in another tab.");
      if (edit.previous == null) rules.push(pattern);
      else rules[index] = pattern;
      break;
    }
    default:
      throw new Error("Unknown filter change.");
  }
  const settings = {rules, inverted: rules.length > 0 && inverted, paused: rules.length > 0 && paused};
  await chrome.storage.local.set({[key]: settings});
  return settings;
}

chrome.runtime.onMessage.addListener((edit, sender, reply) => {
  if (!sender.tab || !sender.url || !edit || typeof edit !== "object") return;
  // A tab may reach a PR by client-side navigation from a repository or issue.
  const key = edit.key;
  if (new URL(sender.url).origin !== "https://github.com" ||
      typeof key !== "string" || !/^review-filter:[\w.-]+\/[\w.-]+$/.test(key)) return;
  const result = pending.then(() => update(key, edit));
  pending = result.catch(() => {});
  result.then(settings => reply({settings}), error => reply({error: error.message}));
  return true;
});
