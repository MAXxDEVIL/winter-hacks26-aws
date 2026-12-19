"""Tests for the Strands Agent logic (alignment, quantity resolution, recipe build)."""

from ai.agent import (
    RECIPE_GENERATION_PROMPT,
    align_observations_with_transcript,
    build_recipe,
    resolve_quantity,
)


def test_resolve_quantity_stated():
    result = resolve_quantity("1 teaspoon", [])
    assert result["quantity"] == "1 teaspoon"
    assert result["status"] == "stated"
    assert result["needs_confirmation"] is False


def test_resolve_quantity_thoda_sa_with_evidence():
    result = resolve_quantity("thoda sa", ["small spoon visible"])
    assert result["status"] == "estimated"
    assert result["quantity"] is not None
    assert result["needs_confirmation"] is True


def test_resolve_quantity_thoda_sa_without_evidence_unknown():
    result = resolve_quantity("thoda sa", [])
    assert result["status"] == "unknown"
    assert result["quantity"] is None
    assert result["needs_confirmation"] is True


def test_align_observations_groups_by_time():
    words = [
        {"word": "Add", "start_seconds": 0.0, "end_seconds": 0.4},
        {"word": "ghee", "start_seconds": 0.5, "end_seconds": 0.9},
        {"word": "to", "start_seconds": 1.0, "end_seconds": 1.2},
        {"word": "the", "start_seconds": 1.3, "end_seconds": 1.6},
        {"word": "pan.", "start_seconds": 1.7, "end_seconds": 2.1},
    ]
    observations = [
        {"start_seconds": 0.5, "end_seconds": 1.0, "observation": "ghee poured"},
    ]
    segments = align_observations_with_transcript(words, observations)
    assert len(segments) == 2
    first = segments[0]
    assert first["instruction"] == "Add ghee to the"
    assert any("ghee poured" in str(c) for c in first["visual_cues"])
    assert segments[1]["instruction"] == "pan."


def test_build_recipe_produces_valid_steps():
    aligned = [
        {
            "start_seconds": 0.0,
            "end_seconds": 2.0,
            "instruction": "Add ghee to the pan.",
            "visual_cues": [{"observation": "ghee melts"}],
        }
    ]
    recipe = build_recipe("abc123", aligned, ["ghee"], {1: ["ghee melts"]})
    assert recipe.job_id == "abc123"
    assert len(recipe.steps) == 1
    assert recipe.steps[0].step == 1
    assert recipe.steps[0].start_seconds == 0.0
    assert recipe.steps[0].end_seconds == 2.0
    assert "ghee melts" in recipe.steps[0].visual_cue


def test_recipe_generation_prompt_mentions_rules():
    assert "estimated" in RECIPE_GENERATION_PROMPT
    assert "unknown" in RECIPE_GENERATION_PROMPT
    assert "Never invent" in RECIPE_GENERATION_PROMPT
    assert "beginner-friendly" in RECIPE_GENERATION_PROMPT.lower()
