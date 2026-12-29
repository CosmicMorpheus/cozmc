# Recovery

The tool is built so that nothing needs undoing: it never changes an input, never overwrites an output, and writes
only inside the one new folder named by `--out`.

## A run stopped or failed

Look at `PREPARATION.json` in the output folder.

| `status` | What happened | What to do |
|---|---|---|
| `STARTED` | The run was interrupted (closed terminal, power, a kill). | Leave the folder. Run again with a new `--out`. |
| `FAILED` | A blocking issue, listed in `review/issues.json` and `review/ISSUES.md`. No public files are written when the checks block. The privacy scan runs on the files before they are written, so a scan finding blocks in the same way. | Fix the input, or the manifest, then run again with a new `--out`. |
| `INCOMPLETE_MASTERS_NOT_VERIFIED` | Only with `--allow-missing-masters`: earlier web images were copied because masters were not supplied. | Supply the masters and run again with a new `--out`. |
| `PREPARED_FOR_REVIEW` | Every master matched its SHA-256 and every check passed. | Review it. This is not approval to release. |

`python3 -B prep.py verify-output FOLDER` re-checks every file against the folder's own hash record. It fails for
any folder that is not complete, has a changed file, a missing file or an extra file. `PREPARATION.json` is the one
file no hash covers; its status is cross-checked against the hashed review files, `review/run-result.json` above all,
so a record edited to look complete is caught when it contradicts them. A folder made by 0.3.0 does not have that file:
check it with 0.3.0, or prepare again. "Files intact" means only that: it is not approval.

A failed or interrupted folder is never reused and never repaired. Delete it yourself when you no longer need it
as a record.

## An input looks wrong

- **A master does not match.** The tool maps masters by SHA-256, not by file name. A changed file is reported as
  `source_image_not_in_manifest` and the artwork as `master_missing`. Get the approved file again from its source.
  Do not edit the manifest's hash to fit a file.
- **The archive is refused.** The issue names the rule (for example `member_traversal`, `member_unsupported`,
  `limit_ratio`). Nothing was extracted. Remove the offending entries at the source and pack again; the tool never
  repairs or renames. Finder and Windows extras (`__MACOSX/`, `.DS_Store`, `Thumbs.db`) are refused by name. A ZIP with a comment, or
  with bytes that no listed entry accounts for (`source_unreferenced_bytes`), is refused too: pack it again plainly.
- **A signature file is refused** (`signature_carries_private_metadata`, `signature_not_only_picture`,
  `signature_trailing_bytes`, `signature_bytes_after_picture_data`). Something besides the picture is in it. The tool
  never cleans an approved mark. Have a clean copy exported (plain RGBA PNG or WebP, no metadata), look at it, and
  approve it as a new file with its own hash. `signature_color_profile_not_approved` gives the hash of the profile
  found: put it in the manifest only after someone has looked at what the profile is.
- **Earlier web images differ from the masters.** `derivative_inconsistent_with_master` (another picture),
  `prior_derivative_differs_locally` (a small part differs, or a weaker copy). Leave them out
  (`--prior-derivatives` is optional): the tool makes fresh ones from the masters anyway.

## What the tool cannot recover

- A mint, a payment, a delivery or anything on a blockchain: it touches none of them.
- The originals: it only reads them. Keep the artist's handoff archive as the source of record, with its SHA-256.
