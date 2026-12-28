#!/usr/bin/env python3
"""Launcher for cozmc-artwork-prep. Run it as ``python3 -B prep.py ...``.

It turns bytecode writing off before anything else is imported, so that ``inspect`` leaves no file
behind, puts its own folder first on the import path, and hands over to ``cozmc_prep.cli.main``.
"""
import sys

sys.dont_write_bytecode = True

import os  # noqa: E402  (after the switch above, on purpose)

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from cozmc_prep.cli import main  # noqa: E402

if __name__ == "__main__":
    sys.exit(main())
