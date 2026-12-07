# DataLens user guide

## Set up TDS once

Open Home. Select your authorized master CSV, wait until it is ready, then choose **Use this file as the master**. Alternatively, put the original CSV at `data/master/TDS_wide.csv` before starting the backend, or enter its existing path inside this project in Home's master settings. No example data is substituted. Files remain local; comparison uploads cannot replace the master.

Once configured, the application remembers TDS across restarts. Home shows its processing state, last indexing date and calculated counts. To replace it, use Master settings and confirm. To refresh it, choose Reindex master. Source size/modification changes are detected automatically while the application is open. Missing-value rule changes also reindex every row. Keep the source unchanged while indexing.

## Find and understand variables

Choose Find Variables. Enter a topic such as Teacher Demographics or Door Opening, an exact name, or a spelling approximation. Read the total found, With Data and All NA counts. Direct and related matches are separate; a similar name is not a confirmed exact variable. Available and missing counts appear automatically. Filters narrow by category, age and availability. Use Next to see all results.

With Data means at least one available value, not scientific validity. All NA means a present column with every value missing. No Records means the file has headers without data rows. Not Found means no confirmed name match. Missing rules appear in details; zeros and numeric sentinel codes are retained unless explicitly configured otherwise.

Browse Categories includes every master column. Expand a category, select an assessment age/respondent if detected, and page through variables. Inferred groups are not official definitions. Click a variable for source location, counts and related names. Under missing-value rules and corrections, correct its category or assessment age. Sensitive value frequencies require explicit reveal.

## Upload another file

Choose Upload & Compare. The reference is always the configured master. Select CSV, Excel or another supported dataset. After processing, ordinary headers are automatically checked. For a proposed variable list or data dictionary, confirm that interpretation and select the column containing variable names. Do not compare description/unit columns as research variables. Excel worksheets can be selected after initial indexing. If the first sheet fails to parse, use the worksheet selector to choose the correct sheet and retry.

Pasted names use one exact name per line. Results distinguish exact, case-insensitive, normalized and similar matches. Similar suggestions never count as present. Review duplicate-name matches in details. Uploaded participant counts are calculated from the uploaded file; master counts use TDS records. Name-list availability is Not Applicable.

Use the result filter, category/age summary and Details to review the report. CSV/XLSX comparison exports contain metadata only. Select matching master variables to include them in the selection basket.

## Export

Select individual variables, all search matches, only With Data, only All NA, or a category/age group. Open Export Results. Choose selected names, full verification metadata, missing-value summary or category summary. CSV and Excel are supported. Participant data is a separate content choice and is included only after an explicit Download export action. Keep those exports in an authorized local location. Formula-like strings are escaped in spreadsheet exports; JSON preserves literal text.

## More Tools

Dataset management, general dataset-version comparison, exact verification, codebooks, data quality, derivations, sample-size overlap, deterministic research assistant and collections remain available. Settings describes the local environment. Automated source-variable derivability, OCR, local embedding models, participant joins and official questionnaire interpretations are not supplied by inference.

## Using the redesigned workspace

Open **Overview** to search your configured master directly or choose a suggested topic. The master summary displays the actual indexed counts. Use **Dataset options** to reach master setup and **Help & Guide** for the quick guide. On a smaller screen, use **Open navigation** in the header.

In **Find Variables**, narrow results using the availability tabs or expand the category and age groups. Choose a variable name to open its details. Use **Compare Files** to drop a file, browse for it or paste names. **Exports** lets you pick a report format and review whether it includes participant records before downloading.

Use **Grouped view** to expand categories and assessment ages or select a whole group. Choose a respondent row to open its matching variables in **Table view**. In comparison results, **Details** opens the master and uploaded counts together. On narrow screens the two sets of counts stack.
