# Security

PixelWeave works on local files. Projects are stored as `.pixelweave` JSON files in the app's data folder (the browser build
uses localStorage). The MCP server and the `pixelweave pack` command write only to the absolute folder you give them, never
overwrite existing files unless asked to, and the MCP server only reads and writes the projects folder. The desktop app runs
its UI sandboxed with context isolation and without Node integration, blocks navigation away from the app and opens only
`https://` links in your browser. The only network request is the optional palette import from lospec.com.

Found a vulnerability, for example a crafted project or image file that makes the app write outside its folders? Please
report it privately through GitHub's "Report a vulnerability" button on the repository's Security tab instead of a public
issue. Only the latest release is supported.
