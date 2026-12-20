# Security

SynthForge renders audio locally. The MCP server and CLI write files only below `out/` (or `SYNTHFORGE_OUT`) and
refuse other paths unless `SYNTHFORGE_ALLOW_ABS=1` is set. The desktop app runs the UI sandboxed, without Node
integration, and opens external links in your browser.

Found a vulnerability, for example a way to make the MCP server write outside its output folder? Please report it
privately through GitHub's "Report a vulnerability" button on the repository's Security tab instead of a public issue.
Only the latest release is supported.
