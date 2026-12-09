# PR File Filter for GitHub

Hide files by name or path on a GitHub pull request’s **Files changed** tab. Review the interesting code first, then invert the filter to see the tests. The file tree, diffs, and visible line totals all match the filters.

[Download the latest extension ZIP](https://github.com/CallumWatkins/github-pr-file-filter/releases/latest/download/github-pr-file-filter.zip)

<img width="695" height="540" alt="Annotated screenshot" src="https://github.com/user-attachments/assets/5a8e550e-6a19-4c71-91ae-ff6c9f694924" />

## Install in Chrome

1. Download the ZIP above and extract it to a folder you’ll keep, such as `Documents/github-pr-file-filter`. You can also clone the repository and use the checkout directly. Both options work without a build step.
2. Open `chrome://extensions`, turn on **Developer mode**, and choose **Load unpacked**. Select the folder containing `manifest.json`.
3. Refresh the GitHub PR and open **Files changed**. Open **Filter options** beside the file-tree search. On the classic layout, use **File filter** in the toolbar.

To confirm that a downloaded ZIP was built by this repository’s Release workflow, check it with the [GitHub CLI](https://cli.github.com) before extracting it.

```sh
gh attestation verify github-pr-file-filter.zip --repo CallumWatkins/github-pr-file-filter
```

**To update**, extract the latest ZIP into the same folder, replacing its files. If you installed from a clone, run `git pull` in that checkout instead. Click **Reload** on the extension at `chrome://extensions`, then refresh any open PR tabs. You can find changes for each version in the [release notes](https://github.com/CallumWatkins/github-pr-file-filter/releases).

## Use the filter

Under **Repository file filters**, enter a pattern and choose **Add**. Click an existing pattern to edit it, or use **×** to remove it. A purple outline on GitHub’s filter button means the extension is hiding files. **Show only matches** inverts the view.

Click the **Pause custom filters** icon beside the section heading to show all files allowed by GitHub’s search and native filters. The match counts stay available and the visible line totals update. Click the play icon to resume with the same rules and inversion. Each repository remembers its pause state across PRs.

| Pattern | Matches |
| --- | --- |
| `*.test.ts` | TypeScript test files anywhere in the repository |
| `*.test.tsx` | TSX test files anywhere in the repository |
| `__tests__/` | Every file under a folder named `__tests__`, at any depth |
| `/generated/` | Files under the repository’s top-level `generated` folder |

Each rule is one case-sensitive, positive Git-style ignore pattern. The extension stores the rules and view on this device for each repository. New repositories start empty.

GitHub’s search and native filters narrow the file list first. Each rule’s badge counts matches in that selection. The total counts each matching file once. The tree and diffs show the same filtered files, including descendants of collapsed folders when you expand them.

In single-file mode, hiding the open file selects the next visible diff in GitHub’s file order. **Previous file**, **Next file** and GitHub’s **J/K** shortcuts skip hidden files. A view with zero files shows an empty-state message.

The viewed counter includes the visible file count in parentheses. For example, **0 / 101 (81) viewed** means the PR has 101 files, 81 pass the current filters and you have marked 0 as viewed.

The **visible files** indicator at the top sums additions and removals for the files in the current view. Inverting the filter updates the indicator. GitHub’s whole-PR totals retain their original meaning. If GitHub has not supplied line statistics for every visible file, the indicator says **Line totals unavailable**.

## Contribute

Fork the repository, clone your fork, and load that checkout unpacked in Chrome. After editing, reload the extension and refresh the PR tab to try your changes. Open a pull request with a description of the change and how you checked it.

On macOS or Linux, run the same checks as CI from the repository root using Node.js 24 and Python 3.9 or newer.

```sh
node --test
python3 scripts/package.py /tmp/github-pr-file-filter.zip
bash scripts/vendor.sh --check
```

**Check** runs these commands on every pull request. The ZIP contains the manifest at its root, the runtime files and both licence notices.

### Update the vendored library

`vendor/ignore.js` is a bundle of the [ignore](https://github.com/kaelzhang/node-ignore) package. `vendor/package.json` pins the exact `ignore` and `esbuild` versions, and `vendor/package-lock.json` pins their hashes. **Check** rebuilds the bundle from those pins and fails if the committed file differs, so do not edit the bundle by hand.

To change the version, edit `vendor/package.json`, then refresh the lockfile and rebuild from the repository root. Commit the lockfile and the rebuilt files together.

```sh
npm install --prefix vendor --package-lock-only
bash scripts/vendor.sh
```

## Publish a release

1. Set the `version` in `manifest.json` to the version you want to publish, using `major.minor.patch`. For updates, choose a higher version and merge the change into the default branch.
2. On GitHub, open **Actions → Release → Run workflow**, select the default branch, and run it. The workflow tests and packages the selected commit and checks the vendored library. It then records a build attestation for the ZIP and publishes it with generated release notes under a tag such as `v1.0.3`.
3. Use the download link at the top of this README to get the published ZIP. It always points to the latest release. If publishing was interrupted, rerun the same workflow run.

The workflow replaces any existing draft release for the same tag, so write extra release notes after publishing. Only the publish job can write to the repository. It runs in the `release` environment, which can require approval in the repository settings.

## Licence

The extension uses the [MIT licence](LICENSE). Pattern matching uses [ignore](https://github.com/kaelzhang/node-ignore), which has its own [MIT notice](vendor/ignore-LICENSE).
