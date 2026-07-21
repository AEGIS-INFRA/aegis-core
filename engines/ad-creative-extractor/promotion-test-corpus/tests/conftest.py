"""Pytest configuration: make the generator modules importable and provide a
session-scoped generated corpus fixture."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

GENERATOR_DIR = Path(__file__).resolve().parent.parent / "generator"
sys.path.insert(0, str(GENERATOR_DIR))

import generate as G  # noqa: E402  (import after sys.path tweak)

SEED = 20260720
CORPUS_PAGES = 220


@pytest.fixture(scope="session")
def corpus(tmp_path_factory):
    """The canonical 220-page corpus, generated once into a temp dir."""
    root = tmp_path_factory.mktemp("corpus")
    pages = G.generate(CORPUS_PAGES, SEED, root)
    return root, pages
