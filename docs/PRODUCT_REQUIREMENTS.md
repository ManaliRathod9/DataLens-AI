# DataLens AI — corrected product requirements

DataLens is a local research dataset explorer and variable verification application. Its default reference is the user's authorized TDS_wide.csv. Its two primary tasks are finding and understanding master variables, and checking another file's variables against that master.

## Primary workflow

Navigation: Home, Find Variables, Browse Categories, Upload & Compare, Export Results. Advanced tools remain under More Tools; technical settings remain secondary. Home explains: “Find, understand, and verify research variables without searching through thousands of spreadsheet columns.”

A missing master produces a setup screen, never fabricated statistics or an implicit demo. Configure once using `data/master/TDS_wide.csv`, an existing workspace CSV path, or an authorized CSV upload. Persist the reference locally. Comparison uploads must never change it. Replacement requires explicit confirmation. Display processing state and last indexing time; refresh after source/rule changes.

## Evidence and availability

Scan every row and column. Preserve exact headers, duplicate positions, stable IDs, zeros, and original files. Cache profiles locally. Report rows, columns, with-data/empty/complete/partial counts, duplicate headers, types, unique counts, missing/available cells and percentages, categories, assessment waves and respondents. Header-only datasets use No Records, never All NA. Absent variables are Not Found, not empty columns. Numeric sentinels require explicit configuration or documented SPSS metadata.

Primary categories partition all columns without double counting. Discover name families and use explicit topic rules, CamelCase, and codebook mappings. Categories and waves remain labeled as inferred unless documented; users can correct assignments. Bare numerical suffixes do not establish ages.

## Search and browse

Search every indexed column using exact and partial names, case folding, tokens, synonyms, abbreviations, fuzzy spelling and documented descriptions. No search-mode selection is required. Show total counts without silently truncating broad results. Separate direct from related matches and explain evidence. Do not invent names or assert derivability without verified source rules.

Always show available and missing counts. Present With Data, All NA, No Records, Not Found and Similar Variable using text as well as color. Show category, wave and respondent groups and paginated/virtualized variable access. Details include provenance, position, original name, missing rules, corrections, availability and related variables. Sensitive values are hidden by default.

## Comparison

Accept CSV/XLSX and preserve existing format support. Recognize likely dictionaries/name lists, show headers, allow interpretation and name-column selection, and allow worksheet selection and pasted exact names. Automatically compare unambiguous dataset headers after profiling. Distinguish exact, case-insensitive, normalized, similar and absent matches. Similar names are never approved as presence. Retain duplicate master matches.

Calculate uploaded participant counts independently of master counts. Name lists have Not Applicable uploaded availability. Show requested/exact/absent/similar and master-availability counts, filters, category/age summaries, details, selection and CSV/XLSX comparison reports.

## Export, privacy and validation

Export selected names, verification metadata, missing summaries, category summaries, comparison reports and explicitly selected participant columns. Default to metadata. Preserve formula-injection defenses. Keep research files, local databases, processed data and exports out of Git and browser persistence. Never call external AI with research data. Bind services to localhost.

Validate synthetic fixtures for master persistence and refresh, exact names and duplicates, full scan counts, zero/header-only cases, inference and search, independent comparison counts, dictionaries/worksheets, export integrity, immutability and privacy. Run backend tests/lint, frontend lint/typecheck/build and browser workflow checks. Measure synthetic wide-dataset performance and state limitations honestly in IMPLEMENTATION_STATUS.md.
