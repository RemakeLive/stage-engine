# Stage Engine roadmap

A general-purpose Vue scene and animation engine. Keep the document, timeline, signals, and player independent of any host or event provider.

- **Alpha:** typed document, compiler, browser player, isolated playback, standalone HTML, editor, local CLI/MCP. English/Spanish UI; user content and stable IDs unchanged.
- **Media editor:** optional video assets and source ranges, audio/video tracks, deterministic frame-ready seeking, optional WebCodecs/FFmpeg export. Do not require video dependencies for overlays or presentations.
- **RemakeLive Studio:** optional integration through SDK events and template selection; preview with synthetic signals, use the same document at runtime. Keep editor and event transport out of the core.
- **Cloud:** versioned documents and asset references, schema validation, owner-controlled revisions and restore. Keep storage and authentication in host adapters; preserve document identity and browser URLs.
- **Before a stable release:** fresh-consumer package tests; explicit trust boundaries for executable component code, isolated-player message correlation and timeouts, resource limits, incremental rendering and measured performance. Local control API must not be exposed publicly.
