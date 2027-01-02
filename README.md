# VST List

[![Website screenshot](https://raw.githubusercontent.com/mxpln/rack-vst/refs/heads/main/website.png)](https://mxpln.github.io/rack-vst/)

# Credits
[Open Studio Stack](https://open-audio-stack.github.io/open-audio-stack-registry)

## GitHub discovery guardrails

Catalog refresh checks that GitHub repository links remain publicly available.
GitHub-only discoveries additionally need real implementation files (not a
README, binary, empty template, symlink, vendored dependency, or installer).
Different source layouts, languages, small projects and archived repositories
are welcome; there is no star or explicit-license minimum. Unknown licenses are
shown as unspecified; check the project's terms before using or distributing it.
Concentrated installer keyword stuffing and explicit license-bypass advertising
are held back for review. The fetch logs identify held repositories so legitimate
projects can be revisited rather than silently discarded.

These checks are discovery hygiene, not a malware scan or publisher
verification. They do not download releases, build third-party code or run
installers. A successful response alone does not establish safety.

A scheduled run uses its existing GitHub token to batch repository metadata
checks, then reads Git tree metadata for discovery candidates. Unauthenticated
manual refreshes can hit GitHub's lower limits; set `GITHUB_TOKEN` for a full
refresh. Temporary failures or incomplete API responses abort the refresh rather
than publishing a partial catalog.
