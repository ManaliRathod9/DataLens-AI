# Data privacy and security boundary

DataLens is a single-user, local application. It binds development services to loopback and has no third-party analytics, external AI, public storage, or cloud sync. The original upload is stored with a UUID filename and mode `0600`; user paths never select storage locations. Deleting a dataset removes its source, processed copy, derived outputs, codebooks, and dependent metadata.

Controls include upload-byte and cell limits, extension validation, malformed-row checks, ZIP expansion and compression-ratio checks, safe worksheet selection, origin and host validation, bounded ingestion concurrency, restricted CORS, optional API token comparison, no-store headers, spreadsheet formula escaping, and structured derived operations instead of `eval`. Document text is displayed as untrusted content and never interpreted as application instructions.

SQLite, uploads, processed Parquet, and exports are ignored by Git. Browser state is memory-only. Participant values are hidden from normal API responses. Aggregate frequencies require explicit reveal, and raw rows require an explicit selected-data export.

Limitations: extension validation is not full content-type malware scanning; XLS is a legacy parser surface; local users with filesystem access can read local files; SQLite is not a multi-user authorization layer; there is no encryption-at-rest key management; retention deletion is manual; and no regulatory certification has been performed. Do not expose the backend publicly.
