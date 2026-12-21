# Security

GameAssetStudio works on local files. The desktop app (`apps/studio`) runs each tool in its own sandboxed, context-isolated
view with its own storage, without Node integration; it blocks navigation away from the app and opens only `https://` links
in your browser. The MCP servers and the combined gateway read and write only the folders you point them at. Each app's own
`SECURITY.md` (where it has one) has the details for that tool.

Found a vulnerability, for example a crafted project, image, `.glb` or sound file that makes an app write outside its
folders? Please report it privately through GitHub's "Report a vulnerability" button on the Security tab instead of a
public issue. Only the latest release is supported.
