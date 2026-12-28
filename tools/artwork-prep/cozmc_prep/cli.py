"""Command line front end: ``inspect`` (the default), ``prepare`` and ``verify-output``.

Exit codes. inspect: 0 nothing blocks, 1 something blocks. prepare: 0 PREPARED_FOR_REVIEW,
3 INCOMPLETE_MASTERS_NOT_VERIFIED, 1 FAILED. verify-output: 0 files intact, 1 not. Any of them: 2 for a
usage error or a refusal (nothing is written in that case); 130 when interrupted (Ctrl-C).

What is printed comes from issue logs and records, which never hold raw input values; a path given
on the command line is echoed only when it is plain text.
"""
from __future__ import annotations

import argparse
import json
import os
import sys

from . import TOOL_NAME, __version__
from .codes import PrepError, digest, safe_label
from .output import verify_output
from .pipeline import Inputs, Result, run_inspect, run_prepare

COMMANDS = ("inspect", "prepare", "verify-output")
_SEVERITY_WORDS = (("block", "blocking"), ("warn", "warnings"), ("info", "information"))


def _parser() -> argparse.ArgumentParser:
    inputs = argparse.ArgumentParser(add_help=False, allow_abbrev=False)
    inputs.add_argument("--manifest", required=True, metavar="FILE", help="collection manifest (JSON)")
    inputs.add_argument("--source", metavar="ZIP|DIR", help="the masters: a .zip file or a folder")
    inputs.add_argument("--signatures", metavar="DIR", help="folder holding the signature files")
    inputs.add_argument("--prior-derivatives", metavar="DIR", help="folder holding earlier web images")
    checksums = inputs.add_mutually_exclusive_group()
    checksums.add_argument("--approval-checksums", metavar="FILE", help="list of approved SHA-256 hashes")
    checksums.add_argument("--approval-checksums-in-source", metavar="NAME",
                           help="read that list from the member of --source with exactly this name")
    inputs.add_argument("--symbolism-guide", metavar="FILE", help="the symbolism document (hashed, never parsed)")
    inputs.add_argument("--studio-source", metavar="DIR|HTML",
                        help="Holo Studio: a built Studio .html file or its source folder, to confirm its limits")
    inputs.add_argument("--kit", metavar="DIR", help="renderer kit (default: the kit folder beside prep.py)")
    inputs.add_argument("--limits", metavar="FILE", help="JSON file overriding the review limits")
    inputs.add_argument("--allow-missing-masters", action="store_true",
                        help="accept verified prior derivatives where a master is not supplied")
    inputs.add_argument("--json", action="store_true", help="print the report as JSON")

    parser = argparse.ArgumentParser(
        prog="prep.py", allow_abbrev=False,
        description=f"{TOOL_NAME} {__version__}: prepares artwork for review. It does not mint, upload, "
                    "publish, sign or deploy, and it has no network code.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("inspect", parents=[inputs], allow_abbrev=False,
                        help="read-only report of every check prepare would make (the default command)")
    prepare = commands.add_parser("prepare", parents=[inputs], allow_abbrev=False,
                                  help="write one new output folder for review")
    prepare.add_argument("--out", required=True, metavar="NEW_DIR", help="output folder; must not exist yet")
    prepare.add_argument("--run-label", metavar="TEXT", help="a short plain label recorded with the run")
    verify = commands.add_parser("verify-output", allow_abbrev=False,
                                 help="check a finished output folder against its own hash record")
    verify.add_argument("dir", metavar="DIR")
    return parser


def _inputs(args) -> Inputs:
    return Inputs(
        manifest=args.manifest, source=args.source, signatures=args.signatures,
        prior_derivatives=args.prior_derivatives, approval_checksums=args.approval_checksums,
        approval_checksums_in_source=args.approval_checksums_in_source, symbolism_guide=args.symbolism_guide,
        studio_source=args.studio_source, kit=args.kit, limits=args.limits,
        allow_missing_masters=args.allow_missing_masters, run_label=getattr(args, "run_label", None))


def _shown(path: str) -> str:
    """A path from the command line, echoed only when it is plain text."""
    return path if safe_label(path) is not None and path.isprintable() else "path_" + digest(path)


def _report_lines(result: Result, out: str | None) -> list[str]:
    record = result.record
    lines = [f"{TOOL_NAME} {__version__}: {result.command}"]
    if result.command == "inspect":
        lines.append("Read-only: nothing was written.")
        lines.append(f"Status prepare would record: {result.status}")
    else:
        lines.append(f"Output folder: {_shown(out)}")
        lines.append(f"Status: {result.status}")
    if result.internal_error:
        lines.append("An internal error stopped the run (internal_error).")
    counts = record.get("counts")
    if counts is not None:
        lines.append(f"Artworks {counts['artworks']}: masters verified {counts['mastersVerified']}, "
                     f"masters missing {counts['mastersMissing']}; derivatives generated "
                     f"{counts['derivativesGenerated']}, taken from prior derivatives {counts['derivativesReused']}")
    for severity, word in _SEVERITY_WORDS:
        chosen = [issue for issue in result.issues if issue.severity == severity]
        lines.append(f"Issues, {word}: {len(chosen)}")
        for issue in chosen:
            detail = " " + json.dumps(issue.detail, sort_keys=True, ensure_ascii=True) if issue.detail else ""
            lines.append(f"  [{severity}] {issue.code} at {issue.subject}{detail}")
    if result.scan_before_writing is not None:
        lines.append(f"Privacy scan of the files before writing: {result.scan_before_writing} findings"
                     + (" (each is a blocking issue above; none of the files was written)"
                        if result.scan_before_writing and result.command == "prepare" else ""))
    scan = record.get("privacyScan")
    if scan is not None:
        lines.append(f"Privacy scan of the output folder: {scan['findings']} findings")
        for item in scan["items"]:
            lines.append(f"  [block] privacy_scan_finding at {item['path']} ({item['kind']}, {item['pattern']})")
    for name in record.get("checksNotRun", ()):
        lines.append(f"Not checked by inspect: {name}"
                     + (" (the second scan, of the written folder with its run record and hash list)"
                        if name == "privacy_scan_of_output" else ""))
    blockers = record.get("releaseBlockers")
    if blockers:
        lines.append("Release blockers:")
        for blocker in blockers:
            if blocker["kind"] == "status":
                where = blocker.get("artworkId", "collection")
                lines.append(f"  status {blocker['field']} is {blocker['state']} ({where})")
            else:
                lines.append(f"  {blocker['severity']} issue {blocker['code']} x{blocker['count']}")
    for note in record.get("notes", ()):
        lines.append(f"Note: {note}")
    return lines


def _print_result(result: Result, as_json: bool, out: str | None = None) -> None:
    if as_json:
        print(json.dumps({"command": result.command, "status": result.status, "exitCode": result.exit_code,
                          "issues": [issue.to_dict() for issue in result.issues], "record": result.record},
                         indent=2, ensure_ascii=False))
    else:
        print("\n".join(_report_lines(result, out)))
    if result.internal_error:
        print(f"{TOOL_NAME}: internal error. Nothing from this run is to be used. "
              "Set COZMC_PREP_DEBUG=1 to see the traceback.", file=sys.stderr)


def _verify(directory: str) -> int:
    result = verify_output(directory)
    print(f"{TOOL_NAME} {__version__}: verify-output")
    print(f"Folder: {_shown(directory)}")
    # The record is covered by no hash, so its status is shown only when it is one this tool writes.
    if result["status"] is not None:
        status = result["status"]
    elif any(problem["code"] in ("output_not_found", "record_unreadable") for problem in result["problems"]):
        status = "not readable"
    else:
        status = "not a status this tool writes"
    print(f"Recorded status: {status}")
    print(f"Files listed in the hash record: {result['filesListed']}")
    for problem in result["problems"]:
        print(f"  [problem] {problem['code']}" + (f" at {problem['path']}" if problem["path"] else ""))
    if result["ok"]:
        print("Result: files intact, every listed file matches and nothing else is present")
        print("Note: PREPARATION.json is not itself covered by a hash; its status was cross-checked against the "
              "hashed review files.")
    else:
        print(f"Result: NOT verified, {len(result['problems'])} problems")
    return 0 if result["ok"] else 1


def main(argv=None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    # With no subcommand the action is inspect.
    if not argv or (argv[0] not in COMMANDS and argv[0] not in ("-h", "--help")):
        argv.insert(0, "inspect")
    args = _parser().parse_args(argv)          # a usage error exits with 2
    if args.command == "verify-output":
        return _verify(args.dir)
    try:
        if args.command == "prepare":
            result = run_prepare(_inputs(args), args.out)
        else:
            result = run_inspect(_inputs(args))
    except PrepError as refusal:
        # Refused before any work: nothing was written.
        print(f"{TOOL_NAME}: refused ({refusal.code}). Nothing was written.", file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        # Ctrl-C. A preparation that had begun leaves its record at STARTED, which no check accepts.
        if os.environ.get("COZMC_PREP_DEBUG"):
            raise
        print(f"{TOOL_NAME}: interrupted. Nothing from this run is to be used: an output folder it had "
              "begun says STARTED. Prepare again into a new folder.", file=sys.stderr)
        return 130
    _print_result(result, args.json, getattr(args, "out", None))
    return result.exit_code
