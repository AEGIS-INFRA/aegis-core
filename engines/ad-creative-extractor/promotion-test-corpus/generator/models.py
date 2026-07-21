"""Data models shared by the generator and validator.

A page is fully described by a :class:`PageSpec` (the deterministic *plan*).
Rendering turns that plan into a :class:`RenderedPage`, which owns both the HTML
string and the promotional/distractor annotations. Because the HTML and the
annotation are produced from the *same* instance objects, the corpus's central
invariant holds by construction:

    total_promotional_instances
        == sum(counts_by_type.values())
        == len(instances)
        == number of [data-promo-type] elements in the rendered HTML

:meth:`RenderedPage.assert_invariant` re-checks the first three against each
other; the validator (a separate module) re-parses the HTML to confirm the
fourth.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from categories import (
    density_bucket_for_count,
    is_valid_promo_type,
)


def promo_id(n: int) -> str:
    """Page-level promotional id in the ``promo-NNN`` format (1-based)."""
    return f"promo-{n:03d}"


def page_id(n: int) -> str:
    """Corpus-level page id in the ``page-NNNN`` format (1-based)."""
    return f"page-{n:04d}"


@dataclass(frozen=True)
class PromoInstance:
    """One annotated promotional instance — mirrors an annotation ``instances`` entry."""

    id: str
    type: str
    css_selector: str
    tag_name: str
    visible_on_initial_load: bool
    inserted_dynamically: bool
    location: str
    disclosure_text: str
    brief_description: str

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "type": self.type,
            "css_selector": self.css_selector,
            "tag_name": self.tag_name,
            "visible_on_initial_load": self.visible_on_initial_load,
            "inserted_dynamically": self.inserted_dynamically,
            "location": self.location,
            "disclosure_text": self.disclosure_text,
            "brief_description": self.brief_description,
        }


@dataclass(frozen=True)
class Distractor:
    """A realistic non-promotional element recorded so it is explicitly *not* annotated as promo."""

    css_selector: str
    kind: str
    reason_not_promotional: str

    def to_dict(self) -> dict:
        return {
            "css_selector": self.css_selector,
            "kind": self.kind,
            "reason_not_promotional": self.reason_not_promotional,
        }


@dataclass
class PageSpec:
    """The deterministic plan for one page, chosen entirely from seeded RNG."""

    page_id: str
    index: int  # 1-based position in the corpus
    page_category: str
    layout: str
    theme: str
    viewport_mode: str
    seed: int
    density_bucket: str
    #: The promotional types to place, in placement order. Its length is the
    #: page's promotional-instance count and must land inside the density bucket.
    promo_types: list[str] = field(default_factory=list)


@dataclass
class RenderedPage:
    """A fully rendered page: HTML plus its promotional and distractor annotations."""

    spec: PageSpec
    html: str
    instances: list[PromoInstance]
    distractors: list[Distractor]

    def counts_by_type(self) -> dict[str, int]:
        counts: dict[str, int] = {}
        for inst in self.instances:
            counts[inst.type] = counts.get(inst.type, 0) + 1
        return counts

    def assert_invariant(self) -> None:
        """Fail fast if the count identity is broken among the in-memory objects."""
        counts = self.counts_by_type()
        total = len(self.instances)
        if sum(counts.values()) != total:
            raise AssertionError(
                f"{self.spec.page_id}: counts_by_type sums to "
                f"{sum(counts.values())} but there are {total} instances"
            )
        if not (1 <= total <= 14):
            raise AssertionError(
                f"{self.spec.page_id}: {total} instances is outside the 1..14 range"
            )
        ids = [i.id for i in self.instances]
        if len(set(ids)) != len(ids):
            raise AssertionError(f"{self.spec.page_id}: duplicate promo ids {ids}")
        for inst in self.instances:
            if not is_valid_promo_type(inst.type):
                raise AssertionError(
                    f"{self.spec.page_id}: '{inst.type}' is not a taxonomy type"
                )
        # Density bucket recorded on the spec must match the actual count.
        if density_bucket_for_count(total) != self.spec.density_bucket:
            raise AssertionError(
                f"{self.spec.page_id}: {total} instances is not in bucket "
                f"'{self.spec.density_bucket}'"
            )

    def to_annotation(self) -> dict:
        """Build the annotation dict (JSON is serialized with sorted keys elsewhere)."""
        counts = self.counts_by_type()
        return {
            "schema_version": "1.0",
            "page_id": self.spec.page_id,
            "html_file": f"pages/{self.spec.page_id}.html",
            "page_category": self.spec.page_category,
            "layout": self.spec.layout,
            "theme": self.spec.theme,
            "seed": self.spec.seed,
            "promotional_content_present": len(self.instances) > 0,
            "total_promotional_instances": len(self.instances),
            "counts_by_type": counts,
            "instances": [i.to_dict() for i in self.instances],
            "negative_distractors": [d.to_dict() for d in self.distractors],
        }
